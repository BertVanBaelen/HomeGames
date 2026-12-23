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
  options: string[];
}
/** An answer is a country code. */
export interface MapView extends QuizView<string> {
  /** The country to find. */
  name: string;
  /** What the countries in the answers are called; empty until they are revealed. */
  names: Record<string, string>;
}

export interface Snapshot {
  me: { id: string; name: string };
  players: { id: string; name: string; status: 'online' | 'playing' | 'offline' }[];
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

export type ToClient = ({ t: 'state' } & Snapshot) | { t: 'notice'; text: string } | { t: 'ping' };
export type ToServer =
  | { t: 'solo'; game: GameId; region?: string }
  | { t: 'invite'; game: GameId; region?: string; to: string }
  | { t: 'cancel' }
  | { t: 'answer'; yes: boolean }
  | { t: 'move'; move: unknown }
  | { t: 'again' }
  | { t: 'leave' }
  | { t: 'pong' };
