import { describe, expect, test, vi } from 'vitest';
import type { SeaView, Seat } from '../protocol.ts';
import { chances, moveShip, zeeslag, type SeaState } from './zeeslag.ts';

/** On the first rows: 0-4, 10-13, 20-22, 30-32 and 40-41. */
const ROWS = [[0, 1, 2, 3, 4], [10, 11, 12, 13], [20, 21, 22], [30, 31, 32], [40, 41]];
const SMALL = [[0, 1, 2, 3], [7, 8, 9], [14, 15]];
const start = (type = 'klassiek', first: Seat = 0) => zeeslag.start(first, false, undefined, type);
const sail = (type?: string, first?: Seat) => {
  const fleet = type === 'klein' ? SMALL : ROWS;
  return zeeslag.move(zeeslag.move(start(type, first), 0, fleet)!, 1, fleet)!;
};
const view = (s: SeaState, seat: Seat = 0) => zeeslag.view(s, seat) as SeaView;
/** Shots by whoever's turn it is. */
const shoot = (s: SeaState, ...cells: number[]) => cells.reduce((now, cell) => zeeslag.move(now, zeeslag.turn(now)!, cell)!, s);

describe('getting ready', () => {
  test('a fleet is ready to go, straight, inside the sea and without overlap', () => {
    for (let i = 0; i < 200; i++) {
      const s = start(i % 2 ? 'klein' : 'klassiek'), size = i % 2 ? 7 : 10;
      for (const ships of s.ships) {
        expect(ships.map((ship) => ship.length)).toEqual(i % 2 ? [4, 3, 2] : [5, 4, 3, 3, 2]);
        expect(new Set(ships.flat()).size).toBe(ships.flat().length);
      }
      // The rules accept what they made up themselves.
      expect(zeeslag.move(s, 0, s.ships[0]), `size ${size}`).not.toBeNull();
    }
  });

  test('nobody shoots before both are ready, and a fleet that is ready stays where it is', () => {
    let s = start();
    expect([zeeslag.turn(s), zeeslag.move(s, 0, 5), zeeslag.result(s)]).toEqual([null, null, null]);
    s = zeeslag.move(s, 1, ROWS)!;
    expect([zeeslag.turn(s), view(s).ready, zeeslag.move(s, 1, ROWS)]).toEqual([null, [false, true], null]);
    s = zeeslag.move(s, 0, ROWS)!;
    expect([zeeslag.turn(s), zeeslag.move(s, 0, ROWS), zeeslag.move(s, 1, 5)]).toEqual([0, null, null]);
  });

  test('the computer is ready at once', () => {
    const s = zeeslag.start(1, true);
    expect(s.ready).toEqual([false, true]);
    expect(zeeslag.turn(zeeslag.move(s, 0, ROWS)!)).toBe(1);
  });

  test('a fleet that is not allowed is refused', () => {
    const s = start(), wrong = (i: number, ship: unknown) => ROWS.with(i, ship as number[]);
    const refused: unknown[] = [
      [], ROWS.slice(1), [...ROWS, [50, 51]], [...ROWS].reverse(),
      wrong(4, [13, 14]), // on top of another ship
      wrong(4, [49, 50]), // around the edge
      wrong(4, [50, 61]), // diagonal
      wrong(4, [50, 52]), wrong(4, [51, 50]), wrong(4, [99, 109]), wrong(4, [-1, 0]), wrong(4, [50]),
      wrong(4, null), wrong(4, '50'), wrong(4, 7), wrong(4, { toString: 1 }), wrong(4, ['50', '51']), wrong(4, [50, 60, 'x']),
      { ...ROWS }, 'ships', null, undefined, {}, NaN,
    ];
    for (const move of refused) expect(zeeslag.move(s, 0, move), JSON.stringify(move)).toBeNull();
    expect(zeeslag.move(s, 0, wrong(4, [50, 60]))!.ships[0][4]).toEqual([50, 60]);
  });

  test('a ship goes to the nearest free place, and can be turned', () => {
    // Freely, in cells from the left and the top.
    expect(moveShip(10, ROWS, 4, 6.4, 7.6)[4]).toEqual([86, 87]);
    // Past the edge, and on top of another ship.
    expect(moveShip(10, ROWS, 4, 30, 30)[4]).toEqual([98, 99]);
    expect(moveShip(10, ROWS, 4, 2, 0)[4]).not.toEqual(expect.arrayContaining([2]));
    expect(new Set(moveShip(10, ROWS, 4, 2, 0).flat()).size).toBe(17);
    // Turned around its first cell.
    expect(moveShip(10, ROWS, 4, 0, 4, true)[4]).toEqual([40, 50]);
    const down = moveShip(10, ROWS, 4, 5, 9, true);
    expect(down[4]).toEqual([85, 95]);
    expect(moveShip(10, down, 4, 5, 8, true)[4]).toEqual([85, 86]);
    // The others stay.
    expect(down.slice(0, 4)).toEqual(ROWS.slice(0, 4));
  });
});

describe('shooting', () => {
  test('in turns, once per cell, and only inside the sea', () => {
    const s = shoot(sail(), 0);
    expect([zeeslag.turn(s), zeeslag.move(s, 0, 1)]).toEqual([1, null]);
    const again = shoot(s, 0);
    for (const cell of [0, -1, 100, 1.5, NaN, '5', null, { shoot: 5 }]) expect(zeeslag.move(again, 0, cell), String(cell)).toBeNull();
  });

  test('you see hits, misses and sunken ships, but never where the rest is', () => {
    let s = shoot(sail(), 40, 99, 55, 98, 41);
    const { mine, theirs, last } = view(s);
    expect(theirs).toEqual({ ships: [[40, 41]], shots: [{ at: 40, hit: true }, { at: 55, hit: false }, { at: 41, hit: true }], afloat: [5, 4, 3, 3] });
    expect([mine.ships, mine.shots, mine.afloat, last]).toEqual([ROWS, [{ at: 99, hit: false }, { at: 98, hit: false }], [5, 4, 3, 3, 2], 0]);
    // The whole message, whatever it is called.
    const secret = zeeslag.move(zeeslag.move(start(), 0, ROWS)!, 1, ROWS.map((ship) => ship.map((c) => c + 50)))!;
    expect(JSON.stringify(view(secret))).not.toMatch(/\b(5\d|6\d|7\d|8\d|9\d)\b/);
    expect(view(start()).theirs.ships).toEqual([]);
  });

  test('whoever sinks the whole fleet wins, and then everything is visible', () => {
    let s = sail();
    const targets = ROWS.flat(), other = Array.from({ length: 16 }, (_, i) => 99 - i);
    targets.forEach((cell, i) => {
      expect(zeeslag.result(s)).toBeNull();
      s = shoot(s, cell, ...(i < 16 ? [other[i]] : []));
    });
    expect([zeeslag.result(s), zeeslag.turn(s), zeeslag.move(s, 1, 50)]).toEqual([0, null, null]);
    expect(view(s, 1).theirs).toMatchObject({ ships: ROWS, afloat: [5, 4, 3, 3, 2] });
  });
});

describe('versions', () => {
  test('small: three ships on 7 by 7', () => {
    const s = sail('klein');
    expect([view(s).size, view(s).theirs.afloat]).toEqual([7, [4, 3, 2]]);
    expect([zeeslag.move(s, 0, 48) !== null, zeeslag.move(s, 0, 49), zeeslag.move(start('klein'), 0, ROWS)]).toEqual([true, null, null]);
  });
  test('shooting on: a hit gives another shot, a miss does not', () => {
    const s = shoot(sail('door'), 0, 1);
    expect([zeeslag.turn(s), view(s).left, zeeslag.turn(shoot(s, 99))]).toEqual([0, 1, 1]);
    expect(zeeslag.turn(shoot(sail(), 0))).toBe(1);
  });
  test('salvo: as many shots as you have ships', () => {
    let s = sail('salvo');
    expect(view(s).left).toBe(5);
    s = shoot(s, 40, 41, 50, 51);
    expect([zeeslag.turn(s), view(s).left]).toEqual([0, 1]);
    // The other one lost a ship.
    s = shoot(s, 52);
    expect([zeeslag.turn(s), view(s).left]).toEqual([1, 4]);
    s = shoot(s, 90, 91, 92, 93);
    expect([zeeslag.turn(s), view(s).left]).toEqual([0, 5]);
  });
  test('sonar: a miss tells how many cells around it have a ship, a hit tells nothing more', () => {
    const s = shoot(sail('sonar'), 42, 99, 99, 98, 0);
    expect(view(s).theirs.shots).toEqual([{ at: 42, hit: false, near: 3 }, { at: 99, hit: false, near: 0 }, { at: 0, hit: true }]);
    expect(view(shoot(sail(), 42)).theirs.shots).toEqual([{ at: 42, hit: false }]);
  });
});

describe('the computer', () => {
  const sea = (change: object) => ({ ships: [], shots: [], afloat: [5, 4, 3, 3, 2], ...change });
  const miss = (at: number) => ({ at, hit: false }), hit = (at: number) => ({ at, hit: true });

  test('no chance where no ship fits any more', () => {
    // Cell 0 is closed in; cell 2 still has room below it.
    const odds = chances(sea({ shots: [miss(1), miss(10), miss(3)] }), 10);
    expect([odds[0], odds[1], odds[2] > 0, odds[55] > odds[90]]).toEqual([0, 0, true, true]);
    // Only a ship of five left: a gap of four is too small.
    const gap = chances(sea({ afloat: [5], shots: [miss(4), ...[10, 11, 12, 13].map(miss)] }), 10);
    expect([gap.slice(0, 4), gap[5] > 0]).toEqual([[0, 0, 0, 0], true]);
    // Sonar without anything around it.
    expect(chances(sea({ shots: [{ at: 55, hit: false, near: 0 }] }), 10).flatMap((n, i) => (n ? [] : [i]))).toEqual([44, 45, 46, 54, 55, 56, 64, 65, 66]);
    expect(chances(sea({ shots: [{ at: 9, hit: false, near: 0 }] }), 10).flatMap((n, i) => (n ? [] : [i]))).toEqual([8, 9, 18, 19]);
  });

  test('it goes on where it hit something, along the ship', () => {
    const best = (n: number, ...cells: number[]) => {
      const odds = chances(sea({ shots: cells.map(hit) }), 10);
      return odds.map((_, i) => i).sort((a, b) => odds[b] - odds[a]).slice(0, n).sort((a, b) => a - b);
    };
    expect(best(4, 55)).toEqual([45, 54, 56, 65]);
    expect(best(2, 55, 56)).toEqual([54, 57]);
    // What sank already is finished.
    const done = chances(sea({ ships: [[54, 55]], shots: [hit(54), hit(55)], afloat: [5, 4, 3, 3] }), 10);
    expect(done[56]).toBeLessThan(done[33] * 3);
  });

  test('it only shoots where it is allowed, and can be beaten', () => {
    for (const type of Object.keys(zeeslag.types)) {
      let shots = 0;
      for (let game = 0; game < 20; game++) {
        let s = zeeslag.start(1, true, undefined, type);
        s = zeeslag.move(s, 0, s.ships[0])!;
        while (zeeslag.result(s) === null) {
          // The other one never hits.
          s = { ...s, turn: 1, left: 1 };
          const move = zeeslag.bot!(s);
          expect(s.shots[1]).not.toContain(move);
          s = zeeslag.move(s, 1, move)!;
          shots++;
        }
      }
      const average = shots / 20;
      if (type === 'klein') expect(average).toBeLessThan(35);
      else expect([average > 30, average < 70], `${type}: ${average}`).toEqual([true, true]);
    }
  });

  test('it shoots at the same cell wherever the other fleet hides', () => {
    const chance = vi.spyOn(Math, 'random'), low = ROWS.map((ship) => ship.map((c) => c + 50));
    // One hit on a ship of three, and two misses, for both fleets.
    for (const type of ['klassiek', 'sonar']) for (const shots of [[], [5, 9], [70, 5, 9]]) for (const random of [0, 0.3, 0.69, 0.7, 0.99]) {
      const fleets = [low, low.with(0, [95, 96, 97, 98, 99])].map((fleet) => ({ ...sail(type, 1), ships: [fleet, ROWS], shots: [[], shots] }) as SeaState);
      expect(view(fleets[0], 1)).toEqual(view(fleets[1], 1));
      chance.mockReturnValue(random);
      expect(zeeslag.bot!(fleets[0]), `${type} ${shots} ${random}`).toBe(zeeslag.bot!(fleets[1]));
    }
    chance.mockRestore();
  });
});
