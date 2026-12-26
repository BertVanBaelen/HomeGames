import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import type { FlagsView, Seat } from '../../shared/protocol.ts';
import { usePlace, Waiting } from '../Group.tsx';
import { Avatar, opponentName, otherSeat, Status, TimeBar, type BoardProps } from '../ui.tsx';
import { Flag } from './Flag.tsx';
import { Quiz } from './Quiz.tsx';

export function Flags({ room, view, me, send, settings }: BoardProps<FlagsView> & { me: string }) {
  const { seat } = room, them = otherSeat(seat);
  const right = view.answer !== null && view.mine === view.answer;
  const picked = (s: Seat, i: number) => (s === seat ? view.mine : view.theirs) === i;
  const { flags, counts } = view, place = usePlace(room, view), players = room.group?.filter((p) => p.presence !== 'gone').length ?? 1;
  const asking = view.phase === 'ask' && view.mine === null;
  /** The answer that still needs a second tap. */
  const [chosen, setChosen] = useState<number | null>(null);
  useEffect(() => setChosen(null), [view.flag]);
  const answer = (pick: number) => (settings.confirm && asking && chosen !== pick ? setChosen(pick) : send({ t: 'move', move: { flag: view.flag, pick } }));
  const text = view.phase === 'reveal' ? (right ? 'Juist!' : flags || room.group ? 'Niet juist' : <span className="short:text-xl">Dit is {view.options[view.answer!]}</span>) : !asking ? (room.group ? <Waiting room={room} view={view} /> : `Wachten op ${opponentName(room)}`) : chosen !== null ? 'Tik nog eens' : flags ? 'Welke vlag is het?' : 'Welk land is dit?';
  return (
    <Quiz room={room} view={view} me={me} send={send} what="vlaggen">
      {/* The flags get the height that the rest leaves, also with the longest names. */}
      {flags ? <h2 className="py-2 text-center text-4xl leading-tight font-semibold short:py-0 short:text-3xl">{view.name}</h2> : <motion.div key={view.flag} initial={{ x: 420, rotate: 12 }} animate={{ x: 0, rotate: 0 }} transition={{ type: 'spring', stiffness: 170, damping: 19 }} style={{ maxWidth: `clamp(7.5rem, (100dvh - ${room.group ? 31.6 : 29.7}rem) * 4 / 3, 24rem)` }} className="mx-auto w-full overflow-hidden rounded-3xl border-8 border-white bg-white shadow-[0_8px_0_var(--gd)]">
        <Flag view={view} flag={view.flag} alt="De vlag om te raden" grey={room.type === 'grijs' && view.phase === 'ask'} />
      </motion.div>}
      <TimeBar room={room} running={view.phase === 'ask'} />
      {/* In a group there is more to tell, and the answers should not move away under your finger. */}
      <div className={room.group ? 'flex min-h-19 flex-col justify-center' : undefined}><Status room={room} send={send}>{text}{place && <span className="font-sans text-lg font-bold">{place}</span>}{settings.tips && asking && view.area && <span className="text-lg">Tip: {view.area}</span>}</Status></div>
      <div className="mx-auto grid w-full grid-cols-2 gap-4" style={{ maxWidth: flags && `calc(100dvh - ${room.group ? 22 : 19}rem)` }}>
        {view.options.map((name, i) => {
          const good = view.answer === i, bad = view.answer !== null && !good && view.mine === i;
          const chose = counts && (counts[i] ?? 0), people = chose === 1 ? '1 speler' : `${chose} spelers`;
          const picking = view.answer === null && (view.mine ?? chosen) === i;
          return (
            <motion.button
              key={i}
              type="button"
              aria-disabled={view.mine !== null || view.phase !== 'ask'}
              aria-pressed={(view.mine ?? chosen) === i}
              onClick={() => answer(i)}
              animate={good ? { scale: [1, 1.08, 1] } : bad ? { x: [0, -9, 9, -5, 0] } : {}}
              transition={{ duration: 0.4 }}
              whileTap={{ scale: 0.95 }}
              className={`relative isolate min-h-20 cursor-pointer short:min-h-16 rounded-3xl p-2 text-xl font-extrabold short:leading-tight break-words hyphens-auto shadow-[0_6px_0_var(--gd)] transition-colors ${good ? `${chose === null || flags ? 'bg-primary' : 'bg-white'} text-base-content` : bad ? 'bg-error text-white' : picking ? 'bg-[#8fb3ff] text-base-content' : 'bg-white text-base-content'}`}
            >
              {chose !== null && !flags && <span aria-hidden="true" className="absolute inset-0 -z-1 overflow-hidden rounded-3xl"><motion.span className={`block h-full ${good ? 'bg-primary' : bad ? 'bg-white/25' : 'bg-base-300'}`} initial={{ width: 0 }} animate={{ width: `${Math.min(1, chose / players) * 100}%` }} /></span>}
              {flags && <span className="block overflow-hidden rounded-2xl"><Flag key={flags[i]} view={view} flag={flags[i]} alt={name || `Vlag ${i + 1}`} /></span>}
              {(name || !flags) && <span aria-hidden={flags && true} className={flags && `absolute inset-x-2 bottom-2 rounded-b-2xl px-1 text-base ${good ? 'bg-primary' : bad ? 'bg-error' : 'bg-white'}`}>{good ? '✓ ' : bad ? '✕ ' : ''}{name}</span>}
              {chose !== null && <span className={flags ? 'absolute -top-2 right-1 rounded-full bg-neutral px-2 text-base text-neutral-content' : 'block text-base font-bold short:absolute short:-top-4 short:right-1 short:rounded-full short:bg-neutral short:px-2 short:text-neutral-content'}>{people}</span>}
              {view.phase === 'reveal' && room.opponent && (
                <span className="absolute -top-2 right-1 flex">
                  {picked(seat, i) && <Avatar name={me} size={28} />}
                  {picked(them, i) && <Avatar name={room.opponent.name} size={28} />}
                </span>
              )}
            </motion.button>
          );
        })}
      </div>
    </Quiz>
  );
}
