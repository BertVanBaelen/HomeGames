import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { Card, Colour, UnoView } from '../../shared/protocol.ts';
import { opponentName, pop, Scores, Status, type BoardProps } from '../ui.tsx';

const HEX: Record<Colour, string> = { rood: '#d92f38', geel: '#ffc831', groen: '#0f7a50', blauw: '#2457d6' };
const COLOURS = Object.keys(HEX) as Colour[];
const NAMES: Record<string, string> = { skip: 'sla een beurt over', reverse: 'keer om', wild: 'kies een kleur', '+4': 'kies een kleur, plus 4' };
const describe = (c: Card) => `${c.colour ?? ''} ${NAMES[c.value] ?? c.value}`.trim();
/** More cards than this go on another row, so every card stays easy to tap. */
const ROW = 7;

function Symbol({ value }: { value: Card['value'] }) {
  if (value === 'skip') return <svg viewBox="0 0 24 24" className="h-[1em] w-[1em]" fill="none" stroke="currentColor" strokeWidth="3.4"><circle cx="12" cy="12" r="9" /><path d="M6 18 L18 6" /></svg>;
  if (value === 'reverse') return <svg viewBox="0 0 24 24" className="h-[1em] w-[1em]" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9h14M14 4l5 5-5 5" transform="translate(0 -1)" /><path d="M20 16H6M10 21l-5-5 5-5" transform="translate(0 1)" /></svg>;
  if (value === 'wild') return <svg viewBox="0 0 24 24" className="h-[1.1em] w-[1.1em]">{COLOURS.map((c, i) => <path key={c} d="M12 12V1A11 11 0 0 1 23 12Z" fill={HEX[c]} transform={`rotate(${i * 90} 12 12)`} />)}</svg>;
  return <>{value}</>;
}
const face = (card: Card, colour?: Colour) => (card.colour ?? colour ? HEX[(card.colour ?? colour)!] : '#1b1f3b');

export function Uno({ room, view, me, send }: BoardProps<UnoView> & { me: string }) {
  const [wild, setWild] = useState<Card | null>(null);
  const chooser = useRef<HTMLDialogElement>(null);
  // A card from my hand flies to the pile by itself; the other player's cards come in from the top.
  const hand = useRef(new Set<number>());
  const wasMine = hand.current.has(view.top.id);
  useEffect(() => {
    hand.current = new Set([...view.hand.map((c) => c.id), ...(wasMine ? [view.top.id] : [])]);
  });
  useEffect(() => {
    if (wild) chooser.current?.showModal();
    else chooser.current?.close();
  }, [wild]);

  const mine = view.turn === room.seat;
  // After a card the others slide under the finger, so the second half of a double tap must not count.
  const tapped = useRef(0);
  const doubleTap = () => Date.now() - tapped.current < 400 || ((tapped.current = Date.now()), false);
  const holder = useRef<HTMLDivElement>(null);
  const play = (card: UnoView['hand'][number]) => {
    if (!card.ok || doubleTap()) return;
    // The played card disappears; without this the keyboard would start again at the top of the page.
    holder.current?.focus({ preventScroll: true });
    if (card.colour) send({ t: 'move', move: { play: card.id } });
    else setWild(card);
  };
  const top = /^\d$/.test(view.top.value) ? ` of een ${view.top.value}` : '';
  const { event } = view;
  const mineEvent = event?.seat === room.seat;
  const what = !event ? '' : event.kind === 'skip' ? `${mineEvent ? 'Jij slaat' : `${opponentName(room)} slaat`} een beurt over` : `${mineEvent ? 'Jij pakt' : `${opponentName(room)} pakt`} ${event.n === 1 ? 'een kaart' : `${event.n} kaarten`}`;
  const rows = Array.from({ length: Math.ceil(view.hand.length / ROW) }, (_, r) => view.hand.slice(r * ROW, (r + 1) * ROW));

  return (
    <>
      <Scores room={room} me={me} turn={view.turn} />
      <div className="flex h-20 items-center justify-between short:h-13">
        <span className="text-lg">{view.others === 1 ? <UnoBadge /> : `${view.others} kaarten`}</span>
        <div role="img" aria-label={`${opponentName(room)} heeft nog ${view.others} ${view.others === 1 ? 'kaart' : 'kaarten'}`} className="flex pl-8 short:pl-5">
          <AnimatePresence initial={false}>
            {Array.from({ length: Math.min(view.others, 10) }, (_, i) => (
              <motion.span key={i} initial={{ y: 60, scale: 0.4 }} animate={{ y: 0, scale: 1 }} exit={{ y: 60, opacity: 0 }} transition={pop} className="-ml-8 block h-19 w-13 rounded-xl border-4 short:-ml-5 short:h-12 short:w-9 short:rounded-lg border-white bg-neutral shadow-[0_3px_0_rgb(27_31_59/0.25)]" />
            ))}
          </AnimatePresence>
        </div>
      </div>
      <div className="flex items-center justify-center gap-7 rounded-[2.4rem] bg-[#f0b411] py-7 short:py-3 short:pb-5">
        <motion.button type="button" whileTap={{ scale: 0.93 }} aria-disabled={!mine || view.drawn} onClick={() => send({ t: 'move', move: { draw: true } })} className="font-display h-38 w-26 cursor-pointer short:h-28 short:w-20 rounded-[1.4rem] border-[7px] border-white bg-neutral text-2xl font-semibold text-white shadow-[0_5px_0_#fff,0_11px_0_rgb(27_31_59/0.3)]">
          Pak
        </motion.button>
        <div className="relative h-38 w-26 short:h-28 short:w-20">
          <motion.div
            key={`${room.round} ${view.top.id}`}
            layoutId={`${room.round} ${view.top.id}`}
            initial={wasMine ? false : { y: -260, rotate: 40 }}
            animate={{ y: 0, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 24 }}
            role="img"
            aria-label={`Bovenste kaart: ${describe(view.top)}${view.top.colour ? '' : `, gekozen kleur ${view.colour}`}`}
            className="absolute inset-0 flex items-center justify-center rounded-[1.4rem] border-[7px] border-white shadow-[0_6px_0_rgb(27_31_59/0.3)]"
            style={{ background: face(view.top, view.colour) }}
          >
            <span className="font-display flex h-[4.6rem] w-[4.6rem] items-center justify-center rounded-full bg-white text-[2.7rem] short:h-13 short:w-13 short:text-3xl font-bold text-base-content"><Symbol value={view.top.value} /></span>
          </motion.div>
        </div>
      </div>
      <Status
        room={room}
        send={send}
        extra={
          !room.result && (
            <div className="flex min-h-12 items-center justify-center">
              {view.drawn ? <button type="button" className="btn btn-secondary btn-lg" onClick={() => send({ t: 'move', move: { pass: true } })}>Kaart houden</button> : <span className="text-lg">{what}</span>}
            </div>
          )
        }
      >
        {view.drawn ? 'Die past! Leggen?' : mine ? `Speel ${view.colour}${top}` : room.opponent ? `${opponentName(room)} is aan zet` : 'De computer denkt na'}
      </Status>
      <div ref={holder} tabIndex={-1} role="group" aria-label="Kaarten in je hand" className="relative mt-auto flex flex-col pt-10 pb-2 outline-none short:pt-7">
        {view.hand.length === 1 && !room.result && <span className="absolute top-8 right-0 z-10"><UnoBadge /></span>}
        {rows.map((row, r) => (
          <ul key={r} className="flex justify-center pr-12" style={{ marginTop: r ? '-3.6rem' : 0 }} aria-label={r ? undefined : 'Jouw kaarten'}>
              {row.map((card, i) => {
                const off = i - (row.length - 1) / 2;
                return (
                  <li key={card.id} className="max-w-16 min-w-0 flex-1">
                    <motion.button
                      type="button"
                      layoutId={`${room.round} ${card.id}`}
                      initial={{ y: -220, scale: 0.5 }}
                      animate={{ y: Math.abs(off) * 4 - (card.ok ? 30 : 0), rotate: off * 3.5, scale: 1 }}
                      transition={{ type: 'spring', stiffness: 380, damping: 26 }}
                      whileTap={{ scale: 0.94 }}
                      aria-disabled={!card.ok}
                      aria-label={describe(card) + (card.ok ? ', speelbaar' : '')}
                      onClick={() => play(card)}
                      className="relative block h-32 w-22 cursor-pointer rounded-[1.1rem] border-[6px] border-white shadow-[-3px_3px_0_rgb(27_31_59/0.28)]"
                      style={{ background: face(card) }}
                    >
                      <span className="font-display absolute top-1 left-1 flex h-9 min-w-9 items-center justify-center rounded-full bg-white px-1 text-2xl font-bold text-base-content"><Symbol value={card.value} /></span>
                    </motion.button>
                  </li>
                );
              })}
          </ul>
        ))}
      </div>
      <dialog ref={chooser} className="modal modal-bottom sm:modal-middle" aria-label="Kies een kleur" onClose={() => setWild(null)}>
        <div className="modal-box">
          <h2 className="mb-4 text-3xl font-semibold">Kies een kleur</h2>
          <div className="grid grid-cols-2 gap-3">
            {COLOURS.map((colour) => (
              <button key={colour} type="button" className="btn btn-xl h-20 border-0 capitalize" style={{ background: HEX[colour], color: colour === 'geel' ? '#1b1f3b' : '#fff' }} onClick={() => { if (doubleTap()) return; send({ t: 'move', move: { play: wild!.id, colour } }); setWild(null); }}>
                {colour}
              </button>
            ))}
          </div>
        </div>
        <button type="button" className="modal-backdrop" aria-label="Sluiten" onClick={() => setWild(null)} />
      </dialog>
    </>
  );
}

const UnoBadge = () => (
  <motion.span initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: -8 }} transition={pop} className="font-display inline-block rounded-full bg-[#d92f38] px-5 py-3 text-3xl font-bold text-white short:py-1.5 short:text-2xl">Uno!</motion.span>
);
