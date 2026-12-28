import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ACESFilmicToneMapping, BufferGeometry, CanvasTexture, ConeGeometry, CustomBlending, CubicBezierCurve3, CylinderGeometry, BoxGeometry, DataTexture, DirectionalLight, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Group, LinearFilter, LinearMipmapLinearFilter, LineBasicMaterial, LineSegments, MathUtils, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, PerspectiveCamera, Plane, PlaneGeometry, PMREMGenerator, PointLight, Points, Raycaster, RepeatWrapping, RingGeometry, Scene, ShaderMaterial, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
  type Texture,
} from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Water } from 'three/addons/objects/Water.js';
import type { Sea, SeaView } from '../../shared/protocol.ts';
import { isSunk, type Strike } from './replay.ts';
import { shipyard, TUBES } from './ships3d.ts';

export { pictures } from './ships3d.ts';

interface Picture {
  view: SeaView;
  strike: Strike | null;
  landed: boolean;
  /** Whether the shot goes to your own sea. */
  under: boolean;
  /** How long a shot flies, in seconds. */
  fly: number;
  calm: boolean;
  /** Zero where no ship fits, when the player wants to know. */
  odds: number[] | null;
  /** The cell to light up. */
  aim: number | null;
}
export interface World extends Picture {
  onCell: (cell: number) => void;
  /** The same cells as buttons, for the keyboard and screen readers. */
  cells: ReactNode;
  /** What to show on a device that cannot draw in 3D. */
  flat: ReactNode;
}

export default function Sea3d({ onCell, cells, flat, ...picture }: World) {
  const canvas = useRef<HTMLCanvasElement>(null), world = useRef<ReturnType<typeof build>>(null), [broken, setBroken] = useState(false);
  useEffect(() => {
    try {
      world.current = build(canvas.current!, picture.view.size);
    } catch {
      setBroken(true);
    }
    return () => world.current?.stop();
  }, []);
  useEffect(() => world.current?.show(picture));
  if (broken) return flat;
  return (
    <>
      <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 h-full w-full cursor-pointer rounded-2xl" onClick={(e) => { const cell = world.current?.cellAt(e.nativeEvent); if (cell != null) onCell(cell); }} onPointerMove={(e) => world.current?.hover(e.pointerType === 'mouse' ? e.nativeEvent : null)} onPointerLeave={() => world.current?.hover(null)} />
      <div className="pointer-events-none absolute inset-0 opacity-0">{cells}</div>
    </>
  );
}

/** How far the middle of each sea lies from the middle of the world. */
const APART = 7.5;
const SUN = new Vector3(-0.72, 0.42, -0.5).normalize();
const UP = new Vector3(0, 1, 0);

/** The swell: direction, length and height of each wave. The same numbers move the water and the ships. */
const SWELL = [[0.8, 0.6, 5.2, 0.5], [-0.35, 0.94, 3.3, 0.28], [0.98, -0.2, 2.1, 0.16], [0.3, 0.95, 1.3, 0.08]];
/** How high the water is; the two seas lie in calmer water than the rest. */
const swell = (x: number, z: number, time: number) => 0.05 * SWELL.reduce((sum, [dx, dz, long, high]) => sum + high * Math.sin(((dx * x + dz * z) * 2 * Math.PI) / long + time * Math.sqrt(9 / long)), 0);
const SWELL_GLSL = `
  uniform float time;
  varying vec2 vSlope;
  vec3 swell(vec2 p) {
    float k = mix(0.05, 0.3, smoothstep(9.0, 32.0, length(p * vec2(1.0, 0.6))));
    vec3 sum = vec3(0.0);
    ${SWELL.map(([dx, dz, long, high]) => `{ float f = ${((2 * Math.PI) / long).toFixed(4)}, a = dot(p, vec2(${dx.toFixed(3)}, ${dz.toFixed(3)})) * f + time * ${Math.sqrt(9 / long).toFixed(4)};
      sum += ${high.toFixed(3)} * vec3(sin(a), cos(a) * f * vec2(${dx.toFixed(3)}, ${dz.toFixed(3)})); }`).join('\n')}
    return sum * k;
  }`;

/** The small waves, as a picture that fits onto itself on every side. */
function ripples() {
  const size = 256, data = new Uint8Array(size * size * 4);
  const waves = Array.from({ length: 64 }, (_, i) => {
    const long = 2 + (i / 64) ** 1.6 * 34, turn = 0.6 + (Math.random() - 0.5) * 2.6, x = Math.round(Math.cos(turn) * long), y = Math.round(Math.sin(turn) * long);
    return { x, y, phase: Math.random() * 7, high: 0.62 / Math.hypot(x, y, 1) ** 1.15 };
  });
  for (let v = 0; v < size; v++) for (let u = 0; u < size; u++) {
    let dx = 0, dy = 0;
    for (const { x, y, phase, high } of waves) {
      const slope = Math.cos(((x * u + y * v) * 2 * Math.PI) / size + phase) * high;
      dx += slope * x * 0.18;
      dy += slope * y * 0.18;
    }
    const long = Math.hypot(dx, dy, 1), at = (v * size + u) * 4;
    data.set([127.5 - (dx / long) * 127.5, 127.5 - (dy / long) * 127.5, 127.5 + 127.5 / long, 255], at);
  }
  const texture = new DataTexture(data, size, size);
  Object.assign(texture, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  return texture;
}

function drawn(paint: (ctx: CanvasRenderingContext2D) => void): Texture {
  const canvas = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), ctx = canvas.getContext('2d')!;
  ctx.translate(64, 64);
  paint(ctx);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
/** Many soft dots: a cloud of smoke, or a ring of foam. */
function dots(ctx: CanvasRenderingContext2D, count: number, color: string, place: () => [far: number, large: number, alpha: number]) {
  for (let i = 0; i < count; i++) {
    const [far, large, alpha] = place(), turn = Math.random() * Math.PI * 2, x = Math.cos(turn) * far, y = Math.sin(turn) * far, soft = ctx.createRadialGradient(x, y, 0, x, y, large);
    soft.addColorStop(0, `rgb(${color} / ${alpha})`);
    soft.addColorStop(1, `rgb(${color} / 0)`);
    ctx.fillStyle = soft;
    ctx.fillRect(x - large, y - large, large * 2, large * 2);
  }
}

interface Bit { at: Vector3; speed: Vector3; age: number; life: number; small: number; large: number; color: number[]; alpha: number; glow: boolean; weight: number; drag: number; turn: number }
/** Fire, smoke and water: soft dots that all go to the graphics card at once. */
class Dust {
  static MAX = 1600;
  bits: Bit[] = [];
  #at = new Float32BufferAttribute(new Float32Array(Dust.MAX * 3), 3).setUsage(DynamicDrawUsage);
  #tint = new Float32BufferAttribute(new Float32Array(Dust.MAX * 4), 4).setUsage(DynamicDrawUsage);
  #shape = new Float32BufferAttribute(new Float32Array(Dust.MAX * 2), 2).setUsage(DynamicDrawUsage);
  points: Points;
  constructor() {
    const geometry = new BufferGeometry().setAttribute('position', this.#at).setAttribute('tint', this.#tint).setAttribute('shape', this.#shape);
    const puff = drawn((ctx) => dots(ctx, 46, '255 255 255', () => [Math.random() * 34, 12 + Math.random() * 16, 0.22]));
    const material = new ShaderMaterial({
      uniforms: { puff: { value: puff }, tall: { value: 500 } },
      vertexShader: 'attribute vec4 tint; attribute vec2 shape; uniform float tall; varying vec4 vTint; varying float vTurn;\nvoid main() { vTint = tint; vTurn = shape.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = shape.x * tall * projectionMatrix[1][1] / gl_Position.w; }',
      fragmentShader: 'uniform sampler2D puff; varying vec4 vTint; varying float vTurn;\nvoid main() { vec2 p = gl_PointCoord - 0.5; float c = cos(vTurn), s = sin(vTurn); gl_FragColor = vTint * texture2D(puff, mat2(c, -s, s, c) * p + 0.5).a;\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
      transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    });
    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.onBeforeRender = (renderer) => void (material.uniforms.tall.value = (renderer.getRenderTarget()?.height ?? renderer.domElement.height) / 2);
  }
  add(at: Vector3, speed: Vector3, look: Partial<Bit>) {
    if (this.bits.length < Dust.MAX) this.bits.push({ at: at.clone(), speed, age: 0, life: 1, small: 0.2, large: 0.5, color: [1, 1, 1], alpha: 1, glow: false, weight: 0, drag: 0, turn: Math.random() * 7, ...look });
  }
  move(step: number) {
    this.bits = this.bits.filter((bit) => (bit.age += step / bit.life) < 1);
    // Fire shines through the smoke, so it comes last.
    this.bits.sort((a, b) => Number(a.glow) - Number(b.glow)).forEach(({ at, speed, age, small, large, color: [r, g, b], alpha, glow, weight, drag, turn }, i) => {
      speed.y -= weight * step;
      speed.multiplyScalar(Math.exp(-drag * step));
      at.addScaledVector(speed, step);
      const fade = alpha * Math.min(age * 12, 1) * (1 - age) ** (glow ? 1 : 1.3), cool = glow ? 1 - age * 0.75 : 1;
      this.#at.setXYZ(i, at.x, at.y, at.z);
      this.#tint.setXYZW(i, r * fade, g * fade * cool, b * fade * cool ** 2, glow ? fade * age * 0.4 : fade);
      this.#shape.setXY(i, MathUtils.lerp(small, large, Math.sqrt(age)), turn);
    });
    for (const attribute of [this.#at, this.#tint, this.#shape]) attribute.needsUpdate = true;
    this.points.geometry.setDrawRange(0, this.bits.length);
  }
}
const FLAME = [8, 3.4, 0.8], SOOT = [0.12, 0.115, 0.11], ASH = [0.9, 0.9, 0.92], SPRAY = [2.2, 2.4, 2.5];
const about = (wide: number) => (Math.random() - 0.5) * 2 * wide;

/** Everything in the world. One cell is one unit wide, and the player looks to the north, where z gets smaller. */
function build(canvas: HTMLCanvasElement, size: number) {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.3;
  renderer.shadowMap.enabled = true;
  const scene = new Scene(), camera = new PerspectiveCamera(50, 1, 0.2, 3000), look = new Vector3(0, 0, -APART);

  const sky = new Sky();
  sky.scale.setScalar(2000);
  Object.entries({ rayleigh: 2.2, mieCoefficient: 0.003, mieDirectionalG: 0.8, cloudCoverage: 0.42, cloudDensity: 0.45 }).forEach(([name, value]) => (sky.material.uniforms[name].value = value));
  sky.material.uniforms.sunPosition.value.copy(SUN);
  // The sky also lights the ships and shines on their steel.
  const alone = new Scene().add(sky);
  sky.material.uniforms.showSunDisc.value = 0;
  scene.environment = new PMREMGenerator(renderer).fromScene(alone, 0, 1, 5000).texture;
  scene.environmentIntensity = 0.6;
  sky.material.uniforms.showSunDisc.value = 1;
  const sun = new DirectionalLight('#ffe7c4', 13), blast = new PointLight('#ff9a3c', 0, 14, 1.6);
  sun.position.copy(SUN).multiplyScalar(40);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(2048);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.012;
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 14, bottom: -14, near: 5, far: 80 });
  scene.add(sky, sun, blast);

  // The water has many points nearby and few far away.
  const plane = new PlaneGeometry(2, 2, 150, 150), points = plane.attributes.position, far = (n: number) => Math.sign(n) * (Math.abs(n) * 14 + Math.abs(n) ** 5 * 700);
  for (let i = 0; i < points.count; i++) points.setXY(i, far(points.getX(i)), far(points.getY(i)));
  const water = new Water(plane, { textureWidth: 512, textureHeight: 512, waterNormals: ripples(), sunDirection: SUN, sunColor: '#ffe2b8', waterColor: '#14708f', distortionScale: 1.3 });
  water.rotation.x = -Math.PI / 2;
  water.receiveShadow = true;
  const wet = water.material as ShaderMaterial;
  wet.uniforms.size.value = 22;
  wet.vertexShader = wet.vertexShader.replace('void main() {', `${SWELL_GLSL}\nvoid main() {\nvec3 wave = swell(vec2(position.x, -position.y)); vSlope = wave.yz; vec3 lifted = vec3(position.xy, wave.x);`).replace('worldPosition = mirrorCoord.xyzw;', 'worldPosition = modelMatrix * vec4(lifted, 1.0);').replace('modelViewMatrix * vec4( position, 1.0 )', 'modelViewMatrix * vec4( lifted, 1.0 )');
  wet.fragmentShader = wet.fragmentShader.replace('varying vec4 worldPosition;', 'varying vec4 worldPosition;\nvarying vec2 vSlope;').replace('noise.xzy * vec3( 1.5, 1.0, 1.5 )', 'noise.xzy * vec3( 1.5, 1.0, 1.5 ) - vec3( vSlope.x, 0.0, vSlope.y )')
    // Close to the camera the reflection would fall apart.
    .replace('( 0.001 + invDistance )', '( 0.001 + min( invDistance, 0.14 ) )')
    // Deep water is blue in the sun too, and hardly shows the shadow of a ship.
    .replace('( diffuseLight * 0.3 + scatter ) * shadowMask', '( diffuseLight * 1.6 + 0.9 ) * scatter * mix( 0.55, 1.0, shadowMask )');
  scene.add(water);

  /** The middle of a cell. */
  const place = (cell: number, own: boolean) => new Vector3((cell % size) - size / 2 + 0.5, 0, Math.floor(cell / size) - size / 2 + 0.5 + (own ? APART : -APART));
  const chalk = new LineBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false });
  for (const own of [false, true]) {
    const lines = Array.from({ length: size + 1 }, (_, i) => i - size / 2).flatMap((n) => [n, 0.07, -size / 2, n, 0.07, size / 2, -size / 2, 0.07, n, size / 2, 0.07, n]);
    const grid = new LineSegments(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(lines, 3)), chalk);
    grid.position.z = own ? APART : -APART;
    grid.layers.set(1);
    scene.add(grid);
  }

  // What lies flat on the water keeps its own colour in any light.
  const flat = (look: { color?: string; map?: Texture; opacity?: number }) => new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, ...look });
  const tile = new PlaneGeometry(0.98, 0.98).rotateX(-Math.PI / 2);
  const foam = flat({ map: drawn((ctx) => { dots(ctx, 190, '255 255 255', () => [27 + about(9), 3 + Math.random() * 6, 0.5]); dots(ctx, 30, '255 255 255', () => [Math.random() * 14, 3 + Math.random() * 5, 0.35]); }) });
  const embers = flat({ map: drawn((ctx) => { dots(ctx, 40, '12 8 6', () => [Math.random() * 30, 14, 0.4]); dots(ctx, 170, '255 84 40', () => [38 + about(6), 4 + Math.random() * 6, 0.5]); dots(ctx, 40, '255 190 70', () => [36 + about(6), 3 + Math.random() * 4, 0.6]); }) });
  const shade = flat({ color: '#000a10', opacity: 0.55 }), pale = flat({ color: '#ffffff', opacity: 0.28 });

  const launch = shipyard(), fleet = new Group(), dust = new Dust();
  /** Where it burns, and how much. */
  let fires: { at: Vector3; heat: number }[] = [], floating: { ship: Mesh; sunk: boolean; at: Vector3; down: boolean; cells: number[]; own: boolean }[] = [];
  scene.add(fleet, dust.points);
  function lay(sea: Sea, own: boolean) {
    for (const cells of sea.ships) {
      const sunk = isSunk(cells, sea), ship = launch(cells.length, sunk), at = place(cells[0], own).lerp(place(cells.at(-1)!, own), 0.5);
      fleet.add(ship);
      floating.push({ ship, sunk, at, down: cells[1] - cells[0] === size, cells, own });
    }
    for (const { at, hit } of sea.shots) {
      const ship = sea.ships.find((cells) => cells.includes(at)), mark = new Mesh(tile, hit ? embers : foam);
      mark.position.copy(place(at, own)).y = 0.08;
      mark.rotation.y = at;
      mark.layers.set(1);
      // On your own ships the fire itself shows it.
      if (!hit || !own) fleet.add(mark);
      if (hit && !ship) {
        const tower = launch(1, true);
        tower.position.copy(place(at, own));
        fleet.add(tower);
      }
      if (hit) fires.push({ at: place(at, own).setY(ship && isSunk(ship, sea) ? 0.1 : 0.32), heat: ship && isSunk(ship, sea) ? 0.35 : 1 });
    }
  }

  const target = new Mesh(new RingGeometry(0.36, 0.47, 40).rotateX(-Math.PI / 2), flat({ color: '#ffc831' })), under = new Mesh(tile, pale), rocket = new Group();
  const metal = new MeshStandardMaterial({ color: '#d5d9db', roughness: 0.35, metalness: 0.6 }), dark = new MeshStandardMaterial({ color: '#2b3034', roughness: 0.6, metalness: 0.4 });
  const piece = (geometry: BufferGeometry, material: MeshStandardMaterial) => Object.assign(new Mesh(geometry, material), { castShadow: true });
  rocket.add(piece(new CylinderGeometry(0.075, 0.075, 0.9, 16), metal), piece(new ConeGeometry(0.075, 0.24, 16).translate(0, 0.57, 0), dark), piece(new CylinderGeometry(0.077, 0.077, 0.05, 16).translate(0, 0.25, 0), dark));
  for (const [y, wide, high] of [[-0.36, 0.4, 0.14], [0.02, 0.32, 0.1]]) rocket.add(piece(new BoxGeometry(wide, high, 0.012).translate(0, y, 0), dark), piece(new BoxGeometry(0.012, high, wide).translate(0, y, 0), dark));

  // The tube on the ship that shoots, with its lid. The other one launches from a ship beyond the horizon: where the real ones lie is a secret.
  const tube = new Group(), lid = new Group(), raider = launch(3, false);
  tube.add(piece(new CylinderGeometry(0.062, 0.062, 0.2, 20, 1, true), Object.assign(metal.clone(), { side: DoubleSide })), piece(new CylinderGeometry(0.058, 0.058, 0.01, 20).translate(0, -0.06, 0), dark), piece(new CylinderGeometry(0.078, 0.078, 0.03, 20, 1, true).translate(0, 0.085, 0), Object.assign(dark.clone(), { side: DoubleSide })), lid);
  lid.position.set(-0.07, 0.105, 0);
  lid.add(piece(new CylinderGeometry(0.074, 0.074, 0.018, 20).translate(0.07, 0, 0), metal));
  raider.position.set(3, 0, -46);
  scene.add(tube, raider);
  scene.add(target, under, rocket);
  // What only helps to aim is not in the reflection.
  camera.layers.enable(1);
  target.layers.set(1);
  under.layers.set(1);

  function burst(at: Vector3, hit: boolean) {
    const out = (wide: number, high: number) => new Vector3().setFromSphericalCoords(0.35 + Math.random() * 0.65, Math.acos(Math.random()), Math.random() * Math.PI * 2).multiply(new Vector3(wide, high, wide)), low = at.clone().setY(0.15);
    if (hit) {
      blast.position.copy(at).setY(1.2);
      dust.add(at.clone().setY(0.4), new Vector3(), { small: 1.5, large: 5, life: 0.22, glow: true, color: [9, 7, 4], alpha: 0.9 });
      for (let i = 0; i < 60; i++) dust.add(low, out(2.6, 4.2), { small: 0.3, large: 0.7 + Math.random() * 0.8, life: 0.35 + Math.random() * 0.75, glow: true, color: FLAME, alpha: 0.5, drag: 2.6 });
      for (let i = 0; i < 45; i++) dust.add(low, out(1.7, 4.2), { small: 0.4, large: 1.9, life: 1.2 + Math.random() * 1.6, color: SOOT, alpha: 0.42, drag: 1.7 });
      for (let i = 0; i < 70; i++) dust.add(low, out(5, 8), { small: 0.09, large: 0.03, life: 0.8 + Math.random() * 0.8, glow: true, color: [9, 4.5, 1.2], weight: 8 });
    }
    // A column of water, higher when nothing stopped the shot.
    for (let i = 0; i < (hit ? 50 : 190); i++) {
      const thin = Math.random();
      dust.add(low, new Vector3(about(0.25 + (1 - thin) * 1.5), (hit ? 4 : 8.5) * (0.25 + thin * 0.75), about(0.25 + (1 - thin) * 1.5)), { small: 0.16, large: 0.55 + Math.random() * 0.5, life: 1.1 + Math.random() * 0.7, color: SPRAY, alpha: 0.5, weight: 9, drag: 0.35 });
    }
    for (let i = 0; i < 50; i++) dust.add(low, new Vector3().setFromCylindricalCoords(1.6 + Math.random() * 0.8, (i / 50) * Math.PI * 2, 0.25), { small: 0.2, large: 0.8, life: 1.3, color: SPRAY, alpha: 0.35, drag: 1.4 });
  }

  let now: Picture | null = null, time = 0, before = 0, began = 0, shooter: Mesh = raider, phase: 'aim' | 'launch' | 'dive' = 'aim';
  const path = new CubicBezierCurve3();
  /** Where the camera wants to be. */
  const spot = new Vector3(), aimAt = new Vector3(), to = new Vector3();
  /** Looking down from high enough to tap the right cell, for a sea of any size. */
  const above = () => { spot.set(0, size * 1.17, -APART + size * 0.32); aimAt.set(0, 0, -APART + 0.15); };

  function show(next: Picture) {
    const old = now, { view, strike, landed, calm } = (now = next);
    if (old?.view !== view || old.odds !== next.odds) {
      fleet.clear();
      fires = [];
      floating = [];
      lay(view.theirs, false);
      lay(view.mine, true);
      next.odds?.forEach((odds, cell) => {
        if (odds || view.theirs.shots.some((s) => s.at === cell)) return;
        const dim = new Mesh(tile, shade);
        dim.layers.set(1);
        dim.position.copy(place(cell, false)).y = 0.065;
        fleet.add(dim);
      });
    }
    if (strike && strike !== old?.strike) {
      began = time;
      to.copy(place(strike.at, next.under));
      const ready = floating.filter(({ own, sunk }) => own && !sunk), aboard = ready.find(({ cells }) => cells.length === 3) ?? ready[0];
      shooter = next.under || !aboard ? raider : aboard.ship;
      // It dives onto the deck of your ship, or onto the water when there is none.
      if (next.under && view.mine.ships.some((s) => s.includes(strike.at))) to.y = 0.3;
      seat();
      const start = tube.position.clone(), back = start.clone().sub(to).setY(0).normalize();
      path.v0.copy(start);
      path.v1.copy(start).y += 13;
      path.v2.copy(to).addScaledVector(back, 5).y += 11;
      path.v3.copy(to);
      ignited = false;
    }
    if (strike && landed && !old?.landed) {
      began = time;
      if (!calm) burst(to, strike.hit);
    }
    if (!strike) { phase = 'aim'; above(); }
    // Close to the water it looks far more dangerous.
    else if (landed) { spot.set(next.under ? to.x * 0.75 : to.x + side() * 4, 3.1, to.z + (next.under ? 6.4 : 5)); aimAt.set(to.x, 0.9, to.z); }
    tube.visible = strike !== null && !landed && !calm;
    raider.visible = tube.visible && shooter === raider;
    chalk.opacity = strike ? 0.16 : 0.4;
    target.visible = strike ? !landed : next.aim !== null;
    target.position.copy(strike ? to : place(next.aim ?? 0, false)).y = 0.09;
  }

  let ignited = false;
  /** The side of the target with the most sea. */
  const side = () => (to.x > 0 ? -1 : 1);
  /** Keeps the tube on its ship, which moves with the waves. */
  function seat() {
    shooter.updateMatrixWorld();
    const length = floating.find(({ ship }) => ship === shooter)?.cells.length ?? 3;
    tube.position.set(...TUBES[length]).y += 0.1;
    shooter.localToWorld(tube.position);
    tube.quaternion.copy(shooter.quaternion);
  }
  /** From the tube to the target: the lid opens, the rocket climbs out of its smoke, and then it dives. */
  function soar(since: number, fly: number, step: number) {
    const OPEN = 0.65, CLIMB = 2, t = MathUtils.clamp((since - OPEN) / (fly - OPEN), 0, 1), along = (at: number) => path.getPoint(Math.min(at, 1) ** 1.75);
    raider.position.y = swell(raider.position.x, raider.position.z, time * 0.55);
    seat();
    lid.rotation.z = MathUtils.smoothstep(since, 0.1, 0.5) * 2;
    const old = rocket.position.clone(), way = along(t + 0.02).sub(along(t - 0.005 > 0 ? t - 0.005 : 0)).normalize();
    rocket.visible = since > 0.1;
    rocket.position.copy(along(t));
    // Small enough for its tube at first, and large enough to see when it comes down.
    rocket.scale.setScalar(MathUtils.lerp(0.42, 1.15, MathUtils.smoothstep(t, 0.12, 0.45)));
    rocket.quaternion.setFromUnitVectors(UP, way);
    const large = rocket.scale.x, tail = rocket.position.clone().addScaledVector(way, -0.5 * large);
    if (since > OPEN - 0.12) {
      dust.add(tail, way.clone().multiplyScalar(-1.5), { small: 0.45 * large, large: 0.12 * large, life: 0.12, glow: true, color: [8, 5, 2] });
      const trail = Math.ceil(Math.min(old.distanceTo(rocket.position) / 0.16, 7));
      for (let i = 0; i < trail; i++) dust.add(tail.clone().lerp(old.clone().addScaledVector(way, -0.5 * large), i / trail), new Vector3(about(0.15), about(0.15), about(0.15)), { small: 0.2 * large, large: 0.8 * large, life: 1.2 + Math.random() * 0.8, color: ASH, alpha: 0.32 });
    }
    // The first flames beat against the deck, and smoke rolls out to all sides.
    if (since > OPEN - 0.12 && since < OPEN + 0.55) for (let i = 0; i < step * 130; i++) dust.add(tube.position, new Vector3().setFromCylindricalCoords(0.5 + Math.random() * 1.5, Math.random() * Math.PI * 2, 0.12 + Math.random() * 0.4), { small: 0.12, large: 0.65, life: 0.9 + Math.random() * 1.1, color: ASH, alpha: 0.4, drag: 1.8 });
    if (!ignited && since > OPEN - 0.12) {
      ignited = true;
      for (let i = 0; i < 16; i++) dust.add(tube.position, new Vector3(about(0.6), 0.3 + Math.random(), about(0.6)), { small: 0.2, large: 0.5, life: 0.25 + Math.random() * 0.25, glow: true, color: FLAME, alpha: 0.6 });
    }

    const next = since < CLIMB ? 'launch' : 'dive', cut = phase !== next;
    phase = next;
    if (next === 'launch') {
      spot.copy(tube.position).add(new Vector3(1.5, 0.75, 1.9));
      aimAt.copy(tube.position).y += 0.12 + Math.max(rocket.position.y - tube.position.y, 0) * 0.85;
    } else {
      // Close to the water, looking up at it and following it down. Your own rocket comes from behind, so then from the side.
      if (shooter === raider) {
        spot.set(to.x * 0.55, 2.7, to.z + 8.2);
        aimAt.set(to.x * 0.9, 1.5 + rocket.position.y * 0.42, to.z);
      } else {
        spot.set(to.x + side() * 7, 2.4, to.z + 4.5);
        aimAt.copy(to).lerp(rocket.position, 0.6).y += 0.6;
      }
    }
    // Another camera, as in a film.
    if (!cut) return;
    camera.position.copy(spot);
    look.copy(aimAt);
  }

  function frame(ms: number) {
    const passed = Math.min((ms - before) / 1000, 0.25), step = Math.min(passed, 0.05);
    before = ms;
    time += passed;
    if (!now) return;
    adapt(passed);
    const { strike, landed, calm, fly } = now, since = time - began, still = calm ? 0 : time;
    wet.uniforms.time.value = still * 0.55;
    target.scale.setScalar(1 + Math.sin(still * 9) * 0.08);
    for (const { ship, sunk, at, down, cells, own } of floating) {
      // A ship that goes down lifts its bow first. Afterwards it lies on its side, half under water.
      const going = strike?.sunk && landed && !calm && own === now.under && cells.includes(strike.at) ? Math.min(since / 1.5, 1) : 1;
      const lift = swell(at.x, at.z, still * 0.55), roll = Math.sin(still * 0.9 + at.x) * 0.025, pitch = Math.sin(still * 0.7 + at.z) * 0.012;
      ship.position.copy(at).y = lift - (sunk ? 0.15 * going ** 2 : 0);
      ship.rotation.set(sunk ? 0.42 * going : roll, down ? -Math.PI / 2 : 0, sunk ? Math.sin(going * Math.PI) * 0.35 + 0.05 : pitch, 'YXZ');
    }
    if (!calm) for (const { at, heat } of fires) {
      // From above the smoke may not hide the cells next to it.
      const thick = strike ? 1 : 0.4;
      if (Math.random() < step * 16 * heat) dust.add(at.clone().add(new Vector3(about(0.16), 0, about(0.16))), new Vector3(about(0.1), 0.7 + Math.random() * 0.5, about(0.1)), { small: 0.42, large: 0.12, life: 0.5 + Math.random() * 0.4, glow: true, color: FLAME, alpha: 0.6 });
      if (Math.random() < step * 6 * thick) dust.add(at, new Vector3(0.25 + about(0.12), 0.75 + Math.random() * 0.3, about(0.12)), { small: 0.25, large: 1.3, life: 2 + Math.random() * 1.4, color: SOOT, alpha: 0.5 * thick });
    }

    if (strike && !landed && !calm) soar(since, fly, step);
    else rocket.visible = false;
    blast.intensity = strike?.hit && landed && !calm ? 400 * Math.exp(-since * 5) : 0;
    dust.move(step);

    const ease = calm ? 1 : 1 - Math.exp(-passed * (strike ? 4 : 5));
    camera.position.lerp(spot, ease);
    look.lerp(aimAt, ease);
    camera.lookAt(look);
    const shake = strike?.hit && landed && !calm ? Math.max(0.6 - since, 0) * 0.08 : 0;
    camera.rotation.x += about(shake / 2);
    camera.rotation.y += about(shake / 2);
    renderer.render(scene, camera);
  }

  // A slower device gets a simpler picture instead of a slow one, and one that cannot keep up at all gets the simplest right away.
  let simpler = 0, frames = 0, spent = 0;
  const steps = [
    () => renderer.setPixelRatio(1),
    () => (sun.castShadow = false),
    // The last picture in the water stays.
    () => (water.onBeforeRender = () => void wet.uniforms.eye.value.copy(camera.position)),
    () => renderer.setPixelRatio(0.5),
  ];
  function adapt(passed: number) {
    // The very first pictures are slow everywhere.
    if (time < 1) return;
    spent += passed;
    if (++frames < 24 && spent < 0.8) return;
    const average = spent / frames, until = average > 0.1 ? steps.length : average > 0.036 ? simpler + 1 : 0;
    frames = spent = 0;
    if (simpler >= Math.min(until, steps.length)) return;
    while (simpler < until) steps[simpler++]();
    fitNow();
  }

  function fitNow() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  const fit = new ResizeObserver(fitNow);
  fit.observe(canvas);
  above();
  camera.position.copy(spot);
  under.visible = false;
  renderer.setAnimationLoop(frame);

  const ray = new Raycaster(), level = new Plane(UP), touched = new Vector3();
  /** The cell of the other one's sea under the finger. */
  function cellAt(e: { offsetX: number; offsetY: number }) {
    ray.setFromCamera(new Vector2((e.offsetX / canvas.clientWidth) * 2 - 1, 1 - (e.offsetY / canvas.clientHeight) * 2), camera);
    if (!ray.ray.intersectPlane(level, touched)) return null;
    const x = Math.floor(touched.x + size / 2), y = Math.floor(touched.z + APART + size / 2);
    return x >= 0 && x < size && y >= 0 && y < size ? y * size + x : null;
  }
  return {
    show,
    cellAt,
    hover(e: PointerEvent | null) {
      const cell = e && cellAt(e);
      under.visible = cell !== null;
      if (cell !== null) under.position.copy(place(cell, false)).y = 0.04;
    },
    stop() {
      fit.disconnect();
      renderer.setAnimationLoop(null);
      renderer.dispose();
      // A browser keeps only a few of these at a time.
      renderer.forceContextLoss();
    },
  };
}
