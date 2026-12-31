import { expect, test } from 'vitest';
import type { Hole } from '../../../shared/games/golf/ball.ts';
import { HOLES } from '../../../shared/games/golf/holes.ts';
import { fences } from './scenery.ts';

type Walls = Hole['walls'];
const hole = (walls: Walls, ground: Hole['ground']): Hole => ({ name: '', start: [0, 0], cup: [0, -5], walls, ground, way: [], box: [-3, -6, 3, 2] });
const field = (x: number, z: number) => (x < -3 || x > 3 || z < -6 || z > 2 ? null : 0);
const angles = Array.from({ length: 9 }, (_, i) => (i / 8) * (Math.PI / 2));

const holes: Record<string, Hole> = {
  heuvel: HOLES.heuvel,
  'an opening in an inner wall': hole([[-3, 2, -3, -6, 0.4], [3, 2, 3, -6, 0.4], [-3, -2, -0.5, -2, 0.4], [0.5, -2, 3, -2, 0.4]], field),
  'an inner corner': hole([[-1, 0, 1, 0, 0.4], [1, 0, 1, -2, 0.4]], field),
  'a wall that stops at the edge': hole([[-3, 2, -3, -2, 0.4]], field),
  'land around a corner of the water': hole([[0, -2, 3, -2, 0.4], [0, -2, 0, -6, 0.4]], (x, z) => (x > 0 && z < -2 ? null : field(x, z))),
  'a curve': hole(
    angles.slice(1).map((a, i) => [3 * Math.cos(angles[i]), -3 * Math.sin(angles[i]), 3 * Math.cos(a), -3 * Math.sin(a), 0.4]) as Walls,
    (x, z) => (x * x + z * z > 9 ? null : 0),
  ),
};

/** Distance from a place to the nearest wall line. */
const free = ({ walls }: Hole, x: number, z: number) => Math.min(...walls.map(([ax, az, bx, bz]) => {
  const along = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
  return Math.hypot(x - ax - along * (bx - ax), z - az - along * (bz - az));
}));

test.each(Object.entries(holes))('no wood stands where a ball can be: %s', (_, on) => {
  const at = fences(on).getAttribute('position');
  let deepest = 0;
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), z = at.getZ(i);
    if (at.getY(i) > (on.ground(x, z) ?? 0) + 0.24) continue;
    // Every place around this point where a ball would touch it.
    for (let a = 0; a < 48; a++) for (const near of [0, 0.03, 0.06, 0.08]) {
      const bx = x + near * Math.cos((a * Math.PI) / 24), bz = z + near * Math.sin((a * Math.PI) / 24);
      if (on.ground(bx, bz) !== null && free(on, bx, bz) >= 0.12) deepest = Math.max(deepest, 0.12 - near);
    }
  }
  // The places are far enough apart to forgive the 0.03 of an inner wall on this side of its line.
  expect(deepest).toBe(0);
});

test.each(Object.entries(HOLES).filter(([, { walls }]) => walls.length))('no wood stands where a ball can be on a real hole: %s', (_, on) => {
  const at = fences(on).getAttribute('position'), touches: number[][] = [];
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), z = at.getZ(i);
    if (at.getY(i) > (on.ground(x, z) ?? 0) + 0.24) continue;
    for (let a = 0; a < 48; a++) for (const near of [0, 0.03, 0.06, 0.08]) {
      const bx = x + near * Math.cos((a * Math.PI) / 24), bz = z + near * Math.sin((a * Math.PI) / 24);
      if (on.ground(bx, bz) !== null && free(on, bx, bz) >= 0.12) touches.push([x, z, near]);
    }
  }
  expect(touches).toEqual([]);
});
