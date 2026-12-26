import { describe, expect, test } from 'vitest';
import type { FlagsView } from '../protocol.ts';
import { CODES } from '../regions.ts';
import { flagSvg } from '../../server/flags.ts';
import { countryName, LOOKALIKES } from '../countries.ts';
import { vlaggen, type FlagsState } from './vlaggen.ts';

const view = (s: FlagsState, seat: 0 | 1) => vlaggen.view(s, seat) as FlagsView;
const right = (s: FlagsState) => ({ flag: s.questions[s.at].flag, pick: s.questions[s.at].answer });
const wrong = (s: FlagsState) => ({ ...right(s), pick: (s.questions[s.at].answer + 1) % 4 });
const next = (s: FlagsState) => vlaggen.timer!(s)!.next();

describe('countries', () => {
  test('195 different countries with a Dutch name', () => {
    expect(new Set(CODES).size).toBe(195);
    expect(new Set(CODES.map(countryName)).size).toBe(195);
    expect([countryName('be'), countryName('ps'), countryName('va')]).toEqual(['België', 'Palestina', 'Vaticaanstad']);
    for (const c of CODES) expect(countryName(c).toLowerCase()).not.toBe(c);
  });
  test('every flag exists and does not name its country', () => {
    for (const c of CODES) {
      const svg = flagSvg(c);
      expect(svg).toMatch(/^<svg/);
      expect(svg).not.toMatch(/flag-icons|<title|<desc|<script/);
      const ids = [...svg.matchAll(/\bid="([^"]*)"/g)].map((m) => m[1]);
      for (const id of ids) expect(id).toMatch(/^i\d+$/);
      for (const [, ref] of svg.matchAll(/(?:href="|url\()#([^")]+)/g)) expect(ids).toContain(ref);
    }
  });
});

test('10 different flags with 4 different options, never two look-alikes', () => {
  for (let i = 0; i < 300; i++) {
    const s = vlaggen.start(0, false);
    expect(new Set(s.questions.map((q) => q.options[q.answer])).size).toBe(10);
    for (const q of s.questions) {
      expect(new Set(q.options).size).toBe(4);
      for (const pair of LOOKALIKES) expect(pair.every((c) => q.options.includes(c))).toBe(false);
    }
  }
});

test('together: nothing is revealed until both answered or the time is up', () => {
  const s = vlaggen.start(0, false);
  expect(vlaggen.timer!(s)!.ms).toBe(20_000);
  const one = vlaggen.move(s, 0, right(s))!;
  expect(view(one, 1)).toMatchObject({ phase: 'ask', mine: null, theirs: null, answer: null, answered: [true, false] });
  expect(view(one, 0)).toMatchObject({ mine: s.questions[0].answer, answer: null });
  expect(vlaggen.move(one, 0, wrong(s))).toBeNull();
  const both = vlaggen.move(one, 1, wrong(s))!;
  expect(view(both, 1)).toMatchObject({ phase: 'reveal', theirs: s.questions[0].answer, answer: s.questions[0].answer, log: [false], scores: [1, 0], counts: null });
  expect(view(next(one), 0)).toMatchObject({ phase: 'reveal', log: [true], scores: [1, 0] });
  expect(next(both).at).toBe(1);
});

test('a late tap does not answer the next flag, and junk is refused', () => {
  const s = vlaggen.start(0, true);
  const after = next(vlaggen.move(s, 0, right(s))!);
  expect(vlaggen.move(after, 0, right(s))).toBeNull();
  for (const junk of [null, 1, 'a', {}, { flag: after.questions[1].flag }, { flag: after.questions[1].flag, pick: 4 }, { flag: after.questions[1].flag, pick: '1' }]) expect(vlaggen.move(after, 0, junk)).toBeNull();
});

test('alone there is no time limit and the game ends after 10 flags', () => {
  let s = vlaggen.start(0, true);
  for (let i = 0; i < 10; i++) {
    expect(vlaggen.timer!(s)).toBeNull();
    s = next(vlaggen.move(s, 0, i < 7 ? right(s) : wrong(s))!);
  }
  expect(vlaggen.result(s)).toBe('done');
  expect(view(s, 0).scores[0]).toBe(7);
  expect(vlaggen.timer!(s)).toBeNull();
});

test('together the most correct answers win, equal is a draw', () => {
  const run = (a: number, b: number) => {
    let s = vlaggen.start(0, false);
    for (let i = 0; i < 10; i++) s = next(vlaggen.move(vlaggen.move(s, 0, i < a ? right(s) : wrong(s))!, 1, i < b ? right(s) : wrong(s))!);
    return vlaggen.result(s);
  };
  expect([run(6, 5), run(2, 9), run(4, 4)]).toEqual([0, 1, 'draw']);
});

test('the view never holds a country code, only the server can look up a flag', () => {
  const s = vlaggen.start(0, false);
  const q = s.questions[0];
  expect(vlaggen.flag!(s, q.flag)).toBe(q.options[q.answer]);
  expect(vlaggen.flag!(s, s.questions[1].flag)).toBeNull();
  expect(view(s, 0).options).toEqual(q.options.map(countryName));
  for (const text of Object.values(view(s, 0)).filter((v) => typeof v === 'string')) expect(CODES).not.toContain(text);
});
