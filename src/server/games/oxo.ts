import type { Seat } from '../../shared/protocol.ts';
import { gridGame, lines, winningLine, type Board } from './grid.ts';
import { other, pick } from './types.ts';

const LINES = lines(3, 3, 3);
const free = (b: Board) => b.flatMap((c, i) => (c === null ? [i] : []));

// At most a few thousand boards exist; without this an empty board blocks the server for a moment.
const known = new Map<string, number>();
/** 1 when seat 1 wins with best play from both, -1 when seat 0 does, 0 for a draw. */
function value(b: Board, seat: Seat): number {
  const key = b.join() + seat;
  let v = known.get(key);
  if (v === undefined) {
    const line = winningLine(b, LINES);
    const values = line ? [b[line[0]] === 1 ? 1 : -1] : free(b).map((i) => value(b.with(i, seat), other(seat)));
    v = values.length === 0 ? 0 : seat === 1 ? Math.max(...values) : Math.min(...values);
    known.set(key, v);
  }
  return v;
}

function bot(b: Board): number {
  const wins = (seat: Seat) => free(b).find((i) => winningLine(b.with(i, seat), LINES));
  const urgent = wins(1) ?? wins(0);
  if (urgent !== undefined) return urgent;
  // Three moves in ten are random, so a player can win.
  if (Math.random() < 0.3) return pick(free(b));
  const scored = free(b).map((i) => [i, value(b.with(i, 1), 0)]);
  const best = Math.max(...scored.map(([, v]) => v));
  return pick(scored.filter(([, v]) => v === best))[0];
}

export const oxo = gridGame(3, 3, 3, (b, i) => (b[i] === null ? i : null), bot);
