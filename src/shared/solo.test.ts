import { afterEach, expect, test, vi } from 'vitest';
import { countryName } from './countries.ts';
import { games } from './games/index.ts';
import { DECK } from './games/uno.ts';
import { GAMES, type FlagsView, type GameId, type GolfView, type GridView, type MapView, type SeaView, type UnoView } from './protocol.ts';
import { REGIONS, WORLD } from './regions.ts';
import { nextSolo, playSolo, readSolo, resumeSolo, soloRoom, startSolo, stopSolo, type Solo } from './solo.ts';

afterEach(() => { vi.useRealTimers(); });
const start = (game: GameId, region: string | null = WORLD, type = 'klassiek') => startSolo({ game, region, type });
const board = (solo: Solo) => (soloRoom(solo).view as GridView).board;
const move = (solo: Solo, move: unknown) => playSolo(solo, { t: 'move', move })!;
/** Something this player may do now. */
function anything(solo: Solo, i: number): unknown {
  const { view } = soloRoom(solo);
  if (solo.game === 'vlaggen') return { flag: (view as FlagsView).flag, pick: 0 };
  if (solo.game === 'landen') return { at: (view as MapView).number - 1, pick: 'be' };
  if (solo.game === 'zeeslag') {
    const { ready, mine, theirs, size } = view as SeaView;
    return ready[0] ? Array.from({ length: size * size }, (_, c) => c).find((c) => !theirs.shots.some((s) => s.at === c)) : mine.ships;
  }
  if (solo.game !== 'uno') return i % (view as GridView).board.length;
  const { hand, drawn, colours } = view as UnoView, card = hand.find((c) => c.ok);
  return card ? { play: card.id, colour: colours[i % colours.length] } : drawn ? { pass: true } : { draw: true };
}
function finish(solo: Solo): Solo {
  for (let i = 0; i < 3000 && soloRoom(solo).result === null; i++) solo = nextSolo(solo)?.next() ?? move(solo, anything(solo, i));
  return solo;
}

test('the computer answers a second after your move', () => {
  let solo = start('oxo');
  expect([soloRoom(solo).opponent, soloRoom(solo).seat, nextSolo(solo)]).toEqual([null, 0, null]);
  solo = move(solo, 4);
  expect(board(solo).filter((c) => c !== null)).toHaveLength(1);
  // It is not your turn, so nothing changes, not even the time the computer takes.
  expect(move(solo, 0)).toBe(solo);
  expect(nextSolo(solo)!.ms).toBe(1000);
  expect(board(nextSolo(solo)!.next()).filter((c) => c !== null)).toHaveLength(2);
});

const EVERYTHING = (Object.keys(GAMES) as GameId[]).flatMap((game) => Object.keys(games[game].types).map((type) => [game, type] as const));
test.each(EVERYTHING)('%s (%s) can be played to the end, saved at any moment, and again', (game, type) => {
  for (let round = 1, solo = start(game, 'Europa', type); round <= 4; round++) {
    expect(soloRoom(solo).type).toBe(type);
    expect(readSolo(JSON.stringify(solo))).toEqual(solo);
    const { wins } = solo;
    solo = finish(solo);
    const { result } = soloRoom(solo);
    expect(solo.wins).toEqual([wins[0] + Number(result === 'win'), wins[1] + Number(result === 'lose')]);
    expect(nextSolo(solo)).toBeNull();
    expect(readSolo(JSON.stringify(solo))).toEqual(solo);
    solo = playSolo(solo, { t: 'again' })!;
    expect(soloRoom(solo)).toMatchObject({ round: round + 1, result: null, wins: solo.wins });
    // The other one starts every second round.
    if (game === 'oxo' || game === 'vier') expect((soloRoom(solo).view as GridView).turn).toBe(round % 2);
  }
});

test('again only counts after the end, and leaving ends the game', () => {
  const solo = start('uno');
  expect(playSolo(solo, { t: 'again' })).toBe(solo);
  expect(playSolo(solo, { t: 'leave' })).toBeNull();
});

test('a region stays for every round, and only matters to the games with countries', () => {
  let solo = start('landen', 'Zuid-Amerika');
  const south = REGIONS['Zuid-Amerika'].map(countryName), seen = new Set<string>();
  for (let round = 0; round < 5; round++) {
    for (const q of solo.state.questions) seen.add(countryName(q.answer));
    solo = playSolo(finish(solo), { t: 'again' })!;
  }
  for (const name of seen) expect(south).toContain(name);
  expect([soloRoom(solo).region, soloRoom(start('oxo', 'Europa')).region]).toEqual(['Zuid-Amerika', null]);
});

test('alone the flag comes with its country, because the picture is on the device', () => {
  const pictures = (game: GameId, type?: string) => (soloRoom(start(game, 'Europa', type)).view as FlagsView).codes!;
  const { flag, codes } = soloRoom(start('vlaggen', 'Europa')).view as FlagsView;
  expect(Object.keys(codes!)).toEqual([flag]);
  expect(REGIONS.Europa).toContain(codes![flag]);
  expect(new Set(Object.values(pictures('vlaggen', 'omgekeerd'))).size).toBe(4);
  expect([Object.keys(pictures('landen', 'vlag')).length, pictures('landen')]).toEqual([1, {}]);
});

test('only against the clock there is a time limit alone', () => {
  expect(soloRoom(start('vlaggen', WORLD, 'snel')).timer).toEqual({ left: 5000, total: 5000 });
  expect(soloRoom(start('vlaggen')).timer).toBeNull();
  const late = nextSolo(start('landen', WORLD, 'snel'))!;
  expect(late.ms).toBe(10_000);
  expect(soloRoom(late.next()).view).toMatchObject({ phase: 'reveal', mine: null });
});

test.each(Object.keys(GAMES) as GameId[])('%s saved by version 0.4.0, which knew no versions, goes on as a classic game', (game) => {
  const { type: _, state, ...old } = start(game, 'Europa'), { type: _t, order: _o, dir: _d, out: _u, turns: _n, ...before } = state;
  for (const q of before.questions ?? []) for (const key of ['area', 'flags']) delete q[key];
  const solo = readSolo(JSON.stringify({ ...old, state: before }))!;
  expect(soloRoom(solo).type).toBe('klassiek');
  expect(soloRoom(finish(solo)).result).not.toBeNull();
  expect(soloRoom(playSolo(finish(solo), { t: 'again' })!)).toMatchObject({ round: 2, type: 'klassiek' });
});

test('the cards of the computer stay out of sight', () => {
  const solo = start('uno'), { hand, scores } = soloRoom(solo).view as UnoView;
  expect([hand.length, scores, DECK.length]).toEqual([7, [7, 7], 108]);
  expect(JSON.stringify(soloRoom(solo).view)).not.toContain('hands');
});

test('something saved that is no game is forgotten', () => {
  const solo = start('oxo');
  for (const text of [null, '', '{', 'null', '1', '[]', '{}', JSON.stringify({ ...solo, game: 'toString' }), JSON.stringify({ ...solo, state: null }), JSON.stringify({ ...start('vlaggen'), state: {} })]) expect(readSolo(text)).toBeNull();
});

test('after a stop a race counts down again, and every other game is still the same', () => {
  const race = (solo: Solo) => soloRoom(solo).view as GolfView;
  // Loading, counting down, and then the computer hits.
  let solo = start('minigolf');
  for (let i = 0; i < 3; i++) solo = nextSolo(solo)!.next();
  expect(race(solo)).toMatchObject({ phase: 'play', number: 1 });
  expect(race(solo).balls[1].shot).not.toBeNull();
  // The computer sometimes hits it in at once.
  const stopped = (done: boolean) => { const { state } = structuredClone(solo); state.balls[1].shot.in = done; return resumeSolo(readSolo(JSON.stringify({ ...solo, state }))!); };
  expect(race(stopped(true))).toMatchObject({ phase: 'count', number: 1, scores: [0, 0], balls: [{ place: null }, { place: 1, strokes: 1 }] });
  const on = stopped(false);
  expect(race(on)).toMatchObject({ phase: 'count', number: 1, hole: race(solo).hole, scores: [0, 0] });
  expect(race(on).balls[1]).toMatchObject({ shot: null, strokes: 0 });
  expect([on.id, on.round, nextSolo(on)!.ms > 2900]).toEqual([solo.id, 1, true]);
  for (const game of (Object.keys(GAMES) as GameId[]).filter((id) => id !== 'minigolf')) {
    const other = start(game);
    expect(resumeSolo(other)).toBe(other);
  }
});

test('a race saved by the version without strokes is forgotten', () => {
  const solo = start('minigolf'), { times, ...old } = solo.state;
  expect(times).toEqual([0, 0]);
  expect(readSolo(JSON.stringify(solo))).toEqual(solo);
  expect(readSolo(JSON.stringify({ ...solo, state: old }))).toBeNull();
});

test('an hour with the app closed adds nothing to the time of a hole, also twice, and other games do not notice a stop', () => {
  vi.useFakeTimers();
  const next = (solo: Solo) => { const { ms, next } = nextSolo(solo)!; vi.advanceTimersByTime(ms); return next(); };
  let solo = next(next(start('minigolf')));
  for (const played of [1000, 1500]) {
    vi.advanceTimersByTime(played);
    const saved = JSON.stringify(stopSolo(solo));
    vi.advanceTimersByTime(3_600_000);
    solo = resumeSolo(readSolo(saved)!);
    expect(solo.stopped).toBeUndefined();
    solo = next(solo);
  }
  expect([soloRoom(solo).view, solo.state.played]).toMatchObject([{ phase: 'play' }, 2500]);
  vi.useRealTimers();
  for (const game of (Object.keys(GAMES) as GameId[]).filter((id) => id !== 'minigolf')) {
    const other = start(game);
    expect(stopSolo(other)).toBe(other);
  }
});
