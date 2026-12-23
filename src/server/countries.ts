import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The 193 members of the United Nations by region, plus Vatican City and Palestine. */
export const CODES: readonly string[] = `
dz ao bj bw bf bi cv cm cf td km cg cd ci dj eg gq er sz et ga gm gh gn gw ke ls lr ly mg mw ml mr mu ma mz na ne ng rw st sn sc sl so za ss sd tz tg tn ug zm zw
ag ar bs bb bz bo br ca cl co cr cu dm do ec sv gd gt gy ht hn jm mx ni pa py pe kn lc vc sr tt us uy ve
af bh bd bt bn kh cn kp kr id in ir iq il jp jo kz kw kg la lb my mv mn mm np om pk ph qa sa sg lk sy tj th tl tr tm ae uz vn ye
al ad am at az by be ba bg hr cy cz dk ee fi fr ge de gr hu is ie it lv li lt lu mt md mc me nl mk no pl pt ro ru sm rs sk si es se ch ua gb
au fj ki mh fm nr nz pw pg ws sb to tv vu
va ps`.trim().split(/\s+/);

/** Flags that are nearly the same never appear together as answers. */
export const LOOKALIKES = [['td', 'ro'], ['id', 'mc'], ['nl', 'lu']];

const names = new Intl.DisplayNames('nl', { type: 'region' });
export const countryName = (code: string): string => (code === 'ps' ? 'Palestina' : names.of(code.toUpperCase())!);

/** The flag without the country code that flag-icons puts in the ids. */
export function flagSvg(code: string): string {
  const file = fileURLToPath(import.meta.resolve(`flag-icons/flags/4x3/${code}.svg`));
  const svg = readFileSync(file, 'utf8');
  const ids = [...new Set([...svg.matchAll(/\bid="([^"]*)"/g)].map((m) => m[1]))];
  const renamed = (id: string) => `i${ids.indexOf(id)}`;
  return svg.replace(/\bid="([^"]*)"/g, (_, id) => `id="${renamed(id)}"`).replace(/(href="|url\()#([^")]+)/g, (_, start, id) => `${start}#${renamed(id)}`);
}
