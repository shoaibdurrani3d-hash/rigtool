// 3D models in the scene (Phase 10C): glTF / GLB objects drawn with three.js through the scene's own camera
// (same position, direction, lens) and lit by the scene's lights, then laid into the frame at their depth like
// any other object. Loaded only when a project has a model (three.js is big).
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Projector, V3 } from "./camera";
import type { LightRig } from "./lighting";

const cache = new Map<string, { obj: THREE.Object3D; inner: THREE.Object3D; base: THREE.Vector3; size: number; ground: Map<string, number> } | "loading" | "failed">();
const waiting = new Set<() => void>();
export function onModelLoaded(f: () => void) { waiting.add(f); return () => { waiting.delete(f); }; }

const bytesOf = (src: string): ArrayBuffer => { const b = atob(src.slice(src.indexOf(",") + 1)); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
export function loadModel(src: string): Promise<void> {
  if (cache.has(src)) return Promise.resolve();
  cache.set(src, "loading");
  return new Promise((res) => {
    const done = (obj: THREE.Object3D | null) => {
      if (!obj) { cache.set(src, "failed"); res(); return; }
      const box = new THREE.Box3().setFromObject(obj), sz = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      // stand it on its base, centred: the object's origin is the middle of its footprint
      const base = new THREE.Vector3(c.x, box.min.y, c.z);
      obj.position.copy(base).negate();
      obj.traverse((q) => { const M = q as THREE.Mesh; if (M.isMesh) { M.castShadow = true; M.receiveShadow = true; } });
      const g = new THREE.Group(); g.add(obj);
      cache.set(src, { obj: g, inner: obj, base, size: Math.max(sz.x, sz.y, sz.z) || 1, ground: new Map() });
      res(); for (const f of waiting) f();
    };
    try {
      const L = new GLTFLoader();
      if (src.startsWith("data:")) L.parse(bytesOf(src), "", (g) => done(g.scene), () => done(null));
      else L.load(src, (g) => done(g.scene), undefined, () => done(null));
    } catch { done(null); }
  });
}
export const modelReady = (src: string) => { const q = cache.get(src); return !!q && q !== "loading"; };
// the ground height of a model at (x, z) in its own units: the top of the widest mesh under that point (the terrain,
// not a tree or a cloud above it)
export function groundAt(src: string, x: number, z: number): number | null {
  const m = cache.get(src);
  if (!m || m === "loading" || m === "failed") return null;
  const key = x + "," + z, had = m.ground.get(key);
  if (had !== undefined) return had;
  const sav = m.inner.position.clone(); m.inner.position.set(0, 0, 0); m.inner.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(x, 1e5, z), new THREE.Vector3(0, -1, 0));
  const hits = ray.intersectObject(m.inner, true);
  m.inner.position.copy(sav); m.inner.updateMatrixWorld(true);
  const span = (o: THREE.Object3D) => { const b = new THREE.Box3().setFromObject(o), s = b.getSize(new THREE.Vector3()); return s.x * s.z; };
  let best: number | null = null, wide = 0;
  for (const h of hits) { const w = span(h.object); if (w > wide * 1.01 || (Math.abs(w - wide) <= wide * 0.01 && best !== null && h.point.y > best)) { wide = w; best = h.point.y; } }
  m.ground.set(key, best ?? 0);
  return best ?? 0;
}

let renderer: THREE.WebGLRenderer | null = null;
// one render of a set per frame: its picture and depth; the cover passes in front of characters reuse them
let FRAME = 0;
export const newFrame = () => { FRAME++; };
let shot: { frame: number; key: string; rt: THREE.WebGLRenderTarget; canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; near: number; far: number } | null = null;
let quad: { scene: THREE.Scene; cam: THREE.OrthographicCamera; mat: THREE.ShaderMaterial } | null = null;
// the set's pixels nearer the camera than `cut` (view distance), from the frame's picture and depth
function coverPass(ctx: CanvasRenderingContext2D, cut: number, cw: number, ch: number) {
  if (!renderer || !shot) return;
  if (!quad) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { tColor: { value: null }, tDepth: { value: null }, near: { value: 1 }, far: { value: 1000 }, cut: { value: 0 } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: `uniform sampler2D tColor; uniform sampler2D tDepth; uniform float near; uniform float far; uniform float cut; varying vec2 vUv;
        void main() { float d = texture2D(tDepth, vUv).x; if (d >= 1.0) discard; float z = (near * far) / (far - d * (far - near));
          if (z >= cut) discard; vec4 c = texture2D(tColor, vec2(vUv.x, 1.0 - vUv.y)); gl_FragColor = vec4(c.rgb * c.a, c.a); }`,
      depthTest: false, depthWrite: false, blending: THREE.NoBlending, transparent: true,
    });
    const sc = new THREE.Scene(); sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
    quad = { scene: sc, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), mat };
  }
  const u = quad.mat.uniforms; u.tColor.value = shot.tex; u.tDepth.value = shot.rt.depthTexture; u.near.value = shot.near; u.far.value = shot.far; u.cut.value = cut;
  const se = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false;
  renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(quad.scene, quad.cam);
  renderer.shadowMap.enabled = se;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(renderer.domElement, 0, 0); ctx.restore();
}
const toThree = (p: V3) => new THREE.Vector3(p[0], -p[1], -p[2]);       // world: x right, y down, z away -> three: y up, z toward the viewer
const col = (c: string) => new THREE.Color(c || "#ffffff");

// draw one model at a world position (its base), turned (degrees about the vertical, then tilt), sized to `size` world px
export function drawModel(ctx: CanvasRenderingContext2D, src: string, at: V3, size: number, rot: { yaw: number; pitch: number; roll: number }, cam: Projector, W: number, H: number, rig: LightRig | null, anchor?: { x: number; z: number; y?: number }, shadows = false, clear = 0, far?: number, targets: V3[] = [], piece?: { n: number; seed: number; i: number }): boolean {
  const m = cache.get(src);
  if (!m) { void loadModel(src); return false; }
  if (m === "loading" || m === "failed") return false;
  const cw = ctx.canvas.width, ch = ctx.canvas.height;
  if (!renderer) { renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); renderer.setClearColor(0x000000, 0); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.shadowMap.type = THREE.PCFSoftShadowMap; }
  renderer.shadowMap.enabled = shadows;
  if (renderer.domElement.width !== cw || renderer.domElement.height !== ch) renderer.setSize(cw, ch, false);
  const scene = new THREE.Scene();
  // the scene's camera: vertical field of view from the focal length, the same up vector (roll included)
  const fovV = (2 * Math.atan(H / 2 / cam.focal) * 180) / Math.PI;
  // near / far fitted to the model (depth precision for the per-pixel cover pass)
  const reachFar = Math.hypot(cam.pos[0] - at[0], cam.pos[1] - at[1], cam.pos[2] - at[2]) + size * 1.6;
  const C = new THREE.PerspectiveCamera(fovV, W / H, 2, Math.max(1000, reachFar));
  // a cover pass (the parts nearer than a character): from this frame's picture and depth, no new render
  const key = src + "|" + at.join(",") + "|" + size + "|" + cw + "x" + ch;
  if (far !== undefined && shot && shot.frame === FRAME && shot.key === key) { coverPass(ctx, far, cw, ch); return true; }
  C.position.copy(toThree(cam.pos));
  C.up.copy(toThree([-cam.down[0], -cam.down[1], -cam.down[2]]));
  C.lookAt(toThree([cam.pos[0] + cam.forward[0], cam.pos[1] + cam.forward[1], cam.pos[2] + cam.forward[2]]));
  if (cam.cx !== undefined && cam.cy !== undefined && (Math.abs(cam.cx - W / 2) > 0.5 || Math.abs(cam.cy - H / 2) > 0.5)) C.setViewOffset(W, H, W / 2 - cam.cx, H / 2 - cam.cy, W, H);
  // light: the scene's key (sun) and lamps, plus its ambient level
  scene.add(new THREE.AmbientLight(rig ? col(rig.tint) : 0xffffff, rig ? 0.55 + rig.ambient * 0.5 : 1.1));
  const k = size / m.size;
  const sun = rig?.key ? new THREE.DirectionalLight(col(rig.key.color), 1.6 * rig.key.strength) : new THREE.DirectionalLight(0xffffff, 1.2);
  const dir = rig?.key ? toThree(rig.key.dir).normalize() : new THREE.Vector3(0.3, 0.8, 0.6).normalize();
  if (dir.y < 0.15) dir.y = 0.15;
  sun.position.copy(toThree(at)).add(dir.clone().multiplyScalar(size)); sun.target.position.copy(toThree(at)); scene.add(sun, sun.target);
  if (shadows) { sun.castShadow = true; const r = size * 0.75; Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: size * 3 }); sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = size * 0.0006; sun.shadow.camera.updateProjectionMatrix(); }
  for (const p of rig?.points || []) { const L = new THREE.PointLight(col(p.color), 2.5 * p.strength, p.radius * 3, 1); L.position.copy(toThree(p.pos)); scene.add(L); }
  // a piece of a broken model: its own middle sits at `at` (it turns about it)
  const pg = piece ? (fracture(src, piece.n, piece.seed), pieceGroup(src, piece.n, piece.seed, piece.i)) : null;
  if (piece && !pg) return false;
  const g = pg || m.obj;
  g.position.copy(toThree(at));
  g.scale.setScalar(k);
  // the anchor (a point in the model's own units) sits at `at`; otherwise the middle of its base
  if (!pg) { if (anchor) { const gy = anchor.y ?? groundAt(src, anchor.x, anchor.z) ?? 0; m.inner.position.set(-anchor.x, -gy, -anchor.z); } else m.inner.position.copy(m.base).negate(); }
  g.rotation.set((rot.pitch * Math.PI) / 180, (rot.yaw * Math.PI) / 180, (rot.roll * Math.PI) / 180, "YXZ");
  scene.add(g);
  // a set: anything between the camera and the subject (a tree right in front of the lens) steps out of the way,
  // like a film crew moving foliage; the ground (the widest mesh) always stays
  const hidden: THREE.Object3D[] = [];
  if (clear > 0 || targets.length) {
    g.updateMatrixWorld(true);
    const eye = C.position, reach = clear, B = new THREE.Box3();
    // lines from the camera to the characters: foreground things on them (in the near part of the line) step aside
    const segs = targets.map((q) => { const e = toThree(q); return { e, d: e.clone().sub(eye) }; });
    const blocks = (b: THREE.Box3) => segs.some(({ d }) => {
      let t0 = 0, t1 = 0.45;                                   // only the near 45 % of the way
      for (const ax of ["x", "y", "z"] as const) {
        const o = eye[ax], dd = d[ax], lo = b.min[ax], hi = b.max[ax];
        if (Math.abs(dd) < 1e-9) { if (o < lo || o > hi) return false; continue; }
        let a = (lo - o) / dd, c = (hi - o) / dd; if (a > c) [a, c] = [c, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) return false;
      }
      return true;
    });
    let wide: THREE.Object3D | null = null, ws = 0;
    // near the camera and filling a big part of the frame (a trunk right in front of the lens)
    const nearest = segs.length ? Math.min(...segs.map((q) => q.d.length())) : 0;
    C.updateMatrixWorld(true);
    const fills = (b: THREE.Box3) => {
      if (b.distanceToPoint(eye) > nearest * 0.5) return false;
      let x0 = 1, x1 = -1, y0 = 1, y1 = -1, behind = 0;
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
        const v = new THREE.Vector3(x, y, z).project(C); if (v.z > 1) { behind++; continue; }
        x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
      }
      if (behind === 8) return false;
      const w2 = Math.max(0, Math.min(1, x1) - Math.max(-1, x0)), h2 = Math.max(0, Math.min(1, y1) - Math.max(-1, y0));
      return (w2 * h2) / 4 > 0.12;
    };
    m.inner.traverse((q) => { if ((q as THREE.Mesh).isMesh) { B.setFromObject(q); const s = B.getSize(new THREE.Vector3()); if (s.x * s.z > ws) { ws = s.x * s.z; wide = q; } } });
    m.inner.traverse((q) => { if (!(q as THREE.Mesh).isMesh || q === wide || !q.visible) return; B.setFromObject(q); if ((reach > 0 && B.distanceToPoint(eye) < reach) || (segs.length && (blocks(B) || fills(B)))) { q.visible = false; hidden.push(q); } });
  }
  renderer.render(scene, C);
  // keep this frame's picture and its depth (for the cover passes in front of characters)
  if (shadows) {
    if (!shot || shot.rt.width !== cw || shot.rt.height !== ch) {
      shot?.rt.dispose();
      const dt = new THREE.DepthTexture(cw, ch); dt.type = THREE.FloatType;
      const cv = document.createElement("canvas"); cv.width = cw; cv.height = ch;
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.NoColorSpace; tex.flipY = false; tex.minFilter = THREE.NearestFilter; tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false;
      shot = { frame: -1, key: "", rt: new THREE.WebGLRenderTarget(cw, ch, { depthTexture: dt, depthBuffer: true }), canvas: cv, tex, near: 2, far: 1000 };
    }
    const cx2 = shot.canvas.getContext("2d")!; cx2.clearRect(0, 0, cw, ch); cx2.drawImage(renderer.domElement, 0, 0);
    shot.tex.needsUpdate = true;
    const au = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(shot.rt); renderer.render(scene, C); renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = au;
    Object.assign(shot, { frame: FRAME, key, near: C.near, far: C.far });
  }
  for (const q of hidden) q.visible = true;
  scene.remove(g);
  if (far !== undefined && shot && shot.frame === FRAME && shot.key === key) { coverPass(ctx, far, cw, ch); return true; }
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(renderer.domElement, 0, 0); ctx.restore();
  return true;
}

// collision boxes of a model in its own units (10D): every mesh's box, the widest (the ground of a set) left out
// when asked, and the whole model's box
export function meshBoxes(src: string, skipGround = true): { boxes: { min: [number, number, number]; max: [number, number, number] }[]; all: { min: [number, number, number]; max: [number, number, number] } } | null {
  const m = cache.get(src);
  if (!m || m === "loading" || m === "failed") return null;
  const sav = m.inner.position.clone(); m.inner.position.set(0, 0, 0); m.inner.updateMatrixWorld(true);
  const list: { o: THREE.Object3D; b: THREE.Box3 }[] = [];
  m.inner.traverse((q) => { if ((q as THREE.Mesh).isMesh) list.push({ o: q, b: new THREE.Box3().setFromObject(q) }); });
  const all = new THREE.Box3().setFromObject(m.inner);
  m.inner.position.copy(sav); m.inner.updateMatrixWorld(true);
  let wide = -1, ws = 0;
  list.forEach((q, i) => { const s = q.b.getSize(new THREE.Vector3()); if (s.x * s.z > ws) { ws = s.x * s.z; wide = i; } });
  const v = (p: THREE.Vector3): [number, number, number] => [p.x, p.y, p.z];
  return { boxes: list.filter((_, i) => !(skipGround && i === wide)).map((q) => ({ min: v(q.b.min), max: v(q.b.max) })), all: { min: v(all.min), max: v(all.max) } };
}
export const modelUnits = (src: string) => { const m = cache.get(src); return m && m !== "loading" && m !== "failed" ? { size: m.size, base: [m.base.x, m.base.y, m.base.z] as [number, number, number] } : null; };

// ---------------------------------------------------------------- fracture (10E)
// a model cut into pieces: every triangle goes to the nearest of n points scattered through it (cells of a 3D
// Voronoi), so the pieces are the model's own surface; each piece turns about its own middle. The insides are open
// (seen from inside, faces draw both sides).
const pieceCache = new Map<string, { groups: THREE.Group[]; centers: [number, number, number][]; sizes: number[] }>();
export function fracture(src: string, n: number, seed: number): { centers: [number, number, number][]; sizes: number[] } | null {
  const k = src + "#" + n + "#" + seed;
  const had = pieceCache.get(k); if (had) return { centers: had.centers, sizes: had.sizes };
  const m = cache.get(src);
  if (!m || m === "loading" || m === "failed") return null;
  let sd = seed * 9301 + 49297;
  const rnd = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
  const sav = m.inner.position.clone(); m.inner.position.set(0, 0, 0); m.inner.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(m.inner), sz = box.getSize(new THREE.Vector3());
  const seeds = Array.from({ length: n }, () => new THREE.Vector3(box.min.x + sz.x * (0.1 + 0.8 * rnd()), box.min.y + sz.y * (0.1 + 0.8 * rnd()), box.min.z + sz.z * (0.1 + 0.8 * rnd())));
  const tris: { pos: number[]; nor: number[]; mat: THREE.Material }[][] = seeds.map(() => []);
  m.inner.traverse((q) => {
    const M = q as THREE.Mesh; if (!M.isMesh) return;
    const geo = M.geometry.index ? M.geometry.toNonIndexed() : M.geometry, pa = geo.getAttribute("position"), na = geo.getAttribute("normal");
    const mat = Array.isArray(M.material) ? M.material[0] : M.material;
    const nm = new THREE.Matrix3().getNormalMatrix(M.matrixWorld), v = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i + 2 < pa.count; i += 3) {
      const P: number[] = [], Nn: number[] = []; c.set(0, 0, 0);
      for (let j = 0; j < 3; j++) {
        v.fromBufferAttribute(pa, i + j).applyMatrix4(M.matrixWorld); P.push(v.x, v.y, v.z); c.add(v);
        if (na) { v.fromBufferAttribute(na, i + j).applyMatrix3(nm).normalize(); Nn.push(v.x, v.y, v.z); }
      }
      c.multiplyScalar(1 / 3);
      let best = 0, bd = Infinity; seeds.forEach((s, si) => { const d = s.distanceToSquared(c); if (d < bd) { bd = d; best = si; } });
      let bucket = tris[best].find((q2) => q2.mat === mat); if (!bucket) { bucket = { pos: [], nor: [], mat }; tris[best].push(bucket); }
      bucket.pos.push(...P); bucket.nor.push(...Nn);
    }
  });
  m.inner.position.copy(sav); m.inner.updateMatrixWorld(true);
  const groups: THREE.Group[] = [], centers: [number, number, number][] = [], sizes: number[] = [];
  for (const parts of tris) {
    if (!parts.length) continue;
    const g = new THREE.Group(), inner = new THREE.Group(), bb = new THREE.Box3();
    for (const b of parts) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
      if (b.nor.length === b.pos.length) geo.setAttribute("normal", new THREE.Float32BufferAttribute(b.nor, 3)); else geo.computeVertexNormals();
      const mat = b.mat.clone(); mat.side = THREE.DoubleSide;
      const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; inner.add(mesh);
      geo.computeBoundingBox(); bb.union(geo.boundingBox!);
    }
    const cc = bb.getCenter(new THREE.Vector3()), s3 = bb.getSize(new THREE.Vector3());
    inner.position.copy(cc).negate(); g.add(inner);
    groups.push(g);
    // the piece's middle relative to the model's base point (what the renderer stands at the object's x / y / z)
    centers.push([cc.x - m.base.x, cc.y - m.base.y, cc.z - m.base.z]); sizes.push(Math.max(s3.x, s3.y, s3.z));
  }
  pieceCache.set(k, { groups, centers, sizes });
  return { centers, sizes };
}
export const pieceGroup = (src: string, n: number, seed: number, i: number) => pieceCache.get(src + "#" + n + "#" + seed)?.groups[i] || null;

// ---- the world map (top view of a set, the surface under the mouse) ----
// the set placed in the world exactly as drawModel places it (three.js coordinates)
function placed(src: string, at: V3, size: number, rot: { yaw: number; pitch: number; roll: number }, anchor?: { x: number; z: number; y?: number }) {
  const m = cache.get(src);
  if (!m || m === "loading" || m === "failed") return null;
  const g = m.obj;
  g.position.copy(toThree(at)); g.scale.setScalar(size / m.size);
  if (anchor) { const gy = anchor.y ?? groundAt(src, anchor.x, anchor.z) ?? 0; m.inner.position.set(-anchor.x, -gy, -anchor.z); } else m.inner.position.copy(m.base).negate();
  g.rotation.set((rot.pitch * Math.PI) / 180, (rot.yaw * Math.PI) / 180, (rot.roll * Math.PI) / 180, "YXZ");
  g.updateMatrixWorld(true);
  return g;
}
// things floating high over the set (clouds, birds, a sky dome's lid): their lowest point is well above the ground
const lowOf = new WeakMap<THREE.Object3D, number>();
let aloftMemo: { key: string; out: THREE.Object3D[] } | null = null;
function aloft(g: THREE.Object3D): THREE.Object3D[] {
  const key = g.uuid + g.matrixWorld.elements.map((v) => v.toFixed(3)).join(",");
  if (aloftMemo?.key === key) return aloftMemo.out;
  const all = new THREE.Box3().setFromObject(g), cut = all.min.y + (all.max.y - all.min.y) * 0.4, out: THREE.Object3D[] = [];
  g.traverse((q) => { if (!(q as THREE.Mesh).isMesh) return; const lo = new THREE.Box3().setFromObject(q).min.y; lowOf.set(q, lo); if (lo > cut) out.push(q); });
  aloftMemo = { key, out };
  return out;
}
let mapRenderer: THREE.WebGLRenderer | null = null;
const tops = new Map<string, { img: HTMLCanvasElement; x0: number; x1: number; z0: number; z1: number }>();
// the set seen straight from above (world x right, farther z up), for the map; cached per placement
export function topView(src: string, at: V3, size: number, rot: { yaw: number; pitch: number; roll: number }, anchor?: { x: number; z: number; y?: number }, px = 1024): { img: HTMLCanvasElement; x0: number; x1: number; z0: number; z1: number } | null {
  const key = [src.length, src.slice(-40), at.map(Math.round).join(","), Math.round(size), rot.yaw, rot.pitch, rot.roll, anchor ? [anchor.x, anchor.z, anchor.y].join(",") : "", px].join("|");
  const had = tops.get(key); if (had) return had;
  const g = placed(src, at, size, rot, anchor); if (!g) return null;
  const box = new THREE.Box3().setFromObject(g);
  const x0 = box.min.x, x1 = box.max.x, z0 = -box.max.z, z1 = -box.min.z;      // world z = -three z
  const ww = Math.max(1, x1 - x0), wd = Math.max(1, z1 - z0), iw = Math.round(ww >= wd ? px : (px * ww) / wd), ih = Math.round(wd >= ww ? px : (px * wd) / ww);
  try {
    if (!mapRenderer) { mapRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); mapRenderer.setClearColor(0x000000, 0); mapRenderer.outputColorSpace = THREE.SRGBColorSpace; }
    mapRenderer.setSize(iw, ih, false);
    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(box.getCenter(new THREE.Vector3()).x + ww * 0.3, box.max.y + ww, box.getCenter(new THREE.Vector3()).z + wd * 0.4); scene.add(sun);
    // looking straight down; screen up = three -z (world farther)
    const C = new THREE.OrthographicCamera(x0, x1, -box.min.z, -box.max.z, 0.1, (box.max.y - box.min.y) + 1000);
    C.position.set(0, box.max.y + 500, 0); C.up.set(0, 0, -1); C.lookAt(0, box.min.y - 1, 0); C.updateProjectionMatrix();
    // (view space: x0..x1 right; up = -(three z), so the top is three z = box.min.z, the farthest world z)
    scene.add(g);
    const sky = aloft(g); sky.forEach((q) => { q.visible = false; });
    mapRenderer.render(scene, C);
    sky.forEach((q) => { q.visible = true; });
    scene.remove(g);
    const img = document.createElement("canvas"); img.width = iw; img.height = ih;
    img.getContext("2d")!.drawImage(mapRenderer.domElement, 0, 0);
    const out = { img, x0, x1, z0, z1 };
    if (tops.size > 6) tops.clear();
    tops.set(key, out);
    return out;
  } catch { return null; }
}
const spans = new WeakMap<THREE.Object3D, number>();
// the surface of the set under a world point (x, z): its height (world y, down = +) and its normal (world), the
// terrain (a hill, a rock) rather than a tree or a lamp post on it
export function surfaceAt(src: string, at: V3, size: number, rot: { yaw: number; pitch: number; roll: number }, anchor: { x: number; z: number; y?: number } | undefined, x: number, z: number): { y: number; n: V3 } | null {
  const g = placed(src, at, size, rot, anchor); if (!g) return null;
  const ray = new THREE.Raycaster(new THREE.Vector3(x, 1e7, -z), new THREE.Vector3(0, -1, 0));
  const sky = new Set(aloft(g));
  const hits = ray.intersectObject(g, true).filter((h) => !sky.has(h.object));
  if (!hits.length) return null;
  const span = (o: THREE.Object3D) => { let s = spans.get(o); if (s === undefined) { const b = new THREE.Box3().setFromObject(o), q = b.getSize(new THREE.Vector3()); s = q.x * q.z; spans.set(o, s); } return s; };
  // the topmost surface big enough to stand on (a hill over the ground plane), not a tree or a post
  const most = Math.max(...hits.map((h) => span(h.object)));
  const best = hits.find((h) => span(h.object) >= most * 0.02) || hits[0];
  const nl = best.face ? best.face.normal.clone().transformDirection(best.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
  if (nl.y < 0) nl.negate();
  return { y: -best.point.y, n: [nl.x, -nl.y, -nl.z] };
}
