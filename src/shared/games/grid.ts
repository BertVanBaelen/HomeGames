import type { GridView, Seat } from '../protocol.ts';
import { other, pick, typeOf, type Game, type Version } from './types.ts';

export type Board = (Seat | null)[];
export interface GridState {
  type?: string;
  board: Board;
  turn: Seat | null;
  /** The cells in the order they were taken. */
  order?: number[];
}
interface Rules extends Version {
  w: number;
  h: number;
  /** How many in a row end the game. */
  n: number;
  /** How many moves the computer looks ahead. */
  look: number;
  /** A move is a column, and the disc falls down. Otherwise it is a cell. */
  fall?: true;
  /** Whoever makes the row loses. */
  lose?: true;
  /** A player has at most this many on the board; the oldest makes room. */
  keep?: number;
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

/** `decisive` lists the cells that can end the game: where this player makes a row, or the other one would win. */
export function gridGame(types: Record<string, Rules>): Game<GridState> & { decisive(s: GridState, seat: Seat): number[] } {
  const all = new Map(Object.values(types).map((t) => [t, lines(t.w, t.h, t.n)]));
  const rules = (s: GridState) => typeOf(types, s.type);
  const row = ({ board, type }: GridState) => all.get(typeOf(types, type))!.find((l) => board[l[0]] !== null && l.every((i) => board[i] === board[l[0]])) ?? null;
  const result = (s: GridState) => {
    const made = row(s);
    if (!made) return s.board.includes(null) ? null : 'draw';
    const maker = s.board[made[0]]!;
    return rules(s).lose ? other(maker) : maker;
  };
  const turn = (s: GridState) => (result(s) === null ? s.turn : null);

  /** The cell where a move ends up, or null when it is taken or does not exist. */
  function land(s: GridState, move: number): number | null {
    const { w, h, fall } = rules(s);
    if (!fall) return s.board[move] === null ? move : null;
    if (move < 0 || move >= w) return null;
    for (let y = h - 1; y >= 0; y--) if (s.board[y * w + move] === null) return y * w + move;
    return null;
  }
  const moves = (s: GridState) => Array.from({ length: rules(s).fall ? rules(s).w : s.board.length }, (_, i) => i).filter((m) => land(s, m) !== null);
  /** The mark that goes away when this player puts down another one. */
  function oldest(s: GridState, seat: Seat): number | null {
    const own = (s.order ?? []).filter((i) => s.board[i] === seat);
    return own.length === rules(s).keep ? own[0] : null;
  }
  function put(s: GridState, seat: Seat, move: number): GridState {
    const cell = land(s, move)!, gone = oldest(s, seat), board = s.board.with(cell, seat);
    if (gone !== null) board[gone] = null;
    return { ...s, board, turn: other(seat), order: [...(s.order ?? []).filter((i) => i !== gone), cell] };
  }

  /** How good this is for the computer, looking a few moves ahead: soon winning is best, soon losing worst. */
  function value(s: GridState, look: number, low = -99, high = 99): number {
    const end = result(s);
    if (end !== null || look === 0) return end === 1 ? 1 + look : end === 0 ? -1 - look : 0;
    for (const m of moves(s)) {
      const v = value(put(s, s.turn!, m), look - 1, low, high);
      if (s.turn === 1) low = Math.max(low, v);
      else high = Math.min(high, v);
      if (low >= high) break;
    }
    return s.turn === 1 ? low : high;
  }

  return {
    types,
    start: (first, _solo, _countries, type) => ({ type, board: Array(typeOf(types, type).w * typeOf(types, type).h).fill(null), turn: first, order: [] }),
    turn,
    move: (s, seat, move) => (turn(s) !== seat || !Number.isInteger(move) || land(s, move as number) === null ? null : put(s, seat, move as number)),
    view: (s): GridView => ({ type: s.type, board: s.board, turn: turn(s), order: s.order ?? [], width: rules(s).w, line: row(s), fading: turn(s) === null ? null : oldest(s, s.turn!) }),
    result,
    bot(s) {
      // Three moves in ten it only sees what can happen right away, so a player can win.
      const look = Math.random() < 0.3 ? 2 : rules(s).look;
      const scored = moves(s).map((m) => ({ m, v: value(put(s, 1, m), look - 1) }));
      const best = Math.max(...scored.map(({ v }) => v));
      // A place that is part of more rows, such as the centre, is picked more often.
      return pick(scored.filter(({ v }) => v === best).flatMap(({ m }) => all.get(rules(s))!.flatMap((l) => (l.includes(land(s, m)!) ? [m] : []))));
    },
    decisive(s, seat) {
      if (turn(s) !== seat) return [];
      const ends = (m: number) => typeof result(put(s, seat, m)) === 'number' || result(put(s, other(seat), m)) === other(seat);
      return moves(s).filter(ends).map((m) => land(s, m)!).sort((a, b) => a - b);
    },
  };
}
