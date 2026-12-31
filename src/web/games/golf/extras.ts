// What makes a hole special: its bridge, its jump, its crater, its mill, its flowers, its rocks and its mountains. All of it is found in the data of the hole.
import { BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, SphereGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Gate, Hole } from '../../../shared/games/golf/ball.ts';
import { blob, join, paint, WATER, type Islet } from './scenery.ts';

interface Deck { x: number; z: number; ux: number; uz: number; long: number; half: number }

/** Every cm of the way, with its direction. */
export function* steps({ way }: Hole) {
  for (let i = 1; i < way.length; i++) {
    const [ax, az] = way[i - 1], [bx, bz] = way[i], length = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / length, uz = (bz - az) / length;
    for (let s = 0; s < length; s += 0.01) yield { x: ax + ux * s, z: az + uz * s, ux, uz };
  }
}
/** How far the grass goes on to a side, at most `most`. */
function reach(hole: Hole, x: number, z: number, dx: number, dz: number, most: number) {
  let s = 0;
  while (s < most && hole.ground(x + dx * (s + 0.01), z + dz * (s + 0.01)) !== null) s += 0.01;
  return s;
}

/** The bridges: where the way is narrow, with water on both sides. */
export function decks(hole: Hole) {
  const found: Deck[] = [];
  let open = false;
  for (const { x, z, ux, uz } of steps(hole)) {
    const narrow = hole.ground(x, z) !== null && hole.ground(x - uz * 0.8, z + ux * 0.8) === null && hole.ground(x + uz * 0.8, z - ux * 0.8) === null;
    if (narrow && !open) found.push({ x, z, ux, uz, long: 0, half: reach(hole, x, z, -uz, ux, 0.8) });
    if (narrow) found.at(-1)!.long += 0.01;
    open = narrow;
  }
  return found;
}
/** The same hole with water where a bridge is, for drawing the earth and the sea. */
export const without = (hole: Hole, bridges: Deck[]): Hole => ({
  ...hole,
  ground: (x, z) => (bridges.some((b) => {
    const along = (x - b.x) * b.ux + (z - b.z) * b.uz, aside = (z - b.z) * b.ux - (x - b.x) * b.uz;
    return along > 0 && along < b.long && Math.abs(aside) < b.half + 0.02;
  }) ? null : hole.ground(x, z)),
});
/** Planks to roll on, on poles in the water. */
export function planks(hole: Hole, bridges: Deck[]) {
  const parts: BufferGeometry[] = [];
  for (const { x, z, ux, uz, long, half } of bridges) {
    const turn = Math.atan2(ux, uz), n = Math.round(long / 0.3), deep = long / n;
    const put = (part: BufferGeometry, colour: string, aside: number, down: number, along: number) => {
      const px = x + ux * along, pz = z + uz * along;
      parts.push(paint(part.translate(aside, 0, 0).rotateY(turn), colour, px, (hole.ground(px, pz) ?? 0) + down, pz));
    };
    for (let i = 0; i < n; i++) put(new RoundedBoxGeometry(2 * half + 0.1, 0.08, deep - 0.025, 2, 0.02), ['#e9a75c', '#d9954a', '#f3bb75'][(i * 2 + (i % 5 === 0 ? 1 : 0)) % 3], 0, -0.036, (i + 0.5) * deep);
    for (const side of [-1, 1]) {
      put(new BoxGeometry(0.08, 0.1, long), '#a8693a', side * (half - 0.08), -0.12, long / 2);
      for (let i = 0; i < 4; i++) {
        const along = long * (0.05 + 0.3 * i);
        put(new CylinderGeometry(0.07, 0.07, 1.2, 12), '#ffffff', side * (half + 0.12), -0.52, along);
        put(new SphereGeometry(0.1, 14, 10), '#ff6b5e', side * (half + 0.12), 0.1, along);
      }
    }
  }
  return join(parts);
}

/** Arrows up every slope that ends high above the water, and a striped edge where the ball takes off. Null when there is none. */
export function jump(hole: Hole) {
  const parts: BufferGeometry[] = [];
  let up: { x: number; z: number; ux: number; uz: number; y: number }[] = [];
  for (const step of steps(hole)) {
    const y = hole.ground(step.x, step.z), last = up.at(-1);
    if (y !== null) {
      up = last && y > last.y ? [...up, { ...step, y }] : [{ ...step, y }];
      continue;
    }
    up = up.length > 1 && last!.y > 0.3 ? up : [];
    if (!up.length) continue;
    const { x, z, ux, uz } = last!, wide = [-1, 1].map((s) => s * reach(hole, x, z, -uz * s, ux * s, 20)), n = Math.round((wide[1] - wide[0]) / 0.36);
    for (let i = 0; i < n; i++) {
      const aside = wide[0] + ((i + 0.5) * (wide[1] - wide[0])) / n, block = new RoundedBoxGeometry((wide[1] - wide[0]) / n - 0.008, 0.16, 0.13, 2, 0.04);
      parts.push(paint(block.rotateY(Math.atan2(ux, uz)), i % 2 ? '#ffffff' : '#ff4a3d', x - uz * aside + ux * 0.05, last!.y - 0.075, z + ux * aside + uz * 0.05));
    }
    for (let k = 0; k < 3; k++) parts.push(arrow(hole, x, z, ux, uz, 0.55 + 0.75 * k));
    up = [];
  }
  return parts.length ? join(parts) : null;
}
/** One arrow on the grass, its point `back` from (x, z). */
function arrow(hole: Hole, x: number, z: number, ux: number, uz: number, back: number) {
  const at: number[] = [], index: number[] = [], n = 8;
  for (const side of [-1, 1]) for (let i = 0; i <= n; i++) for (const behind of [0, 0.24]) {
    const aside = (side * 0.62 * i) / n, b = back + behind + 0.42 * (i / n), px = x - ux * b - uz * aside, pz = z - uz * b + ux * aside;
    at.push(px, (hole.ground(px, pz) ?? 0) + 0.012, pz);
  }
  for (const [first, turned] of [[0, false], [2 * n + 2, true]] as const) for (let i = 0; i < n; i++) {
    const a = first + 2 * i;
    for (const [p, q, r] of [[a, a + 1, a + 2], [a + 1, a + 3, a + 2]]) index.push(p, ...(turned ? [q, r] : [r, q]));
  }
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(at), 3)).setIndex(index);
  geometry.computeVertexNormals();
  return paint(geometry, '#fff3b0');
}

/** How far the edge of the crater is from the cup, or 0 when the cup is not in one. */
export function crater(hole: Hole) {
  const [cx, cz] = hole.cup, low = hole.ground(cx, cz) ?? 0;
  const edges = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => {
    let far = 0, high = low;
    for (let y; (y = hole.ground(cx + dx * (far + 0.05), cz + dz * (far + 0.05))) !== null && y >= high; far += 0.05) high = y;
    return { far, deep: high - low };
  });
  return edges.every(({ deep }) => deep > 0.3) ? edges.reduce((sum, { far }) => sum + far, 0) / 4 : 0;
}

/** From 0 to 1, always the same for the same `i`. */
const chance = (i: number) => (Math.sin(i * 12.9898) * 43758.5453) % 1 / 2 + 0.5;

/** Flowers on every slope that goes down behind a wall, flat enough to roll over. Null when there is none. */
export function flowers(hole: Hole) {
  const parts: BufferGeometry[] = [];
  for (const [ax, az, bx, bz] of hole.walls) {
    const length = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / length, uz = (bz - az) / length;
    const high = (along: number, aside: number) => hole.ground(ax + ux * along - uz * aside, az + uz * along + ux * aside);
    for (const side of [-1, 1]) {
      const here = high(length / 2, 0.05 * side), low = high(length / 2, 2 * side);
      if (here === null || low === null || high(length / 2, -0.05 * side) === null || here - low < 0.5) continue;
      for (let i = 0; i < length * 16; i++) {
        const along = 0.15 + (length - 0.3) * chance(i), aside = side * (0.25 + 1.6 * chance(i + 500));
        const x = ax + ux * along - uz * aside, z = az + uz * along + ux * aside, size = 0.07 + 0.04 * chance(i + 900);
        const flat = (r: number, up: number, colour: string) => {
          const round = new CircleGeometry(r, 10).rotateX(-Math.PI / 2).translate(x, 0, z), at = round.getAttribute('position');
          for (let k = 0; k < at.count; k++) at.setY(k, (hole.ground(at.getX(k), at.getZ(k)) ?? 0) + up);
          round.computeVertexNormals();
          parts.push(paint(round, colour));
        };
        flat(size, 0.016, ['#ffffff', '#ff8fb3', '#ffe14d', '#c79bff'][i % 4]);
        flat(size * 0.42, 0.022, i % 4 === 2 ? '#ff8a3d' : '#ffc831');
      }
    }
  }
  return parts.length ? join(parts) : null;
}

type Rock = [...Islet, high: number];
/** Where rocks stand in the water when a hole has no walls: low ones beside the way, and high ones so far off that the camera never comes there. */
export function rocks(hole: Hole, places: Islet[]) {
  const found: Rock[] = [], way = [...steps(hole)];
  if (hole.walls.length) return found;
  for (const [every, aside, size, tall] of [[210, 2.8, 0.6, 0.9], [340, 6.8, 1.7, 2.8]]) for (let i = 40; i < way.length; i += every) for (const side of [-1, 1]) {
    const luck = chance(i * side), { x, z, ux, uz } = way[Math.min(way.length - 1, i + Math.floor(60 * luck))], far = aside * (1 + 0.45 * luck);
    const rx = x - uz * far * side, rz = z + ux * far * side, r = size * (0.5 + 0.8 * chance(i * side + 7));
    // At the inside of a bend another part of the way is nearer.
    if (way.some((step) => Math.hypot(step.x - rx, step.z - rz) < far - 0.3) || [...places, ...found].some(([ax, az, ar]) => Math.hypot(ax - rx, az - rz) < ar + r + 0.4)) continue;
    found.push([rx, rz, r, tall * (0.5 + chance(i + side))]);
  }
  return found;
}
/** Layers of red stone, no two rocks of the same shape. */
export const cliffs = (places: Rock[]) => join(places.flatMap(([x, z, r, high], n) => {
  const layers = Math.round(high / 0.28) + 1, wide = (k: number) => r * (1.1 - (0.3 * k) / layers + 0.22 * (chance(n * 9 + k) - 0.5));
  return Array.from({ length: layers }, (_, i) => {
    const layer = new CylinderGeometry(wide(i) * 0.9, wide(i), high / layers + 0.01, 20), at = layer.getAttribute('position');
    for (let k = 0; k < at.count; k++) {
      const a = Math.atan2(at.getZ(k), at.getX(k)), out = 1 + 0.14 * Math.sin(2 * a + n) + 0.08 * Math.sin(3 * a + 2 * n);
      at.setXYZ(k, at.getX(k) * out, at.getY(k), at.getZ(k) * out);
    }
    layer.computeVertexNormals();
    return paint(layer, ['#cf7043', '#e39360', '#bd6340', '#efad78'][(i + n) % 4], x, WATER - 0.1 + ((i + 0.5) * high) / layers, z);
  });
}));

/** Mountains with snow behind a hole that goes over a pass. Null for every other one. */
export function mountains(hole: Hole) {
  const { way, box: [x1, z1, x2] } = hole, high = ([x, z]: Hole['cup']) => hole.ground(x, z) ?? 0, top = Math.max(...way.map(high));
  if (!hole.long || top - Math.max(high(hole.start), high(hole.cup)) < 1) return null;
  const rock = new Color('#b3c0dc'), dark = new Color('#9aa9cb'), snow = new Color('#ffffff'), colour = new Color();
  return join([[x1 - 2, z1 - 22, 7, 6.5], [x1 + 6, z1 - 30, 9, 9], [x2 + 4, z1 - 21, 7, 6], [x2 + 17, z1 - 18, 8, 7.5], [x1 - 16, z1 - 17, 7, 7]].map(([x, z, r, tall], n) => {
    const peak = new ConeGeometry(r, tall, 14, 7).translate(0, tall / 2, 0), at = peak.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const [px, y, pz] = [at.getX(i), at.getY(i), at.getZ(i)], by = 0.78 + 0.44 * chance(Math.round(Math.atan2(pz, px) * 7 + 40) % 44 + Math.round(y * 5) * 3 + n * 17);
      if (y < tall - 0.01) at.setXYZ(i, px * by, y, pz * by);
    }
    // Flat sides, each in one colour.
    const flat = paint(peak.toNonIndexed(), '#ffffff', x, WATER - 0.1, z), place = flat.getAttribute('position'), colours = flat.getAttribute('color');
    for (let i = 0; i < place.count; i += 3) {
      const y = (place.getY(i) + place.getY(i + 1) + place.getY(i + 2)) / 3 / tall;
      colour.copy(y + 0.16 * chance(i + n) > 0.5 ? snow : chance(i) > 0.5 ? rock : dark);
      for (let k = 0; k < 3; k++) colour.toArray(colours.array, (i + k) * 3);
    }
    flat.computeVertexNormals();
    return flat;
  }));
}

// --- The mill, drawn around its own middle: x along the wall, z towards the player ---

const SAILS = 4;
/** How far the sails are turned at `t`. One of them covers the middle of the opening exactly while the gate is shut. */
export const sailTurn = ({ every, shut, late = 0 }: Gate, t: number) => (-((t - late - shut / 2) / every) * 2 * Math.PI) / SAILS;
/** The walls beside the opening, which belong to the mill. */
export const flanks = ({ walls }: Hole, { wall: [ax, az, bx, bz] }: Gate) => walls.filter(([cx, cz, dx, dz]) => (cx === bx && cz === bz) || (dx === ax && dz === az));
/** How high the middle of the sails is. */
export const hub = ({ wall }: Gate) => wall[4] + 0.35;

export function sails(gate: Gate) {
  const parts: BufferGeometry[] = [], long = hub(gate) - 0.03, wide = 2 * Math.tan((Math.PI / SAILS) * (gate.shut / gate.every)), rows = 6;
  for (let k = 0; k < SAILS; k++) {
    for (let i = 0; i < rows; i++) {
      const from = 0.1 + ((long - 0.1) * i) / rows, to = 0.1 + ((long - 0.1) * (i + 1)) / rows, row = new BoxGeometry(1, to - from, 0.1), at = row.getAttribute('position');
      for (let j = 0; j < at.count; j++) {
        const y = -(from + to) / 2 + at.getY(j);
        at.setXY(j, at.getX(j) * wide * -y, y);
      }
      row.computeVertexNormals();
      parts.push(paint(row.rotateZ((k * 2 * Math.PI) / SAILS), i % 2 ? '#ffffff' : '#ff5a4a'));
    }
    parts.push(paint(new BoxGeometry(0.07, long - 0.02, 0.14).translate(0, -long / 2, 0).rotateZ((k * 2 * Math.PI) / SAILS), '#a8693a'));
  }
  parts.push(paint(new SphereGeometry(0.16, 20, 14), '#ffc831', 0, 0, 0.05));
  return join(parts);
}

/** A tower that hangs on the back of the wall, high enough to roll under. */
export function tower(gate: Gate) {
  const y = gate.wall[4], z = -0.68;
  return join([
    paint(new CylinderGeometry(0.55, 0.12, 0.45, 28), '#c98a4b', 0, y - 0.1, z),
    paint(new CylinderGeometry(0.42, 0.55, 1.15, 28), '#fff4dc', 0, y + 0.7, z),
    paint(new CylinderGeometry(0.47, 0.47, 0.08, 28), '#c98a4b', 0, y + 1.29, z),
    paint(new ConeGeometry(0.62, 0.75, 28), '#3f7df0', 0, y + 1.7, z),
    blob(0.08, '#ffc831', 0, y + 2.1, z),
    paint(new CylinderGeometry(0.06, 0.06, 0.6, 12).rotateX(Math.PI / 2), '#a8693a', 0, hub(gate), -0.3),
    paint(new CylinderGeometry(0.13, 0.13, 0.06, 20).rotateX(Math.PI / 2), '#2f6fb5', 0, y + 0.95, z + 0.46),
  ]);
}
