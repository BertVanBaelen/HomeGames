import { expect, test } from 'vitest';
import type { Member } from './protocol.ts';
import { ranking, upcoming } from './ranking.ts';

const group = (presences: string): Member[] => [...presences].map((p, i) => ({ name: `P${i}`, presence: p === 'g' ? 'gone' : p === 'a' ? 'away' : 'here' }));
const places = (presences: string, view: Parameters<typeof ranking>[1]) => ranking(group(presences), view).map(({ seat, place }) => [seat, place]);

test('in a quiz the most right answers win, and equal is the same place', () => {
  expect(places('hhhhh', { scores: [3, 5, 5, 0, 3] })).toEqual([[1, 1], [2, 1], [0, 3], [4, 3], [3, 5]]);
  expect(places('hhh', { scores: [0, 0, 0] })).toEqual([[0, 1], [1, 1], [2, 1]]);
});
test('in Uno who is out comes first, in that order, and then who has the fewest cards', () => {
  expect(places('hhhhh', { scores: [7, 0, 2, 0, 2], out: [3, 1] })).toEqual([[3, 1], [1, 2], [2, 3], [4, 3], [0, 5]]);
});
test('who left during the game has nothing any more and does not count, unless they were out already; who is away for a moment does', () => {
  expect(places('hgah', { scores: [1, 0, 4, 2] })).toEqual([[2, 1], [3, 2], [0, 3]]);
  expect(places('hggh', { scores: [4, 0, 0, 2], out: [2] })).toEqual([[2, 1], [3, 2], [0, 3]]);
});
test('who leaves after the end keeps the place', () => {
  expect(places('hgh', { scores: [1, 9, 4] })).toEqual([[1, 1], [2, 2], [0, 3]]);
});
test('who has a turn when, both ways around and without who has no cards', () => {
  expect(upcoming({ scores: [7, 7, 0, 7, 7], turn: 3, dir: 1 })).toEqual([3, 4, 0, 1]);
  expect(upcoming({ scores: [7, 7, 0, 7, 7], turn: 3, dir: -1 })).toEqual([3, 1, 0, 4]);
  expect(upcoming({ scores: [7, 0], turn: null, dir: 1 })).toEqual([]);
});
test('a second look tells equal scores apart, and only those; equal there too is the same place', () => {
  const none = Number.MAX_SAFE_INTEGER;
  expect(places('hhhhh', { scores: [3, 5, 5, 3, 3], ties: [2, none, 4, none, none] })).toEqual([[2, 1], [1, 2], [0, 3], [3, 4], [4, 4]]);
  expect(places('hgh', { scores: [0, 0, 0], ties: [none, 1, none] })).toEqual([[0, 1], [2, 1]]);
});
test('in golf the fewest strokes win, then the least time, and who left does not count', () => {
  expect(places('hhh', { scores: [12, 11, 12], ties: [900, 5000, 800], fewest: true })).toEqual([[1, 1], [2, 2], [0, 3]]);
  expect(places('hgh', { scores: [12, 0, 11], ties: [900, 0, 800], fewest: true })).toEqual([[2, 1], [0, 2]]);
});
