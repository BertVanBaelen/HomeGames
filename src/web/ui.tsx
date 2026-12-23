import confetti from 'canvas-confetti';
import { motion } from 'motion/react';
import { useEffect, type ReactNode } from 'react';
import { WITH_REGION, type Seat, type Snapshot } from '../shared/protocol.ts';
import type { Send } from './server.ts';

/** The default one draws in a worker made from a blob, which our security rules block. */
const party = confetti.create(undefined, { resize: true, disableForReducedMotion: true });

export type Room = NonNullable<Snapshot['room']>;
export interface BoardProps<V> {
  room: Room;
  view: V;
  send: Send;
}
export const pop = { type: 'spring', stiffness: 500, damping: 18 } as const;
export const otherSeat = (seat: Seat): Seat => (seat === 0 ? 1 : 0);
/** Who a mark or disc belongs to, for screen readers. */
export const owner = (room: Room, seat: Seat) => (seat === room.seat ? 'jij' : (room.opponent?.name ?? 'computer'));
export const opponentName = (room: Room) => room.opponent?.name ?? 'De computer';

const AVATARS = ['#ff6b5e', '#7cd4b4', '#8fb3ff', '#ffc831', '#e59bff', '#ffa24c'];
export function Avatar({ name, size = 48 }: { name: string; size?: number }) {
  const n = [...name].reduce((sum, c) => sum + c.codePointAt(0)!, 0);
  return (
    <span aria-hidden="true" className="font-display inline-flex shrink-0 items-center justify-center rounded-full font-bold text-base-content" style={{ width: size, height: size, fontSize: size / 2, background: AVATARS[n % AVATARS.length] }}>
      {[...name][0]?.toUpperCase()}
    </span>
  );
}

/** The two players on top of a game; the one whose turn it is lights up. */
export function Scores({ room, me, score = room.wins, turn = null, marks }: { room: Room; me: string; score?: [number, number]; turn?: Seat | null; marks?: [ReactNode, ReactNode] }) {
  const card = (seat: Seat, name: string) => (
    <div className={`flex min-w-0 flex-1 items-center gap-3 rounded-3xl px-4 py-3 max-sm:gap-2 max-sm:px-3 short:py-2 transition-colors duration-300 ${turn === null || turn === seat ? 'bg-base-100 text-base-content' : 'bg-(--gd) text-white'}`}>
      {marks?.[seat]}
      <span className="min-w-0 flex-1 truncate text-lg font-extrabold max-sm:text-base">{name}</span>
      <motion.span key={score[seat]} initial={{ scale: 1.8 }} animate={{ scale: 1 }} className="font-display text-3xl font-bold">
        {score[seat]}
      </motion.span>
    </div>
  );
  return (
    <div className="flex gap-3">
      {card(room.seat, me)}
      {(room.opponent || !WITH_REGION.includes(room.game)) && card(otherSeat(room.seat), room.opponent?.name ?? 'Computer')}
    </div>
  );
}

const RESULTS = { win: 'Gewonnen!', draw: 'Gelijkspel', done: 'Klaar!' };
/** What to do now, or how it ended with the button for another game. */
export function Status({ room, send, children, extra }: { room: Room; send: Send; children: ReactNode; extra?: ReactNode }) {
  const { result, opponent, seat, again } = room;
  useEffect(() => {
    if (result === 'win') void party({ particleCount: 140, spread: 100, origin: { y: 0.6 }, colors: ['#ffc831', '#ff6b5e', '#7cd4b4', '#8fb3ff', '#ffffff'] });
  }, [result]);
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <div role="status" className="font-display flex min-h-10 flex-col items-center justify-center text-3xl font-semibold">
        {result ? (
          <motion.span key={result} initial={{ scale: 0.3 }} animate={{ scale: 1 }} transition={pop}>
            {result === 'lose' ? `${opponentName(room)} wint` : RESULTS[result]}
          </motion.span>
        ) : (
          children
        )}
      </div>
      {extra}
      {result &&
        (again[seat] ? (
          <p className="text-lg">Wachten op {opponent?.name}</p>
        ) : (
          <>
            {again[otherSeat(seat)] && <p className="text-lg">{opponent?.name} wil nog een keer</p>}
            <button type="button" className={`btn push btn-xl w-full max-w-sm border-0 ${room.game === 'uno' ? 'btn-secondary' : 'btn-primary'}`} style={room.game === 'uno' ? ({ '--shade': '#000000' } as object) : undefined} onClick={() => send({ t: 'again' })}>
              Nog een keer
            </button>
          </>
        ))}
    </div>
  );
}
