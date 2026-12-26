import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { encode } from 'uqr';
import type { Snapshot } from '../shared/protocol.ts';
import { CodeField } from './Login.tsx';
import { post, Problem, type Send } from './server.ts';
import { Avatar, Invited, Lost, Modal, STATUS } from './ui.tsx';

const spaced = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;
/** Opens the page with this code filled in. What comes after the # never leaves the device, so it is in no log. */
const linkFor = (code: string) => `${location.origin}/#${code}`;

/** For the camera of someone who sits next to you. */
function QrCode({ text }: { text: string }) {
  // Cameras need the white edge of four squares.
  const { size, data } = useMemo(() => encode(text, { border: 4 }), [text]);
  return (
    <svg role="img" aria-label="QR-code om mee te spelen" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className="mx-auto w-56 shrink-0 rounded-3xl border-2 border-base-300 bg-white">
      <path fill="#1b1f3b" d={data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('')} />
    </svg>
  );
}

/** The button in the lobby to let friends in, and the code with everyone who used it. */
export function Share({ state: { code, players, invite }, online, send }: { state: Snapshot; online: boolean; send: Send }) {
  const [open, setOpen] = useState(false);
  /** How sharing went, when the device has no screen for it. */
  const [outcome, setOutcome] = useState('');
  const guests = players.filter((p) => p.visits);
  const invited = invite !== null;
  useEffect(() => {
    if (invited || code === null) setOpen(false);
  }, [invited, code]);
  const show = () => {
    setOutcome('');
    setOpen(true);
    send({ t: 'share' });
  };
  const pass = async () => {
    const text = `Speel je mee? Tik op ${linkFor(code!)} en vul je naam in. Lukt dat niet, gebruik dan spelcode ${code}.`;
    try {
      if (navigator.share) return await navigator.share({ text });
    } catch (err) {
      // The player closed the share screen.
      if ((err as Error).name === 'AbortError') return;
    }
    setOutcome(await navigator.clipboard.writeText(text).then(() => 'Gekopieerd. Plak het in een bericht.', () => 'Delen lukt hier niet. Stuur het adres en de code zelf door.'));
  };
  return (
    <>
      {online ? (
        <button type="button" className="btn btn-secondary btn-lg max-w-md flex-1 px-3" onClick={show}>
          {code ? `Gasten: ${guests.length} · ${spaced(code)}` : 'Delen met gasten'}
        </button>
      ) : (
        <p role="status" className="w-full max-w-md rounded-3xl bg-neutral px-5 py-3 text-neutral-content"><strong>Geen verbinding.</strong> Alleen spelen kan gewoon. Samen spelen en gasten komen vanzelf terug.</p>
      )}
      <Modal open={open && code !== null} label="Je gasten" onClose={() => setOpen(false)}>
        <h2 className="text-3xl font-semibold">Je gasten</h2>
        {code && (
          <>
            <p>Laat ze deze code scannen. Dan vullen ze enkel nog hun naam in.</p>
            <QrCode text={linkFor(code)} />
            <p>Of laat ze naar <strong className="break-all">{location.host}</strong> gaan en deze spelcode invullen:</p>
            <p className="font-display rounded-3xl bg-base-200 py-3 text-center text-4xl font-bold">{spaced(code)}</p>
            <button type="button" className="btn btn-primary push btn-xl border-0" onClick={pass}>Deel link en code</button>
            <p role="status" className="text-center empty:hidden">{outcome}</p>
            <ul aria-live="polite" className="flex flex-col gap-2 py-2">
              {guests.map((g) => (
                <motion.li key={g.id} initial={{ x: -30, opacity: 0 }} animate={{ x: 0, opacity: 1 }} className="flex items-center gap-3 text-lg">
                  <Avatar name={g.name} size={40} />
                  <span className="min-w-0 flex-1 truncate font-extrabold">{g.name}</span>
                  {STATUS[g.status]}
                </motion.li>
              ))}
              {guests.length === 0 && <li>Er is nog niemand. Je mag deze site gerust even verlaten om de code door te sturen.</li>}
            </ul>
            <button type="button" className="btn btn-lg bg-base-100" onClick={() => send({ t: 'unshare' })}>Stoppen met delen</button>
          </>
        )}
      </Modal>
    </>
  );
}

/** Brings someone with an account to the player who shares this code. The server tells the page what comes next. */
export async function enter(code: string, { me, code: own }: Snapshot) {
  if (code === own) throw new Problem('Dit is je eigen code. Laat iemand anders ze gebruiken.');
  await post('/api/guest', { code, name: me.name });
}

/** For who got a code and did not scan it. */
export function Enter({ state }: { state: Snapshot }) {
  const [open, setOpen] = useState(false), [code, setCode] = useState(''), [error, setError] = useState('');
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    enter(code, state).catch((err: Error) => setError(err.message));
  };
  return (
    <>
      <button type="button" className="btn btn-ghost btn-lg w-28 px-1 text-base leading-tight whitespace-normal sm:w-auto" onClick={() => { setCode(''); setError(''); setOpen(true); }}>Ik heb een spelcode</button>
      <Modal open={open && !state.invite} label="Speel mee met een code" onClose={() => setOpen(false)}>
        {open && (
          <form className="flex flex-col gap-4" onSubmit={submit}>
            <h2 className="text-3xl font-semibold">Speel mee</h2>
            <CodeField label="Spelcode van 6 cijfers" autoComplete="off" value={code} onChange={setCode} />
            {error && <p role="alert" className="text-error">{error}</p>}
            <button type="submit" className="btn btn-primary push btn-xl border-0">Speel mee</button>
          </form>
        )}
      </Modal>
    </>
  );
}

const WAIT = { online: 'kiest een spel', playing: 'is aan het spelen. Nog even geduld.', offline: 'is even weg' };

/** Where you wait after coming in with a code, until the host picks a game. */
export function Visit({ state, host, lost, send, onStop }: { state: Snapshot; host: NonNullable<Snapshot['host']>; lost: boolean; send: Send; onStop: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-5 p-5 pt-7">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-3 text-xl font-extrabold"><Avatar name={state.me.name} />Hoi {state.me.name}</div>
        <button type="button" className="btn btn-ghost" onClick={onStop}>Stoppen</button>
      </header>
      {lost && <Lost />}
      <div className="m-auto flex flex-col items-center gap-6 text-center">
        <motion.span animate={{ scale: [1, 1.12, 1] }} transition={{ repeat: Infinity, duration: 1.1 }}><Avatar name={host.name} size={120} /></motion.span>
        <div role="status"><h1 className="text-4xl font-semibold">{host.name} {WAIT[host.status]}</h1></div>
      </div>
      <Invited invite={state.invite} send={send} />
    </main>
  );
}
