import { AnimatePresence, motion } from 'motion/react';
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { chances, moveShip, scatter } from '../../shared/games/zeeslag.ts';
import type { Sea, SeaView, Seat } from '../../shared/protocol.ts';
import { opponentName, pop, Scores, Status, type BoardProps } from '../ui.tsx';

type Props = BoardProps<SeaView> & { me: string };
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const placeName = (cell: number, size: number) => 'ABCDEFGHIJ'[cell % size] + (Math.floor(cell / size) + 1);
const isDown = (ship: number[], size: number) => ship[1] - ship[0] === size;
const isSunk = (ship: number[], sea: Sea) => ship.every((c) => sea.shots.some((s) => s.at === c));
/** Where a ship or a single cell lies on a sea. */
function box(cells: number[], size: number) {
  const [first] = cells, down = isDown(cells, size), part = (n: number) => `${(n * 100) / size}%`;
  return { left: part(first % size), top: part(Math.floor(first / size)), width: part(down ? 1 : cells.length), height: part(down ? cells.length : 1) };
}

function Ship({ length, down = false, sunk = false }: { length: number; down?: boolean; sunk?: boolean }) {
  const w = length * 40;
  return (
    <svg aria-hidden="true" viewBox={down ? `0 0 40 ${w}` : `0 0 ${w} 40`} className="block h-full w-full">
      <g transform={down ? 'rotate(90) translate(0 -40)' : undefined}>
        <path d={`M12 5 H${w - 24} Q${w - 6} 8 ${w - 3} 20 Q${w - 6} 32 ${w - 24} 35 H12 Q4 35 4 27 V13 Q4 5 12 5Z`} fill={sunk ? '#3b4266' : '#f4f6fb'} stroke="#1b1f3b" strokeWidth="3" />
        {Array.from({ length }, (_, i) => <circle key={i} cx={i * 40 + 20} cy="20" r="6" fill={sunk ? '#1b1f3b' : '#8fb3ff'} />)}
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

export function Zeeslag({ me, ...props }: Props) {
  const { room, view } = props, waiting = view.turn === null && !room.result;
  const check = (seat: Seat) => waiting && view.ready[seat] && <span aria-hidden="true" className="text-2xl font-extrabold text-success">✓</span>;
  return (
    <>
      <Scores room={room} me={me} turn={view.turn} marks={[check(0), check(1)]} />
      {waiting ? <Harbour key={room.round} {...props} /> : <Battle {...props} />}
    </>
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

function Battle({ room, view, send, settings }: Omit<Props, 'me'>) {
  const { size, mine, theirs, left, last } = view, turn = view.turn === room.seat;
  const [aim, setAim] = useState<number | null>(null), [focus, setFocus] = useState(0);
  const shots = new Map(theirs.shots.map((s) => [s.at, s])), odds = settings.tips && !room.result ? chances(theirs, size) : null;
  function shoot(cell: number) {
    if (!turn || shots.has(cell)) return;
    if (settings.confirm && aim !== cell) return setAim(cell);
    setAim(null);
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

  return (
    <>
      <div className="mx-auto flex w-full max-w-[min(30rem,49dvh,100dvh-19.4rem)] flex-col gap-2">
        <div role="img" aria-label={`Nog te vinden: ${theirs.afloat.length ? `schepen van ${theirs.afloat.join(', ')} vakken` : 'niets meer'}`} className="flex h-4 justify-center gap-2">
          {theirs.afloat.map((length, i) => <span key={i} style={{ width: `${length}rem` }}><Ship length={length} /></span>)}
        </div>
        <Waters sea={theirs} size={size}>
          <div role="group" aria-label={`De zee van ${room.opponent?.name ?? 'de computer'}`} className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${size}, 1fr)` }} onKeyDown={steer}>
            {Array.from({ length: size * size }, (_, cell) => (
              <button key={cell} type="button" tabIndex={cell === focus ? 0 : -1} onFocus={() => setFocus(cell)} aria-disabled={!turn || shots.has(cell)} aria-label={`${placeName(cell, size)}, ${what(cell)}`} onClick={() => shoot(cell)} className={`cursor-pointer transition-colors focus-visible:-outline-offset-4 ${aim === cell && turn ? 'rounded-lg inset-ring-4 inset-ring-primary' : odds?.[cell] === 0 && !shots.has(cell) ? 'bg-black/45' : 'hover:bg-white/20'}`} />
            ))}
          </div>
        </Waters>
      </div>
      <div className="mx-auto flex w-full max-w-[min(30rem,49dvh,100dvh-19.4rem)] items-center gap-4">
        <div role="img" aria-label={`Jouw zee: ${lost} van je ${mine.ships.length} schepen gezonken`} className="w-2/5 shrink-0"><Waters sea={mine} size={size} small /></div>
        <div className="min-w-0 flex-1">
          <Status room={room} send={send}>
            {!turn ? `${opponentName(room)} schiet` : aim !== null ? 'Tik nog eens' : left > 1 ? `Nog ${left} schoten` : 'Jouw schot'}
            {outcome && <span className="font-sans text-lg font-extrabold">{last === room.seat ? 'Jij' : (room.opponent?.name ?? 'Computer')}: {outcome}<span className="sr-only">, {placeName(shot!.at, size)}</span></span>}
          </Status>
        </div>
      </div>
    </>
  );
}
