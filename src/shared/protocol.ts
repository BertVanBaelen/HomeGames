export type Seat = 0 | 1;
export type GameId = 'oxo' | 'uno' | 'vier' | 'zeeslag' | 'vlaggen' | 'landen';
export const GAMES: Record<GameId, string> = { oxo: 'OXO', uno: 'Uno', vier: '4 op een rij', zeeslag: 'Zeeslag', vlaggen: 'Vlaggen raden', landen: 'Landen raden' };
/** Games where you choose which part of the world the countries come from. */
export const WITH_REGION: readonly GameId[] = ['vlaggen', 'landen'];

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
  others: number;
  top: Card;
  colour: Colour;
  /** The colours in this version. */
  colours: Colour[];
  turn: Seat | null;
  /** True after drawing a playable card: play that card or pass. */
  drawn: boolean;
  event: { seat: Seat; kind: 'draw' | 'skip'; n: number } | null;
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
  /** Only filled while the answer is revealed. */
  theirs: Pick | null;
  answer: Pick | null;
  answered: [boolean, boolean];
  log: [boolean[], boolean[]];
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

export type Presence = 'online' | 'playing' | 'offline';
export interface Snapshot {
  me: { id: string; name: string };
  /** Everyone you can invite. Empty for a guest. */
  players: { id: string; name: string; status: Presence; guest: boolean; push: boolean }[];
  plans: PlanView[];
  /** The code you share with guests. */
  code: string | null;
  /** Only for a guest: the player who shared the code. */
  host: { name: string; status: Presence } | null;
  invite: (Choice & { dir: 'in' | 'out'; name: string }) | null;
  room: Room | null;
}

export interface Room extends Choice {
  id: string;
  seat: Seat;
  /** Null when playing alone. */
  opponent: { name: string; away: boolean } | null;
  wins: [number, number];
  round: number;
  result: 'win' | 'lose' | 'draw' | 'done' | null;
  again: [boolean, boolean];
  timer: { left: number; total: number } | null;
  view: unknown;
}

export interface Notice {
  t: 'notice';
  text: string;
  /** Good to know, but nothing you were doing has to stop for it. */
  info?: true;
}
/** After `bye` a guest is no longer welcome. */
export type ToClient = ({ t: 'state' } & Snapshot) | Notice | { t: 'bye' } | { t: 'ping' };
export type ToServer =
  /** Whether this device plays a game alone. */
  | { t: 'busy'; busy: boolean }
  | ({ t: 'invite'; to: string } & Choice)
  | { t: 'cancel' }
  | { t: 'share' }
  | { t: 'unshare' }
  | { t: 'answer'; yes: boolean }
  | ({ t: 'plan'; to: string; in: number } & Choice)
  | { t: 'plan-answer'; plan: string; yes: boolean }
  | { t: 'plan-cancel' | 'plan-dismiss' | 'plan-start'; plan: string }
  | { t: 'move'; move: unknown }
  | { t: 'again' }
  | { t: 'leave' }
  | { t: 'pong' };
