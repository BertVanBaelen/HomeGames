import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { title } from '../shared/games/index.ts';
import type { PlanState, PlanView } from '../shared/protocol.ts';
import { usePush } from './push.ts';
import type { Send } from './server.ts';
import { Avatar } from './ui.tsx';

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

export function PushButton() {
  const { state, failed, toggle } = usePush();
  if (state === null || state === 'unsupported') return null;
  if (state === 'install') return <p className="w-full max-w-md font-extrabold">Zet eerst de app op je beginscherm</p>;
  if (state === 'denied') return <p className="w-full max-w-md font-extrabold">Meldingen zijn geweigerd. Sta ze toe in de instellingen van je browser.</p>;
  return (
    <div className="w-full max-w-md">
      <button type="button" className="btn btn-lg w-full border-0 bg-base-100" onClick={toggle}>
        {state === 'on' ? 'Meldingen uitzetten' : 'Meldingen aanzetten'}
      </button>
      <p role="status" className="text-center empty:hidden">{failed && 'Meldingen lukken nu niet. Probeer het later opnieuw.'}</p>
    </div>
  );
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
