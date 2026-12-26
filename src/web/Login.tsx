import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { motion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { pop } from './ui.tsx';
import { post, Problem, type Session } from './server.ts';

type Player = NonNullable<Session['player']>;
type Stage = 'start' | 'guest' | 'email' | 'code' | 'name' | 'busy' | 'done';

/** The game code in a scanned QR code or a shared link. */
export const linked = () => location.hash.match(/^#(\d{6})$/)?.[1] ?? '';

/** What went wrong while the device asked for a finger, face or PIN. */
function explain(err: unknown): string {
  if (err instanceof Problem) return err.message;
  const name = err instanceof Error ? err.name : '';
  if (name === 'InvalidStateError') return 'Dit toestel heeft al een passkey. Log daarmee in.';
  if (name === 'NotAllowedError' || name === 'AbortError') return 'Dat is niet gelukt. Probeer het gerust opnieuw.';
  return 'Dit toestel kan hier geen passkey gebruiken.';
}

export function Login({ signup, ended, onDone }: { signup: boolean; ended: boolean; onDone: (player: Player) => void }) {
  const [stage, setStage] = useState<Stage>(linked() ? 'guest' : 'start');
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState(linked);
  /** With a link only the name is left to fill in, unless the code turns out to be wrong. */
  const [scanned, setScanned] = useState(code !== '');
  const [name, setName] = useState('');
  /** True for a player who already chose a name on another device. */
  const [known, setKnown] = useState(false);
  const running = useRef(false);
  const [player, setPlayer] = useState<Player | null>(null);
  const [mayResend, setMayResend] = useState(false);

  /** Runs one step at a time, so a double tap does nothing extra; on trouble it shows why and returns to where the player can try again. */
  const step = (back: Stage, work: () => Promise<void>) => async (e?: { preventDefault: () => void }) => {
    e?.preventDefault();
    if (running.current) return;
    running.current = true;
    setError('');
    await work().catch((err) => {
      setError(explain(err));
      setStage(back);
    });
    running.current = false;
  };
  const finish = ({ player }: { player: Player }) => {
    setPlayer(player);
    setStage('done');
  };
  const login = step('start', async () => {
    setStage('busy');
    const optionsJSON = await post('/api/login/options');
    finish(await post('/api/login', { response: await startAuthentication({ optionsJSON }) }));
  });
  const visit = step('guest', async () => {
    const visitor = await post('/api/guest', { code, name }).catch((err) => {
      setScanned(false);
      throw err;
    });
    history.replaceState(null, '', '/');
    finish(visitor);
  });
  // A link that opens in a page that was here already does not load it again.
  useEffect(() => {
    const changed = () => linked() && location.reload();
    addEventListener('hashchange', changed);
    return () => removeEventListener('hashchange', changed);
  }, []);
  const askCode = step('email', async () => {
    await post('/api/code', { email });
    setCode('');
    setStage('code');
    setMayResend(false);
  });
  const register = async (back: Stage) =>
    step(back, async () => {
      setStage('busy');
      const optionsJSON = await post('/api/passkey/options', { name });
      finish(await post('/api/passkey', { response: await startRegistration({ optionsJSON }) }));
    })();
  const checkCode = step('code', async () => {
    const player = await post('/api/code/check', { code });
    setName(player.name ?? '');
    setKnown(player.name !== null);
    setStage('name');
  });

  useEffect(() => {
    if (stage !== 'code' || mayResend) return;
    const wait = setTimeout(() => setMayResend(true), 60_000);
    return () => clearTimeout(wait);
  }, [stage, mayResend]);
  useEffect(() => {
    if (!player) return;
    const go = setTimeout(() => onDone(player), 1300);
    return () => clearTimeout(go);
  }, [player]);

  const problem = error && <p role="alert" className="text-error">{error}</p>;
  const main = 'btn btn-primary push btn-xl border-0';
  return (
    <main className="flex min-h-dvh flex-col justify-between bg-accent lg:flex-row lg:items-center lg:justify-center lg:gap-24">
      <div className="px-7 pt-10 pb-8 text-white">
        <Toys />
        <h1 className="mt-4 text-[5.2rem] leading-[0.92] font-bold tracking-tight">Home<br />Games</h1>
      </div>
      <div className="min-h-[24rem] rounded-t-[2.2rem] bg-base-100 px-7 pt-8 pb-10 lg:w-[26rem] lg:rounded-[2.2rem]">
        {stage === 'start' && (
          <Panel title="Klaar om te spelen?">
            {ended && <p role="status" className="rounded-3xl bg-base-200 px-5 py-4">Je bezoek is voorbij. Vraag een nieuwe code om verder te spelen.</p>}
            <p className="text-base-content/80">Log in met je vingerafdruk, je gezicht of je pincode.</p>
            <button type="button" className={main} onClick={login}>Inloggen met passkey</button>
            {problem}
            <button type="button" className="btn btn-lg mt-2 bg-base-100" onClick={() => { setError(''); setCode(''); setScanned(false); setStage('guest'); }}>Ik heb een spelcode</button>
            {signup ? (
              <button type="button" className="btn btn-lg bg-base-100" onClick={() => { setError(''); setStage('email'); }}>Eerste keer op dit toestel?</button>
            ) : (
              <p className="mt-2 text-base-content/80">Een passkey maken kan nog niet. De beheerder moet eerst de mail instellen.</p>
            )}
          </Panel>
        )}
        {stage === 'guest' && (
          <Panel title="Speel mee als gast" onSubmit={visit}>
            {!scanned && <CodeField label="Spelcode van 6 cijfers" autoComplete="off" value={code} onChange={setCode} />}
            <Field label="Je naam" autoFocus={scanned} autoComplete="given-name" maxLength={20} value={name} onChange={setName} />
            {problem}
            <button type="submit" className={main}>Speel mee</button>
            <button type="button" className="btn btn-ghost btn-lg" onClick={() => { setError(''); setStage('start'); }}>Terug</button>
          </Panel>
        )}
        {stage === 'email' && (
          <Panel title="Leuk dat je er bent" onSubmit={askCode}>
            <Field label="Je e-mailadres" type="email" autoComplete="email" value={email} onChange={setEmail} />
            {problem}
            <button type="submit" className={main}>Stuur mij een code</button>
            <button type="button" className="btn btn-ghost btn-lg" onClick={() => { setError(''); setStage('start'); }}>Terug</button>
          </Panel>
        )}
        {stage === 'code' && (
          <Panel title="Kijk in je mailbox" onSubmit={checkCode}>
            <p className="text-base-content/80">Staat dit adres op de lijst, dan krijg je een mail met een code. Niets gekregen? Kijk ook bij je spam.</p>
            <CodeField label="Code van 6 cijfers" autoComplete="one-time-code" value={code} onChange={setCode} />
            {problem}
            <button type="submit" className={main}>Verder</button>
            <div className="flex flex-wrap justify-center gap-x-2">
              <button type="button" className="btn btn-ghost" onClick={() => { setError(''); setStage('email'); }}>Ander adres</button>
              <button type="button" className="btn btn-ghost" disabled={!mayResend} onClick={askCode}>{mayResend ? 'Nieuwe code' : 'Nieuwe code kan over een minuut'}</button>
            </div>
          </Panel>
        )}
        {stage === 'name' && (
          <Panel title={known ? `Hoi ${name}` : 'Hoe heet je?'} onSubmit={(e) => { e.preventDefault(); void register('name'); }}>
            {known ? <p className="text-base-content/80">Maak een passkey voor dit toestel.</p> : <Field label="Deze naam zien andere spelers" autoComplete="given-name" maxLength={20} value={name} onChange={setName} />}
            {problem}
            <button type="submit" className={main}>Maak mijn passkey</button>
            <button type="button" className="btn btn-ghost btn-lg" onClick={() => { setError(''); setStage('start'); }}>Terug</button>
          </Panel>
        )}
        {stage === 'busy' && (
          <div role="status" className="flex flex-col items-center gap-6 pt-10 text-center">
            <motion.svg aria-hidden="true" width="120" height="120" viewBox="0 0 24 24" fill="none" stroke="#2457d6" strokeWidth="1.7" strokeLinecap="round" animate={{ scale: [1, 1.12, 1] }} transition={{ repeat: Infinity, duration: 1 }}>
              <path d="M5 9a8 8 0 0 1 14 0M4 14c0-6 3-8 8-8s8 3 8 8v2M8 19c-1-2-1-3-1-5a5 5 0 0 1 10 0c0 3 0 4-1 6M12 14c0 3 0 5-1 7" />
            </motion.svg>
            <h2 className="text-3xl font-semibold">Even bevestigen op je toestel</h2>
          </div>
        )}
        {stage === 'done' && (
          <div role="status" className="flex flex-col items-center gap-6 pt-10 text-center">
            <motion.svg aria-hidden="true" width="120" height="120" viewBox="0 0 104 104" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={pop}>
              <circle cx="52" cy="52" r="52" fill="#0f7a50" />
              <motion.path d="M30 54 L46 70 L76 36" fill="none" stroke="#fff" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.2 }} />
            </motion.svg>
            <h2 className="text-4xl font-semibold">Hoi {player?.name}!</h2>
          </div>
        )}
      </div>
    </main>
  );
}

function Panel({ title, onSubmit, children }: { title: string; onSubmit?: (e: React.FormEvent) => void; children: ReactNode }) {
  const Tag = onSubmit ? motion.form : motion.div;
  return (
    <Tag className="flex flex-col gap-4" onSubmit={onSubmit} initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 22 }}>
      <h2 className="text-3xl font-semibold">{title}</h2>
      {children}
    </Tag>
  );
}

/** Also takes a pasted code with a space in it. */
export const CodeField = ({ onChange, ...input }: { label: string; autoComplete: string; value: string; onChange: (code: string) => void }) => (
  <Field {...input} inputMode="numeric" pattern="[0-9]{6}" onChange={(v) => onChange(v.replace(/\D/g, '').slice(0, 6))} className="font-display h-16 text-3xl tracking-[0.4em]" />
);

function Field({ label, onChange, className = 'h-14 text-lg', ...input }: { label: string; onChange: (value: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'>) {
  return (
    <label className="flex flex-col gap-2 font-extrabold">
      {label}
      <input required autoFocus {...input} onChange={(e) => onChange(e.target.value)} className={`input w-full border-[#8791b3] bg-[#f3f6fc] font-bold ${className}`} />
    </label>
  );
}

function Toys() {
  const bob = (delay: number) => ({ animate: { y: [0, -14, 0], rotate: [0, 5, 0] }, transition: { repeat: Infinity, duration: 3.6, delay, ease: 'easeInOut' as const } });
  return (
    <div aria-hidden="true" className="flex h-36 items-end gap-9">
      <motion.svg {...bob(0)} width="88" height="88" viewBox="0 0 96 96"><path d="M20 20 L76 76 M76 20 L20 76" stroke="#ff6b5e" strokeWidth="24" strokeLinecap="round" /></motion.svg>
      <motion.svg {...bob(-2)} width="80" height="112" viewBox="0 0 88 124"><rect x="2" y="2" width="84" height="120" rx="14" fill="#fff" /><rect x="9" y="9" width="70" height="106" rx="9" fill="#0f7a50" /><circle cx="44" cy="62" r="28" fill="#fff" /><text x="44" y="78" textAnchor="middle" className="font-display" fontWeight="700" fontSize="46" fill="#0f7a50">7</text></motion.svg>
      <motion.svg {...bob(-1)} width="100" height="100" viewBox="0 0 112 112"><circle cx="56" cy="56" r="40" fill="none" stroke="#ffc831" strokeWidth="24" /></motion.svg>
    </div>
  );
}
