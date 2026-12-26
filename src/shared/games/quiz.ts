import type { QuizView } from '../protocol.ts';
import { CODES, REGIONS } from '../regions.ts';
import { other, shuffle, typeOf, type Game, type Version } from './types.ts';

const TOTAL = 10;

export interface QuizState<Q extends { answer: unknown }> {
  type?: string;
  solo: boolean;
  questions: (Q & { area?: string | null })[];
  at: number;
  phase: QuizView<unknown>['phase'];
  /** By seat, like the log. */
  picks: (Q['answer'] | null)[];
  log: boolean[][];
}

export interface QuizVersion extends Version {
  askMs: number;
  revealMs: number;
  /** The time also runs when playing alone. */
  always?: true;
}
/** The largest part of the world with this country that is smaller than where all the countries come from. */
const areaOf = (code: string, codes: readonly string[]) => Object.keys(REGIONS).find((r) => REGIONS[r].length < codes.length && REGIONS[r].includes(code)) ?? null;

const right = (log: boolean[]) => log.filter(Boolean).length;
function count(picks: unknown[]) {
  const counts: Record<string, number> = {};
  for (const pick of picks) if (pick !== null) counts[String(pick)] = (counts[String(pick)] ?? 0) + 1;
  return counts;
}

/** Ten questions about different countries. Together everyone gets the same ones and only sees what the others chose afterwards. */
export function quiz<Q extends { answer: unknown }>(kind: {
  types: Record<string, QuizVersion>;
  /** The countries that can be asked; all of them when left out. */
  pool?(codes: readonly string[], type?: string): readonly string[];
  question(code: string, codes: readonly string[], type?: string): Q;
  /** The answer in a move, or null when it is not one for this question. */
  read(move: Record<string, unknown>, q: Q, at: number): Q['answer'] | null;
  /** What this game shows on top of the shared part. */
  show(q: Q, shared: QuizView<Q['answer']>, type?: string): object;
  flag(q: Q, flag: string): string | null;
}): Game<QuizState<Q>> {
  type S = QuizState<Q>;
  const reveal = (s: S): S => {
    const { answer } = s.questions[s.at];
    return { ...s, phase: 'reveal', log: s.log.map((l, seat) => [...l, s.picks[seat] === answer]) };
  };
  const advance = (s: S): S => (s.at + 1 === s.questions.length ? { ...s, phase: 'done' } : { ...s, at: s.at + 1, phase: 'ask', picks: s.picks.map(() => null) });

  return {
    types: kind.types,
    start: (_first, solo, codes = CODES, type, players = 2) => ({
      type,
      solo,
      questions: shuffle(kind.pool?.(codes, type) ?? codes).slice(0, TOTAL).map((code) => ({ ...kind.question(code, codes, type), area: areaOf(code, codes) })),
      at: 0,
      phase: 'ask',
      picks: Array(players).fill(null),
      log: Array.from({ length: players }, () => []),
    }),
    turn: () => null,
    move(s, seat, move) {
      if (s.phase !== 'ask' || s.picks[seat] !== null || typeof move !== 'object' || move === null) return null;
      const pick = kind.read(move as Record<string, unknown>, s.questions[s.at], s.at);
      if (pick === null) return null;
      const picks = [...s.picks];
      picks[seat] = pick;
      const next = { ...s, picks };
      return s.solo || !picks.includes(null) ? reveal(next) : next;
    },
    view(s, seat) {
      const q = s.questions[s.at], open = s.phase !== 'ask', two = s.picks.length === 2;
      const shared: QuizView<Q['answer']> = {
        phase: s.phase,
        number: s.at + 1,
        total: s.questions.length,
        mine: s.picks[seat],
        theirs: open && two ? s.picks[other(seat)] : null,
        counts: open && !two ? count(s.picks) : null,
        answer: open ? q.answer : null,
        answered: s.picks.map((pick) => pick !== null),
        log: s.log[seat],
        scores: s.log.map(right),
        area: q.area ?? null,
      };
      return { ...shared, ...kind.show(q, shared, s.type) };
    },
    result(s) {
      if (s.phase !== 'done') return null;
      if (s.solo) return 'done';
      const scores = s.log.map(right), best = Math.max(...scores), first = scores.indexOf(best);
      return scores.indexOf(best, first + 1) < 0 ? first : 'draw';
    },
    timer(s, away) {
      const { askMs, revealMs, always } = typeOf(kind.types, s.type);
      if (s.phase === 'done' || (s.phase === 'ask' && s.solo && !always)) return null;
      const key = `${s.at} ${s.phase}`;
      if (s.phase !== 'ask') return { key, ms: revealMs, next: () => advance(s) };
      const complete = away !== undefined && s.picks.every((pick, seat) => pick !== null || away.has(seat));
      return complete ? { key: `${key} complete`, ms: 0, next: () => reveal(s) } : { key, ms: askMs, next: () => reveal(s) };
    },
    leave: (s, seat) => ({ ...s, picks: s.picks.with(seat, null), log: s.log.with(seat, []) }),
    flag: (s, flag) => kind.flag(s.questions[s.at], flag),
  };
}
