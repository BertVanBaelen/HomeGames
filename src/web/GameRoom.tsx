import { motion } from 'motion/react';
import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import { special } from '../shared/games/index.ts';
import { GAMES, type GameId, type Room, type Snapshot } from '../shared/protocol.ts';
import { Flags } from './games/Flags.tsx';
import { Oxo, Vier } from './games/Grid.tsx';
import { Uno } from './games/Uno.tsx';
import { Zeeslag } from './games/Zeeslag.tsx';
import type { Send } from './server.ts';
import { Sliders, SettingsModal, useSettings } from './settings.tsx';
import { Avatar, NotLoaded, type BoardProps } from './ui.tsx';

// The world map is large, so it only comes along when someone plays with it.
const Map = lazy<ComponentType<any>>(() => import('./games/Map.tsx').catch(() => ({ default: () => <NotLoaded text="De kaart kon niet laden." /> })));

const BOARDS: Record<GameId, ComponentType<BoardProps<any> & { me: string }>> = { oxo: Oxo, uno: Uno, vier: Vier, zeeslag: Zeeslag, vlaggen: Flags, landen: Map };

export function GameRoom({ room, me, guest = false, lost = false, send }: { room: Room; me: Snapshot['me']; guest?: boolean; lost?: boolean; send: Send }) {
  const Board = BOARDS[room.game], { game } = room;
  // A guest has another id with every visit.
  const settings = useSettings(guest ? 'guest' : me.id), [adjusting, setAdjusting] = useState(false);
  return (
    <>
    <main className={`game-${room.game} ${room.game === 'uno' ? '' : 'on-dark'} min-h-dvh overflow-x-clip bg-(--g) text-(--gi)`}>
      <div className={`mx-auto flex min-h-dvh ${room.game === 'landen' ? 'max-w-5xl' : 'max-w-[30rem]'} flex-col gap-5 p-5 short:gap-3 short:p-3`}>
        <header className="flex items-center justify-between">
          <button type="button" className="btn btn-ghost -ml-3 text-lg text-(--gi)! hover:bg-black/10" onClick={() => send({ t: 'leave' })}>← {guest ? 'Terug' : 'Lobby'}</button>
          <div className="flex items-center gap-1 text-right">
            <div>
              <h1 className="text-3xl leading-tight font-bold short:text-2xl">{GAMES[game]}</h1>
              {special(room) && <p className="leading-tight">{special(room)}</p>}
            </div>
            <button type="button" aria-label="Instellingen" className="btn btn-ghost btn-square -mr-2 text-(--gi)! hover:bg-black/10" onClick={() => setAdjusting(true)}><Sliders /></button>
          </div>
        </header>
        {(lost || room.opponent?.away) && (
          <p role="status" className="rounded-3xl bg-neutral px-4 py-3 text-center text-neutral-content">{lost ? 'Verbinding kwijt, ik probeer opnieuw' : `${room.opponent!.name} is even weg. Het spel wacht een minuut.`}</p>
        )}
        <Suspense fallback={<span className="loading loading-dots loading-xl m-auto" role="status" aria-label="Laden" />}>
          <Board room={room} view={room.view} me={me.name} send={send} settings={settings.of(game)} />
        </Suspense>
      </div>
      {room.opponent && room.round === 1 && room.type !== 'snel' && <Versus me={me.name} other={room.opponent.name} />}
    </main>
    <SettingsModal game={game} playing={room.type} open={adjusting} settings={settings.of(game)} onChange={(change) => settings.change(game, change)} onClose={() => setAdjusting(false)} />
    </>
  );
}

/** Both players slide in when a game starts, except against the clock. It never catches taps. */
function Versus({ me, other }: { me: string; other: string }) {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const hide = setTimeout(() => setShown(false), 1500);
    return () => clearTimeout(hide);
  }, []);
  if (!shown) return null;
  return (
    <motion.div aria-hidden="true" className="font-display pointer-events-none fixed inset-0 z-40 flex items-center justify-center gap-5 bg-(--g) text-3xl font-bold" animate={{ opacity: [1, 1, 0] }} transition={{ duration: 1.5, times: [0, 0.8, 1] }}>
      <motion.span initial={{ x: -300 }} animate={{ x: 0 }} transition={{ type: 'spring', bounce: 0.45 }}><Avatar name={me} size={104} /></motion.span>
      tegen
      <motion.span initial={{ x: 300 }} animate={{ x: 0 }} transition={{ type: 'spring', bounce: 0.45 }}><Avatar name={other} size={104} /></motion.span>
    </motion.div>
  );
}
