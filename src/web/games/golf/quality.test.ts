import { expect, test } from 'vitest';
import { FULL_QUALITY, judge } from './quality.ts';

/** How long a picture takes at every level, from sharp to simple, and what the device ends with. */
function play(times: number[], holes = 1) {
  let q = FULL_QUALITY;
  const levels: number[] = [];
  for (let hole = 0; hole < holes; hole++) {
    q = { ...FULL_QUALITY, level: q.level };
    for (let i = 0; i < 20; i++) levels.push((q = judge(q, times[q.level], times.length - 1)).level);
  }
  return levels;
}

test('a device that keeps up keeps everything', () => {
  expect(new Set(play([16.7, 16.7, 16.7, 16.7]))).toEqual(new Set([0]));
});

test('a phone that is held at 30 pictures per second tries one step, and takes it back for the rest of the hole', () => {
  expect(play([33.3, 33.3, 33.3, 33.3])).toEqual([1, ...Array(19).fill(0)]);
  expect(play([33.3, 33.3, 33.3, 33.3], 2).slice(20)).toEqual([1, ...Array(19).fill(0)]);
});

test('a slow device steps down until it keeps up, and does not go back', () => {
  expect(play([60, 40, 20, 15])).toEqual([1, ...Array(19).fill(2)]);
  expect(play([100, 80, 60, 40]).slice(0, 4)).toEqual([1, 2, 3, 3]);
  expect(play([60, 40, 20, 15], 2).slice(20)).toEqual(Array(20).fill(2));
});

test('only the step that does not help is taken back', () => {
  expect(play([50, 33.3, 33.3, 33.3])).toEqual([1, 2, ...Array(18).fill(1)]);
  // 9% faster is not enough, 11% is.
  expect(play([50, 45.5]).at(-1)).toBe(0);
  expect(play([50, 44.5]).at(-1)).toBe(1);
});
