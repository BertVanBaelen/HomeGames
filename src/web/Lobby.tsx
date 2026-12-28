import { motion } from 'motion/react';
import { useEffect, useState, type ReactNode } from 'react';
import { games } from '../shared/games/index.ts';
import { DELAYS, GAMES, WITH_GROUP, WITH_REGION, type Choice, type GameId, type Notice, type Snapshot } from '../shared/protocol.ts';
import { CONTINENTS, WORLD } from '../shared/regions.ts';
import { Enter, Share } from './Guests.tsx';
import { Install, OfflineReady } from './Install.tsx';
import { Appointments, clock, PushButton } from './Plans.tsx';
import type { Send } from './server.ts';
import { Sliders, SettingsModal, useSettings } from './settings.tsx';
import { Avatar, Invited, Modal, pop, STATUS } from './ui.tsx';

const ART: Record<GameId, ReactNode> = {
  oxo: <><path d="M14 22 L58 66 M58 22 L14 66" stroke="#fff" strokeWidth="17" strokeLinecap="round" /><circle cx="94" cy="66" r="25" fill="none" stroke="#ffc831" strokeWidth="17" /></>,
  uno: <g stroke="#fff" strokeWidth="5"><rect x="22" y="18" width="52" height="78" rx="9" fill="#2457d6" transform="rotate(-20 48 96)" /><rect x="40" y="12" width="52" height="78" rx="9" fill="#0f7a50" /><rect x="58" y="18" width="52" height="78" rx="9" fill="#d92f38" transform="rotate(20 84 96)" /></g>,
  vier: <>{['....r', '.yr.y', 'yrr.r'].flatMap((row, y) => [...row].map((c, x) => <circle key={`${x}${y}`} cx={16 + x * 25} cy={20 + y * 33} r="11" fill={{ r: '#ff6b5e', y: '#ffc831' }[c] ?? '#163a96'} />))}</>,
  zeeslag: <><path d="M56 34 V18 M80 40 V26" stroke="#1b1f3b" strokeWidth="6" strokeLinecap="round" /><path d="M58 8 L82 16 L58 24Z" fill="#ffc831" /><path d="M34 34 H72 V46 H94 V62 H34Z" fill="#fff" /><path d="M8 60 H124 L108 90 H26Z" fill="#ff6b5e" /><g fill="#fff"><circle cx="42" cy="74" r="5" /><circle cx="66" cy="74" r="5" /><circle cx="90" cy="74" r="5" /></g><path d="M4 92 Q17 80 30 92 T56 92 T82 92 T108 92 T134 92 V106 H4Z" fill="#8fb3ff" /></>,
  minigolf: <><path d="M0 110 C50 66 90 70 130 74 S180 74 200 70 V110Z" fill="#7cd4b4" /><ellipse cx="140" cy="83" rx="17" ry="5" fill="#1b1f3b" /><path d="M140 82 V14" stroke="#fff" strokeWidth="7" strokeLinecap="round" /><path d="M143 13 L180 27 L143 42Z" fill="#ffc831" /><circle cx="82" cy="72" r="12" fill="#fff" /></>,
  vlaggen: <><path d="M16 10 V104" stroke="#fff" strokeWidth="9" strokeLinecap="round" /><path d="M22 14 H52 V74 H22Z" fill="#1b1f3b" /><path d="M52 14 H82 V74 H52Z" fill="#ffc831" /><path d="M82 14 H112 V74 H82Z" fill="#ff6b5e" /></>,
  landen: <><circle cx="52" cy="62" r="42" fill="#8fb3ff" /><path d="M22 34 Q40 26 52 36 T48 58 T26 66 T11 56 Q12 42 22 34Z M58 70 Q76 60 90 74 Q84 94 66 100 Q52 88 58 70Z" fill="#7cd4b4" /><path d="M92 74 Q70 46 72 30 A20 20 0 0 1 112 30 Q114 46 92 74Z" fill="#ff6b5e" stroke="#fff" strokeWidth="5" /><circle cx="92" cy="31" r="8" fill="#fff" /></>,
};

/** Seven games leave a hole in the grid, so this one takes two places. Its drawing fills the right side. */
const WIDE: GameId = 'minigolf';

/** How many can play. */
const People = ({ many }: { many: boolean }) => (
  <svg aria-hidden="true" width={many ? 34 : 24} height="16" viewBox={`0 0 ${many ? 34 : 24} 16`} fill="currentColor">{(many ? [6, 17, 28] : [7, 18]).map((x) => <path key={x} d={`M${x - 3.6} 4a3.6 3.6 0 0 1 7.2 0a3.6 3.6 0 0 1-7.2 0M${x - 5} 16a5 6.4 0 0 1 10 0Z`} />)}</svg>
);

/** Kept while you play, so the next game starts with the same choice. */
let lastRegion = WORLD;

interface Props {
  state: Snapshot;
  online: boolean;
  notice: Notice | null;
  send: Send;
  say: (text: string) => void;
  onAlone: (choice: Choice) => void;
  onLogout: () => void;
}
export function Lobby({ state, online, notice, send, say, onAlone, onLogout }: Props) {
  const { me, players, invite } = state;
  const [game, setGame] = useState<GameId | null>(null);
  const [region, setRegion] = useState(lastRegion);
  lastRegion = region;
  const settings = useSettings(me.id), [adjusting, setAdjusting] = useState(false);
  const type = game && settings.of(game).type;
  /** Minutes from now; 0 is right now. */
  const [later, setLater] = useState(0);
  /** Who takes part in a group: everyone who is online, also when they come in later, or nobody, with these exceptions. */
  const [chosen, setChosen] = useState<{ all: boolean; except: ReadonlySet<string> }>({ all: true, except: new Set() });
  const joins = (id: string) => chosen.all !== chosen.except.has(id);
  const here = players.filter((p) => p.status === 'online'), asked = here.filter((p) => joins(p.id));
  const group = game !== null && online && later === 0 && here.length > 0 && WITH_GROUP.includes(game);
  const toggle = (id: string) => {
    const except = new Set(chosen.except);
    if (!except.delete(id)) except.add(id);
    setChosen({ ...chosen, except });
  };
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
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-5 p-5 pt-7 pb-[max(1.25rem,env(safe-area-inset-bottom))] short:gap-3 short:pt-5 tiny:gap-2 tiny:pt-3">
      <header className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3 text-xl leading-tight font-extrabold"><Avatar name={me.name} /><span className="min-w-0 wrap-anywhere">Hoi {me.name}</span></div>
        <div className="flex shrink-0 items-center gap-1.5">
          <PushButton say={say} />
          <Install />
          {online && <button type="button" className="btn btn-ghost px-2" onClick={onLogout}>Uitloggen</button>}
        </div>
      </header>
      <h1 className="text-[2.7rem] leading-tight font-bold tracking-tight short:text-4xl tiny:text-3xl">Wat spelen we?</h1>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
        <Share state={state} online={online} send={send} />
        {online && <Enter state={state} />}
        <OfflineReady />
      </div>
      <Appointments plans={state.plans} online={online} send={send} />
      {/* The games share the height that is left, so all of them are in view at once. */}
      <div className="grid max-h-160 grow basis-0 auto-rows-[minmax(6rem,1fr)] grid-cols-2 gap-4 short:auto-rows-[minmax(4.5rem,1fr)] short:gap-3 lg:max-h-104 lg:grid-cols-4">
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
            className={`game-${id} ${id === WIDE ? 'relative col-span-2 justify-end overflow-hidden' : ''} font-display flex cursor-pointer flex-col items-start gap-1 rounded-[1.8rem] bg-(--g) p-4 text-left text-2xl leading-tight font-semibold max-sm:text-[1.2rem] text-(--gi) shadow-[0_7px_0_var(--gd)] short:gap-0.5 short:px-3 short:py-2`}
          >
            <svg aria-hidden="true" {...(id === WIDE ? { viewBox: '0 0 200 110', preserveAspectRatio: 'xMaxYMax', className: 'absolute inset-0 h-full w-full' } : { viewBox: '0 0 132 110', preserveAspectRatio: 'xMinYMid', className: 'h-0 w-full grow' })}>{ART[id]}</svg>
            <span className="relative">
              {GAMES[id]}
              <span className="flex items-center gap-1.5 font-sans text-sm font-extrabold"><People many={WITH_GROUP.includes(id)} />{WITH_GROUP.includes(id) ? 'Hele groep' : 'Met twee'}</span>
            </span>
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
              <button type="button" className={`btn btn-xl justify-between border-0 ${group ? 'bg-base-200' : 'btn-primary'}`} onClick={() => onAlone({ game, region, type })}>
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
              {group && (
                <>
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-xl font-semibold">Wie speelt mee?</h3>
                    <button type="button" className="btn btn-ghost text-info" onClick={() => setChosen({ all: asked.length < here.length, except: new Set() })}>{asked.length === here.length ? 'Niemand' : 'Iedereen'}</button>
                  </div>
                  <div role="group" aria-label="Wie speelt mee?" className="grid grid-cols-2 gap-2.5">
                    {[...here, ...players.filter((p) => p.status !== 'online')].map((p) => {
                      const off = p.status !== 'online', on = !off && joins(p.id);
                      return (
                        <button key={p.id} type="button" aria-pressed={on} disabled={off} onClick={() => toggle(p.id)} className={`flex min-h-15 min-w-0 cursor-pointer items-center gap-2 rounded-field border-3 px-2 text-left disabled:cursor-default disabled:opacity-60 ${on ? 'border-neutral bg-[#fff3cc]' : 'border-base-300'}`}>
                          <Avatar name={p.name} size={36} />
                          <span className="min-w-0 flex-1 leading-tight"><span className="block truncate font-extrabold">{p.name}</span><span className="text-sm">{off ? STATUS[p.status] : p.guest ? 'gast' : 'online'}</span></span>
                          {!off && <span aria-hidden="true" className={`flex size-6 shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-white ${on ? 'bg-neutral' : 'bg-base-300'}`}>{on && '✓'}</span>}
                        </button>
                      );
                    })}
                  </div>
                  <div className="sticky -bottom-6 z-10 -mx-1 bg-base-100 px-1 pt-1 pb-6">
                    <button type="button" disabled={!asked.length} className="btn btn-primary push btn-xl w-full border-0 disabled:bg-base-300 disabled:[--shade:transparent]" onClick={() => send({ t: 'invite', game, region, type, to: asked.map((p) => p.id) })}>
                      {asked.length === 0 ? 'Kies wie meespeelt' : asked.length === 1 ? 'Vraag 1 speler' : `Vraag ${asked.length} spelers`}
                    </button>
                  </div>
                </>
              )}
              <div aria-live="polite" className="flex flex-col gap-3 empty:hidden">
                {!online && <p className="py-2">Samen spelen kan weer zodra er verbinding is.</p>}
                {online && later > 0 && players.filter((p) => !p.guest).map((p) => (
                  <button key={p.id} type="button" onClick={() => { send({ t: 'plan', game, region, type, to: p.id, in: later }); setGame(null); }} className="btn btn-xl justify-between border-0 bg-base-200">
                    <span className="min-w-0 truncate">Nodig {p.name} uit</span>
                    <span className="text-base">{p.push ? `om ${clock(Date.now() + later * 60_000)}` : 'meldingen uit'}</span>
                  </button>
                ))}
                {online && later === 0 && !group && players.map((p) => (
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
