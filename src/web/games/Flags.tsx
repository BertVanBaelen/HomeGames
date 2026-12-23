import { motion } from 'motion/react';
import { useMemo } from 'react';
import type { FlagsView, Seat } from '../../shared/protocol.ts';
import { Avatar, opponentName, otherSeat, Scores, Status, type BoardProps } from '../ui.tsx';

export function Flags({ room, view, me, send }: BoardProps<FlagsView> & { me: string }) {
  const { seat } = room, them = otherSeat(seat);
  // Every message from the server brings the time that is left, so the bar starts again from there.
  const arrived = useMemo(() => performance.now(), [room.timer]);
  const correct = view.log.map((l) => l.filter(Boolean).length) as [number, number];
  const right = view.answer !== null && view.mine === view.answer;
  const picked = (s: Seat, i: number) => (s === seat ? view.mine : view.theirs) === i;
  const text = view.phase === 'reveal' ? (right ? 'Juist!' : `Dit is ${view.options[view.answer!]}`) : view.mine !== null ? `Wachten op ${opponentName(room)}` : 'Welk land is dit?';
  return (
    <>
      <Scores room={room} me={me} score={correct} />
      <div role="img" aria-label={`Vlag ${view.number} van ${view.total}`} className="flex gap-1.5">
        {Array.from({ length: view.total }, (_, i) => (
          <span key={i} className={`h-3 flex-1 rounded-full transition-colors ${view.log[seat][i] === undefined ? 'bg-(--gd)' : view.log[seat][i] ? 'bg-primary' : 'bg-[#ff9a90]'}`} />
        ))}
      </div>
      {view.phase === 'done' ? (
        <div className="mt-10">
          <Status room={room} send={send} extra={<p className="text-xl">Je had {correct[seat]} van de {view.total} vlaggen juist.</p>}>{null}</Status>
        </div>
      ) : (
        <>
          <motion.div key={view.flag} initial={{ x: 420, rotate: 12 }} animate={{ x: 0, rotate: 0 }} transition={{ type: 'spring', stiffness: 170, damping: 19 }} className="mx-auto w-full max-w-[min(24rem,45dvh)] short:max-w-[38dvh] overflow-hidden rounded-3xl border-8 border-white bg-white shadow-[0_8px_0_var(--gd)]">
            <img src={`/api/flag/${view.flag}`} alt="De vlag om te raden" className="block aspect-[4/3] w-full" />
          </motion.div>
          <div className="mt-1 h-3 overflow-hidden rounded-full" role="presentation">
            {view.phase === 'ask' && room.timer && (
              <motion.div key={arrived} className="h-full rounded-full bg-primary" initial={{ width: `${(room.timer.left / room.timer.total) * 100}%` }} animate={{ width: '0%' }} transition={{ duration: room.timer.left / 1000, ease: 'linear' }} />
            )}
          </div>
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
        </>
      )}
    </>
  );
}
