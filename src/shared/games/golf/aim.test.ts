import { expect, test } from 'vitest';
import { ahead, aim, togo, wobble } from './aim.ts';
import { lie, roll, type Feel, type Hole, type Push, type Spot } from './ball.ts';
import { FEELS, HOLES } from './holes.ts';

const every = Object.entries(HOLES).flatMap(([hole, on]) => Object.entries(FEELS).map(([feel, by]) => [hole, feel, on, by] as const));

/** Shots until the ball is in, or 13 when it takes too long. */
function play(hole: Hole, feel: Feel, choose: (from: Spot, t: number) => Push) {
  let spot = lie(hole, ...hole.start), t = 0;
  for (let shots = 1; shots <= 12; shots++) {
    const { end, ms, in: done } = roll(hole, feel, spot, choose(spot, t), t);
    if (done) return shots;
    spot = end;
    t += ms + 700;
  }
  return 13;
}

test.each(every)('the computer gets in: %s, %s', (_, __, hole, feel) => {
  const shots = Array.from({ length: 20 }, () => play(hole, feel, (from, t) => wobble(aim(hole, feel, from, t))));
  expect(Math.max(...shots)).toBeLessThanOrEqual(12);
  expect(shots.reduce((a, b) => a + b) / 20).toBeLessThanOrEqual(5);
});

test.each(every)('a good player needs a few shots: %s, %s', (_, __, hole, feel) => {
  expect(play(hole, feel, (from, t) => aim(hole, feel, from, t, 300))).toBeLessThanOrEqual(4);
});

test.each(Object.entries(HOLES))('the way stays on the ground: %s', (key, { way, ground, start, cup }) => {
  expect(way[0]).toEqual(start);
  expect(way.at(-1)).toEqual(cup);
  way.slice(1).forEach(([bx, bz], i) => {
    const [ax, az] = way[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25);
    for (let k = 0; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
      if (key === 'schans' && z < -6 && z > -8) expect(ground(x, z)).toBeNull();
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
    expect(Math.abs(is / was - 1)).toBeLessThanOrEqual(0.08 + 1e-9);
    expect((x * push[0] + z * push[1]) / was / is).toBeGreaterThanOrEqual(Math.cos((4 * Math.PI) / 180) - 1e-9);
  }
});

test.each(Object.entries(HOLES))('no thin strip of ground stands apart, and nothing is steep enough to be a ledge: %s', (_, { ground, box: [x1, z1, x2, z2] }) => {
  for (let x = x1; x <= x2; x += 0.125) for (let z = z1; z <= z2; z += 0.125) {
    const here = ground(x, z);
    if (here === null) continue;
    for (const [dx, dz] of [[0.01, 0], [0, 0.01]]) {
      const near = [ground(x + dx, z + dz), ground(x - dx, z - dz)].filter((y) => y !== null);
      expect(near.length).toBeGreaterThan(0);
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
  for (const [key, hole] of Object.entries(HOLES)) if (key !== 'bocht') for (const z of [1, 0, -5, -11]) expect(ahead(hole, 0.5, z, 6)).toBe(hole.cup);
  const { bocht } = HOLES;
  expect(ahead(bocht, 0, 0, 6)).not.toBe(bocht.cup);
  expect(ahead(bocht, 0, -7, 6)[0]).toBeGreaterThan(1);
  for (const by of [1, 6]) expect(ahead(bocht, 6, -13, by)).toBe(bocht.cup);
});
