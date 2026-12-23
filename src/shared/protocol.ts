export type Seat = 0 | 1;
export type GameId = 'oxo' | 'uno' | 'vier' | 'vlaggen';
export const GAMES: Record<GameId, string> = { oxo: 'OXO', uno: 'Uno', vier: '4 op een rij', vlaggen: 'Vlaggen raden' };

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

export interface FlagsView {
  phase: 'ask' | 'reveal' | 'done';
  number: number;
  total: number;
  flag: string;
  options: string[];
  mine: number | null;
  /** Only filled while the answer is revealed. */
  theirs: number | null;
  answer: number | null;
  answered: [boolean, boolean];
  log: [boolean[], boolean[]];
}

export interface Snapshot {
  me: { id: string; name: string };
  players: { id: string; name: string; status: 'online' | 'playing' | 'offline' }[];
  invite: { dir: 'in' | 'out'; game: GameId; name: string } | null;
  room: {
    id: string;
    game: GameId;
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
  | { t: 'solo'; game: GameId }
  | { t: 'invite'; game: GameId; to: string }
  | { t: 'cancel' }
  | { t: 'answer'; yes: boolean }
  | { t: 'move'; move: unknown }
  | { t: 'again' }
  | { t: 'leave' }
  | { t: 'pong' };
