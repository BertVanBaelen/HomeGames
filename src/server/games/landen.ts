import { CODES } from '../../shared/regions.ts';
import { countryName } from '../countries.ts';
import { quiz, type QuizState } from './quiz.ts';

/** The answer is the code of the country to point out on the map. */
export type MapState = QuizState<{ answer: string }>;

export const landen = quiz<{ answer: string }>({
  // Searching and zooming takes longer than choosing one of four names.
  askMs: 30_000,
  revealMs: 3_500,
  question: (answer) => ({ answer }),
  read: ({ at, pick }, _q, now) => (at === now && typeof pick === 'string' && CODES.includes(pick) ? pick : null),
  show: (q, { answer, mine, theirs }) => ({
    name: countryName(q.answer),
    names: Object.fromEntries((answer ? [answer, mine, theirs] : []).flatMap((code) => (code ? [[code, countryName(code)]] : []))),
  }),
});
