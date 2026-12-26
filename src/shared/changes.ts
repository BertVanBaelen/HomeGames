/** What differs between two versions of the same data: a new value inside a list, or the keys below which something changed. An empty list takes the value away. */
export type Change = [value?: unknown] | { [key: string]: Change };

const branches = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** What has to change in `a` to make it `b`, or null when nothing does. */
export function changes(a: unknown, b: unknown): Change | null {
  if (a === b) return null;
  // The keys of a list are only comparable while it stays as long.
  if (!branches(a) || !branches(b) || Array.isArray(a) !== Array.isArray(b) || (Array.isArray(a) && a.length !== b.length)) return b === undefined ? [] : [b];
  const all: Record<string, Change> = {};
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const change = changes(a[key], b[key]);
    if (change) all[key] = change;
  }
  return Object.keys(all).length ? all : null;
}

/** Whatever did not change stays the same object, so React can tell. */
export function apply(a: any, change: Change): any {
  if (Array.isArray(change)) return change[0];
  const next = Array.isArray(a) ? [...a] : { ...a };
  for (const [key, inside] of Object.entries(change)) next[key] = apply(next[key], inside);
  return next;
}
