import { motion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { special } from '../shared/games/index.ts';
import { GAMES, type GolfView, type Invite, type QuizView, type Room, type Seat, type UnoView } from '../shared/protocol.ts';
import { ranking, upcoming } from '../shared/ranking.ts';
import type { Send } from './server.ts';
import { Avatar, celebrate, Crown, GameButton, Lost, Modal, nameOf, pop, TimeBar } from './ui.tsx';

/** What the games for a group have in common. Only Uno has turns, and players who are out. Only minigolf counts strokes, and tells equal ones apart. */
type Scored = { scores: number[] } & Partial<Pick<UnoView, 'out' | 'turn' | 'dir' | 'paused'> & Pick<GolfView, 'ties' | 'fewest'>>;
type Of<V = Scored> = { room: Room; view: V };

const players = (n: number) => (n === 1 ? '1 speler' : `${n} spelers`);
export const strokes = (n: number) => (n === 1 ? '1 slag' : `${n} slagen`);
const has = ({ game }: Room, { scores, out }: Scored, seat: Seat) => (game === 'minigolf' ? strokes(scores[seat]) : !out ? `${scores[seat]} juist` : out.includes(seat) ? 'is uit' : scores[seat] === 1 ? '1 kaart' : `${scores[seat]} kaarten`);

/** Who leads and where you are. A tap opens the whole ranking. */
export function Standing({ room, view, onOpen }: Of & { onOpen: () => void }) {
  const rank = ranking(room.group!, view), first = rank.filter((r) => r.place === 1), mine = rank.find((r) => r.seat === room.seat)!;
  return (
    <button type="button" className={`flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-field px-3 text-left ${room.game === 'uno' ? 'bg-white' : 'bg-(--gd)'}`} onClick={onOpen}>
      <span className="sr-only">Klassement: </span>
      {first.length === rank.length ? (
        <span className="flex-1">Iedereen staat gelijk</span>
      ) : (
        <>
          <Crown />
          {first.length === 1 ? (
            <>
              <Avatar name={room.group![first[0].seat].name} size={32} />
              {/* Only the name is cut off when there is no room, with some space for a last letter that leans over. */}
              <span className="flex min-w-0 flex-1 whitespace-pre"><strong className="-mr-1 truncate pr-1 font-extrabold">{nameOf(room, first[0].seat)}</strong><span className="shrink-0"> {has(room, view, first[0].seat)}</span></span>
            </>
          ) : (
            <span className="min-w-0 flex-1 truncate"><strong className="font-extrabold">{players(first.length)} met</strong> {has(room, view, first[0].seat)}</span>
          )}
        </>
      )}
      <span className="shrink-0">Jij <strong className="font-display text-xl">{mine.place}e</strong> van {rank.length}</span>
    </button>
  );
}

export type Tab = 'ranking' | 'order';
/** Everyone in the game, by place or by turn. */
export function Everyone({ room, view, tab, onTab }: Of & { tab: Tab | null; onTab: (tab: Tab | null) => void }) {
  const { turn, dir, scores, out } = view, turns = turn != null && dir ? upcoming({ scores, turn, dir }) : null;
  const rank = ranking(room.group!, view), list = tab === 'order' && turns ? turns.map((seat) => ({ seat, place: 0 })) : rank;
  return (
    <Modal open={tab !== null} label="Alle spelers" onClose={() => onTab(null)}>
      <div className="flex items-center justify-between">
        <h2 className="text-3xl font-semibold">{players(rank.length)}</h2>
        <button type="button" className="btn btn-ghost" onClick={() => onTab(null)}>Sluiten</button>
      </div>
      {turns && (
        <div className="flex rounded-field bg-base-200 p-1">
          {([['ranking', 'Klassement'], ['order', 'Volgorde']] as const).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={tab === id} className={`btn flex-1 border-0 ${tab === id ? 'btn-secondary' : 'btn-ghost'}`} onClick={() => onTab(id)}>{label}</button>
          ))}
        </div>
      )}
      {tab && (
        <ol className="grid grid-cols-4 gap-1.5">
          {list.map(({ seat, place }) => {
            const me = seat === room.seat, now = seat === turn, last = out && scores[seat] === 1;
            return (
              <li key={seat} className={`relative flex min-h-26 flex-col items-center gap-0.5 rounded-field px-0.5 pt-2 pb-1 text-center leading-tight ${now || out?.includes(seat) ? 'bg-primary' : me ? 'bg-neutral text-neutral-content' : 'bg-base-200'}`}>
                {place > 0 && <span className="font-display absolute top-1.5 left-2 text-lg leading-none font-bold">{place}<span className="sr-only">e plaats</span></span>}
                <span className={place ? 'ml-4' : ''}><Avatar name={room.group![seat].name} size={40} /></span>
                <span className="line-clamp-2 w-full text-[0.95rem] font-extrabold wrap-anywhere">{nameOf(room, seat)}</span>
                <span className={`text-sm ${last && !now ? 'rounded-full bg-[#d92f38] px-2 font-extrabold text-white' : ''}`}>{room.group![seat].presence === 'away' ? 'even weg' : now ? 'aan zet' : last ? 'Uno!' : has(room, view, seat)}</span>
              </li>
            );
          })}
        </ol>
      )}
    </Modal>
  );
}

/** Whose turn it is and who comes after: always the same few, however many play. */
export function Queue({ room, view, onAll }: Of<UnoView> & { onAll: () => void }) {
  const all = upcoming(view), shown = all.slice(0, 5), more = all.length - shown.length;
  return (
    <div className="flex h-24 items-end justify-between short:h-20">
      {shown.map((seat, i) => (
        <motion.div key={seat} layout transition={{ type: 'spring', stiffness: 400, damping: 32 }} className={`flex min-w-0 flex-col items-center gap-1 ${i ? 'flex-1' : 'flex-[1.5]'}`}>
          <span className={`relative rounded-full ${i ? 'border-3 border-white' : 'border-4 border-neutral ring-4 ring-white'} ${room.group![seat].presence === 'away' ? 'opacity-50' : ''}`}>
            <Avatar name={room.group![seat].name} size={i ? 42 : 52} />
            <span className={`absolute -right-3 -bottom-1.5 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-white px-1 text-sm font-extrabold text-white ${view.scores[seat] === 1 ? 'bg-[#d92f38]' : 'bg-neutral'}`}>{view.scores[seat]}<span className="sr-only">{view.scores[seat] === 1 ? ' kaart' : ' kaarten'}</span></span>
          </span>
          <span className="w-full truncate px-0.5 text-center text-[0.95rem] leading-tight font-extrabold">{nameOf(room, seat)}</span>
        </motion.div>
      ))}
      {more > 0 && (
        <button type="button" aria-label="Toon alle spelers" className="flex min-w-0 flex-1 cursor-pointer flex-col items-center gap-1 text-[0.95rem] leading-tight font-extrabold" onClick={onAll}>
          <span className="font-display flex size-12 items-center justify-center rounded-full border-3 text-lg font-semibold">+{more}</span>
          Allen
        </button>
      )}
    </div>
  );
}

/** Tells everyone that someone played their last card. When nobody has the turn it catches taps, because then there are buttons where your last card was. */
export function OutNow({ room, view, me: own }: Of<UnoView> & { me: string }) {
  const count = view.out.length, seen = useRef(count), [shown, setShown] = useState(false);
  useEffect(() => {
    const more = count > seen.current;
    seen.current = count;
    setShown(more);
    if (!more) return;
    if (room.group) celebrate();
    const hide = setTimeout(() => setShown(false), 2500);
    return () => clearTimeout(hide);
  }, [count]);
  const seat = view.out.at(-1);
  if (!shown || seat === undefined) return null;
  const me = seat === room.seat, name = me || room.group || room.opponent ? nameOf(room, seat) : 'Computer';
  const mine = room.group && ranking(room.group, view).find((r) => r.seat === room.seat)!;
  return (
    <motion.div role="alert" className={`font-display fixed inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-[#d92f38] p-5 text-center text-white ${view.turn === null ? '' : 'pointer-events-none'}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.12 }}>
      <motion.span initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={pop} className="flex flex-col items-center">
        <span className="z-10 -mb-3"><Crown size={92} /></span>
        <span className="rounded-full border-8 border-white"><Avatar name={me ? own : name} size={144} /></span>
      </motion.span>
      <p className="text-5xl leading-tight font-bold wrap-anywhere">{me ? 'Jij bent uit!' : `${name} is uit!`}</p>
      <p className="rounded-field bg-white px-6 py-2 text-3xl font-bold text-base-content">{count}e plaats</p>
      {mine && !room.result && !view.paused && <p className="font-sans text-xl font-bold">De rest speelt verder.{!view.out.includes(room.seat) && <><br />Jij staat {mine.place}e met {has(room, view, room.seat)}.</>}</p>}
    </motion.div>
  );
}

/** How your place changed with this question. */
export function usePlace(room: Room, view: QuizView<unknown>): string {
  const place = room.group ? ranking(room.group, view).find((r) => r.seat === room.seat)!.place : 0, before = useRef(0);
  useEffect(() => {
    if (view.phase === 'ask') before.current = place;
  });
  if (view.phase !== 'reveal' || !place || !before.current) return '';
  return before.current === place ? `Je blijft op plaats ${place}` : `Je gaat van plaats ${before.current} naar plaats ${place}`;
}

/** Who still has to answer. */
export function Waiting({ room, view }: Of<QuizView<unknown>>) {
  const left = room.group!.filter((p, seat) => p.presence === 'here' && !view.answered[seat]);
  return (
    <>
      {left.length ? `Wachten op ${left.length === 1 ? left[0].name : players(left.length)}` : 'Iedereen is klaar'}
      <span className="mt-1 flex pl-2">{left.slice(0, 4).map((p, i) => <span key={i} className="-ml-2 flex rounded-full border-2 border-white"><Avatar name={p.name} size={28} /></span>)}</span>
    </>
  );
}

const STEP: Record<number, string> = { 1: 'h-30 bg-primary [.game-uno_&]:bg-white', 2: 'h-22 bg-base-300', 3: 'h-18 bg-[#ffa24c]' };
/** The end of a game with a group, or the pause when three are out. Whoever started it decides what comes next. */
export function Podium({ room, view, send, children }: Of & { send: Send; children?: ReactNode }) {
  const { group, result, seat } = room, rank = ranking(group!, view), first = rank.filter((r) => r.place === 1);
  useEffect(() => {
    if (first.some((r) => r.seat === seat) && result !== 'done') celebrate();
  }, []);
  const names = first.map((r) => nameOf(room, r.seat)), here = group!.filter((p) => p.presence !== 'gone').length;
  const top = rank.slice(0, 3);
  return (
    <>
      <div role="status"><h2 className="text-center text-4xl leading-tight font-bold wrap-anywhere">
        {view.paused ? 'Drie spelers zijn uit!' : result === 'win' ? 'Gewonnen!' : result === 'done' ? 'Klaar!' : result === 'lose' ? `${names[0]} wint!` : `${names.length === 2 ? names.join(' en ') : players(names.length)} winnen samen`}
      </h2></div>
      {children}
      <div>
        <ol className="flex items-end gap-2">
          {/* The best one stands in the middle; the order in the list stays the ranking. */}
          {top.map((r, i) => (
            <li key={r.seat} className={`flex min-w-0 flex-1 flex-col items-center gap-1.5 ${['order-2', 'order-1', 'order-3'][i]}`}>
              <span className="rounded-full border-4 border-white"><Avatar name={group![r.seat].name} size={i ? 52 : 68} /></span>
              <span className="w-full truncate text-center text-lg leading-tight font-extrabold">{nameOf(room, r.seat)}</span>
              <span className={`flex w-full flex-col items-center rounded-t-field pt-2 leading-tight text-base-content ${STEP[r.place]}`}><strong className="font-display text-4xl leading-none">{r.place}<span className="sr-only">e plaats</span></strong>{has(room, view, r.seat)}</span>
            </li>
          ))}
        </ol>
        {rank.length > 3 && (
          <ol start={4} className="rounded-b-field bg-white px-4 py-1 text-base-content">
            {rank.slice(3).map((r) => (
              <li key={r.seat} className={`flex min-h-12 items-center gap-3 border-t-2 border-base-200 first:border-0 ${r.seat === seat ? '-mx-4 bg-[#fff3cc] px-4' : ''}`}>
                <span className="font-display w-7 text-xl font-bold">{r.place}</span>
                <Avatar name={group![r.seat].name} size={34} />
                <span className="min-w-0 flex-1 truncate font-extrabold">{nameOf(room, r.seat)}</span>
                {has(room, view, r.seat)}
              </li>
            ))}
          </ol>
        )}
      </div>
      <div className="sticky bottom-0 -mx-5 mt-auto -mb-5 flex justify-center bg-(--g) px-5 pt-1 pb-5 short:-mx-3 short:-mb-3 short:px-3">
        {view.paused ? (
          <div className="flex w-full max-w-sm flex-col gap-3 text-center">
            <p className="text-lg">{seat === 0 ? `Nog ${view.scores.filter(Boolean).length} spelers hebben kaarten. Kies je niets, dan stopt het spel.` : `${group![0].name} kiest of de rest verder speelt`}</p>
            <TimeBar room={room} running />
            {seat === 0 && (
              <div className="flex gap-3">
                <button type="button" className="btn btn-xl border-0 bg-white px-5" onClick={() => send({ t: 'move', move: { more: false } })}>Stoppen</button>
                <div className="flex-1"><GameButton game={room.game} onClick={() => send({ t: 'move', move: { more: true } })}>Verder spelen</GameButton></div>
              </div>
            )}
          </div>
        ) : seat === 0 ? (
          <GameButton game={room.game} onClick={() => send({ t: 'again' })}>Nog een keer met {here}</GameButton>
        ) : (
          <p className="py-2 text-center text-lg">{group![0].presence === 'here' ? `${group![0].name} kan nog een keer starten` : `${group![0].name} is ${group![0].presence === 'away' ? 'even ' : ''}weg`}</p>
        )}
      </div>
    </>
  );
}

const ANSWER = { true: 'doet mee', false: 'nu niet', null: 'denkt na' };
/** Who takes part, until the game starts. For who asked, and for everyone who said yes. */
export function Gather({ invite, lost, send }: { invite: Invite; lost: boolean; send: Send }) {
  const people = invite.people!, host = invite.dir === 'out', uno = invite.game === 'uno';
  const yes = people.filter((p) => p.joins).length, thinking = people.filter((p) => p.joins === null).length;
  return (
    <main className={`game-${invite.game} ${uno ? '' : 'on-dark'} min-h-dvh bg-(--g) text-(--gi)`}>
      <div className="mx-auto flex min-h-dvh max-w-[30rem] flex-col gap-5 p-5 short:gap-3">
        <header className="flex items-center justify-between">
          <button type="button" className="btn btn-ghost -ml-3 text-lg text-(--gi)! hover:bg-black/10" onClick={() => send(host ? { t: 'cancel' } : { t: 'answer', yes: false })}>← {host ? 'Annuleren' : 'Toch niet'}</button>
          <div className="text-right">
            <h1 className="text-3xl leading-tight font-bold">{GAMES[invite.game]}</h1>
            {special(invite) && <p className="leading-tight">{special(invite)}</p>}
          </div>
        </header>
        {lost && <Lost />}
        <div role="status" className="font-display text-center">
          <motion.p key={yes} initial={{ scale: 1.3 }} animate={{ scale: 1 }} transition={pop} className="text-8xl leading-none font-bold short:text-7xl">{yes}</motion.p>
          <p className="text-3xl leading-tight font-semibold">{yes === 1 ? 'speler doet mee' : 'spelers doen mee'}</p>
          <p className="mt-1 font-sans text-lg">{thinking === 1 ? 'Nog 1 denkt na' : `Nog ${thinking} denken na`}</p>
        </div>
        <ul className="grid grid-cols-4 gap-x-1 gap-y-4 rounded-box bg-black/8 px-2 py-5">
          {people.map((p, i) => (
            <li key={i} className={`flex min-w-0 flex-col items-center gap-1 text-center leading-tight ${p.joins === false ? 'opacity-60' : ''}`}>
              <span className={`relative rounded-full border-4 ${p.joins ? 'border-white' : 'border-dashed border-current'}`}>
                <Avatar name={p.name} size={54} />
                {p.joins && <motion.span aria-hidden="true" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={pop} className="absolute -right-2 -bottom-1 flex size-7 items-center justify-center rounded-full bg-success font-extrabold text-white">✓</motion.span>}
              </span>
              <span className="line-clamp-2 w-full font-extrabold wrap-anywhere">{p.me ? 'Jij' : p.name}</span>
              <span className="text-sm">{ANSWER[`${p.joins}`]}</span>
            </li>
          ))}
        </ul>
        <div className="sticky bottom-0 -mx-5 mt-auto -mb-5 flex flex-col items-center gap-3 bg-(--g) px-5 pt-1 pb-4 text-center">
          {host && <GameButton game={invite.game} disabled={yes < 2} onClick={() => send({ t: 'start' })}>{yes < 2 ? 'Wachten op een ja' : `Start met ${yes}`}</GameButton>}
          <p className="text-[0.95rem]">Heeft iedereen geantwoord, dan start het vanzelf.</p>
        </div>
      </div>
    </main>
  );
}
