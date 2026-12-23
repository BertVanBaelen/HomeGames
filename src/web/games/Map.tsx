import { useEffect, useState } from 'react';
import type { MapView } from '../../shared/protocol.ts';
import { CODES, REGIONS } from '../../shared/regions.ts';
import { opponentName, Status, type BoardProps } from '../ui.tsx';
import { Quiz, TimeBar } from './Quiz.tsx';
import { WorldMap } from './WorldMap.tsx';

export default function Map({ room, view, me, send }: BoardProps<MapView> & { me: string }) {
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => setChosen(null), [view.number, room.round]);
  const { answer, mine, theirs, names } = view;
  const asking = view.phase === 'ask' && mine === null;
  const result = mine === null ? 'De tijd is om' : mine === answer ? 'Juist!' : `Jij koos ${names[mine]}`;
  const other = room.opponent && (theirs === null ? `${room.opponent.name} koos niets` : theirs === answer ? `${room.opponent.name} had het juist` : `${room.opponent.name} koos ${names[theirs]}`);
  return (
    <Quiz room={room} view={view} me={me} send={send} what="landen">
      <div className="font-display text-center">
        <p className="text-lg">{answer ? result : 'Waar ligt dit land?'}</p>
        <h2 className="text-3xl leading-tight font-semibold">{view.name}</h2>
      </div>
      <TimeBar room={room} view={view} />
      <WorldMap codes={room.region ? REGIONS[room.region] : CODES} turn={`${room.round} ${view.number}`} chosen={mine ?? chosen} answer={answer} theirs={theirs} onChoose={asking ? setChosen : null} />
      <div className="flex min-h-16 flex-col items-center justify-center">
        {asking ? (
          <button type="button" disabled={!chosen} className="btn btn-primary push btn-xl w-full max-w-sm border-0 disabled:bg-(--gd) disabled:text-white disabled:[--shade:transparent]" onClick={() => send({ t: 'move', move: { at: view.number - 1, pick: chosen } })}>
            {chosen ? 'Dit is het' : 'Tik op de kaart'}
          </button>
        ) : (
          <Status room={room} send={send}>{answer ? <span className="text-xl">{other}</span> : `Wachten op ${opponentName(room)}`}</Status>
        )}
      </div>
    </Quiz>
  );
}
