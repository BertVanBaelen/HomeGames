import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import type { GameId, Room } from '../shared/protocol.ts';
import { Everyone, Podium, Standing } from './Group.tsx';
import { Scores } from './ui.tsx';

/** Only the text. */
const text = (it: ReactElement) => renderToStaticMarkup(it).replace(/<[^>]+>/g, '');
const race = (game: GameId, scores: number[], more = {}) => ({ game, seat: 1, group: scores.map((_, i) => ({ name: `Gast ${i}`, presence: 'here' })), ...more }) as Room;

test('the ranking says strokes in minigolf, and what it said in the other games', () => {
  const said = (game: GameId, view: { scores: number[]; out?: number[]; fewest?: true }) => text(createElement(Standing, { room: race(game, view.scores), view, onOpen() {} }));
  expect(said('minigolf', { scores: [1, 2, 2], fewest: true })).toContain('Gast 0 1 slagJij 2e van 3');
  expect(said('minigolf', { scores: [11, 12, 13], fewest: true })).toContain('Gast 0 11 slagenJij 2e van 3');
  expect(said('minigolf', { scores: [2, 2, 3], fewest: true })).toContain('2 spelers met 2 slagen');
  expect(said('vlaggen', { scores: [1, 0, 0] })).toContain('Gast 0 1 juist');
  expect(said('uno', { scores: [1, 2, 3], out: [] })).toContain('Gast 0 1 kaart');
  expect(said('uno', { scores: [0, 2, 3], out: [0] })).toContain('Gast 0 is uit');
});

test('the list of everyone and the podium say strokes too', () => {
  const scores = [11, 12, 1, 20], view = { scores, fewest: true as const };
  const list = text(createElement(Everyone, { room: race('minigolf', scores), view, tab: 'ranking', onTab() {} }));
  expect(list).toMatch(/Gast 21 slag2.*Gast 011 slagen3.*Jij12 slagen4.*Gast 320 slagen$/);
  const podium = text(createElement(Podium, { room: race('minigolf', scores, { result: 'lose' }), view, send() {} }));
  expect(podium).toContain('Gast 2 wint!');
  expect(podium).toMatch(/1e plaats1 slag.*2e plaats11 slagen.*3e plaats12 slagen.*20 slagen/);
});

test('with two the crown is for the most points, and for the fewest strokes in minigolf', () => {
  const said = (score: number[], fewest?: boolean, seat = 0) => {
    const html = renderToStaticMarkup(createElement(Scores, { room: { game: 'minigolf', seat, opponent: { name: 'Sam', away: false } } as Room, me: 'Noor', score, fewest }));
    return [!html.includes('<svg') ? null : html.split('<svg')[0].includes('>Sam<') ? 'Sam' : 'Noor', html.match(/<p class[^>]*>(.*)<\/p>/)![1]];
  };
  expect(said([11, 12], true)).toEqual(['Noor', 'Jij staat voor met 11-12']);
  expect(said([11, 12], true, 1)).toEqual(['Sam', 'Sam staat voor met 11-12']);
  expect(said([12, 12], true)).toEqual([null, 'Het staat 12-12']);
  expect(said([11, 12])).toEqual(['Sam', 'Sam staat voor met 12-11']);
  expect(said([2, 1])).toEqual(['Noor', 'Jij staat voor met 2-1']);
});
