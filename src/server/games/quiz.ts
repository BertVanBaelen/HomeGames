import type { QuizView } from '../../shared/protocol.ts';
import { CODES } from '../../shared/regions.ts';
import { other, shuffle, type Game } from './types.ts';

const TOTAL = 10;

export interface QuizState<Q extends { answer: unknown }> {
  solo: boolean;
  questions: Q[];
  at: number;
  phase: QuizView<unknown>['phase'];
  picks: [Q['answer'] | null, Q['answer'] | null];
  log: [boolean[], boolean[]];
}

/** Ten questions about different countries. Together both get the same ones and only see each other's answer afterwards. */
export function quiz<Q extends { answer: unknown }>(kind: {
  askMs: number;
  revealMs: number;
  question(code: string, codes: readonly string[]): Q;
  /** The answer in a move, or null when it is not one for this question. */
  read(move: Record<string, unknown>, q: Q, at: number): Q['answer'] | null;
  /** What this game shows on top of the shared part. */
  show(q: Q, shared: QuizView<Q['answer']>): object;
}): Game<QuizState<Q>> {
  type S = QuizState<Q>;
  const reveal = (s: S): S => {
    const { answer } = s.questions[s.at];
    return { ...s, phase: 'reveal', log: [[...s.log[0], s.picks[0] === answer], [...s.log[1], s.picks[1] === answer]] };
  };
  const advance = (s: S): S => (s.at + 1 === s.questions.length ? { ...s, phase: 'done' } : { ...s, at: s.at + 1, phase: 'ask', picks: [null, null] });

  return {
    start: (_first, solo, codes = CODES) => ({
      solo,
      questions: shuffle(codes).slice(0, TOTAL).map((code) => kind.question(code, codes)),
      at: 0,
      phase: 'ask',
      picks: [null, null],
      log: [[], []],
    }),
    turn: () => null,
    move(s, seat, move) {
      if (s.phase !== 'ask' || s.picks[seat] !== null || typeof move !== 'object' || move === null) return null;
      const pick = kind.read(move as Record<string, unknown>, s.questions[s.at], s.at);
      if (pick === null) return null;
      const picks: S['picks'] = [...s.picks];
      picks[seat] = pick;
      const next = { ...s, picks };
      return s.solo || !picks.includes(null) ? reveal(next) : next;
    },
    view(s, seat) {
      const q = s.questions[s.at], open = s.phase !== 'ask';
      const shared: QuizView<Q['answer']> = {
        phase: s.phase,
        number: s.at + 1,
        total: s.questions.length,
        mine: s.picks[seat],
        theirs: open ? s.picks[other(seat)] : null,
        answer: open ? q.answer : null,
        answered: [s.picks[0] !== null, s.picks[1] !== null],
        log: s.log,
      };
      return { ...shared, ...kind.show(q, shared) };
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
      return s.phase === 'ask' ? { key, ms: kind.askMs, next: () => reveal(s) } : { key, ms: kind.revealMs, next: () => advance(s) };
    },
  };
}
