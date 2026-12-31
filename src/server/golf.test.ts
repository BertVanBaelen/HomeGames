import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { aim } from '../shared/games/golf/aim.ts';
import type { Push } from '../shared/games/golf/ball.ts';
import { FEELS, HOLES } from '../shared/games/golf/holes.ts';
import type { FlagsView, GolfView, GridView, UnoView } from '../shared/protocol.ts';
import { ranking } from '../shared/ranking.ts';
import { Lobby } from './lobby.ts';
import { screens } from './screens.ts';

/** The real one, for measuring. */
const clock = performance.now.bind(performance);
let lobby: Lobby, all: ReturnType<typeof screens>, tim: string, jan: string, eva: string;
const last = (id: string) => all.last(id), room = (id: string) => last(id).room!, notices = (id: string) => all.notices(id);
const join = (name: string) => { const { id } = lobby.join(last('n').code!, name, `hash-${name}`)!; lobby.connect(id); return id; };
/** Everyone has heard everything. */
const settle = () => vi.advanceTimersByTime(300);
/** Noor asks these guests. */
const invite = (game: string, ...to: string[]) => lobby.handle('n', { t: 'invite', game, to });
const say = (id: string, yes: boolean) => lobby.handle(id, { t: 'answer', yes });
const play = (game: string, ...guests: string[]) => { invite(game, ...guests); guests.forEach((id) => say(id, true)); settle(); };
beforeEach(() => {
  vi.useFakeTimers();
  all = screens();
  lobby = new Lobby(() => [{ id: 'n', name: 'Noor' }], all.send);
  lobby.connect('n');
  lobby.handle('n', { t: 'share' });
  [tim, jan, eva] = ['Tim', 'Jan', 'Eva'].map(join);
});
afterEach(() => vi.useRealTimers());

describe('minigolf', () => {
  const golf = (id: string) => room(id).view as GolfView;
  const ready = (...ids: string[]) => ids.forEach((id) => lobby.handle(id, { t: 'move', move: { ready: golf(id).number - 1 } }));
  /** Without a push it is a soft one along the way, which never goes in or into the water. */
  const hit = (id: string, push?: Push) => {
    const { hole, number, ms } = golf(id), [[ax, az], [bx, bz]] = HOLES[hole].way, soft = 0.1 / Math.hypot(bx - ax, bz - az);
    lobby.handle(id, { t: 'move', move: { hole: number - 1, push: push ?? [(bx - ax) * soft, (bz - az) * soft], t: ms } });
  };
  /** Up to the first shot. */
  const race = (...guests: string[]) => {
    play('minigolf', ...guests);
    ready('n', ...guests);
    vi.advanceTimersByTime(3_300);
    expect(golf('n').phase).toBe('play');
  };
  /** This player hits until the ball is in, while the others look on. */
  const finish = (id: string) => {
    const { seat } = room(id);
    for (let i = 0; i < 60 && golf(id).phase === 'play' && golf(id).balls[seat].place === null; i++) {
      const { hole, balls, ms } = golf(id);
      hit(id, aim(HOLES[hole], FEELS.klassiek, balls[seat].at, ms));
      // As long as a ball can roll and lie in the water.
      vi.advanceTimersByTime(10_300);
    }
    expect(golf(id).balls[seat].place).not.toBeNull();
  };
  /** This player hits until a ball is on its way into the cup. Gives when it falls in. */
  const sink = (id: string) => {
    const { seat } = room(id);
    for (let i = 0; i < 60; i++) {
      const { hole, balls, ms } = golf(id);
      hit(id, aim(HOLES[hole], FEELS.klassiek, balls[seat].at, ms));
      if (golf(id).balls[seat].shot!.in) break;
      vi.advanceTimersByTime(10_300);
    }
    const { shot } = golf(id).balls[seat];
    expect(shot).toMatchObject({ in: true });
    return shot!.t + shot!.ms;
  };
  /** This player wins every hole. */
  const win = (id: string, ...here: string[]) => {
    while (!room(id).result) {
      if (golf(id).phase === 'load') ready(...here);
      if (golf(id).phase === 'play') finish(id);
      vi.advanceTimersByTime(1_000);
    }
  };

  test('with two it stands still while one is away, without shots, and then counts down again with the ball where it was hit', () => {
    race(tim);
    const { run, balls } = golf('n');
    hit('n');
    const { shot } = golf('n').balls[0];
    expect(shot).not.toBeNull();
    vi.advanceTimersByTime(100);
    lobby.disconnect(tim);
    expect(room('n')).toMatchObject({ timer: null, opponent: { away: true } });
    lobby.connect(tim);
    settle();
    expect(golf('n')).toMatchObject({ phase: 'count', run: run + 1, balls: [{ at: balls[0].at, shot: null }, { shot: null }] });
    vi.advanceTimersByTime(3_000);
    expect(golf('n').phase).toBe('play');
    lobby.disconnect(tim);
    vi.advanceTimersByTime(30_000);
    hit('n');
    settle();
    expect(golf('n')).toMatchObject({ phase: 'play', run: run + 2, balls: [{ at: balls[0].at, shot: null }, { shot: null }] });
    expect(notices('n')).not.toContain('Tim is weg, het spel is gestopt');
    vi.advanceTimersByTime(30_000);
    expect([last('n').room, notices('n').at(-1)]).toEqual([null, 'Tim is weg, het spel is gestopt']);
  });
  test('with two a ball on its way into the cup counts when the other one is in and goes away, also when that happens twice', () => {
    race(tim);
    finish(tim);
    sink('n');
    const { run, balls: [{ at, strokes }, other] } = golf('n'), scores = [strokes, other.strokes];
    for (const again of [1, 2]) {
      lobby.disconnect(tim);
      vi.advanceTimersByTime(10_000);
      lobby.connect(tim);
      for (const id of ['n', tim]) expect(golf(id)).toMatchObject({ phase: 'score', run: run + again, ms: 0, scores, balls: [{ at, place: 2 }, { place: 1 }] });
      vi.advanceTimersByTime(1_000);
    }
    vi.advanceTimersByTime(3_000);
    expect(golf('n')).toMatchObject({ phase: 'load', number: 2, scores });
  });
  test('the time of a hole stands still while one of two is away, also when that happens twice', () => {
    race(tim);
    for (const id of [tim, 'n']) {
      vi.advanceTimersByTime(2_000);
      lobby.disconnect(id);
      vi.advanceTimersByTime(50_000);
      lobby.connect(id);
      // Counting down does not count either.
      vi.advanceTimersByTime(1_000);
      lobby.disconnect(id);
      vi.advanceTimersByTime(50_000);
      lobby.connect(id);
      vi.advanceTimersByTime(3_300);
      expect(golf('n').phase).toBe('play');
    }
    const ties = ['n', tim].map((id) => {
      const fell = sink(id);
      vi.advanceTimersByTime(10_300);
      // Before each of the two long stops it was played for 2.3 seconds.
      return 4_600 + fell;
    });
    expect(golf('n').ties).toEqual(ties);
  });
  test('someone who said yes and is away at the start is waited for, with the whole time to load', () => {
    invite('minigolf', tim, jan);
    say(tim, true);
    lobby.disconnect(tim);
    say(jan, false);
    const { run } = golf('n');
    ready('n');
    vi.advanceTimersByTime(30_000);
    expect(golf('n')).toMatchObject({ phase: 'load', run });
    lobby.connect(tim);
    settle();
    expect(golf('n')).toMatchObject({ phase: 'load', run: run + 1 });
    ready('n', tim);
    expect(golf(tim).phase).toBe('count');
  });
  test('a group plays on without who is away, stands still when all are, and starts again once', () => {
    race(tim, jan);
    const { run, balls } = golf('n');
    hit(tim);
    lobby.disconnect(tim);
    vi.advanceTimersByTime(8_000);
    hit('n');
    settle();
    expect(golf('n').balls[0].shot).not.toBeNull();
    // One phone that comes back is no new start for the others, and the ball lies where it stopped.
    lobby.connect(tim);
    settle();
    expect(golf(tim)).toMatchObject({ phase: 'play', run });
    const { at } = golf(tim).balls[1];
    expect(at).not.toEqual(balls[1].at);
    vi.advanceTimersByTime(8_000);
    for (const id of ['n', tim, jan]) lobby.disconnect(id);
    vi.advanceTimersByTime(30_000);
    lobby.connect(jan);
    settle();
    expect(golf(jan)).toMatchObject({ phase: 'count', run: run + 1, balls: [{}, { at, shot: null }, {}] });
    lobby.connect(tim);
    lobby.connect('n');
    settle();
    expect(golf('n').run).toBe(run + 1);
  });
  test('nobody waits for a device that is away while a hole loads, and a message that got lost may come again', () => {
    play('minigolf', tim, jan);
    ready('n', tim);
    settle();
    expect(golf('n').phase).toBe('load');
    // Of Jan the first one never arrived, and of Tim it comes twice.
    lobby.disconnect(jan);
    settle();
    expect(golf('n').phase).toBe('count');
    lobby.connect(jan);
    ready(jan, tim, tim);
    settle();
    expect([golf(jan).phase, golf(jan).run]).toEqual(['count', golf('n').run]);
  });
  test('who stops is out of the ranking and the others play on, until the one who started stops', () => {
    race(tim, jan, eva);
    finish(tim);
    const { strokes } = golf('n').balls[1];
    vi.advanceTimersByTime(62_000);
    expect(golf('n').scores).toEqual([10, strokes, 10, 10]);
    const places = () => ranking(room('n').group!, golf('n')).map((r) => r.seat);
    expect(places()[0]).toBe(1);
    hit('n');
    lobby.handle(tim, { t: 'leave' });
    settle();
    expect([last(tim).room, places().sort(), golf('n').balls.map((b) => b.gone), golf('n').scores]).toEqual([null, [0, 2, 3], [false, true, false, false], [10, 0, 10, 10]]);
    vi.advanceTimersByTime(20_000);
    expect(golf(jan).phase).toBe('play');
    lobby.handle('n', { t: 'leave' });
    expect([last('n').room, last(jan).room, last(eva).room, notices(jan).at(-1)]).toEqual([null, null, null, 'Noor is gestopt met spelen']);
  });
  test('someone who is dropped while nobody is there ends the hole at the moment everything stood still', () => {
    race(tim, jan, eva);
    const began = Date.now() - 300;
    // As long as a soft shot can roll.
    for (let i = 0; i < 10; i++) {
      for (const id of ['n', tim, jan]) hit(id);
      vi.advanceTimersByTime(i < 9 ? 8_300 : 0);
    }
    lobby.disconnect(eva);
    vi.advanceTimersByTime(20_000);
    expect(golf('n').phase).toBe('play');
    const stopped = Date.now() - began;
    for (const id of ['n', tim, jan]) lobby.disconnect(id);
    vi.advanceTimersByTime(50_000);
    for (const id of ['n', tim, jan]) lobby.connect(id);
    settle();
    expect(golf('n')).toMatchObject({ phase: 'score', scores: [10, 10, 10, 0], ties: [stopped, stopped, stopped, 0] });
  });
  test('another race starts for everyone, and the wins stay', () => {
    race(tim, jan);
    win(tim, 'n', tim, jan);
    expect([room(tim).result, room(jan).result, room('n').wins]).toEqual(['win', 'lose', [0, 1, 0]]);
    lobby.handle(tim, { t: 'again' });
    settle();
    expect(room('n').round).toBe(1);
    lobby.handle('n', { t: 'again' });
    settle();
    expect(room(jan)).toMatchObject({ round: 2, result: null, wins: [0, 1, 0], view: { phase: 'load', number: 1, scores: [0, 0, 0] } });
  });

  test('fifty players hit in the same second: small messages, and the server hardly notices', () => {
    const guests = [tim, jan, eva, ...Array.from({ length: 46 }, (_, i) => join(`Gast ${i}`))], everyone = ['n', ...guests];
    race(...guests);
    const from = Object.fromEntries(everyone.map((id) => [id, all.inbox[id].length])), before = { ...all.sent };
    let spent = 0;
    for (const [i, id] of everyone.entries()) {
      const start = clock();
      hit(id, [Math.sin(i) / 3, -Math.abs(Math.cos(i)) / 3]);
      vi.advanceTimersByTime(20);
      spent += clock() - start;
    }
    settle();
    const sizes = everyone.flatMap((id) => all.inbox[id].slice(from[id]).map((m) => JSON.stringify(m).length)), most = Math.max(...sizes);
    expect(golf(jan).balls.every((b) => b.shot)).toBe(true);
    const what = `${all.sent.messages - before.messages} messages, ${all.sent.size - before.size} characters, the largest ${most}, in ${Math.round(spent)} ms`;
    expect(most, what).toBeLessThan(20_000);
    expect(spent, what).toBeLessThan(1_000);
  });
  test('the whole race for a host who connects among fifty players with long names, after three shots each', () => {
    const guests = Array.from({ length: 49 }, (_, i) => join(`Marie-Claire van ${i + 10}`.slice(0, 20))), everyone = ['n', ...guests];
    race(...guests);
    for (let shot = 0; shot < 3; shot++) {
      for (const [i, id] of everyone.entries()) {
        const [[ax, az], [bx, bz]] = HOLES[golf(id).hole].way, soft = 0.1 / Math.hypot(bx - ax, bz - az);
        hit(id, [(bx - ax) * soft + Math.sin(i) / 50, (bz - az) * soft + Math.cos(i) / 50]);
      }
      vi.advanceTimersByTime(5_000);
    }
    lobby.disconnect('n');
    lobby.connect('n');
    expect(golf('n').balls.every((b) => b.shot && b.shot.from[2] !== b.at[2])).toBe(true);
    // Only once per connection, so it may be larger than what goes out while they play.
    expect(JSON.stringify(all.inbox.n.at(-1)).length).toBeLessThan(32_000);
  });
});

test('the games without a stop of their own still take a move while the other one is away', () => {
  play('oxo', tim);
  lobby.disconnect(tim);
  lobby.handle('n', { t: 'move', move: 4 });
  expect((room('n').view as GridView).board[4]).toBe(0);
  lobby.connect(tim);
  lobby.handle('n', { t: 'leave' });
  play('vlaggen', tim);
  lobby.disconnect(tim);
  const flags = () => room('n').view as FlagsView;
  lobby.handle('n', { t: 'move', move: { flag: flags().flag, pick: 2 } });
  expect(flags().mine).toBe(2);
  lobby.connect(tim);
  lobby.handle('n', { t: 'leave' });
  play('uno', tim);
  lobby.disconnect(tim);
  lobby.handle('n', { t: 'move', move: { draw: true } });
  expect((room('n').view as UnoView).scores[0]).toBe(8);
});
