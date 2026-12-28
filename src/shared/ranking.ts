import type { Member, Seat, UnoView } from './protocol.ts';

export interface Rank {
  seat: Seat;
  /** Equal is the same place. */
  place: number;
}

/** Everyone in a group, the best one first. Where players go `out`, that is what counts, and then who has the lowest score. Who left during the game has no score any more; who left after it keeps the place. `ties` tells equal scores apart, the lowest first. */
export function ranking(members: Member[], { scores, out, ties }: { scores: number[]; out?: Seat[]; ties?: number[] }): Rank[] {
  const value = (seat: Seat) => (!out ? -scores[seat] : out.includes(seat) ? out.indexOf(seat) - out.length : scores[seat]);
  const all = members.flatMap(({ presence }, seat) => (presence === 'gone' && !scores[seat] && !out?.includes(seat) ? [] : [{ seat, value: value(seat), tie: ties?.[seat] ?? 0 }])).sort((a, b) => a.value - b.value || a.tie - b.tie);
  return all.map((me) => ({ seat: me.seat, place: 1 + all.findIndex((o) => o.value === me.value && o.tie === me.tie) }));
}

/** Everyone who still has a turn in Uno, from whoever has it now. */
export function upcoming({ scores, turn, dir }: Pick<UnoView, 'scores' | 'turn' | 'dir'>): Seat[] {
  if (turn === null) return [];
  return scores.map((_, i) => (((turn + i * dir) % scores.length) + scores.length) % scores.length).filter((seat) => scores[seat] > 0);
}
