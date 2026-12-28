import { expect, test } from 'vitest';
import { HOLES } from '../../../shared/games/golf/holes.ts';
import { crater, decks, hub, jump, planks, sails, sailTurn, without } from './extras.ts';

const found = (has: (hole: (typeof HOLES)[string]) => unknown) => Object.keys(HOLES).filter((key) => has(HOLES[key]));

test('bridges, jumps and craters are found in the data', () => {
  expect(found((hole) => decks(hole).length)).toEqual(['brug']);
  expect(found(jump)).toEqual(['schans']);
  expect(found(crater)).toEqual(['vulkaan']);
  expect(crater(HOLES.vulkaan)).toBeCloseTo(1.3, 1);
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

test('a sail covers the middle of the opening exactly while the gate is shut', () => {
  const gate = HOLES.molen.gate!, at = sails(gate).getAttribute('position');
  for (let t = 5; t < 6000; t += 10) {
    const turn = sailTurn(gate, t), cos = Math.cos(turn), sin = Math.sin(turn), y = 0.12 - hub(gate);
    const flat = (i: number) => [at.getX(i) * cos - at.getY(i) * sin, at.getX(i) * sin + at.getY(i) * cos];
    let covered = false;
    for (let i = 0; i < at.count && !covered; i += 3) {
      const [a, b, c] = [flat(i), flat(i + 1), flat(i + 2)];
      const sides = [[a, b], [b, c], [c, a]].map(([p, q]) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (0 - p[0]));
      covered = sides.every((s) => s > 0) || sides.every((s) => s < 0);
    }
    expect([t, covered]).toEqual([t, t % gate.every < gate.shut]);
  }
});
