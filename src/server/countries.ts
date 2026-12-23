import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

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
