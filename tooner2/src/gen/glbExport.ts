// Export for Blender (round 10a): the scene as a glTF 2.0 binary (.glb) - Blender opens it with its built-in importer (also Unity, Godot).
// Every object becomes a cut-out CARD (a quad with its art as a transparent PNG; its normal map when it has Maps): each tree / rock /
// house, each generator item, each object of an imported SVG drawing. Layout "ground": each card stands at the distance where its base
// touches the ground, scaled so that from the camera it looks exactly like the Tooner frame (the picture is unchanged, but it has real
// depth: lights, shadows, camera moves work). Layout "layers": cards stacked by Depth (multiplane). Plus the camera (lens in mm, eye
// height), the lights (KHR_lights_punctual) and a ground plane to catch shadows (the Blender add-on makes it a shadow catcher).
import type { Light, Scene, SceneNode, ShapeNode } from "../core/types";
import { affApply, affInv, affMul, affOf, geomBox, paintShape, strokePad, worldAff, type Aff } from "../core/geom";
import { applyPose } from "../core/anim";
import { specFor } from "../core/objmaps";
import { effectOf, modIndex } from "../core/mods";
import { applySun, kelvinRGB } from "../core/sun";
import { isGuide } from "./assetTemplates";
import { renderMaps, type MapArt } from "../render/objmapGen";

export interface GlbOpts { layout: "ground" | "layers"; tex: number; lights: boolean; maps: boolean; lens: number; eye: number; anim: boolean }
export const GLB_DEF: GlbOpts = { layout: "ground", tex: 1024, lights: true, maps: true, lens: 50, eye: 1.6, anim: true };
const SKIP = /(cast shadow|light cone|light pool|light shape|shadow shape)$/i;      // 2D lighting fakes: Blender makes the real thing

interface Card { name: string; art: MapArt; owner: SceneNode; W: Aff; order: number; depth: number }
const hex = (c: string): [number, number, number] => { const m = /^#?([0-9a-f]{6})/i.exec(c); const v = m ? parseInt(m[1], 16) : 0xffffff; return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };

// the objects of the scene (back to front), each with its shapes in its owner's space
export function sceneCards(scene: Scene): Card[] {
  const out: Card[] = []; let order = 0;
  const shapesOf = (n: SceneNode, keep: (s: ShapeNode) => boolean): ShapeNode[] => { const r: ShapeNode[] = []; const eat = (q: SceneNode | undefined) => { if (!q || !q.visible || isGuide(q) || (q.extra as { isMask?: boolean } | undefined)?.isMask) return; if (q.kind === "shape") { if ((q.fill || q.stroke) && q.geom.type !== "text" && !SKIP.test(q.name) && keep(q)) r.push(q); } else q.children.forEach((c) => eat(scene.nodes[c])); }; eat(n); return r; };
  const card = (name: string, owner: SceneNode, shapes: ShapeNode[]) => {
    if (!shapes.length) return;
    const W = worldAff(scene, owner, false), Oi = affInv(W), list = shapes.map((nd) => ({ nd, rel: affMul(Oi, worldAff(scene, nd, false)) }));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of list) { const b = geomBox(q.nd.geom), p = strokePad(q.nd.stroke) + (q.nd.blur ?? 0) * 2.2 + (q.nd.glow ? q.nd.glow.size * 2.2 : 0); for (const [x, y] of [[b.x0 - p, b.y0 - p], [b.x1 + p, b.y0 - p], [b.x0 - p, b.y1 + p], [b.x1 + p, b.y1 + p]]) { const [u, v] = affApply(q.rel, x, y); x0 = Math.min(x0, u); y0 = Math.min(y0, v); x1 = Math.max(x1, u); y1 = Math.max(y1, v); } }
    if (!(x1 > x0 && y1 > y0) || !Number.isFinite(x0 + y0 + x1 + y1)) return;
    out.push({ name, owner, W, art: { list, box: { x0, y0, x1, y1 }, sig: "" }, order: order++, depth: owner.depth });
  };
  const visit = (id: string) => {
    const n = scene.nodes[id]; if (!n || !n.visible || isGuide(n) || (n.extra as { isMask?: boolean } | undefined)?.isMask) return;
    if (n.kind === "shape") { card(n.name, n, shapesOf(n, () => true)); return; }
    if (n.gen) {      // a generator: each item its own card (an imported drawing: each of its objects)
      const items = new Map<string, ShapeNode[]>();
      for (const s of shapesOf(n, () => true)) { const ob = ((s.extra as { obj?: string } | undefined)?.obj ?? "").replace(/~$/, ""), k = String(s.gi ?? s.id) + (ob ? "#" + ob : ""); const l = items.get(k); if (l) l.push(s); else items.set(k, [s]); }
      for (const [k, l] of items) card(`${n.name} ${k}`, n, l);
      return;
    }
    if (n.children.some((c) => scene.nodes[c]?.kind === "group")) { n.children.forEach(visit); return; }      // a layer: its objects
    card(n.name, n, shapesOf(n, () => true));
  };
  scene.root.forEach(visit);
  return out;
}

// ---- the glTF writer ----
class Glb {
  json: Record<string, unknown[]> & { asset: unknown; extensionsUsed?: string[]; extensions?: unknown; scene?: number; scenes: unknown[] } = { asset: { version: "2.0", generator: "Tooner 2" }, scenes: [{ name: "Tooner scene", nodes: [] }], nodes: [], meshes: [], materials: [], textures: [], images: [], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }], accessors: [], bufferViews: [], buffers: [], cameras: [] } as never;
  bin: Uint8Array[] = []; len = 0;
  view(bytes: Uint8Array, target?: number): number {
    const pad = (4 - (this.len % 4)) % 4; if (pad) { this.bin.push(new Uint8Array(pad)); this.len += pad; }
    this.json.bufferViews.push({ buffer: 0, byteOffset: this.len, byteLength: bytes.byteLength, ...(target ? { target } : {}) });
    this.bin.push(bytes); this.len += bytes.byteLength; return this.json.bufferViews.length - 1;
  }
  acc(arr: Float32Array | Uint16Array, type: "VEC4" | "VEC3" | "VEC2" | "SCALAR", target: number, minmax = false): number {
    const v = this.view(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), target), comp = arr instanceof Float32Array ? 5126 : 5123, n = type === "VEC4" ? 4 : type === "VEC3" ? 3 : type === "VEC2" ? 2 : 1;
    const a: Record<string, unknown> = { bufferView: v, componentType: comp, count: arr.length / n, type };
    if (minmax) { const mn = Array(n).fill(Infinity), mx = Array(n).fill(-Infinity); for (let i = 0; i < arr.length; i++) { mn[i % n] = Math.min(mn[i % n], arr[i]); mx[i % n] = Math.max(mx[i % n], arr[i]); } a.min = mn; a.max = mx; }
    this.json.accessors.push(a); return this.json.accessors.length - 1;
  }
  image(png: Uint8Array, name: string): number { this.json.images.push({ bufferView: this.view(png), mimeType: "image/png", name }); this.json.textures.push({ source: this.json.images.length - 1, sampler: 0 }); return this.json.textures.length - 1; }
  node(n: Record<string, unknown>, root = true): number { this.json.nodes.push(n); const i = this.json.nodes.length - 1; if (root) (this.json.scenes[0] as { nodes: number[] }).nodes.push(i); return i; }
  quad(name: string, P: number[][], material: number): number {      // P: 4 corners (top-left, top-right, bottom-right, bottom-left)
    const pos = new Float32Array(P.flat()), uv = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
    const e1 = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], e2 = [P[3][0] - P[0][0], P[3][1] - P[0][1], P[3][2] - P[0][2]];
    let nx = e2[1] * e1[2] - e2[2] * e1[1], ny = e2[2] * e1[0] - e2[0] * e1[2], nz = e2[0] * e1[1] - e2[1] * e1[0]; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const nrm = new Float32Array([nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz]), idx = new Uint16Array([0, 3, 2, 0, 2, 1]);
    const tl = Math.hypot(e1[0], e1[1], e1[2]) || 1, tx = e1[0] / tl, ty = e1[1] / tl, tz = e1[2] / tl;      // tangent = +u; w: bitangent toward +v
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx, tw = bx * e2[0] + by * e2[1] + bz * e2[2] >= 0 ? 1 : -1;
    const tan = new Float32Array([tx, ty, tz, tw, tx, ty, tz, tw, tx, ty, tz, tw, tx, ty, tz, tw]);
    this.json.meshes.push({ name, primitives: [{ attributes: { POSITION: this.acc(pos, "VEC3", 34962, true), NORMAL: this.acc(nrm, "VEC3", 34962), TEXCOORD_0: this.acc(uv, "VEC2", 34962), TANGENT: this.acc(tan, "VEC4", 34962) }, indices: this.acc(idx, "SCALAR", 34963), material }] });
    return this.json.meshes.length - 1;
  }
  strip(name: string, rows: number[][][], material: number): number {      // rows of [left, right] points top to bottom (a card laid in perspective)
    const n = rows.length, pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), nrm = new Float32Array(n * 6), tan = new Float32Array(n * 8), idx: number[] = [];
    rows.forEach(([a, b], r) => { pos.set([...a, ...b], r * 6); const v = r / (n - 1); uv.set([0, v, 1, v], r * 4); nrm.set([0, 1, 0, 0, 1, 0], r * 6); tan.set([1, 0, 0, 1, 1, 0, 0, 1], r * 8); if (r) { const i = r * 2; idx.push(i - 2, i, i + 1, i - 2, i + 1, i - 1); } });
    this.json.meshes.push({ name, primitives: [{ attributes: { POSITION: this.acc(pos, "VEC3", 34962, true), NORMAL: this.acc(nrm, "VEC3", 34962), TEXCOORD_0: this.acc(uv, "VEC2", 34962), TANGENT: this.acc(tan, "VEC4", 34962) }, indices: this.acc(new Uint16Array(idx), "SCALAR", 34963), material }] });
    return this.json.meshes.length - 1;
  }
  bytes(): Uint8Array {
    this.json.buffers = [{ byteLength: this.len }];
    for (const k of ["images", "textures", "cameras", "materials", "meshes"]) if (!(this.json[k] as unknown[]).length) delete (this.json as Record<string, unknown>)[k];
    if (!this.json.textures) delete (this.json as Record<string, unknown>).samplers;
    let js = new TextEncoder().encode(JSON.stringify(this.json)); const jp = (4 - (js.length % 4)) % 4; if (jp) { const t = new Uint8Array(js.length + jp); t.set(js); t.fill(0x20, js.length); js = t; }
    const bl = this.len + ((4 - (this.len % 4)) % 4), total = 12 + 8 + js.length + 8 + bl, out = new Uint8Array(total), dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, js.length, true); dv.setUint32(16, 0x4e4f534a, true); out.set(js, 20);
    let o = 20 + js.length; dv.setUint32(o, bl, true); dv.setUint32(o + 4, 0x004e4942, true); o += 8;
    for (const b of this.bin) { out.set(b, o); o += b.byteLength; }
    return out;
  }
}
const toPng = async (c: OffscreenCanvas) => new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
// rotation (quaternion) turning -Z onto the direction d
function lookQuat(d: [number, number, number]): [number, number, number, number] {
  const l = Math.hypot(...d) || 1, v = [d[0] / l, d[1] / l, d[2] / l], f = [0, 0, -1];
  const dot = f[0] * v[0] + f[1] * v[1] + f[2] * v[2];
  if (dot < -0.9999) return [0, 1, 0, 0];
  const ax = [f[1] * v[2] - f[2] * v[1], f[2] * v[0] - f[0] * v[2], f[0] * v[1] - f[1] * v[0]], w = 1 + dot, n = Math.hypot(ax[0], ax[1], ax[2], w);
  return [ax[0] / n, ax[1] / n, ax[2] / n, w / n];
}

export interface GlbResult { bytes: Uint8Array; cards: number; lights: number; maps: number; animated: number }
export async function sceneToGlb(scene0: Scene, opt: GlbOpts = GLB_DEF): Promise<GlbResult> {
  const { scene, st } = applySun(scene0), FW = scene.frame.w, FH = scene.frame.h, cx = FW / 2, cy = FH / 2;
  const f = (FW * opt.lens) / 36, h = opt.eye;      // focal length in frame px (36 mm wide sensor), eye height (m)
  const g = new Glb(), cards = sceneCards(scene), MI = scene.mods?.length ? modIndex(scene) : null, auto = !!scene.mapLight?.auto;
  // the scene's horizon: where its ground layer starts (the top of the wide layers that reach the bottom of the frame); the camera tilts so
  // its horizon falls there - cards stay square to the camera, so the frame is unchanged
  const bbOf = (c: Card) => { const b = c.art.box, q = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => affApply(c.W, x, y)); return { x0: Math.min(...q.map((v) => v[0])), y0: Math.min(...q.map((v) => v[1])), x1: Math.max(...q.map((v) => v[0])), y1: Math.max(...q.map((v) => v[1])) }; };
  const BB = cards.map(bbOf), grounds = BB.filter((bb, i) => cards[i].depth > 0 && bb.x1 - bb.x0 > FW * 0.6 && bb.y1 >= FH * 0.95 && bb.y0 > FH * 0.25 && (bb.x1 - bb.x0) * (bb.y1 - bb.y0) < FW * FH * 0.9);
  const sg = (scene as { ground?: { horizon?: number } }).ground?.horizon;
  const hy = grounds.length ? Math.min(0.88 * FH, Math.max(0.3 * FH, Math.min(...grounds.map((bb) => bb.y0)))) : sg ? sg * FH : cy;
  const th = Math.atan((cy - hy) / f), cT = Math.cos(th), sT = Math.sin(th);      // pitch (down when the horizon is above the centre)
  const dirOf = (px: number, py: number) => { const a = (px - cx) / f, b = -(py - cy) / f; return [a, -sT + b * cT, -cT - b * sT]; };      // a ray, axial length 1
  const groundZ = (py: number) => { const dy = dirOf(cx, py)[1]; return dy < -1e-4 ? Math.min(400, h / -dy) : 400; };
  // distance of each card from the camera
  const zOf = (c: Card, bb: { x0: number; y0: number; x1: number; y1: number }) => {
    const big = (bb.x1 - bb.x0) * (bb.y1 - bb.y0) > FW * FH * 0.35;
    if (opt.layout === "layers") return 10 / Math.max(0.05, c.depth) - c.order * 0.002;
    if (big || c.depth <= 0) return 400 - c.order * 0.05;      // backdrops: far behind, in draw order
    const yb = bb.y1;
    if (yb > hy + 2) return Math.max(0.6, groundZ(yb)) - c.order * 0.0005;      // stands on the ground where its base is
    return 60 / Math.max(0.1, c.depth) - c.order * 0.002;      // above the horizon (far hills, clouds): by depth
  };
  const P3 = (px: number, py: number, z: number) => { const d = dirOf(px, py); return [d[0] * z, h + d[1] * z, d[2] * z]; };
  let maps = 0, animated = 0; const placed: { bb: { x0: number; y0: number; x1: number; y1: number }; z: number }[] = [];
  // a standing card lives in its own frame square to the camera (origin on the view axis at its distance): 2D moves / turns / scales of
  // its object become this node's translation / rotation / scale (animation)
  const qCam: [number, number, number, number] = [-Math.sin(th / 2), 0, 0, Math.cos(th / 2)], upV = [0, cT, -sT], fwV = [0, -sT, -cT];
  const anim: { node: number; z: number; id: string; W0: Aff; T0: number[] }[] = [];
  for (const c of cards) {
    const b = c.art.box, corners = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => affApply(c.W, x, y));
    const bb = { x0: Math.min(...corners.map((q) => q[0])), y0: Math.min(...corners.map((q) => q[1])), x1: Math.max(...corners.map((q) => q[0])), y1: Math.max(...corners.map((q) => q[1])) };
    const z = zOf(c, bb); placed.push({ bb, z });
    // its art (and maps) as pictures, the same box
    const sp = opt.maps ? specFor(c.owner, auto, MI?.get(c.owner.id)) : null;
    const res = Math.max(16, Math.min(opt.tex, Math.ceil(Math.max(b.x1 - b.x0, b.y1 - b.y0) * 2)));
    const mo = sp ? renderMaps(c.art, sp, res) : null;
    const s = mo ? mo.s : res / Math.max(b.x1 - b.x0, b.y1 - b.y0), W = mo ? mo.W : Math.max(4, Math.ceil((b.x1 - b.x0) * s) + 4), H = mo ? mo.H : Math.max(4, Math.ceil((b.y1 - b.y0) * s) + 4), x0 = mo ? mo.x0 : b.x0 - 2 / s, y0 = mo ? mo.y0 : b.y0 - 2 / s;
    const cv = new OffscreenCanvas(W, H), x = cv.getContext("2d")!;
    for (const q of c.art.list) { x.setTransform(s, 0, 0, s, -x0 * s, -y0 * s); x.transform(q.rel[0], q.rel[1], q.rel[2], q.rel[3], q.rel[4], q.rel[5]); x.globalAlpha = Math.max(0, Math.min(1, q.nd.opacity ?? 1)); paintShape(x, q.nd.geom, q.nd.fill, q.nd.stroke, (q.nd.blur ?? 0) * s); }
    const tex = g.image(await toPng(cv), c.name);
    const mat: Record<string, unknown> = { name: c.name, pbrMetallicRoughness: { baseColorTexture: { index: tex }, metallicFactor: 0, roughnessFactor: 0.9 }, alphaMode: "BLEND", doubleSided: true };
    if (mo) {
      const nc = new OffscreenCanvas(W, H), nx = nc.getContext("2d")!, im = nx.createImageData(W, H);
      for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) { const i = (yy * W + xx) * 4, o = (yy * W * 2 + xx) * 4; im.data[i] = mo.data[o]; im.data[i + 1] = mo.data[o + 1]; im.data[i + 2] = mo.data[o + 2]; im.data[i + 3] = 255; }
      nx.putImageData(im, 0, 0); mat.normalTexture = { index: g.image(await toPng(nc), c.name + " normal"), scale: sp!.depth }; maps++;
    }
    (g.json.materials as unknown[]).push(mat);
    // the card: the picture's box (with its padding) through the camera at distance z
    const flat = opt.layout === "ground" && c.depth > 0 && bb.x1 - bb.x0 > FW * 0.6 && bb.y1 > hy + 2 && bb.y0 > hy - FH * 0.12;      // a ground band (grass, hills, road; not a skyline / mountains): laid on the ground in perspective
    if (flat) {      // rows: each picture row at the ground distance of its screen row (Blender's shadows fall on it), far rows standing at the horizon
      const N = 24, rows: number[][][] = [];
      for (let r = 0; r <= N; r++) {
        const py = y0 + (H / s) * (r / N), [lx, ly] = affApply(c.W, x0, py), [rx] = affApply(c.W, x0 + W / s, py), zr = groundZ(ly);
        rows.push([P3(lx, ly, zr), P3(rx, ly, zr)]);
      }
      g.node({ name: c.name, mesh: g.strip(c.name, rows, g.json.materials.length - 1), extras: { toonerDepth: c.depth, toonerGroundCard: true } });
    } else {
      const q = [[x0, y0], [x0 + W / s, y0], [x0 + W / s, y0 + H / s], [x0, y0 + H / s]].map(([px, py]) => { const [wx, wy] = affApply(c.W, px, py); return [((wx - cx) * z) / f, (-(wy - cy) * z) / f, 0]; });
      const T0 = [fwV[0] * z, h + fwV[1] * z, fwV[2] * z];
      const ni = g.node({ name: c.name, mesh: g.quad(c.name, q, g.json.materials.length - 1), translation: T0, rotation: qCam, extras: { toonerDepth: c.depth } });
      anim.push({ node: ni, z, id: c.owner.id, W0: c.W, T0 });
    }
  }
  // the ground: catches the shadows (the add-on makes it a shadow catcher)
  (g.json.materials as unknown[]).push({ name: "Tooner ground", pbrMetallicRoughness: { baseColorFactor: [0.5, 0.5, 0.5, 1], metallicFactor: 0, roughnessFactor: 1 }, doubleSided: true });
  g.node({ name: "Tooner ground (shadow catcher)", mesh: g.quad("ground", [[-400, -0.01, -600], [400, -0.01, -600], [400, -0.01, -0.3], [-400, -0.01, -0.3]], g.json.materials.length - 1), extras: { toonerGround: true } });
  // the camera
  (g.json.cameras as unknown[]).push({ type: "perspective", name: "Tooner camera", perspective: { yfov: 2 * Math.atan(cy / f), aspectRatio: FW / FH, znear: 0.05, zfar: 2000 } });
  const camNode = g.node({ name: "Tooner camera", camera: 0, translation: [0, h, 0], rotation: [-Math.sin(th / 2), 0, 0, Math.cos(th / 2)], extras: { toonerW: FW, toonerH: FH, lensMm: opt.lens, eye: h, pitch: th, horizon: hy } });
  // the lights
  let nL = 0;
  if (opt.lights) {
    const L: Record<string, unknown>[] = [], depthAt = (px: number, py: number) => { let best = -1, z = (f * h) / (FH * 0.3); for (const p of placed) if (px >= p.bb.x0 && px <= p.bb.x1 && py >= p.bb.y0 && py <= p.bb.y1 && p.z < 300 && p.z > best) { best = p.z; z = p.z - 0.05; } if (best < 0 && py > hy + 2) z = groundZ(py); return z; };
    for (const q of scene.lights ?? []) {
      if (!q.on) continue;
      const col = q.kelvin ? kelvinRGB(q.kelvin) : hex(q.color);
      if (q.type === "sun") {
        const a = (q.angle * Math.PI) / 180, d: [number, number, number] = [-Math.cos(a), Math.sin(a), -0.6];      // toward where it shines
        L.push({ type: "directional", name: q.name || "Sun", color: col, intensity: 3 * q.intensity });
        g.node({ name: q.name || "Sun", rotation: lookQuat(d), extensions: { KHR_lights_punctual: { light: L.length - 1 } } }); nL++; continue;
      }
      const z = depthAt(q.x, q.y), pos = P3(q.x, q.y, z), rw = (q.radius * z) / f;
      const lt: Record<string, unknown> = { type: q.type === "spot" ? "spot" : "point", name: q.name || "Lamp", color: col, intensity: Math.max(1, q.intensity * 40 * rw * rw), range: rw * 1.5 };
      let rot: [number, number, number, number] | undefined;
      if (q.type === "spot") { const a = (q.angle * Math.PI) / 180; lt.spot = { innerConeAngle: ((q.inner ?? q.spread * 0.6) * Math.PI) / 180, outerConeAngle: (Math.max(1, Math.min(89, q.spread)) * Math.PI) / 180 }; rot = lookQuat([Math.cos(a), -Math.sin(a), 0]); }
      L.push(lt); g.node({ name: q.name || "Lamp", translation: pos, ...(rot ? { rotation: rot } : {}), extensions: { KHR_lights_punctual: { light: L.length - 1 } }, extras: { toonerSoft: q.occ?.soft ?? 0.3 } }); nL++;
    }
    if (scene.autoLights !== false) for (let ci = 0; ci < cards.length; ci++) {      // lamps / fires drawn in the scene light it (as in Tooner): a point light at each lamp glass / flame
      const c = cards[ci];
      for (const q of c.art.list) {
        const nm = q.nd.name; if (!/(lamp glass|· flame)$/.test(nm)) continue;
        const bx = geomBox(q.nd.geom), M = affMul(c.W, q.rel), [px, py] = affApply(M, (bx.x0 + bx.x1) / 2, (bx.y0 + bx.y1) / 2), z = placed[ci].z - 0.08;
        const hpx = (bx.y1 - bx.y0) * Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])), fire = nm.endsWith("flame"), rw = (Math.max(40, hpx * (fire ? 6 : 12)) * z) / f;
        L.push({ type: "point", name: fire ? "Fire" : "Lamp", color: hex(q.nd.glow?.color ?? "#ffd27a"), intensity: Math.max(1, (fire ? 1 : 0.6) * 40 * rw * rw), range: rw * 1.5 });
        g.node({ name: (fire ? "Fire" : "Lamp") + " light", translation: P3(px, py, z), extensions: { KHR_lights_punctual: { light: L.length - 1 } }, extras: { toonerSoft: 0.3 } }); nL++;
        if (nL > 64) break;
      }
    }
    if (st && !(scene.lights ?? []).some((q) => q.on && q.type === "sun")) {      // Sun & time without a sun light: its sun / moon
      const d: [number, number, number] = [-(st.x - cx), (st.y - cy) * 0.5 - FH * 0.2, -FW * 0.5];      // from the sun toward the scene (down)
      L.push({ type: "directional", name: "Sun & time", color: hex(st.color), intensity: 3 * Math.max(0.05, st.level) }); g.node({ name: "Sun & time", rotation: lookQuat(d), extensions: { KHR_lights_punctual: { light: L.length - 1 } } }); nL++;
    }
    if (L.length) { g.json.extensionsUsed = ["KHR_lights_punctual"]; g.json.extensions = { KHR_lights_punctual: { lights: L } }; }
  }
  // ---- animation: the timeline sampled frame by frame (keyframes + modifier motion), the Tooner camera as a 3D camera move ----
  const A = scene0.anim;
  if (opt.anim && A && A.frames > 0) {
    const fps = A.fps || 24, step = Math.max(1, Math.ceil(A.frames / 600)), frames: number[] = []; for (let fr = 0; fr <= A.frames; fr += step) frames.push(fr);
    const zs = anim.filter((a) => Math.abs((scene.nodes[a.id]?.depth ?? 1) - 1) < 0.25).map((a) => a.z).sort((a, b) => a - b), zRef = zs.length ? zs[zs.length >> 1] : 10;      // the main plane's distance
    const qmul = (a: number[], b: number[]) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
    const worldEff = (St: Scene, n: SceneNode, MIt: ReturnType<typeof modIndex> | null, t: number): Aff => {      // world matrix with modifier motion on it and its parents
      let m: Aff | null = null;
      for (let q: SceneNode | undefined = n; q; q = q.parent ? St.nodes[q.parent] : undefined) {
        const ml = MIt?.get(q.id), e = ml ? effectOf(St, q.id, ml, t) : null;
        const a = affOf(e ? { ...q.t, x: q.t.x + e.dx, y: q.t.y + e.dy, rot: q.t.rot + e.drot, sx: q.t.sx * (1 + e.ds), sy: q.t.sy * (1 + e.ds) } : q.t); m = m ? affMul(a, m) : a;
      }
      return m!;
    };
    const tr = anim.map(() => ({ T: [] as number[], R: [] as number[], S: [] as number[], moved: false })), cam = { T: [] as number[], moved: false };
    for (const fr of frames) {
      const St = applyPose(scene0, fr), t = fr / fps, MIt = St.mods?.length ? modIndex(St) : null;
      anim.forEach((a, k) => {
        const n = St.nodes[a.id], o = tr[k];
        if (!n) { o.T.push(...a.T0); o.R.push(...qCam); o.S.push(1, 1, 1); return; }
        const D = affMul(worldEff(St, n, MIt, t), affInv(a.W0)), sc = a.z / f;      // the 2D change since the rest pose (frame px)
        const L00 = D[0], L10 = D[1], L01 = D[2], L11 = D[3], m00 = L00, m01 = -L01, m10 = -L10, m11 = L11;      // in the card's own (x right, y up) frame
        const ux = L00 * cx + L01 * cy + D[4] - cx, uy = L10 * cx + L11 * cy + D[5] - cy, tx = sc * ux, ty = -sc * uy;
        const phi = Math.atan2(m10, m00), sx = Math.hypot(m00, m10) || 1e-6, sy = (m00 * m11 - m01 * m10) / sx;
        o.T.push(a.T0[0] + tx, a.T0[1] + ty * upV[1], a.T0[2] + ty * upV[2]);
        o.R.push(...qmul(qCam, [0, 0, Math.sin(phi / 2), Math.cos(phi / 2)])); o.S.push(sx, sy, 1);
        if (Math.abs(tx) + Math.abs(ty) > 1e-4 || Math.abs(phi) > 1e-4 || Math.abs(sx - 1) + Math.abs(sy - 1) > 1e-4) o.moved = true;
      });
      const C = St.camera ?? { x: 0, y: 0, zoom: 1 }, k = Math.max(0.05, C.zoom ?? 1), dx = ((C.x ?? 0) * zRef) / f, dy = (-(C.y ?? 0) * zRef) / f, dz = zRef * (1 - 1 / k);      // pan = truck, zoom = dolly in
      cam.T.push(dx + fwV[0] * dz, h + dy * upV[1] + fwV[1] * dz, dy * upV[2] + fwV[2] * dz);
      if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 1e-4) cam.moved = true;
    }
    const tAcc = g.acc(new Float32Array(frames.map((fr) => fr / fps)), "SCALAR", 0, true), samplers: unknown[] = [], channels: unknown[] = [];
    const add = (node: number, path: "translation" | "rotation" | "scale", vals: number[], type: "VEC3" | "VEC4") => { samplers.push({ input: tAcc, output: g.acc(new Float32Array(vals), type, 0), interpolation: "LINEAR" }); channels.push({ sampler: samplers.length - 1, target: { node, path } }); };
    anim.forEach((a, k) => { const o = tr[k]; if (!o.moved) return; add(a.node, "translation", o.T, "VEC3"); add(a.node, "rotation", o.R, "VEC4"); add(a.node, "scale", o.S, "VEC3"); });
    if (cam.moved) add(camNode, "translation", cam.T, "VEC3");
    if (channels.length) { (g.json as Record<string, unknown>).animations = [{ name: "Tooner animation", samplers, channels }]; animated = channels.length; }
    const cn = g.json.nodes[camNode] as { extras: Record<string, unknown> }; cn.extras.fps = fps; cn.extras.frames = A.frames;
  }
  g.json.scene = 0;
  return { bytes: g.bytes(), cards: cards.length, lights: nL, maps, animated };
}
export type { Light };
