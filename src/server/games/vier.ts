import type { Seat } from '../../shared/protocol.ts';
import { gridGame, lines, winningLine, type Board } from './grid.ts';
import { pick } from './types.ts';

const LINES = lines(7, 6, 4);

/** The lowest free cell of a column. */
function drop(b: Board, col: number): number | null {
  if (col < 0 || col > 6) return null;
  for (let row = 5; row >= 0; row--) if (b[row * 7 + col] === null) return row * 7 + col;
  return null;
}

function bot(b: Board): number {
  const cols = [0, 1, 2, 3, 4, 5, 6].filter((c) => drop(b, c) !== null);
  const after = (board: Board, c: number, seat: Seat) => board.with(drop(board, c)!, seat);
  const wins = (board: Board, seat: Seat) => cols.find((c) => drop(board, c) !== null && winningLine(after(board, c, seat), LINES));
  const urgent = wins(b, 1) ?? wins(b, 0);
  if (urgent !== undefined) return urgent;
  const safe = cols.filter((c) => wins(after(b, c, 1), 0) === undefined);
  // The centre counts more often, so it is picked more often.
  return pick((safe.length ? safe : cols).flatMap((c) => Array<number>(4 - Math.abs(3 - c)).fill(c)));
}

export const vier = gridGame(7, 6, 4, drop, bot);
