import { CODES } from '../regions.ts';
import { countryName, LOOKALIKES } from '../countries.ts';
import { CAPITALS } from './capitals.ts';
import { quiz, type QuizState } from './quiz.ts';

interface Question {
  /** The code of the country to point out on the map. */
  answer: string;
  /** A random name for the picture of its flag. */
  flag?: string;
}
export type MapState = QuizState<Question>;

// Searching and zooming takes longer than choosing one of four names.
const time = { askMs: 30_000, revealMs: 3_500 };
/** Someone who sees one of two flags that look the same cannot know which of the two to point out. */
const twin = (code: string, codes: readonly string[]) => LOOKALIKES.some((pair) => pair.includes(code) && pair.every((c) => codes.includes(c)));

export const landen = quiz<Question>({
  types: {
    klassiek: { name: 'Klassiek', about: 'Je krijgt een land en tikt het aan op de kaart.', ...time },
    snel: { name: 'Bliksem', about: 'Je hebt maar 10 seconden per land.', ...time, askMs: 10_000, always: true },
    vlag: { name: 'Vlaggenjacht', about: 'Je ziet een vlag en tikt het land aan.', ...time },
    hoofdstad: { name: 'Hoofdsteden', about: 'Je krijgt een hoofdstad en tikt het land aan.', ...time },
  },
  pool: (codes, type) => (type === 'vlag' ? codes.filter((c) => !twin(c, codes)) : type === 'hoofdstad' ? codes.filter((c) => CAPITALS[c]) : codes),
  question: (answer, _codes, type) => ({ answer, flag: type === 'vlag' ? crypto.randomUUID() : undefined }),
  read: ({ at, pick }, _q, now) => (at === now && typeof pick === 'string' && CODES.includes(pick) ? pick : null),
  show: (q, { answer, mine, theirs }, type) => ({
    name: type === 'hoofdstad' ? CAPITALS[q.answer] : q.flag && !answer ? '' : countryName(q.answer),
    flag: q.flag,
    names: Object.fromEntries((answer ? [answer, mine, theirs] : []).flatMap((code) => (code ? [[code, countryName(code)]] : []))),
  }),
  flag: (q, flag) => (q.flag === flag ? q.answer : null),
});
