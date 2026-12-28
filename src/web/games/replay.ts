import { useEffect, useReducer } from 'react';
import { other } from '../../shared/games/types.ts';
import type { Room, Sea, SeaView, Seat } from '../../shared/protocol.ts';

/** One shot, while it is on screen. */
export interface Strike {
  by: Seat;
  at: number;
  hit: boolean;
  /** The ship that went down with it. */
  sunk: number[] | null;
}
export interface Replay {
  /** The game as far as the player may know it now. */
  seen: Room;
  /** What came after that and still has to be shown. */
  coming: Room[];
  strike: Strike | null;
  landed: boolean;
}

export const isSunk = (ship: number[], sea: Sea) => ship.every((c) => sea.shots.some((s) => s.at === c));

/** The shot between two pictures of the game. Null when there was none, or several, like after a lost connection. */
function fired(before: Room, after: Room): Strike | null {
  const a = before.view as SeaView, b = after.view as SeaView;
  const theirs = b.theirs.shots.length - a.theirs.shots.length, mine = b.mine.shots.length - a.mine.shots.length;
  if (before.round !== after.round || theirs < 0 || mine < 0 || theirs + mine !== 1) return null;
  const sea = theirs ? b.theirs : b.mine, { at, hit } = sea.shots.at(-1)!;
  return { by: theirs ? after.seat : other(after.seat), at, hit, sunk: sea.ships.find((ship) => ship.includes(at) && isSunk(ship, sea)) ?? null };
}

/** Takes in everything up to the next shot. */
function goOn(seen: Room, coming: Room[]): Replay {
  while (coming.length) {
    const strike = fired(seen, coming[0]);
    if (strike) return { seen, coming, strike, landed: false };
    [seen, ...coming] = coming;
  }
  return { seen, coming, strike: null, landed: false };
}

/** A newer picture of the game, or what happens to the shot on screen. */
export function replay(now: Replay, next: Room | 'land' | 'end'): Replay {
  const { seen, coming, strike, landed } = now;
  if (typeof next === 'object') return strike ? { ...now, coming: [...coming, next] } : goOn(seen, [...coming, next]);
  if (!strike) return now;
  if (next === 'end') return landed ? goOn(seen, coming) : goOn(coming[0], coming.slice(1));
  return landed ? now : { ...now, seen: coming[0], coming: coming.slice(1), landed: true };
}

/** Shows the shots one after the other: how long each one flies, and how long you see what it did. */
export function useReplay(room: Room, fly: number, stay: number) {
  const [now, next] = useReducer(replay, room, (seen): Replay => ({ seen, coming: [], strike: null, landed: false }));
  const { strike, landed } = now;
  useEffect(() => next(room), [room]);
  useEffect(() => {
    if (!strike) return;
    const wait = setTimeout(() => next(landed ? 'end' : 'land'), landed ? stay : fly);
    return () => clearTimeout(wait);
  }, [strike, landed]);
  return { ...now, skip: () => next('end') };
}
