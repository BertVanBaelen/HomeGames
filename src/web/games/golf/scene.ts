// Draws a hole and its balls. It knows the hole and what to show in the next picture, nothing about the game or React.
import {
  BackSide, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, GreaterDepth, Group, HemisphereLight,
  InstancedMesh, Light, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, Quaternion, ShaderMaterial, SphereGeometry, Sprite, Texture, TorusGeometry, Vector3, WebGLRenderer,
  Scene as World, type Material, type Object3D,
} from 'three';
import { ahead, togo } from '../../../shared/games/golf/aim.ts';
import type { Gate, Hole, Push, Spot } from '../../../shared/games/golf/ball.ts';
import { dotsAt } from './drag.ts';
import { cliffs, crater, decks, flanks, flowers, hub, jump as jumpMarks, mountains, planks, rocks, sails, sailTurn, steps, tower, without } from './extras.ts';
import { untangle, type Tag } from './names.ts';
import { FULL_QUALITY, judge } from './quality.ts';
import {
  around, ballPicture, bank, blob, clouds, CUP, fences, grass, grassMaterial, islands, islets, join, label, mix, paint, RADIUS, shade, sky, smooth, SUN, water, WATER, type Islet,
} from './scenery.ts';
import { glide } from './view.ts';

/** The name of a ball shows when it is `named` and no other name lies over it. Of those who may, who `leads` always has one. */
export interface Look { id: number; name: string; colour: string; spot: Spot; mine: boolean; hidden: boolean; named: boolean; leads: boolean }
export interface Scene {
  /** Builds the hole and draws it once, which takes a while on a slow device. */
  show(hole: Hole): void;
  /** Called before every picture. `t` is how long the hole is being played, in ms. `above`: 1 is from above, 0 is behind the ball. `whole`: from above, 1 is the whole hole, and 0 only a part of a long one. `follow` is the ball the camera goes with. `still`: waves and clouds do not move. */
  onFrame: (() => { t: number; balls: Look[]; follow: number; aim: Push | null; guide: boolean; above: number; whole: number; still: boolean }) | null;
  /** The direction the camera looks, 0 is towards -z. */
  yaw(): number;
  resize(): void;
  dispose(): void;
}

const UP = new Vector3(0, 1, 0);

/** Throws when the device cannot draw in 3D. `onLost` is called once, when it stops being able to. */
export function createScene(canvas: HTMLCanvasElement, onLost: () => void): Scene {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const world = new World(), camera = new PerspectiveCamera(50, 1, 0.2, 400);
  const sun = new DirectionalLight('#ffedc9', 3), dome = sky();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.03;
  world.add(sun, sun.target, new HemisphereLight('#e2f1ff', '#f3dcc0', 2), dome);
  const pmrem = new PMREMGenerator(renderer), light = new World();
  light.add(dome);
  const shine = pmrem.fromScene(light, 0.02, 0.1, 100, { size: 128 });
  world.add(dome);
  pmrem.dispose();

  /** Frees what is no longer drawn. */
  function free(root: Object3D) {
    root.removeFromParent();
    root.traverse((it) => {
      if (it instanceof InstancedMesh || it instanceof Light) it.dispose();
      if (!(it instanceof Mesh || it instanceof Sprite)) return;
      it.geometry.dispose();
      const material = it.material as Material & { uniforms?: Record<string, { value: unknown }> };
      for (const value of [...Object.values(material), ...Object.values(material.uniforms ?? {}).map((u) => u.value)]) if (value instanceof Texture && value !== shine.texture) value.dispose();
      material.dispose();
    });
  }

  // The aim: an arrow that grows with the force, and dots in the same direction.
  const PARTS = 14;
  const arrow = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ side: DoubleSide }));
  arrow.geometry.setAttribute('position', new BufferAttribute(new Float32Array((PARTS + 2) * 6), 3));
  arrow.geometry.setIndex(Array.from({ length: PARTS + 1 }, (_, i) => [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2]).flat());
  const dots = new InstancedMesh(new SphereGeometry(0.05, 10, 8), new MeshBasicMaterial({ color: '#ffffff' }), 5);
  arrow.frustumCulled = dots.frustumCulled = false;
  world.add(arrow, dots);
  let aimed = '';

  interface Stage { hole: Hole; group: Group; water: ShaderMaterial; clouds: Object3D; pole: Object3D; flag: Mesh; mills: Mill[]; way: { x: number; z: number }[] }
  /** `front` is on the player's side of the gate when it is above 0. */
  interface Mill { gate: Gate; sails: Object3D; material: Material; front(at: Vector3): number }
  let stage: Stage | null = null;
  interface Ball { name: string; group: Group; ball: Mesh; shade: Mesh<BufferGeometry, MeshBasicMaterial>; label: Sprite | null; tag: Tag; at: Vector3; sunk: number; from: Vector3; picture: number }
  const balls = new Map<number, Ball>(), tags: Tag[] = [];
  // Forty balls share their shape, and those of one colour also their picture.
  const sphere = new SphereGeometry(RADIUS, 32, 20), round = new CircleGeometry(RADIUS * 1.5, 20).rotateX(-Math.PI / 2), dark = shade(), coats = new Map<string, MeshStandardMaterial>();
  /** Your own ball through a wall, because near one the camera often looks over the outside. A mill comes later and becomes see-through by itself. A little nearer, because a device that rounds differently would else draw it over the ball itself. */
  const through = new MeshBasicMaterial({ transparent: true, opacity: 0.75, depthFunc: GreaterDepth, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  /** Counts the pictures, to find the balls that are no longer there. */
  let pictures = 0;
  function coat(colour: string, mine: boolean) {
    const see = mine ? {} : { transparent: true, opacity: 0.7 };
    if (!coats.has(colour)) coats.set(colour, new MeshStandardMaterial({ map: ballPicture(colour, mine), roughness: 0.25, envMap: shine.texture, envMapIntensity: 0.6, ...see }));
    return coats.get(colour)!;
  }
  /** Only what a ball does not share. */
  function drop(it: Ball) {
    it.group.removeFromParent();
    it.shade.material.dispose();
    it.label?.material.map!.dispose();
    it.label?.material.dispose();
  }

  const height = (x: number, z: number) => stage!.hole.ground(x, z);
  // For the sums of one ball, so that nothing new is made for every ball in every picture.
  const to = new Vector3(), up = new Vector3(), spare = new Vector3(), spin = new Quaternion();
  const beside = (x: number, z: number, here: number) => height(x, z) ?? here;

  function drawBall(look: Look, above: number, dt: number) {
    let it = balls.get(look.id);
    if (it && it.name !== look.name) { drop(it); it = undefined; }
    if (!it) {
      const ball = new Mesh(sphere, coat(look.colour, look.mine)), under = new Mesh(round, new MeshBasicMaterial({ map: dark, transparent: true, depthWrite: false }));
      ball.castShadow = look.mine;
      const tag = { x: 0, y: 0, wide: 0, tall: 0, rank: Infinity, shown: false };
      it = { name: look.name, group: new Group(), ball, shade: under, label: look.mine || !look.name ? null : label(look.name, look.colour), tag, at: new Vector3(NaN), sunk: 0, from: new Vector3(), picture: 0 };
      it.group.add(ball, under);
      if (look.mine) {
        through.map = ball.material.map;
        ball.add(new Mesh(sphere, through));
      }
      if (it.label) it.group.add(it.label);
      world.add(it.group);
      balls.set(look.id, it);
    }
    it.picture = pictures;
    it.group.visible = !look.hidden;
    const [x, y, z] = look.spot, ground = height(x, z), [cx, cz] = stage!.hole.cup;
    if (ground === null) up.copy(UP);
    else up.set(beside(x - 0.02, z, ground) - beside(x + 0.02, z, ground), 0.04, beside(x, z - 0.02, ground) - beside(x, z + 0.02, ground)).normalize();
    to.set(x, Math.max(y + RADIUS, ground === null ? -Infinity : ground + RADIUS / up.y), z);
    // Nobody looked for a while when it is suddenly somewhere else: then it did not roll there.
    const first = Number.isNaN(it.at.x) || it.at.distanceTo(to) > 1;
    if (x === cx && z === cz) {
      // The roll ends at the edge of the cup: from there it drops.
      if (it.sunk === 0) it.from.copy(first ? to : it.at);
      it.sunk = first ? 1 : Math.min(1, it.sunk + dt / 0.35);
      to.lerpVectors(it.from, spare.set(cx, 0, cz), Math.min(1, it.sunk * 1.4) * 0.8);
      to.y = it.from.y - 0.25 * it.sunk ** 2;
    } else it.sunk = 0;
    if (!first) {
      const dx = to.x - it.at.x, dz = to.z - it.at.z, far = Math.hypot(dx, dz);
      if (far > 0) it.ball.quaternion.premultiply(spin.setFromAxisAngle(spare.set(dz / far, 0, -dx / far), far / RADIUS));
    }
    it.at.copy(to);
    // From high above a ball would be a dot.
    const size = 1 + above / 2;
    it.ball.scale.setScalar(size);
    it.ball.position.copy(to).setY(to.y + (size - 1) * RADIUS);
    it.label?.position.copy(to);
    it.shade.visible = ground !== null && it.sunk === 0;
    // Also while it flies over the water, but not in the cup.
    for (const part of it.ball.children) part.visible = it.sunk === 0;
    if (it.shade.visible) {
      it.shade.position.set(x, ground! + 0.012, z);
      it.shade.quaternion.setFromUnitVectors(UP, up);
      it.shade.material.opacity = 1 / (1 + 3 * Math.max(0, y - ground!));
    }
  }

  /** Around the camera, which is why this comes last. The name of who leads goes first, then those next to the ball it follows, and your own ball before all. */
  function drawNames(looks: Look[], followed: Ball | undefined) {
    camera.updateMatrixWorld();
    tags.length = 0;
    // Pixels of something that is 1 large and 1 away.
    const scale = screen / (2 * Math.tan((camera.fov * Math.PI) / 360));
    for (const look of looks) {
      const { at, label, ball, tag } = balls.get(look.id)!, away = -to.copy(at).applyMatrix4(camera.matrixWorldInverse).z;
      to.applyMatrix4(camera.projectionMatrix);
      [tag.x, tag.y] = [(to.x * screen * camera.aspect) / 2, (-to.y * screen) / 2];
      // A name may lie over the edge of your own ball, not over its middle.
      tag.wide = label ? label.scale.x * scale : (RADIUS * ball.scale.x * scale) / away;
      tag.tall = label ? label.scale.y * scale : tag.wide;
      // A name hangs above its ball.
      if (label) tag.y -= 0.9 * tag.tall;
      tag.rank = look.hidden || away < 0 ? Infinity : look.mine ? -2 : !label || !look.named ? Infinity : look.leads ? -1 : followed ? at.distanceTo(followed.at) : 0;
      tags.push(tag);
    }
    untangle(tags);
    for (const look of looks) { const { label, tag } = balls.get(look.id)!; if (label) label.visible = tag.shown; }
  }

  function drawAim(ball: Look | undefined, aim: Push | null, guide: boolean) {
    arrow.visible = !!ball && !!aim;
    dots.visible = arrow.visible && guide;
    if (!ball || !aim) return;
    const key = [...ball.spot, ...aim, guide].join();
    if (key === aimed) return;
    aimed = key;
    const force = Math.hypot(...aim), ux = aim[0] / force, uz = aim[1] / force, [x, y, z] = ball.spot;
    const at = arrow.geometry.getAttribute('position');
    const long = 0.35 + 1.3 * force;
    for (let i = 0; i <= PARTS + 1; i++) {
      // Two places at the same distance make the shoulders of the point.
      const tip = Math.max(0, i - PARTS), along = 0.2 + (tip ? long : ((long - 0.28) * Math.min(i, PARTS - 1)) / (PARTS - 1));
      const wide = tip ? 0 : i === PARTS ? 0.17 : 0.03 + (0.045 * i) / PARTS, px = x + ux * along, pz = z + uz * along;
      for (const s of [-1, 1]) at.setXYZ(2 * i + (s + 1) / 2, px - uz * wide * s, (height(px, pz) ?? y) + 0.05, pz + ux * wide * s);
    }
    at.needsUpdate = true;
    arrow.material.color.lerpColors(new Color('#ffd23e'), new Color('#ff3d2e'), force);
    if (!guide) return;
    const matrix = new Matrix4();
    dotsAt(stage!.hole, x, z, ux, uz, 0.2 + long).forEach((dot, i) => {
      const size = dot?.size ?? 0;
      dots.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(dot?.x ?? 0, (dot?.y ?? 0) + 0.05, dot?.z ?? 0));
    });
    dots.instanceMatrix.needsUpdate = true;
  }

  // The camera hangs behind `focus`, looks along `turn` and is `far` (0..1) from it.
  const focus = new Vector3();
  let turn = 0, far = 1, jump = true, followed = -1, glides = false;
  /** The part of a long hole that shows from above, null when none did yet. */
  let seen: Hole['box'] | null = null;
  /** What shows from above. A part of a long hole goes along with the ball. */
  function shown(ball: Look | undefined, whole: number, dt: number) {
    const { hole, way } = stage!;
    if (!hole.long) return hole.box;
    seen = glide(seen, hole, way, ball?.spot, whole, dt);
    return (seen ?? hole.box).map((side, i) => mix(side, hole.box[i], whole)) as Hole['box'];
  }
  function drawView(ball: Look | undefined, above: number, whole: number, aiming: boolean, dt: number) {
    if (above < 1) follow(ball, aiming, dt);
    else { turn = 0; jump = true; }
    if (above === 0) { seen = null; return; }
    const [x1, z1, x2, z2] = shown(ball, whole, dt), middle = new Vector3((x1 + x2) / 2, 0, (z1 + z2) / 2), low = camera.position.clone(), look = camera.quaternion.clone();
    camera.rotation.set(-1.08, 0, 0);
    // As close as possible with everything in the picture.
    const up = Math.tan((camera.fov * Math.PI) / 360), back = camera.quaternion.clone().invert();
    let away = 0;
    for (const x of [x1 - 0.4, x2 + 0.4]) for (const z of [z1 - 0.4, z2 + 0.4]) for (const y of [0, 1]) {
      const p = new Vector3(x, y, z).sub(middle).applyQuaternion(back);
      away = Math.max(away, p.z + Math.abs(p.x) / (up * camera.aspect), p.z + Math.abs(p.y) / up);
    }
    camera.position.set(0, 0, away).applyQuaternion(camera.quaternion).add(middle).lerp(low, 1 - above);
    camera.quaternion.slerp(look, 1 - above);
  }
  function follow(ball: Look | undefined, aiming: boolean, dt: number) {
    const { hole } = stage!, tall = camera.aspect < 1;
    if (ball && (jump || !aiming)) {
      const [x, y, z] = ball.spot, dx = hole.cup[0] - x, dz = hole.cup[1] - z, left = hole.long ? togo(hole, ball.spot) : Math.hypot(dx, dz);
      const soon = (speed: number) => (jump ? 1 : 1 - Math.exp(-speed * dt));
      // It lags behind a fast ball, and only turns once that slows down: else it swings around when the ball shoots past the cup.
      const place = new Vector3(x, y, z), behind = focus.distanceTo(place);
      // To the ball of someone else it goes over the field.
      if (ball.id !== followed) [glides, followed] = [!jump, ball.id];
      if (behind < 0.5) glides = false;
      // No ball rolls that fast: it was put back.
      if (behind > 3 && !glides) jump = true;
      // Around a corner it looks along the way, and turns with the ball.
      const target = ahead(hole, x, z, 6), [tx, tz] = target;
      const slow = jump || target !== hole.cup ? 1 : 1 - smooth(0.03, 0.3, behind);
      focus.lerp(place, soon(6));
      if (left > 0.6) { const by = Math.atan2(x - tx, z - tz) - turn; turn += Math.atan2(Math.sin(by), Math.cos(by)) * soon(2.5) * slow; }
      far += (Math.min(1, left / 10) - far) * soon(2);
      jump = false;
    }
    const front = new Vector3(-Math.sin(turn), 0, -Math.cos(turn));
    camera.position.copy(focus).addScaledVector(front, -mix(2.6, tall ? 4.4 : 5, far));
    camera.position.y += mix(2.3, tall ? 3.7 : 3.9, far);
    camera.position.y = Math.max(camera.position.y, (height(camera.position.x, camera.position.z) ?? 0) + 1.2);
    camera.lookAt(focus.clone().addScaledVector(front, mix(0.6, tall ? 3.2 : 4, far)));
  }

  /** The sails turn with the time of the hole. What stands between the camera and the ball becomes see-through. */
  function drawMill({ gate, sails, material, front }: Mill, ball: Look | undefined, t: number, dt: number) {
    sails.rotation.z = sailTurn(gate, t);
    // The tower stands 1.3 deep behind the gate.
    const hides = !!ball && front(camera.position) > -1.5 && front(new Vector3(...ball.spot)) < 0;
    material.opacity += ((hides ? 0.12 * smooth(0.5, 3, front(camera.position)) : 1) - material.opacity) * (1 - Math.exp(-16 * dt));
  }

  // Slower than 22 ms on average over 60 pictures: less sharp first, then no shadows.
  const sharpest = Math.min(devicePixelRatio, 2), RATIOS = [sharpest, ...[1.5, 1].filter((r) => r < sharpest)];
  const shadows = () => quality.level < RATIOS.length, ratio = () => RATIOS[Math.min(quality.level, RATIOS.length - 1)];
  let quality = FULL_QUALITY;
  let count = 0, total = 0, before = 0, waves = 0, request = 0, waited = false;
  /** How high the field is, in pixels. */
  let screen = 1;
  function measure(ms: number) {
    // One long wait is a pause, but on a very slow device every picture takes that long.
    const pause = ms > 100 && !waited;
    waited = ms > 100;
    if (pause) return;
    // The first pictures of a hole are slow on every device.
    if (++count > 0) total += Math.min(ms, 100);
    if (count < 60) return;
    const average = total / 60, next = judge(quality, average, RATIOS.length);
    count = total = 0;
    if (next.level !== quality.level) count = -10; // so are the first ones after a change
    quality = next;
    if (count === 0) return;
    sun.castShadow = shadows();
    size();
  }

  function size() {
    const { clientWidth: wide, clientHeight: tall } = canvas;
    if (!wide || !tall) return;
    screen = tall;
    renderer.setPixelRatio(ratio());
    renderer.setSize(wide, tall, false);
    camera.aspect = wide / tall;
    camera.fov = wide < tall ? 58 : 44;
    camera.updateProjectionMatrix();
  }

  function draw(now: number) {
    request = requestAnimationFrame(draw);
    const ms = now - before;
    before = now;
    if (document.hidden || !stage) return;
    measure(ms);
    try { picture(Math.min(ms, 100) / 1000); } catch (e) {
      console.error(e);
      lost();
    }
  }
  function picture(dt: number) {
    const next = stage && scene.onFrame?.();
    if (!next) return;
    pictures++;
    for (const look of next.balls) drawBall(look, next.above, dt);
    for (const [id, it] of balls) if (it.picture !== pictures) { drop(it); balls.delete(id); }
    const mine = next.balls.find((look) => look.mine), watched = next.balls.find((look) => look.id === next.follow);
    drawAim(mine, next.aim, next.guide);
    drawView(watched, next.above, next.whole, !!next.aim, dt);
    drawNames(next.balls, balls.get(next.follow));
    for (const mill of stage!.mills) drawMill(mill, watched, next.t, dt);
    if (!next.still) waves += dt;
    stage!.water.uniforms.uTime.value = waves;
    stage!.clouds.position.x = 2.5 * Math.sin(waves * 0.05);
    // The flag goes up to let the ball in.
    const [cx, cz] = stage!.hole.cup, low = height(cx, cz) ?? 0, close = !!watched && Math.hypot(watched.spot[0] - cx, watched.spot[2] - cz) < 1.3;
    stage!.pole.position.y += (low + (close ? 3 : 0) - stage!.pole.position.y) * (1 - Math.exp(-5 * dt));
    const cloth = stage!.flag.geometry.getAttribute('position');
    for (let i = 0; i < cloth.count; i++) cloth.setZ(i, 0.2 * cloth.getX(i) * Math.sin(cloth.getX(i) * 6 - waves * 5));
    cloth.needsUpdate = true;
    stage!.flag.geometry.computeVertexNormals();
    renderer.render(world, camera);
  }

  const lost = () => { cancelAnimationFrame(request); onLost(); };
  canvas.addEventListener('webglcontextlost', lost);

  const scene: Scene = {
    onFrame: null,
    show(hole) {
      if (stage) free(stage.group);
      for (const it of balls.values()) drop(it);
      balls.clear();
      const bridges = decks(hole), bare = without(hole, bridges);
      const group = new Group(), { geometry, edges } = grass(bare), near = around(bare, edges), places = islets(hole), { land, trees } = islands(places), stones = rocks(hole, places);
      const add = <M extends Mesh>(mesh: M, shadow: '' | 'casts' | 'catches' | 'both' = '') => {
        mesh.castShadow = shadow === 'casts' || shadow === 'both';
        mesh.receiveShadow = shadow === 'catches' || shadow === 'both';
        group.add(mesh);
        return mesh;
      };
      add(new Mesh(geometry, grassMaterial(hole, crater(hole))), 'both');
      add(new Mesh(bank(near), new MeshLambertMaterial({ vertexColors: true })), 'catches');
      const wood = () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, envMap: shine.texture, envMapIntensity: 0.25 });
      const gates = hole.gates ?? [], tall = gates.map((gate) => flanks(hole, gate)), low = hole.walls.filter((wall) => !tall.flat().includes(wall));
      if (low.length) add(new Mesh(fences(hole, low), wood()), 'both');
      if (bridges.length) add(new Mesh(planks(hole, bridges), wood()), 'both');
      const marks = jumpMarks(hole);
      if (marks) add(new Mesh(marks, wood()), 'catches');
      const matt = () => new MeshLambertMaterial({ vertexColors: true }), bed = flowers(hole), peaks = mountains(hole);
      if (bed) add(new Mesh(bed, matt()), 'catches');
      if (stones.length) add(new Mesh(cliffs(stones), matt()), 'both');
      if (peaks) add(new Mesh(peaks, matt()));
      const mills = gates.map((gate, i): Mill => {
        const [ax, az, bx, bz] = gate.wall, x = (ax + bx) / 2, z = (az + bz) / 2, material = wood();
        // From the start, as a change would need a new shader. Drawn last, so everything shows through it.
        material.transparent = true;
        // Its front looks at the start.
        const across = new Vector3(bz - az, 0, ax - bx).normalize();
        if ((hole.start[0] - x) * across.x + (hole.start[1] - z) * across.z < 0) across.negate();
        const place = new Group(), y = hole.ground(x, z) ?? 0, turning = new Mesh(sails(gate), material);
        place.position.set(x, y, z);
        place.rotation.y = Math.atan2(across.x, across.z);
        turning.position.y = hub(gate);
        turning.castShadow = turning.receiveShadow = true;
        place.add(add(new Mesh(tower(gate), material), 'both'), turning);
        group.add(place);
        if (tall[i].length) place.attach(add(new Mesh(fences(hole, tall[i]), material), 'both'));
        for (const part of place.children) part.renderOrder = 1;
        return { gate, sails: turning, material, front: (at) => (at.x - x) * across.x + (at.z - z) * across.z };
      });
      add(new Mesh(land, new MeshLambertMaterial({ vertexColors: true })), 'catches');
      // Round trees with a hard shadow on themselves look broken.
      add(new Mesh(trees, new MeshLambertMaterial({ vertexColors: true })), 'casts');
      const sea = add(water(near, [...places, ...stones.map(([x, z, r]): Islet => [x, z, r - 0.1])]));
      sea.position.set((hole.box[0] + hole.box[2]) / 2, WATER, (hole.box[1] + hole.box[3]) / 2);
      const fluffy = add(new Mesh(clouds(hole), new MeshLambertMaterial({ vertexColors: true, emissive: '#bcd9f5', emissiveIntensity: 0.55 })));

      const [x, z] = hole.cup, y = hole.ground(x, z) ?? 0;
      add(new Mesh(join([paint(new CylinderGeometry(CUP, CUP, 0.32, 32, 1, true), '#2a3050', x, y - 0.16, z), paint(new CircleGeometry(CUP, 32).rotateX(Math.PI / 2), '#141833', x, y - 0.32, z)]), new MeshBasicMaterial({ vertexColors: true, side: BackSide })));
      const shiny = () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.4, envMap: shine.texture, envMapIntensity: 0.4 });
      add(new Mesh(paint(new TorusGeometry(CUP, 0.022, 10, 48).rotateX(Math.PI / 2), '#ffffff', x, y + 0.004, z), shiny()));
      const pole = add(new Mesh(join([paint(new CylinderGeometry(0.025, 0.025, 2.5, 12), '#ffffff', 0, 0.95, 0), blob(0.06, '#ffc831', 0, 2.22, 0)]), shiny()), 'casts');
      const flag = add(new Mesh(new PlaneGeometry(0.95, 0.6, 12, 1).translate(0.475, 0, 0), new MeshLambertMaterial({ color: '#ff5a3c', emissive: '#ff3d1e', emissiveIntensity: 0.3, side: DoubleSide })), 'casts');
      flag.position.y = 1.86;
      pole.add(flag);
      pole.position.set(x, y, z);
      world.add(group);
      stage = { hole, group, water: sea.material, clouds: fluffy, pole, flag, mills, way: [...steps(hole)] };

      // The shadows cover the hole and a little around it.
      const wide = hole.box[2] - hole.box[0], deep = hole.box[3] - hole.box[1], middle = new Vector3((hole.box[0] + hole.box[2]) / 2, 0, (hole.box[1] + hole.box[3]) / 2);
      const reach = Math.hypot(wide, deep) / 2 + 1.5, eye = sun.shadow.camera;
      sun.target.position.copy(middle);
      sun.position.copy(middle).addScaledVector(SUN, 30);
      // For a long one only what the sun sees of it, with room for a mill, and as sharp as for a short one: a point of 1.1 cm. Larger when that would take more than 1.5 times the memory of a short one.
      const right = new Vector3().crossVectors(UP, SUN).normalize(), top = new Vector3().crossVectors(SUN, right);
      const half = (to: Vector3, room: number) => (hole.long ? (Math.abs(to.x) * wide + Math.abs(to.z) * deep) / 2 + room : reach), [w, h] = [half(right, 1.5), half(top, 3.5)];
      const point = Math.max(0.011, Math.sqrt((4 * w * h) / (1.5 * 2048 ** 2))), points = (half: number) => (hole.long ? Math.floor((2 * half) / point) : 2048);
      [eye.left, eye.right, eye.bottom, eye.top, eye.near, eye.far] = [-w, w, -h, h, 1, 60];
      eye.updateProjectionMatrix();
      sun.shadow.mapSize.set(points(w), points(h));
      jump = true;
      seen = null;
      aimed = '';
      count = -30;
      total = 0;
      quality = { ...FULL_QUALITY, level: quality.level };
      picture(0);
    },
    yaw: () => turn,
    resize() {
      size();
      // A new size empties the canvas.
      picture(0);
    },
    dispose() {
      cancelAnimationFrame(request);
      canvas.removeEventListener('webglcontextlost', lost);
      free(world);
      for (const it of [sphere, round, dark, through, ...[...coats.values()].flatMap((it) => [it, it.map!])]) it.dispose();
      shine.dispose();
      renderer.dispose();
      // A page may have only a few of these, and else it waits for the browser to clean up.
      renderer.forceContextLoss();
    },
  };
  size();
  request = requestAnimationFrame(draw);
  return scene;
}
