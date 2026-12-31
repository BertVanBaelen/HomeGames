import { games } from './games/index.ts';
import { CLASSIC, type Result } from './games/types.ts';
import { WITH_REGION, type Choice, type FlagsView, type MapView, type Room, type ToServer } from './protocol.ts';
import { REGIONS } from './regions.ts';

/** How long the computer thinks. */
const BOT_MS = 1_000;

/** A game against the computer, or a quiz alone. It lives on the device, so it needs no connection. */
export interface Solo extends Choice {
  id: string;
  state: any;
  round: number;
  wins: number[];
  /** `Date.now()` when everything stood still, for as long as it does. */
  stopped?: number;
}

const deal = ({ game, region, type }: Choice, round: number) => games[game].start(round % 2 === 0 ? 1 : 0, true, region ? REGIONS[region] : undefined, type);
const outcome = (solo: Pick<Solo, 'game' | 'state'>): Result | null => games[solo.game].result(solo.state);

export function startSolo({ game, region, type }: Choice): Solo {
  const choice = { game, region: WITH_REGION.includes(game) ? region : null, type };
  return { id: crypto.randomUUID(), ...choice, state: deal(choice, 1), round: 1, wins: [0, 0] };
}

/** Nothing changes after an illegal move, which has no state. */
function become(solo: Solo, state: any): Solo {
  if (state === null) return solo;
  const result = outcome({ game: solo.game, state }), wins: Solo['wins'] = [...solo.wins];
  if (result === 0 || result === 1) wins[result]++;
  return { ...solo, state, wins };
}

/** The game after a button; null after leaving. */
export function playSolo(solo: Solo, msg: ToServer): Solo | null {
  if (msg.t === 'leave') return null;
  if (msg.t === 'move') return become(solo, games[solo.game].move(solo.state, 0, msg.move));
  if (msg.t !== 'again' || outcome(solo) === null) return solo;
  const round = solo.round + 1;
  return { ...solo, round, state: deal(solo, round) };
}

/** What happens next by itself: the computer's move, or the next question. */
export function nextSolo(solo: Solo): { ms: number; next: () => Solo } | null {
  const rules = games[solo.game], { state } = solo;
  const next = rules.timer?.(state) ?? (rules.turn(state) === 1 ? { ms: BOT_MS, next: () => rules.move(state, 1, rules.bot!(state)) } : null);
  return next && { ms: next.ms, next: () => become(solo, next.next()) };
}

/** The same picture of the game that the server sends when you play together. */
export function soloRoom(solo: Solo): Room {
  // A game saved before there were versions has no type.
  const { id, game, region, type = CLASSIC, state, round, wins } = solo, result = outcome(solo), rules = games[game];
  const view = rules.view(state, 0) as Partial<FlagsView & MapView>, clock = rules.timer?.(state);
  const pictures = [view.flag, ...(view.flags ?? [])].flatMap((flag) => (flag && rules.flag!(state, flag) ? [[flag, rules.flag!(state, flag)]] : []));
  return {
    id, game, region, type, round, wins,
    seat: 0,
    opponent: null,
    group: null,
    result: typeof result !== 'number' ? result : result === 0 ? 'win' : 'lose',
    again: [false, false],
    timer: clock ? { left: clock.ms, total: clock.ms } : null,
    view: rules.flag ? { ...view, codes: Object.fromEntries(pictures) } : view,
  };
}

/** The game while everything stands still. Only a game with a clock of its own notices. */
export const stopSolo = (solo: Solo, stopped = Date.now()): Solo => (games[solo.game].resume ? { ...solo, stopped } : solo);
/** The game after everything stood still, for example because the page was closed. */
export function resumeSolo(solo: Solo): Solo {
  const { resume } = games[solo.game], { stopped = null, ...rest } = solo;
  return resume ? { ...rest, state: resume(solo.state, stopped) } : solo;
}

/** A saved game, or null when it is not one we can continue. */
export function readSolo(text: string | null): Solo | null {
  try {
    const solo: Solo = JSON.parse(text ?? 'null');
    soloRoom(solo);
    nextSolo(solo);
    return solo;
  } catch {
    return null;
  }
}
