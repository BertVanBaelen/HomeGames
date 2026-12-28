/** `level` 0 is the best one. `before` is how long a picture took at the level before, right after a step down. */
export interface Quality { level: number; before: number | null; held: boolean }
/** A new hole starts with this, at the level the device already had. */
export const FULL_QUALITY: Quality = { level: 0, before: null, held: false };

/** After every 60 pictures of `average` ms. A step down has to help: a phone that is held at 30 pictures per second is not slow, so it keeps its sharpness and shadows. */
export function judge(q: Quality, average: number, last: number): Quality {
  if (q.held) return q;
  if (q.before !== null && average > q.before * 0.9) return { level: q.level - 1, before: null, held: true };
  return average > 22 && q.level < last ? { level: q.level + 1, before: average, held: false } : { ...q, before: null };
}
