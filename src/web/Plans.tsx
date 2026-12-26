import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { title } from '../shared/games/index.ts';
import type { PlanState, PlanView } from '../shared/protocol.ts';
import { usePush } from './push.ts';
import type { Send } from './server.ts';
import { Avatar, IconButton } from './ui.tsx';

export const clock = (at: number) => new Date(at).toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' });
const until = (at: number) => {
  const ms = at - Date.now();
  if (ms <= 0) return 'Het is zover';
  const n = Math.max(1, Math.round(ms / 60_000));
  return `Nog ${n} ${n === 1 ? 'minuut' : 'minuten'}`;
};

const WHY: Record<NonNullable<PlanView['blocked']>, (name: string) => string> = {
  away: (name) => `Start zodra ${name} online is`,
  busy: (name) => `${name} is nog aan het spelen`,
  self: () => 'Stop eerst je spel',
};
const ENDED: Partial<Record<PlanState, (name: string) => string>> = {
  declined: (name) => `${name} doet niet mee`,
  unanswered: (name) => `${name} heeft niet geantwoord`,
  cancelled: (name) => `${name} heeft geannuleerd`,
};

/** Only there while notifications can still be turned on. */
export function PushButton({ say }: { say: (text: string) => void }) {
  const turnOn = usePush(say);
  return turnOn && <IconButton label="Meldingen aanzetten" onClick={turnOn}><path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20h4M4 3l16 18" /></IconButton>;
}

/** Makes the minutes on the cards count down. */
function useClock() {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(timer);
  }, []);
}

/** The planned games in the lobby. What still waits for your own answer is shown by `Incoming`. */
export function Appointments({ plans, online, send }: { plans: PlanView[]; online: boolean; send: Send }) {
  useClock();
  const mine = plans.filter((p) => !(p.dir === 'in' && p.state === 'open'));
  if (!mine.length) return null;
  return (
    <section aria-label="Afspraken" className="flex w-full max-w-md flex-col gap-3 self-center">
      <h2 className="text-2xl font-semibold">Afspraken</h2>
      <ul className="flex flex-col gap-3">
        {mine.map((p) => {
          const ended = ENDED[p.state];
          return (
            <li key={p.id} className="flex flex-col gap-2 rounded-box bg-base-100 p-4">
              <div className="flex justify-between gap-3 text-lg">
                <span className="min-w-0 font-extrabold">{title(p)} met {p.name}</span>
                <span className="shrink-0">om {clock(p.at)}</span>
              </div>
              {ended ? (
                <div className="flex items-center justify-between gap-3">
                  <p>{ended(p.name)}</p>
                  {online && <button type="button" className="btn btn-ghost btn-circle" aria-label="Weghalen" onClick={() => send({ t: 'plan-dismiss', plan: p.id })}>✕</button>}
                </div>
              ) : (
                <>
                  <p>{until(p.at)}</p>
                  {p.state === 'open' && <p>Wacht op antwoord</p>}
                  {p.state === 'accepted' && p.blocked && <p>{WHY[p.blocked](p.name)}</p>}
                  {online && (
                    <div className="flex gap-3">
                      {p.state === 'accepted' && <button type="button" className="btn btn-primary btn-lg flex-1 border-0" disabled={p.blocked !== null} onClick={() => send({ t: 'plan-start', plan: p.id })}>Start</button>}
                      <button type="button" className="btn btn-lg flex-1 border-0 bg-base-200" onClick={() => send({ t: 'plan-cancel', plan: p.id })}>Annuleren</button>
                    </div>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Invites for later that wait for your answer: on every screen, because a tap on a notification lands anywhere. */
export function Incoming({ plans, send }: { plans: PlanView[]; send: Send }) {
  const asked = plans.filter((p) => p.dir === 'in' && p.state === 'open');
  return (
    <AnimatePresence>
      {asked.length > 0 && (
        <motion.section role="alert" initial={{ y: 120, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 120, opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 20 }} className="sticky bottom-4 z-40 mx-auto flex w-full max-w-md flex-col gap-3 px-4">
          {asked.map((p) => (
            <div key={p.id} className="flex flex-col gap-3 rounded-box bg-base-100 p-5 shadow-xl">
              <div className="flex items-center gap-3 text-lg">
                <Avatar name={p.name} />
                <span>{p.name} wil om {clock(p.at)} {title(p)} spelen</span>
              </div>
              <div className="flex gap-3">
                <button type="button" className="btn btn-secondary btn-lg flex-1" onClick={() => send({ t: 'plan-answer', plan: p.id, yes: true })}>Accepteren</button>
                <button type="button" className="btn btn-lg flex-1 border-0 bg-base-200" onClick={() => send({ t: 'plan-answer', plan: p.id, yes: false })}>Afwijzen</button>
              </div>
            </div>
          ))}
        </motion.section>
      )}
    </AnimatePresence>
  );
}
