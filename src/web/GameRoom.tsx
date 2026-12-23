import { motion } from 'motion/react';
import { useEffect, useState, type ComponentType } from 'react';
import { GAMES, type GameId } from '../shared/protocol.ts';
import { Flags } from './games/Flags.tsx';
import { Oxo, Vier } from './games/Grid.tsx';
import { Uno } from './games/Uno.tsx';
import type { Send } from './server.ts';
import { Avatar, type BoardProps, type Room } from './ui.tsx';

const BOARDS: Record<GameId, ComponentType<BoardProps<any> & { me: string }>> = { oxo: Oxo, uno: Uno, vier: Vier, vlaggen: Flags };

export function GameRoom({ room, me, send }: { room: Room; me: string; send: Send }) {
  const Board = BOARDS[room.game];
  return (
    <main className={`game-${room.game} ${room.game === 'uno' ? '' : 'on-dark'} min-h-dvh overflow-x-clip bg-(--g) text-(--gi)`}>
      <div className="mx-auto flex min-h-dvh max-w-[30rem] flex-col gap-5 p-5 short:gap-3 short:p-3">
        <header className="flex items-center justify-between">
          <button type="button" className="btn btn-ghost -ml-3 text-lg text-(--gi)! hover:bg-black/10" onClick={() => send({ t: 'leave' })}>← Lobby</button>
          <h1 className="text-3xl font-bold">{GAMES[room.game]}</h1>
        </header>
        {room.opponent?.away && <p role="status" className="rounded-3xl bg-neutral px-4 py-3 text-center text-neutral-content">{room.opponent.name} is even weg. Het spel wacht een minuut.</p>}
        <Board room={room} view={room.view} me={me} send={send} />
      </div>
      {room.opponent && room.round === 1 && <Versus me={me} other={room.opponent.name} />}
    </main>
  );
}

/** Both players slide in when a game starts. It never catches taps. */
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
