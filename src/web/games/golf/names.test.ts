import { expect, test } from 'vitest';
import { untangle, type Tag } from './names.ts';

/** A name of 60 by 20 pixels. */
const tag = (x: number, y: number, rank: number, shown = false): Tag => ({ x, y, wide: 60, tall: 20, rank, shown });
const shown = (...tags: Tag[]) => { untangle([...tags]); return tags.map((t) => t.shown); };

test('names that do not cover each other all show', () => {
  expect(shown(tag(0, 0, 3), tag(100, 0, 1), tag(0, 50, 2))).toEqual([true, true, true]);
});
test('of names that cover each other the nearest one shows, and one that is not drawn hides nobody', () => {
  expect(shown(tag(0, 0, 3), tag(30, 5, 1), tag(60, 0, 2), tag(100, 0, 4))).toEqual([false, true, false, true]);
  expect(shown(tag(0, 0, Infinity, true), tag(0, 0, 5))).toEqual([false, true]);
});
test('who leads goes before the other names, and the names next to it make room', () => {
  expect(shown(tag(0, 0, 0.1), tag(10, 0, -1), tag(200, 0, 9))).toEqual([false, true, true]);
});
test('nothing covers your own ball', () => {
  const own: Tag = { x: 0, y: 0, wide: 16, tall: 16, rank: -2, shown: true };
  expect(shown(own, tag(20, 5, 1), tag(20, 40, 2))).toEqual([true, false, true]);
  // Not even the name of who leads, and then the next one may show.
  expect(shown(own, tag(20, 5, -1), tag(50, 5, 2))).toEqual([true, false, true]);
});
test('a name that only just fits does not come and go', () => {
  const near = tag(0, 0, 1), edge = tag(63, 0, 2);
  expect(shown(near, edge)).toEqual([true, false]);
  expect(shown(near, tag(63, 0, 2, true))).toEqual([true, true]);
});
