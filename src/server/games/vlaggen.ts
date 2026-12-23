import { randomUUID } from 'node:crypto';
import type { FlagsView } from '../../shared/protocol.ts';
import { CODES, countryName, LOOKALIKES } from '../countries.ts';
import { other, shuffle, type Game } from './types.ts';

const ASK_MS = 20_000, REVEAL_MS = 2_000, TOTAL = 10;

interface Question {
  /** A random name for the picture, so its address does not give the answer away. */
  flag: string;
  options: string[];
  answer: number;
}
export interface FlagsState {
  solo: boolean;
  questions: Question[];
  at: number;
  phase: FlagsView['phase'];
  picks: [number | null, number | null];
  log: [boolean[], boolean[]];
}

const alike = (a: string, b: string) => LOOKALIKES.some((pair) => pair.includes(a) && pair.includes(b));

function question(code: string): Question {
  const options = [code];
  for (const c of shuffle(CODES)) if (options.length < 4 && !options.some((o) => o === c || alike(o, c))) options.push(c);
  const mixed = shuffle(options);
  return { flag: randomUUID(), options: mixed, answer: mixed.indexOf(code) };
}

function reveal(s: FlagsState): FlagsState {
  const { answer } = s.questions[s.at];
  return { ...s, phase: 'reveal', log: [[...s.log[0], s.picks[0] === answer], [...s.log[1], s.picks[1] === answer]] };
}

const advance = (s: FlagsState): FlagsState =>
  s.at + 1 === TOTAL ? { ...s, phase: 'done' } : { ...s, at: s.at + 1, phase: 'ask', picks: [null, null] };

export const vlaggen: Game<FlagsState> = {
  start: (_first, solo) => ({
    solo,
    questions: shuffle(CODES).slice(0, TOTAL).map(question),
    at: 0,
    phase: 'ask',
    picks: [null, null],
    log: [[], []],
  }),
  turn: () => null,
  move(s, seat, move) {
    if (s.phase !== 'ask' || s.picks[seat] !== null || typeof move !== 'object' || move === null) return null;
    const { flag, pick } = move as { flag?: unknown; pick?: unknown };
    if (flag !== s.questions[s.at].flag || !Number.isInteger(pick) || (pick as number) < 0 || (pick as number) > 3) return null;
    const picks: FlagsState['picks'] = [...s.picks];
    picks[seat] = pick as number;
    const next = { ...s, picks };
    return s.solo || !picks.includes(null) ? reveal(next) : next;
  },
  view(s, seat): FlagsView {
    const q = s.questions[s.at];
    const open = s.phase !== 'ask';
    return {
      phase: s.phase,
      number: s.at + 1,
      total: TOTAL,
      flag: q.flag,
      options: q.options.map(countryName),
      mine: s.picks[seat],
      theirs: open ? s.picks[other(seat)] : null,
      answer: open ? q.answer : null,
      answered: [s.picks[0] !== null, s.picks[1] !== null],
      log: s.log,
    };
  },
  result(s) {
    if (s.phase !== 'done') return null;
    if (s.solo) return 'done';
    const [a, b] = s.log.map((l) => l.filter(Boolean).length);
    return a === b ? 'draw' : a > b ? 0 : 1;
  },
  timer(s) {
    if (s.phase === 'done' || (s.phase === 'ask' && s.solo)) return null;
    const key = `${s.at} ${s.phase}`;
    return s.phase === 'ask' ? { key, ms: ASK_MS, next: () => reveal(s) } : { key, ms: REVEAL_MS, next: () => advance(s) };
  },
};

/** The country behind the flag that is on screen now. */
export function flagCode(s: FlagsState, flag: string): string | null {
  const q = s.questions[s.at];
  return q.flag === flag ? q.options[q.answer] : null;
}
