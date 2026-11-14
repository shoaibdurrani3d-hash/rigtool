// The GPU stage (12A): one three.js scene, one camera, drawn once per frame.
// 3D models stay loaded as scene objects (moved, not re-rendered per character), and every 2D thing — a
// character, a face, a held object, a shadow — is a card: its 2D drawing on a plane standing in the world at its
// place, so the depth buffer decides per pixel what is in front (a window frame in front of a character, the
// character in front of the wall behind it), exactly the same in the shot and in the free view.
// The camera's projection includes the editor's zoom / pan, so 3D follows the 2D view.
import * as THREE from "three";
import type { Projector, V3 } from "./camera";
import type { LightRig } from "./lighting";
import { clearView, fracture, groundAt, loadModel, modelEntry, pieceGroup, toThree } from "./models";

let R: THREE.WebGLRenderer | null = null, failed = false;
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera();
cam.matrixAutoUpdate = false;
const lights = new THREE.Group();
scene.add(lights);
const col = (c: string) => new THREE.Color(c || "#ffffff");

export function stageOK(): boolean {
  if (R) return true;
  if (failed || typeof document === "undefined") return false;
  try {
    R = new THREE.WebGLRenderer({ alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: false });
    R.setClearColor(0x000000, 0); R.outputColorSpace = THREE.SRGBColorSpace;
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.sortObjects = true;
  } catch { failed = true; R = null; }
  return !!R;
}
export const stageCanvas = () => R?.domElement || null;

// ---------- models: one scene object per layer, kept between frames ----------
interface Inst { root: THREE.Object3D; inner: THREE.Object3D | null; src: string; used: number; hidden: THREE.Object3D[]; clearKey: string; layer: string; env?: boolean }
const insts = new Map<string, Inst>();
let FRAME = 0;
export interface ModelPlace {
  layer: string; src: string; at: V3; size: number; rot: { yaw: number; pitch: number; roll: number };
  anchor?: { x: number; z: number; y?: number }; piece?: { n: number; seed: number; i: number }; squash?: [number, number];
  env?: boolean; clear?: number; targets?: V3[]; opacity?: number; highlight?: boolean;
}
const SEL = new THREE.Color("#4fc3ff");
function instance(P: ModelPlace): Inst | null {
  const m = modelEntry(P.src);
  if (!m) { void loadModel(P.src); return null; }       // drawn once it has loaded
  const id = P.layer + (P.piece ? "#" + P.piece.i : "");
  let I = insts.get(id);
  if (I && I.src !== P.src) { scene.remove(I.root); insts.delete(id); I = undefined; }
  if (!I) {
    if (P.piece) {
      fracture(P.src, P.piece.n, P.piece.seed);
      const pg = pieceGroup(P.src, P.piece.n, P.piece.seed, P.piece.i);
      if (!pg) return null;
      const root = pg.clone(true);
      I = { root, inner: null, src: P.src, used: 0, hidden: [], clearKey: "", layer: P.layer };
    } else {
      const root = m.obj.clone(true);
      // own materials: opacity / highlight per layer without touching other copies
      root.traverse((q) => { const M = q as THREE.Mesh; if (M.isMesh) { M.material = Array.isArray(M.material) ? M.material.map((x) => x.clone()) : M.material.clone(); M.castShadow = true; M.receiveShadow = true; } });
      I = { root, inner: root.children[0] || null, src: P.src, used: 0, hidden: [], clearKey: "", layer: P.layer };
    }
    insts.set(id, I);
    scene.add(I.root);
  }
  return I;
}
function placeModel(P: ModelPlace) {
  const I = instance(P);
  if (!I) return false;
  const m = modelEntry(P.src)!;
  const k = P.size / m.size, sq = P.squash || [1, 1];
  I.used = FRAME; I.root.visible = true; I.env = P.env;
  I.root.position.copy(toThree(P.at));
  I.root.scale.set(k * sq[0], k * sq[1], k * sq[0]);
  if (I.inner) {
    if (P.anchor) { const gy = P.anchor.y ?? groundAt(P.src, P.anchor.x, P.anchor.z) ?? 0; I.inner.position.set(-P.anchor.x, -gy, -P.anchor.z); }
    else I.inner.position.copy(m.base).negate();
  }
  I.root.rotation.set((P.rot.pitch * Math.PI) / 180, (P.rot.yaw * Math.PI) / 180, (P.rot.roll * Math.PI) / 180, "YXZ");
  const op = P.opacity ?? 1;
  I.root.traverse((q) => {
    const M = q as THREE.Mesh; if (!M.isMesh) return;
    M.castShadow = !P.env || true; M.receiveShadow = true;
    for (const mat of (Array.isArray(M.material) ? M.material : [M.material]) as THREE.MeshStandardMaterial[]) {
      const ud = mat.userData as { op0?: number; tr0?: boolean; em0?: THREE.Color };
      if (ud.op0 === undefined) { ud.op0 = mat.opacity; ud.tr0 = mat.transparent; ud.em0 = mat.emissive ? mat.emissive.clone() : undefined; }
      mat.opacity = ud.op0 * op; mat.transparent = ud.tr0 || op < 0.999;
      if (mat.emissive && ud.em0) mat.emissive.copy(ud.em0).lerp(SEL, P.highlight ? 0.35 : 0);
    }
  });
  // a set clears what blocks the lens (a trunk right in front of the camera)
  if (P.env && I.inner && ((P.clear ?? 0) > 0 || P.targets?.length)) {
    const key = [cam.matrixWorld.elements.map((v) => v.toFixed(2)).join(","), I.root.matrixWorld.elements.map((v) => v.toFixed(2)).join(","), P.clear, (P.targets || []).map((t) => t.map((v) => Math.round(v / 40)).join(",")).join(";")].join("|");
    if (key !== I.clearKey) {
      for (const q of I.hidden) q.visible = true;
      I.root.updateMatrixWorld(true);
      I.hidden = clearView(I.inner, I.root, cam, P.clear ?? 0, P.targets || []);
      I.clearKey = key;
    }
  }
  return true;
}

// ---------- cards: a 2D drawing standing in the world ----------
// The card's texture is sampled by screen position (it was drawn for this exact view), and its geometry is a big
// plane in the world, so rasterising it writes the plane's true depth for every pixel of the drawing.
const CARD_VERT = `varying vec4 vClip; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const CARD_FRAG = `uniform sampler2D map; uniform vec4 rect; uniform vec4 view; uniform float alpha;
void main() {
  vec2 px = vec2(gl_FragCoord.x, view.y - gl_FragCoord.y) / view.z;   // canvas pixels (top-left origin)
  vec2 uv = (px - rect.xy) / rect.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) discard;
  vec4 c = texture2D(map, vec2(uv.x, 1.0 - uv.y)) * alpha;
  if (c.a < 0.004) discard;
  gl_FragColor = c;
}`;
interface Card { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; tex: THREE.CanvasTexture; canvas: HTMLCanvasElement }
const cards: Card[] = [];
let nCards = 0;
const planeGeo = new THREE.PlaneGeometry(1, 1);
function card(i: number): Card {
  let C = cards[i];
  if (!C) {
    const canvas = document.createElement("canvas");
    const tex = new THREE.CanvasTexture(canvas);
    tex.premultiplyAlpha = true; tex.colorSpace = THREE.NoColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, rect: { value: new THREE.Vector4() }, view: { value: new THREE.Vector4() }, alpha: { value: 1 } },
      vertexShader: CARD_VERT, fragmentShader: CARD_FRAG, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const mesh = new THREE.Mesh(planeGeo, mat);
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
    C = { mesh, mat, tex, canvas };
    cards[i] = C;
  }
  return C;
}
// where a card stands: "stand" = upright through a foot point, turned to face the camera; "floor" = lying on the
// ground (shadows); "screen" = facing the camera at a depth (things in the air)
export type CardPlane = { kind: "stand"; foot: V3 } | { kind: "floor"; y: number } | { kind: "screen"; at: V3 };
let VIEW = new THREE.Vector4(), EYE = new THREE.Vector3(), FWD = new THREE.Vector3(), UP = new THREE.Vector3();
// a card canvas of w x h (cleared): draw into it, then addCard
export function cardCanvas(w: number, h: number): HTMLCanvasElement {
  const C = card(nCards);
  if (C.canvas.width !== w || C.canvas.height !== h) {
    // a canvas resized keeps its texture's old size on the GPU: a new texture
    C.canvas.width = w; C.canvas.height = h;
    C.tex.dispose(); const t = new THREE.CanvasTexture(C.canvas); t.premultiplyAlpha = true; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
    C.tex = t; C.mat.uniforms.map.value = t;
  } else { const x = C.canvas.getContext("2d")!; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); }
  return C.canvas;
}
// the card last handed out by cardCanvas, placed: its canvas covers canvas pixels (x, y, w, h)
export function addCard(x: number, y: number, w: number, h: number, plane: CardPlane, order: number, alpha = 1) {
  const C = card(nCards++);
  C.tex.needsUpdate = true;
  C.mat.uniforms.rect.value.set(x, y, w, h);
  C.mat.uniforms.view.value.copy(VIEW);
  C.mat.uniforms.alpha.value = alpha;
  const M = C.mesh, S = 1e6;
  const m4 = new THREE.Matrix4();
  if (plane.kind === "floor") {
    // a big square on the ground, 1 px above it (over the set's own ground)
    m4.makeRotationX(-Math.PI / 2).premultiply(new THREE.Matrix4().makeTranslation(EYE.x, -plane.y + 1, EYE.z)).multiply(new THREE.Matrix4().makeScale(S, S, 1));
    C.mat.depthTest = true;
  } else {
    const p = toThree(plane.kind === "stand" ? plane.foot : plane.at);
    let n = new THREE.Vector3(FWD.x, plane.kind === "stand" ? 0 : FWD.y, FWD.z);
    if (n.lengthSq() < 1e-6) n = FWD.clone();            // looking straight down: face the camera
    n.normalize();
    // upright plane through the foot, facing back along the view
    const target = p.clone().sub(n);
    const up = plane.kind === "stand" ? new THREE.Vector3(0, 1, 0) : UP.clone();
    if (Math.abs(n.dot(up)) > 0.999) up.set(0, 0, 1);
    m4.lookAt(p, target, up);
    m4.setPosition(p);
    m4.multiply(new THREE.Matrix4().makeScale(S, S, 1));
  }
  M.matrix.copy(m4); M.matrixWorldNeedsUpdate = true;
  M.renderOrder = 1000 + order * 2 + 1;
  M.visible = true;
  if (!M.parent) cardScene.add(M);
}

// ---------- world cards: a flat (paper cut-out) character standing in the world on its own plane ----------
// Drawn from straight in front of its facing, the card turns with the character, not with the camera: seen from
// the side it narrows, from behind it shows the art mirrored. Its shadow is the card itself thrown along the sun onto
// the ground (exact on flat ground, and it never makes the set draw again).
const cardScene = new THREE.Scene();
interface WCard { mesh: THREE.Mesh; geo: THREE.BufferGeometry; mat: THREE.ShaderMaterial; shadow: THREE.Mesh; sgeo: THREE.BufferGeometry; smat: THREE.ShaderMaterial; tex: THREE.CanvasTexture; canvas: HTMLCanvasElement }
const wcards: WCard[] = [];
let nW = 0;
const SH_VERT = "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const SH_FRAG = "uniform sampler2D map; uniform vec3 color; uniform float opacity; varying vec2 vUv; void main() { float a = texture2D(map, vUv).a * opacity; if (a < 0.004) discard; gl_FragColor = vec4(color * a, a); }";
const quadGeo = () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
  g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]), 2));
  g.setIndex([0, 2, 1, 2, 3, 1]);
  return g;
};
const newTex = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = true; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; return t; };
function wcard(i: number): WCard {
  let C = wcards[i];
  if (!C) {
    const canvas = document.createElement("canvas"), tex = newTex(canvas);
    const geo = quadGeo(), sgeo = quadGeo();
    // (the picture's own colours, untouched: no colour-space round trip, which lightens soft edges into a white rim)
    const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: tex } }, vertexShader: SH_VERT, fragmentShader: "uniform sampler2D map; varying vec2 vUv; void main() { vec4 c = texture2D(map, vUv); if (c.a < 0.004) discard; gl_FragColor = c; }",
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    const smat = new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, color: { value: new THREE.Color(0, 0, 0) }, opacity: { value: 0.35 } }, vertexShader: SH_VERT, fragmentShader: SH_FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    const mesh = new THREE.Mesh(geo, mat), shadow = new THREE.Mesh(sgeo, smat);
    mesh.frustumCulled = false; shadow.frustumCulled = false;
    C = { mesh, geo, mat, shadow, sgeo, smat, tex, canvas };
    wcards[i] = C;
    cardScene.add(mesh, shadow);
  }
  return C;
}
export function worldCardCanvas(w: number, h: number): HTMLCanvasElement {
  const C = wcard(nW);
  if (C.canvas.width !== w || C.canvas.height !== h) {
    C.canvas.width = w; C.canvas.height = h;
    C.tex.dispose(); const t = newTex(C.canvas);
    C.tex = t; C.mat.uniforms.map.value = t; C.smat.uniforms.map.value = t;
  } else { const x = C.canvas.getContext("2d")!; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); }
  return C.canvas;
}
export interface CardShadow { dir: V3; ground: number; color: string; opacity: number }
// the card last handed out by worldCardCanvas, with its corners in the world (top-left, top-right, bottom-left,
// bottom-right); with a shadow: dir = toward the sun (world), ground = the ground's height under it
export function addWorldCard(corners: [V3, V3, V3, V3], order: number, sh: CardShadow | null) {
  const C = wcard(nW++);
  C.tex.needsUpdate = true;
  const pos = C.geo.getAttribute("position") as THREE.BufferAttribute;
  corners.forEach((q, i) => { const v = toThree(q); pos.setXYZ(i, v.x, v.y, v.z); });
  pos.needsUpdate = true;
  C.mesh.renderOrder = 1000 + order * 2 + 1; C.mesh.visible = true;
  C.shadow.visible = !!sh;
  if (sh) {
    // each corner along the light onto the ground (world y grows down: away from the sun = -dir), a hair above it
    const L = Math.hypot(...sh.dir) || 1, d: V3 = [-sh.dir[0] / L, Math.max(0.12, -sh.dir[1] / L), -sh.dir[2] / L];
    const sp = C.sgeo.getAttribute("position") as THREE.BufferAttribute;
    corners.forEach((q, i) => { const tt = Math.max(0, (sh.ground - q[1]) / d[1]); const v = toThree([q[0] + d[0] * tt, sh.ground - 1.5, q[2] + d[2] * tt]); sp.setXYZ(i, v.x, v.y, v.z); });
    sp.needsUpdate = true;
    C.smat.uniforms.color.value.set(sh.color); C.smat.uniforms.opacity.value = sh.opacity;
    C.shadow.renderOrder = 1000 + order * 2;
  }
}

// ---------- the frame ----------
export interface StageFrame { cam: Projector; W: number; H: number; base: DOMMatrix; cw: number; ch: number; quality: number; rig: LightRig | null; shadows: boolean; reach: number; focus?: V3; ground?: number }
let SHADOWS = false;
// start a frame: the camera (with the editor's zoom / pan in its projection) and the lights
export function beginFrame(F: StageFrame) {
  FRAME++; nCards = 0; nW = 0;
  for (const C of cards) C.mesh.visible = false;
  for (const C of wcards) C.mesh.visible = false;
  for (const I of insts.values()) I.root.visible = false;
  const q = F.quality, rw = Math.max(1, Math.round(F.cw * q)), rh = Math.max(1, Math.round(F.ch * q));
  if (R!.domElement.width !== rw || R!.domElement.height !== rh) R!.setSize(rw, rh, false);
  VIEW = new THREE.Vector4(rw, rh, rw / F.cw, 0);
  setCamera(F);
  // lights: the scene's key (sun), lamps and ambient level
  lightsFor(F, q);
}
// the scene camera = the comp's camera, with the editor's zoom / pan (base) in its projection
export function setCamera(F: Pick<StageFrame, "cam" | "W" | "H" | "base" | "cw" | "ch" | "reach">) {
  const P = F.cam;
  EYE = toThree(P.pos); FWD = toThree(P.forward).normalize(); UP = toThree([-P.down[0], -P.down[1], -P.down[2]]).normalize();
  cam.matrix.lookAt(EYE, EYE.clone().add(FWD), UP); cam.matrix.setPosition(EYE);
  cam.matrixWorld.copy(cam.matrix);           // (kept in matrix too: updateMatrixWorld(true) elsewhere copies it back)
  cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
  cam.position.copy(EYE); cam.up.copy(UP);
  // comp pixels -> canvas pixels (base) -> clip space, for a camera looking down -z with y up
  const f = P.focal, cx = P.cx ?? F.W / 2, cy = P.cy ?? F.H / 2, B = F.base, cw = F.cw, ch = F.ch;
  const near = 4, far = Math.max(2e4, F.reach);
  cam.near = near; cam.far = far;
  const r0 = [(2 * B.a * f) / cw, (-2 * B.c * f) / cw, (2 / cw) * (-B.a * cx - B.c * cy - B.e) + 1];
  const r1 = [(-2 * B.b * f) / ch, (2 * B.d * f) / ch, -1 - (2 / ch) * (-B.b * cx - B.d * cy - B.f)];
  cam.projectionMatrix.set(
    r0[0], r0[1], r0[2], 0,
    r1[0], r1[1], r1[2], 0,
    0, 0, -(far + near) / (far - near), (-2 * far * near) / (far - near),
    0, 0, -1, 0);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  return cam;
}
// lights kept between frames (a new light each frame means a new shadow map and new shaders each frame)
const amb = new THREE.AmbientLight(0xffffff, 1.1), sun = new THREE.DirectionalLight(0xffffff, 1.2);
const lamps: THREE.PointLight[] = [];
lights.add(amb, sun, sun.target);
let shadowKey = "";
function lightsFor(F: StageFrame, q: number) {
  const rig = F.rig;
  amb.color.copy(rig ? col(rig.tint) : new THREE.Color(0xffffff)); amb.intensity = rig ? 0.55 + rig.ambient * 0.5 : 1.1;
  sun.color.copy(rig?.key ? col(rig.key.color) : new THREE.Color(0xffffff)); sun.intensity = rig?.key ? 1.6 * rig.key.strength : 1.2;
  const dir = rig?.key ? toThree(rig.key.dir).normalize() : new THREE.Vector3(0.3, 0.8, 0.6).normalize();
  if (dir.y < 0.15) dir.y = 0.15;
  dir.normalize();
  // the sun's shadow covers the set around its middle (not around the camera: it stays put while the camera moves)
  const focus = F.focus ? toThree(F.focus) : EYE.clone().addScaledVector(FWD, Math.min(F.reach * 0.3, 3000));
  const r = Math.min(F.reach, 6000);
  sun.position.copy(focus).addScaledVector(dir, r * 1.5); sun.target.position.copy(focus);
  sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
  SHADOWS = F.shadows;
  R!.shadowMap.enabled = SHADOWS;
  sun.castShadow = SHADOWS;
  if (SHADOWS) {
    const size = q < 1 ? 2048 : 4096;
    if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); sun.shadow.map?.dispose(); sun.shadow.map = null as unknown as THREE.WebGLRenderTarget; }
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: r * 3 });
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = r * 0.0004;
    sun.shadow.camera.updateProjectionMatrix();
  }
  // lamps: a pool (the same count keeps the compiled shaders)
  const pts = rig?.points || [];
  while (lamps.length < pts.length) { const L = new THREE.PointLight(0xffffff, 1, 0, 1); lamps.push(L); lights.add(L); }
  lamps.forEach((L, i) => { const p = pts[i]; L.visible = !!p; if (!p) return; L.color.copy(col(p.color)); L.intensity = 2.5 * p.strength; L.distance = p.radius * 3; L.position.copy(toThree(p.pos)); });
}
// the shadow map is drawn again only when what casts shadows (models, the sun) changed
function shadowsDue() {
  if (!SHADOWS) return;
  R!.shadowMap.autoUpdate = false;
  let k = sun.position.toArray().map((v) => v.toFixed(1)).join(",") + "|" + sun.shadow.mapSize.x;
  for (const I of insts.values()) if (I.root.visible) { I.root.updateMatrixWorld(); k += "|" + I.root.uuid + ":" + I.root.matrixWorld.elements.map((v) => v.toFixed(2)).join(","); }
  R!.shadowMap.autoUpdate = false;
  if (k !== shadowKey) { shadowKey = k; R!.shadowMap.needsUpdate = true; }
}
export const addModel = (P: ModelPlace) => placeModel(P);
// the 3D part of the frame (models, their light and shadows) with its depth, kept while none of it changes: posing a
// character in front of a still set, or scrubbing with a still camera, draws only the cards
let cacheRT: THREE.WebGLRenderTarget | null = null, cacheKey = "";
const BLIT_FRAG = `uniform sampler2D tColor; uniform sampler2D tDepth; varying vec2 vUv;
float toSRGB(float c) { return c <= 0.0031308 ? c * 12.92 : 1.055 * pow(c, 1.0 / 2.4) - 0.055; }
void main() { vec4 c = texture2D(tColor, vUv); gl_FragDepth = texture2D(tDepth, vUv).r;
  if (c.a < 0.002) { gl_FragColor = vec4(0.0); return; }
  vec3 s = c.rgb / c.a; gl_FragColor = vec4(vec3(toSRGB(s.r), toSRGB(s.g), toSRGB(s.b)) * c.a, c.a); }`;
const blitMat = new THREE.ShaderMaterial({ uniforms: { tColor: { value: null }, tDepth: { value: null } }, vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: BLIT_FRAG,
  depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
const blitScene = new THREE.Scene(), blitCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
blitScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blitMat));
const stateKey = () => {
  let k = cam.matrixWorld.elements.map((v) => v.toFixed(3)).join(",") + "|" + cam.projectionMatrix.elements.map((v) => v.toPrecision(7)).join(",") + "|" + R!.domElement.width + "x" + R!.domElement.height;
  k += "|" + [amb.color.getHexString(), amb.intensity, sun.color.getHexString(), sun.intensity, sun.position.toArray().map((v) => v.toFixed(1)).join(","), SHADOWS].join(",");
  for (const L of lamps) k += "|" + (L.visible ? [L.color.getHexString(), L.intensity, L.distance, L.position.toArray().map((v) => v.toFixed(1)).join(",")].join(",") : "-");
  for (const I of insts.values()) {
    if (!I.root.visible) continue;
    I.root.updateMatrixWorld();
    k += "|" + I.root.uuid + ":" + I.root.matrixWorld.elements.map((v) => v.toFixed(2)).join(",");
    I.root.traverse((q) => { const M = q as THREE.Mesh; if (M.isMesh) { const m = (Array.isArray(M.material) ? M.material[0] : M.material) as THREE.MeshStandardMaterial; k += (M.visible ? "v" : "h") + m.opacity.toFixed(2) + (m.emissive ? m.emissive.getHexString() : ""); } });
  }
  return k;
};
export let lastFrameCached = false;
// draw the frame and lay it over ctx (canvas pixels)
export function endFrame(ctx: CanvasRenderingContext2D) {
  // models no layer asked for this frame: hidden, and dropped after a while
  for (const [id, I] of insts) if (FRAME - I.used > 120) { scene.remove(I.root); insts.delete(id); }
  for (let i = nCards; i < cards.length; i++) cards[i].mesh.visible = false;
  for (let i = nW; i < wcards.length; i++) { wcards[i].mesh.visible = false; wcards[i].shadow.visible = false; }
  const rw = R!.domElement.width, rh = R!.domElement.height;
  if (!cacheRT || cacheRT.width !== rw || cacheRT.height !== rh) {
    cacheRT?.dispose();
    cacheRT = new THREE.WebGLRenderTarget(rw, rh, { type: THREE.HalfFloatType, samples: 4, depthBuffer: true });
    cacheRT.depthTexture = new THREE.DepthTexture(rw, rh, THREE.UnsignedIntType);
    cacheKey = "";
  }
  const key = stateKey();
  lastFrameCached = key === cacheKey;
  if (!lastFrameCached) {
    shadowsDue();
    R!.setRenderTarget(cacheRT); R!.setClearColor(0x000000, 0); R!.clear(); R!.render(scene, cam);
    cacheKey = key;
  }
  // the 3D part with its depth, then the cards tested against it
  R!.setRenderTarget(null);
  R!.autoClear = false; R!.clear();
  blitMat.uniforms.tColor.value = cacheRT.texture; blitMat.uniforms.tDepth.value = cacheRT.depthTexture;
  R!.render(blitScene, blitCam);
  R!.render(cardScene, cam);
  R!.autoClear = true;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = true;
  ctx.drawImage(R!.domElement, 0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}
// which model layer is under a canvas pixel (click to select a 3D object)
export function pickModel(x: number, y: number, cw: number, ch: number): string | null {
  if (!R) return null;
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((x / cw) * 2 - 1, 1 - (y / ch) * 2), cam);
  const roots = [...insts.values()].filter((I) => I.root.visible && I.used === FRAME && !I.env);
  const hits = ray.intersectObjects(roots.map((I) => I.root), true).filter((h) => h.object.visible);
  if (!hits.length) return null;
  let o: THREE.Object3D | null = hits[0].object;
  while (o) { const I = roots.find((q) => q.root === o); if (I) return I.layer; o = o.parent; }
  return null;
}

// the corners of a 3D object's box as it was last drawn (world coordinates: y down, z away), for its outline
export function modelCorners(layer: string): V3[] | null {
  const I = [...insts.entries()].filter(([id, q]) => (id === layer || id.startsWith(layer + "#")) && q.used === FRAME).map(([, q]) => q);
  if (!I.length) return null;
  const B = new THREE.Box3();
  for (const q of I) { q.root.updateMatrixWorld(true); B.union(new THREE.Box3().setFromObject(q.root)); }
  if (B.isEmpty()) return null;
  const out: V3[] = [];
  for (const x of [B.min.x, B.max.x]) for (const y of [B.min.y, B.max.y]) for (const z of [B.min.z, B.max.z]) out.push([x, -y, -z]);
  return out;
}
