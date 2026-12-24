import { countryName, LOOKALIKES } from '../countries.ts';
import { quiz, type QuizState } from './quiz.ts';
import { shuffle } from './types.ts';

interface Question {
  /** A random name for the picture, so its address does not give the answer away. */
  flag: string;
  options: string[];
  /** When the options are flags: the names of their pictures. */
  flags?: string[];
  answer: number;
}
export type FlagsState = QuizState<Question>;

const alike = (a: string, b: string) => LOOKALIKES.some((pair) => pair.includes(a) && pair.includes(b));

export const vlaggen = quiz<Question>({
  types: {
    klassiek: { name: 'Klassiek', about: 'Je ziet een vlag en kiest uit vier landen.', askMs: 20_000, revealMs: 2_000 },
    snel: { name: 'Bliksem', about: 'Je hebt maar 5 seconden per vlag.', askMs: 5_000, revealMs: 2_000, always: true },
    grijs: { name: 'Zwart-wit', about: 'De kleuren van de vlag zie je pas bij het antwoord.', askMs: 20_000, revealMs: 2_500 },
    omgekeerd: { name: 'Kies de vlag', about: 'Je krijgt een land en kiest uit vier vlaggen.', askMs: 20_000, revealMs: 3_500 },
  },
  question(code, codes, type) {
    const options = [code];
    for (const c of shuffle(codes)) if (options.length < 4 && !options.some((o) => o === c || alike(o, c))) options.push(c);
    const mixed = shuffle(options);
    return { flag: crypto.randomUUID(), options: mixed, answer: mixed.indexOf(code), flags: type === 'omgekeerd' ? mixed.map(() => crypto.randomUUID()) : undefined };
  },
  read: ({ flag, pick }, q) => (flag === q.flag && Number.isInteger(pick) && (pick as number) >= 0 && (pick as number) < 4 ? (pick as number) : null),
  show: ({ flag, flags, options, answer }, shared) => ({
    flag,
    flags,
    name: flags && countryName(options[answer]),
    options: options.map((code) => (flags && shared.answer === null ? '' : countryName(code))),
  }),
  // When choosing a flag, the name of the question itself has no picture: that would give the answer away.
  flag: (q, flag) => q.options[q.flags ? q.flags.indexOf(flag) : q.flag === flag ? q.answer : -1] ?? null,
});
