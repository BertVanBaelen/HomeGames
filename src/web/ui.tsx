import confetti from 'canvas-confetti';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { games, title } from '../shared/games/index.ts';
import { CLASSIC, typeOf } from '../shared/games/types.ts';
import { WITH_REGION, type GameId, type Room, type Seat, type Snapshot } from '../shared/protocol.ts';
import type { Send } from './server.ts';
import type { Settings } from './settings.tsx';

/** The default one draws in a worker made from a blob, which our security rules block. */
const party = confetti.create(undefined, { resize: true, disableForReducedMotion: true });
export const celebrate = () => void party({ particleCount: 140, spread: 100, origin: { y: 0.6 }, colors: ['#ffc831', '#ff6b5e', '#7cd4b4', '#8fb3ff', '#ffffff'] });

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
export const nameOf = (room: Room, seat: Seat) => (seat === room.seat ? 'Jij' : (room.group?.[seat].name ?? opponentName(room)));

const AVATARS = ['#ff6b5e', '#7cd4b4', '#8fb3ff', '#ffc831', '#e59bff', '#ffa24c'];
export function Avatar({ name, size = 48 }: { name: string; size?: number }) {
  const n = [...name].reduce((sum, c) => sum + c.codePointAt(0)!, 0);
  return (
    <span aria-hidden="true" className="font-display inline-flex shrink-0 items-center justify-center rounded-full font-bold text-base-content" style={{ width: size, height: size, fontSize: size * 0.42, background: AVATARS[n % AVATARS.length] }}>
      {[...name].slice(0, 2).join('')}
    </span>
  );
}

/** For whoever is winning. */
export const Crown = ({ size = 24 }: { size?: number }) => (
  <svg aria-hidden="true" width={size} height={size * 0.84} viewBox="0 0 24 20" className="shrink-0"><path d="M2.5 5.5 L7.5 10 L12 2.5 L16.5 10 L21.5 5.5 L19.5 18 H4.5Z" fill="#ffc831" stroke="#1b1f3b" strokeWidth="2" strokeLinejoin="round" /></svg>
);

/** The large button of a game. Yellow would not show on the yellow of Uno. */
export const GameButton = ({ game, ...button }: { game: GameId } & ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" className={`btn push btn-xl w-full max-w-sm border-0 ${game === 'uno' ? 'btn-secondary' : 'btn-primary'}`} style={game === 'uno' ? ({ '--shade': '#000000' } as object) : undefined} {...button} />
);

/** Runs down while there is a time limit: when playing together or against the clock. */
export function TimeBar({ room, running }: { room: Room; running: boolean }) {
  // The server only sends the time that is left when the clock starts again, so the bar runs on from there.
  const arrived = useMemo(() => performance.now(), [room.timer]);
  if (!room.opponent && !room.group && room.type !== 'snel') return null;
  return (
    <div className="h-3 shrink-0 overflow-hidden rounded-full" role="presentation">
      {running && room.timer && (
        <motion.div key={arrived} className={`h-full rounded-full ${room.game === 'uno' ? 'bg-neutral' : 'bg-primary'}`} initial={{ width: `${(room.timer.left / room.timer.total) * 100}%` }} animate={{ width: '0%' }} transition={{ duration: room.timer.left / 1000, ease: 'linear' }} />
      )}
    </div>
  );
}

/** A small round button with only a drawing. */
export const IconButton = ({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) => (
  <button type="button" aria-label={label} title={label} className="btn btn-circle size-11 shrink-0 border-0 bg-base-100" onClick={onClick}>
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
  </button>
);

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

export const Bar = ({ children }: { children: ReactNode }) => <p role="status" className="rounded-3xl bg-neutral px-4 py-3 text-center text-neutral-content">{children}</p>;
export const Lost = () => <Bar>Verbinding kwijt, ik probeer opnieuw</Bar>;

/** The question of someone who wants to play with you. */
export function Invited({ invite, send }: { invite: Snapshot['invite']; send: Send }) {
  return (
    <AnimatePresence>
      {invite?.dir === 'in' && (
        <motion.section role="alert" initial={{ y: 120, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 120, opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 20 }} className="sticky bottom-4 mx-auto mt-auto flex w-full max-w-md flex-col gap-4 rounded-box bg-base-100 p-5 shadow-xl">
          <div className="flex items-center gap-3 text-lg">
            <motion.span animate={{ rotate: [0, -12, 12, 0] }} transition={{ repeat: Infinity, duration: 1.2, repeatDelay: 0.8 }}><Avatar name={invite.name} /></motion.span>
            {invite.others ? `${invite.name} vraagt jou en ${invite.others === 1 ? 'nog iemand' : `${invite.others} anderen`} voor ${title(invite)}` : `${invite.name} daagt je uit voor ${title(invite)}`}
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

/** The two players on top of a game, with a crown for who leads, which with `fewest` is the lowest score; the one whose turn it is lights up. */
export function Scores({ room, me, score = room.wins, fewest = false, turn = null, marks }: { room: Room; me: string; score?: number[]; fewest?: boolean; turn?: Seat | null; marks?: [ReactNode, ReactNode] }) {
  const them = otherSeat(room.seat), two = room.opponent !== null || !WITH_REGION.includes(room.game), computer = room.opponent?.name ?? 'Computer';
  const lead = (score[room.seat] - score[them]) * (fewest ? -1 : 1), ahead = lead > 0 ? room.seat : them;
  const card = (seat: Seat, name: string, leads: boolean) => (
    <div className={`relative flex min-w-0 flex-1 items-center gap-3 rounded-3xl px-4 py-3 max-sm:gap-2 max-sm:px-3 short:py-2 transition-colors duration-300 ${turn === null || turn === seat ? 'bg-base-100 text-base-content' : 'bg-(--gd) text-white'}`}>
      {marks?.[seat]}
      <span className="min-w-0 flex-1 truncate text-lg font-extrabold max-sm:text-base">{name}</span>
      <motion.span key={score[seat]} initial={{ scale: 1.8 }} animate={{ scale: 1 }} className="font-display text-3xl font-bold">
        {score[seat]}
      </motion.span>
      {leads && <motion.span initial={{ scale: 0, rotate: 14 }} animate={{ scale: 1, rotate: 14 }} transition={pop} className="absolute -top-4 -right-1"><Crown size={36} /></motion.span>}
    </div>
  );
  return (
    <div>
      <div className="flex gap-3">
        {card(room.seat, me, two && lead > 0)}
        {two && card(them, computer, lead < 0)}
      </div>
      {two && <p className="-mb-2 pt-1.5 text-center leading-tight short:-mb-2.5 short:pt-1 short:text-sm">{lead === 0 ? `Het staat ${score[0]}-${score[1]}` : `${lead > 0 ? 'Jij' : computer} staat voor met ${score[ahead]}-${score[otherSeat(ahead)]}`}</p>}
    </div>
  );
}

const RESULTS = { win: 'Gewonnen!', draw: 'Gelijkspel', done: 'Klaar!' };
/** What to do now, or how it ended with the button for another game. */
export function Status({ room, send, children, extra }: { room: Room; send: Send; children: ReactNode; extra?: ReactNode }) {
  const { result, opponent, seat, again } = room;
  useEffect(() => {
    if (result === 'win') celebrate();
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
            <GameButton game={room.game} onClick={() => send({ t: 'again' })}>Nog een keer</GameButton>
          </>
        ))}
    </div>
  );
}
