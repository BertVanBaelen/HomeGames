import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { GAMES, WITH_REGION, type GameId, type Snapshot } from '../shared/protocol.ts';
import { CONTINENTS, WORLD } from '../shared/regions.ts';
import type { Send } from './server.ts';
import { Avatar, pop } from './ui.tsx';

const STATUS = { online: 'Online', playing: 'Speelt', offline: 'Niet online' };
const ART: Record<GameId, ReactNode> = {
  oxo: <><path d="M14 22 L58 66 M58 22 L14 66" stroke="#fff" strokeWidth="17" strokeLinecap="round" /><circle cx="94" cy="66" r="25" fill="none" stroke="#ffc831" strokeWidth="17" /></>,
  uno: <g stroke="#fff" strokeWidth="5"><rect x="22" y="18" width="52" height="78" rx="9" fill="#2457d6" transform="rotate(-20 48 96)" /><rect x="40" y="12" width="52" height="78" rx="9" fill="#0f7a50" /><rect x="58" y="18" width="52" height="78" rx="9" fill="#d92f38" transform="rotate(20 84 96)" /></g>,
  vier: <>{['....r', '.yr.y', 'yrr.r'].flatMap((row, y) => [...row].map((c, x) => <circle key={`${x}${y}`} cx={16 + x * 25} cy={20 + y * 33} r="11" fill={{ r: '#ff6b5e', y: '#ffc831' }[c] ?? '#163a96'} />))}</>,
  vlaggen: <><path d="M16 10 V104" stroke="#fff" strokeWidth="9" strokeLinecap="round" /><path d="M22 14 H52 V74 H22Z" fill="#1b1f3b" /><path d="M52 14 H82 V74 H52Z" fill="#ffc831" /><path d="M82 14 H112 V74 H82Z" fill="#ff6b5e" /></>,
  landen: <><circle cx="52" cy="62" r="42" fill="#8fb3ff" /><path d="M22 34 Q40 26 52 36 T48 58 T26 66 T11 56 Q12 42 22 34Z M58 70 Q76 60 90 74 Q84 94 66 100 Q52 88 58 70Z" fill="#7cd4b4" /><path d="M92 74 Q70 46 72 30 A20 20 0 0 1 112 30 Q114 46 92 74Z" fill="#ff6b5e" stroke="#fff" strokeWidth="5" /><circle cx="92" cy="31" r="8" fill="#fff" /></>,
};

/** Kept while you play, so the next game starts with the same choice. */
let lastRegion = WORLD;
const title = (game: GameId, region: string | null) => (region && region !== WORLD ? `${GAMES[game]} (${region})` : GAMES[game]);

export function Lobby({ state, notice, send, onLogout }: { state: Snapshot; notice: object | null; send: Send; onLogout: () => void }) {
  const { me, players, invite } = state;
  const [game, setGame] = useState<GameId | null>(null);
  const [region, setRegion] = useState(lastRegion);
  lastRegion = region;
  const dialog = useRef<HTMLDialogElement>(null);
  const waiting = invite?.dir === 'out';
  const open = waiting || game !== null;
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  // A new invite, or a notice why something is not possible, closes the choice.
  const invited = invite && `${invite.dir} ${invite.name}`;
  useEffect(() => setGame(null), [invited, notice]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-5 p-5 pt-7">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-3 text-xl font-extrabold"><Avatar name={me.name} />Hoi {me.name}</div>
        <button type="button" className="btn btn-ghost" onClick={onLogout}>Uitloggen</button>
      </header>
      <h1 className="text-[2.7rem] leading-tight font-bold tracking-tight">Wat spelen we?</h1>
      <div className="grid grid-cols-2 gap-x-4 gap-y-5 lg:grid-cols-5">
        {(Object.keys(GAMES) as GameId[]).map((id, i) => (
          <motion.button
            key={id}
            type="button"
            onClick={() => setGame(id)}
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ ...pop, delay: i * 0.06 }}
            whileHover={{ y: -5, rotate: -1.5 }}
            whileTap={{ scale: 0.95 }}
            className={`game-${id} font-display flex h-50 cursor-pointer flex-col items-start justify-between rounded-[1.8rem] bg-(--g) p-4 text-left text-2xl font-semibold text-(--gi) shadow-[0_7px_0_var(--gd)] max-lg:last:col-span-2 short:h-42`}
          >
            <svg aria-hidden="true" width="132" height="110" viewBox="0 0 132 110">{ART[id]}</svg>
            {GAMES[id]}
          </motion.button>
        ))}
      </div>

      <AnimatePresence>
        {invite?.dir === 'in' && (
          <motion.section role="alert" initial={{ y: 120, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 120, opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 20 }} className="sticky bottom-4 mx-auto mt-auto flex w-full max-w-md flex-col gap-4 rounded-box bg-base-100 p-5 shadow-xl">
            <div className="flex items-center gap-3 text-lg">
              <motion.span animate={{ rotate: [0, -12, 12, 0] }} transition={{ repeat: Infinity, duration: 1.2, repeatDelay: 0.8 }}><Avatar name={invite.name} /></motion.span>
              {invite.name} daagt je uit voor {title(invite.game, invite.region)}
            </div>
            <div className="flex gap-3">
              <button type="button" className="btn btn-secondary btn-lg flex-1" onClick={() => send({ t: 'answer', yes: true })}>Speel mee</button>
              <button type="button" className="btn btn-lg flex-1 bg-base-100" onClick={() => send({ t: 'answer', yes: false })}>Nu niet</button>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <dialog ref={dialog} className="modal modal-bottom sm:modal-middle" aria-label="Kies met wie je speelt" onCancel={(e) => { e.preventDefault(); waiting ? send({ t: 'cancel' }) : setGame(null); }}>
        <div className="modal-box flex flex-col gap-3">
          {waiting ? (
            <div role="status" className="flex flex-col items-center gap-5 py-4 text-center text-xl">
              <motion.span animate={{ scale: [1, 1.12, 1] }} transition={{ repeat: Infinity, duration: 1.1 }}><Avatar name={invite.name} size={96} /></motion.span>
              Wachten tot {invite.name} ja zegt
              <button type="button" className="btn btn-lg bg-base-100" onClick={() => send({ t: 'cancel' })}>Annuleren</button>
            </div>
          ) : (
            game && (
              <>
                <h2 className="mb-1 text-3xl font-semibold">{GAMES[game]}</h2>
                {WITH_REGION.includes(game) && (
                  <label className="mb-1 flex flex-col gap-2 font-extrabold">
                    Welke landen?
                    <select className="select h-14 w-full border-[#8791b3] text-lg font-bold" value={region} onChange={(e) => setRegion(e.target.value)}>
                      <option>{WORLD}</option>
                      {CONTINENTS.map((c) => (
                        <optgroup key={c.name} label={c.name}>
                          <option value={c.name}>{c.regions.length ? `Heel ${c.name}` : c.name}</option>
                          {c.regions.map((r) => <option key={r}>{r}</option>)}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                )}
                <button type="button" className="btn btn-primary btn-xl justify-between border-0" onClick={() => send({ t: 'solo', game, region })}>
                  {WITH_REGION.includes(game) ? 'Alleen spelen' : 'Tegen de computer'}<span aria-hidden="true">→</span>
                </button>
                {players.map((p) => (
                  <button key={p.id} type="button" disabled={p.status !== 'online'} onClick={() => send({ t: 'invite', game, region, to: p.id })} className="btn btn-xl justify-between border-0 bg-base-200 disabled:bg-base-200/60 disabled:text-base-content/70">
                    <span className="min-w-0 truncate">{p.status === 'online' ? `Samen met ${p.name}` : p.name}</span>
                    <span className="text-base">{STATUS[p.status]}</span>
                  </button>
                ))}
                {players.length === 0 && <p className="py-2">Er zijn nog geen andere spelers. Zodra iemand zich aanmeldt, zie je die hier.</p>}
              </>
            )
          )}
        </div>
        <button type="button" className="modal-backdrop" aria-label="Sluiten" onClick={() => (waiting ? send({ t: 'cancel' }) : setGame(null))} />
      </dialog>
    </main>
  );
}
