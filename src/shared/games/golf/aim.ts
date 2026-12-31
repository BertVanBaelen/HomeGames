// Finds a good shot, for the computer and for the tests. Only its push goes into the race, so this may use any arithmetic.
import { roll, type Feel, type Hole, type Push, type Spot } from './ball.ts';

/** The place on the way nearest to (x, z): how far off it is, and how long the way still is from there. */
function nearest({ way }: Hole, x: number, z: number) {
  let off = Infinity, left = 0, rest = 0;
  for (let i = way.length - 1; i > 0; i--) {
    const [ax, az] = way[i - 1], [bx, bz] = way[i], length = Math.hypot(bx - ax, bz - az);
    const part = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (length * length)));
    const d = Math.hypot(x - ax - part * (bx - ax), z - az - part * (bz - az));
    if (d < off) [off, left] = [d, rest + (1 - part) * length];
    rest += length;
  }
  return { off, left };
}

/** How far it still is along the way. */
export function togo(hole: Hole, [x, , z]: Spot): number {
  const { off, left } = nearest(hole, x, z);
  return off + left;
}

/** Where to go from (x, z): the place on the way `by` metres on. That is the cup as soon as nothing bends before it. */
export function ahead(hole: Hole, x: number, z: number, by: number): Hole['cup'] {
  const { way } = hole, still = nearest(hole, x, z).left, [ax, az] = way.at(-2)!;
  if (still <= Math.max(by, Math.hypot(hole.cup[0] - ax, hole.cup[1] - az))) return hole.cup;
  let left = still - by;
  for (let i = way.length - 1; i > 1; i--) {
    const [ax, az] = way[i - 1], [bx, bz] = way[i], length = Math.hypot(bx - ax, bz - az);
    if (left <= length) return [bx + ((ax - bx) * left) / length, bz + ((az - bz) * left) / length];
    left -= length;
  }
  return way[1];
}

/** Mistakes to try a good shot with: turned by an angle, and harder or softer. */
const SLIPS = [[0.1, 1], [-0.1, 1], [0, 0.9], [0, 1.1]];
/** What `after` gives for a ball in the water, and how many metres a mistake that ends there costs. */
const LOST = 100, RISK = 5;
const turned = ([x, z]: Push, by: number, force: number): Push => {
  const cos = Math.cos(by), sin = Math.sin(by);
  return [(x * cos - z * sin) * force, (x * sin + z * cos) * force];
};

/** The best of `tries` random shots, without the computer's mistakes. */
export function aim(hole: Hole, feel: Feel, from: Spot, t: number, tries = 30): Push {
  /** How far it still is after a shot: 0 when it goes in, and a lost ball is the worst. */
  const after = (push: Push) => {
    const { end, in: done, lost } = roll(hole, feel, from, push, t);
    return done ? 0 : lost ? LOST : togo(hole, end);
  };
  const [tx, tz] = ahead(hole, from[0], from[2], 4), to = Math.atan2(tz - from[2], tx - from[0]);
  let best: Push = [0, 0], least = Infinity;
  for (let i = 0; i < tries && least > -1; i++) {
    // Most shots go about the right way, some anywhere: the walls help too.
    const turn = to + (Math.random() + Math.random() - 1) * (i % 4 ? 0.5 : Math.PI), force = 0.1 + 0.899 * Math.random();
    const push: Push = [Math.cos(turn) * force, Math.sin(turn) * force];
    let left = after(push);
    const goes = left === 0;
    // Of the shots that go in it takes the one that forgives a mistake best: below 0, and -1 when it always goes in. A mistake that ends in the water counts against every shot.
    if (goes) left = -1;
    for (const [by, f] of SLIPS) if (left < least) {
      const then = after(turned(push, by, f));
      left += then === LOST ? RISK : goes ? then / 400 : 0;
    }
    if (left < least) [best, least] = [push, left];
  }
  return best;
}
/** The same shot, a little wrong: at most 6° and 12% force, so a player can win. */
export function wobble(push: Push): Push {
  // A hair less than 1, so rounding never makes it longer.
  const force = Math.min(1 + (Math.random() * 2 - 1) * 0.12, (1 - 1e-12) / Math.hypot(...push));
  return turned(push, ((Math.random() * 2 - 1) * 6 * Math.PI) / 180, force);
}
