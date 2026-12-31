import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { GolfView, Seat } from '../protocol.ts';
import { ranking } from '../ranking.ts';
import { aim, wobble } from './golf/aim.ts';
import { FEELS, HOLES } from './golf/holes.ts';
import { lie, type Push } from './golf/ball.ts';
import { minigolf, type GolfState } from './minigolf.ts';

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000); });
afterEach(() => { vi.useRealTimers(); });

const wait = (ms: number) => vi.advanceTimersByTime(ms);
const start = (players = 2, solo = false, type?: string): GolfState => {
  const s = minigolf.start(0, solo, undefined, type, players);
  // The hole that was drawn may start higher.
  return { ...s, holes: ['heuvel', 'molen', 'brug'], balls: s.balls.map((b) => ({ ...b, at: lie(HOLES.heuvel, 0, 0) })) };
};
const view = (s: GolfState) => minigolf.view(s, 0) as GolfView;
/** Waits for what happens next and does it. */
function step(s: GolfState) {
  const next = minigolf.timer!(s)!;
  wait(next.ms);
  return next.next();
}
const move = (s: GolfState, seat: Seat, m: unknown) => {
  const next = minigolf.move(s, seat, m);
  expect(next).not.toBeNull();
  return next!;
};
function playing(s: GolfState) {
  s.balls.forEach((b, seat) => { if (!b.gone && !(s.solo && seat === 1)) s = move(s, seat, { ready: s.at }); });
  return step(s);
}
/** Puts a ball this far before the cup, straight in front of it. */
function near(s: GolfState, seat: Seat, far = 0.5): GolfState {
  const hole = HOLES[s.holes[s.at]], [x, z] = hole.cup;
  return { ...s, balls: s.balls.map((b, i) => (i === seat ? { ...b, at: lie(hole, x, z + far) } : b)) };
}
const now = (s: GolfState) => view(s).ms;
const shoot = (s: GolfState, seat: Seat, push: Push = [0, -0.3], t = now(s)) => move(s, seat, { hole: s.at, push, t });
const putt = (s: GolfState, seat: Seat) => shoot(near(s, seat), seat);
const MISS: Push = [0.3, 0];
/** These get in, in this order, a second apart. */
function order(s: GolfState, ...seats: Seat[]) {
  for (const seat of seats) {
    wait(1000);
    s = step(putt(s, seat));
  }
  return s;
}
const points = (s: GolfState) => view(s).scores;
/** These get in at the same moment. */
const together = (s: GolfState, ...seats: Seat[]) => seats.reduce(step, seats.reduce(putt, s));
/** Goes on after a stop, which was very short unless it says when it began. */
const resume = (s: GolfState, stopped: number | null = Date.now()) => minigolf.resume!(s, stopped);
/** The ranking that every game for a group has, as [seat, place]. */
const places = (s: GolfState) => ranking(s.balls.map((b) => ({ name: '', presence: b.gone ? 'gone' : 'here' })), view(s)).map(({ seat, place }) => [seat, place]);

test('three seconds after everyone is ready it starts, or after ten without waiting', () => {
  let s = move(start(), 0, { ready: 0 });
  expect(view(s).phase).toBe('load');
  wait(2000);
  s = move(s, 1, { ready: 0 });
  expect(view(s).phase).toBe('count');
  expect(minigolf.timer!(s)!.ms).toBe(3000);
  expect(view(step(s))).toMatchObject({ phase: 'play', ms: 0, left: null });

  const slow = start();
  expect(minigolf.timer!(slow)!.ms).toBe(10_000);
  expect(view(step(slow)).phase).toBe('count');
});

test('two players: a hole ends when both are in, and after three holes the race is over', () => {
  let s = order(playing(start()), 0, 1);
  expect(view(s).phase).toBe('score');
  expect(points(s)).toEqual([1, 1]);
  s = step(s);
  expect(view(s)).toMatchObject({ phase: 'load', number: 2, total: 3, hole: 'molen' });
  s = step(order(playing(s), 0, 1));
  s = step(order(playing(s), 0, 1));
  expect(view(s).phase).toBe('done');
  expect(minigolf.result(s)).toBe(0);
  expect(minigolf.timer!(s)).toBeNull();
});

test('five players: the strokes of who is in, and ten for who is not in after 60 seconds', () => {
  let s = order(playing(start(5)), 2, 0, 4);
  expect(view(s).phase).toBe('play');
  const fell = s.balls[2].shot!.t + s.balls[2].shot!.ms;
  expect(view(s).left).toBe(60_000 - (now(s) - fell));
  expect(s.balls.map((b) => b.place)).toEqual([2, null, 1, null, 3]);
  s = step(s);
  expect(view(s).phase).toBe('score');
  expect(points(s)).toEqual([1, 10, 1, 10, 1]);
  expect(places(s)).toEqual([[2, 1], [0, 2], [4, 3], [1, 4], [3, 4]]);
});

test('eight players finish a race', () => {
  let s = start(8);
  while (minigolf.result(s) === null) s = step(order(playing(s), 7, 6, 5, 4, 3, 2, 1, 0));
  expect(places(s)).toEqual([[7, 1], [6, 2], [5, 3], [4, 4], [3, 5], [2, 6], [1, 7], [0, 8]]);
  expect(minigolf.result(s)).toBe(7);
});

test('a ball that rolls when the 60 seconds are over does not count', () => {
  let s = order(playing(start(3)), 0);
  wait(59_900);
  s = step(shoot(near(s, 1, 2), 1, [0, -0.35]));
  expect(view(s).phase).toBe('score');
  expect(s.balls[1].place).toBeNull();
  expect(points(s)).toEqual([1, 10, 10]);
});

test('a ball that falls exactly as the 60 seconds end counts', () => {
  let s = shoot(near(order(playing(start(3)), 0), 1), 1);
  s = { ...s, cut: s.balls[1].shot!.t + s.balls[1].shot!.ms };
  s = step(s);
  expect(s.balls[1].place).toBe(2);
});

test('who falls in first is first, also when that shot came later', () => {
  let s = playing(start(4));
  wait(1000);
  s = shoot(near(s, 0, 2.5), 0, [0, -0.45]);
  wait(200);
  s = putt(s, 1);
  const fall = (i: number) => s.balls[i].shot!.t + s.balls[i].shot!.ms;
  expect(fall(1)).toBeLessThan(fall(0));
  // The clock is late for both.
  wait(5000);
  s = minigolf.timer!(s)!.next();
  expect(s.balls.map((b) => b.place)).toEqual([null, 1, null, null]);
  s = minigolf.timer!(s)!.next();
  expect(s.balls.map((b) => b.place)).toEqual([2, 1, null, null]);
  expect(view(s).left).toBe(60_000 - (view(s).ms - fall(1)));
});

test('a late clock does not move the moment something happens', () => {
  const s = start();
  wait(60_000);
  expect(minigolf.timer!(s)!.ms).toBe(0);
  const count = minigolf.timer!(s)!.next();
  expect(count.since).toBe(s.since + 10_000);
  expect(minigolf.timer!(count)!.next().since).toBe(s.since + 13_000);
});

test('a shot dated back falls in earlier, but places given stay', () => {
  let s = playing(start(3));
  wait(1000);
  s = step(putt(s, 0));
  const { cut } = s;
  // Dated half a second back, so it fell before the first one.
  wait(10);
  s = step(shoot(near(s, 1), 1, [0, -0.3], 0));
  expect(s.balls[1].shot!.t + s.balls[1].shot!.ms).toBeLessThan(s.balls[0].shot!.t + s.balls[0].shot!.ms);
  expect(s.cut).toBe(cut);
  expect(s.balls.map((b) => b.place)).toEqual([1, 2, null]);
});

test('a shot dated back starts neither before play nor before its ball is free', () => {
  let s = playing(start());
  wait(100);
  s = shoot(s, 0, [0.05, 0], -400);
  expect(s.balls[0].shot!.t).toBe(0);
  const free = s.balls[0].shot!.ms;
  wait(free - 100 + 200);
  s = shoot(s, 0, [-0.05, 0], 0);
  expect(s.balls[0].shot!.t).toBe(Math.max(free, now(s) - 500));
});

test('equal strokes and time, and not in on the last hole: they share', () => {
  let s = step(together(playing(start(3)), 0, 1, 2));
  s = step(together(playing(s), 0, 1, 2));
  s = playing(s);
  // Nobody gets in on the last hole.
  s = minigolf.leave!(minigolf.leave!(s, 1), 9);
  expect(view(s).phase).toBe('play');
  s = { ...s, cut: now(s) };
  s = step(step(s));
  expect(points(s)).toEqual([12, 0, 12]);
  expect(minigolf.result(s)).toBe('draw');
  expect(places(s)).toEqual([[0, 1], [2, 1]]);
});

test('the last hole decides between equal strokes', () => {
  let s = step(order(playing(start(3)), 0, 1, 2));
  s = playing(step(order(playing(s), 2, 1, 0)));
  expect(points(s)).toEqual([2, 2, 2]);
  s = shoot(shoot(s, 0, MISS), 2, MISS);
  wait(5000);
  s = step(order(s, 1, 0, 2));
  expect(points(s)).toEqual([4, 3, 4]);
  expect(minigolf.result(s)).toBe(1);
  expect(places(s)).toEqual([[1, 1], [0, 2], [2, 3]]);
});

test('junk and early shots change nothing', () => {
  const good = { hole: 0, push: MISS, t: 0 };
  const loading = start(), before = JSON.stringify(loading);
  for (const m of [null, 1, {}, good, { ready: 1 }, { ready: '0' }]) expect(minigolf.move(loading, 0, m)).toBeNull();
  expect(JSON.stringify(loading)).toBe(before);
  expect(minigolf.move(move(loading, 0, { ready: 0 }), 0, { ready: 0 })).toBeNull();

  const s = playing(start());
  for (const m of [null, 1, {}, { ready: 0 }, { ...good, push: [NaN, 0] }, { ...good, push: ['1', 0] }, { ...good, push: [2, 0] }, { ...good, push: [0, 0] },
    { ...good, push: [0.1, 0.1, 0.1] }, { ...good, push: 'ab' }, { ...good, t: 'x' }, { ...good, t: Infinity }, { ...good, hole: 1 }])
    expect(minigolf.move(s, 0, m)).toBeNull();
  expect(minigolf.move(s, 5, good)).toBeNull();
  expect(minigolf.move(move(s, 0, good), 0, good)).toBeNull();
});

test('a slow line may be half a second late, not more', () => {
  const s = playing(start());
  wait(2000);
  const at = (t: number) => shoot(s, 0, MISS, t).balls[0].shot!.t;
  expect([at(1600), at(900), at(5000)]).toEqual([1600, 1500, 2000]);
});

test('hitting fast does not hold up the computer', () => {
  const s = playing(start(2, true));
  const due = () => minigolf.timer!(s)!;
  const before = due();
  expect(before.ms).toBeGreaterThanOrEqual(2000);
  expect(before.ms).toBeLessThanOrEqual(4000);
  wait(100);
  const after = minigolf.timer!(shoot(s, 0, MISS))!;
  expect(after.key).toBe(before.key);
  expect(after.ms).toBe(before.ms - 100);
  const hit = step(s);
  expect(hit.balls[1].shot!.t).toBe(before.ms);
});

test('who leaves counts no more, and the strokes of the others stay', () => {
  let s = step(order(playing(start(3)), 0, 1, 2));
  expect(points(s)).toEqual([1, 1, 1]);
  s = minigolf.leave!(s, 1);
  expect(minigolf.leave!(s, 1)).toBe(s);
  expect(points(s)).toEqual([1, 0, 1]);
  expect(places(s)).toEqual([[0, 1], [2, 2]]);
  expect(view(s).balls.map((b) => b.gone)).toEqual([false, true, false]);
  expect(minigolf.move(s, 1, { ready: 1 })).toBeNull();
  // The last one everybody waited for.
  s = move(move(start(3), 0, { ready: 0 }), 1, { ready: 0 });
  expect(view(minigolf.leave!(s, 2)).phase).toBe('count');
  // The last one under way.
  s = minigolf.leave!(order(playing(start(3)), 0, 1), 2);
  expect(view(s).phase).toBe('score');
  expect(points(s)).toEqual([1, 1, 0]);
  // Nobody to race against.
  s = minigolf.leave!(playing(start()), 0);
  expect(view(s).phase).toBe('done');
  expect(minigolf.result(s)).toBe(1);
  expect(minigolf.timer!(s)).toBeNull();
  expect(minigolf.leave!(s, 1)).toBe(s);
});

test('after a stop the balls lie still and it counts down again', () => {
  let s = order(playing(start(3)), 0);
  s = shoot(near(s, 1, 2), 1, MISS);
  const { from } = s.balls[1].shot!, run = view(s).run;
  wait(100);
  s = resume(s);
  expect(view(s)).toMatchObject({ phase: 'count', ms: 0, run: run + 1, left: null });
  expect(s.balls[1]).toMatchObject({ at: from, shot: null, place: null });
  expect(s.balls[0].place).toBe(1);
  s = step(s);
  expect(view(s)).toMatchObject({ phase: 'play', ms: 0, left: 60_000 });
  expect(shoot(s, 1, MISS).balls[1].shot!.t).toBe(0);

  let loading = start();
  wait(5000);
  loading = resume(loading);
  expect(minigolf.timer!(loading)!.ms).toBe(10_000);
});

test('a ball that was to fall in during a stop counts, and a group goes on after it', () => {
  let s = putt(playing(start(3)), 0);
  const { at } = s.balls[0];
  wait(60_000);
  s = resume(s);
  expect(s.balls[0]).toMatchObject({ shot: null, place: 1, at });
  expect(view(s)).toMatchObject({ phase: 'count', ms: 0, scores: [0, 0, 0] });
  expect(view(step(s)).left).toBe(60_000);
});

test('with two a ball that was to fall in during a stop ends the hole when the other one is in, once', () => {
  for (const ms of [100, 60_000]) {
    let s = putt(order(playing(start()), 1), 0);
    wait(ms);
    s = resume(s);
    expect(view(s)).toMatchObject({ phase: 'score', ms: 0, scores: [1, 1] });
    expect(s.balls.map((b) => b.place)).toEqual([2, 1]);
    wait(1000);
    s = resume(s);
    expect(view(s)).toMatchObject({ phase: 'score', ms: 0, scores: [1, 1] });
    expect(minigolf.timer!(s)!.ms).toBe(4000);
    expect(view(step(s))).toMatchObject({ phase: 'load', number: 2 });
  }
});

test('a ball that still rolls long after a stop gets in, and then the scores show for four seconds, also after another stop', () => {
  for (const solo of [false, true]) {
    let s = shoot(order(playing(start(2, solo, 'ijs')), 1), 0, [0, -0.88]);
    const { t, ms, in: done } = s.balls[0].shot!, over = s.since + t + ms + 4000;
    expect([done, ms > 5000]).toEqual([true, true]);
    for (const gone of [100, 1000, 1000]) {
      wait(gone);
      s = resume(JSON.parse(JSON.stringify(s)));
      expect(view(s)).toMatchObject({ phase: 'score', ms: 0, scores: [1, 1] });
      expect(s.balls.map((b) => b.place)).toEqual([2, 1]);
      expect(Date.now() + minigolf.timer!(s)!.ms).toBe(over);
    }
    s = step(s);
    expect([Date.now(), s.since, view(s).phase, view(s).number]).toEqual([over, over, 'load', 2]);
  }
});

test('of two balls on their way in during a stop the one that falls first is first', () => {
  const both = (players: number) => {
    const s = shoot(near(playing(start(players)), 0, 2.5), 0, [0, -0.45]);
    wait(200);
    const next = putt(s, 1), fall = (i: number) => next.balls[i].shot!.t + next.balls[i].shot!.ms;
    expect(fall(1)).toBeLessThan(fall(0));
    wait(10_000);
    return resume(next);
  };
  const two = both(2);
  expect(view(two)).toMatchObject({ phase: 'score', scores: [1, 1] });
  expect(two.balls.map((b) => b.place)).toEqual([2, 1]);
  const four = both(4);
  expect(view(four)).toMatchObject({ phase: 'count', scores: [0, 0, 0, 0] });
  expect(four.balls.map((b) => b.place)).toEqual([2, 1, null, null]);
});

test('a ball that falls in after the 60 seconds does not count after a stop either, and lies where it was hit', () => {
  const late = (after: number) => {
    const s = putt(order(playing(start(4)), 0), 1), { t, ms, from } = s.balls[1].shot!;
    wait(60_000);
    return { from, ...resume({ ...s, cut: t + ms - after }).balls[1] };
  };
  const { from, at, place } = late(1);
  expect([at, place]).toEqual([from, null]);
  // Exactly at the end counts, as without a stop.
  expect(late(0).place).toBe(2);
});

test('who left does not fall in after a stop', () => {
  let s = minigolf.leave!(putt(playing(start(4)), 0), 0);
  wait(60_000);
  s = resume(s);
  expect(view(s).phase).toBe('count');
  expect(s.balls.map((b) => b.place)).toEqual([null, null, null, null]);
});

test('a shot is never softer than what a finger or a key can give, and the computer keeps to that', () => {
  const s = playing(start()), hit = (force: number) => minigolf.move(s, 0, { hole: 0, push: [0, -force], t: 0 });
  expect([hit(0.0499), hit(-0.0499), hit(1e-9)]).toEqual([null, null, null]);
  expect(hit(0.05)).not.toBeNull();
  // The softest shot it tries, made as much softer as its mistakes can.
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const soft = Math.hypot(...wobble(aim(HOLES.heuvel, FEELS.klassiek, s.balls[1].at, 0, 1)));
  vi.restoreAllMocks();
  expect(soft).toBeCloseTo(0.092);
});

test('a race has its number of holes, never one twice, enough long ones, and every hole turns up', () => {
  const long = Object.values(HOLES).filter((hole) => hole.long).length;
  for (const [type, holes, most] of [['klassiek', 3, 1], ['lang', 5, 3], ['ijs', 3, 1], ['maan', 3, 1]] as const) {
    const seen = new Set<string>(), first = new Set<string>();
    // So often that a hole which may come practically never stays away.
    for (let i = 0; i < 1000; i++) {
      const s = minigolf.start(0, false, undefined, type);
      expect([s.holes.length, new Set(s.holes).size]).toEqual([holes, holes]);
      expect(s.holes.filter((key) => HOLES[key].long).length).toBeGreaterThanOrEqual(Math.min(most, long));
      s.holes.forEach((key) => seen.add(key));
      first.add(s.holes[0]);
    }
    // Also as the first one: long ones have no fixed place.
    expect([seen.size, first.size]).toEqual([Object.keys(HOLES).length, Object.keys(HOLES).length]);
  }
});

test('every version ends, saved at any moment', () => {
  for (const type of Object.keys(minigolf.types)) {
    let s = minigolf.start(0, true, undefined, type);
    expect(new Set(s.holes).size).toBe(type === 'lang' ? 5 : 3);
    for (let i = 0; minigolf.result(s) === null; i++) {
      expect(i).toBeLessThan(500);
      const saved = JSON.parse(JSON.stringify(s));
      expect(saved).toEqual(s);
      s = minigolf.timer!(saved)!.next();
    }
    expect(minigolf.result(s)).toBe(1);
  }
});

/** Playing on this hole, with the ball of seat 0 moved here. */
function on(name: string, x: number, z: number): GolfState {
  const s = playing({ ...start(), holes: [name, 'heuvel', 'molen'] });
  return { ...s, balls: s.balls.map((b, i) => (i ? b : { ...b, at: lie(HOLES[name], x, z) })) };
}

test('a ball in the water can be hit again after two seconds', () => {
  let s = shoot(on('brug', 2, -3.5), 0, [0, -0.5]);
  const { lost, ms } = s.balls[0].shot!;
  expect(lost).toBe(true);
  wait(ms + 1999);
  expect(minigolf.move(s, 0, { hole: 0, push: MISS, t: now(s) })).toBeNull();
  wait(1);
  shoot(s, 0, MISS);
});

test('the mill stands where it was when the ball was hit', () => {
  const s = on('molen', 0, -6.5);
  wait(700);
  const through = (t: number) => shoot(s, 0, [0, -0.4], t).balls[0].at[2] < -7;
  expect([through(700), through(200)]).toEqual([true, false]);
});

test('the scores show for four seconds', () => {
  expect(minigolf.timer!(order(playing(start()), 0, 1))!.ms).toBe(4000);
});

test('the computer waits again after every shot', () => {
  // Every try the same soft shot, which does not get in, and three seconds of waiting.
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  const s = playing(start(2, true)), first = minigolf.timer!(s)!;
  const hit = step(s), { ms, lost, in: done } = hit.balls[1].shot!, second = minigolf.timer!(hit)!;
  vi.restoreAllMocks();
  expect(done).toBe(false);
  expect(second.ms).toBe(ms + (lost ? 2000 : 0) + 3000);
  expect(second.key).not.toBe(first.key);
});

test('who is in, or falling in, hits no more', () => {
  const again = (s: GolfState) => minigolf.move(s, 0, { hole: 0, push: MISS, t: now(s) });
  let s = putt(playing(start(3)), 0);
  wait(1000);
  expect(again(s)).toBeNull();
  // After a stop the shot is forgotten, but the place is not.
  s = step(resume(step(s)));
  expect(s.balls[0].shot).toBeNull();
  expect(again(s)).toBeNull();
});

test('no shot when the 60 seconds are over, also when the clock is late', () => {
  const s = order(playing(start(3)), 0);
  wait(view(s).left!);
  expect(minigolf.move(s, 1, { hole: 0, push: MISS, t: now(s) })).toBeNull();
});

test('after a stop the clock has another key', () => {
  const s = move(move(start(), 0, { ready: 0 }), 1, { ready: 0 });
  expect(minigolf.timer!(resume(s))!.key).not.toBe(minigolf.timer!(s)!.key);
});

test('a missed ball that ran out during a stop stays where it ended', () => {
  let s = shoot(playing(start()), 0, MISS);
  const { at } = s.balls[0];
  wait(60_000);
  s = resume(s);
  expect(s.balls[0]).toMatchObject({ at, shot: null });
  expect(at).not.toEqual(lie(HOLES.heuvel, 0, 0));
});

test('forty players finish a race', () => {
  const seats = Array.from({ length: 40 }, (_, i) => 39 - i);
  let s = start(40);
  for (let hole = 0; hole < 3; hole++) {
    s = playing(s);
    for (const seat of seats) {
      wait(10);
      s = putt(s, seat);
    }
    while (view(s).phase === 'play') s = step(s);
    s = step(s);
  }
  expect(points(s)).toEqual(seats.map(() => 3));
  expect(places(s)).toEqual(seats.map((seat, i) => [seat, i + 1]));
  expect(minigolf.result(s)).toBe(39);
});

test('equal strokes are told apart by the time, and both only change after the hole', () => {
  let s = playing(start(3));
  expect(places(s)).toEqual([[0, 1], [1, 1], [2, 1]]);
  s = order(s, 2, 0);
  expect(view(s)).toMatchObject({ phase: 'play', scores: [0, 0, 0], ties: [0, 0, 0] });
  expect(places(s)).toEqual([[0, 1], [1, 1], [2, 1]]);
  s = order(s, 1);
  expect(view(s)).toMatchObject({ phase: 'score', scores: [1, 1, 1] });
  expect(places(s)).toEqual([[2, 1], [0, 2], [1, 3]]);
  const { ties } = view(s);
  s = step(s);
  expect(view(s)).toMatchObject({ phase: 'load', ties });
  s = step(order(playing(s), 0, 2, 1));
  s = step(order(playing(s), 1, 2, 0));
  expect(view(s)).toMatchObject({ phase: 'done', scores: [3, 3, 3] });
  expect(JSON.parse(JSON.stringify(view(s)))).toEqual(view(s));
});

test('while loading a group waits for who is here and not ready, not for who is away', () => {
  const clock = (s: GolfState, ...away: Seat[]) => minigolf.timer!(s, new Set(away))!;
  const fresh = start(3), one = move(fresh, 0, { ready: 0 }), usual = minigolf.timer!(fresh)!;
  // Somebody who is here is not ready, or nobody is.
  for (const next of [clock(one), clock(one, 2), clock(fresh, 1, 2), clock(one, 0, 1, 2)]) expect(next).toMatchObject({ key: usual.key, ms: 10_000 });
  wait(2000);
  const at = clock(one, 1, 2);
  expect(at.ms).toBe(0);
  expect(at.key).not.toBe(usual.key);
  wait(5);
  expect(clock(one, 1, 2).key).toBe(at.key);
  const count = at.next();
  expect(view(count)).toMatchObject({ phase: 'count', ms: 0 });
  // The server also calls who left for good away.
  expect(clock(minigolf.leave!(one, 2), 1, 2).ms).toBe(0);
  expect(clock(minigolf.leave!(one, 0), 0, 1).ms).toBe(7995);
});

test('once it counts down, who is away changes nothing', () => {
  const same = (s: GolfState) => {
    const { key, ms } = minigolf.timer!(s)!;
    expect(minigolf.timer!(s, new Set([1, 2]))).toMatchObject({ key, ms });
  };
  let s = start(3);
  for (const seat of [0, 1, 2]) s = move(s, seat, { ready: 0 });
  same(s);
  s = order(step(s), 0);
  same(s);
  s = step(s);
  expect(view(s).phase).toBe('score');
  same(s);
});

test('while loading nobody waits for who left, also when only the race knows that', () => {
  const s = minigolf.leave!(move(start(3), 0, { ready: 0 }), 2);
  expect(minigolf.timer!(s, new Set([1]))!.ms).toBe(0);
  expect(minigolf.timer!(s, new Set())!.ms).toBe(10_000);
});

test('starting early has another key after a stop', () => {
  const s = move(start(3), 0, { ready: 0 }), away = new Set([1, 2]), before = minigolf.timer!(s, away)!, after = minigolf.timer!(resume(s), away)!;
  expect([before.ms, after.ms]).toEqual([0, 0]);
  expect(after.key).not.toBe(before.key);
});

/** When this ball fell in, or stops. */
const until = ({ balls }: GolfState, seat: Seat) => balls[seat].shot!.t + balls[seat].shot!.ms;
/** This many strokes used already in this hole. */
const used = (s: GolfState, seat: Seat, strokes: number): GolfState => ({ ...s, balls: s.balls.map((b, i) => (i === seat ? { ...b, strokes } : b)) });
/** The soft shot that misses. */
const miss = (s: GolfState, seat: Seat) => shoot(s, seat, MISS);

test('everyone plays the hole to the end, and strokes and time are counted', () => {
  let s = miss(playing(start()), 0);
  expect(s.balls.map((b) => b.strokes)).toEqual([1, 0]);
  wait(5000);
  s = step(putt(s, 0));
  const first = until(s, 0);
  expect(view(s)).toMatchObject({ phase: 'play', scores: [0, 0], ties: [0, 0], fewest: true });
  wait(1000);
  s = step(putt(s, 1));
  expect(view(s)).toMatchObject({ phase: 'score', scores: [2, 1], ties: [first, until(s, 1)] });
  s = step(s);
  expect(s.balls.map((b) => b.strokes)).toEqual([0, 0]);
  s = step(order(playing(s), 1, 0));
  expect(view(s)).toMatchObject({ number: 3, scores: [3, 2] });
});

test('the fewest strokes win from who was always first', () => {
  let s = start();
  while (minigolf.result(s) === null) {
    s = miss(playing(s), 0);
    wait(5000);
    s = step(order(s, 0, 1));
  }
  expect(points(s)).toEqual([6, 3]);
  expect(view(s).ties[0]).toBeLessThan(view(s).ties[1]);
  expect(minigolf.result(s)).toBe(1);
});

test('with equal strokes the least time wins, and equal in both is a draw', () => {
  let s = start();
  while (minigolf.result(s) === null) s = step(order(playing(s), 1, 0));
  expect([points(s), minigolf.result(s)]).toEqual([[3, 3], 1]);
  s = start();
  while (minigolf.result(s) === null) s = step(together(playing(s), 0, 1));
  expect([points(s), minigolf.result(s)]).toEqual([[3, 3], 'draw']);
});

test('who is not in 60 seconds after the first one gets ten strokes and the whole time', () => {
  let s = order(playing(start(3)), 0);
  const end = until(s, 0) + 60_000;
  for (let i = 0; i < 3; i++) {
    s = miss(s, 1);
    wait(5000);
  }
  s = step(s);
  expect(s.balls[1].strokes).toBe(3);
  expect(view(s)).toMatchObject({ phase: 'score', scores: [1, 10, 10], ties: [end - 60_000, end, end] });
});

test('the tenth stroke can still fall in', () => {
  let s = step(putt(used(playing(start()), 0, 9), 0));
  expect(s.balls[0]).toMatchObject({ strokes: 10, place: 1 });
  s = order(s, 1);
  expect(points(s)).toEqual([10, 1]);
});

test('after the tenth stroke misses there is no other, and the player is done once the ball lies still', () => {
  let s = miss(used(order(playing(start()), 1), 0, 9), 0);
  const end = until(s, 0);
  wait(end - now(s) - 1);
  expect(minigolf.timer!(s)!.ms).toBe(1);
  wait(1);
  expect(minigolf.move(s, 0, { hole: 0, push: MISS, t: now(s) })).toBeNull();
  s = minigolf.timer!(s)!.next();
  expect(view(s)).toMatchObject({ phase: 'score', ms: 0, scores: [10, 1], ties: [end, until(s, 1)] });
});

test('after a tenth stroke into the water the player is done when the ball would be back', () => {
  let s = used(on('brug', 2, -3.5), 0, 9);
  s = shoot(order(s, 1), 0, [0, -0.5]);
  expect(s.balls[0].shot!.lost).toBe(true);
  const end = until(s, 0) + 2000;
  s = step(s);
  expect(view(s)).toMatchObject({ phase: 'score', ms: 0, scores: [10, 1], ties: [end, until(s, 1)] });
});

test('who runs out of strokes first also starts the 60 seconds, and only once', () => {
  let s = step(miss(used(playing(start(3)), 0, 9), 0));
  expect(view(s)).toMatchObject({ phase: 'play', left: 60_000 });
  const { cut } = s;
  s = step(miss(used(s, 1, 9), 1));
  expect([s.cut, view(s).phase]).toEqual([cut, 'play']);
  // Nothing more happens before the end.
  expect(minigolf.timer!(s)!.ms).toBe(view(s).left);
  expect(view(step(s))).toMatchObject({ phase: 'score', scores: [10, 10, 10], ties: [cut, cut, cut] });
});

test('a tenth stroke that falls in at the same moment as the last other ball counts', () => {
  let s = playing(start());
  s = putt(putt(used(s, 1, 9), 0), 1);
  s = step(step(s));
  expect(view(s)).toMatchObject({ phase: 'score', scores: [1, 10], ties: [until(s, 0), until(s, 0)] });
  expect(s.balls.map((b) => b.place)).toEqual([1, 2]);
});

test('the computer stops after ten strokes too', () => {
  let s = used(playing(start(2, true)), 1, 9);
  // A soft shot that does not get in.
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  s = step(s);
  vi.restoreAllMocks();
  expect(s.balls[1]).toMatchObject({ strokes: 10, shot: { in: false } });
  s = step(s);
  expect(view(s)).toMatchObject({ phase: 'play', left: 60_000 });
  expect(minigolf.timer!(s)!.ms).toBe(60_000);
  expect(points(order(s, 0))).toEqual([1, 10]);
});

test('a ball put back after a stop costs no stroke, and one that ran out or fell in does', () => {
  let s = miss(playing(start(4)), 0);
  wait(5000);
  // The second one still rolls when the race goes on, and the third one falls in.
  s = putt(shoot(near(s, 1, 8), 1, [0.05, -0.6]), 2);
  const stopped = Date.now() + 10, fell = until(s, 2);
  wait(10);
  s = resume(s, stopped);
  expect(s.balls.map((b) => b.strokes)).toEqual([1, 0, 1, 0]);
  expect(s.balls.map((b) => b.place)).toEqual([null, null, 1, null]);
  s = order(step(s), 0, 1, 3);
  expect(view(s)).toMatchObject({ phase: 'score', scores: [2, 1, 1, 1] });
  expect(view(s).ties).toEqual([5010 + until(s, 0), 5010 + until(s, 1), fell, 5010 + until(s, 3)]);
});

test('two long stops in one hole add nothing to its time', () => {
  let s = playing(start());
  for (const played of [3000, 2000]) {
    wait(played);
    const stopped = Date.now();
    wait(3_600_000);
    s = step(resume(JSON.parse(JSON.stringify(s)), stopped));
  }
  s = order(s, 1, 0);
  expect(view(s).ties).toEqual([5000 + until(s, 0), 5000 + until(s, 1)]);
});

test('a stop while it counts down or loads adds no time, and time never goes back', () => {
  let s = playing(start());
  wait(3000);
  s = resume(s, Date.now());
  expect(s.played).toBe(3000);
  for (const stopped of [Date.now() + 1000, Date.now() - 5000, null]) {
    wait(3_600_000);
    s = resume(s, stopped);
    expect(s.played).toBe(3000);
  }
  s = step(s);
  // The clock was set back.
  expect(resume(s, s.since - 9000).played).toBe(3000);
});

test('when nobody knows when the stop began, the time goes on from the last shot or fall', () => {
  let s = playing(start(3));
  expect(resume(s, null).played).toBe(0);
  s = order(s, 0);
  const fell = until(s, 0);
  wait(3_600_000);
  expect(resume(s, null).played).toBe(fell);
  s = playing(start());
  wait(1500);
  s = miss(s, 0);
  wait(3_600_000);
  s = resume(s, null);
  expect(s.played).toBe(1500);
  // Again, before anything else happened.
  expect(resume(step(s), null).played).toBe(1500);
});

test('the tenth stroke around a stop: back when it still rolled, done when it ran out', () => {
  const tenth = () => miss(used(order(playing(start()), 1), 0, 9), 0);
  let s = tenth();
  wait(10);
  s = resume(s, Date.now());
  expect(view(s).phase).toBe('count');
  expect(s.balls[0]).toMatchObject({ strokes: 9, shot: null });
  shoot(step(s), 0);
  s = tenth();
  const end = until(s, 0), stopped = Date.now() + 10;
  wait(3_600_000);
  s = resume(s, stopped);
  expect(view(s)).toMatchObject({ phase: 'score', ms: 0, scores: [10, 1], ties: [end, until(s, 1)] });
});

test('who still has a ball put back plays on, also when the other one falls in later than that ball would have stopped', () => {
  let s = shoot(near(playing(start()), 0, 2.5), 0, [0, -0.45]);
  s = shoot(used(s, 1, 9), 1, [0.05, 0]);
  expect(until(s, 1)).toBeLessThan(until(s, 0));
  s = resume(s, Date.now());
  expect(view(s).phase).toBe('count');
  expect(s.balls.map((b) => [b.strokes, b.place])).toEqual([[1, 1], [9, null]]);
});

test('every version plays all its holes, however far someone leads', () => {
  for (const type of Object.keys(minigolf.types)) {
    let s = minigolf.start(0, false, undefined, type), holes = 0;
    for (; minigolf.result(s) === null; holes++) {
      s = order(playing(s), 0);
      s = step(step(miss(used(s, 1, 9), 1)));
    }
    expect([holes, points(s)]).toEqual([s.holes.length, [holes, holes * 10]]);
  }
});

test('who leaves has no strokes and no time, and those of the others stay', () => {
  let s = step(order(playing(start(3)), 0, 1, 2));
  const { ties } = view(s);
  s = minigolf.leave!(s, 1);
  expect(view(s)).toMatchObject({ scores: [1, 0, 1], ties: [ties[0], 0, ties[2]] });
  s = order(playing(s), 2, 0);
  expect(view(s)).toMatchObject({ phase: 'score', scores: [2, 0, 2] });
  expect(view(s).ties[1]).toBe(0);
});

test('when the last one still playing leaves, the hole ends for the others', () => {
  let s = step(miss(used(order(playing(start(3)), 0), 1, 9), 1));
  wait(500);
  const end = now(s);
  s = minigolf.leave!(s, 2);
  expect(view(s)).toMatchObject({ phase: 'score', scores: [1, 10, 0], ties: [until(s, 0), end, 0] });
});

test('a hole ends no earlier than its last player, also when the last ball fell before that by a shot dated back', () => {
  let s = playing(start());
  s = shoot(used(s, 0, 9), 0, [0.05, 0]);
  const end = until(s, 0);
  s = step(s);
  s = shoot(near(s, 1), 1, [0, -0.3], 0);
  expect(until(s, 1)).toBeLessThan(end);
  s = step(s);
  expect(view(s)).toMatchObject({ phase: 'score', ties: [end, until(s, 1)] });
});

test('a tenth stroke that was to end after the 60 seconds ends with them after a stop', () => {
  let s = miss(used(order(playing(start()), 1), 0, 9), 0);
  const cut = until(s, 0) - 10, stopped = Date.now() + 10;
  wait(3_600_000);
  s = resume({ ...s, cut }, stopped);
  expect(view(s)).toMatchObject({ phase: 'score', ms: 0, scores: [10, 1], ties: [cut, until(s, 1)] });
});

test('who left does not make a hole longer for who is not in', () => {
  let s = playing(start(3));
  s = shoot(used(s, 2, 9), 2, [0.05, 0]);
  s = step(shoot(used(s, 0, 9), 0, [0.07, 0]));
  const early = until(s, 2), late = until(s, 0);
  s = minigolf.leave!(step(s), 0);
  s = step(shoot(near(s, 1), 1, [0, -0.3], 0));
  expect([early < late, until(s, 1) < late]).toEqual([true, true]);
  expect(view(s)).toMatchObject({ phase: 'score', scores: [0, 1, 10], ties: [0, until(s, 1), Math.max(early, until(s, 1))] });
});

test('the scores show for four seconds after the last ball lies still, also when it rolls on after the 60 seconds, and that costs no time', () => {
  for (const stops of [[], [100, 3000, 1000]]) {
    let s = order(playing(start(3, false, 'ijs')), 0);
    const { cut } = s;
    wait(cut! - 100 - now(s));
    s = shoot(shoot(s, 1, [0.06, -0.6]), 2, MISS);
    s = step(s);
    const over = s.since + 4000, still = until(s, 1);
    expect([still - cut! > 6000, over - Date.now()]).toEqual([true, still - cut! + 4000]);
    for (const gone of stops) {
      wait(gone);
      s = resume(JSON.parse(JSON.stringify(s)));
      expect(Date.now() + minigolf.timer!(s)!.ms).toBe(over);
    }
    expect(view(s)).toMatchObject({ phase: 'score', ms: 0, scores: [1, 10, 10], ties: [until(s, 0), cut, cut] });
    s = step(s);
    expect([Date.now(), view(s).phase, view(s).number]).toEqual([over, 'load', 2]);
  }
});

test('a ball in the water at the end is back before the scores, and nobody waits for the ball of who left', () => {
  let s = { ...playing(start(3)), holes: ['brug', 'heuvel', 'molen'] };
  s = { ...s, balls: s.balls.map((b) => ({ ...b, at: lie(HOLES.brug, -1.5, -3) })) };
  s = step(putt(s, 0));
  const { cut } = s;
  wait(cut! - 100 - now(s));
  s = shoot(s, 1, [0, -0.5]);
  expect(s.balls[1].shot!.lost).toBe(true);
  const end = s.since + cut!;
  expect(step(s).since).toBe(end + until(s, 1) + 2000 - cut!);
  vi.setSystemTime(end - 100);
  expect(step(minigolf.leave!(s, 1)).since).toBe(end);
});
