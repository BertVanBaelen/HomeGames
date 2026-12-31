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

/** To the right, half a circle back around (6, -2.5), to the left, half a circle around (0, -7.5) and to the right again. In the curves the outside is 0.8 high: from more than that a ball on the moon too often flies over the wall. */
function snake(x: number, z: number): number | null {
  // Half a turn around (3, -5) puts it on itself, so `past`, how far it is in the curve, works for both ends as well.
  const right = z > -2.5 || (z > -7.5 && x > 3), past = right ? x - 6 : -x, aside = right ? z + 2.5 : z + 7.5;
  const across = (Math.sqrt(Math.max(0, past) * Math.max(0, past) + aside * aside) - 1) / 3;
  return past < -8 || across < -1e-9 || across > 1 + 1e-9 ? null : 0.8 * smooth(1 + past / 3) * across * across;
}
/** Places on half a circle around (x, z), from its far side towards the start back to its other side. `side` is 1 when it goes by the right. */
const half = (x: number, z: number, r: number, side: number) => Array.from({ length: 4 * r + 9 }, (_, i): Place => {
  const n = 2 * r + 4, b = n - i, a = n - Math.abs(b), length = Math.sqrt(a * a + b * b);
  return [x + (side * r * a) / length, z + (r * b) / length];
});

/** A cone of 1.6 high with the cup in its crater. */
function cone(x: number, z: number): number | null {
  if (x < -4 || x > 4 || z < -14 || z > 2) return null;
  const far = Math.sqrt(x * x + (z + 9) * (z + 9)), up = Math.max(0, (3.5 - far) / 2.2);
  // Steep up to a sharp edge, so a ball falls into the crater or back, but does not stay on top.
  return far < 1.3 ? 1.0 + 0.6 * Math.max(0, (far - 0.35) / 0.95) : 1.6 * up * up * (2 - up);
}

/** Three levels of 7.5 long, each 0.8 lower than the one before. */
function terraces(x: number, z: number): number | null {
  return x < -2.5 || x > 2.5 || z < -24.5 || z > 2 ? null : 1.6 - 0.8 * smooth((-5.5 - z) / 2) - 0.8 * smooth((-15 - z) / 2);
}

/** The ramp of `schans` twice, the second 2 to the right, and a wider island behind 1.5 of water. */
function isles(x: number, z: number): number | null {
  if (z >= -16) return z < -7 ? ramp(x - 2, z + 10) : ramp(x, z);
  return x < -3 || x > 3 || z > -17.5 || z < -25 ? null : 0;
}

/** The start, two bends of 40 degrees and the cup of `kloof`. */
const GORGE: Place[] = [[0, 0], [0, -9], [6.4, -16.6], [6.4, -25.6]];
/** A path of 2 wide with a round place of 4 at each bend. Its sides are 0.35 higher, so a soft ball stays on it, and none lies still at the edge. */
function gorge(x: number, z: number): number | null {
  let off = Infinity; // 0 in the middle and 1 at the edge
  for (let i = 1; i < 4; i++) {
    const [ax, az] = GORGE[i - 1], [bx, bz] = GORGE[i], dx = bx - ax, dz = bz - az;
    const part = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const px = x - ax - part * dx, pz = z - az - part * dz;
    off = Math.min(off, Math.sqrt(px * px + pz * pz));
    if (i < 3) off = Math.min(off, Math.sqrt((x - bx) * (x - bx) + (z - bz) * (z - bz)) / 2);
  }
  return off > 1 ? null : 0.35 * off * off;
}

/** Up in two steps of 0.75, half a circle around (2.75, -16) at 1.5 high, and down to a green of 6 by 6. */
function pass(x: number, z: number): number | null {
  if (x > 2.75 && z > -9) return x < 3.75 || x > 9.75 || z > -3 ? null : 0;
  const aside = x - 2.75, past = Math.min(0, z + 16), across = (Math.sqrt(aside * aside + past * past) - 1) / 3.5;
  if (across < -1e-9 || across > 1 + 1e-9 || z > 1.5) return null;
  // The first step ends 0.2 too high: on ice a ball that does not make the second one would else roll on to the start.
  const high = x > 2.75 ? 1.5 * smooth((-9.5 - z) / 6) : 0.95 * smooth((-4 - z) / 2.5) - 0.2 * smooth(-6.5 - z) + 0.75 * smooth((-10.5 - z) / 2.5);
  return high + 0.3 * smooth((-14 - z) / 2) * across * across;
}
/** Places on half a circle around (2.75, -16), from the way up to the way down. */
const over = (r: number) => half(0, 0, r, 1).map(([x, z]): Place => [2.75 - z, -16 - x]);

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
    gates: [{ wall: [-0.5, -7, 0.5, -7, 1.5], every: 1500, shut: 600 }],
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
  slang: {
    name: 'Slang',
    long: true,
    start: [0, 0],
    cup: [6, -10],
    ground: snake,
    walls: [
      ...along(0.4, [-2, -1.5], [-2, 1.5], ...half(6, -2.5, 4, 1), ...half(0, -7.5, 1, -1), [8, -8.5], [8, -11.5]),
      ...along(0.4, [-2, -1.5], ...half(6, -2.5, 1, 1), ...half(0, -7.5, 4, -1), [8, -11.5]),
    ],
    way: [[0, 0], ...half(6, -2.5, 2.5, 1), ...half(0, -7.5, 2.5, -1), [6, -10]],
    box: [-4, -11.5, 10, 1.5],
  },
  'dubbele-molen': {
    name: 'Dubbele molen',
    long: true,
    start: [0, 0],
    cup: [0, -21],
    ground: (x, z) => (x < -2.5 || x > 2.5 || z < -23 || z > 2 ? null : 0),
    walls: [
      ...along(0.4, [-2.5, 2], [2.5, 2], [2.5, -23], [-2.5, -23], [-2.5, 2]),
      [-2.5, -7, -1.9, -7, 1.5],
      [-0.5, -7, 2.5, -7, 1.5],
      [-2.5, -16, 0.5, -16, 1.5],
      [1.9, -16, 2.5, -16, 1.5],
    ],
    gates: [
      { wall: [-1.9, -7, -0.5, -7, 1.5], every: 1500, shut: 600 },
      { wall: [0.5, -16, 1.9, -16, 1.5], every: 2100, shut: 800 },
    ],
    way: [[0, 0], [-1.2, -7], [1.2, -16], [0, -21]],
    box: [-2.5, -23, 2.5, 2],
  },
  terrassen: {
    name: 'Terrassen',
    long: true,
    start: [0, 0],
    cup: [-1.6, -19],
    ground: terraces,
    walls: [
      ...along(0.4, [-2.5, 2], [2.5, 2], [2.5, -24.5], [-2.5, -24.5], [-2.5, 2]),
      // Each goes on along the slope: else one shot from wall to wall passes both.
      ...along(0.4, [2.5, -5.5], [-0.5, -5.5], [-0.5, -11]),
      ...along(0.4, [-2.5, -15], [0.5, -15], [0.5, -20]),
    ],
    way: [[0, 0], [-1.5, -5], [-1.5, -11.8], [1.5, -14.5], [1.5, -21.5], [-0.4, -21.5], [-1.6, -19]],
    box: [-2.5, -24.5, 2.5, 2],
  },
  eilanden: {
    name: 'Eilanden',
    long: true,
    start: [0, 0],
    cup: [-2.2, -18.6],
    ground: isles,
    walls: [
      ...along(0.4, [-2, -6], [-2, 2], [2, 2], [2, -6]),
      ...along(0.4, [0, -8], [0, -16]),
      ...along(0.4, [4, -8], [4, -16]),
      ...along(0.4, [3, -17.5], [3, -25], [-3, -25], [-3, -17.5]),
    ],
    way: [[0, 0], [1, -5], [1, -18.6], [-2.2, -18.6]],
    box: [-3, -25, 4, 2],
  },
  kloof: {
    name: 'Kloof',
    long: true,
    start: [0, 0],
    cup: [6.4, -25.6],
    ground: gorge,
    walls: [],
    way: GORGE,
    box: [-2, -26.6, 8.4, 1],
  },
  bergpas: {
    name: 'Bergpas',
    long: true,
    start: [0, 0],
    cup: [8.7, -7.8],
    ground: pass,
    walls: [
      ...along(0.4, [1.75, 1.5], [-1.75, 1.5], ...over(4.5), [7.25, -9], [9.75, -9], [9.75, -3], [3.75, -3]),
      // A little wider than the hole in the middle: a straight piece between two places on its edge would hang over the water.
      ...along(0.4, [1.75, 1.5], ...over(1.02), [3.75, -3]),
    ],
    way: [[0, 0], ...over(2.75), [5.5, -7.5], [8.7, -7.8]],
    box: [-1.75, -20.5, 9.75, 1.5],
  },
};
