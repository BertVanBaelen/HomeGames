/**
 * The 193 members of the United Nations, Vatican City and Palestine, once each. A region has at least
 * 10 countries, so it can fill a round. Countries without a region of their own only count for the continent.
 */
const TABLE: Record<string, Record<string, string>> = {
  Europa: {
    'Noord-Europa': 'dk ee fi gb ie is lt lv no se',
    'West-Europa': 'ad at be ch de fr li lu mc nl',
    'Zuid-Europa': 'al ba cy es gr hr it me mk mt pt rs si sm va',
    'Oost-Europa': 'bg by cz hu md pl ro ru sk ua',
  },
  Azië: {
    'Midden-Oosten en Kaukasus': 'ae am az bh ge il iq ir jo kw lb om ps qa sa sy tr ye',
    'Centraal- en Zuid-Azië': 'af bd bt in kg kz lk mv np pk tj tm uz',
    'Oost- en Zuidoost-Azië': 'bn cn id jp kh kp kr la mm mn my ph sg th tl vn',
  },
  Afrika: {
    'Noord- en West-Afrika': 'bf bj ci cv dz eg gh gm gn gw lr ly ma ml mr ne ng sd sl sn tg tn',
    'Midden- en Zuidelijk Afrika': 'ao bw cd cf cg cm ga gq ls na st sz td za',
    'Oost-Afrika': 'bi dj er et ke km mg mu mw mz rw sc so ss tz ug zm zw',
  },
  'Noord-Amerika': {
    '': 'ca us',
    'Midden-Amerika en Caraïben': 'ag bb bs bz cr cu dm do gd gt hn ht jm kn lc mx ni pa sv tt vc',
  },
  'Zuid-Amerika': { '': 'ar bo br cl co ec gy pe py sr uy ve' },
  Oceanië: { '': 'au fj fm ki mh nr nz pg pw sb to tv vu ws' },
};

export const WORLD = 'Hele wereld';
export const CONTINENTS = Object.entries(TABLE).map(([name, parts]) => ({ name, regions: Object.keys(parts).filter(Boolean) }));
/** Everything that can be chosen, by the name players see. */
export const REGIONS: Record<string, readonly string[]> = { [WORLD]: [] };
for (const [continent, parts] of Object.entries(TABLE)) {
  REGIONS[continent] = Object.values(parts).flatMap((codes) => codes.split(' '));
  for (const [region, codes] of Object.entries(parts)) if (region) REGIONS[region] = codes.split(' ');
}
export const CODES: readonly string[] = (REGIONS[WORLD] = CONTINENTS.flatMap((c) => REGIONS[c.name]));
