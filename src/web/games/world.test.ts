import { expect, test } from 'vitest';
import { CODES } from '../../shared/regions.ts';
import world from './world.json' with { type: 'json' };

const countries = world.countries as unknown as Record<string, { d: string; box: number[] }>;
const middle = (code: string) => { const [a, b, c, d] = countries[code].box; return { x: (a + c) / 2, y: (b + d) / 2 }; };

test('every country is on the map, at a sensible place', () => {
  expect(Object.keys(countries).sort()).toEqual([...CODES].sort());
  for (const code of CODES) {
    const { d, box } = countries[code];
    expect(d === '' || /^M-?\d/.test(d)).toBe(true);
    expect(box.every(Number.isFinite) && box[0] <= box[2] && box[1] <= box[3]).toBe(true);
  }
  // From west to east and from north to south.
  for (const row of ['us cu br pt be pl tr in cn jp nz tv ws', 'ca ie nl ch gr']) { const xs = row.split(' ').map((c) => middle(c).x); expect(xs).toEqual([...xs].sort((a, b) => a - b)); }
  const ys = 'no is dk be fr es ma sn gh ao na za'.split(' ').map((c) => middle(c).y);
  expect(ys).toEqual([...ys].sort((a, b) => a - b));
  // France without Guyana, the United States without Alaska.
  expect(countries.fr.box[2] - countries.fr.box[0]).toBeLessThan(500);
  expect(countries.us.box[2] - countries.us.box[0]).toBeLessThan(1800);
});

test('borders are those of the United Nations, not of who is in control', () => {
  const y = (north: number) => (-10_000 / (2 * Math.PI)) * Math.log(Math.tan(Math.PI / 4 + (north * Math.PI) / 360));
  // Crimea is in Ukraine, and Morocco ends where Western Sahara begins.
  expect(countries.ua.box[3]).toBeGreaterThan(y(44.6));
  expect(countries.ma.box[3]).toBeLessThan(y(27.6));
});
