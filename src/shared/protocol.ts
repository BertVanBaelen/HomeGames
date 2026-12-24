export type Seat = 0 | 1;
export type GameId = 'oxo' | 'uno' | 'vier' | 'vlaggen' | 'landen';
export const GAMES: Record<GameId, string> = { oxo: 'OXO', uno: 'Uno', vier: '4 op een rij', vlaggen: 'Vlaggen raden', landen: 'Landen raden' };
/** Games where you choose which part of the world the countries come from. */
export const WITH_REGION: readonly GameId[] = ['vlaggen', 'landen'];

export interface GridView {
  board: (Seat | null)[];
  turn: Seat | null;
  line: number[] | null;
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
  turn: Seat | null;
  /** True after drawing a playable card: play that card or pass. */
  drawn: boolean;
  event: { seat: Seat; kind: 'draw' | 'skip'; n: number } | null;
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
}
/** An answer is the place of the country in the options. */
export interface FlagsView extends QuizView<number> {
  flag: string;
  /** The country, only when playing alone: the picture is then on the device. */
  code?: string;
  options: string[];
}
/** An answer is a country code. */
export interface MapView extends QuizView<string> {
  /** The country to find. */
  name: string;
  /** What the countries in the answers are called; empty until they are revealed. */
  names: Record<string, string>;
}

export type Presence = 'online' | 'playing' | 'offline';
export interface Snapshot {
  me: { id: string; name: string };
  /** Everyone you can invite. Empty for a guest. */
  players: { id: string; name: string; status: Presence; guest: boolean }[];
  /** The code you share with guests. */
  code: string | null;
  /** Only for a guest: the player who shared the code. */
  host: { name: string; status: Presence } | null;
  invite: { dir: 'in' | 'out'; game: GameId; region: string | null; name: string } | null;
  room: {
    id: string;
    game: GameId;
    region: string | null;
    seat: Seat;
    /** Null when playing alone. */
    opponent: { name: string; away: boolean } | null;
    wins: [number, number];
    round: number;
    result: 'win' | 'lose' | 'draw' | 'done' | null;
    again: [boolean, boolean];
    timer: { left: number; total: number } | null;
    view: unknown;
  } | null;
}

export type Room = NonNullable<Snapshot['room']>;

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
  | { t: 'invite'; game: GameId; region?: string; to: string }
  | { t: 'cancel' }
  | { t: 'share' }
  | { t: 'unshare' }
  | { t: 'answer'; yes: boolean }
  | { t: 'move'; move: unknown }
  | { t: 'again' }
  | { t: 'leave' }
  | { t: 'pong' };
