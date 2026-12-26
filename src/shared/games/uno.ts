import type { Card, CardValue, Colour, Seat, UnoView } from '../protocol.ts';
import { pick, shuffle, typeOf, type Game, type Result, type Version } from './types.ts';

const COLOURS: Colour[] = ['rood', 'geel', 'groen', 'blauw'];
const NUMBERS: CardValue[] = ['0', ...(['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const).flatMap((v) => [v, v])];
const ACTIONS: CardValue[] = ['skip', 'skip', 'reverse', 'reverse', '+2', '+2'];
const cards = (colours: Colour[], coloured: CardValue[], fours: number): Card[] =>
  [
    ...colours.flatMap((colour) => coloured.map((value) => ({ colour, value }))),
    ...Array.from({ length: 4 }, () => ({ colour: null, value: 'wild' as const })),
    ...Array.from({ length: fours }, () => ({ colour: null, value: '+4' as const })),
  ].map((c, id) => ({ id, ...c }));
export const DECK: readonly Card[] = cards(COLOURS, [...NUMBERS, ...ACTIONS], 4);

interface Rules extends Version {
  deck: readonly Card[];
  /** How many cards each player starts with. */
  hand: number;
  /** +4 may be played while holding the current colour. */
  free4?: true;
}
const types: Record<string, Rules> = {
  klassiek: { name: 'Klassiek', about: 'Zoals je het kent, met 7 kaarten.', deck: DECK, hand: 7 },
  gek: { name: 'Gek', about: 'Vier keer zoveel +2 en +4, en +4 mag altijd.', deck: cards(COLOURS, [...NUMBERS, ...ACTIONS, ...Array<CardValue>(6).fill('+2')], 16), hand: 7, free4: true },
  drie: { name: 'Drie kleuren', about: 'Zonder geel, dus je kunt vaker leggen.', deck: cards(COLOURS.filter((c) => c !== 'geel'), [...NUMBERS, ...ACTIONS], 4), hand: 7 },
  snel: { name: 'Snel', about: 'Je begint met 4 kaarten.', deck: DECK, hand: 4 },
  rustig: { name: 'Rustig', about: 'Enkel cijfers en “kies een kleur”. Geen +2, +4 of beurten overslaan.', deck: cards(COLOURS, NUMBERS, 0), hand: 7 },
};
const colours = (s: UnoState) => COLOURS.filter((colour) => typeOf(types, s.type).deck.some((c) => c.colour === colour));

export interface UnoState {
  type?: string;
  /** By seat. An empty hand is someone who is out, or who left. */
  hands: Card[][];
  stock: Card[];
  /** The last card is on top. */
  pile: Card[];
  colour: Colour;
  turn: Seat;
  /** The card just drawn that may still be played. */
  drawn: number | null;
  event: UnoView['event'];
  // A game that was saved before version 0.8.0 has none of these.
  dir?: UnoView['dir'];
  out?: Seat[];
  /** How many turns there have been, so the clock knows when the next one starts. */
  turns?: number;
  /** Whether the game goes on after the first three, once that is chosen. It does not when whoever started it left. */
  more?: boolean;
}

/** How long someone in a group may think or choose, and how long the others wait for who is away. */
const TURN_MS = 30_000, AWAY_MS = 2_000;
/** When this many are out, whoever started the game chooses whether the others go on. */
const PLACES = 3;

const playing = (s: UnoState) => s.hands.filter((hand) => hand.length).length;
const enough = (s: UnoState) => (s.out?.length ?? 0) >= PLACES;
const result = (s: UnoState): Result | null => (playing(s) < 2 || (enough(s) && s.more === false) ? (s.out?.[0] ?? 'done') : null);
const paused = (s: UnoState) => result(s) === null && enough(s) && s.more === undefined;
/** Who comes after this seat. */
function after(s: UnoState, seat: Seat): Seat {
  const step = s.dir ?? 1, n = s.hands.length;
  let next = seat;
  do next = (next + step + n) % n;
  while (!s.hands[next].length && next !== seat);
  return next;
}
/** The turn goes to whoever comes after this seat. */
const pass = (s: UnoState, seat: Seat): UnoState => ({ ...s, drawn: null, turn: after(s, seat), turns: (s.turns ?? 0) + 1 });
const turn = (s: UnoState): Seat | null => (result(s) !== null || paused(s) ? null : s.turn);

function fits(s: UnoState, seat: Seat, card: Card): boolean {
  if (s.drawn !== null && s.drawn !== card.id) return false;
  if (card.value === '+4' && !typeOf(types, s.type).free4) return !s.hands[seat].some((c) => c.colour === s.colour);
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
  const hands = [...s.hands];
  hands[seat] = [...hands[seat], ...taken];
  return { ...s, stock, pile, hands, event: { seat, kind: 'draw', n: taken.length } };
}

function play(s: UnoState, seat: Seat, card: Card, colour: Colour): UnoState {
  const hands = [...s.hands], out = s.out ?? [], dir = s.dir ?? 1;
  hands[seat] = hands[seat].filter((c) => c !== card);
  // Between two players turning around gives the turn back, just like skipping.
  const turned = card.value === 'reverse' && playing(s) > 2;
  const next: UnoState = { ...s, hands, pile: [...s.pile, card], colour, drawn: null, event: null, dir: turned ? (-dir as UnoView['dir']) : dir, out: hands[seat].length ? out : [...out, seat] };
  if (result(next) !== null) return next;
  const victim = after(next, seat);
  if (card.value === '+2' || card.value === '+4') return pass(draw(next, victim, Number(card.value)), victim);
  if (card.value === 'skip' || (card.value === 'reverse' && !turned)) return pass({ ...next, event: { seat: victim, kind: 'skip', n: 0 } }, victim);
  return pass(turned ? { ...next, event: { seat, kind: 'reverse', n: 0 } } : next, seat);
}

export const uno: Game<UnoState> = {
  types,
  start(first, _solo, _countries, type, players = 2) {
    const { deck: pack, hand } = typeOf(types, type), dealt = players * hand;
    // Enough packs to leave a third of the cards to draw from.
    const packs = Math.ceil((dealt * 1.5) / pack.length);
    const deck = shuffle(Array.from({ length: packs }, (_, i) => pack.map((c) => ({ ...c, id: i * pack.length + c.id }))).flat());
    const top = deck.findIndex((c, i) => i >= dealt && /^\d$/.test(c.value));
    return {
      type,
      hands: Array.from({ length: players }, (_, seat) => deck.slice(seat * hand, (seat + 1) * hand)),
      stock: deck.slice(dealt).filter((c) => c !== deck[top]),
      pile: [deck[top]],
      colour: deck[top].colour!,
      turn: first,
      drawn: null,
      event: null,
      dir: 1,
      out: [],
      turns: 0,
    };
  },
  turn,
  move(s, seat, move) {
    if (typeof move !== 'object' || move === null) return null;
    const m = move as { play?: unknown; colour?: unknown; draw?: unknown; pass?: unknown; more?: unknown };
    if (paused(s)) return seat === 0 && typeof m.more === 'boolean' ? { ...s, more: m.more } : null;
    if (turn(s) !== seat) return null;
    if (m.draw === true) {
      if (s.drawn !== null) return null;
      const next = draw(s, seat, 1);
      const card = next.event!.n ? next.hands[seat].at(-1)! : null;
      return card && fits(next, seat, card) ? { ...next, drawn: card.id } : pass(next, seat);
    }
    if (m.pass === true) return s.drawn === null ? null : pass(s, seat);
    const card = s.hands[seat].find((c) => c.id === m.play);
    if (!card || !fits(s, seat, card)) return null;
    const colour = card.colour ?? colours(s).find((c) => c === m.colour);
    return colour ? play(s, seat, card, colour) : null;
  },
  view: (s, seat): UnoView => ({
    hand: s.hands[seat].map((c) => ({ ...c, ok: turn(s) === seat && fits(s, seat, c) })),
    scores: s.hands.map((hand) => hand.length),
    out: s.out ?? [],
    dir: s.dir ?? 1,
    top: s.pile.at(-1)!,
    colour: s.colour,
    colours: colours(s),
    turn: turn(s),
    paused: paused(s),
    drawn: s.drawn !== null && s.turn === seat,
    event: s.event,
  }),
  result,
  timer(s, away) {
    if (s.hands.length === 2 || result(s) !== null) return null;
    if (paused(s)) return { key: 'paused', ms: TURN_MS, next: () => ({ ...s, more: false }) };
    const { turn: seat } = s, gone = away?.has(seat) ?? false;
    const late = (): UnoState => {
      // Who drew a card already just keeps it.
      const next = s.drawn === null ? draw(s, seat, 1) : s;
      return pass({ ...next, event: { seat, kind: 'late', n: s.drawn === null ? next.event!.n : 0 } }, seat);
    };
    return { key: `${s.turns} ${gone}`, ms: gone ? AWAY_MS : TURN_MS, next: gone ? () => pass({ ...s, event: { seat, kind: 'skip', n: 0 } }, seat) : late };
  },
  leave(s, seat) {
    const hands = [...s.hands];
    hands[seat] = [];
    const next = { ...s, hands, stock: [...s.stock, ...s.hands[seat]], more: seat === 0 ? (s.more ?? false) : s.more };
    return s.turn === seat && result(next) === null ? pass(next, seat) : next;
  },
  bot(s) {
    const ok = s.hands[1].filter((c) => fits(s, 1, c));
    if (ok.length === 0) return { draw: true };
    const coloured = ok.filter((c) => c.colour !== null);
    const own = s.hands[1].flatMap((c) => c.colour ?? []);
    return { play: pick(coloured.length ? coloured : ok).id, colour: pick(own.length ? own : colours(s)) };
  },
};
