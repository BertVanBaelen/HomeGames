import type { Hole, Push } from '../../../shared/games/golf/ball.ts';

/** Pixels for full force. */
export const FULL = 160;

/** Pull back `dx` and `dy` pixels and the ball goes the other way. Null when that is too little for a shot. */
export function pushOf(dx: number, dy: number, yaw: number): Push | null {
  const length = Math.hypot(dx, dy);
  if (length < 12) return null;
  // A hair less than full, so rounding never makes it longer than 1.
  const force = (1 - 1e-12) / Math.max(length, FULL), sin = Math.sin(yaw), cos = Math.cos(yaw);
  return [-(dx * cos + dy * sin) * force, (dx * sin - dy * cos) * force];
}

/** Five dots on the ground past the point of the arrow, which is `tip` from the ball at (x, z). They only show the direction, so they know nothing of the force, the walls or the cup. Null where there is no ground. */
export const dotsAt = ({ ground }: Hole, x: number, z: number, ux: number, uz: number, tip: number) => Array.from({ length: 5 }, (_, i) => {
  const far = tip + 0.3 * (i + 1), px = x + ux * far, pz = z + uz * far, y = ground(px, pz);
  return y === null ? null : { x: px, y, z: pz, size: 1 - 0.15 * i };
});
