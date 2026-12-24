import { motion } from 'motion/react';
import { lazy, type ComponentType } from 'react';
import type { FlagsView, Seat } from '../../shared/protocol.ts';
import { Avatar, NotLoaded, opponentName, otherSeat, Status, type BoardProps } from '../ui.tsx';
import { Quiz, TimeBar } from './Quiz.tsx';

const Picture = ({ src }: { src: string }) => <img src={src} alt="De vlag om te raden" className="block aspect-[4/3] w-full" />;
/** All flags together are large, so they only come along when someone plays alone. */
const OwnPicture = lazy<ComponentType<{ code: string }>>(() =>
  import('virtual:flags').then(
    ({ default: flags }) => ({ default: ({ code }) => <Picture src={`data:image/svg+xml,${encodeURIComponent(flags[code])}`} /> }),
    () => ({ default: () => <NotLoaded text="De vlaggen konden niet laden." /> }),
  ),
);

export function Flags({ room, view, me, send }: BoardProps<FlagsView> & { me: string }) {
  const { seat } = room, them = otherSeat(seat);
  const right = view.answer !== null && view.mine === view.answer;
  const picked = (s: Seat, i: number) => (s === seat ? view.mine : view.theirs) === i;
  const text = view.phase === 'reveal' ? (right ? 'Juist!' : `Dit is ${view.options[view.answer!]}`) : view.mine !== null ? `Wachten op ${opponentName(room)}` : 'Welk land is dit?';
  return (
    <Quiz room={room} view={view} me={me} send={send} what="vlaggen">
      <motion.div key={view.flag} initial={{ x: 420, rotate: 12 }} animate={{ x: 0, rotate: 0 }} transition={{ type: 'spring', stiffness: 170, damping: 19 }} className="mx-auto w-full max-w-[min(24rem,45dvh)] short:max-w-[38dvh] overflow-hidden rounded-3xl border-8 border-white bg-white shadow-[0_8px_0_var(--gd)]">
        {view.code ? <OwnPicture code={view.code} /> : <Picture src={`/api/flag/${view.flag}`} />}
      </motion.div>
      <TimeBar room={room} view={view} />
      <Status room={room} send={send}>{text}</Status>
      <div className="grid grid-cols-2 gap-4 short:gap-3">
        {view.options.map((name, i) => {
          const good = view.answer === i, bad = view.answer !== null && !good && view.mine === i;
          const chosen = view.answer === null && view.mine === i;
          return (
            <motion.button
              key={i}
              type="button"
              aria-disabled={view.mine !== null || view.phase !== 'ask'}
              aria-pressed={view.mine === i}
              onClick={() => send({ t: 'move', move: { flag: view.flag, pick: i } })}
              animate={good ? { scale: [1, 1.08, 1] } : bad ? { x: [0, -9, 9, -5, 0] } : {}}
              transition={{ duration: 0.4 }}
              whileTap={{ scale: 0.95 }}
              className={`relative min-h-20 cursor-pointer short:min-h-16 rounded-3xl p-2 text-xl font-extrabold break-words hyphens-auto shadow-[0_6px_0_var(--gd)] transition-colors ${good ? 'bg-primary text-base-content' : bad ? 'bg-error text-white' : chosen ? 'bg-[#cfe0ff] text-base-content' : 'bg-white text-base-content'}`}
            >
              {good ? '✓ ' : bad ? '✕ ' : ''}{name}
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
