// The shapes and pictures a hole is drawn with. Nothing here knows about the renderer or the time.
import {
  BackSide, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DataTexture, DataUtils, HalfFloatType, LatheGeometry,
  LinearFilter, Mesh, MeshLambertMaterial, PlaneGeometry, RedFormat, ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace,
  Vector2, Vector3, Vector4,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CUP, RADIUS, type Hole } from '../../../shared/games/golf/ball.ts';

export { CUP, RADIUS };
export const WATER = -0.22; // how high the water stands
const SHORE = 0.42; // how far from the grass the water touches the bank
export const SUN = new Vector3(-7, 10, -3).normalize();
export const smooth = (from: number, to: number, x: number) => { const t = Math.max(0, Math.min(1, (x - from) / (to - from))); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// --- The island ---

type Edge = [x1: number, z1: number, x2: number, z2: number];

/** The grass, exactly where a ball can roll, with a rounded edge. `edges` go around it, with the grass on the right. */
export function grass(hole: Hole) {
  const [x1, z1, x2, z2] = hole.box;
  // One extra line just outside the box, so its sides are found like any other edge.
  const lines = (from: number, to: number) => {
    const n = Math.ceil((to - from) / 0.15);
    return [from - 0.001, ...Array.from({ length: n }, (_, i) => from + ((to - from) * i) / n), to, to + 0.001];
  };
  const xs = lines(x1, x2), zs = lines(z1, z2);
  const at: number[] = [], index: number[] = [], known = new Map<string, number>(), edges: Edge[] = [];
  const point = (x: number, y: number, z: number, key = `${x.toFixed(4)},${z.toFixed(4)}`) => {
    let i = known.get(key);
    if (i === undefined) known.set(key, (i = at.push(x, y, z) / 3 - 1));
    return i;
  };
  const isLand = (p: number[]) => hole.ground(p[0], p[1]) !== null;
  /** The last bit of land between a place on land and one above water. */
  const last = (land: number[], water: number[]) => {
    for (let i = 0; i < 16; i++) {
      const half = [(land[0] + water[0]) / 2, (land[1] + water[1]) / 2];
      if (isLand(half)) land = half; else water = half;
    }
    return land;
  };
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < zs.length; j++) {
    const corners = [[xs[i], zs[j]], [xs[i + 1], zs[j]], [xs[i + 1], zs[j + 1]], [xs[i], zs[j + 1]]];
    const shape: number[][] = [];
    let leaves: number[] | null = null, enters: number[] | null = null;
    corners.forEach((a, k) => {
      const b = corners[(k + 1) % 4], here = isLand(a), there = isLand(b);
      if (here) shape.push(a);
      if (here && !there) shape.push((leaves = last(a, b)));
      if (!here && there) shape.push((enters = last(b, a)));
    });
    const ids = shape.map(([x, z]) => point(x, hole.ground(x, z)!, z));
    for (let k = 1; k + 1 < ids.length; k++) index.push(ids[0], ids[k + 1], ids[k]);
    if (leaves && enters) edges.push([...(leaves as [number, number]), ...(enters as [number, number])]);
  }
  // The rounded edge goes out and then down.
  const out = new Map<number, Vector2>();
  for (const [ax, az, bx, bz] of edges) for (const [x, z] of [[ax, az], [bx, bz]]) {
    const i = point(x, 0, z);
    out.set(i, (out.get(i) ?? new Vector2()).add(new Vector2(bz - az, ax - bx).normalize()));
  }
  const ring = (i: number, k: number) => {
    const [far, down] = [[0, 0], [0.05, 0.015], [0.08, 0.06], [0.07, 0.15]][k], n = out.get(i)!.clone().normalize();
    return k ? point(at[i * 3] + n.x * far, at[i * 3 + 1] - down, at[i * 3 + 2] + n.y * far, `${i}:${k}`) : i;
  };
  for (const [ax, az, bx, bz] of edges) for (let k = 0; k < 3; k++) {
    const a = point(ax, 0, az), b = point(bx, 0, bz);
    index.push(ring(a, k), ring(b, k), ring(b, k + 1), ring(a, k), ring(b, k + 1), ring(a, k + 1));
  }
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(at), 3)).setIndex(index);
  geometry.computeVertexNormals();
  return { geometry, edges };
}

/** `crater`: how far its edge is from the cup, or 0. */
export const grassMaterial = (hole: Hole, crater: number) => {
  const material = new MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCup = { value: new Vector2(...hole.cup) };
    shader.uniforms.uCrater = { value: crater };
    shader.uniforms.uStart = { value: new Vector2(...hole.start) };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vPlace;
      uniform vec2 uCup, uStart;
      uniform float uCrater;
      float strip(float x) { return smoothstep(0.25 - fwidth(x), 0.25 + fwidth(x), abs(fract(x) - 0.5)); }
      float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float speck(vec2 p) {
        vec2 i = floor(p), f = smoothstep(0.0, 1.0, fract(p));
        return mix(mix(grain(i), grain(i + vec2(1, 0)), f.x), mix(grain(i + vec2(0, 1)), grain(i + vec2(1, 1)), f.x), f.y);
      }
      float within(float d, float r) { return 1.0 - smoothstep(r - fwidth(d), r + fwidth(d), d); }`)
      .replace('#include <color_fragment>', `
      vec2 p = vPlace.xz;
      float toCup = distance(p, uCup), toStart = distance(p, uStart);
      if (toCup < ${CUP}) discard;
      vec3 green = mix(vec3(0.13, 0.52, 0.09), vec3(0.27, 0.70, 0.13), 0.7 * strip(p.y / 2.0) + 0.3 * strip(p.x / 2.0 + 0.25));
      green = mix(green, vec3(0.62, 0.86, 0.16), 0.42 * clamp(vPlace.y, 0.0, 1.5));
      green *= 1.0 + 0.16 * (speck(p * vec2(60.0, 26.0)) - 0.5) * (1.0 - smoothstep(0.004, 0.016, fwidth(p.x)));
      if (uCrater > 0.0) {
        // Warm stone in and around the crater, running down over the grass in tongues.
        vec2 q = (p - uCup) / max(toCup, 0.01);
        float tongue = 0.5 + 0.5 * sin(atan(q.y, q.x) * 9.0 + 2.0 * sin(atan(q.y, q.x) * 2.0)), down = toCup - uCrater - 0.3 - 0.75 * tongue * tongue;
        vec3 stone = mix(vec3(0.80, 0.42, 0.20), vec3(0.42, 0.15, 0.08), smoothstep(uCrater * 0.45, uCrater, toCup));
        stone = mix(stone, vec3(0.62, 0.22, 0.09), smoothstep(-0.5, 0.0, down));
        stone *= 0.92 + 0.16 * speck(p * 5.0);
        green = mix(green, stone, 1.0 - smoothstep(-0.02, 0.02, down));
      } else green = mix(green, vec3(0.50, 0.86, 0.22), 0.75 * within(toCup, 1.0));
      green = mix(green, vec3(1.0, 0.95, 0.8), 0.9 * (within(toStart, 0.46) - within(toStart, 0.40)));
      diffuseColor.rgb = green;`);
  };
  return material;
};

/** Around the island, for every place on a grid: how far the grass is (below 0 on it) and how high it is there. */
export function around(hole: Hole, edges: Edge[]) {
  const step = 0.25, margin = 10;
  const [x1, z1, x2, z2] = [hole.box[0] - margin, hole.box[1] - margin, hole.box[2] + margin, hole.box[3] + margin];
  const wide = Math.round((x2 - x1) / step) + 1, deep = Math.round((z2 - z1) / step) + 1;
  const far = new Float32Array(wide * deep), high = new Float32Array(wide * deep);
  for (let j = 0; j < deep; j++) for (let i = 0; i < wide; i++) {
    const x = x1 + i * step, z = z1 + j * step;
    let best = Infinity, nearest = edges[0];
    for (const edge of edges) {
      // Millions of times on a phone, so no array destructuring here.
      const ax = x - edge[0], az = z - edge[1], dx = edge[2] - edge[0], dz = edge[3] - edge[1];
      const along = Math.max(0, Math.min(1, (ax * dx + az * dz) / (dx * dx + dz * dz || 1)));
      const px = ax - along * dx, pz = az - along * dz, d = px * px + pz * pz;
      if (d < best) { best = d; nearest = edge; }
    }
    const here = hole.ground(x, z);
    far[j * wide + i] = Math.sqrt(best) * (here === null ? 1 : -1);
    high[j * wide + i] = here ?? hole.ground(nearest[0], nearest[1]) ?? 0;
  }
  return { x1, z1, step, wide, deep, far, high };
}
type Around = ReturnType<typeof around>;

/** The earth under the grass, round and going down into the water. */
export function bank({ x1, z1, step, wide, deep, far, high }: Around) {
  const at: number[] = [], colours: number[] = [], index: number[] = [], ids = new Map<number, number>();
  const earth = new Color('#b9743c'), sand = new Color('#ffdf9e'), colour = new Color();
  const point = (n: number) => {
    let i = ids.get(n);
    if (i !== undefined) return i;
    const d = far[n], y = d <= 0 ? high[n] - 0.1 : high[n] * (1 - smooth(0, 0.7, d)) - 0.1 - 0.48 * d ** 1.6;
    i = at.push(x1 + (n % wide) * step, y, z1 + Math.floor(n / wide) * step) / 3 - 1;
    colour.lerpColors(earth, sand, smooth(0.12, 0.45, d)).toArray(colours, colours.length);
    ids.set(n, i);
    return i;
  };
  for (let j = 0; j + 1 < deep; j++) for (let i = 0; i + 1 < wide; i++) {
    const n = j * wide + i, four = [n, n + 1, n + wide, n + wide + 1], ds = four.map((k) => far[k]);
    if (Math.min(...ds) > 2.2 || Math.max(...ds) < -0.3) continue;
    const [a, b, c, d] = four.map(point);
    index.push(a, c, b, b, c, d);
  }
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(at), 3))
    .setAttribute('color', new BufferAttribute(new Float32Array(colours), 3)).setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

// --- Things made of simple shapes, joined into one mesh with a colour per point ---

export function paint(geometry: BufferGeometry, colour: string, x = 0, y = 0, z = 0) {
  const { r, g, b } = new Color(colour), n = geometry.getAttribute('position').count, colours = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colours.set([r, g, b], i * 3);
  geometry.deleteAttribute('uv');
  return geometry.setAttribute('color', new BufferAttribute(colours, 3)).translate(x, y, z);
}
export function join(parts: BufferGeometry[]) {
  const all = mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part)));
  parts.forEach((part) => part.dispose());
  return all;
}
export const blob = (r: number, colour: string, x: number, y: number, z: number, flat = 1) => paint(new SphereGeometry(r, 18, 12).scale(1, flat, 1), colour, x, y, z);

/** Wooden blocks along every wall, over the hills, with posts at the ends and corners. A ball touches the line of a wall, so no wood stands in front of it. */
export function fences(hole: Hole, walls = hole.walls) {
  interface End { x: number; z: number; sx: number; sz: number; high: number; thick: number; edge: boolean; beyond: [number, number][] }
  const parts: BufferGeometry[] = [], ends = new Map<string, End>();
  const isLand = (x: number, z: number) => hole.ground(x, z) !== null;
  for (const [ax, az, bx, bz, high] of walls) {
    const length = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / length, uz = (bz - az) / length;
    // At the edge of the grass the wood stands outside. With grass on both sides there is no such place, so it is thin.
    const side = (s: number) => (isLand((ax + bx) / 2 - uz * s * 0.05, (az + bz) / 2 + ux * s * 0.05) ? 0 : s);
    const out = side(1) + side(-1), thick = out ? 0.18 : 0.06, sx = (-uz * out * thick) / 2, sz = (ux * out * thick) / 2;
    const n = Math.max(1, Math.round(length / 0.8)), long = length / n;
    for (let k = 0; k < n; k++) {
      const block = new RoundedBoxGeometry(long - 0.015, high + 0.2, thick, 2, thick / 3);
      const at = block.getAttribute('position');
      for (let i = 0; i < at.count; i++) {
        const along = Math.max(0, Math.min(length, (k + 0.5) * long + at.getX(i))), x = ax + ux * along, z = az + uz * along;
        at.setXYZ(i, x + sx - uz * at.getZ(i), (hole.ground(x, z) ?? 0) + (high - 0.2) / 2 + at.getY(i), z + sz + ux * at.getZ(i));
      }
      block.computeVertexNormals();
      parts.push(paint(block, ['#f0b266', '#e39f52', '#f7c17c'][parts.length % 3]));
    }
    for (const [x, z, s] of [[ax, az, -1], [bx, bz, 1]]) {
      const key = `${x.toFixed(3)},${z.toFixed(3)}`, end = ends.get(key) ?? { x, z, sx: 0, sz: 0, high, thick, edge: true, beyond: [] };
      ends.set(key, { ...end, sx: end.sx + sx, sz: end.sz + sz, high: Math.max(high, end.high), thick: Math.max(thick, end.thick), edge: end.edge && out !== 0, beyond: [...end.beyond, [ux * s, uz * s]] });
    }
  }
  /** An end against the middle of another wall. */
  const leans = ({ x, z }: End) => hole.walls.some(([ax, az, bx, bz]) => {
    const length = Math.hypot(bx - ax, bz - az), along = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / length;
    return along > 0.01 && along < length - 0.01 && Math.abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) / length < 0.01;
  });
  for (const end of ends.values()) {
    const { x, z, high, thick, edge, beyond: [a, b, ...more] } = end;
    // Within 30 degrees of straight on, the wall just continues.
    if (leans(end) || (b && !more.length && a[0] * b[0] + a[1] * b[1] < -0.86)) continue;
    // Only behind an outer corner there is room for a thick post: a ball cannot get around it.
    const roomy = edge && b && end.beyond.every(([dx, dz]) => !isLand(x + dx * 0.05, z + dz * 0.05));
    const y = hole.ground(x, z) ?? 0, r = roomy ? 0.15 : thick / 2;
    // At a free end the post stands on the wall, not past it.
    const back = b ? 0 : r, px = x + end.sx - a[0] * back, pz = z + end.sz - a[1] * back;
    // The knob is wider than the post, but higher than a ball.
    parts.push(paint(new CylinderGeometry(r, roomy ? 0.17 : r, high + 0.3, 18), '#ffffff', px, y + high / 2 - 0.05, pz), blob(r + 0.04, '#ff6b5e', px, y + high + (roomy ? 0.17 : r + 0.07), pz));
  }
  return join(parts);
}

export type Islet = [x: number, z: number, r: number];
/** Small islands beside and behind the hole, just for the view. A long one has more sides to look at. */
export const islets = ({ long, box: [x1, z1, x2, z2] }: Hole): Islet[] => [
  [x1 - 2.6, z2 - 4.5, 1.1], [x2 + 2.5, z2 - 8, 1.2], [x1 - 3, mix(z1, z2, 0.25), 1.4], [x2 + 3.6, z1 + 0.5, 1.6], [x1 - 0.8, z1 - 4.6, 1.5], [x2 - 1, z1 - 7, 1.9],
  ...(long ? [[x2 + 6, mix(z1, z2, 0.93), 1.8], [x1 - 6, mix(z1, z2, 0.5), 1.5]] as Islet[] : []),
];
export function islands(places: Islet[]) {
  const land: BufferGeometry[] = [], trees: BufferGeometry[] = [];
  places.forEach(([x, z, r], i) => {
    const shape = [[0, 0.22], [r * 0.6, 0.17], [r * 0.86, 0.06], [r * 0.93, -0.05]].map(([a, b]) => new Vector2(a, b)).reverse();
    land.push(paint(new LatheGeometry(shape, 32), '#6cc93f', x, 0, z));
    const beach = [[r * 0.9, 0], [r + 0.15, -0.14], [r + 0.5, -0.45], [r + 0.9, -1.2]].map(([a, b]) => new Vector2(a, b)).reverse();
    land.push(paint(new LatheGeometry(beach, 32), '#ffdf9e', x, 0, z));
    const tree = (dx: number, dz: number, size: number, kind: number) => {
      const X = x + dx * r, Z = z + dz * r, at = (k: number) => 0.15 + k * size;
      trees.push(paint(new CylinderGeometry(0.07 * size, 0.1 * size, 0.8 * size, 10), '#a8693a', X, at(0.35), Z));
      if (kind === 0) for (const [k, w] of [[0.95, 0.5], [1.4, 0.4], [1.8, 0.27]]) trees.push(paint(new ConeGeometry(w * size, 0.65 * size, 20), ['#1d9a5c', '#26ad69', '#35bf78'][Math.round(k * 2) - 2], X, at(k), Z));
      else {
        const [a, b] = kind === 1 ? ['#45b53f', '#4cba43'] : ['#ff9a90', '#ffa097'];
        trees.push(blob(0.52 * size, a, X, at(1.1), Z), blob(0.36 * size, b, X - 0.24 * size, at(1.42), Z + 0.14 * size), blob(0.3 * size, a, X + 0.34 * size, at(1.3), Z + 0.1 * size));
      }
    };
    tree(-0.3, -0.15, 1.1 + (i % 3) * 0.12, i % 3);
    tree(0.42, 0.1, 0.8, (i + 1) % 3);
    if (i % 2) tree(0, 0.5, 0.6, (i + 2) % 3);
  });
  return { land: join(land), trees: join(trees) };
}

export function clouds({ long, box: [x1, z1, x2, z2] }: Hole) {
  const parts: BufferGeometry[] = [], middle = (x1 + x2) / 2, half = (z1 + z2) / 2;
  const behind = [[-9, 2.6, -26, 1.5], [6, 3.4, -32, 1.9], [-24, 4.5, -34, 2.4], [25, 3.6, -30, 2.2], [-4, 6, -48, 2.6]].map(([x, y, z, s]) => [middle + x, y, z1 + z, s]);
  // The way of a long hole also looks to the sides. So far away that they do not hang in the view from above.
  const beside = long ? [[x2 + 68, 6, half - 20, 3.8], [x2 + 76, 9, half + 14, 4.6], [x2 + 95, 13, half + 34, 5.4], [x1 - 68, 6, half + 18, 3.8], [x1 - 78, 9.5, half - 12, 4.8]] : [];
  [...behind, ...beside].forEach(([x, y, z, s], i) => {
    // In a row across the view, so those to the side lie turned.
    const [ux, uz] = i < behind.length ? [s, 0] : [0, s];
    for (const [dx, dy, r] of [[-1.3, 0, 0.7], [-0.4, 0.35, 1], [0.7, 0.15, 0.85], [1.5, -0.05, 0.55]])
      parts.push(blob(r * s, '#ffffff', x + dx * ux, y + dy * s, z + dx * uz, 0.8));
  });
  return join(parts);
}

// --- Sky and water ---

const VIEW = 'varying vec3 vPlace; void main() { vPlace = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0); }';
const END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const HORIZON = new Color('#d8f4ff'), ZENITH = new Color('#3f9df5');

export function sky() {
  const material = new ShaderMaterial({
    side: BackSide, depthWrite: false,
    uniforms: { uLow: { value: HORIZON }, uHigh: { value: ZENITH }, uSun: { value: SUN } },
    vertexShader: 'varying vec3 vPlace; void main() { vPlace = position; gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vPlace; uniform vec3 uLow, uHigh, uSun;
      void main() {
        vec3 d = normalize(vPlace);
        vec3 colour = d.y > 0.0 ? mix(uLow, uHigh, pow(d.y, 0.6)) : mix(uLow, vec3(0.10, 0.45, 0.30), smoothstep(0.0, 0.4, -d.y));
        float sun = max(dot(d, uSun), 0.0);
        colour += vec3(1.0, 0.9, 0.65) * (4.0 * smoothstep(0.985, 0.992, sun) + 0.35 * pow(sun, 12.0));
        gl_FragColor = vec4(colour, 1.0);${END}}`,
  });
  const mesh = new Mesh(new SphereGeometry(50, 32, 20), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}

export function water({ x1, z1, step, wide, deep, far }: Around, places: Islet[]) {
  const data = new Uint16Array(far.length);
  far.forEach((d, n) => {
    const x = x1 + (n % wide) * step, z = z1 + Math.floor(n / wide) * step;
    data[n] = DataUtils.toHalfFloat(Math.min(d, ...places.map(([px, pz, r]) => Math.hypot(x - px, z - pz) - r + 0.15)));
  });
  const shore = new DataTexture(data, wide, deep, RedFormat, HalfFloatType);
  shore.minFilter = shore.magFilter = LinearFilter;
  shore.needsUpdate = true;
  const material = new ShaderMaterial({
    transparent: true,
    uniforms: {
      uShore: { value: shore }, uTime: { value: 0 }, uSun: { value: SUN }, uLow: { value: HORIZON }, uHigh: { value: ZENITH },
      // The middle of the first and the last point of the grid.
      uArea: { value: new Vector4(x1 - step / 2, z1 - step / 2, wide * step, deep * step) },
      uNear: { value: new Color('#5ff0e0') }, uMiddle: { value: new Color('#19bdea') }, uDeep: { value: new Color('#0f86dd') },
    },
    vertexShader: VIEW,
    fragmentShader: `varying vec3 vPlace;
      uniform sampler2D uShore; uniform vec4 uArea; uniform float uTime; uniform vec3 uSun, uLow, uHigh, uNear, uMiddle, uDeep;
      void main() {
        vec2 p = vPlace.xz;
        vec2 place = (p - uArea.xy) / uArea.zw;
        // Beside the grid the last value goes on, so the distance to it is added.
        float d = texture2D(uShore, place).r + 2.0 * length(max(abs(place - 0.5) - 0.5, 0.0) * uArea.zw);
        if (d < -0.1) discard;
        vec3 toEye = cameraPosition - vPlace;
        float away = length(toEye), t = uTime;
        vec3 V = toEye / away;
        vec2 q = p + 0.35 * vec2(sin(p.y * 1.1 + t * 0.7), cos(p.x * 1.3 - t * 0.6));
        vec2 slope = 0.5 * vec2(1.4, 0.8) * cos(dot(q, vec2(1.4, 0.8)) + t) + 0.4 * vec2(-1.1, 1.9) * cos(dot(q, vec2(-1.1, 1.9)) - t * 1.2) + 0.2 * vec2(3.1, 2.3) * cos(dot(q, vec2(3.1, 2.3)) + t * 1.7);
        slope *= 1.0 - 0.85 * smoothstep(8.0, 45.0, away);
        vec3 N = normalize(vec3(-slope.x * 0.09, 1.0, -slope.y * 0.09)), R = reflect(-V, N);
        vec3 colour = mix(mix(uNear, uMiddle, smoothstep(${SHORE}, 1.9, d)), uDeep, smoothstep(1.6, 7.0, d));
        colour *= 1.0 + 0.07 * (slope.x + slope.y);
        // Light that plays over the bottom.
        float net = sin(q.x * 2.3 + t * 0.5) + sin(q.y * 2.7 - t * 0.4) + sin((q.x + q.y) * 1.7 + t * 0.3);
        colour += (1.0 - smoothstep(0.0, 0.22, abs(net))) * 0.16 * (1.0 - smoothstep(8.0, 30.0, away));
        colour = mix(colour, mix(uLow, uHigh, clamp(R.y, 0.0, 1.0)), 0.04 + 0.7 * pow(1.0 - max(dot(N, V), 0.0), 4.0));
        colour += vec3(1.0, 0.93, 0.75) * 1.4 * pow(max(dot(R, uSun), 0.0), 260.0);
        float edge = d - ${SHORE} + 0.03 * sin(p.x * 5.0 + t * 1.3) + 0.03 * sin(p.y * 6.0 - t);
        float wave = fract(edge * 1.5 - t * 0.12);
        float foam = max(1.0 - smoothstep(0.05, 0.09, edge), smoothstep(0.88, 0.93, wave) * (1.0 - smoothstep(0.3, 1.5, edge)) * 0.6);
        colour = mix(colour, vec3(1.0), foam);
        colour = mix(colour, uLow, smoothstep(25.0, 110.0, away));
        gl_FragColor = vec4(colour, max(foam, mix(0.42, 1.0, smoothstep(0.3, 1.9, d))));${END}}`,
  });
  return new Mesh(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), material);
}

// --- Pictures drawn on a canvas ---

function drawn(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  draw(canvas.getContext('2d')!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
/** White on it, so you see the ball roll. On a see-through ball only a thin line, or its colour gets lost. */
export const ballPicture = (colour: string, mine: boolean) => drawn(256, 128, (g) => {
  g.fillStyle = colour;
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#ffffff';
  if (!mine) return g.fillRect(0, 60, 256, 8);
  g.fillRect(0, 50, 256, 28);
  g.fillRect(0, 0, 256, 16);
  g.fillRect(0, 112, 256, 16);
});
export const shade = () => drawn(64, 64, (g) => {
  const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0.35, '#0b2a10cc');
  fade.addColorStop(1, '#0b2a1000');
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
});
export function label(name: string, colour: string) {
  const font = '700 40px "Fredoka Variable", "Nunito Variable", sans-serif';
  let width = 0;
  const map = drawn(1, 72, (g) => {
    g.font = font;
    width = g.canvas.width = Math.ceil(g.measureText(name).width) + 52; // also clears the font
    g.font = font;
    g.fillStyle = '#ffffff';
    g.strokeStyle = colour;
    g.lineWidth = 8;
    g.beginPath();
    g.roundRect(5, 5, width - 10, 62, 31);
    g.fill();
    g.stroke();
    g.fillStyle = '#1b1f3b';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(name, width / 2, 38);
  });
  const sprite = new Sprite(new SpriteMaterial({ map, sizeAttenuation: false, depthTest: false }));
  sprite.scale.set((0.045 * width) / 72, 0.045, 1);
  sprite.center.set(0.5, -0.4);
  sprite.renderOrder = 9;
  return sprite;
}
