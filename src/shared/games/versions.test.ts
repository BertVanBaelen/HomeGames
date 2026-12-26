import { describe, expect, test, vi } from 'vitest';
import { countryName, LOOKALIKES } from '../countries.ts';
import { GAMES, type Card, type FlagsView, type GameId, type GridView, type MapView, type Seat, type UnoView } from '../protocol.ts';
import { CODES, REGIONS } from '../regions.ts';
import { CAPITALS } from './capitals.ts';
import type { GridState } from './grid.ts';
import { games } from './index.ts';
import { landen } from './landen.ts';
import { oxo } from './oxo.ts';
import { uno, type UnoState } from './uno.ts';
import { vier } from './vier.ts';
import { vlaggen } from './vlaggen.ts';

const _ = null;
/** Plays alternating moves from an empty board. */
const play = (game: typeof oxo, type: string, moves: number[]) => moves.reduce<GridState>((s, m, i) => game.move(s, (i % 2) as Seat, m)!, game.start(0, false, undefined, type));
const grid = (game: typeof oxo, s: GridState) => game.view(s, 0) as GridView;

test('every game has a classic version first, and every version has a name of its own and an explanation', () => {
  for (const id of Object.keys(GAMES) as GameId[]) {
    const types = Object.entries(games[id].types);
    expect(types[0][0]).toBe('klassiek');
    expect(types.length).toBeGreaterThan(2);
    expect(new Set(types.map(([, t]) => t.name)).size).toBe(types.length);
    for (const [, t] of types) expect(t.about).toMatch(/^[A-Z0-9].+\.$/);
  }
});

describe('OXO', () => {
  test('on the large board only four in a row win', () => {
    const three = play(oxo, 'groot', [0, 5, 1, 6, 2, 7]);
    expect([three.board.length, grid(oxo, three).width, oxo.result(three)]).toEqual([25, 5, null]);
    expect(oxo.result(oxo.move(three, 0, 3)!)).toBe(0);
  });
  test('upside down, whoever makes three in a row loses', () => {
    const s = play(oxo, 'omgekeerd', [0, 3, 1, 4, 2]);
    expect([oxo.result(s), grid(oxo, s).line]).toEqual([1, [0, 1, 2]]);
  });
  test('disappearing: with the fourth mark the oldest one goes', () => {
    const six = play(oxo, 'verdwijnen', [0, 1, 4, 2, 5, 3]);
    expect(grid(oxo, six).fading).toBe(0);
    // Its place is not free yet.
    expect(oxo.move(six, 0, 0)).toBeNull();
    const seven = oxo.move(six, 0, 8)!;
    expect(seven.board).toEqual([_, 1, 1, 1, 0, 0, _, _, 0]);
    expect([grid(oxo, seven).fading, oxo.result(seven)]).toEqual([1, null]);
    const eight = oxo.move(seven, 1, 0)!;
    expect([eight.board[1], eight.board[0]]).toEqual([null, 1]);
    // The line needs the mark that disappears, so it does not count.
    expect(oxo.result(oxo.move(play(oxo, 'verdwijnen', [0, 3, 1, 4, 5, 8]), 0, 2)!)).toBeNull();
  });
  test('the computer takes a win and prevents one in every version', () => {
    const mine = { board: [1, 1, _, 0, 0, _, _, _, _], turn: 1 } as GridState;
    for (let i = 0; i < 20; i++) {
      expect(oxo.bot!(mine)).toBe(2);
      expect(oxo.bot!({ ...mine, type: 'omgekeerd' })).not.toBe(2);
      const large = { ...play(oxo, 'groot', [0, 24, 1, 23, 2]) };
      expect(oxo.bot!(large)).toBe(3);
    }
  });
  test('tips: the places that can decide the game, only when it is your turn', () => {
    const board = [0, 0, _, 1, 1, _, _, _, _] as GridState['board'];
    expect(oxo.decisive({ board, turn: 0 }, 0)).toEqual([2, 5]);
    expect(oxo.decisive({ board, turn: 1 }, 0)).toEqual([]);
    // Upside down only your own three in a row matters.
    expect(oxo.decisive({ type: 'omgekeerd', board, turn: 0 }, 0)).toEqual([2]);
    // What a player gets to see is enough to work it out.
    expect(oxo.decisive(grid(oxo, { board, turn: 0 }), 0)).toEqual([2, 5]);
  });
});

test('classic OXO: the computer never loses at its best, and can lose when it looks less far', () => {
  /** Whether a player who tries everything can win. */
  const beaten = (s: GridState): boolean => {
    const result = oxo.result(s);
    if (result !== null) return result === 0;
    if (s.turn === 1) return beaten(oxo.move(s, 1, oxo.bot!(s))!);
    return s.board.some((_cell, i) => { const next = oxo.move(s, 0, i); return next !== null && beaten(next); });
  };
  const chance = vi.spyOn(Math, 'random');
  for (const [random, expected] of [[0.99, false], [0.5, false], [0.1, true]] as const) {
    chance.mockReturnValue(random);
    expect(beaten(oxo.start(0, true)) || beaten(oxo.start(1, true)), `with ${random}`).toBe(expected);
  }
  chance.mockRestore();
});

describe('4 op een rij', () => {
  test('five in a row on a board of 9 by 7', () => {
    const four = play(vier, 'vijf', [0, 0, 1, 1, 2, 2, 3, 3]);
    expect([four.board.length, grid(vier, four).width, vier.result(four)]).toEqual([63, 9, null]);
    expect(vier.result(vier.move(four, 0, 4)!)).toBe(0);
    expect([vier.move(four, 0, 8), vier.move(four, 0, 9)]).toEqual([expect.anything(), null]);
  });
  test('upside down, whoever makes four in a row loses', () => expect(vier.result(play(vier, 'omgekeerd', [0, 0, 1, 1, 2, 2, 3]))).toBe(1));
  test('tips show where the disc lands', () => expect(vier.decisive(play(vier, 'klassiek', [0, 6, 1, 6, 2, 6]), 0)).toEqual([2 * 7 + 6, 5 * 7 + 3]));
});

test('the computer does not keep anyone waiting', () => {
  const slowest = (game: typeof oxo, type: string) => {
    let s = game.start(1, true, undefined, type), worst = 0;
    for (let i = 0; i < 12 && game.result(s) === null; i++) {
      const start = performance.now(), move = game.bot!(s);
      worst = Math.max(worst, performance.now() - start);
      s = game.move(s, 1, move)!;
      if (game.result(s) === null) s = game.move(s, 0, game.bot!({ ...s, turn: 1 }))!;
    }
    return worst;
  };
  for (const game of [oxo, vier]) for (const type of Object.keys(game.types)) expect(slowest(game, type), type).toBeLessThan(1000);
});

describe('Uno', () => {
  const deck = (s: UnoState): Card[] => [...s.hands.flat(), ...s.stock, ...s.pile];
  const count = (type: string, ok: (c: Card) => boolean) => deck(uno.start(0, false, undefined, type)).filter(ok).length;
  test('the cards of every version', () => {
    const cards = (type: string) => [count(type, () => true), count(type, (c) => c.value === '+2'), count(type, (c) => c.value === '+4'), count(type, (c) => c.colour === 'geel')];
    expect(cards('klassiek')).toEqual([108, 8, 4, 25]);
    expect(cards('gek')).toEqual([144, 32, 16, 31]);
    expect(cards('drie')).toEqual([83, 6, 4, 0]);
    expect(cards('snel')).toEqual([108, 8, 4, 25]);
    expect(cards('rustig')).toEqual([80, 0, 0, 19]);
    expect(count('rustig', (c) => c.value === 'wild')).toBe(4);
    for (const type of Object.keys(uno.types)) {
      const s = uno.start(1, false, undefined, type);
      expect(new Set(deck(s).map((c) => c.id)).size).toBe(deck(s).length);
      expect(s.hands.map((h) => h.length)).toEqual(type === 'snel' ? [4, 4] : [7, 7]);
    }
  });
  test('without yellow nobody can choose yellow', () => {
    const s = uno.start(0, false, undefined, 'drie'), wild = deck(s).find((c) => c.value === 'wild')!;
    const mine = { ...s, hands: [[wild, s.stock[0]], s.hands[1]] } as UnoState;
    expect((uno.view(mine, 0) as UnoView).colours).toEqual(['rood', 'groen', 'blauw']);
    expect(uno.move(mine, 0, { play: wild.id, colour: 'geel' })).toBeNull();
    expect(uno.move(mine, 0, { play: wild.id, colour: 'blauw' })!.colour).toBe('blauw');
  });
  test('only in the crazy version +4 is always allowed', () => {
    for (const type of ['klassiek', 'gek']) {
      const s = uno.start(0, false, undefined, type), all = deck(s);
      const four = all.find((c) => c.value === '+4')!, same = all.find((c) => c.colour === s.colour && c !== s.pile[0])!;
      expect(uno.move({ ...s, hands: [[four, same], s.hands[1]] }, 0, { play: four.id, colour: 'rood' }) !== null).toBe(type === 'gek');
    }
  });
});

describe('Vlaggen raden', () => {
  test('lightning has a time limit, also alone', () => {
    const s = vlaggen.start(0, true, undefined, 'snel');
    expect([vlaggen.timer!(s)!.ms, vlaggen.timer!(vlaggen.start(0, true))]).toEqual([5000, null]);
    expect(vlaggen.view(vlaggen.timer!(s)!.next(), 0)).toMatchObject({ phase: 'reveal', mine: null, log: [false], scores: [0, 0] });
  });
  test('choose the flag: the names only come with the answer, and nothing tells which flag it is', () => {
    const s = vlaggen.start(0, false, undefined, 'omgekeerd'), q = s.questions[0], v = vlaggen.view(s, 0) as FlagsView;
    expect([v.name, v.options, v.answer]).toEqual([countryName(q.options[q.answer]), ['', '', '', ''], null]);
    expect(new Set(v.flags).size).toBe(4);
    expect(v.flags!.map((f) => vlaggen.flag!(s, f))).toEqual(q.options);
    expect([vlaggen.flag!(s, v.flag), vlaggen.flag!(s, 'x')]).toEqual([null, null]);
    const done = vlaggen.move(vlaggen.move(s, 0, { flag: v.flag, pick: q.answer })!, 1, { flag: v.flag, pick: q.answer })!;
    expect(vlaggen.view(done, 0)).toMatchObject({ options: q.options.map(countryName), answer: q.answer, log: [true], scores: [1, 1] });
  });
});

describe('Landen raden', () => {
  test('capitals: every country has one, except where it is disputed or changing', () => {
    expect(CODES.filter((c) => !CAPITALS[c]).sort()).toEqual(['gq', 'il', 'ps']);
    expect(Object.keys(CAPITALS).every((c) => CODES.includes(c))).toBe(true);
    expect(new Set(Object.values(CAPITALS)).size).toBe(CODES.length - 3);
    const s = landen.start(0, false, REGIONS['Midden-Oosten en Kaukasus'], 'hoofdstad'), { answer } = s.questions[0];
    expect(s.questions.map((q) => q.answer)).not.toContain('il');
    expect((landen.view(s, 0) as MapView).name).toBe(CAPITALS[answer]);
    expect(JSON.stringify(landen.view(s, 0))).not.toContain(`"${countryName(answer)}"`);
  });
  test('flag hunt: the country stays secret, and flags that look the same are left out', () => {
    const s = landen.start(0, false, undefined, 'vlag'), { answer } = s.questions[0], v = landen.view(s, 0) as MapView;
    expect([v.name, landen.flag!(s, v.flag!), landen.flag!(s, 'x')]).toEqual(['', answer, null]);
    expect(JSON.stringify(v)).not.toContain(countryName(answer));
    const done = landen.move(landen.move(s, 0, { at: 0, pick: 'be' })!, 1, { at: 0, pick: 'be' })!;
    expect((landen.view(done, 0) as MapView).name).toBe(countryName(answer));
    for (let i = 0; i < 30; i++) {
      const asked = landen.start(0, true, REGIONS['West-Europa'], 'vlag').questions.map((q) => q.answer);
      expect(asked).toHaveLength(8);
      // Indonesia is not on this map, so Monaco can be asked.
      expect([asked.includes('nl'), asked.includes('lu'), asked.includes('mc')]).toEqual([false, false, true]);
      for (const q of landen.start(0, true, undefined, 'vlag').questions) expect(LOOKALIKES.flat()).not.toContain(q.answer);
    }
  });
  test('the tip is the largest part of the world that says something', () => {
    const area = (codes?: readonly string[]) => {
      const s = landen.start(0, true, codes);
      return [s.questions[0].answer, (landen.view(s, 0) as MapView).area] as const;
    };
    const [world, continent] = area(), [europe, part] = area(REGIONS.Europa);
    expect(REGIONS[continent!]).toContain(world);
    expect(['Europa', 'Azië', 'Afrika', 'Noord-Amerika', 'Zuid-Amerika', 'Oceanië']).toContain(continent);
    expect(part).toMatch(/-Europa$/);
    expect(REGIONS[part!]).toContain(europe);
    expect(area(REGIONS['West-Europa'])[1]).toBeNull();
    expect((vlaggen.view(vlaggen.start(0, true), 0) as FlagsView).area).toBeTruthy();
  });
});
