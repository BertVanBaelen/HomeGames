import type { Push } from '../../../shared/games/golf/ball.ts';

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
