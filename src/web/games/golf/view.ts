// Which part of a long hole the view from above shows.
import type { Hole, Spot } from '../../../shared/games/golf/ball.ts';
import { mix } from './scenery.ts';

/** The size of that part, what stays free around the ball in it, and how far a full shot goes. All in metres. */
const MOST = 16, FREE = 1.5, SHOT = 20;

/** The box around the ball and around where a full shot along the way goes, as far as that fits. `way` has a place for every cm. */
export function part({ box: [x1, z1, x2, z2] }: Hole, way: { x: number; z: number }[], x: number, z: number): Hole['box'] {
  let near = 0, least = Infinity;
  for (let i = 0; i < way.length; i++) {
    const far = (way[i].x - x) ** 2 + (way[i].z - z) ** 2;
    if (far < least) [near, least] = [i, far];
  }
  // Each direction by itself: else the view jumps aside as soon as a corner comes near enough.
  const side = (at: number, of: 'x' | 'z', from: number, to: number) => {
    const size = Math.min(MOST, to - from);
    let low = at, high = at;
    for (let i = near; i < Math.min(way.length, near + SHOT * 100); i++) {
      const a = Math.min(low, way[i][of]), b = Math.max(high, way[i][of]);
      if (b - a > MOST - 2 * FREE) break;
      [low, high] = [a, b];
    }
    const start = Math.max(from, Math.min(to - size, (low + high - size) / 2));
    return [start, start + size];
  };
  const [ax, bx] = side(x, 'x', x1, x2), [az, bz] = side(z, 'z', z1, z2);
  return [ax, az, bx, bz];
}

/** What shows of it now. It glides along with the ball, but is there at once when nothing showed yet or when the whole hole does. Null without a ball so far. */
export function glide(seen: Hole['box'] | null, hole: Hole, way: { x: number; z: number }[], spot: Spot | undefined, whole: number, dt: number): Hole['box'] | null {
  if (!spot) return seen;
  const to = part(hole, way, spot[0], spot[2]);
  return seen && whole < 1 ? (seen.map((side, i) => mix(side, to[i], 1 - Math.exp(-6 * dt))) as Hole['box']) : to;
}
