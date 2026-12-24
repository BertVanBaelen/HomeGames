import { games } from './games/index.ts';
import type { Result } from './games/types.ts';
import { flagCode } from './games/vlaggen.ts';
import { WITH_REGION, type FlagsView, type GameId, type Room, type ToServer } from './protocol.ts';
import { REGIONS } from './regions.ts';

/** How long the computer thinks. */
const BOT_MS = 1_000;

/** A game against the computer, or a quiz alone. It lives on the device, so it needs no connection. */
export interface Solo {
  id: string;
  game: GameId;
  region: string | null;
  state: any;
  round: number;
  wins: [number, number];
}

const deal = (game: GameId, region: string | null, round: number) => games[game].start(round % 2 === 0 ? 1 : 0, true, region ? REGIONS[region] : undefined);
const outcome = (solo: Pick<Solo, 'game' | 'state'>): Result | null => games[solo.game].result(solo.state);

export function startSolo(game: GameId, chosen: string): Solo {
  const region = WITH_REGION.includes(game) ? chosen : null;
  return { id: crypto.randomUUID(), game, region, state: deal(game, region, 1), round: 1, wins: [0, 0] };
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
  return { ...solo, round, state: deal(solo.game, solo.region, round) };
}

/** What happens next by itself: the computer's move, or the next question. */
export function nextSolo(solo: Solo): { ms: number; next: () => Solo } | null {
  const rules = games[solo.game], { state } = solo;
  const next = rules.timer ? rules.timer(state) : rules.turn(state) === 1 ? { ms: BOT_MS, next: () => rules.move(state, 1, rules.bot!(state)) } : null;
  return next && { ms: next.ms, next: () => become(solo, next.next()) };
}

/** The same picture of the game that the server sends when you play together. */
export function soloRoom(solo: Solo): Room {
  const { id, game, region, state, round, wins } = solo, result = outcome(solo);
  const view = games[game].view(state, 0) as object;
  return {
    id, game, region, round, wins,
    seat: 0,
    opponent: null,
    result: result === 0 ? 'win' : result === 1 ? 'lose' : result,
    again: [false, false],
    timer: null,
    view: game === 'vlaggen' ? { ...view, code: flagCode(state, (view as FlagsView).flag) ?? undefined } : view,
  };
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
