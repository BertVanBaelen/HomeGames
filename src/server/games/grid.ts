import type { GridView, Seat } from '../../shared/protocol.ts';
import { other, type Game } from './types.ts';

export type Board = (Seat | null)[];
export interface GridState {
  board: Board;
  turn: Seat;
}

/** Every run of n cells on a w by h board, row by row from the top left. */
export function lines(w: number, h: number, n: number): number[][] {
  const out: number[][] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
        const ex = x + dx * (n - 1), ey = y + dy * (n - 1);
        if (ex >= 0 && ex < w && ey < h) out.push(Array.from({ length: n }, (_, i) => (y + dy * i) * w + x + dx * i));
      }
  return out;
}

export const winningLine = (board: Board, ls: number[][]): number[] | null =>
  ls.find((l) => board[l[0]] !== null && l.every((i) => board[i] === board[l[0]])) ?? null;

/** `place` turns a move into the cell it lands on, or null when it is illegal. */
export function gridGame(w: number, h: number, n: number, place: (board: Board, move: number) => number | null, bot: (board: Board) => number): Game<GridState> {
  const ls = lines(w, h, n);
  const result = ({ board }: GridState) => {
    const line = winningLine(board, ls);
    return line ? board[line[0]] : board.includes(null) ? null : 'draw';
  };
  const turn = (s: GridState) => (result(s) === null ? s.turn : null);
  return {
    start: (first) => ({ board: Array(w * h).fill(null), turn: first }),
    turn,
    move(s, seat, move) {
      if (turn(s) !== seat || !Number.isInteger(move)) return null;
      const cell = place(s.board, move as number);
      return cell === null ? null : { board: s.board.with(cell, seat), turn: other(seat) };
    },
    view: (s): GridView => ({ board: s.board, turn: turn(s), line: winningLine(s.board, ls) }),
    result,
    bot: (s) => bot(s.board),
  };
}
