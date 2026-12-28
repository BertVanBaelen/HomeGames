import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import type { GameId, Room } from '../shared/protocol.ts';
import { Standing } from './Group.tsx';

test('the ranking says points in minigolf, and what it said in the other games', () => {
  const said = (game: GameId, view: { scores: number[]; out?: number[] }) => {
    const room = { game, seat: 1, group: view.scores.map((_, i) => ({ name: `Gast ${i}`, presence: 'here' })) } as Room;
    return renderToStaticMarkup(createElement(Standing, { room, view, onOpen() {} })).replace(/<[^>]+>/g, '');
  };
  expect(said('minigolf', { scores: [1, 0, 0] })).toContain('Gast 0 1 punt');
  expect(said('minigolf', { scores: [1, 0, 0] })).not.toContain('punten');
  expect(said('minigolf', { scores: [3, 0, 0] })).toContain('Gast 0 3 puntenJij 2e van 3');
  expect(said('minigolf', { scores: [2, 2, 0] })).toContain('2 spelers met 2 punten');
  expect(said('vlaggen', { scores: [1, 0, 0] })).toContain('Gast 0 1 juist');
  expect(said('uno', { scores: [1, 2, 3], out: [] })).toContain('Gast 0 1 kaart');
  expect(said('uno', { scores: [0, 2, 3], out: [0] })).toContain('Gast 0 is uit');
});
