import { expect, test } from 'vitest';
import { ahead, aim, togo, wobble } from './aim.ts';
import { lie, roll, type Feel, type Hole, type Push, type Spot } from './ball.ts';
import { FEELS, HOLES } from './holes.ts';

const every = Object.entries(HOLES).flatMap(([hole, on]) => Object.entries(FEELS).map(([feel, by]) => [hole, feel, on, by] as const));

/** Shots until the ball is in, or 11 when 10 are not enough. */
function play(hole: Hole, feel: Feel, choose: (from: Spot, t: number) => Push) {
  let spot = lie(hole, ...hole.start), t = 0;
  for (let shots = 1; shots <= 10; shots++) {
    const { end, ms, in: done } = roll(hole, feel, spot, choose(spot, t), t);
    if (done) return shots;
    spot = end;
    t += ms + 700;
  }
  return 11;
}

test.each(every)('the computer gets in: %s, %s', (_, __, hole, feel) => {
  const shots = Array.from({ length: 20 }, () => play(hole, feel, (from, t) => wobble(aim(hole, feel, from, t))));
  // Measured: at most 1.5% needs more than 10, so 6 of 20 happens once in two million times.
  expect(shots.filter((n) => n > 10).length).toBeLessThanOrEqual(5);
  expect(shots.reduce((a, b) => a + b) / 20).toBeLessThanOrEqual(hole.long ? 7 : 6);
});

test.each(every)('a good player needs a few shots: %s, %s', (_, __, hole, feel) => {
  expect(play(hole, feel, (from, t) => aim(hole, feel, from, t, 300))).toBeLessThanOrEqual(hole.long ? 6 : 4);
});

const versions = Object.entries(FEELS).filter(([key]) => key !== 'lang'); // which rolls like klassiek
test.each(Object.entries(HOLES))('from wherever a ball comes to rest it can get nearer to the cup, or in: %s', (_, hole) => {
  for (const [, feel] of versions) {
    let from = lie(hole, ...hole.start), t = 0;
    for (let places = 0; places < 200; ) {
      const a = Math.random() * 2 * Math.PI, f = 0.05 + 0.949 * Math.random(), { end, in: done, lost } = roll(hole, feel, from, [Math.cos(a) * f, Math.sin(a) * f], (t += 777));
      if (done) from = lie(hole, ...hole.start);
      if (done || lost) continue;
      from = end;
      places++;
      // Few tries for each shot, as from most places one is enough. Beside the water it may go back first. In 72,000 places it took 14 shots at most.
      let at = from, nearer = false;
      for (let shots = 0; shots < 60 && !nearer; shots++) {
        const next = roll(hole, feel, at, aim(hole, feel, at, t, 10), t);
        nearer = next.in || (!next.lost && togo(hole, next.end) < togo(hole, from));
        at = next.end;
        t += next.ms + 700;
      }
      expect([from, nearer]).toEqual([from, true]);
    }
  }
});

test('of two ways to the cup the computer takes the one where a small mistake does not end in the water', () => {
  // Straight on goes over a narrow path between two ponds. Beside them, along the walls, there is a lot of room.
  const hole: Hole = { ...HOLES.molen, gates: undefined, cup: [0, -6], way: [[0, 0], [0, -6]], walls: [[-4, 2, 4, 2, 0.4], [4, 2, 4, -8, 0.4], [4, -8, -4, -8, 0.4], [-4, -8, -4, 2, 0.4]], ground: (x, z) => (z > 2 || z < -8 || x < -4 || x > 4 || (z < -1 && z > -4 && Math.abs(x) > 0.15 && Math.abs(x) < 1) ? null : 0) };
  const from = lie(hole, 0, 0), wet = (push: Push) => [[0.1, 1], [-0.1, 1]].filter(([by]) => roll(hole, FEELS.klassiek, from, [push[0] - by * push[1], push[1] + by * push[0]], 0).lost).length;
  // 3 of 100 on average, and 20 practically never.
  expect(Array.from({ length: 100 }, () => wet(aim(hole, FEELS.klassiek, from, 0))).filter((n) => n > 0).length).toBeLessThan(20);
});

/** Every push of a fan of directions around `to`, in radians from -z, and every force. */
function* fan(to: number, wide: number, softest = 0.1) {
  for (let i = -12; i <= 12; i++) for (let force = softest; force < 1; force += 0.05) yield [Math.sin(to + (i * wide) / 12) * force, -Math.cos(to + (i * wide) / 12) * force] as Push;
}

test.each(versions)('eilanden: both jumps can be made from wherever a ball lies still, also in a corner: %s', (_, feel) => {
  const hole = HOLES.eilanden;
  for (const [left, back, edge] of [[-2, 2, -6], [0, -8, -16]]) for (const aside of [0.121, 1, 2, 3, 3.879]) for (let z = back - 0.121; z > edge; z -= 0.5) {
    // Let go on the ramp it rolls down first.
    const { end } = roll(hole, feel, lie(hole, left + aside, z), [0, 0], 0);
    expect(end[2]).toBeGreaterThan(edge + 1);
    let over = false;
    for (const push of fan(0, 1.4, 0.4)) if ((over = (({ end: [, , z], lost }) => !lost && z < edge)(roll(hole, feel, end, push, 0)))) break;
    expect([end, over]).toEqual([end, true]);
  }
});

test.each(versions)('kloof: a soft ball stays on the path, and a ball at rest has room before the edge: %s', (_, feel) => {
  const hole = HOLES.kloof;
  for (const [x, z] of hole.way) for (const push of fan(0, Math.PI, 0.05)) {
    const { end, lost, in: done } = roll(hole, feel, lie(hole, x, z), push, 0);
    if (Math.hypot(...push) < 0.16) expect([push, lost]).toEqual([push, false]);
    if (!lost && !done) for (const [dx, dz] of [[0.1, 0], [-0.1, 0], [0, 0.1], [0, -0.1]]) expect(hole.ground(end[0] + dx, end[2] + dz)).not.toBeNull();
  }
});

test.each(versions)('bergpas: a ball that does not make a step rolls back to the level part before it: %s', (_, feel) => {
  const hole = HOLES.bergpas, tops = [-6.5, -13];
  let first = 0, second = 0, all = 0, cut = 0;
  for (const z of [1.3, 0, -3, -7, -8.5, -10]) for (const push of fan(0, 1.2, 0.05)) {
    let far = z;
    const { ms, end, lost } = roll(hole, feel, lie(hole, 0, z), push, 0, ([, , at]) => { far = Math.min(far, at); });
    if (lost) continue;
    all++;
    // One that is stopped after 8 seconds may still be on its way down.
    if (ms >= 8000) { cut++; continue; }
    // A ball that is just not over the top may stay there.
    if (far > tops[0]) { first++; expect(end[1] < 0.1 || end[1] > 0.85).toBe(true); } else if (far > tops[1]) { second++; expect(end[2]).toBeLessThan(-5.8); }
  }
  expect(Math.min(first, second)).toBeGreaterThan(50);
  expect(cut / all).toBeLessThan(0.15);
});

test.each(Object.entries(HOLES))('a wall beside raised ground stands on it, as its height counts from the ground right under it: %s', (_, { walls, ground }) => {
  const sunk: number[][] = [];
  for (const [ax, az, bx, bz] of walls) for (let k = 0; k <= 40; k++) {
    const x = ax + ((bx - ax) * k) / 40, z = az + ((bz - az) * k) / 40;
    // Above the water it counts from 0, which is right where the grass beside it is at 0 too.
    if (ground(x, z) === null && [[0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.12]].some(([dx, dz]) => (ground(x + dx, z + dz) ?? 0) > 0.05)) sunk.push([x, z]);
  }
  expect(sunk).toEqual([]);
});

test.each(Object.entries(HOLES))('the way stays on the ground: %s', (key, { way, ground, start, cup }) => {
  expect(way[0]).toEqual(start);
  expect(way.at(-1)).toEqual(cup);
  way.slice(1).forEach(([bx, bz], i) => {
    const [ax, az] = way[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25);
    for (let k = 0; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
      if ((key === 'schans' && z < -6 && z > -8) || (key === 'eilanden' && ((z < -6 && z > -8) || (z < -16 && z > -17.5)))) expect(ground(x, z)).toBeNull();
      else expect(ground(x, z)).not.toBeNull();
    }
  });
});

test('the mill stops a ball when it is shut', () => {
  const hole = HOLES.molen, furthest = (t: number) => {
    let z = 0;
    roll(hole, FEELS.klassiek, lie(hole, 0, -6), [0, -0.5], t, (spot) => { z = Math.min(z, spot[2]); });
    return z;
  };
  expect(furthest(0)).toBeCloseTo(-7 + 0.12);
  expect(furthest(900)).toBeLessThan(-8);
});

test('two mills shut apart from each other, and `late` moves one', () => {
  const mill = (z: number, every: number, late?: number) => ({ wall: [-3, z, 3, z, 1.5] as Hole['walls'][number], every, shut: 500, late });
  const hole: Hole = { ...HOLES.molen, walls: [], gates: [mill(-2, 1000), mill(-6, 1500, 300)] };
  /** Whether a ball that is hit at `t` from just before this gate gets past it. */
  const past = (z: number, t: number) => {
    let far = 0;
    roll(hole, FEELS.klassiek, lie(hole, 1, z + 0.13), [0, -0.9], t, (spot) => { far = Math.min(far, spot[2]); });
    return far < z - 0.2;
  };
  for (let t = 5; t < 6000; t += 50) expect([t, past(-2, t), past(-6, t)]).toEqual([t, t % 1000 >= 500, t % 1500 < 300 || t % 1500 >= 800]);
});

test('no straight shot goes through both mills', () => {
  const hole = HOLES['dubbele-molen'], open = { ...hole, gates: undefined };
  for (let x = -0.4; x <= 0.4; x += 0.01) {
    let bounced = false, far = 0, last = [0, 0], was = 0;
    roll(open, FEELS.ijs, lie(open, 0, 0), [x, -Math.sqrt(1 - x * x)], 0, ([px, , pz]) => {
      const turn = Math.atan2(px - last[0], pz - last[1]);
      if (last[1] && Math.abs(turn - was) > 1e-6) bounced = true;
      [last, was] = [[px, pz], turn];
      if (!bounced) far = Math.min(far, pz);
    });
    expect(far).toBeGreaterThan(-16);
  }
});

test('how far it still is follows the way around the corner', () => {
  const { bocht } = HOLES;
  expect(togo(bocht, lie(bocht, ...bocht.cup))).toBe(0);
  const all = togo(bocht, lie(bocht, 0, 0));
  expect(all).toBeGreaterThan(19);
  expect(togo(bocht, lie(bocht, 0, -5))).toBeCloseTo(all - 5);
  expect(togo(bocht, lie(bocht, 1, -5))).toBeCloseTo(all - 4);
});

test('a mistake is small and never makes the shot too hard', () => {
  for (const push of [[0, -1], [0.3, 0.4], [-0.6, 0.8]] as Push[]) for (let i = 0; i < 200; i++) {
    const [x, z] = wobble(push), was = Math.hypot(...push), is = Math.hypot(x, z);
    expect(is).toBeLessThanOrEqual(1);
    expect(Math.abs(is / was - 1)).toBeLessThanOrEqual(0.12 + 1e-9);
    expect((x * push[0] + z * push[1]) / was / is).toBeGreaterThanOrEqual(Math.cos((6 * Math.PI) / 180) - 1e-9);
  }
});

test.each(Object.entries(HOLES))('no thin strip of ground stands apart, and nothing is steep enough to be a ledge: %s', (_, { ground, box: [x1, z1, x2, z2] }) => {
  for (let x = x1; x <= x2; x += 0.125) for (let z = z1; z <= z2; z += 0.125) {
    const here = ground(x, z);
    if (here === null) continue;
    for (const [dx, dz] of [[0.01, 0], [0, 0.01]]) {
      const near = [ground(x + dx, z + dz), ground(x - dx, z - dz)].filter((y) => y !== null);
      // The outermost place of a round side has nothing beside it.
      if (dx ? z > z1 && z < z2 : x > x1 && x < x2) expect(near.length).toBeGreaterThan(0);
      for (const y of near) expect(Math.abs(y - here)).toBeLessThan(0.015);
    }
  }
});

test.each(Object.entries(FEELS))('a ball that is let go on a slope rolls down: %s', (_, feel) => {
  const { vulkaan, heuvel } = HOLES;
  const drop = (hole: Hole, x: number, z: number) => ({ from: lie(hole, x, z), ...roll(hole, feel, lie(hole, x, z), [0, 0], 0) });
  const flank = drop(vulkaan, 0, -6.5);
  expect(flank.end[1]).toBeLessThan(flank.from[1] - 0.1);
  expect(Math.hypot(flank.end[0], flank.end[2] + 9)).toBeGreaterThan(1.3);
  expect(drop(vulkaan, 0, -8).in).toBe(true);
  expect(drop(vulkaan, 0.7, -9).in).toBe(true);
  const ridge = drop(heuvel, 0, -4.6);
  expect(ridge.end[1]).toBeLessThan(ridge.from[1] - 0.1);
});

test('where to go is the cup itself as soon as nothing bends before it', () => {
  for (const hole of Object.values(HOLES)) if (hole.way.length === 2) for (const z of [1, 0, -5, -11]) expect(ahead(hole, 0.5, z, 6)).toBe(hole.cup);
  const { bocht } = HOLES;
  expect(ahead(bocht, 0, 0, 6)).not.toBe(bocht.cup);
  expect(ahead(bocht, 0, -7, 6)[0]).toBeGreaterThan(1);
  for (const by of [1, 6]) expect(ahead(bocht, 6, -13, by)).toBe(bocht.cup);
});
