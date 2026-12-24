import { expect, test } from 'vitest';
import { countryName } from './countries.ts';
import { DECK } from './games/uno.ts';
import { GAMES, type FlagsView, type GameId, type GridView, type MapView, type UnoView } from './protocol.ts';
import { REGIONS, WORLD } from './regions.ts';
import { nextSolo, playSolo, readSolo, soloRoom, startSolo, type Solo } from './solo.ts';

const board = (solo: Solo) => (soloRoom(solo).view as GridView).board;
const move = (solo: Solo, move: unknown) => playSolo(solo, { t: 'move', move })!;
/** Something this player may do now. */
function anything(solo: Solo, i: number): unknown {
  const { view } = soloRoom(solo);
  if (solo.game === 'vlaggen') return { flag: (view as FlagsView).flag, pick: 0 };
  if (solo.game === 'landen') return { at: (view as MapView).number - 1, pick: 'be' };
  if (solo.game !== 'uno') return i % 9;
  const { hand, drawn } = view as UnoView, card = hand.find((c) => c.ok);
  return card ? { play: card.id, colour: 'geel' } : drawn ? { pass: true } : { draw: true };
}
function finish(solo: Solo): Solo {
  for (let i = 0; i < 3000 && soloRoom(solo).result === null; i++) solo = nextSolo(solo)?.next() ?? move(solo, anything(solo, i));
  return solo;
}

test('the computer answers a second after your move', () => {
  let solo = startSolo('oxo', WORLD);
  expect([soloRoom(solo).opponent, soloRoom(solo).seat, nextSolo(solo)]).toEqual([null, 0, null]);
  solo = move(solo, 4);
  expect(board(solo).filter((c) => c !== null)).toHaveLength(1);
  // It is not your turn, so nothing changes, not even the time the computer takes.
  expect(move(solo, 0)).toBe(solo);
  expect(nextSolo(solo)!.ms).toBe(1000);
  expect(board(nextSolo(solo)!.next()).filter((c) => c !== null)).toHaveLength(2);
});

test.each(Object.keys(GAMES) as GameId[])('%s can be played to the end, saved at any moment, and again', (game) => {
  for (let round = 1, solo = startSolo(game, 'Europa'); round <= 4; round++) {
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
  const solo = startSolo('uno', WORLD);
  expect(playSolo(solo, { t: 'again' })).toBe(solo);
  expect(playSolo(solo, { t: 'leave' })).toBeNull();
});

test('a region stays for every round, and only matters to the games with countries', () => {
  let solo = startSolo('landen', 'Zuid-Amerika');
  const south = REGIONS['Zuid-Amerika'].map(countryName), seen = new Set<string>();
  for (let round = 0; round < 5; round++) {
    for (const q of solo.state.questions) seen.add(countryName(q.answer));
    solo = playSolo(finish(solo), { t: 'again' })!;
  }
  for (const name of seen) expect(south).toContain(name);
  expect([soloRoom(solo).region, soloRoom(startSolo('oxo', 'Europa')).region]).toEqual(['Zuid-Amerika', null]);
});

test('alone the flag comes with its country, because the picture is on the device', () => {
  const solo = startSolo('vlaggen', 'Europa'), { flag, code } = soloRoom(solo).view as FlagsView;
  expect(flag).not.toContain(code);
  expect(REGIONS.Europa).toContain(code);
});

test('the cards of the computer stay out of sight', () => {
  const solo = startSolo('uno', WORLD), { hand, others } = soloRoom(solo).view as UnoView;
  expect([hand.length, others, DECK.length]).toEqual([7, 7, 108]);
  expect(JSON.stringify(soloRoom(solo).view)).not.toContain('hands');
});

test('something saved that is no game is forgotten', () => {
  const solo = startSolo('oxo', WORLD);
  for (const text of [null, '', '{', 'null', '1', '[]', '{}', JSON.stringify({ ...solo, game: 'toString' }), JSON.stringify({ ...solo, state: null }), JSON.stringify({ ...startSolo('vlaggen', WORLD), state: {} })]) expect(readSolo(text)).toBeNull();
});
