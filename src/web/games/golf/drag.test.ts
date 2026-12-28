import { expect, test } from 'vitest';
import { pushOf } from './drag.ts';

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
