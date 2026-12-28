import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { FEELS, HOLES } from '../../shared/games/golf/holes.ts';
import { typeOf } from '../../shared/games/types.ts';
import type { GolfView, Room, Seat } from '../../shared/protocol.ts';
import { ranking } from '../../shared/ranking.ts';
import { Everyone, Podium, Standing, type Tab } from '../Group.tsx';
import { Crown, NotLoaded, opponentName, pop, Scores, Status, type BoardProps } from '../ui.tsx';
import { createInput } from './golf/input.ts';
import { createRace, type Told } from './golf/race.ts';
import { createScene, type Scene } from './golf/scene.ts';

/** With "minder beweging" the view is always calm. */
const LESS = matchMedia('(prefers-reduced-motion: reduce)');
const MINE = '#ff7a1a', OTHERS = ['#2457d6', '#d92f7a', '#6b3fc9', '#0f7a50', '#1b1f3b', '#b3202a', '#0b7285'];
const COUNT = { 3: '#ff6b5e', 2: '#ffc831', 1: '#7cd4b4' } as Record<number, string>;
const ballName = (room: Room, seat: Seat) => room.group?.[seat].name ?? room.opponent?.name ?? 'Computer';

// Names on balls are drawn on a canvas, which does not wait for a font by itself.
let lettered = false;
const letter = () => void (lettered = true);

/** The race as it may be seen now, with the shots of this device. It looks again ten times per second, also when there is no 3D. */
function useRace(room: Room, view: GolfView, arrived: number, canvas: RefObject<HTMLCanvasElement | null>) {
  const [race] = useState(createRace), look = () => race.told(performance.now());
  const [told, setTold] = useState<Told>(() => {
    race.hear(room, view, arrived);
    return look();
  });
  const tick = () => {
    const next = look();
    // For the browser tests, which play with it.
    if (canvas.current) Object.assign(canvas.current.dataset, race.data(performance.now()));
    setTold((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
  };
  useEffect(() => {
    race.hear(room, view, arrived);
    tick();
  }, [room, view, arrived]);
  useEffect(() => {
    const clock = setInterval(tick, 100);
    return () => clearInterval(clock);
  }, []);
  return { race, told, tick };
}

export default function Minigolf({ room, view, arrived, lost, me, send, settings }: BoardProps<GolfView> & { me: string; arrived: number; lost: boolean }) {
  const field = useRef<HTMLDivElement>(null), picture = useRef<HTMLCanvasElement>(null), scene = useRef<Scene>(null);
  const { race, told, tick } = useRace(room, view, arrived, picture), hole = HOLES[view.hole];
  const [failed, setFailed] = useState(false), fail = () => setFailed(true), [tab, setTab] = useState<Tab | null>(null);
  /** The podium comes instead of the field. */
  const podium = room.group !== null && view.phase === 'done';
  const first = room.group ? ranking(room.group, told).filter((r) => r.place === 1) : [], leader = first.length === 1 ? first[0].seat : null;
  /** For the pictures, which are drawn between two renders. */
  const live = useRef({ room, view, send, settings, leader });
  live.current = { room, view, send, settings, leader };

  useEffect(() => {
    if (failed || podium) return;
    const canvas = document.createElement('canvas');
    // The ring lies inside, because the field cuts off what is outside. It must win from the ring of the whole site.
    canvas.className = 'absolute inset-0 h-full w-full touch-none select-none rounded-[calc(1.8rem-4px)] focus-visible:-outline-offset-4! focus-visible:outline-neutral!';
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    field.current!.prepend(canvas);
    let made: Scene;
    try { made = createScene(canvas, fail); } catch {
      canvas.remove();
      return fail();
    }
    [picture.current, scene.current] = [canvas, made];
    const input = createInput(canvas, {
      can: () => race.can(performance.now()),
      yaw: made.yaw,
      shoot: (push) => { const move = race.shoot(push, performance.now()); if (move) live.current.send({ t: 'move', move }); tick(); },
    });
    made.onFrame = () => {
      const now = performance.now(), { room, view, settings, leader } = live.current, { start } = HOLES[view.hole], t = race.time(now), [x, , z] = race.ball(room.seat, now).spot;
      const above = settings.calm || LESS.matches ? 1 : race.above(now), follow = above === 1 ? room.seat : race.follow(now);
      const balls = view.balls.flatMap(({ gone }, seat) => {
        if (gone) return [];
        const { spot, now: state } = race.ball(seat, now), mine = seat === room.seat, leads = seat === leader;
        // At the start all balls lie on the same place, and yours is the one to see.
        const under = !mine && spot[0] === x && spot[2] === z, waits = spot[0] === start[0] && spot[2] === start[1];
        // A name over the cup would hide where you aim.
        return [{ id: seat, name: lettered ? ballName(room, seat) : '', colour: mine ? MINE : OTHERS[seat % OTHERS.length], spot, mine, hidden: under || state === 'wet', leads, named: !waits && state !== 'in' }];
      });
      return { t, balls, follow, aim: input.aim(), guide: settings.tips, above, still: LESS.matches };
    };
    const sizes = new ResizeObserver(made.resize);
    sizes.observe(canvas);
    document.fonts.load('700 40px "Fredoka Variable"', live.current.view.balls.map((_, seat) => ballName(live.current.room, seat)).join('')).then(letter, letter);
    return () => {
      sizes.disconnect();
      input.stop();
      made.dispose();
      canvas.remove();
      picture.current = scene.current = null;
    };
  }, [failed, podium]);

  const turn = `${room.id} ${room.round} ${view.number}`;
  useEffect(() => {
    if (!scene.current) return;
    picture.current!.setAttribute('aria-label', `Hole ${hole.name}. Met het toetsenbord: links en rechts om te richten, omhoog en omlaag voor de kracht, spatie om te slaan.`);
    try { scene.current.show(hole, typeOf(FEELS, room.type)); } catch { fail(); }
  }, [turn, failed, podium]);
  // After the hole is there. Without 3D as well, or the others would wait for this device. Once more when the connection was lost, because it may not have arrived.
  useEffect(() => {
    if (view.phase === 'load' && !lost) send({ t: 'move', move: { ready: view.number - 1 } });
  }, [turn, view.run, lost]);

  const everyone = room.group && <Everyone room={room} view={told} tab={tab} onTab={setTab} />;
  if (podium) return <><Podium room={room} view={view} send={send} />{everyone}</>;
  return (
    <>
      {room.group ? <Standing room={room} view={told} onOpen={() => setTab('ranking')} /> : <Scores room={room} me={me} score={told.scores} />}
      <div ref={field} className="relative flex min-h-64 flex-1 overflow-hidden rounded-[1.8rem] border-4 border-white bg-[#19bdea] short:min-h-40 tiny:mt-1.5">
        {failed ? <div className="m-auto text-base-content"><NotLoaded text="3D lukt niet op dit toestel." /></div> : <Above room={room} view={view} told={told} name={hole.name} />}
      </div>
      <Status room={room} send={send}>{failed ? whichHole(view) : <><Line room={room} view={view} told={told} /><First room={room} view={view} told={told} /></>}</Status>
      {everyone}
    </>
  );
}

const winner = (view: GolfView) => view.balls.findIndex((b) => b.place === 1);
/** What lies large over the field and never catches a finger. It is only for the eye: the canvas has the name of the hole, and the line below says who was first. */
function Above({ room, view, told, name }: { room: Room; view: GolfView; told: Told; name: string }) {
  // At the top, because the ball lies in the cup in the middle.
  const first = winner(view), early = view.phase === 'load' || view.phase === 'count';
  return (
    <div aria-hidden="true" className="font-display pointer-events-none absolute inset-0 flex flex-col items-center justify-center font-bold text-base-content">
      <AnimatePresence>
        {early && <motion.span key="name" initial={{ y: -80 }} animate={{ y: 0 }} exit={{ y: -80, opacity: 0 }} transition={pop} className="absolute top-3 rounded-full bg-white px-5 py-1.5 text-2xl">{name}</motion.span>}
        {told.count && <motion.span key={told.count} initial={{ scale: 0.2, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 1.6, opacity: 0, transition: { duration: 0.2 } }} transition={pop} className="absolute flex size-40 items-center justify-center rounded-full border-8 border-white text-[7rem] leading-none shadow-xl short:size-34 short:text-[6rem]" style={{ background: COUNT[told.count] }}>{told.count}</motion.span>}
        {told.over && first >= 0 && !room.result && (
          <motion.span key="over" initial={{ y: -160 }} animate={{ y: 0 }} exit={{ y: -160 }} transition={pop} className="absolute top-3 flex max-w-[calc(100%-1.5rem)] items-center gap-3 rounded-full bg-white px-6 py-2 text-4xl shadow-xl">
            <Crown size={48} /><span className="truncate">{first === room.seat ? 'Jij' : ballName(room, first)}</span>
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}

const whichHole = ({ number, total }: GolfView) => `Hole ${number} van ${total}`;
export function Line({ room, view, told: { mine, place, left, over } }: { room: Room; view: GolfView; told: Told }) {
  if (view.phase === 'load' || view.phase === 'count' || room.opponent?.away) return whichHole(view);
  // Your ball may still roll or drop when the other one was just ahead.
  if (over && view.balls[room.seat].place === null) return !room.group ? `${opponentName(room)} is eerste` : view.balls.every((b, seat) => seat === room.seat || b.gone || b.place !== null) ? 'De anderen zijn binnen' : 'De tijd is om';
  if (mine === 'wet') return 'In het water!';
  // In a group the time goes on while your ball rolls.
  if (mine === 'rolls' && left === null) return 'Je bal rolt';
  if (mine === 'in') return place === null ? 'Binnen!' : place === 1 ? 'Je bent eerste!' : `Je bent ${place}e`;
  if (left === null) return 'Sleep en laat los';
  // Not every second for who listens.
  return <><span aria-hidden="true">Nog {left} {left === 1 ? 'seconde' : 'seconden'}</span><span className="sr-only">{left > 5 ? `Nog ${Math.ceil(left / 5) * 5}` : 'Minder dan 5'} seconden</span></>;
}
/** Who was first in a group, for who listens, unless the line says it already. */
export function First({ room, view, told }: { room: Room; view: GolfView; told: Told }) {
  const first = winner(view);
  return told.over && room.group && first >= 0 && first !== room.seat && <span className="sr-only">. {ballName(room, first)} is eerste</span>;
}
