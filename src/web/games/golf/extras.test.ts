import { expect, test } from 'vitest';
import { isShut } from '../../../shared/games/golf/ball.ts';
import { HOLES } from '../../../shared/games/golf/holes.ts';
import { cliffs, crater, decks, flanks, flowers, hub, jump, mountains, planks, rocks, sails, sailTurn, steps, without } from './extras.ts';
import { islets } from './scenery.ts';

const found = (has: (hole: (typeof HOLES)[string]) => unknown) => Object.keys(HOLES).filter((key) => has(HOLES[key]));

test('what makes a hole special is found in the data', () => {
  expect(found((hole) => decks(hole).length)).toEqual(['brug']);
  expect(found(jump)).toEqual(['schans', 'eilanden']);
  expect(found(flowers)).toEqual(['terrassen']);
  expect(found((hole) => rocks(hole, []).length)).toEqual(['kloof']);
  expect(found(mountains)).toEqual(['bergpas']);
  expect(found(crater)).toEqual(['vulkaan']);
  expect(crater(HOLES.vulkaan)).toBeCloseTo(1.3, 1);
});

test('eilanden has a striped edge and arrows for each of its jumps', () => {
  const at = jump(HOLES.eilanden)!.getAttribute('position'), zs = Array.from({ length: at.count }, (_, i) => at.getZ(i));
  for (const edge of [-6, -16]) expect(zs.filter((z) => Math.abs(z - edge) < 0.2).length).toBeGreaterThan(100);
  expect(zs.filter((z) => z < -6.2 && z > -12).length).toBe(0);
});

test('no rock stands in or over the way, or where the camera comes', () => {
  const { kloof } = HOLES, places = islets(kloof), at = cliffs(rocks(kloof, places)).getAttribute('position'), way = [...steps(kloof)].filter((_, i) => i % 10 === 0);
  for (let i = 0; i < at.count; i++) {
    const far = Math.min(...way.map(({ x, z }) => Math.hypot(at.getX(i) - x, at.getZ(i) - z)));
    expect(far).toBeGreaterThan(1.4);
    // Closer than 4.4, how far it is behind the ball, the camera is at least 2.3 high.
    if (at.getY(i) > 1.6) expect(far).toBeGreaterThan(4.4);
  }
});

test('the planks lie exactly where the bridge is', () => {
  const { brug } = HOLES, bridges = decks(brug), bare = without(brug, bridges), [{ z, long, half }] = bridges;
  expect(z).toBeCloseTo(-4, 1);
  expect(long).toBeCloseTo(6, 1);
  expect(half).toBeCloseTo(0.5, 1);
  expect(bare.ground(0, -7)).toBeNull();
  for (const [x, z] of [[0, -3.9], [0, -10.1], [5, -7]]) expect(bare.ground(x, z)).toBe(0);
  // Nothing stands up on it.
  const at = planks(brug, bridges).getAttribute('position');
  for (let i = 0; i < at.count; i++) if (Math.abs(at.getX(i)) < 0.5) expect(at.getY(i)).toBeLessThan(0.01);
});

test('a hole with mills has no water where they stand, and each has the walls beside its own opening', () => {
  const twice = HOLES['dubbele-molen'], bare = without(twice, decks(twice));
  for (const { wall: [ax, az, bx] } of twice.gates!) for (let x = ax; x <= bx; x += 0.1) expect(bare.ground(x, az)).toBe(0);
  expect(twice.gates!.map((gate) => flanks(twice, gate).map((wall) => wall[1]))).toEqual([[-7, -7], [-16, -16]]);
  expect(flanks(HOLES.molen, HOLES.molen.gates![0])).toEqual(HOLES.molen.walls.slice(-2));
});

const mills = Object.entries(HOLES).flatMap(([key, { gates = [] }]) => gates.map((gate, i) => [`${key} ${i + 1}`, gate] as const));
test.each([...mills, ['late', { ...HOLES.molen.gates![0], late: 400 }] as const])('a sail covers the middle of the opening exactly while the gate is shut: %s', (_, gate) => {
  const at = sails(gate).getAttribute('position');
  for (let t = 5; t < 6000; t += 10) {
    const turn = sailTurn(gate, t), cos = Math.cos(turn), sin = Math.sin(turn), y = 0.12 - hub(gate);
    const flat = (i: number) => [at.getX(i) * cos - at.getY(i) * sin, at.getX(i) * sin + at.getY(i) * cos];
    let covered = false;
    for (let i = 0; i < at.count && !covered; i += 3) {
      const [a, b, c] = [flat(i), flat(i + 1), flat(i + 2)];
      const sides = [[a, b], [b, c], [c, a]].map(([p, q]) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (0 - p[0]));
      covered = sides.every((s) => s > 0) || sides.every((s) => s < 0);
    }
    expect([t, covered]).toEqual([t, isShut(gate, t)]);
  }
});
