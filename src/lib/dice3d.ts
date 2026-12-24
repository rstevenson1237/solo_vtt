// The 3D dice. The result is already decided when this runs: the throw is simulated first, the numbers are then
// painted so that the face that lands up shows it, and only then is the throw played.
import * as THREE from 'three';
import { Random } from 'display-engine/core';
import { loadRapier } from 'display-engine/physics';
import { SIDES, type Part } from './dice';

interface Face { normal: THREE.Vector3; centre: THREE.Vector3; ups: THREE.Vector3[]; corners: THREE.Vector3[]; size: number }
interface Shape { geometry: THREE.BufferGeometry; points: Float32Array; faces: Face[]; corners: THREE.Vector3[] }
interface Body { sides: number; label: (v: number) => string; value: number; count: number; dropped: boolean; colour: string; ink: string; tag: string }

const UNIT = 36; // pixels to one unit: a die is about two units across
const STEP = 1 / 60;

function trapezohedron(): THREE.BufferGeometry {
  const h = 0.1056, belt = [...Array(10).keys()].map((i) => [Math.cos((i * Math.PI) / 5), i % 2 ? -h : h, Math.sin((i * Math.PI) / 5)]);
  const at: number[] = [];
  for (let i = 0; i < 10; i++) {
    const top = i % 2 === 0, pole = [0, top ? 1 : -1, 0], a = belt[i]!, b = belt[(i + 1) % 10]!, c = belt[(i + 2) % 10]!;
    at.push(...(top ? [pole, b, a, pole, c, b] : [pole, a, b, pole, b, c]).flat());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  return g;
}
const MAKE: Record<number, () => THREE.BufferGeometry> = {
  4: () => new THREE.TetrahedronGeometry(1.25), 6: () => new THREE.BoxGeometry(1.4, 1.4, 1.4), 8: () => new THREE.OctahedronGeometry(1.12),
  10: () => trapezohedron().scale(1.08, 1.08, 1.08), 12: () => new THREE.DodecahedronGeometry(1.08), 20: () => new THREE.IcosahedronGeometry(1.14),
};
const shapes = new Map<number, Shape>();

/** Read the flat faces off a solid: triangles that share a normal are one face. */
export function shapeOf(sides: number): Shape {
  const had = shapes.get(sides);
  if (had) return had;
  const made = MAKE[sides]!(), g = made.index ? made.toNonIndexed() : made, p = g.getAttribute('position');
  const faces: Face[] = [], corners: THREE.Vector3[] = [];
  const put = (list: THREE.Vector3[], v: THREE.Vector3) => { if (!list.some((o) => o.distanceTo(v) < 1e-3)) list.push(v); };
  for (let i = 0; i < p.count; i += 3) {
    const t = [0, 1, 2].map((n) => new THREE.Vector3().fromBufferAttribute(p, i + n));
    const normal = t[1]!.clone().sub(t[0]!).cross(t[2]!.clone().sub(t[0]!)).normalize();
    let f = faces.find((x) => x.normal.dot(normal) > 0.999);
    if (!f) faces.push((f = { normal, centre: new THREE.Vector3(), ups: [], corners: [], size: 1 }));
    for (const v of t) { put(f.corners, v); put(corners, v); }
  }
  for (const f of faces) {
    for (const v of f.corners) f.centre.addScaledVector(v, 1 / f.corners.length);
    const far = f.corners.map((v) => v.clone().sub(f.centre)), towards = (v: THREE.Vector3) => v.clone().normalize();
    // Which way up a number may stand: to the corners, to the edges of a cube, to the pole of a d10.
    f.ups = sides === 6 ? far.flatMap((a, i) => far.slice(i + 1).map((b) => a.clone().add(b)).filter((m) => m.length() > 0.1)).map(towards)
      : sides === 10 ? [towards(far.reduce((a, b) => (a.length() > b.length() ? a : b)))] : far.map(towards);
    f.size = sides === 6 ? 0.95 : sides === 20 ? 0.62 : sides === 12 ? 0.8 : sides === 10 ? 0.66 : sides === 8 ? 0.8 : 0.5;
  }
  g.computeVertexNormals();
  const s = { geometry: g, points: new Float32Array(corners.flatMap((v) => v.toArray())), faces, corners };
  shapes.set(sides, s);
  return s;
}

/** Which face (or, for a d4, which corner) is on top once a die has come to rest, and how squarely it lies. */
export function topOf(shape: Shape, sides: number, q: THREE.Quaternion): { index: number; flat: number } {
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q.clone().invert());
  const dirs = sides === 4 ? shape.corners.map((v) => v.clone().normalize()) : shape.faces.map((f) => f.normal);
  let index = 0, flat = -2;
  dirs.forEach((d, i) => { const n = d.dot(up); if (n > flat) { flat = n; index = i; } });
  return { index, flat };
}

/** What stands on each face or corner, with the wanted value on top and the rest shared out behind it. */
export function valuesFor(count: number, top: number, value: number): number[] {
  const rest = [...Array(count).keys()].map((n) => n + 1).filter((n) => n !== value);
  return [...Array(count).keys()].map((i) => (i === top ? value : rest.pop()!));
}

/** White or near black, whichever reads on this colour. */
function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150 ? '#16232e' : '#ffffff';
}
function bodies(parts: Part[], colour: string, ink: string): Body[] {
  return parts.flatMap((p) => p.dice.filter((d) => SIDES.includes(d.sides)).flatMap((d): Body[] => {
    const own = { dropped: d.dropped, colour: d.dropped ? '#8b929a' : p.colour ?? colour, ink: p.colour && !d.dropped ? inkOn(p.colour) : ink, tag: p.tag ?? '' };
    if (d.sides !== 100) return [{ sides: d.sides, label: String, value: d.value, count: d.sides, ...own }];
    // A d100 is two d10s. Face n stands for n-1, so 100 reads 00 and 0.
    const v = d.value % 100;
    return [{ sides: 10, label: (n) => `${n - 1}0`, value: Math.floor(v / 10) + 1, count: 10, ...own }, { sides: 10, label: (n) => String(n - 1), value: (v % 10) + 1, count: 10, ...own }];
  }));
}
/** More dice than this will not lie flat side by side on a small screen; the result card still shows them all. */
const MOST = 40;

export async function diceBox() {
  const R = await loadRapier();
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.testid = 'dice3d';
  Object.assign(canvas.style, { position: 'absolute', inset: '0', pointerEvents: 'none', zIndex: '21', transition: 'opacity .35s', opacity: '0' });
  // Letters beside the dice when several people roll at once.
  const tags = document.createElement('div');
  tags.setAttribute('aria-hidden', 'true');
  Object.assign(tags.style, { position: 'absolute', inset: '0', pointerEvents: 'none', zIndex: '22', transition: 'opacity .35s', opacity: '0' });
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 1, 200);
  const sun = new THREE.DirectionalLight('#ffffff', 2.6);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: 0.3 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a94a0', 1.9), sun, ground);
  let run = 0, live: THREE.Object3D[] = [], textures: THREE.Texture[] = [];

  function clear() {
    for (const o of live) scene.remove(o);
    for (const o of live) o.traverse((m) => { if (m instanceof THREE.Mesh) { (m.material as THREE.Material).dispose(); if (m.userData.own) m.geometry.dispose(); } });
    for (const t of textures) t.dispose();
    live = []; textures = []; tags.replaceChildren();
  }
  function label(text: string, colour: string): THREE.Texture {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d')!;
    x.fillStyle = colour; x.font = `600 ${text.length > 1 ? 84 : 104}px Jost, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(text, 64, 70);
    if (text === '6' || text === '9') x.fillRect(42, 114, 44, 8);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; textures.push(t);
    return t;
  }
  function decal(at: THREE.Vector3, normal: THREE.Vector3, up: THREE.Vector3, size: number, map: THREE.Texture): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.userData.own = true;
    const y = up.clone().addScaledVector(normal, -up.dot(normal)).normalize(), x = y.clone().cross(normal);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, normal));
    m.position.copy(at).addScaledVector(normal, 0.012);
    return m;
  }

  /** Throw until every die lies flat. A few tries are enough; a die left leaning on another is thrown again. */
  function simulate(list: Body[], rnd: Random, w: number, h: number) {
    let best: { frames: Float32Array[]; flat: number } | null = null;
    const began = performance.now();
    for (let tries = 0; tries < 10 && (!best || performance.now() - began < 500); tries++) {
      const world = new R.World({ x: 0, y: -70, z: 0 });
      world.timestep = STEP;
      const wall = (hx: number, hy: number, hz: number, x: number, y: number, z: number) => world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRestitution(0.4).setFriction(0.7));
      wall(60, 1, 60, 0, -1, 0);
      const x = Math.min(w / 2 - 0.6, 9), z0 = -h / 2 + 2.6, z1 = h / 2 - 5; // clear of the bars at the top and bottom
      wall(1, 40, 60, -x - 1, 0, 0); wall(1, 40, 60, x + 1, 0, 0); wall(60, 40, 1, 0, 0, z0 - 1); wall(60, 40, 1, 0, 0, z1 + 1);
      const rolls = list.map((b, i) => {
        const n = Math.max(1, Math.floor((x * 2 - 1.5) / 2.4)), row = Math.floor(i / n), inRow = Math.min(n, list.length - row * n);
        const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(((i % n) - (inRow - 1) / 2) * 2.4, 2.5 + row * 2.4, z1 - 1.3).setLinvel(rnd.range(-7, 7), rnd.range(-2, 5), -rnd.range(14, 24)).setAngvel({ x: rnd.range(-22, 22), y: rnd.range(-10, 10), z: rnd.range(-22, 22) }).setAngularDamping(0.5).setLinearDamping(0.25).setCcdEnabled(true));
        const shape = R.ColliderDesc.convexHull(shapeOf(b.sides).points)!;
        world.createCollider(shape.setRestitution(0.32).setFriction(0.55).setDensity(1), body);
        return body;
      });
      const frames: Float32Array[] = [];
      let quiet = 0;
      for (let i = 0; i < 260 && quiet < 8; i++) {
        world.step();
        const f = new Float32Array(rolls.length * 7);
        let still = true;
        rolls.forEach((b, n) => {
          const t = b.translation(), q = b.rotation(), v = b.linvel(), a = b.angvel();
          f.set([t.x, t.y, t.z, q.x, q.y, q.z, q.w], n * 7);
          if (Math.hypot(v.x, v.y, v.z) > 0.12 || Math.hypot(a.x, a.y, a.z) > 0.12) still = false;
        });
        frames.push(f); quiet = still ? quiet + 1 : 0;
      }
      world.free();
      const last = frames[frames.length - 1]!, flat = Math.min(...list.map((b, n) => topOf(shapeOf(b.sides), b.sides, new THREE.Quaternion().fromArray(last, n * 7 + 3)).flat));
      if (!best || flat > best.flat) best = { frames, flat };
      if (flat > 0.995) break;
    }
    return best!.frames;
  }

  /** Throws every part's dice together. Resolves once they lie still. */
  async function throwDice(parts: Part[], colour: string, ink: string): Promise<void> {
    const list = bodies(parts, colour, ink);
    if (!list.length || list.length > MOST) return;
    const mine = ++run, stage = document.querySelector<HTMLElement>('.stage');
    if (!stage) return;
    if (canvas.parentElement !== stage) stage.append(canvas, tags);
    clear();
    const w = stage.clientWidth, h = stage.clientHeight, uw = w / UNIT, uh = h / UNIT;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setSize(w, h);
    camera.aspect = w / h; const up = uh / 2 / Math.tan((15 * Math.PI) / 180);
    camera.position.set(0, up, 0.001); camera.lookAt(0, 0, 0); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    sun.position.set(-8, 22, -8);
    Object.assign(sun.shadow.camera, { left: -uw / 2 - 4, right: uw / 2 + 4, top: uh / 2 + 4, bottom: -uh / 2 - 4, near: 1, far: 70 }); sun.shadow.camera.updateProjectionMatrix();
    const frames = simulate(list, new Random(crypto.getRandomValues(new Uint32Array(1))[0]!), uw, uh), last = frames[frames.length - 1]!;
    const meshes = list.map((b, n) => {
      const shape = shapeOf(b.sides), q = new THREE.Quaternion().fromArray(last, n * 7 + 3), top = topOf(shape, b.sides, q).index;
      const mesh = new THREE.Mesh(shape.geometry, new THREE.MeshStandardMaterial({ color: b.colour, roughness: 0.42, flatShading: true }));
      mesh.castShadow = true; mesh.receiveShadow = false;
      const values = valuesFor(b.sides === 4 ? 4 : shape.faces.length, top, b.value);
      const north = new THREE.Vector3(0, 0, -1).applyQuaternion(q.clone().invert());
      if (b.sides === 4) for (const f of shape.faces) for (const c of f.corners) {
        const i = shape.corners.findIndex((v) => v.distanceTo(c) < 1e-3), dir = c.clone().sub(f.centre);
        mesh.add(decal(f.centre.clone().addScaledVector(dir, 0.48), f.normal, dir, f.size, label(String(values[i]), b.ink)));
      } else shape.faces.forEach((f, i) => {
        const stand = i === top ? f.ups.reduce((a, c) => (c.dot(north) > a.dot(north) ? c : a)) : f.ups[0]!;
        mesh.add(decal(f.centre, f.normal, stand, f.size, label(b.label(values[i]!), b.ink)));
      });
      scene.add(mesh); live.push(mesh);
      return mesh;
    });
    canvas.style.opacity = '1'; tags.style.opacity = '0';
    list.forEach((b, n) => {
      if (!b.tag) return;
      const p = new THREE.Vector3().fromArray(last, n * 7).project(camera), t = document.createElement('span');
      t.textContent = b.tag;
      Object.assign(t.style, { position: 'absolute', left: `${((p.x + 1) / 2) * w}px`, top: `${((1 - p.y) / 2) * h + 32}px`, transform: 'translateX(-50%)', padding: '0 7px', borderRadius: '9px', background: '#16232e', color: '#ffffff', fontSize: '13px', fontWeight: '600', lineHeight: '18px', whiteSpace: 'nowrap' });
      tags.append(t);
    });
    const t0 = performance.now();
    await new Promise<void>((done) => {
      const draw = (now: number) => {
        if (mine !== run) { done(); return; }
        const i = Math.min(frames.length - 1, Math.max(0, Math.floor((now - t0) / 1000 / STEP))), f = frames[i]!;
        meshes.forEach((m, n) => { m.position.fromArray(f, n * 7); m.quaternion.fromArray(f, n * 7 + 3); });
        renderer.render(scene, camera);
        if (i < frames.length - 1) requestAnimationFrame(draw); else done();
      };
      requestAnimationFrame(draw);
    });
    if (mine !== run) return;
    tags.style.opacity = '1';
    setTimeout(() => { if (mine === run) { canvas.style.opacity = tags.style.opacity = '0'; setTimeout(() => { if (mine === run) clear(); }, 400); } }, 2600);
  }
  return { throwDice };
}
