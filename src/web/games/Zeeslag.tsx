import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { createContext, lazy, Suspense, useContext, useEffect, useMemo, useRef, useState, type ComponentType, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { chances, moveShip, scatter } from '../../shared/games/zeeslag.ts';
import type { Sea, SeaView, Seat } from '../../shared/protocol.ts';
import { opponentName, pop, Scores, Status, type BoardProps } from '../ui.tsx';
import { Leaning } from './Blow.tsx';
import { isSunk, useReplay, type Strike } from './replay.ts';
import type { World } from './Sea3d.tsx';

type Props = BoardProps<SeaView> & { me: string };
// The real sea is large, so it only comes along in its own version. Without it you play on the flat sea.
const load = (): Promise<{ default: ComponentType<World>; pictures?: () => Record<string, string> }> => import('./Sea3d.tsx').catch(() => ({ default: ({ flat }) => flat }));
const Sea3d = lazy(load);
/** What the real ships look like from above, by length, with an x behind those that sank. */
const Pictures = createContext<Record<string, string>>({});
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const placeName = (cell: number, size: number) => 'ABCDEFGHIJ'[cell % size] + (Math.floor(cell / size) + 1);
const isDown = (ship: number[], size: number) => ship[1] - ship[0] === size;
/** Where a ship or a single cell lies on a sea. */
function box(cells: number[], size: number) {
  const [first] = cells, down = isDown(cells, size), part = (n: number) => `${(n * 100) / size}%`;
  return { left: part(first % size), top: part(Math.floor(first / size)), width: part(down ? 1 : cells.length), height: part(down ? cells.length : 1) };
}

function Ship({ length, down = false, sunk = false }: { length: number; down?: boolean; sunk?: boolean }) {
  const w = length * 40, picture = useContext(Pictures)[length + (sunk ? 'x' : '')];
  return (
    <svg aria-hidden="true" viewBox={down ? `0 0 40 ${w}` : `0 0 ${w} 40`} className="block h-full w-full">
      <g transform={down ? 'rotate(90) translate(0 -40)' : undefined}>
        {picture ? <image href={picture} width={w} height="40" /> : <>
        <path d={`M12 5 H${w - 24} Q${w - 6} 8 ${w - 3} 20 Q${w - 6} 32 ${w - 24} 35 H12 Q4 35 4 27 V13 Q4 5 12 5Z`} fill={sunk ? '#3b4266' : '#f4f6fb'} stroke="#1b1f3b" strokeWidth="3" />
        {Array.from({ length }, (_, i) => <circle key={i} cx={i * 40 + 20} cy="20" r="6" fill={sunk ? '#1b1f3b' : '#8fb3ff'} />)}
        </>}
      </g>
    </svg>
  );
}

/** One sea with its ships and shots. The children lie under the ships and catch the taps. A small one has no room for numbers. */
function Waters({ sea, size, ships = sea.ships, small = false, children }: { sea: Sea; size: number; ships?: number[][]; small?: boolean; children?: ReactNode }) {
  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-(--gd)" style={{ backgroundImage: 'linear-gradient(to right, #ffffff30 1px, transparent 1px), linear-gradient(#ffffff30 1px, transparent 1px)', backgroundSize: `calc(100% / ${size}) calc(100% / ${size})` }}>
      {children}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <AnimatePresence initial={false}>
          {ships.map((ship) => (
            <motion.div key={ship.join()} className="absolute" style={box(ship, size)} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={pop}>
              <Ship length={ship.length} down={isDown(ship, size)} sunk={isSunk(ship, sea)} />
            </motion.div>
          ))}
          {sea.shots.map(({ at, hit, near }) => (
            <motion.div key={at} className="absolute flex items-center justify-center" style={box([at], size)} initial={{ scale: hit ? 2.4 : 0 }} animate={{ scale: 1 }} transition={pop}>
              {hit ? (
                <svg viewBox="0 0 40 40" className="h-full w-full"><path d="M20 2 L25 12 L36 8 L30 19 L38 27 L26 27 L22 38 L16 28 L4 32 L10 21 L2 12 L14 13Z" fill="#ff6b5e" stroke="#1b1f3b" strokeWidth="2" strokeLinejoin="round" /><circle cx="20" cy="20" r="5" fill="#ffc831" /></svg>
              ) : small || near === undefined ? (
                <span className="h-2/5 w-2/5 rounded-full bg-white/80" />
              ) : (
                <span className="font-display text-xl leading-none font-bold text-white">{near}</span>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

export function Zeeslag({ me, ...live }: Props) {
  const calm = useReducedMotion() ?? false, { type } = live.room, real = type === 'realistisch', [pictures, setPictures] = useState({});
  const [fly, stay] = calm ? [0, 900] : real ? [3500, 1900] : type === 'salvo' ? [800, 650] : [1200, 1100];
  // From here on everything looks at the game as far as the shots have landed.
  const { seen: room, strike, landed, skip } = useReplay(live.room, fly, stay);
  const view = room.view as SeaView, props = { ...live, room, view }, waiting = view.turn === null && !room.result;
  // Getting ready takes a while, so by then the real sea is there. A device that cannot draw it keeps the simple ships.
  useEffect(() => void (real && load().then((sea) => sea.pictures && setPictures(sea.pictures())).catch(() => {})), []);
  const check = (seat: Seat) => waiting && view.ready[seat] && <span aria-hidden="true" className="text-2xl font-extrabold text-success">✓</span>;
  return (
    <Pictures value={pictures}>
      <Scores room={room} me={me} turn={view.turn} marks={[check(0), check(1)]} />
      {waiting ? <Harbour key={room.round} {...props} /> : <Battle {...props} {...{ strike, landed, skip, calm, real }} fly={fly / 1000} />}
    </Pictures>
  );
}

/** Everyone puts their own ships where they want them. Nobody else hears about it until "Vaar uit". */
function Harbour({ room, view, send }: Omit<Props, 'me'>) {
  const { size, mine } = view, ready = view.ready[room.seat], otherReady = view.ready[room.seat === 0 ? 1 : 0];
  const [own, setOwn] = useState(mine.ships), ships = ready ? mine.ships : own;
  /** The ship under the finger, and how far it was dragged. */
  const [held, setHeld] = useState<{ ship: number; x: number; y: number } | null>(null);
  const sea = useRef<HTMLDivElement>(null), from = useRef({ x: 0, y: 0 }), dragged = useRef(false);

  const move = (ship: number, dx: number, dy: number, turn = false) => setOwn((all) => moveShip(size, all, ship, (all[ship][0] % size) + dx, Math.floor(all[ship][0] / size) + dy, turn));
  const cell = () => sea.current!.clientWidth / size;
  // Only the first finger holds a ship; another one that rests on the screen does nothing.
  function grab(e: PointerEvent, ship: number) {
    if (!e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    from.current = { x: e.clientX, y: e.clientY };
    dragged.current = false;
    setHeld({ ship, x: 0, y: 0 });
  }
  function drag(e: PointerEvent, ship: number, done = false) {
    if (!e.isPrimary || held?.ship !== ship) return;
    const x = e.clientX - from.current.x, y = e.clientY - from.current.y;
    // A finger never keeps quite still while it taps.
    if (Math.hypot(x, y) > 8) dragged.current = true;
    if (done && dragged.current) move(ship, x / cell(), y / cell());
    if (done || dragged.current) setHeld(done ? null : { ship, x, y });
  }
  function steer(e: KeyboardEvent, ship: number) {
    const step = ARROWS[e.key];
    if (!step) return;
    e.preventDefault();
    move(ship, ...step);
  }

  return (
    <>
      <div ref={sea} className="mx-auto w-full max-w-[min(30rem,49dvh,100dvh-19.4rem)]">
        <Waters sea={mine} size={size} ships={ready ? ships : []}>
          {!ready && ships.map((ship, i) => {
            const lifted = held?.ship === i;
            return (
              <button key={i} type="button" aria-label={`Schip van ${ship.length} vakken, ${placeName(ship[0], size)} tot ${placeName(ship.at(-1)!, size)}`} aria-describedby="harbour" className={`absolute touch-none ${lifted ? 'z-10 scale-110 cursor-grabbing' : 'cursor-grab motion-safe:transition-[left,top,translate,scale] motion-safe:duration-200'}`} style={{ ...box(ship, size), translate: lifted ? `${held.x}px ${held.y}px` : '0px 0px' }} onPointerDown={(e) => grab(e, i)} onPointerMove={(e) => drag(e, i)} onPointerUp={(e) => drag(e, i, true)} onPointerCancel={(e) => e.isPrimary && setHeld(null)} onKeyDown={(e) => steer(e, i)} onClick={(e) => (e.detail === 0 || !dragged.current) && move(i, 0, 0, true)}>
                <Ship length={ship.length} down={isDown(ship, size)} />
              </button>
            );
          })}
        </Waters>
      </div>
      <Status room={room} send={send}>
        {ready ? `Wachten op ${opponentName(room)}` : <span id="harbour" className="text-xl sm:text-2xl">Sleep je schepen, tik om te draaien<span className="sr-only">. Met het toetsenbord: de pijltjes en Enter.</span></span>}
        {!ready && room.opponent && otherReady && <span className="sr-only">{room.opponent.name} is klaar</span>}
      </Status>
      {!ready && (
        <div className="flex gap-3">
          <button type="button" className="btn btn-xl flex-1 border-0 bg-(--gd) text-white" onClick={() => setOwn(scatter(size, ships.map((ship) => ship.length)))}>Door elkaar</button>
          <button type="button" className="btn btn-primary push btn-xl flex-1 border-0" onClick={() => send({ t: 'move', move: ships })}>Vaar uit</button>
        </div>
      )}
    </>
  );
}

interface Shooting {
  strike: Strike | null;
  landed: boolean;
  skip: () => void;
  /** In seconds. */
  fly: number;
  calm: boolean;
  real: boolean;
}
/** A long name stays on one line, or the text gets higher than the small sea next to it. */
const short = (name: string) => <span className="inline-block truncate align-bottom">{name}</span>;
function Battle({ room, view, send, settings, strike, landed, skip, fly, calm, real }: Omit<Props, 'me'> & Shooting) {
  const { size, mine, theirs, left, last } = view, flying = strike !== null && !landed, turn = view.turn === room.seat && !flying;
  /** The other one shoots, so your own sea is on the large screen. */
  const under = strike !== null && strike.by !== room.seat;
  const [aim, setAim] = useState<number | null>(null), [focus, setFocus] = useState(0), [keys, setKeys] = useState(false);
  const shots = new Map(theirs.shots.map((s) => [s.at, s])), tips = settings.tips && !room.result;
  const odds = useMemo(() => (tips ? chances(theirs, size) : null), [tips, view]);
  function shoot(cell: number) {
    if (!turn || shots.has(cell)) return;
    if (settings.confirm && aim !== cell) return setAim(cell);
    setAim(null);
    skip();
    send({ t: 'move', move: cell });
  }
  function steer(e: KeyboardEvent) {
    const [dx, dy] = ARROWS[e.key] ?? [0, 0], x = (focus % size) + dx, y = Math.floor(focus / size) + dy;
    if (!ARROWS[e.key]) return;
    e.preventDefault();
    if (x >= 0 && x < size && y >= 0 && y < size) (e.currentTarget.children[y * size + x] as HTMLElement).focus();
  }
  function what(cell: number) {
    const shot = shots.get(cell);
    if (!shot) return odds?.[cell] === 0 ? 'hier past geen schip meer' : 'nog niet beschoten';
    if (!shot.hit) return shot.near === undefined ? 'mis' : `mis, ${shot.near} ernaast`;
    return theirs.ships.some((ship) => ship.includes(cell) && isSunk(ship, theirs)) ? 'gezonken' : 'raak';
  }
  const target = last === room.seat ? theirs : mine, shot = last === null ? undefined : target.shots.at(-1);
  const outcome = shot && (!shot.hit ? 'mis' : target.ships.some((ship) => ship.includes(shot.at) && isSunk(ship, target)) ? 'gezonken!' : 'raak!');
  const lost = mine.ships.length - mine.afloat.length;

  const cells = (
    <div role="group" aria-label={`De zee van ${room.opponent?.name ?? 'de computer'}`} className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${size}, 1fr)` }} onKeyDown={steer} onBlur={() => setKeys(false)}>
      {Array.from({ length: size * size }, (_, cell) => (
        <button key={cell} type="button" tabIndex={cell === focus ? 0 : -1} onFocus={(e) => { setFocus(cell); setKeys(e.target.matches(':focus-visible')); }} aria-disabled={!turn || shots.has(cell)} aria-label={`${placeName(cell, size)}, ${what(cell)}`} onClick={() => shoot(cell)} className={`cursor-pointer transition-colors focus-visible:-outline-offset-4 ${aim === cell && turn ? 'rounded-lg inset-ring-4 inset-ring-primary' : odds?.[cell] === 0 && !shots.has(cell) ? 'bg-black/45' : 'hover:bg-white/20'}`} />
      ))}
    </div>
  );
  const leaning = (own: boolean) => {
    const here = under === own ? strike : null;
    return {
      strike: here, landed, fly, calm, away: !own,
      cell: here && box([here.at], size),
      ship: here?.sunk ? { place: box(here.sunk, size), down: isDown(here.sunk, size), picture: <Ship length={here.sunk.length} down={isDown(here.sunk, size)} /> } : null,
    };
  };
  const flat = (
    <>
      <div className={`transition-opacity ${under ? 'opacity-0' : ''}`}><Leaning {...leaning(false)}><Waters sea={theirs} size={size}>{cells}</Waters></Leaning></div>
      {under && <div aria-hidden="true" className="absolute inset-0"><Leaning {...leaning(true)}><Waters sea={mine} size={size} /></Leaning></div>}
    </>
  );

  return (
    <>
      <div className="mx-auto flex w-full max-w-[min(30rem,49dvh,100dvh-19.4rem)] flex-col gap-2">
        <div role="img" aria-label={`Nog te vinden: ${theirs.afloat.length ? `schepen van ${theirs.afloat.join(', ')} vakken` : 'niets meer'}`} className="flex h-4 justify-center gap-2">
          {theirs.afloat.map((length, i) => <span key={i} style={{ width: `${length}rem` }}><Ship length={length} /></span>)}
        </div>
        <div className="relative z-10 aspect-square">
          {real ? (
            <Suspense fallback={<div className="flex h-full items-center justify-center"><span className="loading loading-dots loading-xl" role="status" aria-label="Laden" /></div>}>
              <Sea3d {...{ view, strike, landed, under, fly, calm, odds, cells, flat }} aim={turn ? (aim ?? (keys ? focus : null)) : null} onCell={shoot} />
            </Suspense>
          ) : flat}
          {under && <span aria-hidden="true" className="pointer-events-none absolute -inset-1 rounded-3xl border-4 border-coral"><span className="absolute top-2 left-2 rounded-full bg-coral px-3 font-extrabold text-neutral">Jouw zee</span></span>}
          {strike && (flying || under) && <div className="absolute inset-0" onClick={skip} />}
          <AnimatePresence>{strike && landed && <Shout key={`${strike.by} ${strike.at}`} strike={strike} under={under} low={strike.at < (size * size) / 2} />}</AnimatePresence>
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-[min(30rem,49dvh,100dvh-19.4rem)] items-center gap-4">
        <div role="img" aria-label={`Jouw zee: ${lost} van je ${mine.ships.length} schepen gezonken`} className="w-2/5 shrink-0"><Waters sea={mine} size={size} small /></div>
        <div className="min-w-0 flex-1 **:max-w-full">
          <Status room={room} send={send}>
            <span className="text-xl sm:text-2xl">{flying && !under ? 'Daar gaat hij!' : !turn ? <>{short(opponentName(room))} schiet</> : aim !== null ? 'Tik nog eens' : left > 1 ? `Nog ${left} schoten` : 'Jouw schot'}</span>
            {outcome && !flying && <span className="font-sans text-lg font-extrabold">{last === room.seat ? 'Jij:' : short(`${room.opponent?.name ?? 'Computer'}:`)} {outcome}<span className="sr-only">, {placeName(shot!.at, size)}</span></span>}
          </Status>
        </div>
      </div>
    </>
  );
}

/** What the shot did, in large letters and away from where it landed. The status says it too. */
function Shout({ strike: { hit, sunk }, under, low }: { strike: Strike; under: boolean; low: boolean }) {
  const text = under ? (sunk ? 'Je schip zinkt!' : hit ? 'Je bent geraakt!' : 'Oef, mis!') : sunk ? 'Gezonken!' : hit ? 'Raak!' : 'Mis';
  return (
    <motion.div aria-hidden="true" className={`font-display pointer-events-none absolute inset-x-0 text-center leading-none font-bold [-webkit-text-stroke:10px_#1b1f3b] [paint-order:stroke] ${low ? 'bottom-[8%]' : 'top-[12%]'} ${under ? 'text-[2.6rem]' : 'text-6xl'} ${!hit ? 'text-white' : under ? 'text-coral' : 'text-primary'}`} initial={{ scale: hit ? 3 : 0.3, opacity: 0, rotate: hit ? -5 : 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} transition={pop}>
      {text}
    </motion.div>
  );
}
