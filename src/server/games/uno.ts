import type { Card, CardValue, Colour, Seat, UnoView } from '../../shared/protocol.ts';
import { other, pick, shuffle, type Game } from './types.ts';

const COLOURS: Colour[] = ['rood', 'geel', 'groen', 'blauw'];
const COLOURED = ['0', ...['1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'reverse', '+2'].flatMap((v) => [v, v])] as CardValue[];
export const DECK: readonly Card[] = [
  ...COLOURS.flatMap((colour) => COLOURED.map((value) => ({ colour, value }))),
  ...(['wild', '+4'] as const).flatMap((value) => Array.from({ length: 4 }, () => ({ colour: null, value }))),
].map((c, id) => ({ id, ...c }));

export interface UnoState {
  hands: [Card[], Card[]];
  stock: Card[];
  /** The last card is on top. */
  pile: Card[];
  colour: Colour;
  turn: Seat;
  /** The card just drawn that may still be played. */
  drawn: number | null;
  event: UnoView['event'];
}

const result = (s: UnoState): Seat | null => (s.hands[0].length === 0 ? 0 : s.hands[1].length === 0 ? 1 : null);
const turn = (s: UnoState): Seat | null => (result(s) === null ? s.turn : null);

function fits(s: UnoState, seat: Seat, card: Card): boolean {
  if (s.drawn !== null && s.drawn !== card.id) return false;
  if (card.value === '+4') return !s.hands[seat].some((c) => c.colour === s.colour);
  return card.colour === null || card.colour === s.colour || card.value === s.pile.at(-1)!.value;
}

/** Moves up to n cards from the stock to a hand; the pile below its top becomes the new stock when needed. */
function draw(s: UnoState, seat: Seat, n: number): UnoState {
  let { stock, pile } = s;
  const taken: Card[] = [];
  while (taken.length < n) {
    if (stock.length === 0) {
      stock = shuffle(pile.slice(0, -1));
      pile = pile.slice(-1);
    }
    if (stock.length === 0) break;
    taken.push(stock[0]);
    stock = stock.slice(1);
  }
  const hands: UnoState['hands'] = [...s.hands];
  hands[seat] = [...hands[seat], ...taken];
  return { ...s, stock, pile, hands, event: { seat, kind: 'draw', n: taken.length } };
}

function play(s: UnoState, seat: Seat, card: Card, colour: Colour): UnoState {
  const hands: UnoState['hands'] = [...s.hands];
  hands[seat] = hands[seat].filter((c) => c !== card);
  const next: UnoState = { ...s, hands, pile: [...s.pile, card], colour, drawn: null, event: null, turn: other(seat) };
  if (hands[seat].length === 0) return next;
  // With two players every action card gives the turn back to whoever played it.
  if (card.value === '+2' || card.value === '+4') return { ...draw(next, other(seat), Number(card.value)), turn: seat };
  if (card.value === 'skip' || card.value === 'reverse') return { ...next, turn: seat, event: { seat: other(seat), kind: 'skip', n: 0 } };
  return next;
}

export const uno: Game<UnoState> = {
  start(first) {
    const deck = shuffle(DECK);
    const top = deck.findIndex((c, i) => i >= 14 && /^\d$/.test(c.value));
    return {
      hands: [deck.slice(0, 7), deck.slice(7, 14)],
      stock: deck.slice(14).filter((c) => c !== deck[top]),
      pile: [deck[top]],
      colour: deck[top].colour!,
      turn: first,
      drawn: null,
      event: null,
    };
  },
  turn,
  move(s, seat, move) {
    if (turn(s) !== seat || typeof move !== 'object' || move === null) return null;
    const m = move as { play?: unknown; colour?: unknown; draw?: unknown; pass?: unknown };
    if (m.draw === true) {
      if (s.drawn !== null) return null;
      const next = draw(s, seat, 1);
      const card = next.event!.n ? next.hands[seat].at(-1)! : null;
      return card && fits(next, seat, card) ? { ...next, drawn: card.id } : { ...next, turn: other(seat) };
    }
    if (m.pass === true) return s.drawn === null ? null : { ...s, drawn: null, turn: other(seat) };
    const card = s.hands[seat].find((c) => c.id === m.play);
    if (!card || !fits(s, seat, card)) return null;
    const colour = card.colour ?? COLOURS.find((c) => c === m.colour);
    return colour ? play(s, seat, card, colour) : null;
  },
  view: (s, seat): UnoView => ({
    hand: s.hands[seat].map((c) => ({ ...c, ok: turn(s) === seat && fits(s, seat, c) })),
    others: s.hands[other(seat)].length,
    top: s.pile.at(-1)!,
    colour: s.colour,
    turn: turn(s),
    drawn: s.drawn !== null && s.turn === seat,
    event: s.event,
  }),
  result,
  bot(s) {
    const ok = s.hands[1].filter((c) => fits(s, 1, c));
    if (ok.length === 0) return { draw: true };
    const coloured = ok.filter((c) => c.colour !== null);
    const own = s.hands[1].flatMap((c) => c.colour ?? []);
    return { play: pick(coloured.length ? coloured : ok).id, colour: pick(own.length ? own : COLOURS) };
  },
};
