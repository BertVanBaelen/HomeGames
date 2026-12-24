import { gridGame } from './grid.ts';

const board = { w: 7, h: 6, n: 4, fall: true } as const;
export const vier = gridGame({
  klassiek: { name: 'Klassiek', about: 'Vier op een rij wint.', ...board, look: 2 },
  vijf: { name: 'Vijf op een rij', about: 'Een groter bord. Vijf op een rij wint.', w: 9, h: 7, n: 5, fall: true, look: 3 },
  omgekeerd: { name: 'Omgekeerd', about: 'Wie vier op een rij maakt, verliest.', ...board, lose: true, look: 4 },
});
