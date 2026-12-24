import { useEffect, useState } from 'react';
import type { MapView } from '../../shared/protocol.ts';
import { CODES, REGIONS } from '../../shared/regions.ts';
import { opponentName, Status, type BoardProps } from '../ui.tsx';
import { Flag } from './Flag.tsx';
import { Quiz, TimeBar } from './Quiz.tsx';
import { WorldMap } from './WorldMap.tsx';

const QUESTION: Record<string, string> = { vlag: 'Van welk land is deze vlag?', hoofdstad: 'Van welk land is dit de hoofdstad?' };

export default function Map({ room, view, me, send, settings }: BoardProps<MapView> & { me: string }) {
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => setChosen(null), [view.number, room.round]);
  const { answer, mine, theirs, names } = view;
  const asking = view.phase === 'ask' && mine === null;
  const answerWith = (pick: string | null) => send({ t: 'move', move: { at: view.number - 1, pick } });
  const result = mine === null ? 'De tijd is om' : mine === answer ? 'Juist!' : `Jij koos ${names[mine]}`;
  const other = room.opponent && (theirs === null ? `${room.opponent.name} koos niets` : theirs === answer ? `${room.opponent.name} had het juist` : `${room.opponent.name} koos ${names[theirs]}`);
  return (
    <Quiz room={room} view={view} me={me} send={send} what="landen">
      <div className="font-display text-center">
        <p className="text-lg leading-snug">{answer ? result : QUESTION[room.type] ?? 'Waar ligt dit land?'}{settings.tips && asking && view.area && ` Tip: ${view.area}`}</p>
        <div className="flex items-center justify-center gap-3">
          {view.flag && <span className="block w-22 shrink-0 overflow-hidden rounded-xl border-4 border-white bg-white short:w-18"><Flag key={view.flag} view={view} flag={view.flag} alt="De vlag om te zoeken" /></span>}
          <h2 className="text-3xl leading-tight font-semibold short:text-2xl">{view.name}{room.type === 'hoofdstad' && answer && ` (${names[answer]})`}</h2>
        </div>
      </div>
      <TimeBar room={room} view={view} />
      <WorldMap codes={room.region ? REGIONS[room.region] : CODES} turn={`${room.round} ${view.number}`} chosen={mine ?? chosen} answer={answer} theirs={theirs} onChoose={asking ? (settings.confirm ? setChosen : answerWith) : null} />
      <div className="flex min-h-16 flex-col items-center justify-center">
        {asking ? (
          <button type="button" disabled={!chosen} className="btn btn-primary push btn-xl w-full max-w-sm border-0 disabled:bg-(--gd) disabled:text-white disabled:[--shade:transparent]" onClick={(e) => {
            answerWith(chosen);
            // This button goes away, so someone with a keyboard (detail 0) continues on the map.
            if (e.detail === 0) document.querySelector<SVGSVGElement>('svg[role=application]')!.focus();
          }}>
            {chosen ? 'Dit is het' : 'Tik op de kaart'}
          </button>
        ) : (
          <Status room={room} send={send}>{answer ? <span className="text-xl">{other}</span> : `Wachten op ${opponentName(room)}`}</Status>
        )}
      </div>
    </Quiz>
  );
}
