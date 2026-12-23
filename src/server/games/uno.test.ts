import { describe, expect, test } from 'vitest';
import type { Card, CardValue, Colour, Seat, UnoView } from '../../shared/protocol.ts';
import { DECK, uno, type UnoState } from './uno.ts';
import { pick } from './types.ts';

/** The nth card in the deck with this colour and value. */
const card = (colour: Colour | null, value: CardValue, n = 0): Card => DECK.filter((c) => c.colour === colour && c.value === value)[n];
const state = (mine: Card[], theirs: Card[], top: Card, over: Partial<UnoState> = {}): UnoState => {
  const used = new Set([...mine, ...theirs, top]);
  return { hands: [mine, theirs], stock: DECK.filter((c) => !used.has(c)), pile: [top], colour: top.colour ?? 'rood', turn: 0, drawn: null, event: null, ...over };
};
const count = (s: UnoState) => new Set([...s.hands.flat(), ...s.stock, ...s.pile].map((c) => c.id)).size;
const view = (s: UnoState, seat: Seat) => uno.view(s, seat) as UnoView;
const top = card('rood', '5'), filler = card('geel', '9'), theirs = [card('groen', '1'), card('groen', '2')];

test('the deck has 108 cards and each player starts with 7 and a number on the pile', () => {
  expect(DECK).toHaveLength(108);
  expect(DECK.filter((c) => c.colour === null)).toHaveLength(8);
  expect(DECK.filter((c) => c.value === '0')).toHaveLength(4);
  expect(DECK.filter((c) => c.value === '+2')).toHaveLength(8);
  for (let i = 0; i < 100; i++) {
    const s = uno.start(1, false);
    expect(s.hands.map((h) => h.length)).toEqual([7, 7]);
    expect(s.pile[0].value).toMatch(/^\d$/);
    expect(count(s)).toBe(108);
    expect(uno.turn(s)).toBe(1);
  }
});

describe('playing', () => {
  test('colour, value or a wild card fits; anything else does not', () => {
    const [a, b, c, d] = [card('rood', '1'), card('blauw', '5'), card('blauw', '6'), card(null, 'wild')];
    const s = state([a, b, c, d], theirs, top);
    expect(uno.move(s, 0, { play: a.id })!.turn).toBe(1);
    expect(uno.move(s, 0, { play: b.id })!.colour).toBe('blauw');
    expect(uno.move(s, 0, { play: c.id })).toBeNull();
    expect(uno.move(s, 0, { play: d.id })).toBeNull();
    expect(uno.move(s, 0, { play: d.id, colour: 'paars' })).toBeNull();
    expect(uno.move(s, 0, { play: d.id, colour: 'groen' })!.colour).toBe('groen');
  });
  test.each(['skip', 'reverse'] as const)('%s keeps the turn', (v) => {
    const s = uno.move(state([card('rood', v), filler], theirs, top), 0, { play: card('rood', v).id })!;
    expect(s.turn).toBe(0);
    expect(s.event).toEqual({ seat: 1, kind: 'skip', n: 0 });
  });
  test('+2 and +4 make the other draw and lose the turn', () => {
    const two = uno.move(state([card('rood', '+2'), filler], theirs, top), 0, { play: card('rood', '+2').id })!;
    expect([two.hands[1].length, two.turn, count(two)]).toEqual([4, 0, 108]);
    const four = uno.move(state([card(null, '+4'), filler], theirs, top), 0, { play: card(null, '+4').id, colour: 'geel' })!;
    expect([four.hands[1].length, four.turn, four.colour, count(four)]).toEqual([6, 0, 'geel', 108]);
  });
  test('+4 is refused while holding the current colour', () => {
    expect(uno.move(state([card(null, '+4'), card('rood', '1')], theirs, top), 0, { play: card(null, '+4').id, colour: 'geel' })).toBeNull();
  });
  test('refuses the wrong turn, cards not in hand and junk', () => {
    const s = state([card('rood', '1')], theirs, top);
    expect(uno.move(s, 1, { play: theirs[0].id })).toBeNull();
    expect(uno.move(s, 0, { play: card('rood', '2').id })).toBeNull();
    for (const junk of [null, undefined, 3, 'draw', {}, [], { play: '1' }, { pass: true }]) expect(uno.move(s, 0, junk)).toBeNull();
  });
  test('a double tap does not play a second card', () => {
    const [a, b] = [card('rood', 'skip'), card('rood', '1')];
    const s = uno.move(state([a, b, filler], theirs, top), 0, { play: a.id })!;
    expect(uno.move(s, 0, { play: a.id })).toBeNull();
  });
  test('the last card wins', () => {
    const s = uno.move(state([card('rood', '+2')], theirs, top), 0, { play: card('rood', '+2').id })!;
    expect([uno.result(s), uno.turn(s)]).toEqual([0, null]);
    expect(uno.move(s, 0, { draw: true })).toBeNull();
  });
});

describe('drawing', () => {
  test('a card that fits may be played or kept; one that does not ends the turn', () => {
    const fits = card('rood', '7'), not = card('blauw', '8');
    const s = uno.move(state([card('rood', '1')], theirs, top, { stock: [fits] }), 0, { draw: true })!;
    expect(s.turn).toBe(0);
    expect(uno.move(s, 0, { play: card('rood', '1').id })).toBeNull();
    expect(uno.move(s, 0, { draw: true })).toBeNull();
    expect(uno.move(s, 0, { play: fits.id })!.turn).toBe(1);
    expect(uno.move(s, 0, { pass: true })!.turn).toBe(1);
    expect(uno.move(state([filler], theirs, top, { stock: [not] }), 0, { draw: true })!.turn).toBe(1);
  });
  test('an empty stock reshuffles the pile except the top', () => {
    const pile = [card('geel', '1'), card('geel', '2'), top];
    const s = uno.move(state([filler], theirs, top, { stock: [], pile }), 0, { draw: true })!;
    expect(s.pile).toEqual([top]);
    expect(s.hands[0].length + s.stock.length).toBe(3);
  });
  test('without any cards left the turn passes', () => {
    const s = uno.move(state([filler], theirs, top, { stock: [] }), 0, { draw: true })!;
    expect([s.turn, s.hands[0].length]).toEqual([1, 1]);
  });
});

test('a player never sees the other hand or the stock', () => {
  const s = uno.start(0, false);
  for (const seat of [0, 1] as const) {
    const seen = JSON.stringify(view(s, seat));
    expect(view(s, seat).others).toBe(7);
    for (const c of [...s.hands[1 - seat], ...s.stock]) expect(seen).not.toContain(`"id":${c.id},`);
  }
});

test('300 games against the computer end and no card is ever lost', () => {
  for (let g = 0; g < 300; g++) {
    let s = uno.start((g % 2) as Seat, true), n = 0;
    while (uno.result(s) === null) {
      const v = view(s, 0);
      const ok = v.hand.filter((c) => c.ok);
      const move = s.turn === 1 ? uno.bot!(s) : ok.length ? { play: pick(ok).id, colour: 'rood' } : v.drawn ? { pass: true } : { draw: true };
      const next = uno.move(s, s.turn, move);
      expect(next).not.toBeNull();
      s = next!;
      expect(count(s)).toBe(108);
      expect(n++).toBeLessThan(5000);
    }
  }
});
