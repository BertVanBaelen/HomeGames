import { expect, test } from 'vitest';
import { shipyard } from './ships3d.ts';

test('every real ship stays inside its own cells, and most of it is above the water', () => {
  const launch = shipyard();
  for (const length of [2, 3, 4, 5]) {
    const { geometry } = launch(length, false);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    expect(max.x - min.x, `${length} long`).toBeGreaterThan(length * 0.85);
    expect(Math.max(-min.x, max.x), `${length} long`).toBeLessThanOrEqual(length / 2);
    expect(Math.max(-min.z, max.z), `${length} wide`).toBeLessThanOrEqual(0.5);
    expect(max.y, `${length} high`).toBeGreaterThan(-min.y);
  }
});
