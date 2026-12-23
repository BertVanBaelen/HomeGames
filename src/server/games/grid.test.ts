import { describe, expect, test } from 'vitest';
import type { Seat } from '../../shared/protocol.ts';
import type { GridState } from './grid.ts';
import { oxo } from './oxo.ts';
import { pick } from './types.ts';
import { vier } from './vier.ts';

const X = 0, O = 1, _ = null;
const JUNK = [null, undefined, 'x', 9.5, -1, 99, NaN, {}, [], { play: 1 }];
/** Plays alternating moves from an empty board. */
const play = (game: typeof oxo, moves: number[]) => moves.reduce<GridState>((s, m, i) => game.move(s, (i % 2) as Seat, m)!, game.start(0, false));

describe('OXO', () => {
  test.each([[[0, 3, 1, 4, 2]], [[0, 1, 3, 2, 6]], [[0, 1, 4, 2, 8]], [[2, 0, 4, 1, 6]]])('three in a row wins: %j', (moves) => {
    const s = play(oxo, moves);
    expect(oxo.result(s)).toBe(0);
    expect(oxo.turn(s)).toBeNull();
    expect(oxo.move(s, 1, 5)).toBeNull();
    expect((oxo.view(s, 0) as { line: number[] }).line).toHaveLength(3);
  });
  test('a full board is a draw', () => expect(oxo.result(play(oxo, [0, 1, 2, 4, 3, 5, 7, 6, 8]))).toBe('draw'));
  test('refuses the wrong turn, a taken cell and junk', () => {
    const s = oxo.move(oxo.start(0, false), 0, 4)!;
    expect(oxo.move(s, 0, 0)).toBeNull();
    expect(oxo.move(s, 1, 4)).toBeNull();
    for (const junk of JUNK) expect(oxo.move(s, 1, junk)).toBeNull();
  });
  test('the computer wins if it can, else blocks', () => {
    for (let i = 0; i < 30; i++) {
      expect(oxo.bot!({ board: [O, O, _, X, X, _, _, _, _], turn: 1 })).toBe(2);
      expect(oxo.bot!({ board: [X, X, _, _, O, _, _, _, _], turn: 1 })).toBe(2);
    }
  });
});

describe('4 op een rij', () => {
  test.each([[[0, 0, 1, 1, 2, 2, 3]], [[0, 1, 0, 1, 0, 1, 0]], [[0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]], [[6, 5, 5, 4, 4, 3, 4, 3, 3, 0, 3]]])('four in a row wins: %j', (moves) => {
    const s = play(vier, moves);
    expect(vier.result(s)).toBe(0);
    expect((vier.view(s, 0) as { line: number[] }).line).toHaveLength(4);
  });
  test('discs fall down; a full column and junk are refused', () => {
    let s = play(vier, [3, 3, 3, 3, 3, 3]);
    expect(s.board[5 * 7 + 3]).toBe(0);
    expect(s.board[3]).toBe(1);
    expect(vier.move(s, 0, 3)).toBeNull();
    for (const junk of [...JUNK, 7]) expect(vier.move(s, 0, junk)).toBeNull();
  });
  test('the computer wins, blocks and never hands over the win when it can avoid it', () => {
    expect(vier.bot!(play(vier, [0, 6, 1, 6, 5, 6, 5]))).toBe(6);
    expect([3]).toContain(vier.bot!(play(vier, [0, 6, 1, 6, 2])));
    for (let g = 0; g < 200; g++) {
      let s = vier.start(0, true);
      while (vier.result(s) === null) {
        if (s.turn === 0) {
          s = vier.move(s, 0, pick([0, 1, 2, 3, 4, 5, 6].filter((c) => vier.move(s, 0, c))))!;
          continue;
        }
        const wins = (t: GridState) => [0, 1, 2, 3, 4, 5, 6].filter((c) => { const n = vier.move(t, 0, c); return n && vier.result(n) === 0; });
        const options = [0, 1, 2, 3, 4, 5, 6].map((c) => vier.move(s, 1, c)).filter((n) => n !== null);
        const safe = options.some((n) => vier.result(n) !== null || !wins(n).length);
        s = vier.move(s, 1, vier.bot!(s))!;
        if (safe) expect(vier.result(s) !== null || !wins(s).length).toBe(true);
      }
    }
  });
});

test('300 random games end and the computer always moves legally', () => {
  for (const [game, size] of [[oxo, 9], [vier, 7]] as const)
    for (let g = 0; g < 300; g++) {
      let s = game.start((g % 2) as Seat, true), n = 0;
      while (game.result(s) === null) {
        const next = s.turn === 1 ? game.move(s, 1, game.bot!(s)) : game.move(s, 0, Math.floor(Math.random() * size));
        if (s.turn === 1) expect(next).not.toBeNull();
        s = next ?? s;
        expect(n++).toBeLessThan(2000);
      }
    }
});
