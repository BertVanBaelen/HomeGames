import type { Seat } from '../../shared/protocol.ts';

/** 'done' is the end of a game played alone without a winner. */
export type Result = Seat | 'draw' | 'done';

export interface Game<S> {
  /** The countries only matter to the games in WITH_REGION. */
  start(first: Seat, solo: boolean, countries?: readonly string[]): S;
  /** Whose move it is; null when both may act or the game is over. */
  turn(s: S): Seat | null;
  /** Returns null for an illegal move. Moves come straight from the browser. */
  move(s: S, seat: Seat, move: unknown): S | null;
  /** Only what this seat may see. */
  view(s: S, seat: Seat): unknown;
  result(s: S): Result | null;
  /** The computer's move, for seat 1. */
  bot?(s: S): unknown;
  /** What happens by itself. The clock keeps running across changes for as long as the key stays the same. */
  timer?(s: S): { key: string; ms: number; next: () => S } | null;
}

export const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);
export const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
export function shuffle<T>(list: readonly T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
