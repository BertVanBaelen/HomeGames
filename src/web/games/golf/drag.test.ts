import { expect, test } from 'vitest';
import { HOLES } from '../../../shared/games/golf/holes.ts';
import { dotsAt, pushOf } from './drag.ts';

const close = (push: ReturnType<typeof pushOf>, x: number, z: number) => {
  expect(push?.[0]).toBeCloseTo(x);
  expect(push?.[1]).toBeCloseTo(z);
};

test('the ball goes the other way than you pull, and turns with the camera', () => {
  close(pushOf(0, 80, 0), 0, -0.5);
  close(pushOf(80, 0, 0), -0.5, 0);
  close(pushOf(0, 80, Math.PI / 2), -0.5, 0);
});

test('a very long pull is full force, never more', () => {
  expect(Math.hypot(...pushOf(0, 400, 0)!)).toBeCloseTo(1);
  for (let i = 0; i < 5000; i++) {
    const [x, z] = pushOf(500 * Math.cos(i), 500 * Math.sin(i), i / 7)!;
    expect(Math.max(Math.hypot(x, z), Math.sqrt(x * x + z * z), x * x + z * z)).toBeLessThanOrEqual(1);
  }
});

test('a tap or a tiny pull is no shot', () => {
  expect(pushOf(5, 5, 0)).toBeNull();
  expect(pushOf(0, 0, 0)).toBeNull();
});

test('five dots show the direction and nothing of where the ball will go', () => {
  const { molen, brug, heuvel } = HOLES;
  // On through the wall of the mill, always as far apart, and smaller towards the end.
  const dots = dotsAt(molen, 1, -6, 0, -1, 0.5);
  dots.forEach((dot, i) => {
    expect([dot!.x, dot!.y]).toEqual([1, 0]);
    expect(dot!.z).toBeCloseTo(-6.8 - 0.3 * i);
    if (i) expect(dot!.size).toBeLessThan(dots[i - 1]!.size);
  });
  expect(dots).toHaveLength(5);
  dotsAt(molen, 0, 0, 0.6, 0.8, 0.5).forEach((dot, i) => expect(Math.hypot(dot!.x, dot!.z)).toBeCloseTo(0.8 + 0.3 * i));
  // They lie on a hill, and there are none over the water or beside the field.
  for (const dot of dotsAt(heuvel, 0, -4, 0, -1, 0.5)) expect(dot!.y).toBe(heuvel.ground(dot!.x, dot!.z));
  expect(dotsAt(brug, -1.5, -3, 0, -1, 0.3).map((dot) => dot !== null)).toEqual([true, true, false, false, false]);
  expect(dotsAt(molen, 2, 0, 1, 0, 0.6)).toEqual(Array(5).fill(null));
});
