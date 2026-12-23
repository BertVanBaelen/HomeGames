/**
 * Draws src/web/games/world.json from the public domain maps of Natural Earth (package world-atlas).
 * Run it again with `node scripts/world.ts` after a change here or in src/shared/regions.ts.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { geoContains, geoMercator, geoPath, type GeoContext } from 'd3-geo';
import { feature, merge } from 'topojson-client';
import { presimplify, quantile, simplify } from 'topojson-simplify';
import { CODES } from '../src/shared/regions.ts';

/** Names in the atlas that differ from the English names Node knows. Two breakaway areas belong to their country here. */
const NAMES: Record<string, string[]> = {
  ag: ['Antigua and Barb.'], ba: ['Bosnia and Herz.'], cd: ['Dem. Rep. Congo'], cf: ['Central African Rep.'], cg: ['Congo'], ci: ["Côte d'Ivoire"],
  cv: ['Cabo Verde'], cy: ['Cyprus', 'N. Cyprus'], do: ['Dominican Rep.'], gq: ['Eq. Guinea'], kn: ['St. Kitts and Nevis'], lc: ['Saint Lucia'],
  mh: ['Marshall Is.'], mk: ['Macedonia'], mm: ['Myanmar'], ps: ['Palestine'], sb: ['Solomon Is.'], so: ['Somalia', 'Somaliland'], ss: ['S. Sudan'],
  st: ['São Tomé and Principe'], sz: ['eSwatini'], tr: ['Turkey'], tt: ['Trinidad and Tobago'], us: ['United States of America'], va: ['Vatican'],
  vc: ['St. Vin. and Gren.'],
};
/** Tuvalu is not in the atlas, and the largest island of Kiribati lies far from its capital. */
const PLACES: Record<string, [number, number]> = { tv: [179.2, -8.52], ki: [172.98, 1.45] };
/** The map is this many units wide. Whole units are precise enough at the deepest zoom. */
const WIDTH = 10_000;

const english = new Intl.DisplayNames('en', { type: 'region' });
const raw = JSON.parse(readFileSync(fileURLToPath(import.meta.resolve('world-atlas/countries-50m.json')), 'utf8'));

// The atlas draws who is in control; this map follows the United Nations. So Crimea goes from Russia to Ukraine.
const [russia, ukraine] = ['Russia', 'Ukraine'].map((name) => raw.objects.countries.geometries.find((s: any) => s.properties.name === name));
const crimea = (feature(raw, russia) as any).geometry.coordinates.findIndex((coordinates: any) => geoContains({ type: 'Polygon', coordinates }, [34.1, 45.3]));
if (crimea < 0 || ukraine.type !== 'MultiPolygon') throw new Error('The atlas has changed: look at Crimea');
ukraine.arcs.push(...russia.arcs.splice(crimea, 1));

const weighed = presimplify(raw);
const atlas: any = simplify(weighed, quantile(weighed, 0.55));
const shapes: any[] = atlas.objects.countries.geometries;

// The cut lies in the Bering Strait, so Russia stays in one piece.
const projection = geoMercator().rotate([-11, 0]).scale(WIDTH / (2 * Math.PI)).translate([WIDTH / 2, 0]).precision(0);

type Ring = [number, number][];
/** The outlines of one polygon in whole map units. */
function rings(polygon: any): Ring[] {
  const out: Ring[] = [];
  const add = (x: number, y: number) => {
    const p: [number, number] = [Math.round(x), Math.round(y)], last = out.at(-1)!.at(-1);
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.at(-1)!.push(p);
  };
  const context: GeoContext = { beginPath() {}, arc() {}, closePath() {}, moveTo: (x, y) => (out.push([]), add(x, y)), lineTo: add };
  geoPath(projection, context)({ type: 'Polygon', coordinates: polygon });
  return out.filter((r) => r.length > 2);
}
/** Morocco ends at 27°40' north. What the atlas draws below that is Western Sahara. */
const SAHARA = Math.round(projection([-11, 27.667])![1]);
/** The part of an outline on one side of that line. */
const cut = (r: Ring, north: boolean): Ring => {
  const keep = (p: [number, number]) => p[1] <= SAHARA === north;
  return r.flatMap((p, i) => {
    const q = r[(i + 1) % r.length], out: Ring = keep(p) ? [p] : [];
    if (keep(p) !== keep(q)) out.push([Math.round(p[0] + ((q[0] - p[0]) * (SAHARA - p[1])) / (q[1] - p[1])), SAHARA]);
    return out;
  });
};
const path = (r: Ring) => `M${r[0]}l${r.slice(1).map(([x, y], i) => `${x - r[i][0]} ${y - r[i][1]}`).join(' ')}z`.replaceAll(' -', '-');
const area = (r: Ring) => Math.abs(r.reduce((sum, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return sum + x * b - a * y; }, 0));
const polygons = (geometries: any[]): any[] => (merge(atlas, geometries) as any).coordinates;

const countries: Record<string, { d: string; box: [number, number, number, number] }> = {};
const used = new Set<any>();
const neutral: Ring[] = [];
for (const code of CODES) {
  const names = NAMES[code] ?? [english.of(code.toUpperCase())];
  const mine = shapes.filter((s) => names.includes(s.properties.name));
  if (mine.length !== names.length && !PLACES[code]) throw new Error(`${code} (${names}) is not in the atlas`);
  mine.forEach((s) => used.add(s));
  let parts = polygons(mine).map(rings).filter((p) => p.length);
  if (code === 'ma') {
    neutral.push(...parts.flat().map((r) => cut(r, false)).filter((r) => r.length > 2));
    parts = parts.map((p) => p.map((r) => cut(r, true)).filter((r) => r.length > 2)).filter((p) => p.length);
  }
  const at = projection(PLACES[code] ?? merge(raw, raw.objects.countries.geometries.filter((s: any) => names.includes(s.properties.name))).coordinates[0][0][0] as [number, number])!.map(Math.round);
  // Zooming to a country means its largest part: France without its islands overseas.
  const main = parts.map((p) => p[0]).sort((a, b) => area(b) - area(a))[0];
  const xs = PLACES[code] || !main ? [at[0]] : main.map((p) => p[0]), ys = PLACES[code] || !main ? [at[1]] : main.map((p) => p[1]);
  countries[code] = { d: parts.flat().map(path).join(''), box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
}
const rest = [...polygons(shapes.filter((s) => !used.has(s) && s.properties.name !== 'Antarctica')).flatMap(rings), ...neutral].map(path).join('');
const file = fileURLToPath(new URL('../src/web/games/world.json', import.meta.url));
const json = JSON.stringify({ rest, countries });
writeFileSync(file, json);
console.log(`${Object.keys(countries).length} countries, ${Math.round(json.length / 1000)} kB, without a shape: ${CODES.filter((c) => !countries[c].d)}`);
