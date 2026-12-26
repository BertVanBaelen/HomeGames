import { useState, type ReactNode } from 'react';
import type { QuizView } from '../../shared/protocol.ts';
import { Everyone, Podium, Standing, type Tab } from '../Group.tsx';
import { Scores, Status, type BoardProps } from '../ui.tsx';

/** What Vlaggen raden and Landen raden share: the score, the ten steps and the end. */
export function Quiz({ room, view, me, send, what, children }: Omit<BoardProps<QuizView<unknown>>, 'settings'> & { me: string; what: string; children: ReactNode }) {
  const { log, scores } = view, [tab, setTab] = useState<Tab | null>(null);
  const score = `Je had ${scores[room.seat]} van de ${view.total} ${what} juist.`;
  return (
    <>
      {!room.group ? <Scores room={room} me={me} score={scores} /> : view.phase !== 'done' && <Standing room={room} view={view} onOpen={() => setTab('ranking')} />}
      <div role="img" aria-label={`Vraag ${view.number} van ${view.total}`} className="flex gap-1.5">
        {Array.from({ length: view.total }, (_, i) => (
          <span key={i} className={`h-3 flex-1 rounded-full transition-colors ${log[i] === undefined ? 'bg-(--gd)' : log[i] ? 'bg-primary' : 'bg-[#ff9a90]'}`} />
        ))}
      </div>
      {view.phase === 'done' && room.group ? (
        <Podium room={room} view={view} send={send}><p className="text-center text-xl">{score}</p></Podium>
      ) : view.phase === 'done' ? (
        <div className="mt-10">
          <Status room={room} send={send} extra={<p className="text-xl">{score}</p>}>{null}</Status>
        </div>
      ) : (
        children
      )}
      {room.group && <Everyone room={room} view={view} tab={tab} onTab={setTab} />}
    </>
  );
}
