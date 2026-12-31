// One golf ball over one hole. The server decides the race with it and every device draws with it,
// so it only uses arithmetic that gives the same bits everywhere.

export type Spot = [x: number, y: number, z: number]; // y is up, the cup lies towards -z
export type Push = [x: number, z: number]; // length 0..1 is the force
export interface Feel { gravity: number; friction: number }
/** A wall that is only there while a blade passes: `shut` of every `every` ms. `late` moves that by less than `every`. */
export interface Gate { wall: Hole['walls'][number]; every: number; shut: number; late?: number }
export interface Hole {
  name: string;
  /** 25 m or more. Every race has one, and from above only a part of it shows. */
  long?: true;
  start: [number, number]; cup: [number, number];
  /** Height of the ground, or null above the water. Drawing uses it too. */
  ground(x: number, z: number): number | null;
  /** x1, z1, x2, z2 and how high it stands. */
  walls: [number, number, number, number, number][];
  gates?: Gate[];
  /** From the start to the cup without crossing water or walls. */
  way: [number, number][];
  /** x and z of the smallest box around it. */
  box: [number, number, number, number];
}
export interface Rolled { ms: number; end: Spot; in: boolean; lost: boolean }

export const STEP = 1 / 120;
export const RADIUS = 0.12, CUP = 0.3;
const POWER = 9, FALLS_IN = 4, OFF_WALL = 0.7, OFF_GROUND = 0.45;

export const isShut = ({ every, shut, late = 0 }: Gate, t: number) => (t + every - late) % every < shut;
export const lie = (hole: Hole, x: number, z: number): Spot => [x, hole.ground(x, z) ?? 0, z];

/** How much the ground rises per metre in x and in z. Beside the edge it counts as level. */
function slope(hole: Hole, x: number, z: number, here: number): [number, number] {
  return [
    ((hole.ground(x + 0.01, z) ?? here) - (hole.ground(x - 0.01, z) ?? here)) / 0.02,
    ((hole.ground(x, z + 0.01) ?? here) - (hole.ground(x, z - 0.01) ?? here)) / 0.02,
  ];
}

export function roll(hole: Hole, feel: Feel, from: Spot, push: Push, t: number, seen?: (spot: Spot) => void): Rolled {
  let [x, y, z] = from;
  let vx = push[0] * POWER, vy = 0, vz = push[1] * POWER;
  let air = false, wet = false; // wet: over the water
  // Never longer than 8 seconds.
  for (let i = 1; ; i++) {
    const time = i * STEP, ms = Math.floor((i * 1000) / 120);
    let pull = 0; // what the slope does to a ball on the ground
    if (air) vy -= feel.gravity * STEP;
    else {
      const [gx, gz] = slope(hole, x, z, y);
      const steep = feel.gravity / (1 + gx * gx + gz * gz);
      pull = steep * Math.sqrt(gx * gx + gz * gz);
      vx -= steep * gx * STEP;
      vz -= steep * gz * STEP;
      // Growing friction near the end, so the ball never stops with a jerk at 8 seconds.
      const brake = feel.friction * (1 + 4 * Math.max(0, time - 6)) * STEP;
      const speed = Math.sqrt(vx * vx + vz * vz);
      const keep = speed > brake ? 1 - brake / speed : 0;
      vx *= keep;
      vz *= keep;
      vy = gx * vx + gz * vz;
    }
    const [ox, oy, oz] = [x, y, z];
    x += vx * STEP;
    z += vz * STEP;
    // Where the ball would be if nothing held it up.
    y += vy * STEP - (air ? 0 : (feel.gravity * STEP * STEP) / 2);

    const gates = hole.gates?.filter((gate) => isShut(gate, t + ms));
    for (const wall of gates?.length ? [...hole.walls, ...gates.map((gate) => gate.wall)] : hole.walls) {
      // Most walls are far away. A curve has many and the computer rolls a lot of balls, so they are skipped before taking them apart.
      if ((x < wall[0] - 0.2 && x < wall[2] - 0.2) || (x > wall[0] + 0.2 && x > wall[2] + 0.2) || (z < wall[1] - 0.2 && z < wall[3] - 0.2) || (z > wall[1] + 0.2 && z > wall[3] + 0.2)) continue;
      const [x1, z1, x2, z2, high] = wall;
      const along = Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (z - z1) * (z2 - z1)) / ((x2 - x1) * (x2 - x1) + (z2 - z1) * (z2 - z1))));
      const px = x1 + along * (x2 - x1), pz = z1 + along * (z2 - z1);
      const far = Math.sqrt((x - px) * (x - px) + (z - pz) * (z - pz));
      if (far >= RADIUS || far === 0 || y >= (hole.ground(px, pz) ?? 0) + high) continue;
      const nx = (x - px) / far, nz = (z - pz) / far, into = vx * nx + vz * nz;
      x = px + nx * RADIUS;
      z = pz + nz * RADIUS;
      // Pushed back down a slope it would be above the ground, still heading up: it would take off.
      if (!air) y = hole.ground(x, z) ?? y;
      if (into < 0) {
        vx -= (1 + OFF_WALL) * into * nx;
        vz -= (1 + OFF_WALL) * into * nz;
      }
    }

    let h = hole.ground(x, z);
    // Lower than the grass it hits the side of the bank, and goes on over the water.
    if (wet && h !== null && oy < h) {
      const ahead = hole.ground(ox, z) !== null, aside = hole.ground(x, oz) !== null;
      if (ahead || !aside) vz *= -OFF_WALL;
      if (aside || !ahead) vx *= -OFF_WALL;
      [x, z, h] = [ox, oz, null];
    }
    wet = h === null;
    // The ground drops away faster than the ball falls: it flies.
    if (h === null || y > h) air = true;
    else {
      if (air) {
        const [gx, gz] = slope(hole, x, z, h);
        const length = Math.sqrt(gx * gx + 1 + gz * gz);
        const into = (vy - gx * vx - gz * vz) / length;
        if (into < 0) {
          // A soft landing does not bounce any more.
          air = into < -0.5;
          const back = ((air ? 1 + OFF_GROUND : 1) * into) / length;
          vx += back * gx;
          vy -= back;
          vz += back * gz;
        }
      }
      y = h;
    }
    seen?.([x, y, z]);

    if (h === null && y < -RADIUS) return { ms, end: from, in: false, lost: true };
    const speed = Math.sqrt(vx * vx + vz * vz);
    const [cx, cz] = hole.cup;
    if (!air && speed < FALLS_IN && (x - cx) * (x - cx) + (z - cz) * (z - cz) < CUP * CUP) {
      return { ms, end: lie(hole, cx, cz), in: true, lost: false };
    }
    if ((!air && speed < 0.05 && pull <= feel.friction) || ms >= 8000) {
      const lost = hole.ground(x, z) === null;
      return { ms, end: lost ? from : lie(hole, x, z), in: false, lost };
    }
  }
}
