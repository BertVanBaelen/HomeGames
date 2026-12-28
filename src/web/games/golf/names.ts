// Which names are drawn when balls lie close together. It works in pixels and knows nothing about balls.

export interface Tag {
  /** The middle on screen, and how large it is. */
  x: number;
  y: number;
  wide: number;
  tall: number;
  /** The lowest goes first, and Infinity never shows. */
  rank: number;
  shown: boolean;
}

/** Room around a name that was not there yet, so names on the edge do not come and go. */
const ROOM = 4;

/** Shows the names that do not cover each other. This runs for every picture, so it only changes what it gets, also the order. */
export function untangle(tags: Tag[]) {
  tags.sort((a, b) => a.rank - b.rank);
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i], room = tag.shown ? 0 : ROOM;
    let free = tag.rank < Infinity;
    for (let k = 0; k < i && free; k++) {
      const o = tags[k];
      free = !o.shown || Math.abs(o.x - tag.x) * 2 >= o.wide + tag.wide + 2 * room || Math.abs(o.y - tag.y) * 2 >= o.tall + tag.tall + 2 * room;
    }
    tag.shown = free;
  }
}
