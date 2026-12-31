import { expect, test } from 'vitest';
import type { Hole } from '../../../shared/games/golf/ball.ts';
import { HOLES } from '../../../shared/games/golf/holes.ts';
import { steps } from './extras.ts';
import { glide, part } from './view.ts';

const bend: Hole = { ...HOLES.molen, start: [0, 0], cup: [18, -22], way: [[0, 0], [0, -22], [18, -22]], box: [-2, -24, 20, 2] };
const back: Hole = { ...HOLES.molen, start: [0, 0], cup: [0, 34], way: [[0, 0], [0, 34]], box: [-2, -2, 2, 36] };
const holes: Record<string, Hole> = { 'a bend': bend, 'towards you': back, ...Object.fromEntries(Object.entries(HOLES).filter(([, hole]) => hole.long)) };

test.each(Object.entries(holes))('from above you see your ball and where a full shot along the way goes, as far as that fits in 16 m: %s', (_, hole) => {
  const way = [...steps(hole)], [x1, z1, x2, z2] = hole.box;
  for (let i = 0; i < way.length; i += 40) for (const aside of [-1.3, 0, 1.3]) {
    const x = way[i].x - way[i].uz * aside, z = way[i].z + way[i].ux * aside, [ax, az, bx, bz] = part(hole, way, x, z);
    if (x < x1 || x > x2 || z < z1 || z > z2) continue;
    // Always as large, so a pull always gives the same shot, and never past the hole.
    expect(bx - ax).toBeCloseTo(Math.min(16, x2 - x1));
    expect(bz - az).toBeCloseTo(Math.min(16, z2 - z1));
    for (const [least, most] of [[x1, ax], [z1, az], [bx, x2], [bz, z2], [ax, x], [az, z], [x, bx], [z, bz]]) expect(least).toBeLessThanOrEqual(most + 1e-9);
    // 1.5 stays free around it.
    const xs = [x], zs = [z], fits = (all: number[], size: number) => size <= 16 || Math.max(...all) - Math.min(...all) <= 13;
    for (let k = i; k < Math.min(way.length, i + 2000); k += 10) {
      xs.push(way[k].x);
      zs.push(way[k].z);
      if (!fits(xs, x2 - x1) || !fits(zs, z2 - z1)) break;
      expect([way[k].x >= ax && way[k].x <= bx, way[k].z >= az && way[k].z <= bz]).toEqual([true, true]);
    }
  }
});

test('the view from above does not jump while a ball rolls along the way', () => {
  for (const hole of [bend, back, HOLES['dubbele-molen']]) {
    const way = [...steps(hole)];
    let last = part(hole, way, way[0].x, way[0].z);
    for (const { x, z } of way.filter((_, i) => i % 5 === 0)) {
      const now = part(hole, way, x, z);
      now.forEach((side, k) => expect(Math.abs(side - last[k])).toBeLessThan(0.11));
      last = now;
    }
  }
});

test('the part from above shows at once when there was none, and then glides with the ball', () => {
  const hole = HOLES['dubbele-molen'], way = [...steps(hole)], far = part(hole, way, 0, -13.5), tee = part(hole, way, 0, 0);
  expect(far).not.toEqual(tee);
  // A reload during play, the calm camera turned on during play, or the next hole.
  expect(glide(null, hole, way, [0, 0, -13.5], 0, 0)).toEqual(far);
  // The whole hole hides that it moves.
  expect(glide(tee, hole, way, [0, 0, -13.5], 1, 0.016)).toEqual(far);
  const next = glide(tee, hole, way, [0, 0, -13.5], 0, 0.1)!;
  expect(next[1]).toBeLessThan(tee[1]);
  expect(next[1]).toBeGreaterThan(far[1]);
  // Without a ball it stays, and with nothing to stay at the ball still shows at once when it comes.
  expect([glide(tee, hole, way, undefined, 0, 0.1), glide(null, hole, way, undefined, 0, 0.1)]).toEqual([tee, null]);
});
