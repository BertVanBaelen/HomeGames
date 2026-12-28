import { expect, test } from 'vitest';
import type { SeaView } from '../../shared/protocol.ts';
import { playSolo, soloRoom, startSolo, type Solo } from '../../shared/solo.ts';
import { zeeslag } from '../../shared/games/zeeslag.ts';
import { replay, type Replay } from './replay.ts';

const ROWS = [5, 4, 3, 3, 2].map((n, i) => Array.from({ length: n }, (_, x) => i * 10 + x));
/** Noor shoots at `shots[0]`, the computer at `shots[1]`. */
const game = (shots: [number[], number[]], round = 1): Solo => ({ ...startSolo({ game: 'zeeslag', region: null, type: 'klassiek' }), round, state: { type: 'klassiek', ships: [ROWS, ROWS], ready: [true, true], shots, turn: 0, left: 1, last: null } });
const room = (...args: Parameters<typeof game>) => soloRoom(game(...args));
const from = (seen = room([[], []])): Replay => ({ seen, coming: [], strike: null, landed: false });
const shotsSeen = ({ seen }: Replay) => [(seen.view as SeaView).theirs.shots.length, (seen.view as SeaView).mine.shots.length];

test('the outcome stays hidden until the shot lands, and the answer of the other one waits', () => {
  const solo = game([[], []]), mine = playSolo(solo, { t: 'move', move: 40 })!;
  let now = replay(from(soloRoom(solo)), soloRoom(mine));
  expect(now.strike).toEqual({ by: 0, at: 40, hit: true, sunk: null });
  expect(shotsSeen(now)).toEqual([0, 0]);
  now = replay(now, soloRoom({ ...mine, state: zeeslag.move(mine.state, 1, 99) }));
  expect([now.strike!.at, ...shotsSeen(now)]).toEqual([40, 0, 0]);
  now = replay(now, 'land');
  expect([now.landed, ...shotsSeen(now)]).toEqual([true, 1, 0]);
  now = replay(now, 'end');
  expect([now.strike, now.landed]).toEqual([{ by: 1, at: 99, hit: false, sunk: null }, false]);
  // Skipping it before it lands also shows what it did.
  now = replay(now, 'end');
  expect([now.strike, ...shotsSeen(now)]).toEqual([null, 1, 1]);
});

test('a ship that goes down comes along', () => {
  expect(replay(from(room([[40], []])), room([[40, 41], []])).strike).toEqual({ by: 0, at: 41, hit: true, sunk: [40, 41] });
});

test('nothing flies after a new round, several shots at once, or when nobody shot', () => {
  for (const next of [room([[], []], 2), room([[1, 2], [3]]), room([[1], []])]) {
    const now = replay(from(room([[1], []])), next);
    expect([now.seen, now.strike]).toEqual([next, null]);
  }
});
