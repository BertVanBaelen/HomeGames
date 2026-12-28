import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Float32BufferAttribute, HemisphereLight, Mesh, MeshStandardMaterial, OrthographicCamera, Scene, Shape, SphereGeometry, TorusGeometry, WebGLRenderer,
} from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

/** Real warships, built from code. One cell is one unit long; the bow points to +x, and the water is at y = 0. */
const GREY = '#7d868d', LIGHT = '#98a1a7', DARK = '#4a5259', BLACK = '#15181b', GLASS = '#0d1a24', DECK = '#565d62', WOOD = '#a08560', ROOF = '#3f464b', RUST = '#6e2f25', WHITE = '#e4e7e8', RED = '#a33327', YELLOW = '#d9b23c', TARMAC = '#33373b';
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

class Yard {
  parts: BufferGeometry[] = [];
  /** Adds a piece in one colour. */
  add(geometry: BufferGeometry, color: string, x = 0, y = 0, z = 0) {
    const part = geometry.index ? geometry.toNonIndexed() : geometry, { r, g, b } = new Color(color), { count } = part.attributes.position;
    part.deleteAttribute('uv');
    part.translate(x, y, z);
    part.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count }, () => [r, g, b]).flat(), 3));
    this.parts.push(part);
    return this;
  }
  /** A block that stands on y. Its top can be smaller, and lean forward or back. */
  block(color: string, x: number, y: number, z: number, long: number, high: number, wide: number, top = 1, lean = 0) {
    const geometry = new BoxGeometry(long, high, wide), at = geometry.attributes.position;
    for (let i = 0; i < at.count; i++) if (at.getY(i) > 0) at.setXYZ(i, at.getX(i) * top + lean, at.getY(i), at.getZ(i) * top);
    geometry.computeVertexNormals();
    return this.add(geometry, color, x, y + high / 2, z);
  }
  /** A pipe that stands on y. */
  pipe(color: string, x: number, y: number, z: number, low: number, high: number, top = low, sides = 12) {
    return this.add(new CylinderGeometry(top, low, high, sides), color, x, y + high / 2, z);
  }
  /** A tube that lies down and points to the bow, or away from it. */
  barrel(color: string, x: number, y: number, z: number, thick: number, long: number, way = 1, up = 0.1) {
    return this.add(new CylinderGeometry(thick * 0.75, thick, long, 8).translate(0, long / 2, 0).rotateZ(way * (up - Math.PI / 2)), color, x, y, z);
  }
  /** A gun turret with its guns. */
  turret(x: number, y: number, z: number, large: number, guns: number, way = 1) {
    this.pipe(DARK, x, y - 0.03, z, 0.17 * large, 0.05, 0.17 * large, 16).block(GREY, x - way * 0.02 * large, y + 0.02, z, 0.36 * large, 0.12 * large, 0.32 * large, 0.8, -way * 0.03 * large);
    for (let i = 0; i < guns; i++) this.barrel(DARK, x + way * 0.12 * large, y + 0.09 * large, z + (i - (guns - 1) / 2) * 0.09 * large, 0.018 * large, 0.42 * large, way);
    return this;
  }
  /** A row of dark windows on the front and the sides. */
  windows(x: number, y: number, long: number, wide: number) {
    return this.block(GLASS, x, y, 0, long + 0.012, 0.028, wide + 0.012);
  }
  mast(x: number, y: number, high: number) {
    this.pipe(DARK, x, y, 0, 0.022, high, 0.01, 6);
    for (const [at, wide] of [[0.45, 0.26], [0.65, 0.36], [0.85, 0.18]]) this.block(DARK, x, y + high * at, 0, 0.012, 0.012, wide);
    return this.block(LIGHT, x + 0.03, y + high * 0.72, 0, 0.02, 0.07, 0.17);
  }
  dome = (x: number, y: number, z: number, large: number) => this.add(new SphereGeometry(large, 12, 8), WHITE, x, y, z);
  /** A flat ring on a deck, for a helicopter. */
  ring = (x: number, y: number, large: number) => this.add(new TorusGeometry(large, 0.008, 3, 28).rotateX(Math.PI / 2), WHITE, x, y, 0);
  boat = (x: number, y: number, z: number) => this.block('#c9641f', x, y, z, 0.15, 0.035, 0.05, 1.15).block(DARK, x, y - 0.03, z, 0.02, 0.03, 0.05);
  /** Small things that lie around on every ship. */
  clutter(from: number, to: number, y: number, wide: number, count: number) {
    for (let i = 0; i < count; i++) {
      const at = (n: number) => ((i * n) % 97) / 97, size = 0.02 + at(31) * 0.035;
      this.block(at(53) > 0.5 ? GREY : DARK, mix(from, to, at(41)), y, (at(67) > 0.5 ? 1 : -1) * wide * (0.75 + at(23) * 0.25), size * 1.6, size, size);
    }
    return this;
  }
  /** The hull: sharp at the bow, with the red paint under water. */
  hull({ long, wide, high, sheer = 0.1, stern = 0.75, full = 0.55, rake = 0.22, deck, side = GREY }: { long: number; wide: number; high: number; sheer?: number; stern?: number; full?: number; rake?: number; deck: string; side?: string }) {
    const steps = 36, levels: [number, string][] = [[1, side], [0.55, side], [0.12, BLACK], [0, RUST], [-0.5, RUST]];
    const point = (step: number, level: number, way: number) => {
      const t = step / steps, front = Math.max((t - full) / (1 - full), 0), back = Math.min(t / 0.22, 1), over = Math.max(level, 0);
      const beam = (mix(stern, 1, Math.sin((back * Math.PI) / 2)) * (1 - front ** mix(1.6, 2.6, over)) * wide * mix(0.9, 1, over) * (level < 0 ? 0.7 : 1)) / 2;
      const top = high + sheer * front ** 2;
      return [-long / 2 + t * (long - rake) + rake * t ** 8 * over, top * level, way * beam];
    };
    const at: number[] = [], colors: number[] = [];
    const quad = (color: string, ...[a, b, c, d]: number[][]) => {
      const { r, g, b: blue } = new Color(color);
      at.push(...a, ...b, ...c, ...a, ...c, ...d);
      for (let i = 0; i < 6; i++) colors.push(r, g, blue);
    };
    for (let i = 0; i < steps; i++) {
      for (const way of [1, -1]) for (let l = 0; l + 1 < levels.length; l++) {
        const [[top, color], [low]] = [levels[l], levels[l + 1]], corners = [point(i, top, way), point(i, low, way), point(i + 1, low, way), point(i + 1, top, way)];
        quad(color, ...(way === 1 ? corners : corners.reverse()));
      }
      quad(deck, point(i, 1, -1), point(i, 1, 1), point(i + 1, 1, 1), point(i + 1, 1, -1));
    }
    for (let l = 0; l + 1 < levels.length; l++) quad(levels[l][1], point(0, levels[l][0], -1), point(0, levels[l + 1][0], -1), point(0, levels[l + 1][0], 1), point(0, levels[l][0], 1));
    const shell = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(at, 3)), smooth = toCreasedNormals(shell, 0.6);
    smooth.setAttribute('color', new Float32BufferAttribute(colors, 3));
    this.parts.push(smooth);
    return this;
  }
  done = () => mergeGeometries(this.parts);
}

function carrier() {
  const yard = new Yard().hull({ long: 4.7, wide: 0.62, high: 0.34, sheer: 0.02, deck: DARK, full: 0.6, rake: 0.3 }), y = 0.36;
  const deck = new Shape();
  deck.moveTo(-2.38, -0.3).lineTo(-2.38, 0.34).lineTo(-1.1, 0.4).lineTo(-0.6, 0.45).lineTo(0.9, 0.45).lineTo(1.25, 0.3).lineTo(2.36, 0.22).lineTo(2.4, -0.18).lineTo(1.5, -0.3).lineTo(1.2, -0.42).lineTo(-1.6, -0.42);
  yard.add(new ExtrudeGeometry(deck, { depth: 0.045, bevelEnabled: false }).rotateX(-Math.PI / 2), TARMAC, 0, y - 0.045);
  // Paint: the landing strip at an angle, the catapults and the edges.
  const line = (color: string, x: number, z: number, long: number, wide: number, turn = 0) => yard.add(new BoxGeometry(long, 0.006, wide).rotateY(turn), color, x, y, z);
  for (const side of [-0.11, 0.11]) line(WHITE, -0.75, -0.12 + side, 3.1, 0.012, 0.1);
  for (let i = 0; i < 12; i++) line(YELLOW, -2.15 + i * 0.26, 0.025 - i * 0.026, 0.13, 0.012, 0.1);
  for (const z of [-0.06, 0.1]) line(LIGHT, 1.55, z, 1.4, 0.014, -0.02);
  for (let i = 0; i < 4; i++) line(BLACK, -1.75 + i * 0.13, -0.03, 0.008, 0.36);
  for (const [x, z] of [[-1.35, 0.33], [0.75, 0.33], [0.2, -0.36]]) for (const side of [-1, 1]) line(LIGHT, x + side * 0.17, z, 0.008, 0.16).add(new BoxGeometry(0.34, 0.006, 0.008), LIGHT, x, y, z + side * 0.08);
  // The island.
  const z = 0.33;
  yard.block(GREY, -0.35, y, z, 0.62, 0.13, 0.15).block(LIGHT, -0.28, y + 0.13, z, 0.4, 0.11, 0.14, 0.94).block(GLASS, -0.28, y + 0.18, z, 0.405, 0.03, 0.142).block(GREY, -0.22, y + 0.24, z, 0.24, 0.08, 0.13, 0.9).block(GLASS, -0.22, y + 0.27, z, 0.24, 0.025, 0.128);
  yard.block(DARK, -0.52, y + 0.13, z, 0.16, 0.12, 0.12, 0.8, -0.03).pipe(DARK, -0.26, y + 0.32, z, 0.018, 0.36, 0.008, 6).block(LIGHT, -0.12, y + 0.32, z, 0.02, 0.1, 0.12).block(DARK, -0.26, y + 0.48, z, 0.012, 0.012, 0.2).dome(-0.38, y + 0.29, z, 0.045);
  yard.block(LIGHT, -0.3, y + 0.42, z, 0.02, 0.05, 0.14);
  for (const [x, wide] of [[2.05, -0.3], [-2.1, 0.4], [-2.1, -0.36]]) yard.block(DARK, x, y - 0.12, wide, 0.12, 0.05, 0.1).barrel(LIGHT, x, y - 0.05, wide, 0.02, 0.08, 1, 0.6);
  // Jets on deck.
  const jet = (x: number, side: number, turn: number) => {
    const body = new CylinderGeometry(0.012, 0.022, 0.24, 6).rotateZ(-Math.PI / 2), wing = new Shape();
    wing.moveTo(0.05, 0).lineTo(-0.05, 0.1).lineTo(-0.085, 0.1).lineTo(-0.07, 0).lineTo(-0.085, -0.1).lineTo(-0.05, -0.1);
    const flat = new ExtrudeGeometry(wing, { depth: 0.006, bevelEnabled: false }).rotateX(-Math.PI / 2);
    yard.add(body.rotateY(turn), LIGHT, x, y + 0.035, side).add(flat.rotateY(turn), LIGHT, x, y + 0.032, side);
    for (const way of [-1, 1]) yard.add(new BoxGeometry(0.045, 0.05, 0.006).translate(-0.09, 0.03, way * 0.024).rotateY(turn), GREY, x, y + 0.03, side);
    yard.add(new SphereGeometry(0.014, 6, 4).scale(2.2, 1, 1).translate(0.05, 0.016, 0).rotateY(turn), GLASS, x, y + 0.035, side);
  };
  for (let i = 0; i < 6; i++) jet(0.18 + i * 0.17, 0.33 - i * 0.01, 2.2);
  for (let i = 0; i < 4; i++) jet(-1.0 - i * 0.2, 0.31, 2.4);
  jet(1.0, -0.06, 0);
  jet(1.3, 0.1, 0);
  for (let i = 0; i < 3; i++) jet(0.55 + i * 0.17, -0.34, -2.3);
  return yard.done();
}

function battleship() {
  const yard = new Yard().hull({ long: 3.8, wide: 0.62, high: 0.2, sheer: 0.13, stern: 0.45, full: 0.42, deck: WOOD }), y = 0.2;
  yard.turret(1.02, y + 0.05, 0, 1, 3).pipe(GREY, 0.62, y, 0, 0.17, 0.13, 0.17, 16).turret(0.62, y + 0.15, 0, 1, 3).turret(-1.18, y + 0.03, 0, 1, 3, -1);
  yard.block(GREY, -0.15, y, 0, 1.15, 0.1, 0.4).block(LIGHT, -0.1, y + 0.1, 0, 0.9, 0.08, 0.28);
  // The bridge tower, step by step.
  yard.block(GREY, 0.26, y + 0.1, 0, 0.24, 0.2, 0.24, 0.85).windows(0.26, y + 0.22, 0.21, 0.21).block(LIGHT, 0.25, y + 0.3, 0, 0.19, 0.12, 0.18, 0.9).windows(0.25, y + 0.35, 0.18, 0.17).block(GREY, 0.24, y + 0.42, 0, 0.13, 0.14, 0.12, 0.85).block(DARK, 0.24, y + 0.56, 0, 0.09, 0.05, 0.26).pipe(LIGHT, 0.24, y + 0.6, 0, 0.05, 0.05, 0.04).mast(0.2, y + 0.62, 0.3);
  for (const x of [-0.05, -0.42]) yard.add(new CylinderGeometry(0.075, 0.095, 0.3, 16).scale(1.25, 1, 0.9), GREY, x, y + 0.31).add(new CylinderGeometry(0.08, 0.08, 0.05, 16).scale(1.25, 1, 0.9), BLACK, x, y + 0.47);
  yard.block(GREY, -0.68, y + 0.1, 0, 0.18, 0.2, 0.2, 0.8).block(DARK, -0.68, y + 0.3, 0, 0.07, 0.04, 0.2).mast(-0.66, y + 0.32, 0.38);
  for (const side of [-1, 1]) {
    for (const x of [0.12, -0.18, -0.48]) yard.turret(x, y + 0.06, side * 0.235, 0.42, 2);
    for (const x of [0.38, -0.02, -0.33, -0.62]) yard.pipe(DARK, x, y + 0.17, side * 0.16, 0.026, 0.03).barrel(BLACK, x, y + 0.2, side * 0.16, 0.006, 0.09, 1, 0.7);
    yard.boat(-0.25, y + 0.2, side * 0.13).barrel(DARK, 1.5, y + 0.05, side * 0.03, 0.006, 0.3, 1, 0);
  }
  // A small seaplane crane on the stern.
  yard.barrel(DARK, -1.72, y, 0, 0.012, 0.24, -1, 1.1).block(DARK, 1.42, y + 0.05, 0, 0.08, 0.03, 0.12);
  return yard.clutter(-1.6, 0.9, y, 0.23, 34).done();
}

function destroyer() {
  const yard = new Yard().hull({ long: 2.8, wide: 0.44, high: 0.17, sheer: 0.13, stern: 0.85, full: 0.45, rake: 0.26, deck: DECK, side: LIGHT }), y = 0.17;
  yard.turret(0.86, y + 0.04, 0, 0.55, 1).block(ROOF, 0.6, y, 0, 0.2, 0.05, 0.2);
  for (let i = 0; i < 8; i++) yard.block(LIGHT, 0.53 + (i % 4) * 0.045, y + 0.05, (i < 4 ? -1 : 1) * 0.04, 0.034, 0.006, 0.055);
  // Slanted walls, as on ships that hide from radar.
  yard.block(LIGHT, 0.02, y, 0, 0.9, 0.14, 0.4, 0.9).block(LIGHT, 0.27, y + 0.14, 0, 0.36, 0.15, 0.33, 0.8, -0.02).windows(0.265, y + 0.22, 0.31, 0.285).block(GREY, 0.22, y + 0.29, 0, 0.2, 0.07, 0.2, 0.8);
  for (const side of [-1, 1]) yard.add(new CylinderGeometry(0.05, 0.05, 0.012, 8).rotateX(Math.PI / 2), GREY, 0.33, y + 0.2, side * 0.155).boat(-0.12, y + 0.17, side * 0.15);
  yard.block(GREY, 0.14, y + 0.3, 0, 0.13, 0.26, 0.13, 0.35).mast(0.14, y + 0.52, 0.26).dome(0.23, y + 0.39, 0, 0.04).dome(-0.32, y + 0.2, 0, 0.05);
  yard.block(GREY, -0.14, y + 0.14, 0, 0.26, 0.17, 0.22, 0.75, -0.02).block(BLACK, -0.16, y + 0.31, 0, 0.17, 0.02, 0.14);
  for (const side of [-1, 1]) yard.add(new CylinderGeometry(0.024, 0.024, 0.2, 8).rotateX(Math.PI / 2).rotateY(0.3 * side), DARK, 0.0 + side * 0.03, y + 0.2, side * 0.06);
  // Hangar and helicopter deck, with a helicopter.
  yard.block(LIGHT, -0.58, y, 0, 0.36, 0.19, 0.34, 0.92).block(DARK, -0.758, y + 0.01, 0, 0.01, 0.14, 0.2).block(DARK, -0.55, y + 0.19, 0, 0.06, 0.05, 0.06).barrel(BLACK, -0.55, y + 0.23, 0, 0.01, 0.09, -1, 0.4);
  yard.ring(-1.05, y + 0.004, 0.13).block(WHITE, -1.05, y, 0, 0.012, 0.005, 0.12);
  yard.add(new SphereGeometry(0.045, 10, 6).scale(1.7, 1, 1), DARK, -1.02, y + 0.055).barrel(DARK, -1.07, y + 0.065, 0, 0.012, 0.17, -1, 0).block(DARK, -1.23, y + 0.06, 0, 0.03, 0.06, 0.006).pipe(DARK, -1.02, y + 0.09, 0, 0.006, 0.035);
  for (const turn of [0.5, 0.5 + Math.PI / 2]) yard.add(new BoxGeometry(0.36, 0.004, 0.014).rotateY(turn), BLACK, -1.02, y + 0.125);
  return yard.clutter(-0.4, 0.75, y, 0.18, 22).done();
}

function submarine() {
  const yard = new Yard(), hull = '#1d2226', long = 1.86, at = new SphereGeometry(1, 32, 20);
  // A long drop: round at the bow and thin at the stern, mostly under water.
  const points = at.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), thin = x < -0.1 ? 1 - ((-x - 0.1) / 0.9) ** 2 * 0.55 : 1, round = Math.max(1 - x ** 2, 1e-6) ** -0.28;
    points.setXYZ(i, (x * long) / 2, points.getY(i) * 0.15 * thin * round, points.getZ(i) * 0.17 * thin * round);
  }
  at.computeVertexNormals();
  yard.add(at, hull, 0, -0.03).block('#14181b', -0.05, 0.1, 0, 1.2, 0.022, 0.13);
  const sail = new Shape();
  sail.moveTo(0.17, 0).quadraticCurveTo(0.15, 0.05, 0.02, 0.05).lineTo(-0.2, 0.008).lineTo(-0.2, -0.008).lineTo(0.02, -0.05).quadraticCurveTo(0.15, -0.05, 0.17, 0);
  yard.add(toCreasedNormals(new ExtrudeGeometry(sail, { depth: 0.21, bevelEnabled: false, curveSegments: 10 }).rotateX(-Math.PI / 2), 0.7), hull, 0.2, 0.1).block(GLASS, 0.33, 0.26, 0, 0.03, 0.025, 0.05);
  yard.block(hull, 0.22, 0.21, 0, 0.1, 0.014, 0.36, 0.95).pipe(GREY, 0.24, 0.3, 0.012, 0.007, 0.2).pipe(DARK, 0.19, 0.3, -0.012, 0.009, 0.14).pipe(LIGHT, 0.13, 0.3, 0, 0.006, 0.1).block(DARK, 0.24, 0.5, 0.012, 0.03, 0.02, 0.016);
  // Rudder, hatches, and the numbers of the draught.
  yard.block(hull, -0.84, 0.02, 0, 0.12, 0.17, 0.016, 0.7, -0.02).block(hull, -0.84, -0.04, 0, 0.1, 0.014, 0.34, 0.8);
  for (const x of [-0.15, -0.45, 0.52]) yard.pipe(DARK, x, 0.115, 0, 0.026, 0.012);
  for (let i = 0; i < 10; i++) yard.block('#101315', -0.18 - i * 0.045, 0.12, (i % 2 ? 1 : -1) * 0.034, 0.034, 0.004, 0.044);
  return yard.block(RED, 0.55, 0.12, 0, 0.03, 0.012, 0.03).done();
}

/** What sticks out of the smoke when a shot hits a hidden ship. It looks the same from every side, so it does not tell how the ship lies. */
function tower() {
  const yard = new Yard().block(GREY, 0, -0.1, 0, 0.5, 0.26, 0.5, 0.92);
  yard.block(LIGHT, 0, 0.16, 0, 0.34, 0.16, 0.34, 0.9).windows(0, 0.24, 0.32, 0.32).block(GREY, 0, 0.32, 0, 0.2, 0.12, 0.2, 0.85).pipe(DARK, 0, 0.44, 0, 0.02, 0.36, 0.008, 6);
  for (const [long, wide] of [[0.2, 0.014], [0.014, 0.2]]) yard.block(DARK, 0, 0.62, 0, long, 0.014, wide);
  for (const x of [-0.19, 0.19]) for (const z of [-0.19, 0.19]) yard.pipe(DARK, x, 0.16, z, 0.03, 0.05);
  return yard.done();
}

/** Where the launch tube stands on each ship. */
export const TUBES: Record<number, [number, number, number]> = { 2: [-0.3, 0.09, 0], 3: [0.6, 0.2, 0], 4: [-0.88, 0.2, 0], 5: [1.95, 0.3, -0.24] };
/** One is not a whole ship, but the part of a hidden one that was hit. */
const BUILT: Record<number, () => BufferGeometry> = { 1: tower, 2: submarine, 3: destroyer, 4: battleship, 5: carrier };

/** Painted steel: a bit uneven, with traces of water and rust. `burnt` is what a fire leaves. */
function steel(burnt: boolean) {
  const paint = new MeshStandardMaterial({ vertexColors: true, roughness: burnt ? 0.95 : 0.62, metalness: burnt ? 0.1 : 0.3, color: burnt ? '#a3958d' : '#ffffff' });
  paint.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vSpot;
      float grain(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 n = vec4(0.0, 57.0, 113.0, 170.0) + dot(i, vec3(1.0, 57.0, 113.0));
        #define R(a) fract(sin(a) * 43758.5453)
        return mix(mix(mix(R(n.x), R(n.x + 1.0), f.x), mix(R(n.y), R(n.y + 1.0), f.x), f.y), mix(mix(R(n.z), R(n.z + 1.0), f.x), mix(R(n.w), R(n.w + 1.0), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float worn = grain(vSpot * vec3(26.0, 5.0, 26.0)), patchy = grain(vSpot * 7.0);
      diffuseColor.rgb *= 0.78 + 0.3 * worn * patchy + 0.18 * patchy;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.09, 0.045), smoothstep(0.74, 0.98, worn) * smoothstep(0.22, 0.02, abs(vSpot.y - 0.06)) * ${burnt ? '0.9' : '0.45'});`);
  };
  return paint;
}

/** A yard keeps what it built, so the same ship is made only once. */
export function shipyard() {
  const shapes = new Map<number, BufferGeometry>(), fine = steel(false), burnt = steel(true);
  return (length: number, sunk: boolean) => {
    if (!shapes.has(length)) shapes.set(length, BUILT[length]());
    const ship = new Mesh(shapes.get(length), sunk ? burnt : fine);
    ship.castShadow = ship.receiveShadow = true;
    return ship;
  };
}

/** The same ships from above, for the flat seas: by length, with an x behind those that sank. */
export function pictures(): Record<string, string> {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), build = shipyard(), cell = 112, all: Record<string, string> = {};
  const camera = new OrthographicCamera(), scene = new Scene(), sun = new DirectionalLight('#fff4e0', 3.2);
  camera.position.y = 5;
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  sun.position.set(-3, 4, -3);
  scene.add(sun, new HemisphereLight('#e8f3ff', '#44606e', 2.2));
  for (const length of [2, 3, 4, 5]) for (const sunk of [false, true]) {
    const ship = build(length, sunk);
    scene.add(ship);
    renderer.setSize(length * cell, cell, false);
    Object.assign(camera, { left: -length / 2, right: length / 2, top: 0.5, bottom: -0.5 }).updateProjectionMatrix();
    renderer.render(scene, camera);
    all[length + (sunk ? 'x' : '')] = renderer.domElement.toDataURL();
    scene.remove(ship);
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return all;
}
