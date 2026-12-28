// The race. Everything that happens by itself has its moment in ms since the phase began, so a late clock changes nothing.
import type { GolfBall, GolfView, Seat } from '../protocol.ts';
import { ranking } from '../ranking.ts';
import { lie, roll, type Push } from './golf/ball.ts';
import { aim, wobble } from './golf/aim.ts';
import { FEELS, HOLES } from './golf/holes.ts';
import { shuffle, typeOf, type Game, type Version } from './types.ts';

const LOAD_MS = 10_000, SCORE_MS = 4_000, LAST_MS = 20_000, LATE_MS = 500;
export const COUNT_MS = 3_000, WET_MS = 2_000;
/** Below what a finger or a key can give, or somebody could flood the others with shots that hardly move the ball. */
const SOFTEST = 0.05;
const COMPUTER = 1;

const TYPES: Record<string, Version & { holes: number }> = {
  klassiek: { name: 'Klassiek', about: 'Drie holes. Wie eerst binnen is, krijgt de meeste punten.', holes: 3 },
  lang: { name: 'Lang', about: 'Vijf holes, voor een langere race.', holes: 5 },
  ijs: { name: 'IJs', about: 'Drie holes van ijs. De bal glijdt veel verder door.', holes: 3 },
  maan: { name: 'Maan', about: 'Drie holes op de maan. De bal springt hoger en verder.', holes: 3 },
};

export interface GolfState {
  type?: string;
  solo: boolean;
  holes: string[];
  at: number;
  phase: GolfView['phase'];
  run: number;
  /** `Date.now()` when the phase began. */
  since: number;
  ready: boolean[];
  balls: GolfBall[];
  /** Points by seat. */
  scores: number[];
  /** When the 20 seconds end; null until someone is in. */
  cut: number | null;
  /** When the computer hits next. */
  think: number;
}

const go = (s: GolfState, phase: GolfState['phase'], since: number): GolfState => ({ ...s, phase, since, run: s.run + 1 });
const thinking = () => 2000 + Math.floor(Math.random() * 2000);
const put = (s: GolfState, seat: Seat, ball: Partial<GolfBall>): GolfState => ({ ...s, balls: s.balls.map((b, i) => (i === seat ? { ...b, ...ball } : b)) });
/** From when its ball can be hit again. */
const free = ({ shot }: GolfBall) => (shot ? shot.t + shot.ms + (shot.lost ? WET_MS : 0) : 0);
/** Equal points are told apart by the place in this hole. Not Infinity, which JSON does not have. */
const tie = ({ place }: GolfBall) => place ?? Number.MAX_SAFE_INTEGER;
/** The balls on their way into the cup, and when they fall in. */
const falling = (s: GolfState) => s.balls.flatMap(({ gone, place, shot }, seat) => (gone || place !== null || !shot?.in ? [] : [{ seat, t: shot.t + shot.ms }]));
const playersIn = (s: GolfState) => s.balls.filter((b) => !b.gone).length;

/** A hole with every ball at the start. */
function tee(s: GolfState, at: number, since: number): GolfState {
  const hole = HOLES[s.holes[at]], start = lie(hole, ...hole.start);
  return {
    ...go(s, 'load', since),
    at,
    cut: null,
    ready: s.balls.map((_, i) => s.solo && i === COMPUTER),
    balls: s.balls.map((b) => ({ ...b, at: start, shot: null, place: null })),
  };
}

function hit(s: GolfState, seat: Seat, push: Push, t: number): GolfState {
  const from = s.balls[seat].at, { ms, end, in: done, lost } = roll(HOLES[s.holes[s.at]], typeOf(FEELS, s.type), from, push, t);
  return put(s, seat, { at: end, shot: { from, push, t, ms, in: done, lost } });
}

function computer(s: GolfState, t: number): GolfState {
  const push = wobble(aim(HOLES[s.holes[s.at]], typeOf(FEELS, s.type), s.balls[COMPUTER].at, t));
  const next = hit(s, COMPUTER, push, t);
  return { ...next, think: free(next.balls[COMPUTER]) + thinking() };
}

/** Points go out when the hole is over, so someone who left during it counts for nobody. */
function score(s: GolfState, since: number): GolfState {
  const scores = s.balls.map((b, i) => (b.gone || b.place === null ? s.scores[i] : s.scores[i] + s.balls.filter((o) => !o.gone && tie(o) > tie(b)).length));
  return go({ ...s, scores }, 'score', since);
}

/** Goes on when nobody has to be waited for. */
function settle(s: GolfState, since: number): GolfState {
  if (s.phase === 'load' && s.balls.every((b, i) => b.gone || s.ready[i])) return go(s, 'count', since);
  if (s.phase === 'play' && s.balls.filter((b) => !b.gone && b.place === null).length <= 1) return score(s, since);
  return s;
}

function fall(s: GolfState, seat: Seat, t: number): GolfState {
  const place = s.balls.filter((b) => b.place !== null).length + 1;
  return settle({ ...put(s, seat, { place }), cut: s.cut ?? t + LAST_MS }, s.since + t);
}

/** After the scores: the next hole, unless the race is decided. */
function further(s: GolfState, since: number): GolfState {
  const left = s.holes.length - s.at - 1, [first, second] = s.scores.filter((_, i) => !s.balls[i].gone).sort((a, b) => b - a);
  const decided = first - second > (playersIn(s) - 1) * left;
  return left === 0 || decided ? go(s, 'done', since) : tee(s, s.at + 1, since);
}

interface Event {
  time: number;
  name: string;
  apply(): GolfState;
}

/** What happens first by itself. */
function soonest(s: GolfState): Event | null {
  const at = (time: number, name: string, apply: (since: number) => GolfState): Event => ({ time, name, apply: () => apply(s.since + time) });
  if (s.phase === 'load') return at(LOAD_MS, 'load', (since) => go(s, 'count', since));
  if (s.phase === 'count') return at(COUNT_MS, 'count', (since) => ({ ...go(s, 'play', since), think: thinking() }));
  if (s.phase === 'score') return at(SCORE_MS, 'score', (since) => further(s, since));
  if (s.phase === 'done') return null;
  // In this order, so a ball that falls as the 20 seconds end still counts.
  const events = falling(s).map(({ seat, t }) => at(t, `in ${seat}`, () => fall(s, seat, t)));
  if (s.cut !== null) events.push(at(s.cut, 'cut', (since) => score(s, since)));
  const bot = s.solo ? s.balls[COMPUTER] : null;
  if (bot && !bot.gone && bot.place === null && !bot.shot?.in) events.push(at(s.think, 'computer', () => computer(s, s.think)));
  return events.length ? events.reduce((a, b) => (b.time < a.time ? b : a)) : null;
}

function shoot(s: GolfState, seat: Seat, { hole, push, t }: Record<string, unknown>): GolfState | null {
  const ball = s.balls[seat], now = Date.now() - s.since;
  if (s.phase !== 'play' || hole !== s.at || ball.place !== null || ball.shot?.in || now < free(ball)) return null;
  if (!Array.isArray(push) || push.length !== 2 || !push.every(Number.isFinite) || !Number.isFinite(t)) return null;
  const [x, z] = push as Push, force = Math.sqrt(x * x + z * z);
  if (!(force >= SOFTEST && force <= 1 + 1e-9)) return null;
  const when = Math.max(Math.min(t as number, now), now - LATE_MS, free(ball), 0);
  return s.cut !== null && when >= s.cut ? null : hit(s, seat, [x, z], when);
}

export const minigolf: Game<GolfState> = {
  types: TYPES,
  start(_first, solo, _countries, type, players = 2) {
    const balls: GolfBall[] = Array.from({ length: players }, () => ({ at: [0, 0, 0], shot: null, place: null, gone: false }));
    const holes = shuffle(Object.keys(HOLES)).slice(0, typeOf(TYPES, type).holes);
    return tee({ type, solo, holes, at: 0, phase: 'load', run: 0, since: 0, ready: [], balls, scores: Array(players).fill(0), cut: null, think: 0 }, 0, Date.now());
  },
  turn: () => null,
  move(s, seat, move) {
    if (!s.balls[seat] || s.balls[seat].gone || typeof move !== 'object' || move === null) return null;
    const m = move as Record<string, unknown>;
    if (!('ready' in m)) return shoot(s, seat, m);
    if (s.phase !== 'load' || m.ready !== s.at || s.ready[seat]) return null;
    return settle({ ...s, ready: s.ready.map((r, i) => r || i === seat) }, Date.now());
  },
  leave(s, seat) {
    // A race that is over keeps its result.
    if (s.phase === 'done' || !s.balls[seat] || s.balls[seat].gone) return s;
    const next = { ...put(s, seat, { gone: true }), scores: s.scores.with(seat, 0) };
    return playersIn(next) < 2 ? go(next, 'done', Date.now()) : settle(next, Date.now());
  },
  resume(s) {
    if (s.phase === 'done') return s;
    // The scores wait for a ball that still rolls to the cup, also when this is another stop on its way.
    if (s.phase === 'score') return go(s, 'score', Math.max(Date.now(), s.since));
    if (s.phase !== 'play') return go(s, s.phase, Date.now());
    const now = Date.now() - s.since;
    // Nobody hits during a stop, so a ball on its way into the cup was hit before it and counts, unless the 20 seconds end first.
    for (const { seat, t } of falling(s).sort((a, b) => a.t - b.t)) if (s.phase === 'play' && (s.cut === null || t <= s.cut)) s = fall(s, seat, t);
    if (s.phase !== 'play') return { ...s, since: Math.max(Date.now(), s.since) };
    // shortcut: when the stop began is not known, so a ball that missed and had time to stop during it stays where it went. One that would fall in too late goes back.
    const balls = s.balls.map((b) => {
      const under = b.shot && (b.shot.in ? b.place === null : now < b.shot.t + b.shot.ms);
      return { ...b, at: under ? b.shot!.from : b.at, shot: null };
    });
    return go({ ...s, balls, cut: balls.some((b) => b.place !== null) ? LAST_MS : null }, 'count', Date.now());
  },
  view(s): GolfView {
    const ms = Math.max(0, Date.now() - s.since);
    return {
      phase: s.phase,
      run: s.run,
      hole: s.holes[s.at],
      number: s.at + 1,
      total: s.holes.length,
      ms,
      left: s.phase === 'play' && s.cut !== null ? Math.max(0, s.cut - ms) : null,
      balls: s.balls,
      scores: s.scores,
      ties: s.balls.map(tie),
    };
  },
  result(s) {
    if (s.phase !== 'done') return null;
    const [first, second] = ranking(s.balls.map((b) => ({ name: '', presence: b.gone ? 'gone' : 'here' })), { scores: s.scores, ties: s.balls.map(tie) });
    return second?.place === 1 ? 'draw' : first.seat;
  },
  timer(s, away) {
    const here = s.phase === 'load' && away ? s.ready.filter((_, i) => !s.balls[i].gone && !away.has(i)) : [];
    if (here.length && !here.includes(false)) return { key: `${s.at} ${s.run} complete`, ms: 0, next: () => go(s, 'count', Date.now()) };
    const next = soonest(s);
    return next && { key: `${s.at} ${s.run} ${next.name} ${next.time}`, ms: Math.max(0, s.since + next.time - Date.now()), next: next.apply };
  },
};
