import { motion } from 'motion/react';
import { useEffect, useState, type ReactNode } from 'react';
import { games } from '../shared/games/index.ts';
import { DELAYS, GAMES, WITH_REGION, type Choice, type GameId, type Notice, type Snapshot } from '../shared/protocol.ts';
import { CONTINENTS, WORLD } from '../shared/regions.ts';
import { Share } from './Guests.tsx';
import { Install } from './Install.tsx';
import { Appointments, clock, PushButton } from './Plans.tsx';
import type { Send } from './server.ts';
import { Sliders, SettingsModal, useSettings } from './settings.tsx';
import { Avatar, Invited, Modal, pop, STATUS } from './ui.tsx';

const ART: Record<GameId, ReactNode> = {
  oxo: <><path d="M14 22 L58 66 M58 22 L14 66" stroke="#fff" strokeWidth="17" strokeLinecap="round" /><circle cx="94" cy="66" r="25" fill="none" stroke="#ffc831" strokeWidth="17" /></>,
  uno: <g stroke="#fff" strokeWidth="5"><rect x="22" y="18" width="52" height="78" rx="9" fill="#2457d6" transform="rotate(-20 48 96)" /><rect x="40" y="12" width="52" height="78" rx="9" fill="#0f7a50" /><rect x="58" y="18" width="52" height="78" rx="9" fill="#d92f38" transform="rotate(20 84 96)" /></g>,
  vier: <>{['....r', '.yr.y', 'yrr.r'].flatMap((row, y) => [...row].map((c, x) => <circle key={`${x}${y}`} cx={16 + x * 25} cy={20 + y * 33} r="11" fill={{ r: '#ff6b5e', y: '#ffc831' }[c] ?? '#163a96'} />))}</>,
  zeeslag: <><path d="M56 34 V18 M80 40 V26" stroke="#1b1f3b" strokeWidth="6" strokeLinecap="round" /><path d="M58 8 L82 16 L58 24Z" fill="#ffc831" /><path d="M34 34 H72 V46 H94 V62 H34Z" fill="#fff" /><path d="M8 60 H124 L108 90 H26Z" fill="#ff6b5e" /><g fill="#fff"><circle cx="42" cy="74" r="5" /><circle cx="66" cy="74" r="5" /><circle cx="90" cy="74" r="5" /></g><path d="M4 92 Q17 80 30 92 T56 92 T82 92 T108 92 T134 92 V106 H4Z" fill="#8fb3ff" /></>,
  vlaggen: <><path d="M16 10 V104" stroke="#fff" strokeWidth="9" strokeLinecap="round" /><path d="M22 14 H52 V74 H22Z" fill="#1b1f3b" /><path d="M52 14 H82 V74 H52Z" fill="#ffc831" /><path d="M82 14 H112 V74 H82Z" fill="#ff6b5e" /></>,
  landen: <><circle cx="52" cy="62" r="42" fill="#8fb3ff" /><path d="M22 34 Q40 26 52 36 T48 58 T26 66 T11 56 Q12 42 22 34Z M58 70 Q76 60 90 74 Q84 94 66 100 Q52 88 58 70Z" fill="#7cd4b4" /><path d="M92 74 Q70 46 72 30 A20 20 0 0 1 112 30 Q114 46 92 74Z" fill="#ff6b5e" stroke="#fff" strokeWidth="5" /><circle cx="92" cy="31" r="8" fill="#fff" /></>,
};

/** Kept while you play, so the next game starts with the same choice. */
let lastRegion = WORLD;

interface Props {
  state: Snapshot;
  online: boolean;
  notice: Notice | null;
  send: Send;
  onAlone: (choice: Choice) => void;
  onLogout: () => void;
}
export function Lobby({ state, online, notice, send, onAlone, onLogout }: Props) {
  const { me, players, invite } = state;
  const [game, setGame] = useState<GameId | null>(null);
  const [region, setRegion] = useState(lastRegion);
  lastRegion = region;
  const settings = useSettings(me.id), [adjusting, setAdjusting] = useState(false);
  const type = game && settings.of(game).type;
  /** Minutes from now; 0 is right now. */
  const [later, setLater] = useState(0);
  const waiting = invite?.dir === 'out';
  const close = () => (waiting ? send({ t: 'cancel' }) : setGame(null));
  // A new invite, or a notice why something is not possible, closes the choice.
  const invited = invite && `${invite.dir} ${invite.name}`;
  useEffect(() => {
    if (invited) setGame(null);
  }, [invited]);
  useEffect(() => {
    if (notice && !notice.info) setGame(null);
  }, [notice]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-5 p-5 pt-7">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-3 text-xl font-extrabold"><Avatar name={me.name} />Hoi {me.name}</div>
        {online && <button type="button" className="btn btn-ghost" onClick={onLogout}>Uitloggen</button>}
      </header>
      <h1 className="text-[2.7rem] leading-tight font-bold tracking-tight">Wat spelen we?</h1>
      <div className="flex flex-col items-center gap-3 sm:flex-row">
        <Share state={state} online={online} send={send} />
        <Install />
        <PushButton />
      </div>
      <Appointments plans={state.plans} online={online} send={send} />
      <div className="grid grid-cols-2 gap-x-4 gap-y-5 lg:grid-cols-3">
        {(Object.keys(GAMES) as GameId[]).map((id, i) => (
          <motion.button
            key={id}
            type="button"
            onClick={() => { setGame(id); setAdjusting(false); setLater(0); }}
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ ...pop, delay: i * 0.06 }}
            whileHover={{ y: -5, rotate: -1.5 }}
            whileTap={{ scale: 0.95 }}
            className={`game-${id} font-display flex h-50 cursor-pointer flex-col items-start justify-between rounded-[1.8rem] bg-(--g) p-4 text-left text-2xl font-semibold text-(--gi) shadow-[0_7px_0_var(--gd)] short:h-42`}
          >
            <svg aria-hidden="true" width="132" height="110" viewBox="0 0 132 110">{ART[id]}</svg>
            {GAMES[id]}
          </motion.button>
        ))}
      </div>

      <Invited invite={invite} send={send} />

      <Modal open={waiting || game !== null} label="Kies met wie je speelt" onClose={close}>
        {waiting ? (
          <div role="status" className="flex flex-col items-center gap-5 py-4 text-center text-xl">
            <motion.span animate={{ scale: [1, 1.12, 1] }} transition={{ repeat: Infinity, duration: 1.1 }}><Avatar name={invite.name} size={96} /></motion.span>
            Wachten tot {invite.name} ja zegt
            <button type="button" className="btn btn-lg bg-base-100" onClick={() => send({ t: 'cancel' })}>Annuleren</button>
          </div>
        ) : (
          game && type && (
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
              <button type="button" className="btn btn-xl justify-between border-0 bg-base-200 text-left" onClick={() => setAdjusting(true)}>
                <span>Instellingen<span className="block font-sans text-base font-bold">Versie: {games[game].types[type].name}</span></span>
                <Sliders />
              </button>
              <button type="button" className="btn btn-primary btn-xl justify-between border-0" onClick={() => onAlone({ game, region, type })}>
                {WITH_REGION.includes(game) ? 'Alleen spelen' : 'Tegen de computer'}<span aria-hidden="true">→</span>
              </button>
              {online && players.some((p) => !p.guest) && (
                <fieldset className="flex flex-col font-extrabold">
                  <legend className="mb-2">Wanneer?</legend>
                  <div className="join w-full">
                    {[0, ...DELAYS].map((minutes) => (
                      <input key={minutes} type="radio" name="wanneer" className="btn join-item flex-1 px-1" aria-label={minutes === 0 ? 'Nu' : minutes === 60 ? '60 min' : String(minutes)} checked={later === minutes} onChange={() => setLater(minutes)} />
                    ))}
                  </div>
                </fieldset>
              )}
              <div aria-live="polite" className="flex flex-col gap-3 empty:hidden">
                {!online && <p className="py-2">Samen spelen kan weer zodra er verbinding is.</p>}
                {online && later > 0 && players.filter((p) => !p.guest).map((p) => (
                  <button key={p.id} type="button" onClick={() => { send({ t: 'plan', game, region, type, to: p.id, in: later }); setGame(null); }} className="btn btn-xl justify-between border-0 bg-base-200">
                    <span className="min-w-0 truncate">Nodig {p.name} uit</span>
                    <span className="text-base">{p.push ? `om ${clock(Date.now() + later * 60_000)}` : 'meldingen uit'}</span>
                  </button>
                ))}
                {online && later === 0 && players.map((p) => (
                  <button key={p.id} type="button" disabled={p.status !== 'online'} onClick={() => send({ t: 'invite', game, region, type, to: p.id })} className="btn btn-xl justify-between border-0 bg-base-200 disabled:bg-base-200/60 disabled:text-base-content/70">
                    <span className="min-w-0 truncate">{p.status === 'online' ? `Samen met ${p.name}` : p.name}{p.guest && ' (gast)'}</span>
                    <span className="text-base">{STATUS[p.status]}</span>
                  </button>
                ))}
              </div>
              {online && players.length === 0 && <p className="py-2">Er zijn nog geen andere spelers. Zodra iemand zich aanmeldt, zie je die hier.</p>}
            </>
          )
        )}
      </Modal>
      {game && !waiting && <SettingsModal game={game} open={adjusting} settings={settings.of(game)} onChange={(change) => settings.change(game, change)} onClose={() => setAdjusting(false)} />}
    </main>
  );
}
