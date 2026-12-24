import { motion } from 'motion/react';
import { useMemo, type ReactNode } from 'react';
import type { QuizView } from '../../shared/protocol.ts';
import { Scores, Status, type BoardProps } from '../ui.tsx';

/** What Vlaggen raden and Landen raden share: the score, the ten steps and the end. */
export function Quiz({ room, view, me, send, what, children }: Omit<BoardProps<QuizView<unknown>>, 'settings'> & { me: string; what: string; children: ReactNode }) {
  const mine = view.log[room.seat];
  const correct = view.log.map((l) => l.filter(Boolean).length) as [number, number];
  return (
    <>
      <Scores room={room} me={me} score={correct} />
      <div role="img" aria-label={`Vraag ${view.number} van ${view.total}`} className="flex gap-1.5">
        {Array.from({ length: view.total }, (_, i) => (
          <span key={i} className={`h-3 flex-1 rounded-full transition-colors ${mine[i] === undefined ? 'bg-(--gd)' : mine[i] ? 'bg-primary' : 'bg-[#ff9a90]'}`} />
        ))}
      </div>
      {view.phase === 'done' ? (
        <div className="mt-10">
          <Status room={room} send={send} extra={<p className="text-xl">Je had {correct[room.seat]} van de {view.total} {what} juist.</p>}>{null}</Status>
        </div>
      ) : (
        children
      )}
    </>
  );
}

/** Runs down while there is a time limit: when playing together or against the clock. */
export function TimeBar({ room, view }: Pick<BoardProps<QuizView<unknown>>, 'room' | 'view'>) {
  // Every message from the server brings the time that is left, so the bar starts again from there.
  const arrived = useMemo(() => performance.now(), [room.timer]);
  if (!room.opponent && room.type !== 'snel') return null;
  return (
    <div className="h-3 shrink-0 overflow-hidden rounded-full" role="presentation">
      {view.phase === 'ask' && room.timer && (
        <motion.div key={arrived} className="h-full rounded-full bg-primary" initial={{ width: `${(room.timer.left / room.timer.total) * 100}%` }} animate={{ width: '0%' }} transition={{ duration: room.timer.left / 1000, ease: 'linear' }} />
      )}
    </div>
  );
}
