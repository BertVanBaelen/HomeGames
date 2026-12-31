import type { Change } from './changes.ts';
import type { Push, Spot } from './games/golf/ball.ts';

/** A place in a game, counted from 0. Whoever starts a game together has the first one. */
export type Seat = number;
export type GameId = 'oxo' | 'uno' | 'vier' | 'zeeslag' | 'minigolf' | 'vlaggen' | 'landen';
export const GAMES: Record<GameId, string> = { oxo: 'OXO', uno: 'Uno', vier: '4 op een rij', zeeslag: 'Zeeslag', minigolf: 'Minigolf', vlaggen: 'Vlaggen raden', landen: 'Landen raden' };
/** Games where you choose which part of the world the countries come from. */
export const WITH_REGION: readonly GameId[] = ['vlaggen', 'landen'];
/** Games for more than two. The others are always for two. */
export const WITH_GROUP: readonly GameId[] = ['uno', 'minigolf', 'vlaggen', 'landen'];

/** What someone picks before a game starts. */
export interface Choice {
  game: GameId;
  /** Null for games that have nothing to do with countries. */
  region: string | null;
  /** The version, one of the `types` of the game. */
  type: string;
}

/** How many minutes ahead a game can be planned. */
export const DELAYS = [5, 15, 30, 60] as const;
export type PlanState = 'open' | 'accepted' | 'declined' | 'cancelled' | 'unanswered';
/** What a notification is about. The device writes the text, so the hour is its own. */
export interface PushMessage {
  kind: 'invite' | 'accepted' | 'declined' | 'unanswered' | 'reminder' | 'cancelled';
  plan: string;
  /** The other player. */
  name: string;
  /** The game, with version and region when they are not the usual ones. */
  title: string;
  at: number;
}

/** An invite for later, as one of the two sees it. */
export interface PlanView extends Choice {
  id: string;
  dir: 'in' | 'out';
  /** The other player. */
  name: string;
  at: number;
  state: PlanState;
  /** Why it cannot start now: I am playing, the other is not here, or the other is playing. */
  blocked: 'self' | 'away' | 'busy' | null;
}

export interface GridView {
  type?: string;
  board: (Seat | null)[];
  turn: Seat | null;
  /** The cells in the order they were taken. */
  order: number[];
  width: number;
  line: number[] | null;
  /** The mark that disappears with the next move. */
  fading: number | null;
}

export type Colour = 'rood' | 'geel' | 'groen' | 'blauw';
export type CardValue = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'skip' | 'reverse' | '+2' | 'wild' | '+4';
export interface Card {
  id: number;
  colour: Colour | null;
  value: CardValue;
}
export interface UnoView {
  hand: (Card & { ok: boolean })[];
  /** How many cards everyone has left, by seat. */
  scores: number[];
  /** Who played their last card, the first one first. */
  out: Seat[];
  /** 1 while the turns go to the next seat, -1 after turning around. */
  dir: 1 | -1;
  top: Card;
  colour: Colour;
  /** The colours in this version. */
  colours: Colour[];
  turn: Seat | null;
  /** Three are out, and the first seat chooses whether the others go on. Until then nobody has the turn. */
  paused: boolean;
  /** True after drawing a playable card: play that card or pass. */
  drawn: boolean;
  /** `late` is a card for who waited too long. */
  event: { seat: Seat; kind: 'draw' | 'skip' | 'reverse' | 'late'; n: number } | null;
}

/** The sea of one player, as far as the one who looks may see it. */
export interface Sea {
  /** The cells of every visible ship: your own, and those of the other one that sank. */
  ships: number[][];
  /** The shots at this sea, the last one at the end. `near` is how many cells around a miss have a ship, if this version tells. */
  shots: { at: number; hit: boolean; near?: number }[];
  /** How long the ships are that did not sink yet. */
  afloat: number[];
}
export interface SeaView {
  /** How many cells wide and high both seas are. */
  size: number;
  ready: [boolean, boolean];
  /** Null while someone is still getting ready. */
  turn: Seat | null;
  /** How many shots are left in this turn. */
  left: number;
  /** Who shot last. */
  last: Seat | null;
  mine: Sea;
  theirs: Sea;
}

export interface QuizView<Pick> {
  phase: 'ask' | 'reveal' | 'done';
  number: number;
  total: number;
  mine: Pick | null;
  /** Only filled while the answer is revealed, and only with two. */
  theirs: Pick | null;
  /** How many players chose each answer. Only filled while it is revealed, and only in a group. */
  counts: Record<string, number> | null;
  answer: Pick | null;
  /** Who has answered, by seat. */
  answered: boolean[];
  /** Which of your own answers were right. */
  log: boolean[];
  /** How many answers everyone had right, by seat. */
  scores: number[];
  /** In which part of the world the country lies, for who wants a tip. */
  area: string | null;
  /** Pictures by their random name, only when playing alone: they are then on the device. */
  codes?: Record<string, string>;
}
/** An answer is the place of the country in the options. */
export interface FlagsView extends QuizView<number> {
  flag: string;
  options: string[];
  /** When choosing a flag: the four pictures, and the country to choose. The options stay empty until the answer. */
  flags?: string[];
  name?: string;
}
/** An answer is a country code. */
export interface MapView extends QuizView<string> {
  /** The country to find, or its capital. Empty as long as only the flag may be known. */
  name: string;
  flag?: string;
  /** What the countries in the answers are called; empty until they are revealed. */
  names: Record<string, string>;
}

export interface GolfBall {
  at: Spot; // where it lies, or will lie once the shot is over
  /** The last shot. `t` is when, in ms since play began. */
  shot: { from: Spot; push: Push; t: number; ms: number; in: boolean; lost: boolean } | null;
  place: number | null; // 1 for who was first in this hole
  gone: boolean;
  /** In this hole, with the one that rolls. */
  strokes: number;
}
export interface GolfView {
  phase: 'load' | 'count' | 'play' | 'score' | 'done';
  /** Goes up every time the clock starts again. */
  run: number;
  hole: string;
  number: number;
  total: number;
  /** How long this phase already lasts. */
  ms: number;
  /** Of the 60 seconds. */
  left: number | null;
  balls: GolfBall[];
  /** Strokes by seat of the holes that are over, 0 for who left. */
  scores: number[];
  /** By seat, for equal strokes: how many ms those holes took. */
  ties: number[];
  /** Tells the ranking that the lowest score wins. */
  fewest: true;
}

export type Presence = 'online' | 'playing' | 'offline';
export interface Snapshot {
  me: { id: string; name: string };
  /** True without an account. */
  guest: boolean;
  /** Everyone you can invite. Empty for a guest. Who `visits` came with your code. */
  players: { id: string; name: string; status: Presence; guest: boolean; visits: boolean; push: boolean }[];
  plans: PlanView[];
  /** The code you share with guests. */
  code: string | null;
  /** For who came with a code, which a guest always did: the player who shared it. */
  host: { name: string; status: Presence } | null;
  invite: Invite | null;
  room: Room | null;
}

export interface Invite extends Choice {
  dir: 'in' | 'out';
  /** Who asks you, or who you ask. */
  name: string;
  /** How many more are asked. */
  others: number;
  /** Everyone in a group, with who asks first; `joins` is null while someone thinks. Only for who asks and who said yes. */
  people: { name: string; joins: boolean | null; me: boolean }[] | null;
}

/** Someone in a group. Whoever is `gone` does not come back in this game. */
export interface Member {
  name: string;
  presence: 'here' | 'away' | 'gone';
}

export interface Room extends Choice {
  id: string;
  seat: Seat;
  /** The other one when playing with two. */
  opponent: { name: string; away: boolean } | null;
  /** Everyone by seat, when more than two play. The first one decides about another game. */
  group: Member[] | null;
  wins: number[];
  round: number;
  result: 'win' | 'lose' | 'draw' | 'done' | null;
  again: boolean[];
  timer: { left: number; total: number } | null;
  view: unknown;
}

export interface Notice {
  t: 'notice';
  text: string;
  /** Good to know, but nothing you were doing has to stop for it. */
  info?: true;
}
/** After `bye` a guest is no longer welcome. A `change` is what differs from what this device already has. */
export type ToClient = ({ t: 'state' } & Snapshot) | { t: 'change'; change: Change } | Notice | { t: 'bye' } | { t: 'ping' };
export type ToServer =
  /** Whether this device plays a game alone. */
  | { t: 'busy'; busy: boolean }
  | ({ t: 'invite'; to: string | string[] } & Choice)
  /** Starts with everyone who said yes so far. */
  | { t: 'start' }
  | { t: 'cancel' }
  | { t: 'share' }
  | { t: 'unshare' }
  /** Back to your own lobby, for someone with an account who came with a code. */
  | { t: 'home' }
  | { t: 'answer'; yes: boolean }
  | ({ t: 'plan'; to: string; in: number } & Choice)
  | { t: 'plan-answer'; plan: string; yes: boolean }
  | { t: 'plan-cancel' | 'plan-dismiss' | 'plan-start'; plan: string }
  | { t: 'move'; move: unknown }
  | { t: 'again' }
  | { t: 'leave' }
  | { t: 'pong' };
