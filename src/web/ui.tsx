import confetti from 'canvas-confetti';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, type ReactNode } from 'react';
import { games } from '../shared/games/index.ts';
import { CLASSIC, typeOf } from '../shared/games/types.ts';
import { GAMES, WITH_REGION, type Choice, type Room, type Seat, type Snapshot } from '../shared/protocol.ts';
import { WORLD } from '../shared/regions.ts';
import type { Send } from './server.ts';
import type { Settings } from './settings.tsx';

/** The default one draws in a worker made from a blob, which our security rules block. */
const party = confetti.create(undefined, { resize: true, disableForReducedMotion: true });

export interface BoardProps<V> {
  room: Room;
  view: V;
  send: Send;
  settings: Settings;
}
export const STATUS = { online: 'Online', playing: 'Speelt', offline: 'Niet online' };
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

/** For a file that comes later. The add-on was updated while this page was open, or there was no connection for a moment. */
export const NotLoaded = ({ text }: { text: string }) => (
  <div role="alert" className="m-auto text-center text-xl">
    <p className="mb-4">{text}</p>
    <button type="button" className="btn btn-primary push btn-xl border-0" onClick={() => location.reload()}>Opnieuw proberen</button>
  </div>
);

export function Modal({ open, label, onClose, children }: { open: boolean; label: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  return (
    <dialog ref={dialog} className="modal modal-bottom sm:modal-middle" aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="modal-box flex flex-col gap-3 text-base-content">{children}</div>
      <button type="button" className="modal-backdrop" aria-label="Sluiten" onClick={onClose} />
    </dialog>
  );
}

/** What is special about a game: part of the world and version, when they are not the usual ones. */
export const special = ({ game, region, type }: Choice) => [region !== WORLD && region, type !== CLASSIC && typeOf(games[game].types, type).name].filter(Boolean).join(', ');
const title = (choice: Choice) => GAMES[choice.game] + (special(choice) && ` (${special(choice)})`);
/** The question of someone who wants to play with you. */
export function Invited({ invite, send }: { invite: Snapshot['invite']; send: Send }) {
  return (
    <AnimatePresence>
      {invite?.dir === 'in' && (
        <motion.section role="alert" initial={{ y: 120, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 120, opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 20 }} className="sticky bottom-4 mx-auto mt-auto flex w-full max-w-md flex-col gap-4 rounded-box bg-base-100 p-5 shadow-xl">
          <div className="flex items-center gap-3 text-lg">
            <motion.span animate={{ rotate: [0, -12, 12, 0] }} transition={{ repeat: Infinity, duration: 1.2, repeatDelay: 0.8 }}><Avatar name={invite.name} /></motion.span>
            {invite.name} daagt je uit voor {title(invite)}
          </div>
          {invite.type !== CLASSIC && <p>{typeOf(games[invite.game].types, invite.type).about}</p>}
          <div className="flex gap-3">
            <button type="button" className="btn btn-secondary btn-lg flex-1" onClick={() => send({ t: 'answer', yes: true })}>Speel mee</button>
            <button type="button" className="btn btn-lg flex-1 bg-base-100" onClick={() => send({ t: 'answer', yes: false })}>Nu niet</button>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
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
