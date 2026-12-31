// What this device knows of the race: what it heard last, its own clock, and a shot that nobody confirmed yet. It knows nothing about drawing or React.
import { togo } from '../../../shared/games/golf/aim.ts';
import { roll, type Push, type Spot } from '../../../shared/games/golf/ball.ts';
import { FEELS, HOLES } from '../../../shared/games/golf/holes.ts';
import { COUNT_MS, STROKES, WET_MS } from '../../../shared/games/minigolf.ts';
import { typeOf } from '../../../shared/games/types.ts';
import type { GolfBall, GolfView, Room, Seat } from '../../../shared/protocol.ts';
import { smooth } from './scenery.ts';

/** How long a shot rolls without an answer, and how long a ball drops into the cup. */
const ANSWER_MS = 1500, DROP_MS = 400;
/** How many new paths are worked out for one picture. Forty at once would hold up a phone. */
const NEW = 6;
type Shot = NonNullable<GolfBall['shot']>;
const alike = (a: Shot, b: Shot) => a.t === b.t && a.from.join() === b.from.join() && a.push.join() === b.push.join();

export interface Ball { spot: Spot; now: 'lies' | 'rolls' | 'wet' | 'in' }
/** What may be said and shown now: never where a ball ends before it is there. */
export interface Told {
  /** 3, 2, 1 while it counts down. */
  count: number | null;
  can: boolean;
  mine: Ball['now'];
  /** Yours in this hole, with a shot that nobody confirmed yet. */
  strokes: number;
  /** Seconds, once somebody is done. */
  left: number | null;
  scores: number[];
  ties: number[];
  fewest: true;
  /** The hole is over, and every ball lies still. */
  over: boolean;
  /** Who then had the fewest strokes in it, and of those who was in first. Null when nobody is in. */
  best: Seat | null;
}

export function createRace() {
  let room: Room, view: GolfView, hole = '', phase = '', counted: Pick<GolfView, 'scores' | 'ties'>;
  /** When this phase and when play began, on the clock of this page. Play is null when this page was not there. */
  let began = 0, play: number | null = null;
  /** When the 60 seconds end, counted from `began`. */
  let cut: number | null = null;
  /** `before` is when the last shot was that the server knew of. */
  let own: { ball: GolfBall; before: number | undefined; until: number } | null = null;
  /** Whose ball the camera follows. */
  let watched: Seat = 0;
  /** Every place of a shot, 120 per second. */
  const paths = new WeakMap<Shot, Spot[]>();
  let picture = 0, made = 0;

  function work(shot: Shot) {
    const { from, push, t } = shot, spots = [from], rolled = roll(HOLES[view.hole], typeOf(FEELS, room.type), from, push, t, (spot) => spots.push(spot));
    paths.set(shot, spots);
    return rolled;
  }
  /** Null while it has to wait for the next picture. Your own ball never waits, because it already rolls. */
  function path(shot: Shot, now: number) {
    if (!paths.has(shot)) {
      if (now !== picture) [picture, made] = [now, 0];
      if (++made > NEW && shot !== view.balls[room.seat].shot) return null;
      work(shot);
    }
    return paths.get(shot)!;
  }

  function last(seat: Seat, now: number) {
    if (own && now > own.until) own = null;
    return own && seat === room.seat ? own.ball : view.balls[seat];
  }
  /** How long ago this shot was. */
  const since = ({ t }: Shot, now: number) => Math.max(0, now - play! - t);
  function state(seat: Seat, now: number): Ball['now'] {
    const { shot, place } = last(seat, now);
    if (!shot || play === null) return place !== null || (view.phase === 'score' && shot?.in) ? 'in' : 'lies';
    const ms = since(shot, now) - shot.ms;
    if (ms < 0) return 'rolls';
    if (shot.lost && ms < WET_MS) return 'wet';
    return !shot.in ? 'lies' : ms < DROP_MS ? 'rolls' : 'in';
  }
  function ball(seat: Seat, now: number): Ball {
    const { at, shot } = last(seat, now), is = state(seat, now);
    if (!shot || is === 'lies' || is === 'in' || (shot.in && since(shot, now) >= shot.ms)) return { spot: at, now: is };
    const spots = path(shot, now);
    if (!spots) return { spot: shot.from, now: is };
    const step = since(shot, now) * 0.12, i = Math.floor(step), a = spots[i], b = spots[i + 1];
    return { spot: b ? [a[0] + (b[0] - a[0]) * (step - i), a[1] + (b[1] - a[1]) * (step - i), a[2] + (b[2] - a[2]) * (step - i)] : spots.at(-1)!, now: is };
  }

  /** Nothing left to do in this hole. */
  function done(seat: Seat, now: number) {
    const is = state(seat, now);
    return is === 'in' || (is === 'lies' && last(seat, now).strokes >= STROKES);
  }
  const can = (now: number) => state(room.seat, now) === 'lies' && !done(room.seat, now) && view.phase === 'play' && !own && !room.opponent?.away && (cut === null || now - began < cut);

  return {
    /** `arrived` is when this view came in: how long something already lasts is counted from there. */
    hear(next: Room, golf: GolfView, arrived: number) {
      const same = `${next.id} ${next.round} ${golf.number}`;
      // When the connection returns all shots come again as new objects, and a ball that rolls must not wait for its path.
      if (same === hole) golf.balls.forEach(({ shot }, seat) => {
        const old = (own && seat === room.seat ? own.ball : view.balls[seat]).shot, path = old && paths.get(old);
        if (shot && path && !paths.has(shot) && alike(old, shot)) paths.set(shot, path);
      });
      [room, view] = [next, golf];
      const now = `${same} ${view.run} ${view.phase}`, start = arrived - view.ms;
      if (same !== hole || view.phase === 'load' || view.phase === 'count') play = own = null;
      if (same !== hole) [counted, watched] = [view, room.seat];
      // Of all messages about a phase the fastest one is right.
      began = now === phase ? Math.min(began, start) : start;
      [hole, phase] = [same, now];
      if (view.phase === 'play') play = began;
      cut = view.left === null ? null : view.ms + view.left;
      if (own && view.balls[room.seat].shot?.t !== own.before) own = null;
    },
    /** How long the hole is being played, for the mill. It turns while counting down. */
    time: (now: number) => (play !== null ? now - play : view.phase === 'load' ? -COUNT_MS : view.phase === 'count' ? Math.min(0, now - began - COUNT_MS) : now - began),
    /** 1 while the camera looks from above, 0 behind the ball. */
    above: (now: number) => (view.phase === 'load' ? 1 : view.phase === 'count' ? 1 - smooth(COUNT_MS - 1000, COUNT_MS, now - began) : 0),
    ball,
    can,
    /** Your own ball, also when it is put back after you looked done, and once you are done the one nearest to the cup of who still plays, until that one is done or gone as well. When the hole is over it stays where it is. */
    follow(now: number) {
      const out = (seat: Seat) => view.balls[seat].gone || done(seat, now);
      if (view.phase === 'score' || view.phase === 'done') return watched;
      if (!out(room.seat)) watched = room.seat;
      if (!out(watched)) return watched;
      let least = Infinity;
      view.balls.forEach(({ place }, seat) => {
        const far = place !== null || out(seat) ? Infinity : togo(HOLES[view.hole], ball(seat, now).spot);
        if (far < least) [least, watched] = [far, seat];
      });
      return watched;
    },
    /** The move for the server, or null when it is not possible now. The ball rolls right away. */
    shoot(push: Push, now: number) {
      if (!can(now)) return null;
      const { at: from, shot: before } = view.balls[room.seat], t = now - began, shot: Shot = { from, push, t, ms: 0, in: false, lost: false }, { end, ...rolled } = work(shot);
      own = { ball: { at: end, shot: Object.assign(shot, rolled), place: null, gone: false, strokes: view.balls[room.seat].strokes + 1 }, before: before?.t, until: now + ANSWER_MS };
      return { hole: view.number - 1, push, t };
    },
    data: (now: number) => ({ hole: view.hole, phase: view.phase, ball: [0, 2].map((k) => ball(room.seat, now).spot[k]).join(), t: now - began, can: can(now) }),
    told(now: number): Told {
      const still = view.balls.every(({ gone }, seat) => gone || ['lies', 'in'].includes(state(seat, now)));
      // The end of the race tells everything itself.
      const over = view.phase === 'done' || (view.phase === 'score' && still);
      if (over || view.phase !== 'score') counted = view;
      const placed = over ? view.balls.flatMap(({ gone, place, strokes }, seat) => (gone || place === null ? [] : [{ seat, place, strokes }])) : [];
      return {
        count: view.phase === 'count' && !room.opponent?.away ? Math.max(1, Math.min(3, Math.ceil((COUNT_MS - (now - began)) / 1000))) : null,
        can: can(now),
        mine: state(room.seat, now),
        strokes: last(room.seat, now).strokes,
        left: cut !== null && view.balls.some((_, seat) => done(seat, now)) ? Math.max(0, Math.ceil((cut - (now - began)) / 1000)) : null,
        // Who left has none, also while a ball still rolls.
        scores: counted.scores.map((n, seat) => (view.balls[seat].gone ? 0 : n)),
        ties: counted.ties,
        fewest: true,
        over,
        best: placed.sort((a, b) => a.strokes - b.strokes || a.place - b.place)[0]?.seat ?? null,
      };
    },
  };
}
export type Race = ReturnType<typeof createRace>;
