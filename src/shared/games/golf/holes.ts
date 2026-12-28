import type { Feel, Hole } from './ball.ts';

export const FEELS: Record<string, Feel> = {
  klassiek: { gravity: 9.81, friction: 2 },
  lang: { gravity: 9.81, friction: 2 },
  ijs: { gravity: 9.81, friction: 0.9 },
  // More friction than 1.7, half the gravity, would hold a ball on any slope.
  maan: { gravity: 3.4, friction: 1 },
};

type Place = Hole['cup'];
/** Walls from each place to the next. */
const along = (high: number, ...places: Place[]) => places.slice(1).map(([x, z], i): Hole['walls'][number] => [...places[i], x, z, high]);
/** From 0 to 1 while `x` goes from 0 to 1, level at both ends. */
const smooth = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

/** A ridge of 1.2 high across the whole width, halfway to the cup. */
function ridge(x: number, z: number): number | null {
  if (x < -3 || x > 3 || z < -14 || z > 2) return null;
  const away = (z + 6) / 2.5, rise = Math.max(0, 1 - away * away);
  return 1.2 * rise * rise;
}

/** Water from z = -4 to -10, with a bridge and a wider way around it on the right. */
function river(x: number, z: number): number | null {
  if (x < -2.5 || x > 5.75 || z < -15 || z > 2) return null;
  return z < -4 && z > -10 && x < 4.25 && (x < -0.5 || x > 0.5) ? null : 0;
}

/** A ramp of 0.9 high, and grass again behind 2 of water. */
function ramp(x: number, z: number): number | null {
  if (x < -2 || x > 2 || z < -16 || z > 2 || (z < -6 && z > -8)) return null;
  const up = z < -6 ? 0 : Math.max(0, (-3 - z) / 3);
  return 0.9 * up * up * (2 - up);
}

/** Straight on, a quarter circle around (5, -8) and straight on to the right. In the curve the outside is 1 high. */
function curve(x: number, z: number): number | null {
  let across, bend = 1; // 0 at the inside and 1 at the outside; how much of the curve's shape there is
  if (z > -8 && x < 5) {
    across = (1.5 - x) / 3;
    bend = smooth((-5 - z) / 3);
    if (z > 2) return null;
  } else if (x >= 5) {
    across = (-11.5 - z) / 3;
    bend = smooth((8 - x) / 3);
    if (x > 10) return null;
  } else across = (Math.sqrt((x - 5) * (x - 5) + (z + 8) * (z + 8)) - 3.5) / 3;
  // A little room, so a corner of the wall is never above the water by rounding.
  return across < -1e-9 || across > 1 + 1e-9 ? null : bend * across * across;
}
/** Places on a quarter circle around (5, -8). */
const quarter = (r: number) => Array.from({ length: 13 }, (_, i): Place => {
  const a = 12 - i, length = Math.sqrt(a * a + i * i);
  return [5 - (r * a) / length, -8 - (r * i) / length];
});

/** A cone of 1.6 high with the cup in its crater. */
function cone(x: number, z: number): number | null {
  if (x < -4 || x > 4 || z < -14 || z > 2) return null;
  const far = Math.sqrt(x * x + (z + 9) * (z + 9)), up = Math.max(0, (3.5 - far) / 2.2);
  // Steep up to a sharp edge, so a ball falls into the crater or back, but does not stay on top.
  return far < 1.3 ? 1.0 + 0.6 * Math.max(0, (far - 0.35) / 0.95) : 1.6 * up * up * (2 - up);
}

export const HOLES: Record<string, Hole> = {
  heuvel: {
    name: 'Heuvel',
    start: [0, 0],
    cup: [0, -12],
    ground: ridge,
    walls: [
      [-3, 2, 3, 2, 0.4],
      [3, 2, 3, -14, 0.4],
      [3, -14, -3, -14, 0.4],
      [-3, -14, -3, 2, 0.4],
    ],
    way: [[0, 0], [0, -12]],
    box: [-3, -14, 3, 2],
  },
  brug: {
    name: 'Brug',
    start: [0, 0],
    cup: [0, -13],
    ground: river,
    walls: [
      ...along(0.4, [-2.5, -4], [-2.5, 2], [5.75, 2], [5.75, -15], [-2.5, -15], [-2.5, -10]),
      // Its wood stands over the water, so it stays the radius of a ball away from the grass before and behind it.
      ...along(0.4, [4.25, -4.12], [4.25, -9.88]),
    ],
    way: [[0, 0], [0, -13]],
    box: [-2.5, -15, 5.75, 2],
  },
  molen: {
    name: 'Molen',
    start: [0, 0],
    cup: [0, -12],
    ground: (x, z) => (x < -2.5 || x > 2.5 || z < -14 || z > 2 ? null : 0),
    walls: [
      ...along(0.4, [-2.5, 2], [2.5, 2], [2.5, -14], [-2.5, -14], [-2.5, 2]),
      [-2.5, -7, -0.5, -7, 1.5],
      [0.5, -7, 2.5, -7, 1.5],
    ],
    gate: { wall: [-0.5, -7, 0.5, -7, 1.5], every: 1500, shut: 600 },
    way: [[0, 0], [0, -12]],
    box: [-2.5, -14, 2.5, 2],
  },
  schans: {
    name: 'Schans',
    start: [0, 0],
    cup: [0, -12.5],
    ground: ramp,
    walls: [
      ...along(0.4, [-2, -6], [-2, 2], [2, 2], [2, -6]),
      ...along(0.4, [2, -8], [2, -16], [-2, -16], [-2, -8]),
    ],
    way: [[0, 0], [0, -12.5]],
    box: [-2, -16, 2, 2],
  },
  bocht: {
    name: 'Bocht',
    start: [0, 0],
    cup: [9, -13],
    ground: curve,
    walls: [
      ...along(0.4, [1.5, 2], [-1.5, 2], ...quarter(6.5), [10, -14.5], [10, -11.5]),
      ...along(0.4, [1.5, 2], ...quarter(3.5), [10, -11.5]),
    ],
    way: [[0, 0], ...quarter(5), [9, -13]],
    box: [-1.5, -14.5, 10, 2],
  },
  vulkaan: {
    name: 'Vulkaan',
    start: [0, 0],
    cup: [0, -9],
    ground: cone,
    walls: along(0.4, [-4, 2], [4, 2], [4, -14], [-4, -14], [-4, 2]),
    way: [[0, 0], [0, -9]],
    box: [-4, -14, 4, 2],
  },
};
