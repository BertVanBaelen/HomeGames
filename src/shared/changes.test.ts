import { expect, test } from 'vitest';
import { apply, changes } from './changes.ts';

/** What the other side makes of it, after a trip as text. */
const over = (a: unknown, b: unknown) => {
  const change = changes(a, b);
  return change ? apply(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(change))) : a;
};

test('nothing to say when nothing changed', () => {
  const same = () => ({ a: 1, b: [1, { c: null }], d: {}, e: undefined });
  expect(changes(same(), same())).toBeNull();
  expect([changes(null, null), changes(1, 1), changes([], [])]).toEqual([null, null, null]);
});

test('only what changed is in it, and the rest stays the same object', () => {
  const a = { me: { name: 'Noor' }, group: [{ n: 'Sam', p: 1 }, { n: 'Tim', p: 1 }] }, b = { me: { name: 'Noor' }, group: [{ n: 'Sam', p: 1 }, { n: 'Tim', p: 2 }] };
  const change = changes(a, b)!, next = apply(a, change);
  expect(change).toEqual({ group: { 1: { p: [2] } } });
  expect(next).toEqual(b);
  expect([next.me === a.me, next.group[0] === a.group[0], next.group[1] === a.group[1]]).toEqual([true, true, false]);
  expect(a.group[1].p).toBe(1);
});

test('values that come, go, become null or change kind', () => {
  for (const [a, b] of [
    [{ x: 1 }, {}], [{}, { x: 1 }], [{ x: undefined }, { x: { y: 1 } }], [{ x: { y: 1 } }, { x: undefined }], [{ x: { y: 1 } }, { x: null }], [{ x: null }, { x: [] }],
    [{ x: [1, 2] }, { x: [1] }], [{ x: [1] }, { x: [1, 2] }], [{ x: [1, 2] }, { x: { 0: 1, 1: 2 } }], [{ x: [[1], 2] }, { x: [[2], 2] }], [{ x: [] }, { x: [undefined] }], [1, { x: 1 }],
  ]) expect(JSON.stringify(over(a, b)), JSON.stringify([a, b])).toBe(JSON.stringify(b));
});

test('two thousand random pairs arrive as they were sent', () => {
  const any = (deep: number): unknown => {
    const n = Math.floor(Math.random() * (deep ? 7 : 4));
    if (n < 4) return [null, Math.floor(Math.random() * 3), 'ab'[n % 2], true][n];
    const inside = Array.from({ length: Math.floor(Math.random() * 4) }, () => any(deep - 1));
    return n === 4 ? inside : Object.fromEntries(inside.map((v) => ['xyz'[Math.floor(Math.random() * 3)], v]));
  };
  for (let i = 0; i < 2000; i++) {
    const a = any(4), b = any(4);
    expect(over(a, b)).toEqual(b);
  }
});
