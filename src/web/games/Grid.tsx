import { AnimatePresence, motion } from 'motion/react';
import { oxo } from '../../shared/games/oxo.ts';
import { vier } from '../../shared/games/vier.ts';
import type { GridView, Seat } from '../../shared/protocol.ts';
import { opponentName, owner, pop, Scores, Status, type BoardProps } from '../ui.tsx';

type Props = BoardProps<GridView> & { me: string };
const wobble = { scale: [1, 1.12, 1], rotate: [0, 4, 0] };
const forever = { repeat: Infinity, duration: 0.7 };

function Mark({ seat, wins, size = '66%' }: { seat: Seat; wins?: boolean; size?: number | string }) {
  const draw = { initial: { pathLength: 0 }, animate: { pathLength: 1 }, transition: { duration: 0.22 } };
  return (
    <motion.svg aria-hidden="true" width={size} height={size} viewBox="0 0 66 66" animate={wins ? wobble : undefined} transition={wins ? forever : pop} fill="none" strokeLinecap="round" strokeWidth="16">
      {seat === 0 ? (
        <><motion.path d="M13 13 L53 53" stroke="#d92f38" {...draw} /><motion.path d="M53 13 L13 53" stroke="#d92f38" {...draw} transition={{ duration: 0.22, delay: 0.14 }} /></>
      ) : (
        <motion.circle cx="33" cy="33" r="22" stroke="#2457d6" {...draw} transition={{ duration: 0.35 }} />
      )}
    </motion.svg>
  );
}

export function Oxo({ room, view, me, send, settings }: Props) {
  const mine = view.turn === room.seat, tips = settings.tips ? oxo.decisive(view, room.seat) : [];
  return (
    <>
      <Scores room={room} me={me} turn={view.turn} marks={[<Mark key="x" seat={0} size={26} />, <Mark key="o" seat={1} size={26} />]} />
      <div className={`mx-auto grid w-full max-w-[min(30rem,60dvh,100dvh-18.5rem)] rounded-[2.2rem] bg-(--gd) ${view.width > 3 ? 'gap-2 p-2.5' : 'gap-3 p-3'}`} style={{ gridTemplateColumns: `repeat(${view.width}, 1fr)` }}>
        <AnimatePresence initial={false}>
          {view.board.map((cell, i) => (
            <motion.button key={`${room.round} ${i}`} type="button" whileTap={{ scale: 0.92 }} aria-disabled={!mine || cell !== null} aria-label={`Vak ${i + 1}, ${cell === null ? 'leeg' : owner(room, cell)}${view.fading === i ? ', verdwijnt straks' : ''}${tips.includes(i) ? ', kan het spel beslissen' : ''}`} onClick={() => send({ t: 'move', move: i })} className={`flex aspect-square cursor-pointer items-center justify-center ${view.width > 3 ? 'rounded-2xl' : 'rounded-3xl'} transition-colors ${tips.includes(i) ? 'bg-[#ffd866] inset-ring-4 inset-ring-[#8a5a00]' : 'bg-white'}`}>
              {cell !== null && <span className={`flex h-full w-full items-center justify-center transition ${view.fading === i ? 'scale-65 opacity-70' : ''}`}><Mark seat={cell} wins={view.line?.includes(i)} /></span>}
            </motion.button>
          ))}
        </AnimatePresence>
      </div>
      <Status room={room} send={send}>{mine ? 'Jij bent aan zet' : room.opponent ? `${opponentName(room)} is aan zet` : 'De computer denkt na'}</Status>
    </>
  );
}

/** The ring and the dot keep the two colours apart for everyone. */
const Disc = ({ seat }: { seat: Seat }) => (
  <svg aria-hidden="true" viewBox="0 0 40 40" className="block h-full w-full">
    <circle cx="20" cy="20" r="20" fill={seat === 0 ? '#ff6b5e' : '#ffc831'} />
    {seat === 0 ? <circle cx="20" cy="20" r="12" fill="none" stroke="#c43a30" strokeWidth="4" /> : <circle cx="20" cy="20" r="7" fill="#b98500" />}
  </svg>
);

export function Vier({ room, view, me, send, settings }: Props) {
  const mine = view.turn === room.seat, tips = settings.tips ? vier.decisive(view, room.seat) : [];
  const w = view.width, h = view.board.length / w;
  const mark = (seat: Seat) => <span key={seat} className="h-7 w-7 shrink-0"><Disc seat={seat} /></span>;
  return (
    <>
      <Scores room={room} me={me} turn={view.turn} marks={[mark(0), mark(1)]} />
      <div className="mx-auto -mt-1 grid w-[calc(100%+1rem)] max-w-[min(31rem,70dvh)] -translate-x-2 rounded-[1.8rem] bg-(--gd) p-2 shadow-[0_10px_0_#0e2768] sm:w-full sm:translate-x-0" style={{ gridTemplateColumns: `repeat(${w}, 1fr)` }}>
        {Array.from({ length: w }, (_, col) => {
          const cells = Array.from({ length: h }, (_, row) => row * w + col);
          const filled = cells.flatMap((i) => view.board[i] ?? []).reverse();
          return (
            <button key={col} type="button" aria-disabled={!mine || filled.length === h} aria-label={`Kolom ${col + 1}, ${filled.length ? `van onder naar boven: ${filled.map((seat) => owner(room, seat)).join(', ')}` : 'leeg'}${cells.some((i) => tips.includes(i)) ? ', kan het spel beslissen' : ''}`} onClick={() => send({ t: 'move', move: col })} className="flex cursor-pointer flex-col gap-1.5 overflow-hidden rounded-3xl p-[3px] py-1 transition-colors hover:bg-white/10">
              {cells.map((i, row) => (
                <span key={i} className={`block aspect-square w-full rounded-full ${tips.includes(i) ? 'bg-[#8fb3ff] motion-safe:animate-pulse' : 'bg-[#0e2768]'}`}>
                  <AnimatePresence initial={false}>
                    {view.board[i] !== null && (
                      <motion.span key={room.round} className="block h-full w-full" initial={{ y: `${-(row + 1) * 115}%` }} animate={view.line?.includes(i) ? { y: 0, ...wobble } : { y: ['', '0%', '-20%', '0%'].map((y) => y || `${-(row + 1) * 115}%`) }} transition={view.line?.includes(i) ? { ...forever, y: { duration: 0.3 } } : { duration: 0.35 + row * 0.05, times: [0, 0.65, 0.82, 1], ease: 'easeIn' }}>
                        <Disc seat={view.board[i]!} />
                      </motion.span>
                    )}
                  </AnimatePresence>
                </span>
              ))}
            </button>
          );
        })}
      </div>
      <div className="h-1" />
      <Status room={room} send={send}>{mine ? 'Kies een kolom' : room.opponent ? `${opponentName(room)} is aan zet` : 'De computer denkt na'}</Status>
    </>
  );
}
