import { motion, PresenceContext } from 'motion/react';
import type { CSSProperties, ReactNode } from 'react';
import type { Strike } from './replay.ts';

const TILT = 50;
const FIRE = ['#ffc831', '#ff6b5e', '#ffffff', '#ffa24c'], FOAM = ['#ffffff', '#c9f1fa', '#8fd8e8'];
/** Stands up straight on the tilted sea, facing the player. */
const upright: CSSProperties = { transform: `rotateX(${-TILT}deg)` };
const deep: CSSProperties = { transformStyle: 'preserve-3d' };

interface Props {
  strike: Strike | null;
  landed: boolean;
  /** How long a shot flies, in seconds. */
  fly: number;
  calm: boolean;
  /** The place of the cell, and the ship that goes down with its place. */
  cell: CSSProperties | null;
  ship: { place: CSSProperties; down: boolean; picture: ReactNode } | null;
  /** From the player to the horizon, or the other way round. */
  away: boolean;
  children: ReactNode;
}
/** A sea that leans back while a shot is on its way, and shakes when it hits. */
export function Leaning({ strike, landed, fly, calm, cell, ship, away, children }: Props) {
  const moving = strike && !calm;
  return (
    <div style={{ perspective: '50rem' }}>
      <motion.div style={deep} animate={{ rotateX: moving ? TILT : 0, scale: moving ? 0.92 : 1, x: moving && landed && strike.hit ? [0, -12, 11, -8, 6, -3, 0] : 0 }} transition={{ duration: 0.4, ease: 'easeOut' }}>
        {children}
        {/* After loading the page in the middle of a game, the page around it skips how things start to move. Not here. */}
        <PresenceContext.Provider value={null}>
          {moving && (
            <div key={`${strike.by} ${strike.at}`} aria-hidden="true" className="pointer-events-none absolute inset-0" style={deep}>
              <div className="absolute" style={{ ...cell!, ...deep }}>{landed ? <Impact hit={strike.hit} /> : <Rocket fly={fly} away={away} />}</div>
              {landed && ship && (
                <motion.div className="absolute" style={ship.place} initial={{ z: 12 }} animate={{ z: [12, 34, -70], [ship.down ? 'rotateX' : 'rotateY']: [0, 24, 38] }} transition={{ duration: 0.95, ease: 'easeIn' }}>
                  {ship.picture}
                </motion.div>
              )}
            </div>
          )}
        </PresenceContext.Provider>
      </motion.div>
    </div>
  );
}

function Rocket({ fly, away }: { fly: number; away: boolean }) {
  const start = away ? 180 : -180;
  return (
    <>
      <motion.span className="absolute -inset-1/4 rounded-full border-4 border-primary" initial={{ scale: 2.2, opacity: 0 }} animate={{ scale: 0.9, opacity: 1 }} transition={{ duration: fly }} />
      <motion.span className="absolute inset-0 rounded-full bg-black" initial={{ y: start, scale: 2.6, opacity: 0.1 }} animate={{ y: 0, scale: 0.7, opacity: 0.6 }} transition={{ duration: fly, ease: 'linear' }} />
      <motion.div className="absolute inset-0" style={deep} initial={{ y: start, z: 120 }} animate={{ y: 0, z: [120, 230, 0] }} transition={{ duration: fly, ease: 'linear', z: { duration: fly, times: [0, 0.35, 1], ease: ['easeOut', 'easeIn'] } }}>
        <div className="absolute bottom-1/2 left-1/2 h-24 w-8 -translate-x-1/2 origin-bottom" style={upright}>
          <svg viewBox="0 0 32 96" className="h-full w-full overflow-visible">
            <motion.path d="M8 26 Q16 -22 24 26Z" fill="#ffa24c" style={{ originY: 1 }} animate={{ scaleY: [1, 1.5, 0.9, 1.3, 1] }} transition={{ repeat: Infinity, duration: 0.25 }} />
            <path d="M6 40 L0 22 H32 L26 40Z" fill="#ff6b5e" stroke="#1b1f3b" strokeWidth="3" strokeLinejoin="round" />
            <path d="M7 26 H25 V68 Q24 86 16 95 Q8 86 7 68Z" fill="#f4f6fb" stroke="#1b1f3b" strokeWidth="3" />
            <path d="M7 68 H25 Q24 86 16 95 Q8 86 7 68Z" fill="#ff6b5e" stroke="#1b1f3b" strokeWidth="3" />
          </svg>
        </div>
      </motion.div>
    </>
  );
}

function Impact({ hit }: { hit: boolean }) {
  const colours = hit ? FIRE : FOAM, count = hit ? 22 : 14;
  return (
    <>
      {[0, 0.15].map((delay) => (
        <motion.span key={delay} className={`absolute inset-0 rounded-full border-4 ${hit ? 'border-primary' : 'border-white'}`} initial={{ scale: 0.4, opacity: 1 }} animate={{ scale: hit ? 5 : 3.4, opacity: 0 }} transition={{ duration: 0.8, delay, ease: 'easeOut' }} />
      ))}
      <div className="absolute inset-0" style={upright}>
        {hit ? (
          <motion.span className="absolute -inset-full rounded-full bg-[radial-gradient(#ffffff_15%,#ffc831_40%,#ff6b5e_70%)]" initial={{ scale: 0.2, opacity: 1 }} animate={{ scale: 1.5, opacity: 0 }} transition={{ duration: 0.55, ease: 'easeOut' }} />
        ) : (
          <motion.span className="absolute bottom-1/2 left-1/4 h-28 w-1/2 origin-bottom rounded-t-full bg-white/90" initial={{ scaleY: 0 }} animate={{ scaleY: [0, 1, 0] }} transition={{ duration: 0.8, times: [0, 0.35, 1] }} />
        )}
        {Array.from({ length: count }, (_, i) => {
          const angle = (Math.PI * i) / (count - 1), far = (hit ? 60 : 35) + ((i * 37) % 60);
          return <motion.span key={i} className="absolute top-1/2 left-1/2 size-2.5 rounded-full" style={{ background: colours[i % colours.length] }} initial={{ x: 0, y: 0 }} animate={{ x: Math.cos(angle) * far, y: [0, -Math.sin(angle) * far * 1.5 - 15, 10], opacity: [1, 1, 0] }} transition={{ duration: 0.9, ease: 'easeOut' }} />;
        })}
      </div>
    </>
  );
}
