import { gridGame } from './grid.ts';

const small = { w: 3, h: 3, n: 3, look: 9 };
export const oxo = gridGame({
  klassiek: { name: 'Klassiek', about: 'Drie op een rij wint.', ...small },
  groot: { name: 'Groot bord', about: 'Een bord van 5 op 5. Vier op een rij wint.', w: 5, h: 5, n: 4, look: 4 },
  omgekeerd: { name: 'Omgekeerd', about: 'Wie drie op een rij maakt, verliest.', ...small, lose: true },
  verdwijnen: { name: 'Verdwijnen', about: 'Je hebt er hoogstens drie. Zet je een vierde, dan verdwijnt je oudste.', ...small, look: 6, keep: 3 },
});
