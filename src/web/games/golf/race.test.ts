import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { HOLES } from '../../../shared/games/golf/holes.ts';
import { lie, type Push } from '../../../shared/games/golf/ball.ts';
import { minigolf, type GolfState } from '../../../shared/games/minigolf.ts';
import type { GolfView, Room } from '../../../shared/protocol.ts';
import { ranking } from '../../../shared/ranking.ts';
import { createRace } from './race.ts';

/** The clock of the page runs on another time than that of the server. */
const PAGE = 990_000;
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const now = () => Date.now() - PAGE, wait = (ms: number) => vi.advanceTimersByTime(ms);
const PUTT: Push = [0, -0.3], ROLL: Push = [0, 0.1];

/** After a very short stop. */
const resume = (s: GolfState) => minigolf.resume!(s, Date.now());

/** The line below the field. The screen looks at the settings of the device as it loads. */
async function lines() {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const { Line } = await import('../Minigolf.tsx');
  return (it: ReturnType<typeof table>) => renderToStaticMarkup(createElement(Line, { room: it.room, view: it.view(), told: it.told() }));
}

/** A race for two with a page that hears every change, `late` ms after it happened. */
function table(players = 2) {
  let s: GolfState = { ...minigolf.start(0, false, undefined, 'klassiek', players), holes: ['heuvel', 'molen', 'brug'] };
  // The hole that was drawn may start higher.
  s = { ...s, balls: s.balls.map((b) => ({ ...b, at: lie(HOLES.heuvel, 0, 0) })) };
  const room = { id: 'a', round: 1, seat: 0, type: 'klassiek', opponent: { name: 'Sam', away: false }, group: null } as Room;
  let race = createRace();
  const it = {
    get race() { return race; },
    get state() { return s; },
    room,
    view: () => minigolf.view(s, 0) as GolfView,
    /** Changes the race without the page hearing it. */
    quiet: (change: (s: GolfState) => GolfState) => void (s = change(s)),
    hear: (late = 0) => { const view = it.view(); wait(late); race.hear(room, view, now()); },
    reload: () => { race = createRace(); it.hear(); },
    next: () => { const next = minigolf.timer!(s)!; wait(next.ms); s = next.next(); it.hear(); },
    hit: (seat: number, push: Push) => { s = minigolf.move(s, seat, { hole: s.at, push, t: it.view().ms })!; it.hear(); },
    /** Out of strokes, so nobody waits for this one. */
    spent: (seat: number) => { s = { ...s, ended: s.ended.with(seat, 0), balls: s.balls.map((b, i) => (i === seat ? { ...b, strokes: 10 } : b)) }; it.hear(); },
    /** Just before the cup. */
    near: (seat: number) => { const [x, z] = HOLES[s.holes[s.at]].cup; s = { ...s, balls: s.balls.map((b, i) => (i === seat ? { ...b, at: lie(HOLES[s.holes[s.at]], x, z + 0.8) } : b)) }; it.hear(); },
    told: () => race.told(now()),
  };
  it.hear();
  for (let seat = 0; seat < players; seat++) s = minigolf.move(s, seat, { ready: 0 })!;
  it.hear();
  return it;
}
const playing = (players?: number) => { const it = table(players); it.next(); return it; };

test('it counts down from three and looks from above until the last second', () => {
  const it = table();
  expect([it.told().count, it.race.above(now())]).toEqual([3, 1]);
  wait(1500);
  expect([it.told().count, it.race.above(now())]).toEqual([2, 1]);
  wait(1000);
  expect(it.told()).toMatchObject({ count: 1, can: false });
  expect(it.race.above(now())).toBeCloseTo(0.5);
  // The mill already turns, and does not jump when play begins.
  expect(it.race.time(now())).toBe(-500);
  it.next();
  expect(it.told()).toMatchObject({ count: null, can: true, mine: 'lies' });
  expect([it.race.above(now()), it.race.time(now())]).toEqual([0, 0]);
});

test('the fastest message sets the clock', () => {
  const it = playing();
  wait(1000);
  it.hear(300);
  expect(it.race.time(now())).toBe(1300);
  it.reload();
  it.hear(200);
  expect(it.race.time(now())).toBe(1500);
  const slow = playing();
  slow.quiet((s) => ({ ...s, run: s.run + 1 }));
  slow.hear(400);
  expect(slow.race.time(now())).toBe(0);
  // This one came 100 ms late instead of 400.
  slow.hear(100);
  expect(slow.race.time(now())).toBe(400);
});

test('your own ball rolls at once, and lies back when nobody confirms it', () => {
  const it = playing(), start = it.state.balls[0].at;
  wait(500);
  expect(it.race.shoot(ROLL, now())).toEqual({ hole: 0, push: ROLL, t: 500 });
  // Not twice.
  expect(it.race.shoot(ROLL, now())).toBeNull();
  wait(300);
  expect(it.told()).toMatchObject({ mine: 'rolls', can: false });
  expect(it.race.ball(0, now()).spot[2]).toBeGreaterThan(start[2]);
  // News about something else does not confirm it.
  it.hear();
  expect(it.told().mine).toBe('rolls');
  wait(1201);
  expect(it.told()).toMatchObject({ mine: 'lies', can: true });
  expect(it.race.ball(0, now()).spot).toEqual(start);
});

test('your shot counts at once, and no more when nobody confirms it', async () => {
  const line = await lines(), it = playing();
  it.quiet((s) => ({ ...s, balls: s.balls.map((b) => ({ ...b, strokes: 9 })) }));
  it.hear();
  expect([it.told().strokes, line(it)]).toEqual([9, 'Slag 10 van 10']);
  it.race.shoot([0, 0.05], now());
  expect(it.told().strokes).toBe(10);
  // It lies again, and was the last one.
  wait(1450);
  expect([it.told(), line(it), it.race.follow(now())]).toMatchObject([{ strokes: 10, mine: 'lies', can: false }, 'Je 10 slagen zijn op', 1]);
  wait(100);
  expect([it.told(), line(it), it.race.follow(now())]).toMatchObject([{ strokes: 9, mine: 'lies', can: true }, 'Slag 10 van 10', 0]);
}, 30_000);

test('until your first shot in the first hole it says how to hit', async () => {
  const line = await lines(), it = playing();
  expect(line(it)).toBe('Sleep en laat los');
  it.race.shoot([0, 0.05], now());
  wait(1450);
  expect(line(it)).toBe('Slag 2 van 10');
  // Nobody confirmed it.
  wait(100);
  expect(line(it)).toBe('Sleep en laat los');
  it.hit(0, [0, 0.05]);
  wait(1450);
  expect(line(it)).toBe('Slag 2 van 10');
  it.quiet((s) => ({ ...s, at: 1, balls: s.balls.map((b) => ({ ...b, strokes: 0, shot: null })) }));
  it.hear();
  expect(line(it)).toBe('Slag 1 van 10');
}, 30_000);

test('after ten strokes you are done, once your ball lies still', async () => {
  const line = await lines(), it = playing();
  it.quiet((s) => ({ ...s, balls: s.balls.map((b) => ({ ...b, strokes: 9 })) }));
  it.hit(0, ROLL);
  expect([it.told(), line(it), it.race.follow(now())]).toMatchObject([{ strokes: 10, mine: 'rolls', left: null }, 'Je bal rolt', 0]);
  it.next();
  expect([it.told(), line(it), it.race.follow(now())]).toMatchObject([{ mine: 'lies', can: false, left: 60 }, 'Je 10 slagen zijn op', 1]);
  expect(it.race.shoot(ROLL, now())).toBeNull();
  // The other one falls in: until that is there, nothing says that the hole is over.
  it.near(1);
  it.hit(1, PUTT);
  it.next();
  expect(it.view().phase).toBe('score');
  expect([it.told().over, line(it)]).toEqual([false, 'Je 10 slagen zijn op']);
  wait(400);
  expect([it.told(), line(it), it.race.follow(now())]).toMatchObject([{ over: true, best: 1 }, 'Niet binnen: 10 slagen', 1]);
}, 30_000);

test('the strokes, the time and the best one of a hole show together, once every ball lies still', () => {
  const it = playing(3);
  it.near(1);
  it.hit(1, PUTT);
  it.next();
  it.spent(0);
  wait(1000);
  // The time is up while the third ball rolls to nowhere.
  it.hit(2, [0, 0.4]);
  it.quiet((s) => ({ ...s, cut: it.view().ms + 100 }));
  it.next();
  expect(it.view()).toMatchObject({ phase: 'score', scores: [10, 1, 10] });
  const { ms } = it.state.balls[2].shot!, before = { scores: [0, 0, 0], ties: [0, 0, 0], best: null, over: false };
  expect(ms).toBeGreaterThan(300);
  expect(it.told()).toMatchObject(before);
  wait(ms - 110);
  expect(it.told()).toMatchObject(before);
  wait(20);
  expect(it.told()).toMatchObject({ scores: [10, 1, 10], ties: it.view().ties, best: 1, over: true });
  it.next();
  expect(it.told()).toMatchObject({ scores: [10, 1, 10], ties: it.view().ties, best: null, over: false });
});

test('the scores show for four seconds when a ball rolls on long after the time is up', () => {
  const it = playing(3);
  it.quiet((s) => ({ ...s, type: 'ijs' }));
  it.room.type = 'ijs';
  it.near(0);
  it.hit(0, PUTT);
  it.next();
  it.spent(1);
  it.hit(2, [0.06, -0.6]);
  it.quiet((s) => ({ ...s, cut: it.view().ms + 100 }));
  it.next();
  expect(it.view().phase).toBe('score');
  let shown = 0;
  for (const left = minigolf.timer!(it.state)!.ms; shown < left; shown += 100) {
    expect(it.told().over).toBe(left - shown <= 4000);
    wait(100);
  }
  expect(shown).toBeGreaterThan(10_000);
});

test('the best one of a hole has the fewest strokes, then was in first, and still takes part', () => {
  const it = group(5), ended = (balls: [strokes: number, place: number | null][]) => {
    it.quiet((s) => ({ ...s, phase: 'score', balls: balls.map(([strokes, place]) => ({ ...s.balls[0], strokes, place })) }));
    it.hear();
    return it.told().best;
  };
  expect(ended([[4, 1], [3, 4], [10, null], [3, 3], [5, 2]])).toBe(3);
  it.quiet((s) => minigolf.leave!(s, 3));
  it.hear();
  expect(it.told().best).toBe(1);
  // Who got in with the tenth is better than who did not.
  expect(ended([[10, null], [10, 1], [10, null], [10, null], [10, null]])).toBe(1);
  expect(ended([[10, null], [2, null], [10, null], [10, null], [10, null]])).toBeNull();
});

test('the shot of the server replaces your own', () => {
  const it = playing();
  wait(500);
  const move = it.race.shoot(ROLL, now());
  wait(200);
  it.quiet((s) => minigolf.move(s, 0, move)!);
  it.hear();
  wait(5000);
  expect(it.told()).toMatchObject({ mine: 'lies', can: true });
  expect(it.race.ball(0, now()).spot).toEqual(it.state.balls[0].at);
  expect(it.state.balls[0].at[2]).toBeGreaterThan(0);
});

test('nothing tells that a ball is in before it is there, also not the strokes', () => {
  const it = playing();
  it.spent(1);
  it.near(0);
  wait(100);
  it.hit(0, PUTT);
  const { t, ms } = it.state.balls[0].shot!;
  expect(it.state.balls[0].shot!.in).toBe(true);
  expect(it.told()).toMatchObject({ mine: 'rolls', best: null, scores: [0, 0] });
  // The hole is over at the edge of the cup, and then the ball still drops.
  it.next();
  expect(it.view()).toMatchObject({ phase: 'score', scores: [1, 10] });
  expect(it.race.time(now())).toBeCloseTo(t + ms, 0);
  expect(it.told()).toMatchObject({ mine: 'rolls', best: null, scores: [0, 0], over: false });
  wait(400);
  expect(it.told()).toMatchObject({ mine: 'in', best: 0, scores: [1, 10], over: true });
});

test('a ball that still rolls when the hole ends finishes on screen, and after loading again it lies there', () => {
  const it = playing(), start = it.state.balls[1].at;
  it.near(0);
  it.hit(0, PUTT);
  it.next();
  // The time is up just after this one was hit.
  it.quiet((s) => ({ ...s, cut: it.view().ms + 100 }));
  it.hit(1, [0, 0.2]);
  it.next();
  expect(it.view().phase).toBe('score');
  expect(it.race.ball(1, now())).toMatchObject({ now: 'rolls' });
  expect(it.race.ball(1, now()).spot).not.toEqual(it.state.balls[1].at);
  it.reload();
  expect(it.race.ball(1, now())).toEqual({ now: 'lies', spot: it.state.balls[1].at });
  expect(it.state.balls[1].at).not.toEqual(start);
  expect(it.told()).toMatchObject({ mine: 'in', best: 0, scores: [1, 10], over: true });
});

test('when the time was up just after the other one was in, it says so once your ball is there', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const { Line } = await import('../Minigolf.tsx');
  for (const [near, push, ends] of [[true, PUTT, 'in'], [false, [0, 0.9], 'rolls']] as const) {
    const it = playing(), line = () => renderToStaticMarkup(createElement(Line, { room: it.room, view: it.view(), told: it.told() }));
    it.near(1);
    it.hit(1, PUTT);
    wait(100);
    if (near) it.near(0);
    it.hit(0, [...push]);
    it.quiet((s) => ({ ...s, cut: s.balls[1].shot!.t + s.balls[1].shot!.ms + 1 }));
    it.next();
    it.next();
    expect(it.view()).toMatchObject({ phase: 'score', scores: [10, 1] });
    // The ball of the other one still drops.
    expect(line()).toBe('Je bal rolt');
    wait(600);
    expect(it.told()).toMatchObject({ mine: ends, over: near });
    expect(line()).toBe(near ? 'Te laat: 10 slagen' : 'Je bal rolt');
    wait(8000);
    expect(it.told()).toMatchObject({ mine: near ? 'in' : 'lies', best: 1, over: true });
    expect(line()).toBe(near ? 'Te laat: 10 slagen' : 'Niet binnen: 10 slagen');
  }
}, 30_000);

test('a ball in the water is gone for two seconds and then lies back', () => {
  const it = playing(), brug = { ...it.state, holes: ['brug'] };
  it.quiet(() => ({ ...brug, run: 9 }));
  it.quiet((s) => ({ ...s, balls: s.balls.map((b) => ({ ...b, at: lie(HOLES.brug, -1.5, -3) })) }));
  it.hear();
  it.hit(0, [0, -0.5]);
  const { shot } = it.state.balls[0];
  expect(shot!.lost).toBe(true);
  expect(it.told().mine).toBe('rolls');
  wait(shot!.ms + 10);
  expect(it.told()).toMatchObject({ mine: 'wet', can: false });
  wait(2000);
  expect(it.told()).toMatchObject({ mine: 'lies', can: true });
  expect(it.race.ball(0, now()).spot).toEqual(lie(HOLES.brug, -1.5, -3));
});

test('the 60 seconds run on this device, and show once the first ball is there', () => {
  const it = playing(3);
  it.near(1);
  it.hit(1, PUTT);
  it.next();
  expect([it.view().left, it.told().left]).toEqual([60_000, null]);
  wait(1000);
  expect(it.told().left).toBe(59);
  wait(58_500);
  expect(it.told()).toMatchObject({ left: 1, can: true });
  wait(600);
  // The server did not say yet that it is over.
  expect(it.told()).toMatchObject({ left: 0, can: false });
});

test('after a stop it counts down again and forgets the shot that was not confirmed', () => {
  const it = playing(), start = it.state.balls[0].at;
  it.race.shoot(ROLL, now());
  wait(300);
  it.quiet(resume);
  it.hear();
  expect(it.told()).toMatchObject({ count: 3, can: false, mine: 'lies' });
  expect(it.race.ball(0, now()).spot).toEqual(start);
});

test('no shot while the other one is away', () => {
  const it = playing();
  it.room.opponent!.away = true;
  it.hear();
  expect(it.told().can).toBe(false);
  expect(it.race.shoot(ROLL, now())).toBeNull();
});

/** A group whose names are Gast 0, Gast 1 and so on. */
const group = (players: number) => {
  const it = playing(players);
  Object.assign(it.room, { opponent: null, group: it.state.balls.map((_, seat) => ({ name: `Gast ${seat}`, presence: 'here' })) });
  return it;
};
/** Puts a ball this far before the cup. */
const lay = (it: ReturnType<typeof table>, seat: number, before: number) => {
  const { heuvel } = HOLES, at = lie(heuvel, heuvel.cup[0], heuvel.cup[1] + before);
  it.quiet((s) => ({ ...s, balls: s.balls.map((b, i) => (i === seat ? { ...b, at, shot: null } : b)) }));
  it.hear();
};

test('once your ball is in the camera follows the nearest one that still plays, until that one is in or gone', () => {
  const it = group(5), whom = () => it.race.follow(now());
  lay(it, 1, 6);
  lay(it, 2, 4);
  lay(it, 3, 5);
  it.near(0);
  expect(whom()).toBe(0);
  it.hit(0, PUTT);
  it.next();
  // First you see your own ball drop.
  expect(whom()).toBe(0);
  wait(500);
  expect(whom()).toBe(2);
  // Someone who comes closer does not take it over.
  lay(it, 3, 1);
  expect(whom()).toBe(2);
  it.near(2);
  it.hit(2, PUTT);
  it.next();
  expect(whom()).toBe(2);
  wait(500);
  expect(whom()).toBe(3);
  it.quiet((s) => minigolf.leave!(s, 3));
  it.hear();
  expect(whom()).toBe(1);
  // The hole is over: it stays where it is.
  it.spent(4);
  it.near(1);
  it.hit(1, PUTT);
  it.next();
  expect(it.view().phase).toBe('score');
  wait(1000);
  expect(whom()).toBe(1);
  it.next();
  expect([it.view().number, whom()]).toEqual([2, 0]);
});

test('with two the camera also goes to the other ball once you are done, and stays there after the hole', () => {
  const it = playing(), whom = () => it.race.follow(now());
  it.near(0);
  it.hit(0, PUTT);
  it.next();
  expect(whom()).toBe(0);
  wait(500);
  expect(whom()).toBe(1);
  it.near(1);
  it.hit(1, PUTT);
  it.next();
  wait(1000);
  expect([it.view().phase, whom()]).toEqual(['score', 1]);
  it.next();
  expect([it.view().number, whom()]).toEqual([2, 0]);
});

test('your ball that falls in while the other one is away stays in, with the camera, and the scores come when they are back', () => {
  for (const reload of [false, true]) {
    const it = playing(), looks = () => ({ ...it.race.ball(0, now()), camera: it.race.follow(now()) });
    it.spent(1);
    it.near(0);
    it.hit(0, PUTT);
    const cup = { now: 'in', spot: it.state.balls[0].at, camera: 0 };
    // The clock of the race stands still, so nobody says yet that it is in.
    it.room.opponent!.away = true;
    it.hear();
    wait(3000);
    expect(looks()).toEqual(cup);
    expect(it.told()).toMatchObject({ best: null, scores: [0, 0], over: false });
    it.quiet(resume);
    it.room.opponent!.away = false;
    if (reload) it.reload(); else it.hear();
    expect(it.told()).toMatchObject({ mine: 'in', best: 0, scores: [1, 10], over: true });
    for (let i = 0; i < 40; i++) { expect(looks()).toEqual(cup); wait(100); }
  }
});

test('your ball rolls on into the cup when the other one was away for only a moment', () => {
  const it = playing(), z = () => it.race.ball(0, now()).spot[2];
  it.spent(1);
  it.near(0);
  it.hit(0, PUTT);
  wait(100);
  const before = z();
  it.quiet(resume);
  it.hear();
  expect([z(), it.told()]).toMatchObject([before, { mine: 'rolls', best: null, scores: [0, 0], over: false }]);
  wait(16);
  expect(z()).toBeLessThan(before);
  wait(3000);
  expect(it.told()).toMatchObject({ mine: 'in', best: 0, scores: [1, 10], over: true });
});

test('the camera comes back to your ball when the shot never arrived', () => {
  const it = group(4), whom = () => it.race.follow(now());
  it.near(0);
  it.race.shoot(PUTT, now());
  wait(1450);
  expect([it.told().mine, whom()]).toEqual(['in', 1]);
  wait(100);
  expect([it.told().can, whom()]).toEqual([true, 0]);
});

test('forty shots at once are worked out a few in every picture, and those of the rest are only a moment later', () => {
  const it = group(40), start = it.state.balls[0].at;
  wait(100);
  it.quiet((s) => s.balls.reduce((all, _, seat) => minigolf.move(all, seat, { hole: 0, push: [0, -0.4], t: 100 })!, s));
  it.hear();
  wait(300);
  /** How many are on their way in the next picture. */
  const moved = () => { wait(16); return it.state.balls.filter((_, seat) => it.race.ball(seat, now()).spot[2] !== start[2]).length; };
  expect(it.told().mine).toBe('rolls');
  const pictures = Array.from({ length: 7 }, moved);
  expect(pictures[0]).toBeGreaterThan(0);
  expect(pictures[0]).toBeLessThan(15);
  expect(pictures[6]).toBe(40);
});

/** Everyone but you hits, and this page hears it later. */
const volley = (it: ReturnType<typeof table>) => it.quiet((s) => s.balls.reduce((all, _, seat) => (seat ? minigolf.move(all, seat, { hole: 0, push: [0, -0.4], t: 100 })! : all), s));

test('balls that roll go on where they are when the connection returns', () => {
  const it = group(40), spots = () => it.state.balls.map((_, seat) => it.race.ball(seat, now()).spot);
  wait(100);
  volley(it);
  it.hear();
  for (let i = 0; i < 10; i++) { wait(16); spots(); }
  wait(16);
  const before = spots();
  // The whole race comes again, and nothing in it is the same object.
  it.race.hear(it.room, structuredClone(it.view()), now());
  wait(1);
  spots().forEach((spot, seat) => expect(spot[2], `seat ${seat}`).toBeLessThanOrEqual(before[seat][2]));
});

test('your own ball rolls on when it is confirmed late, among many others', () => {
  const it = group(40), start = it.state.balls[0].at;
  wait(100);
  const move = it.race.shoot([0, -0.4], now());
  wait(700);
  volley(it);
  it.quiet((s) => minigolf.move(s, 0, move)!);
  // The server moves a shot that comes this late.
  expect(it.state.balls[0].shot!.t).toBeGreaterThan(move!.t);
  it.hear();
  wait(16);
  for (let seat = 39; seat > 0; seat--) it.race.ball(seat, now());
  expect(it.race.ball(0, now()).spot[2]).toBeLessThan(start[2]);
});

test('the ranking changes when the ball is there, and equal strokes are told apart by time', () => {
  const it = group(3), places = () => ranking(it.room.group!, it.told()).map((r) => [r.seat, r.place]);
  it.spent(0);
  it.near(1);
  it.near(2);
  it.hit(2, PUTT);
  wait(100);
  it.hit(1, PUTT);
  it.next();
  it.next();
  expect(it.view()).toMatchObject({ phase: 'score', scores: [10, 1, 1] });
  expect(places()).toEqual([[0, 1], [1, 1], [2, 1]]);
  wait(500);
  expect(places()).toEqual([[2, 1], [1, 2], [0, 3]]);
  it.quiet((s) => ({ ...s, phase: 'done' }));
  it.hear();
  expect(places()).toEqual([[2, 1], [1, 2], [0, 3]]);
});

test('who leaves while a ball still rolls after the 60 seconds is out of the ranking at once', () => {
  const it = group(3), places = () => ranking(it.room.group!, it.told()).map((r) => [r.seat, r.place]);
  it.quiet((s) => ({ ...s, scores: [12, 11, 10], times: [1, 1, 1] }));
  it.spent(0);
  expect(it.told().scores).toEqual([12, 11, 10]);
  it.hit(1, [0, 0.4]);
  it.quiet((s) => ({ ...s, cut: it.view().ms + 100 }));
  it.next();
  expect([it.view().phase, it.told().over, places()]).toEqual(['score', false, [[2, 1], [1, 2], [0, 3]]]);
  it.quiet((s) => minigolf.leave!(s, 2));
  it.room.group![2].presence = 'gone';
  it.hear();
  expect([it.told().over, places()]).toEqual([false, [[1, 1], [0, 2]]]);
});

test('a ball that fell in too late lies in the cup, also after loading again', async () => {
  const line = await lines(), it = playing();
  it.spent(1);
  it.near(0);
  it.quiet((s) => ({ ...s, cut: it.view().ms + 100 }));
  it.hit(0, PUTT);
  it.next();
  wait(1500);
  for (const reload of [() => {}, it.reload]) {
    reload();
    expect([it.told(), line(it)]).toMatchObject([{ mine: 'in', over: true }, 'Te laat: 10 slagen']);
    expect(it.race.ball(0, now()).spot).toEqual(lie(HOLES.heuvel, ...HOLES.heuvel.cup));
  }
}, 30_000);

test('in a group you see how long you still have, and that you were too late', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const { Line } = await import('../Minigolf.tsx');
  const it = group(4), line = () => renderToStaticMarkup(createElement(Line, { room: it.room, view: it.view(), told: it.told() }));
  it.near(1);
  it.hit(1, PUTT);
  it.next();
  expect(line()).toBe('Sleep en laat los');
  wait(1000);
  expect(line()).toBe('<span aria-hidden="true">Slag 1 · nog 59 seconden</span><span class="sr-only">Slag 1, nog 60 seconden</span>');
  // Also while your ball rolls, because it has to be there in time.
  it.hit(0, ROLL);
  expect(line()).toContain('Slag 1 · nog 59 seconden');
  it.near(2);
  it.hit(2, PUTT);
  it.next();
  wait(58_000);
  expect(line()).toBe('<span aria-hidden="true">Slag 2 · nog 1 seconde</span><span class="sr-only">Slag 2, nog minder dan 5 seconden</span>');
  it.next();
  expect(it.view().phase).toBe('score');
  expect(line()).toBe('Niet binnen: 10 slagen');
  const other = (strokes: number) => renderToStaticMarkup(createElement(Line, { room: { ...it.room, seat: 2 }, view: it.view(), told: { ...it.told(), mine: 'in', strokes } }));
  expect([other(1), other(4)]).toEqual(['Binnen in 1 slag', 'Binnen in 4 slagen']);
}, 30_000);

test('a ball that rolls long goes on to the cup when the other one was away, and only then the scores show', () => {
  // The same shot, and there nobody goes away.
  const calm = playing(), it = playing();
  for (const one of [calm, it]) {
    one.room.type = 'ijs';
    one.quiet((s) => ({ ...s, type: 'ijs' }));
    one.spent(1);
    one.hit(0, [0, -0.88]);
  }
  const { ms } = it.state.balls[0].shot!, began = now();
  let scores = 0;
  // Away twice, for a moment.
  for (const gone of [100, 1000]) {
    wait(gone);
    it.quiet(resume);
    it.hear();
  }
  const { next, ms: left } = minigolf.timer!(it.state)!;
  for (let i = 0; i < Math.floor(left / 100); i++) {
    const rolled = now() - began;
    expect(it.race.ball(0, now()), `after ${rolled}`).toEqual(calm.race.ball(0, now()));
    if (rolled < ms + 400) expect(it.told()).toMatchObject({ mine: 'rolls', best: null, scores: [0, 0], over: false });
    else {
      scores += 100;
      expect(it.told()).toMatchObject({ mine: 'in', best: 0, scores: [1, 10], over: true });
    }
    expect(it.race.follow(now())).toBe(0);
    wait(100);
  }
  // Four seconds, of which the ball takes the first 0.4 to drop.
  expect(scores).toBeGreaterThanOrEqual(3500);
  expect(next()).toMatchObject({ phase: 'load', at: 1 });
});

test('everyone reads how it ended for them, and who listens hears who was the best', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const { Best, Line } = await import('../Minigolf.tsx');
  const it = group(4), said = (seat = 0, mine = it.told().mine) => {
    const all = { room: { ...it.room, seat }, view: it.view(), told: { ...it.told(), mine, strokes: it.view().balls[seat].strokes } };
    return [Line, Best].map((part) => renderToStaticMarkup(createElement(part, all)));
  };
  it.quiet((s) => minigolf.leave!(s, 3));
  it.spent(0);
  it.near(1);
  it.hit(1, PUTT);
  it.next();
  it.near(2);
  it.hit(2, PUTT);
  it.next();
  expect(it.view()).toMatchObject({ phase: 'score', scores: [10, 1, 1, 0] });
  // Not before the last ball is there.
  expect(said()[1]).toBe('');
  wait(500);
  const best = (name: string) => `<span class="sr-only">. ${name} was de beste met 1 slag</span>`;
  expect(said()).toEqual(['Niet binnen: 10 slagen', best('Gast 1')]);
  expect(said(2, 'in')).toEqual(['Binnen in 1 slag', best('Gast 1')]);
  expect(said(1, 'in')).toEqual(['Binnen in 1 slag', best('Jij')]);
  Object.assign(it.room, { group: null, opponent: { name: 'Sam', away: false } });
  expect(said()).toEqual(['Niet binnen: 10 slagen', best('Sam')]);
  Object.assign(it.room, { opponent: null });
  expect(said()).toEqual(['Niet binnen: 10 slagen', best('De computer')]);
  // The next hole is there before this device looked again, and there nobody hit yet.
  const old = it.told();
  it.next();
  expect(renderToStaticMarkup(createElement(Best, { room: it.room, view: it.view(), told: old }))).toBe('');
}, 30_000);

test('while the other one is away nothing tells you to hit or counts on', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const { Line } = await import('../Minigolf.tsx');
  const it = table(), line = () => renderToStaticMarkup(createElement(Line, { room: it.room, view: it.view(), told: it.told() }));
  it.room.opponent!.away = true;
  it.hear();
  expect(it.told().count).toBeNull();
  it.next();
  expect(line()).toBe('Hole 1 van 3');
}, 30_000);

test('who wins or loses on time with equal strokes reads why, and nobody else', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const { default: Minigolf } = await import('../Minigolf.tsx');
  for (const it of [playing(), group(3)]) {
    const said = (result: Room['result'], scores: number[], gone: number[] = []) => {
      it.quiet((s) => ({ ...s, phase: 'done', scores, balls: s.balls.map((b, seat) => ({ ...b, gone: gone.includes(seat) })) }));
      const props = { room: { ...it.room, wins: [0, 0], again: [false, false], result }, view: it.view(), arrived: now(), lost: false, me: 'Noor', send() {}, settings: {} } as unknown as Parameters<typeof Minigolf>[0];
      return renderToStaticMarkup(createElement(Minigolf, props)).match(/Evenveel slagen, maar \w+/)?.[0];
    };
    const { length } = it.state.balls, ends = (result: Room['result'], ...scores: number[]) => said(result, scores.slice(0, length));
    expect(ends('win', 11, 11, 14)).toBe('Evenveel slagen, maar sneller');
    expect(ends('lose', 11, 11, 14)).toBe('Evenveel slagen, maar trager');
    expect(ends('win', 11, 12, 12)).toBeUndefined();
    expect(ends('lose', 12, 11, 12)).toBeUndefined();
    expect(ends('draw', 11, 11, 14)).toBeUndefined();
    expect(ends(null, 11, 11, 14)).toBeUndefined();
    // Everyone else left in the first hole.
    if (length > 2) expect(said('win', [0, 0, 0], [1, 2])).toBeUndefined();
  }
}, 30_000);
