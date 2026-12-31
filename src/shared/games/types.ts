import type { Seat } from '../protocol.ts';

/** 'done' is the end of a game played alone without a winner. */
export type Result = Seat | 'draw' | 'done';

/** A way to play a game. The rules that differ are kept with it. */
export interface Version {
  name: string;
  about: string;
}
export const CLASSIC = 'klassiek';
/** What differs in this version. A game that was saved before there were versions is a classic one. */
export const typeOf = <T>(types: Record<string, T>, type = CLASSIC): T => types[type] ?? types[CLASSIC];

export interface Game<S> {
  /** Every version, with the classic one first. */
  types: Record<string, Version>;
  /** The countries only matter to the games in WITH_REGION, and more than two players to those in WITH_GROUP. */
  start(first: Seat, solo: boolean, countries?: readonly string[], type?: string, players?: number): S;
  /** Whose move it is; null when everyone may act or the game is over. */
  turn(s: S): Seat | null;
  /** Returns null for an illegal move. Moves come straight from the browser. */
  move(s: S, seat: Seat, move: unknown): S | null;
  /** Only what this seat may see. */
  view(s: S, seat: Seat): unknown;
  result(s: S): Result | null;
  /** The computer's move, for seat 1. */
  bot?(s: S): unknown;
  /** What happens by itself. The clock keeps running across changes for as long as the key stays the same. In a group nobody waits for who is `away`. */
  timer?(s: S, away?: ReadonlySet<Seat>): { key: string; ms: number; next: () => S } | null;
  /** The game without this player, for good, who can no longer win. Only for the games in WITH_GROUP. `stopped` is `Date.now()` when everything stood still, if it does. */
  leave?(s: S, seat: Seat, stopped?: number | null): S;
  /** The clock starts again after everything stood still. `stopped` is `Date.now()` when that began, null when nobody knows. */
  resume?(s: S, stopped: number | null): S;
  /** The country behind a flag that is on screen now. */
  flag?(s: S, flag: string): string | null;
}

/** With two. */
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
