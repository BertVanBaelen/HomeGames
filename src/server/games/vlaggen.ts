import { randomUUID } from 'node:crypto';
import { countryName, LOOKALIKES } from '../countries.ts';
import { quiz, type QuizState } from './quiz.ts';
import { shuffle } from './types.ts';

interface Question {
  /** A random name for the picture, so its address does not give the answer away. */
  flag: string;
  options: string[];
  answer: number;
}
export type FlagsState = QuizState<Question>;

const alike = (a: string, b: string) => LOOKALIKES.some((pair) => pair.includes(a) && pair.includes(b));

export const vlaggen = quiz<Question>({
  askMs: 20_000,
  revealMs: 2_000,
  question(code, codes) {
    const options = [code];
    for (const c of shuffle(codes)) if (options.length < 4 && !options.some((o) => o === c || alike(o, c))) options.push(c);
    const mixed = shuffle(options);
    return { flag: randomUUID(), options: mixed, answer: mixed.indexOf(code) };
  },
  read: ({ flag, pick }, q) => (flag === q.flag && Number.isInteger(pick) && (pick as number) >= 0 && (pick as number) < 4 ? (pick as number) : null),
  show: (q) => ({ flag: q.flag, options: q.options.map(countryName) }),
});

/** The country behind the flag that is on screen now. */
export function flagCode(s: FlagsState, flag: string): string | null {
  const q = s.questions[s.at];
  return q.flag === flag ? q.options[q.answer] : null;
}
