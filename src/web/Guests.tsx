import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import type { Snapshot } from '../shared/protocol.ts';
import type { Send } from './server.ts';
import { Avatar, Invited, Modal, STATUS } from './ui.tsx';

const spaced = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;

/** The button in the lobby to let friends in, and the code with everyone who used it. */
export function Share({ state: { code, players, invite }, online, send }: { state: Snapshot; online: boolean; send: Send }) {
  const [open, setOpen] = useState(false);
  /** How sharing went, when the device has no screen for it. */
  const [outcome, setOutcome] = useState('');
  const guests = players.filter((p) => p.guest);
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
    const text = `Speel je mee? Ga naar ${location.origin} en vul spelcode ${code} in.`;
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
        <button type="button" className="btn btn-secondary btn-lg w-full max-w-md" onClick={show}>
          {code ? `Gasten: ${guests.length} · code ${spaced(code)}` : 'Delen met gasten'}
        </button>
      ) : (
        <p role="status" className="w-full max-w-md rounded-3xl bg-neutral px-5 py-3 text-neutral-content"><strong>Geen verbinding.</strong> Alleen spelen kan gewoon. Samen spelen en gasten komen vanzelf terug.</p>
      )}
      <Modal open={open && code !== null} label="Je gasten" onClose={() => setOpen(false)}>
        <h2 className="text-3xl font-semibold">Je gasten</h2>
        {code && (
          <>
            <p>Laat ze naar <strong className="break-all">{location.host}</strong> gaan en deze spelcode invullen:</p>
            <p className="font-display rounded-3xl bg-base-200 py-4 text-center text-5xl font-bold">{spaced(code)}</p>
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

const WAIT = { online: 'kiest een spel', playing: 'is aan het spelen. Nog even geduld.', offline: 'is even weg' };

/** Where a guest waits until the host picks a game. */
export function Visit({ state, host, send, onStop }: { state: Snapshot; host: NonNullable<Snapshot['host']>; send: Send; onStop: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-5 p-5 pt-7">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-3 text-xl font-extrabold"><Avatar name={state.me.name} />Hoi {state.me.name}</div>
        <button type="button" className="btn btn-ghost" onClick={onStop}>Stoppen</button>
      </header>
      <div className="m-auto flex flex-col items-center gap-6 text-center">
        <motion.span animate={{ scale: [1, 1.12, 1] }} transition={{ repeat: Infinity, duration: 1.1 }}><Avatar name={host.name} size={120} /></motion.span>
        <div role="status"><h1 className="text-4xl font-semibold">{host.name} {WAIT[host.status]}</h1></div>
      </div>
      <Invited invite={state.invite} send={send} />
    </main>
  );
}
