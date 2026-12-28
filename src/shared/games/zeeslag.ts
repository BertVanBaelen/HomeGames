import type { Sea, SeaView, Seat } from '../protocol.ts';
import { lines } from './grid.ts';
import { other, pick, typeOf, type Game, type Version } from './types.ts';

/** The cells of a ship, from left to right or from top to bottom. */
type Ship = number[];

interface Rules extends Version {
  size: number;
  /** How long the ships are. */
  ships: number[];
  /** A hit gives another shot. */
  again?: true;
  /** As many shots in a turn as you have ships. */
  salvo?: true;
  /** A miss tells how many cells around it have a ship. */
  sonar?: true;
}
const large = { size: 10, ships: [5, 4, 3, 3, 2] };
const types: Record<string, Rules> = {
  klassiek: { name: 'Klassiek', about: 'Vijf schepen op een zee van 10 op 10. Om de beurt één schot.', ...large },
  klein: { name: 'Klein', about: 'Drie schepen op een zee van 7 op 7, voor een kort spel.', size: 7, ships: [4, 3, 2] },
  door: { name: 'Doorschieten', about: 'Raak? Dan mag je nog eens.', ...large, again: true },
  salvo: { name: 'Salvo', about: 'Per beurt heb je zoveel schoten als je nog schepen hebt.', ...large, salvo: true },
  sonar: { name: 'Sonar', about: 'Bij een misser zie je hoeveel vakken eromheen een schip hebben.', ...large, sonar: true },
  realistisch: { name: 'Realistisch', about: 'Klassiek, maar op een echte zee met echte oorlogsschepen. Het laden duurt iets langer.', ...large },
};

export interface SeaState {
  type?: string;
  ships: [Ship[], Ship[]];
  /** Whose fleet lies where it will stay. */
  ready: [boolean, boolean];
  /** Where each player shot, on the sea of the other one. */
  shots: [number[], number[]];
  turn: Seat;
  /** How many shots are left in this turn. */
  left: number;
  /** Who shot last. */
  last: Seat | null;
}

/** Every place for a ship of this length. */
const places = (size: number, length: number): Ship[] => lines(size, size, length).filter(([a, b]) => b - a === 1 || b - a === size);
const free = (size: number, length: number, others: Ship[]) => places(size, length).filter((place) => !others.some((ship) => ship.some((c) => place.includes(c))));

/** A fleet at random. */
export const scatter = (size: number, lengths: number[]): Ship[] => lengths.reduce<Ship[]>((ships, n) => [...ships, pick(free(size, n, ships))], []);

/** Puts a ship in the free place nearest to these coordinates, in cells, for its first cell. */
export function moveShip(size: number, ships: Ship[], ship: number, x: number, y: number, turn = false): Ship[] {
  const now = ships[ship], down = (s: Ship) => s[1] - s[0] === size;
  const away = ([first]: Ship) => Math.hypot((first % size) - x, Math.floor(first / size) - y);
  const all = free(size, now.length, ships.toSpliced(ship, 1)).filter((place) => (down(place) === down(now)) !== turn);
  return all.length ? ships.with(ship, all.reduce((best, place) => (away(place) < away(best) ? place : best))) : ships;
}

function around(cell: number, size: number): number[] {
  const x = cell % size, y = Math.floor(cell / size);
  return Array.from({ length: size * size }, (_, i) => i).filter((i) => Math.abs((i % size) - x) <= 1 && Math.abs(Math.floor(i / size) - y) <= 1);
}

/** In how many ways a ship that is still afloat can lie on each cell, where explaining a hit counts much more. Zero where none fits. */
export function chances({ ships, shots, afloat }: Sea, size: number): number[] {
  const sunk = ships.flat(), open = shots.filter((s) => s.hit && !sunk.includes(s.at)).map((s) => s.at);
  const water = new Set([...sunk, ...shots.filter((s) => !s.hit).flatMap(({ at, near }) => (near === 0 ? around(at, size) : [at]))]);
  const odds: number[] = Array(size * size).fill(0);
  for (const place of afloat.flatMap((n) => places(size, n))) {
    if (place.some((c) => water.has(c))) continue;
    const worth = 50 ** place.filter((c) => open.includes(c)).length;
    for (const c of place) odds[c] += worth;
  }
  for (const { at } of shots) odds[at] = 0;
  return odds;
}

const afloat = (s: SeaState, seat: Seat) => s.ships[seat].filter((ship) => !ship.every((c) => s.shots[other(seat)].includes(c)));
const result = (s: SeaState): Seat | null => (afloat(s, 1).length === 0 ? 0 : afloat(s, 0).length === 0 ? 1 : null);
const turn = (s: SeaState): Seat | null => (s.ready.includes(false) || result(s) !== null ? null : s.turn);
/** One of the two changes. */
const put = <T>(both: [T, T], seat: Seat, value: T): [T, T] => (seat === 0 ? [value, both[1]] : [both[0], value]);

/** What someone sees of the sea of `owner`. */
function seaOf(s: SeaState, owner: Seat, open: boolean): Sea {
  const { size, sonar } = typeOf(types, s.type), taken = s.ships[owner].flat(), floating = afloat(s, owner);
  return {
    ships: open ? s.ships[owner] : s.ships[owner].filter((ship) => !floating.includes(ship)),
    shots: s.shots[other(owner)].map((at) => {
      const hit = taken.includes(at);
      return sonar && !hit ? { at, hit, near: around(at, size).filter((c) => taken.includes(c)).length } : { at, hit };
    }),
    afloat: floating.map((ship) => ship.length),
  };
}

export const zeeslag: Game<SeaState> = {
  types,
  start(first, solo, _countries, type) {
    const { size, ships, salvo } = typeOf(types, type);
    return { type, ships: [scatter(size, ships), scatter(size, ships)], ready: [false, solo], shots: [[], []], turn: first, left: salvo ? ships.length : 1, last: null };
  },
  turn,
  /** A list of ships while getting ready, and then the cell to shoot at. */
  move(s, seat, move) {
    const { size, ships, again, salvo } = typeOf(types, s.type);
    if (Array.isArray(move)) {
      if (s.ready[seat] || move.length !== ships.length) return null;
      const fleet = ships.flatMap((n, i) => places(size, n).filter((place) => move[i]?.length === n && place.every((c, j) => move[i][j] === c)));
      // Fewer cells when a ship is not allowed or lies on another one.
      if (new Set(fleet.flat()).size !== ships.reduce((sum, n) => sum + n)) return null;
      return { ...s, ships: put(s.ships, seat, fleet), ready: put(s.ready, seat, true) };
    }
    const cell = move as number;
    if (turn(s) !== seat || !Number.isInteger(cell) || cell < 0 || cell >= size * size || s.shots[seat].includes(cell)) return null;
    const next: SeaState = { ...s, shots: put(s.shots, seat, [...s.shots[seat], cell]), last: seat };
    const left = again && s.ships[other(seat)].flat().includes(cell) ? s.left : s.left - 1;
    return left > 0 ? { ...next, left } : { ...next, turn: other(seat), left: salvo ? afloat(next, other(seat)).length : 1 };
  },
  view: (s, seat): SeaView => ({
    size: typeOf(types, s.type).size,
    ready: s.ready,
    turn: turn(s),
    left: s.left,
    last: s.last,
    mine: seaOf(s, seat, true),
    theirs: seaOf(s, other(seat), result(s) !== null),
  }),
  result,
  bot(s) {
    const { size } = typeOf(types, s.type), sea = seaOf(s, 0, false), odds = chances(sea, size), best = Math.max(...odds);
    // Seven searching shots in ten go just anywhere, so a player can win. After a hit it always goes on there.
    const searching = sea.shots.filter((shot) => shot.hit).length === sea.ships.flat().length;
    const cells = searching && Math.random() < 0.7 ? odds.map((_, cell) => cell).filter((cell) => !s.shots[1].includes(cell)) : odds.flatMap((n, cell) => (n === best ? [cell] : []));
    return pick(cells);
  },
};
