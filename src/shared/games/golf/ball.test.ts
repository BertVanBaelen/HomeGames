import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { lie, roll, type Feel, type Hole, type Push, type Spot } from './ball.ts';
import { HOLES } from './holes.ts';

const feel: Feel = { gravity: 9.81, friction: 2 };
const hole = HOLES.heuvel;

/** A shot and every place it passed. */
function shoot(push: Push, from: Spot = lie(hole, 0, 0), on: Hole = hole) {
  const seen: Spot[] = [];
  return { ...roll(on, feel, from, push, 0, (spot) => seen.push(spot)), seen };
}

test('the same shot always rolls the same way', () => {
  expect(shoot([0.3, -0.9]).seen).toEqual(shoot([0.3, -0.9]).seen);
});

test('a soft shot rolls back from the ridge, a hard one gets over it', () => {
  const soft = shoot([0, -0.6]);
  const lowest = Math.min(...soft.seen.map(([, , z]) => z));
  expect(lowest).toBeLessThan(-3.6);
  expect(soft.end[2]).toBeGreaterThanOrEqual(lowest + 0.1);
  const hard = shoot([0, -0.8]);
  expect(hard.in || hard.end[2] < -8.5).toBe(true);
});

test('a wall sends it back', () => {
  const xs = shoot([1, 0]).seen.map(([x]) => x);
  expect(Math.max(...xs)).toBeLessThanOrEqual(3 - 0.12);
  expect(Math.min(...xs)).toBeLessThan(0);
});

test('it falls in when it is slow and flies over when it is fast', () => {
  expect(shoot([0, -0.4], lie(hole, 0, -10)).in).toBe(true);
  const fast = shoot([0, -1], lie(hole, 0, -10));
  // Had it dropped in on the way, the roll would have ended at the cup, before z = -12.5.
  expect(fast.seen.some(([, , z]) => z < -12.5)).toBe(true);
});

test('beside the ground it is lost and comes back', () => {
  const from = lie(hole, 0, 0);
  const rolled = shoot([1, 0], from, { ...hole, walls: [] });
  expect(rolled.lost).toBe(true);
  expect(rolled.in).toBe(false);
  expect(rolled.end).toEqual(from);
});

test('every shot lies still within 8 seconds', () => {
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let n = 0; n < 300; n++) {
    let x: number, z: number;
    do [x, z] = [random() * 2 - 1, random() * 2 - 1];
    while (x * x + z * z > 1);
    const { ms, end } = roll(hole, feel, lie(hole, 0, 0), [x, z], 0);
    expect(ms).toBeLessThanOrEqual(8000);
    expect(end.every(Number.isFinite)).toBe(true);
    expect(Math.abs(end[0])).toBeLessThanOrEqual(3);
  }
});

test('the simulation only uses exact arithmetic', () => {
  for (const file of ['ball.ts', 'holes.ts']) {
    expect(readFileSync(new URL(file, import.meta.url), 'utf8')).not.toMatch(/Math\.(?!sqrt|min|max|abs|floor)\w+|(?<!\/)\*\*/);
  }
});

test('a wall on a slope does not launch the ball', () => {
  const ramp: Hole = {
    ...hole,
    ground: (x, z) => (x < -3 || x > 3 || z < -4 ? null : -0.3 * z),
    walls: [[-3, -4, 3, -4, 0.4]],
  };
  const { seen } = shoot([0, -1], lie(ramp, 0, 0), ramp);
  expect(Math.min(...seen.map(([, , z]) => z))).toBeCloseTo(-4 + 0.12);
  for (const [x, y, z] of seen) expect(Math.abs(y - (ramp.ground(x, z) ?? 0))).toBeLessThan(0.01);
});

test('a ball lower than the bank bounces off it and sinks, one that is higher lands on it', () => {
  // Water from z = -2 to -3, and beside x = 1.5.
  const gap: Hole = { ...hole, cup: [0, -20], walls: [[-3, -9, 3, -9, 0.4]], ground: (x, z) => (x > 1.5 || z < -9 || z > 2 || (z < -2 && z > -3) ? null : 0) };
  for (const push of [[0, -0.9], [0.2, -0.85], [-0.3, -0.9]] as Push[]) {
    const { seen, lost } = shoot(push, lie(gap, 0, 0), gap);
    expect(lost).toBe(true);
    expect(Math.min(...seen.map(([, , z]) => z))).toBeGreaterThanOrEqual(-3);
    // Once over the water it only goes down.
    const falls = seen.slice(seen.findIndex(([, y]) => y < 0)).map(([, y]) => y);
    expect(falls).toEqual([...falls].sort((a, b) => b - a));
  }
  const higher: Hole = { ...gap, ground: (x, z) => { const y = gap.ground(x, z); return y !== null && z > -2.5 ? 0.3 : y; } };
  const over = shoot([0, -0.9], lie(higher, 0, 0), higher);
  expect(over.lost).toBe(false);
  expect(over.end[2]).toBeLessThan(-3);
});
