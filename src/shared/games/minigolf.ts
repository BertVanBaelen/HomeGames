// The race. Everything that happens by itself has its moment in ms since the phase began, so a late clock changes nothing.
import type { GolfBall, GolfView, Seat } from '../protocol.ts';
import { ranking } from '../ranking.ts';
import { lie, roll, type Push } from './golf/ball.ts';
import { aim, wobble } from './golf/aim.ts';
import { FEELS, HOLES } from './golf/holes.ts';
import { shuffle, typeOf, type Game, type Version } from './types.ts';

const LOAD_MS = 10_000, SCORE_MS = 4_000, LAST_MS = 60_000, LATE_MS = 500;
/** At most this many in a hole, which is also what a hole costs without getting in. */
export const STROKES = 10;
export const COUNT_MS = 3_000, WET_MS = 2_000;
/** Below what a finger or a key can give, or somebody could flood the others with shots that hardly move the ball. */
const SOFTEST = 0.05;
const COMPUTER = 1;

/** `long`: at least this many of the holes are long. */
const TYPES: Record<string, Version & { holes: number; long: number }> = {
  klassiek: { name: 'Klassiek', about: 'Drie holes. Wie de minste slagen nodig heeft, wint.', holes: 3, long: 1 },
  lang: { name: 'Lang', about: 'Vijf holes, voor een langere race.', holes: 5, long: 3 },
  ijs: { name: 'IJs', about: 'Drie holes van ijs. De bal glijdt veel verder door.', holes: 3, long: 1 },
  maan: { name: 'Maan', about: 'Drie holes op de maan. De bal springt hoger en verder.', holes: 3, long: 1 },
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
  /** Strokes by seat, and ms by seat, of the holes that are over. */
  scores: number[];
  times: number[];
  /** Of this hole before the last stop, in ms. */
  played: number;
  /** When each player was done with this hole, in ms with what was `played`: in, or out of strokes. */
  ended: (number | null)[];
  /** When the 60 seconds end; null until someone is done. */
  cut: number | null;
  /** When the computer hits next. */
  think: number;
}

const go = (s: GolfState, phase: GolfState['phase'], since: number): GolfState => ({ ...s, phase, since, run: s.run + 1 });
const thinking = () => 2000 + Math.floor(Math.random() * 2000);
const put = (s: GolfState, seat: Seat, ball: Partial<GolfBall>): GolfState => ({ ...s, balls: s.balls.map((b, i) => (i === seat ? { ...b, ...ball } : b)) });
/** From when its ball can be hit again. */
const free = ({ shot }: GolfBall) => (shot ? shot.t + shot.ms + (shot.lost ? WET_MS : 0) : 0);
/** Whose shot is the last one in this hole, because it goes in or was the tenth, and when that is over. */
const ending = (s: GolfState) => s.balls.flatMap((b, seat) => (b.gone || s.ended[seat] !== null || !(b.shot?.in || b.strokes >= STROKES) ? [] : [{ seat, t: free(b) }]));
const playersIn = (s: GolfState) => s.balls.filter((b) => !b.gone).length;

/** A hole with every ball at the start. */
function tee(s: GolfState, at: number, since: number): GolfState {
  const hole = HOLES[s.holes[at]], start = lie(hole, ...hole.start);
  return {
    ...go(s, 'load', since),
    at,
    cut: null,
    played: 0,
    ended: s.balls.map(() => null),
    ready: s.balls.map((_, i) => s.solo && i === COMPUTER),
    balls: s.balls.map((b) => ({ ...b, at: start, shot: null, place: null, strokes: 0 })),
  };
}

function hit(s: GolfState, seat: Seat, push: Push, t: number): GolfState {
  const { at: from, strokes } = s.balls[seat], { ms, end, in: done, lost } = roll(HOLES[s.holes[s.at]], typeOf(FEELS, s.type), from, push, t);
  return put(s, seat, { at: end, shot: { from, push, t, ms, in: done, lost }, strokes: strokes + 1 });
}

function computer(s: GolfState, t: number): GolfState {
  const push = wobble(aim(HOLES[s.holes[s.at]], typeOf(FEELS, s.type), s.balls[COMPUTER].at, t));
  const next = hit(s, COMPUTER, push, t);
  return { ...next, think: free(next.balls[COMPUTER]) + thinking() };
}

function score(s: GolfState, since: number): GolfState {
  // A shot dated back can fall in before someone else was done.
  const end = Math.max(s.played + since - s.since, ...s.ended.map((t, i) => (s.balls[i].gone ? 0 : (t ?? 0))));
  const scores = s.balls.map((b, i) => (b.gone ? 0 : s.scores[i] + (b.place === null ? STROKES : b.strokes)));
  const times = s.balls.map((b, i) => (b.gone ? 0 : s.times[i] + (b.place === null ? end : s.ended[i]!)));
  // They show once every ball lies still, which may be after the 60 seconds.
  return go({ ...s, scores, times }, 'score', Math.max(since, ...s.balls.map((b) => (b.gone ? 0 : s.since + free(b)))));
}

/** Goes on when nobody has to be waited for. */
function settle(s: GolfState, since: number): GolfState {
  if (s.phase === 'load' && s.balls.every((b, i) => b.gone || s.ready[i])) return go(s, 'count', since);
  if (s.phase === 'play' && s.balls.every((b, i) => b.gone || s.ended[i] !== null)) return score(s, since);
  return s;
}

/** The last shot of this player is over. */
function end(s: GolfState, seat: Seat, t: number): GolfState {
  const place = s.balls[seat].shot!.in ? s.balls.filter((b) => b.place !== null).length + 1 : null;
  return settle({ ...put(s, seat, { place }), ended: s.ended.with(seat, s.played + t), cut: s.cut ?? t + LAST_MS }, s.since + t);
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
  if (s.phase === 'score') return at(SCORE_MS, 'score', (since) => (s.at + 1 < s.holes.length ? tee(s, s.at + 1, since) : go(s, 'done', since)));
  if (s.phase === 'done') return null;
  // In this order, so a ball that falls as the 60 seconds end still counts.
  const events = ending(s).map(({ seat, t }) => at(t, `end ${seat}`, () => end(s, seat, t)));
  if (s.cut !== null) events.push(at(s.cut, 'cut', (since) => score(s, since)));
  const bot = s.solo ? s.balls[COMPUTER] : null;
  if (bot && !bot.gone && bot.place === null && !bot.shot?.in && bot.strokes < STROKES) events.push(at(s.think, 'computer', () => computer(s, s.think)));
  return events.length ? events.reduce((a, b) => (b.time < a.time ? b : a)) : null;
}

function shoot(s: GolfState, seat: Seat, { hole, push, t }: Record<string, unknown>): GolfState | null {
  const ball = s.balls[seat], now = Date.now() - s.since;
  if (s.phase !== 'play' || hole !== s.at || ball.place !== null || ball.shot?.in || ball.strokes >= STROKES || now < free(ball)) return null;
  if (!Array.isArray(push) || push.length !== 2 || !push.every(Number.isFinite) || !Number.isFinite(t)) return null;
  const [x, z] = push as Push, force = Math.sqrt(x * x + z * z);
  if (!(force >= SOFTEST && force <= 1 + 1e-9)) return null;
  const when = Math.max(Math.min(t as number, now), now - LATE_MS, free(ball), 0);
  return s.cut !== null && when >= s.cut ? null : hit(s, seat, [x, z], when);
}

/** Enough long ones, and the rest can be any. */
function draw(type: string | undefined) {
  const { holes, long } = typeOf(TYPES, type), all = shuffle(Object.keys(HOLES)), sure = all.filter((key) => HOLES[key].long).slice(0, long);
  return shuffle([...new Set([...sure, ...all])].slice(0, holes));
}

export const minigolf: Game<GolfState> = {
  types: TYPES,
  start(_first, solo, _countries, type, players = 2) {
    const balls: GolfBall[] = Array.from({ length: players }, () => ({ at: [0, 0, 0], shot: null, place: null, gone: false, strokes: 0 }));
    return tee({ type, solo, holes: draw(type), at: 0, phase: 'load', run: 0, since: 0, ready: [], balls, scores: Array(players).fill(0), times: Array(players).fill(0), played: 0, ended: [], cut: null, think: 0 }, 0, Date.now());
  },
  turn: () => null,
  move(s, seat, move) {
    if (!s.balls[seat] || s.balls[seat].gone || typeof move !== 'object' || move === null) return null;
    const m = move as Record<string, unknown>;
    if (!('ready' in m)) return shoot(s, seat, m);
    if (s.phase !== 'load' || m.ready !== s.at || s.ready[seat]) return null;
    return settle({ ...s, ready: s.ready.map((r, i) => r || i === seat) }, Date.now());
  },
  leave(s, seat, stopped) {
    // A race that is over keeps its result.
    if (s.phase === 'done' || !s.balls[seat] || s.balls[seat].gone) return s;
    const next = { ...put(s, seat, { gone: true }), scores: s.scores.with(seat, 0), times: s.times.with(seat, 0) };
    return playersIn(next) < 2 ? go(next, 'done', Date.now()) : settle(next, stopped ?? Date.now());
  },
  resume(s, stopped) {
    if (s.phase === 'done') return s;
    // The scores wait for a ball that still rolls to the cup, also when this is another stop on its way.
    if (s.phase === 'score') return go(s, 'score', Math.max(Date.now(), s.since));
    if (s.phase !== 'play') return go(s, s.phase, Date.now());
    const { cut, ended, played } = s, now = Date.now() - s.since;
    // Without `stopped`: up to the last shot or fall.
    const more = stopped === null ? Math.max(...s.balls.map((b, i) => Math.max(b.shot?.t ?? 0, (ended[i] ?? 0) - played))) : stopped - s.since;
    // shortcut: whether a ball that missed still rolls is judged now and not at `stopped`, so after a long stop it stays where it went. Judge it at `stopped` when that feels unfair. One that still rolls, or would fall in after the 60 seconds, goes back and costs nothing.
    s = { ...s, balls: s.balls.map((b) => (b.shot && b.place === null && (b.shot.in ? cut !== null && free(b) > cut : now < b.shot.t + b.shot.ms) ? { ...b, at: b.shot.from, shot: null, strokes: b.strokes - 1 } : b)) };
    // Nobody hits during a stop, so a ball on its way into the cup was hit before it and counts. A tenth stroke that misses ends with the 60 seconds at the latest.
    for (const { seat, t } of ending(s).sort((a, b) => a.t - b.t)) s = end(s, seat, Math.min(t, s.cut ?? t));
    if (s.phase !== 'play') return { ...s, since: Math.max(Date.now(), s.since) };
    return go({ ...s, balls: s.balls.map((b) => ({ ...b, shot: null })), played: played + Math.max(0, more), cut: s.cut === null ? null : LAST_MS }, 'count', Date.now());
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
      // A race saved before strokes counted has no times, and must fail here to be forgotten.
      ties: [...s.times],
      fewest: true,
    };
  },
  result(s) {
    if (s.phase !== 'done') return null;
    const [first, second] = ranking(s.balls.map((b) => ({ name: '', presence: b.gone ? 'gone' : 'here' })), { scores: s.scores, ties: s.times, fewest: true });
    return second?.place === 1 ? 'draw' : first.seat;
  },
  timer(s, away) {
    const here = s.phase === 'load' && away ? s.ready.filter((_, i) => !s.balls[i].gone && !away.has(i)) : [];
    if (here.length && !here.includes(false)) return { key: `${s.at} ${s.run} complete`, ms: 0, next: () => go(s, 'count', Date.now()) };
    const next = soonest(s);
    return next && { key: `${s.at} ${s.run} ${next.name} ${next.time}`, ms: Math.max(0, s.since + next.time - Date.now()), next: next.apply };
  },
};
