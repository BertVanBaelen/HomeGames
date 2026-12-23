import { describe, expect, test } from 'vitest';
import type { FlagsView, MapView } from '../../shared/protocol.ts';
import { CODES, CONTINENTS, REGIONS, WORLD } from '../../shared/regions.ts';
import { countryName } from '../countries.ts';
import { landen, type MapState } from './landen.ts';
import { vlaggen } from './vlaggen.ts';

const view = (s: MapState, seat: 0 | 1) => landen.view(s, seat) as MapView;
const right = (s: MapState) => ({ at: s.at, pick: s.questions[s.at].answer });
const wrong = (s: MapState) => ({ at: s.at, pick: CODES.find((c) => c !== s.questions[s.at].answer)! });
const next = (s: MapState) => landen.timer!(s)!.next();

describe('regions', () => {
  test('every country is in exactly one continent, and the regions lie inside their continent', () => {
    expect(CODES).toHaveLength(195);
    expect(CONTINENTS.flatMap((c) => REGIONS[c.name]).sort()).toEqual([...CODES].sort());
    for (const c of CONTINENTS) for (const r of c.regions) for (const code of REGIONS[r]) expect(REGIONS[c.name]).toContain(code);
    expect(REGIONS[WORLD]).toEqual(CODES);
  });
  test('every region has enough countries for a full round of both games', () => {
    for (const codes of Object.values(REGIONS))
      for (let i = 0; i < 20; i++) {
        const flags = vlaggen.start(0, true, codes);
        expect((vlaggen.view(flags, 0) as FlagsView).total).toBe(10);
        for (const q of flags.questions) {
          expect(new Set(q.options).size).toBe(4);
          for (const o of q.options) expect(codes).toContain(o);
        }
        const map = landen.start(0, true, codes);
        expect(new Set(map.questions.map((q) => q.answer)).size).toBe(10);
        for (const q of map.questions) expect(codes).toContain(q.answer);
      }
  });
});

test('the question is a name; where it lies is only told afterwards', () => {
  const s = landen.start(0, false), { answer } = s.questions[0];
  expect(landen.timer!(s)!.ms).toBe(30_000);
  expect(view(s, 0)).toMatchObject({ phase: 'ask', number: 1, total: 10, name: countryName(answer), mine: null, theirs: null, answer: null, names: {} });
  const one = landen.move(s, 0, wrong(s))!;
  expect(view(one, 1)).toMatchObject({ theirs: null, answer: null, names: {}, answered: [true, false] });
  const { pick } = wrong(s), both = view(landen.move(one, 1, right(s))!, 1);
  expect(both).toMatchObject({ phase: 'reveal', mine: answer, theirs: pick, answer, log: [[false], [true]] });
  expect(both.names).toEqual({ [answer]: countryName(answer), [pick]: countryName(pick) });
});

test('a late tap does not answer the next question, and junk is refused', () => {
  const s = landen.start(0, true), after = next(landen.move(s, 0, right(s))!);
  expect(after.at).toBe(1);
  expect(landen.move(after, 0, { at: 0, pick: 'be' })).toBeNull();
  for (const junk of [null, 1, 'be', {}, { at: 1 }, { at: 1, pick: 'xx' }, { at: 1, pick: 0 }, { at: 1, pick: ['be'] }, { at: '1', pick: 'be' }]) expect(landen.move(after, 0, junk)).toBeNull();
});

test('alone there is no time limit; together the most correct answers win', () => {
  let s = landen.start(0, true);
  for (let i = 0; i < 10; i++) {
    expect(landen.timer!(s)).toBeNull();
    s = next(landen.move(s, 0, right(s))!);
  }
  expect([landen.result(s), view(s, 0).phase]).toEqual(['done', 'done']);
  let d = landen.start(0, false);
  for (let i = 0; i < 10; i++) d = next(landen.move(landen.move(d, 0, wrong(d))!, 1, right(d))!);
  expect(landen.result(d)).toBe(1);
});
