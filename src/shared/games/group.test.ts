import { describe, expect, test } from 'vitest';
import type { Card, CardValue, Colour, FlagsView, MapView, Seat, UnoView } from '../protocol.ts';
import { landen } from './landen.ts';
import { pick } from './types.ts';
import { DECK, uno, type UnoState } from './uno.ts';
import { vlaggen, type FlagsState } from './vlaggen.ts';

describe('Uno with more than two', () => {
  const card = (colour: Colour | null, value: CardValue, n = 0): Card => DECK.filter((c) => c.colour === colour && c.value === value)[n];
  const top = card('rood', '5'), [a, b, c, d] = [card('geel', '1'), card('geel', '2'), card('geel', '3'), card('geel', '4')];
  const table = (hands: Card[][], over: Partial<UnoState> = {}): UnoState => {
    const used = [...hands.flat(), top];
    return { hands, stock: DECK.filter((c) => !used.includes(c)), pile: [top], colour: 'rood', turn: 0, drawn: null, event: null, dir: 1, out: [], turns: 0, ...over };
  };
  const play = (s: UnoState, value: CardValue, colour: Colour | null = 'rood') => uno.move(s, s.turn, { play: card(colour, value).id, colour: 'groen' })!;
  const view = (s: UnoState, seat: Seat) => uno.view(s, seat) as UnoView;
  /** The next card from the stock does not fit, so drawing it ends the turn. */
  const draw = (s: UnoState) => uno.move({ ...s, stock: [card('blauw', '8')] }, s.turn, { draw: true })!;
  const four = (value: CardValue, colour: Colour | null = 'rood') => table([[card(colour, value), a], [b], [c], [d]]);

  test('there are always enough cards, all of them different', () => {
    for (const type of Object.keys(uno.types)) for (const players of [3, 8, 10, 11, 40, 100]) {
      const s = uno.start(players - 1, false, undefined, type, players), all = [...s.hands.flat(), ...s.stock, ...s.pile];
      expect([s.hands.length, new Set(s.hands.map((h) => h.length)).size, s.turn]).toEqual([players, 1, players - 1]);
      expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
      expect(s.stock.length).toBeGreaterThan(all.length / 5);
    }
    // One pack is still the pack everyone knows.
    expect(uno.start(0, false, undefined, 'klassiek', 10).stock).toHaveLength(108 - 71);
  });
  test('the turn goes around, and turning around goes back', () => {
    expect(play(four('1'), '1').turn).toBe(1);
    const back = play(four('reverse'), 'reverse');
    expect([back.turn, back.dir, back.event]).toEqual([3, -1, { seat: 0, kind: 'reverse', n: 0 }]);
    expect(draw(back).turn).toBe(2);
  });
  test('skip and plus hit the next one, and then it is the turn of who comes after', () => {
    const skip = play(four('skip'), 'skip');
    expect([skip.turn, skip.event]).toEqual([2, { seat: 1, kind: 'skip', n: 0 }]);
    const two = play(four('+2'), '+2');
    expect([two.turn, two.hands.map((h) => h.length)]).toEqual([2, [1, 3, 1, 1]]);
    const plus = play(four('+4', null), '+4', null);
    expect([plus.turn, plus.hands.map((h) => h.length), plus.colour]).toEqual([2, [1, 5, 1, 1], 'groen']);
  });
  test('the last card still counts for the next one, and who is out gets no more turns', () => {
    const s = play(table([[card('rood', '+2')], [b], [c], [d]]), '+2');
    expect([s.out, s.turn, s.hands.map((h) => h.length), uno.result(s)]).toEqual([[0], 2, [0, 3, 1, 1], null]);
    expect(draw({ ...s, turn: 3 }).turn).toBe(1);
    expect(uno.move(s, 0, { draw: true })).toBeNull();
    expect(view(s, 0)).toMatchObject({ hand: [], out: [0], scores: [0, 3, 1, 1] });
  });
  /** Two are out, and the next card makes it three. */
  const last = (value: CardValue = '1') => table([[a, b], [card('rood', value)], [], [], [c], [d]], { out: [3, 2], turn: 1 });
  test('when three are out whoever started the game chooses: go on until one is left, or stop', () => {
    const s = play(last('+2'), '+2');
    expect([uno.result(last()), uno.result(s), uno.turn(s), s.out]).toEqual([null, null, null, [3, 2, 1]]);
    expect(view(s, 4)).toMatchObject({ paused: true, turn: null, scores: [2, 0, 0, 0, 3, 1], event: { seat: 4, kind: 'draw', n: 2 } });
    // Nobody else may choose or play, and nothing else is a choice.
    expect([uno.move(s, 5, { more: true }), uno.move(s, 5, { draw: true }), uno.move(s, 0, { more: 'yes' }), uno.move(s, 0, { draw: true })]).toEqual([null, null, null, null]);
    expect(uno.result(uno.move(s, 0, { more: false })!)).toBe(3);
    const on = uno.move(s, 0, { more: true })!;
    expect([uno.result(on), uno.turn(on), view(on, 5).paused]).toEqual([null, 5, false]);
    // Nobody is asked again: it goes on until one is left.
    const four = play({ ...on, hands: on.hands.with(5, [card('rood', '1')]) }, '1');
    expect([uno.result(four), view(four, 0).paused, uno.turn(four), four.out]).toEqual([null, false, 0, [3, 2, 1, 5]]);
    expect(uno.result(play({ ...four, hands: four.hands.with(0, [card('rood', '2')]) }, '2'))).toBe(3);
  });
  test('without a choice it stops, and without whoever started it nobody is asked', () => {
    const s = play(last(), '1'), clock = uno.timer!(s, new Set([0]))!;
    expect([clock.ms, uno.result(clock.next())]).toEqual([30_000, 3]);
    // Another clock than the one of the turn that follows.
    expect(uno.timer!(uno.move(s, 0, { more: true })!, new Set())!.key).not.toBe(clock.key);
    expect(uno.result(uno.leave!(s, 0))).toBe(3);
    expect(uno.result(play(uno.leave!(last(), 0), '1'))).toBe(3);
    // Whoever started it may be out as well, and still chooses.
    const own = play(table([[card('rood', '1')], [], [], [b], [c]], { out: [2, 1] }), '1');
    expect(uno.turn(uno.move(own, 0, { more: true })!)).toBe(3);
    expect(uno.result(uno.leave!(own, 0))).toBe(2);
    // Who leaves after choosing changes nothing for the others.
    expect(uno.result(uno.leave!(uno.move(own, 0, { more: true })!, 0))).toBeNull();
  });
  test('it ends when only one is left', () => {
    const three = table([[card('rood', '1')], [], [b]], { out: [1] });
    expect([uno.result(three), uno.result(play(three, '1')), uno.turn(play(three, '1'))]).toEqual([null, 1, null]);
  });
  test('with two left turning around is a skip', () => {
    const s = play(table([[card('rood', 'reverse'), a], [], [b]], { out: [1] }), 'reverse');
    expect([s.turn, s.dir, s.event]).toEqual([0, 1, { seat: 2, kind: 'skip', n: 0 }]);
  });
  test('who leaves gives the cards back, and the turn when they had it', () => {
    const s = four('1'), gone = uno.leave!(s, 0);
    expect([gone.turn, gone.hands[0], gone.stock.length]).toEqual([1, [], s.stock.length + 2]);
    expect(uno.leave!(s, 2)).toMatchObject({ turn: 0, turns: 0 });
    // The one who is left did not play the last card, so whoever was out first wins.
    expect(uno.result(uno.leave!(table([[a], [], [b]], { out: [1] }), 0))).toBe(1);
  });
  test('after half a minute you draw a card, and nobody waits for who is away', () => {
    const s = four('1'), clock = uno.timer!(s, new Set())!, late = clock.next();
    expect([clock.ms, late.turn, late.hands[0].length, late.event]).toEqual([30_000, 1, 3, { seat: 0, kind: 'late', n: 1 }]);
    const away = uno.timer!(s, new Set([0]))!;
    expect([away.ms, away.next().turn, away.next().hands[0].length]).toEqual([2_000, 1, 2]);
    expect(away.key).not.toBe(clock.key);
    // The clock runs on after drawing a card that fits, and that card is kept.
    const drew = uno.move({ ...s, stock: [card('rood', '9')] }, 0, { draw: true })!;
    expect([drew.turn, uno.timer!(drew, new Set())!.key]).toEqual([0, clock.key]);
    expect(uno.timer!(drew, new Set())!.next()).toMatchObject({ turn: 1, drawn: null, event: { kind: 'late', n: 0 } });
    // With two there is no hurry.
    expect(uno.timer!(uno.start(0, false), new Set())).toBeNull();
  });
  test('the clock starts again when the same player has another turn', () => {
    const s = table([[card('rood', 'skip'), a], [], [b]], { out: [1] });
    expect(uno.timer!(play(s, 'skip'), new Set())!.key).not.toBe(uno.timer!(s, new Set())!.key);
  });
  test('nobody sees the cards of someone else', () => {
    const s = uno.start(0, false, undefined, 'klassiek', 12);
    for (let seat = 0; seat < 12; seat++) {
      const seen = JSON.stringify(uno.view(s, seat));
      for (const c of [...s.hands.filter((_, i) => i !== seat).flat(), ...s.stock]) expect(seen).not.toContain(`"id":${c.id},`);
    }
  });
  test('300 games with 3 to 40 players, some of whom leave, end and lose no card', () => {
    for (let g = 0; g < 300; g++) {
      const players = 3 + (g % 38), type = pick(Object.keys(uno.types));
      let s = uno.start(g % players, false, undefined, type, players), n = 0;
      const count = () => s.hands.reduce((sum, hand) => sum + hand.length, s.stock.length + s.pile.length), all = count();
      while (uno.result(s) === null) {
        if (view(s, 0).paused) {
          s = Math.random() < 0.8 ? uno.move(s, 0, { more: true })! : uno.timer!(s, new Set())!.next();
          continue;
        }
        // They choose as the computer does: with cards at random the version with many +2 and +4 hardly ever ends.
        const chance = Math.random(), choice = () => uno.bot!({ ...s, hands: s.hands.with(1, s.hands[s.turn]) });
        const next = chance < 0.01 ? uno.leave!(s, Math.floor(Math.random() * players)) : chance < 0.03 ? uno.timer!(s, new Set())!.next() : uno.move(s, s.turn, choice());
        s = next!;
        // One check instead of four, because there are hundreds of thousands of moves.
        if (!s || (uno.result(s) === null && !s.hands[s.turn].length) || count() !== all || n++ > 20_000) expect.fail(`game ${g}, ${type}, move ${n}`);
      }
      expect(new Set(s.out).size).toBe(s.out!.length);
      expect(new Set([...s.hands.flat(), ...s.stock, ...s.pile].map((c) => c.id)).size).toBe(all);
    }
  });
});

describe('a quiz with more than two', () => {
  const answer = (s: FlagsState, seat: Seat, off = 0) => vlaggen.move(s, seat, { flag: s.questions[s.at].flag, pick: (s.questions[s.at].answer + off) % 4 })!;
  const view = (s: FlagsState, seat: Seat) => vlaggen.view(s, seat) as FlagsView;
  const start = (players: number) => vlaggen.start(0, false, undefined, 'klassiek', players) as FlagsState;

  test('it waits for everyone, and only then tells what was chosen', () => {
    let s = start(5);
    for (const seat of [0, 1, 2, 3]) s = answer(s, seat, seat === 3 ? 1 : 0);
    expect(view(s, 4)).toMatchObject({ phase: 'ask', mine: null, theirs: null, counts: null, answer: null, answered: [true, true, true, true, false], scores: [0, 0, 0, 0, 0] });
    s = answer(s, 4);
    const right = s.questions[0].answer;
    expect(view(s, 3)).toMatchObject({ phase: 'reveal', theirs: null, log: [false], scores: [1, 1, 1, 0, 1], counts: { [right]: 4, [(right + 1) % 4]: 1 } });
  });
  test('nobody waits for who is away', () => {
    let s = answer(answer(start(3), 0), 1);
    expect(vlaggen.timer!(s, new Set())!.ms).toBe(20_000);
    const clock = vlaggen.timer!(s, new Set([2]))!;
    expect([clock.ms, vlaggen.view(clock.next(), 2)]).toMatchObject([0, { phase: 'reveal', log: [false] }]);
    s = clock.next();
    expect(vlaggen.timer!(s, new Set([2]))!.ms).toBe(2_000);
  });
  test('one best player wins, and equal at the top is a draw', () => {
    const run = (...good: number[]) => {
      let s = start(good.length);
      for (let i = 0; i < 10; i++) {
        for (const [seat, n] of good.entries()) s = answer(s, seat, i < n ? 0 : 1);
        s = vlaggen.timer!(s, new Set())!.next();
      }
      return vlaggen.result(s);
    };
    expect([run(3, 7, 7, 2), run(3, 7, 8, 2), run(9, 1, 1)]).toEqual(['draw', 2, 0]);
  });
  test('who leaves cannot win, not even with the answer they just gave', () => {
    let s = start(3);
    for (let i = 0; i < 10; i++) {
      s = answer(s, 1);
      if (i === 9) s = vlaggen.leave!(s, 1);
      s = answer(answer(s, 0, i < 2 ? 0 : 1), 2, i < 1 ? 0 : 1);
      if (s.phase === 'ask') s = vlaggen.timer!(s, new Set([1]))!.next();
      s = vlaggen.timer!(s, new Set())!.next();
    }
    expect([vlaggen.result(s), view(s, 0).scores]).toEqual([0, [2, 0, 1]]);
  });
  test('on the map the countries others chose are counted, not named', () => {
    let s = landen.start(0, false, undefined, 'klassiek', 3);
    const right = s.questions[0].answer, wrong = right === 'be' ? 'nl' : 'be';
    for (const [seat, pick] of [right, wrong, wrong].entries()) s = landen.move(s, seat, { at: 0, pick })!;
    const v = landen.view(s, 0) as MapView;
    expect([v.counts, Object.keys(v.names)]).toEqual([{ [right]: 1, [wrong]: 2 }, [right]]);
  });
});
