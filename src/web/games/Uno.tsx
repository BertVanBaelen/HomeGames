import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { Card, Colour, UnoView } from '../../shared/protocol.ts';
import { upcoming } from '../../shared/ranking.ts';
import { Everyone, OutNow, Podium, Queue, Standing, type Tab } from '../Group.tsx';
import { nameOf, opponentName, otherSeat, pop, Scores, Status, TimeBar, type BoardProps } from '../ui.tsx';

const HEX: Record<Colour, string> = { rood: '#d92f38', geel: '#ffc831', groen: '#0f7a50', blauw: '#2457d6' };
const NAMES: Record<string, string> = { skip: 'sla een beurt over', reverse: 'keer om', wild: 'kies een kleur', '+4': 'kies een kleur, plus 4' };
const describe = (c: Card) => `${c.colour ?? ''} ${NAMES[c.value] ?? c.value}`.trim();
/** More cards than this go on another row, so every card stays easy to tap; never more than three rows. */
const rowOf = (cards: number) => Math.max(7, Math.ceil(cards / 3));
const sorted = (hand: UnoView['hand']) => [...hand].sort((a, b) => (a.colour ?? 'z').localeCompare(b.colour ?? 'z') || a.value.localeCompare(b.value));

function Symbol({ value, colours }: { value: Card['value']; colours: Colour[] }) {
  if (value === 'skip') return <svg viewBox="0 0 24 24" className="h-[1em] w-[1em]" fill="none" stroke="currentColor" strokeWidth="3.4"><circle cx="12" cy="12" r="9" /><path d="M6 18 L18 6" /></svg>;
  if (value === 'reverse') return <svg viewBox="0 0 24 24" className="h-[1em] w-[1em]" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9h14M14 4l5 5-5 5" transform="translate(0 -1)" /><path d="M20 16H6M10 21l-5-5 5-5" transform="translate(0 1)" /></svg>;
  if (value === 'wild') {
    // A pie with a piece for every colour in the game.
    const part = 360 / colours.length, end = `${12 + 11 * Math.sin((part * Math.PI) / 180)} ${12 - 11 * Math.cos((part * Math.PI) / 180)}`;
    return <svg viewBox="0 0 24 24" className="h-[1.1em] w-[1.1em]">{colours.map((c, i) => <path key={c} d={`M12 12V1A11 11 0 0 1 ${end}Z`} fill={HEX[c]} transform={`rotate(${i * part} 12 12)`} />)}</svg>;
  }
  return <>{value}</>;
}
const face = (card: Card, colour?: Colour) => (card.colour ?? colour ? HEX[(card.colour ?? colour)!] : '#1b1f3b');

export function Uno({ room, view, me, send, settings }: BoardProps<UnoView> & { me: string }) {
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

  const mine = view.turn === room.seat, { group } = room;
  const [tab, setTab] = useState<Tab | null>(null);
  // In a group the turn passes by itself after a while.
  useEffect(() => {
    if (!mine) setWild(null);
  }, [mine]);
  /** Why the card that was tapped cannot be played. */
  const [wrong, setWrong] = useState('');
  useEffect(() => setWrong(''), [view]);
  useEffect(() => {
    const clear = setTimeout(() => setWrong(''), 2000);
    return () => clearTimeout(clear);
  }, [wrong]);
  // Without tips a card that was just drawn still jumps up, because that is the only one you may play.
  const jumps = (card: UnoView['hand'][number]) => card.ok && (settings.tips || view.drawn);
  // After a card the others slide under the finger, so the second half of a double tap must not count.
  const tapped = useRef(0);
  const doubleTap = () => Date.now() - tapped.current < 400 || ((tapped.current = Date.now()), false);
  const holder = useRef<HTMLDivElement>(null);
  const play = (card: UnoView['hand'][number]) => {
    if (!mine || doubleTap()) return;
    if (!card.ok) return view.drawn ? undefined : setWrong(card.value === '+4' ? `+4 mag enkel zonder ${view.colour}` : 'Die kaart past niet');
    // The played card disappears; without this the keyboard would start again at the top of the page.
    holder.current?.focus({ preventScroll: true });
    if (card.colour) send({ t: 'move', move: { play: card.id } });
    else setWild(card);
  };
  const top = /^\d$/.test(view.top.value) ? ` of een ${view.top.value}` : '';
  const { event } = view;
  const who = event && nameOf(room, event.seat), taken = event && (event.n === 1 ? 'een kaart' : `${event.n} kaarten`);
  const what = !event ? '' : { skip: `${who} slaat een beurt over`, reverse: `${who} draait de richting om`, draw: `${who} pakt ${taken}`, late: `${who} dacht te lang na${event.n ? ` en pakt ${taken}` : ''}` }[event.kind];
  /** How many turns until yours; -1 when you are out. */
  const until = group ? upcoming(view).indexOf(room.seat) : 0;
  const others = view.scores[otherSeat(room.seat)];
  const cards = settings.sort ? sorted(view.hand) : view.hand, long = rowOf(cards.length);
  const rows = Array.from({ length: Math.ceil(cards.length / long) }, (_, r) => cards.slice(r * long, (r + 1) * long));

  // At the end of a game with a group, or when it waits, nobody has the turn, and the board would look for a name.
  const board = () => (
    <>
      {group ? (
        <>
          <Standing room={room} view={view} onOpen={() => setTab('ranking')} />
          <Queue room={room} view={view} onAll={() => setTab('order')} />
        </>
      ) : (
      <>
      <Scores room={room} me={me} turn={view.turn} />
      <div className="flex h-20 items-center justify-between short:h-13">
        <span className="text-lg">{others === 1 ? <UnoBadge /> : `${others} kaarten`}</span>
        <div role="img" aria-label={`${opponentName(room)} heeft nog ${others} ${others === 1 ? 'kaart' : 'kaarten'}`} className="flex pl-8 short:pl-5">
          <AnimatePresence initial={false}>
            {Array.from({ length: Math.min(others, 10) }, (_, i) => (
              <motion.span key={i} initial={{ y: 60, scale: 0.4 }} animate={{ y: 0, scale: 1 }} exit={{ y: 60, opacity: 0 }} transition={pop} className="-ml-8 block h-19 w-13 rounded-xl border-4 short:-ml-5 short:h-12 short:w-9 short:rounded-lg border-white bg-neutral shadow-[0_3px_0_rgb(27_31_59/0.25)]" />
            ))}
          </AnimatePresence>
        </div>
      </div>
      </>
      )}
      <div className={`relative flex items-center justify-center gap-7 rounded-[2.4rem] bg-[#f0b411] py-7 short:py-3 short:pb-5 ${group ? 'short:[--pile:6rem]' : 'short:[--pile:7rem]'}`}>
        <motion.button type="button" whileTap={{ scale: 0.93 }} aria-disabled={!mine || view.drawn} onClick={() => send({ t: 'move', move: { draw: true } })} className="font-display h-38 w-26 cursor-pointer short:h-(--pile) short:w-20 rounded-[1.4rem] border-[7px] border-white bg-neutral text-2xl font-semibold text-white shadow-[0_5px_0_#fff,0_11px_0_rgb(27_31_59/0.3)]">
          Pak
        </motion.button>
        <div className="relative h-38 w-26 short:h-(--pile) short:w-20">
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
            <span className="font-display flex h-[4.6rem] w-[4.6rem] items-center justify-center rounded-full bg-white text-[2.7rem] short:h-13 short:w-13 short:text-3xl font-bold text-base-content"><Symbol value={view.top.value} colours={view.colours} /></span>
          </motion.div>
        </div>
        {group && !room.result && what && <p className="absolute -bottom-3.5 left-1/2 w-max max-w-full -translate-x-1/2 truncate rounded-full bg-white px-4 py-0.5 font-extrabold">{what}</p>}
      </div>
      {/* A new card on top is a new turn, also when it is yours again. */}
      {group && <TimeBar key={view.top.id} room={room} running={mine} />}
      <Status
        room={room}
        send={send}
        extra={
          !room.result && !group && (
            <div className="flex min-h-12 items-center justify-center">
              {view.drawn ? <button type="button" className="btn btn-secondary btn-lg" onClick={() => send({ t: 'move', move: { pass: true } })}>Kaart houden</button> : <span className="text-lg">{what}</span>}
            </div>
          )
        }
      >
        {view.drawn && group ? (
          <span className="flex items-center gap-3 text-2xl">Die past! Leggen?<button type="button" className="btn btn-secondary btn-lg" onClick={() => send({ t: 'move', move: { pass: true } })}>Houden</button></span>
        ) : view.drawn ? 'Die past! Leggen?' : wrong ? wrong : mine ? `Speel ${view.colour}${top}` : group ? (
          <>
            {nameOf(room, view.turn!)} is aan de beurt
            <span className="font-sans text-lg font-bold">{until < 0 ? 'Jij bent uit, de rest speelt verder' : until === 1 ? 'Daarna ben jij' : `Nog ${until} beurten, dan jij`}</span>
          </>
        ) : room.opponent ? `${opponentName(room)} is aan zet` : 'De computer denkt na'}
      </Status>
      {/* On a short screen the cards stick out at the bottom, where they only have colour. */}
      <div ref={holder} tabIndex={-1} role="group" aria-label="Kaarten in je hand" className={`relative -mx-5 mt-auto -mb-5 flex flex-col rounded-t-[2.1rem] px-5 pt-17 pb-7 outline-none transition-colors short:-mx-3 short:-mb-3 short:px-3 short:pt-12 short:pb-0 ${mine ? 'bg-white' : ''}`}>
        {mine && <motion.p initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={pop} className="font-display absolute inset-x-0 -top-6 z-10 mx-auto w-fit rounded-full bg-[#d92f38] px-9 py-2 text-2xl font-bold text-white short:-top-5 short:py-1">Jouw beurt</motion.p>}
        {view.hand.length === 1 && !room.result && <span className="absolute top-10 right-5 z-10"><UnoBadge /></span>}
        {rows.map((row, r) => (
          <ul key={r} className="flex justify-center pr-12 short:last:-mb-9" style={{ marginTop: r ? (rows.length > 2 ? '-5.2rem' : '-3.9rem') : 0 }} aria-label={r ? undefined : 'Jouw kaarten'}>
              {row.map((card, i) => {
                const off = i - (row.length - 1) / 2;
                return (
                  <li key={card.id} className="max-w-16 min-w-0 flex-1">
                    <motion.button
                      type="button"
                      layoutId={`${room.round} ${card.id}`}
                      initial={{ y: -220, scale: 0.5 }}
                      animate={{ y: Math.abs(off) * 4 - (jumps(card) ? 30 : 0), rotate: off * 3.5, scale: 1 }}
                      transition={{ type: 'spring', stiffness: 380, damping: 26 }}
                      whileTap={{ scale: 0.94 }}
                      aria-disabled={!card.ok}
                      aria-label={describe(card) + (jumps(card) ? ', speelbaar' : '')}
                      onClick={() => play(card)}
                      className={`relative block h-32 w-22 cursor-pointer rounded-[1.1rem] border-[6px] ${mine ? 'border-base-200' : 'border-white'} shadow-[-3px_3px_0_rgb(27_31_59/0.28)]`}
                      style={{ background: face(card) }}
                    >
                      <span className="font-display absolute top-1 left-1 flex h-9 min-w-9 items-center justify-center rounded-full bg-white px-1 text-2xl font-bold text-base-content"><Symbol value={card.value} colours={view.colours} /></span>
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
            {view.colours.map((colour) => (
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
  return (
    <>
      {group && (room.result || view.paused) ? <Podium room={room} view={view} send={send} /> : board()}
      {group && <Everyone room={room} view={view} tab={tab} onTab={setTab} />}
      <OutNow room={room} view={view} me={me} />
    </>
  );
}

const UnoBadge = () => (
  <motion.span initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: -8 }} transition={pop} className="font-display inline-block rounded-full bg-[#d92f38] px-5 py-3 text-3xl font-bold text-white short:py-1.5 short:text-2xl">Uno!</motion.span>
);
