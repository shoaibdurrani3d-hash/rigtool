// Export for Blender (round 10a): the scene as a glTF 2.0 binary (.glb) - Blender opens it with its built-in importer (also Unity, Godot).
// Every object becomes a cut-out CARD (a quad with its art as a transparent PNG; its normal map when it has Maps): each tree / rock /
// house, each generator item, each object of an imported SVG drawing. Layout "ground": each card stands at the distance where its base
// touches the ground, scaled so that from the camera it looks exactly like the Tooner frame (the picture is unchanged, but it has real
// depth: lights, shadows, camera moves work). Layout "layers": cards stacked by Depth (multiplane). Plus the camera (lens in mm, eye
// height), the lights (KHR_lights_punctual) and a ground plane to catch shadows (the Blender add-on makes it a shadow catcher).
import type { Light, Motion, Scene, SceneNode, ShapeNode } from "../core/types";
import { affApply, affInv, affMul, affOf, geomBox, paintShape, strokePad, worldAff, type Aff } from "../core/geom";
import { applyPose, poseNode } from "../core/anim";
import { POINT_DEFORM, deformPts, deformShape, type DefCtx } from "../core/deform";
import { specFor } from "../core/objmaps";
import { DEFORM, PHYS, effectOf, freezeTime, modIndex, type WindMod } from "../core/mods";
import { bob, drift, noise1, seedOf, swayBend, twinkle } from "../core/motion";
import { physicsAt } from "../core/physics";
import { applySun, kelvinRGB } from "../core/sun";
import { isGuide } from "./assetTemplates";
import { renderMaps, type MapArt } from "../render/objmapGen";

export interface GlbOpts { layout: "ground" | "layers"; tex: number; lights: boolean; maps: boolean; lens: number; eye: number; anim: boolean }
export const GLB_DEF: GlbOpts = { layout: "ground", tex: 1024, lights: true, maps: true, lens: 50, eye: 1.6, anim: true };
const PHYS_T = new Set<string>(PHYS);
const SKIP = /(cast shadow|light cone|light pool|light shape|shadow shape)$/i;      // 2D lighting fakes: Blender makes the real thing

// copy = an Echo / Repeater copy of card `src` (round 10e): pre = the Repeater step on node id (in its parent's space), dt = Echo: node id
// plays this many seconds earlier, alpha = how faint it is
interface Card { name: string; art: MapArt; owner: SceneNode; W: Aff; order: number; depth: number; copy?: { src: number; pre?: { id: string; M: Aff }; dt?: { id: string; s: number }; alpha: number } }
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
  // rows of [left, right] points top to bottom (a card laid in perspective, or a standing card cut in rows so it can bend: nv = its normal);
  // targets = morph targets (shape keys): per vertex displacement
  strip(name: string, rows: number[][][], material: number, nv = [0, 1, 0], targets?: Float32Array[], names?: string[]): number {
    const n = rows.length, K = rows[0].length, V = n * K, pos = new Float32Array(V * 3), uv = new Float32Array(V * 2), nrm = new Float32Array(V * 3), tan = new Float32Array(V * 4), idx: number[] = [];      // rows of K points (a grid)
    rows.forEach((row, r) => row.forEach((pt, k) => {
      const i = r * K + k; pos.set(pt, i * 3); uv.set([k / (K - 1), r / (n - 1)], i * 2); nrm.set(nv, i * 3); tan.set([1, 0, 0, 1], i * 4);
      if (r && k) idx.push(i - K - 1, i - 1, i, i - K - 1, i, i - K);
    }));
    const prim: Record<string, unknown> = { attributes: { POSITION: this.acc(pos, "VEC3", 34962, true), NORMAL: this.acc(nrm, "VEC3", 34962), TEXCOORD_0: this.acc(uv, "VEC2", 34962), TANGENT: this.acc(tan, "VEC4", 34962) }, indices: this.acc(new Uint16Array(idx), "SCALAR", 34963), material };
    if (targets?.length) prim.targets = targets.map((d) => ({ POSITION: this.acc(d, "VEC3", 34962, true) }));
    this.json.meshes.push({ name, primitives: [prim], ...(targets?.length ? { weights: targets.map(() => 0), extras: { targetNames: names ?? targets.map((_, i) => "Key " + i) } } : {}) });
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
  // motion inside an object (round 10c): ref = the shape whose own motion (bob / rise / drift / flicker / twinkle - a generator item's parts
  // share it) moves the card; sway = the shape whose wind sway / fire lick bends it (two shape keys: bend right / left, cut in rows)
  type Ref = { nd: ShapeNode; rel: Aff };
  // the frames sampled (also the deformers' shape keys: one per sampled frame, at most 120 - in between they blend)
  const A = scene0.anim, fps = A?.fps || 24, total = A?.frames || 240, step = Math.max(1, Math.ceil(total / 600)), frames: number[] = [];
  if (opt.anim && total > 0) for (let fr = 0; fr <= total; fr += step) frames.push(fr);
  const KD = Math.min(120, frames.length), dAt = (i: number) => (frames.length <= 1 ? 0 : (i * (KD - 1)) / (frames.length - 1));      // sample i -> deform key (fractional)
  const dSamp = new Set<number>(); for (let j = 0; j < KD; j++) dSamp.add(KD <= 1 ? 0 : Math.round((j * (frames.length - 1)) / (KD - 1)));
  // deformers on an object or its parents (as the renderer: parents first), only those that move points
  const defsOf = (n: SceneNode): DefCtx[] => { const out: DefCtx[] = []; for (let q: SceneNode | undefined = n; q; q = q.parent ? scene.nodes[q.parent] : undefined) { const l = MI?.get(q.id)?.filter((x) => POINT_DEFORM.has(x.m.type)).map((x) => ({ m: x.m, target: q!.id, i: x.i })); if (l?.length) out.unshift(...l); } return out; };
  // Repeater copies (always) + Echo trails (with the timeline): more cards, behind the original, sharing its picture
  const DEF_T = new Set<string>(DEFORM), nOrig = cards.length;
  for (let i = 0; i < nOrig; i++) {
    const c = cards[i];
    for (let q: SceneNode | undefined = c.owner; q; q = q.parent ? scene.nodes[q.parent] : undefined) {
      for (const { m } of MI?.get(q.id) ?? []) {
        const p = m.p, Pq = q.parent && scene.nodes[q.parent] ? worldAff(scene, scene.nodes[q.parent], false) : ([1, 0, 0, 1, 0, 0] as Aff);
        if (m.type === "repeater") {
          const cnt = Math.max(1, Math.min(60, Math.round(Number(p.count) || 1))), px = q.t.x, py = q.t.y;
          for (let k = 1; k < cnt; k++) {
            const sc = Math.pow(Number(p.scale) || 1, k), a = ((Number(p.rot) || 0) * k * Math.PI) / 180, co = Math.cos(a) * sc, si = Math.sin(a) * sc, tx = px + (Number(p.dx) || 0) * k, ty = py + (Number(p.dy) || 0) * k;
            const T: Aff = [co, si, -si, co, tx - (co * px - si * py), ty - (si * px + co * py)], fo = Math.max(0, 1 - (Number(p.fade) || 0) * k);
            if (fo > 0) cards.push({ ...c, name: `${c.name} copy ${k}`, W: affMul(affMul(Pq, T), affMul(affInv(Pq), c.W)), order: c.order - 0.001 * k, copy: { src: i, pre: { id: q.id, M: T }, alpha: fo } });
          }
        } else if (m.type === "echo" && frames.length > 1) {
          const n = Math.max(1, Math.min(20, Math.round(Number(p.count) || 4))), dly = (Number(p.delay) || 2) / fps, dec = Number(p.decay ?? 0.5);
          for (let k = 1; k <= n; k++) cards.push({ ...c, name: `${c.name} echo ${k}`, order: c.order - 0.001 * k, copy: { src: i, dt: { id: q.id, s: k * dly }, alpha: Math.pow(dec, k) } });
        }
      }
    }
  }
  // outline-changing deformers (trim / taper / boil / simplify / mirror) - a flipbook: the art at up to 48 moments in one picture, the add-on
  // steps through its cells (in glTF: KHR_texture_transform on cell 0)
  const chainDefs = (Sx: Scene, MIx: ReturnType<typeof modIndex> | null, nd: SceneNode): DefCtx[] => { const out: DefCtx[] = []; for (let q: SceneNode | undefined = nd; q; q = q.parent ? Sx.nodes[q.parent] : undefined) { const l = MIx?.get(q.id)?.filter((x) => DEF_T.has(x.m.type)).map((x) => ({ m: x.m, target: q!.id, i: x.i })); if (l?.length) out.unshift(...l); } return out; };
  const FN = Math.min(48, frames.length), fSamp = Array.from({ length: FN }, (_, j) => (FN <= 1 ? 0 : Math.round((j * (frames.length - 1)) / (FN - 1))));
  const shared = new Map<number, { tex: number; flip?: { cols: number; rows: number } }>();
  let texT = false;
  const mbOf = (n: SceneNode) => { for (let q: SceneNode | undefined = n; q; q = q.parent ? scene.nodes[q.parent] : undefined) if (scene0.anim?.layers?.[q.id]?.mb) return true; return false; };      // motion blur layers
  interface AnimCard {
    node: number; z: number; id: string; W0: Aff; T0: number[]; ci: number; ground?: { zMid: number; cx: number; cy: number }; ref?: Ref; copy?: Card["copy"];
    sway?: Ref & { tg: Float32Array[]; acc: number[]; fl: number };      // fl = flutter targets (4 more: cos +/-, sin +/-)
    def?: { ctx: DefCtx[]; pts: [number, number][]; tg: Float32Array[]; acc: number[]; off: number };      // the grid's art-space points; off = its first target
  }
  const anim: AnimCard[] = [], nodeOf: (number | undefined)[] = [];
  const isSway = (m: Motion) => m.type === "sway", isMove = (m: Motion) => m.type !== "sway";
  const windOn = (n: SceneNode) => { for (let q: SceneNode | undefined = n; q; q = q.parent ? scene.nodes[q.parent] : undefined) if (MI?.get(q.id)?.some((x) => x.m.type === "wind")) return true; return false; };
  const hOf = (r: Ref) => { const b = geomBox(r.nd.geom); return (b.y1 - b.y0) * Math.sqrt(Math.abs(r.rel[0] * r.rel[3] - r.rel[1] * r.rel[2])); };
  for (let ci = 0; ci < cards.length; ci++) {
    const c = cards[ci];
    const b = c.art.box, corners = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => affApply(c.W, x, y));
    const bb = { x0: Math.min(...corners.map((q) => q[0])), y0: Math.min(...corners.map((q) => q[1])), x1: Math.max(...corners.map((q) => q[0])), y1: Math.max(...corners.map((q) => q[1])) };
    const z = zOf(c, bb); placed.push({ bb, z });
    // its art (and maps) as pictures, the same box
    const src = c.copy ? c.copy.src : ci, flipOn = frames.length > 1 && cards[src].art.list.some((q) => chainDefs(scene, MI, q.nd).some((x) => !POINT_DEFORM.has(x.m.type)));
    let flipArts: { nd: ShapeNode; rel: Aff }[][] | null = null;
    if (flipOn && !c.copy) {      // the deformed art at each flipbook moment; the card's box covers them all
      flipArts = [];
      let fx0 = Infinity, fy0 = Infinity, fx1 = -Infinity, fy1 = -Infinity;
      for (const fi of fSamp) {
        const St = applySun(applyPose(scene0, frames[fi])).scene, MIs = St.mods?.length ? modIndex(St) : null, tt = frames[fi] / fps, list: { nd: ShapeNode; rel: Aff }[] = [];
        for (const q of c.art.list) {
          const nd0 = (St.nodes[q.nd.id] as ShapeNode | undefined) ?? q.nd, r = deformShape(St, nd0, chainDefs(St, MIs, nd0), tt), nd = r ? ({ ...nd0, geom: r.geom, ...(r.fill !== undefined ? { fill: r.fill } : {}), ...(r.stroke !== undefined ? { stroke: r.stroke } : {}) } as ShapeNode) : nd0;
          list.push({ nd, rel: q.rel });
          const gb = geomBox(nd.geom), pd = strokePad(nd.stroke) + (nd.blur ?? 0) * 2.2;
          for (const [u, v] of [[gb.x0 - pd, gb.y0 - pd], [gb.x1 + pd, gb.y0 - pd], [gb.x0 - pd, gb.y1 + pd], [gb.x1 + pd, gb.y1 + pd]]) { const [X, Y] = affApply(q.rel, u, v); fx0 = Math.min(fx0, X); fy0 = Math.min(fy0, Y); fx1 = Math.max(fx1, X); fy1 = Math.max(fy1, Y); }
        }
        flipArts.push(list);
      }
      if (fx1 > fx0 && fy1 > fy0) { b.x0 = Math.min(b.x0, fx0); b.y0 = Math.min(b.y0, fy0); b.x1 = Math.max(b.x1, fx1); b.y1 = Math.max(b.y1, fy1); }
    }
    const sp = opt.maps && !flipOn ? specFor(c.owner, auto, MI?.get(c.owner.id)) : null;
    const res = Math.max(16, Math.min(opt.tex, Math.ceil(Math.max(b.x1 - b.x0, b.y1 - b.y0) * 2)));
    const hit = c.copy ? shared.get(src) : undefined;
    const mo = sp && !c.copy ? renderMaps(c.art, sp, res) : null, cols = flipArts ? Math.ceil(Math.sqrt(flipArts.length)) : hit?.flip?.cols ?? 1, rows = flipArts ? Math.ceil(flipArts.length / cols) : hit?.flip?.rows ?? 1;
    const s = mo ? mo.s : Math.min(res, 4096 / cols - 4) / Math.max(b.x1 - b.x0, b.y1 - b.y0), W = mo ? mo.W : Math.max(4, Math.ceil((b.x1 - b.x0) * s) + 4), H = mo ? mo.H : Math.max(4, Math.ceil((b.y1 - b.y0) * s) + 4), x0 = mo ? mo.x0 : b.x0 - 2 / s, y0 = mo ? mo.y0 : b.y0 - 2 / s;
    let tex: number, flip: { cols: number; rows: number } | undefined;
    if (hit) { tex = hit.tex; flip = hit.flip; }      // an Echo / Repeater copy: the original's picture
    else {
      const cv = new OffscreenCanvas(W * cols, H * rows), x = cv.getContext("2d")!;
      (flipArts ?? [c.art.list]).forEach((list, k) => {
        const ox = (k % cols) * W, oy = Math.floor(k / cols) * H;
        for (const q of list) { x.setTransform(s, 0, 0, s, ox - x0 * s, oy - y0 * s); x.transform(q.rel[0], q.rel[1], q.rel[2], q.rel[3], q.rel[4], q.rel[5]); x.globalAlpha = Math.max(0, Math.min(1, q.nd.opacity ?? 1)); paintShape(x, q.nd.geom, q.nd.fill, q.nd.stroke, (q.nd.blur ?? 0) * s); }
      });
      tex = g.image(await toPng(cv), c.name); if (flipArts) flip = { cols, rows };
      shared.set(ci, { tex, flip });
    }
    const bct: Record<string, unknown> = { index: tex };
    if (flip) { bct.extensions = { KHR_texture_transform: { offset: [0, 0], scale: [1 / flip.cols, 1 / flip.rows] } }; texT = true; }
    const mat: Record<string, unknown> = { name: c.name, pbrMetallicRoughness: { baseColorTexture: bct, ...(c.copy ? { baseColorFactor: [1, 1, 1, Math.round(c.copy.alpha * 1000) / 1000] } : {}), metallicFactor: 0, roughnessFactor: 0.9 }, alphaMode: "BLEND", doubleSided: true };
    if (mo) {
      const nc = new OffscreenCanvas(W, H), nx = nc.getContext("2d")!, im = nx.createImageData(W, H);
      for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) { const i = (yy * W + xx) * 4, o = (yy * W * 2 + xx) * 4; im.data[i] = mo.data[o]; im.data[i + 1] = mo.data[o + 1]; im.data[i + 2] = mo.data[o + 2]; im.data[i + 3] = 255; }
      nx.putImageData(im, 0, 0); mat.normalTexture = { index: g.image(await toPng(nc), c.name + " normal"), scale: sp!.depth }; maps++;
    }
    (g.json.materials as unknown[]).push(mat);
    // the card: the picture's box (with its padding) through the camera at distance z
    const flat = opt.layout === "ground" && c.depth > 0 && bb.x1 - bb.x0 > FW * 0.6 && bb.y1 > hy + 2 && bb.y0 > hy - FH * 0.12;      // a ground band (grass, hills, road; not a skyline / mountains): laid on the ground in perspective
    const ref = c.art.list.find((q) => q.nd.motion?.some(isMove));
    if (flat) {      // rows: each picture row at the ground distance of its screen row (Blender's shadows fall on it), far rows standing at the horizon
      const N = 24, rows: number[][][] = [];
      for (let r = 0; r <= N; r++) {
        const py = y0 + (H / s) * (r / N), [lx, ly] = affApply(c.W, x0, py), [rx] = affApply(c.W, x0 + W / s, py), zr = groundZ(ly);
        rows.push([P3(lx, ly, zr), P3(rx, ly, zr)]);
      }
      const ni = g.node({ name: c.name, mesh: g.strip(c.name, rows, g.json.materials.length - 1), extras: { toonerDepth: c.depth, toonerGroundCard: true } });
      const gcx = (bb.x0 + bb.x1) / 2, gcy = Math.max(hy + 4, (bb.y0 + bb.y1) / 2);      // a ground band moves at the distance of its middle
      anim.push({ node: ni, z, id: c.owner.id, W0: c.W, T0: [0, 0, 0], ci, ground: { zMid: groundZ(gcy), cx: gcx, cy: gcy }, ref, copy: c.copy });
    } else {
      const T0 = [fwV[0] * z, h + fwV[1] * z, fwV[2] * z], loc = (px: number, py: number) => { const [wx, wy] = affApply(c.W, px, py); return [((wx - cx) * z) / f, (-(wy - cy) * z) / f, 0]; };
      // wind sway / fire lick: the tallest swaying shape (a Wind modifier on it or a parent: the tallest shape); deformers: a grid
      const sws = c.art.list.filter((q) => q.nd.motion?.some(isSway) || q.nd.motion?.some((m) => m.type === "flicker"));
      const swRef = frames.length ? (sws.length ? sws : windOn(c.owner) ? c.art.list : []).reduce<Ref | undefined>((a, q) => (!a || hOf(q) > hOf(a) ? q : a), undefined) : undefined;
      const dctx = frames.length > 1 && !flip ? defsOf(c.owner) : [];
      let mesh: number, sway: AnimCard["sway"], def: AnimCard["def"];
      if (swRef || dctx.length) {      // cut in rows (a grid with deformers); shape keys per vertex
        const NY = dctx.length ? 12 : 10, NX = dctx.length ? 12 : 1, rows: number[][][] = [], pts: [number, number][] = [], wys: number[] = [];
        for (let r = 0; r <= NY; r++) { const row: number[][] = []; for (let k = 0; k <= NX; k++) { const px = x0 + (W / s) * (k / NX), py = y0 + (H / s) * (r / NY); row.push(loc(px, py)); pts.push([px, py]); wys.push(affApply(c.W, px, py)[1]); } rows.push(row); }
        const V = pts.length, tg: Float32Array[] = [], names: string[] = [];
        let fl = 0;
        if (swRef) {      // sway: x grows with the square of the height above the root (1 px of tip bend, scaled once sampled); flutter: a ripple up the plant
          const sm = swRef.nd.motion?.find((m) => m.type === "sway" || m.type === "flicker") as { type: string; root?: number; h?: number; flutter?: number; amount?: number } | undefined, sb = geomBox(swRef.nd.geom), Mw = affMul(c.W, swRef.rel);
          const ryW = affApply(Mw, (sb.x0 + sb.x1) / 2, sm?.root ?? sb.y1)[1], hW = Math.max(1e-3, (sm?.h ?? sb.y1 - sb.y0) * Math.sqrt(Math.abs(Mw[0] * Mw[3] - Mw[1] * Mw[2])));
          const amp = sm?.type === "sway" ? (sm.flutter ?? 0) * hW * 0.025 : sm?.type === "flicker" ? hW * 0.02 * (sm.amount ?? 0) : 0.3 * hW * 0.025;      // world px (as the renderer)
          const tR = new Float32Array(V * 3), tL = new Float32Array(V * 3), F = [0, 1, 2, 3].map(() => new Float32Array(V * 3));
          for (let i = 0; i < V; i++) { const u0 = Math.max(0, Math.min(1.4, (ryW - wys[i]) / hW)), u = u0 * u0, d = (u * z) / f; tR[i * 3] = d; tL[i * 3] = -d; const cs = Math.cos(wys[i] * 0.035), sn = Math.sin(wys[i] * 0.035); F[0][i * 3] = d * amp * cs; F[1][i * 3] = -d * amp * cs; F[2][i * 3] = d * amp * sn; F[3][i * 3] = -d * amp * sn; }
          tg.push(tR, tL); names.push("Sway right", "Sway left");
          if (amp > 1e-3) { tg.push(...F); names.push("Flutter a+", "Flutter a-", "Flutter b+", "Flutter b-"); fl = 4; }
          sway = { ...swRef, tg: [tR, tL, ...(fl ? F : [])], acc: [], fl };
        }
        const off = tg.length;
        if (dctx.length) { for (let j = 0; j < KD; j++) { tg.push(new Float32Array(V * 3)); names.push("Deform " + j); } def = { ctx: dctx, pts, tg: tg.slice(off), acc: [], off }; }
        mesh = g.strip(c.name, rows, g.json.materials.length - 1, [0, 0, 1], tg, names);
        const ta = (g.json.meshes[mesh] as { primitives: { targets: { POSITION: number }[] }[] }).primitives[0].targets.map((q) => q.POSITION);
        if (sway) sway.acc = ta.slice(0, 2 + fl);
        if (def) def.acc = ta.slice(off);
      } else mesh = g.quad(c.name, [[x0, y0], [x0 + W / s, y0], [x0 + W / s, y0 + H / s], [x0, y0 + H / s]].map(([px, py]) => loc(px, py)), g.json.materials.length - 1);
      const ext: Record<string, unknown> = { toonerDepth: c.depth };
      if (flip) ext.toonerFlip = { cols: flip.cols, rows: flip.rows, at: frames.map((_, i) => Math.round((i * (FN - 1)) / Math.max(1, frames.length - 1))) };      // the cell shown at each sampled frame
      if (mbOf(c.owner)) ext.toonerMB = true;
      const ni = g.node({ name: c.name, mesh, translation: T0, rotation: qCam, extras: ext });
      anim.push({ node: ni, z, id: c.owner.id, W0: c.W, T0, ci, ref, sway, def, copy: c.copy }); if (!c.copy) nodeOf[ci] = ni;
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
  // lights that may change over time (round 10c): user lights (keyed position / strength / colour / angle), the sun, Sun & time, lamps
  // drawn in moving objects (children of their card; they fade with it)
  type LT = { node: number; I: number; C: number[] } & ({ kind: "user"; lid: string; z: number } | { kind: "sun"; lid: string } | { kind: "time" } | { kind: "auto"; k: number });
  const LTs: LT[] = [];
  if (opt.lights) {
    const L: Record<string, unknown>[] = [], depthAt = (px: number, py: number) => { let best = -1, z = (f * h) / (FH * 0.3); for (const p of placed) if (px >= p.bb.x0 && px <= p.bb.x1 && py >= p.bb.y0 && py <= p.bb.y1 && p.z < 300 && p.z > best) { best = p.z; z = p.z - 0.05; } if (best < 0 && py > hy + 2) z = groundZ(py); return z; };
    for (const q of scene.lights ?? []) {
      if (!q.on) continue;
      const col = q.kelvin ? kelvinRGB(q.kelvin) : hex(q.color);
      if (q.type === "sun") {
        const a = (q.angle * Math.PI) / 180, d: [number, number, number] = [-Math.cos(a), Math.sin(a), -0.6];      // toward where it shines
        L.push({ type: "directional", name: q.name || "Sun", color: col, intensity: 3 * q.intensity });
        LTs.push({ kind: "sun", lid: q.id, I: 3 * q.intensity, C: col, node: g.node({ name: q.name || "Sun", rotation: lookQuat(d), extensions: { KHR_lights_punctual: { light: L.length - 1 } } }) }); nL++; continue;
      }
      const z = depthAt(q.x, q.y), pos = P3(q.x, q.y, z), rw = (q.radius * z) / f;
      const lt: Record<string, unknown> = { type: q.type === "spot" ? "spot" : "point", name: q.name || "Lamp", color: col, intensity: Math.max(1, q.intensity * 40 * rw * rw), range: rw * 1.5 };
      let rot: [number, number, number, number] | undefined;
      if (q.type === "spot") { const a = (q.angle * Math.PI) / 180; lt.spot = { innerConeAngle: ((q.inner ?? q.spread * 0.6) * Math.PI) / 180, outerConeAngle: (Math.max(1, Math.min(89, q.spread)) * Math.PI) / 180 }; rot = lookQuat([Math.cos(a), -Math.sin(a), 0]); }
      L.push(lt); LTs.push({ kind: "user", lid: q.id, z, I: lt.intensity as number, C: col, node: g.node({ name: q.name || "Lamp", translation: pos, ...(rot ? { rotation: rot } : {}), extensions: { KHR_lights_punctual: { light: L.length - 1 } }, extras: { toonerSoft: q.occ?.soft ?? 0.3 } }) }); nL++;
    }
    if (scene.autoLights !== false) for (let ci = 0; ci < cards.length; ci++) {      // lamps / fires drawn in the scene light it (as in Tooner): a point light at each lamp glass / flame
      const c = cards[ci]; if (c.copy) continue;
      for (const q of c.art.list) {
        const nm = q.nd.name; if (!/(lamp glass|· flame)$/.test(nm)) continue;
        const bx = geomBox(q.nd.geom), M = affMul(c.W, q.rel), [px, py] = affApply(M, (bx.x0 + bx.x1) / 2, (bx.y0 + bx.y1) / 2), z = placed[ci].z - 0.08;
        const hpx = (bx.y1 - bx.y0) * Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])), fire = nm.endsWith("flame"), rw = (Math.max(40, hpx * (fire ? 6 : 12)) * z) / f;
        const I = Math.max(1, (fire ? 1 : 0.6) * 40 * rw * rw), C = hex(q.nd.glow?.color ?? "#ffd27a"), par = nodeOf[ci];
        L.push({ type: "point", name: fire ? "Fire" : "Lamp", color: C, intensity: I, range: rw * 1.5 });
        const lw: Record<string, unknown> = { name: (fire ? "Fire" : "Lamp") + " light", extensions: { KHR_lights_punctual: { light: L.length - 1 } }, extras: { toonerSoft: 0.3 } };
        if (par === undefined) { lw.translation = P3(px, py, z); g.node(lw); }
        else {      // a child of its card (moves with it): in the card's frame, toward the camera
          const zc = placed[ci].z; lw.translation = [((px - cx) * z) / f, (-(py - cy) * z) / f, zc - z];
          const li = g.node(lw, false), pn = g.json.nodes[par] as { children?: number[] }; (pn.children ??= []).push(li);
          const k = anim.findIndex((a) => a.node === par); if (k >= 0) LTs.push({ kind: "auto", k, I, C, node: li });
        }
        nL++;
        if (nL > 64) break;
      }
    }
    if (st && !(scene.lights ?? []).some((q) => q.on && q.type === "sun")) {      // Sun & time without a sun light: its sun / moon
      const d: [number, number, number] = [-(st.x - cx), (st.y - cy) * 0.5 - FH * 0.2, -FW * 0.5];      // from the sun toward the scene (down)
      L.push({ type: "directional", name: "Sun & time", color: hex(st.color), intensity: 3 * Math.max(0.05, st.level) });
      LTs.push({ kind: "time", I: 3 * Math.max(0.05, st.level), C: hex(st.color), node: g.node({ name: "Sun & time", rotation: lookQuat(d), extensions: { KHR_lights_punctual: { light: L.length - 1 } } }) }); nL++;
    }
    if (L.length) { g.json.extensionsUsed = ["KHR_lights_punctual"]; g.json.extensions = { KHR_lights_punctual: { lights: L } }; }
  }
  // ---- animation: the timeline sampled frame by frame (keyframes, modifier motion, physics, each item's own motion, wind sway as shape
  // keys, lights + Sun & time), the Tooner camera as a 3D camera move. No timeline: 10 s of the scene's own motion (sway, drift, fire...)
  if (frames.length) {
    const zs = anim.filter((a) => !a.ground && Math.abs((scene.nodes[a.id]?.depth ?? 1) - 1) < 0.25).map((a) => a.z).sort((a, b) => a - b), zRef = zs.length ? zs[zs.length >> 1] : 10;      // the main plane's distance
    const qmul = (a: number[], b: number[]) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
    type PH = ReturnType<typeof physicsAt>;
    const physOn = (scene0.mods ?? []).some((m) => m.on && PHYS_T.has(m.type)), phC = new Map<number, PH>(), phAt = (tm: number): PH => { if (!physOn) return null; const k = Math.floor(tm * fps + 1e-6); if (!phC.has(k)) phC.set(k, physicsAt(scene0, k)); return phC.get(k)!; };
    const gp = (scene0.mods ?? []).find((m) => m.on && !m.targets.length && m.type === "posterize"), gpf = gp ? Math.max(1, Number(gp.p.fps) || 8) : 0;
    // world matrix with modifier motion + physics on it and its parents, each at its own time (as the renderer, top down: Posterize steps
    // a subtree's clock, Time freeze stops it, Stagger plays its keys later); op = modifier fades, wind = the nearest Wind modifier, tm = its time
    const worldEff = (St: Scene, n: SceneNode, MIt: ReturnType<typeof modIndex> | null, t: number, pre?: Aff, cp?: Card["copy"]) => {
      const chain: SceneNode[] = []; for (let q: SceneNode | undefined = n; q; q = q.parent ? St.nodes[q.parent] : undefined) chain.unshift(q);
      let m: Aff = [1, 0, 0, 1, 0, 0], op = 1, wind: WindMod | undefined, tm = gpf ? Math.floor(t * gpf + 1e-6) / gpf : t, df = 0;
      for (const q0 of chain) {
        const ml = MIt?.get(q0.id);
        if (cp?.dt && cp.dt.id === q0.id) tm = Math.max(0, tm - cp.dt.s);      // an Echo copy: this subtree earlier
        const po = ml?.find((x) => x.m.type === "posterize"); if (po) { const pf = Math.max(1, Number(po.m.p.fps) || 8); tm = Math.floor(tm * pf + 1e-6) / pf; }
        const fz = ml?.find((x) => x.m.type === "freeze"); if (fz) tm = freezeTime(tm, fz.m.p, fps);
        const e = ml ? effectOf(St, q0.id, ml, tm) : null; df += e?.df ?? 0;
        const q = (df || Math.abs(tm - t) > 1e-9) && St.anim?.tracks[q0.id] ? poseNode(St, q0, tm * fps + df) : q0, p = phAt(tm)?.get(q0.id);
        let a = affOf(e || p ? { ...q.t, x: q.t.x + (e?.dx ?? 0) + (p?.dx ?? 0), y: q.t.y + (e?.dy ?? 0) + (p?.dy ?? 0), rot: q.t.rot + (e?.drot ?? 0) + (p?.drot ?? 0), sx: q.t.sx * (1 + (e?.ds ?? 0)) * (e?.sx ?? 1), sy: q.t.sy * (1 + (e?.ds ?? 0)) * (e?.sy ?? 1) } : q.t);
        if (pre && q0 === n) a = affMul(pre, a);
        if (cp?.pre && cp.pre.id === q0.id) a = affMul(cp.pre.M, a);      // a Repeater copy: its step
        m = affMul(m, a);
        if (e) { op *= e.op; if (e.wind) wind = e.wind; }
      }
      return { m, op, wind, tm };
    };
    const seedFor = (nd: ShapeNode) => seedOf(nd.gi !== undefined && nd.parent ? nd.parent + ":" + nd.gi : nd.id);
    // a shape's own motion (as the renderer draws it): L = its world matrix, changed in place; returns the opacity factor
    const ownMotion = (nd: ShapeNode, L: Aff, t: number): number => {
      let o = 1; const b = geomBox(nd.geom), seed = seedFor(nd);
      for (const mo of nd.motion ?? []) {
        if (mo.type === "twinkle") o *= twinkle(t, mo.amount, mo.speed, seed);
        else if (mo.type === "bob") L[5] += bob(t, mo.height, mo.speed, seed);
        else if (mo.type === "rise") { const Hh = Math.max(1, mo.height), pp = (((t * mo.speed) / Hh + seed + (mo.phase ?? 0)) % 1 + 1) % 1; L[5] -= pp * Hh; L[4] += Math.sin(t * 1.7 + seed * 6.283 + (mo.phase ?? 0) * 9) * Hh * 0.06; o *= Math.sin(pp * Math.PI); }
        else if (mo.type === "flicker") { const ph = (mo.phase ?? 0) * 7.1, sy = 1 + mo.amount * (noise1(t * mo.speed * 3 + seed * 13 + ph) - 0.5) * 0.9, sx = 1 - (sy - 1) * 0.6, ry = mo.root ?? b.y1; const M = affMul(L, [sx, 0, 0, sy, 0, ry - sy * ry]); for (let i = 0; i < 6; i++) L[i] = M[i]; o *= 0.86 + 0.14 * noise1(t * mo.speed * 5 + seed * 7 + ph + 40); }
        else if (mo.type === "drift" && mo.speed) { const sc = Math.sqrt(Math.abs(L[0] * L[3] - L[1] * L[2])), half = ((b.x1 - b.x0) / 2) * sc, x = affApply(L, (b.x0 + b.x1) / 2, 0)[0]; L[4] += drift(x, t, mo.speed, -half, FW + half) - x; }
      }
      return o;
    };
    const tr = anim.map(() => ({ T: [] as number[], R: [] as number[], S: [] as number[], A: [] as number[], B: [] as number[], F: [] as number[], moved: false, faded: false, bent: false, deformed: false }));
    const base = scene.look.grade, gr = { sky: [] as number[], exp: [] as number[], sat: [] as number[], tint: [] as number[], ta: [] as number[] };
    const cam = { T: [] as number[], moved: false }, lt = LTs.map(() => ({ T: [] as number[], R: [] as number[], I: [] as number[], C: [] as number[], moved: false, turned: false, changed: false }));
    for (let fi = 0; fi < frames.length; fi++) {
      const fr = frames[fi], { scene: St, st: sunT } = applySun(applyPose(scene0, fr)), t = fr / fps, MIt = St.mods?.length ? modIndex(St) : null;
      const alphaOf: number[] = [], gd = St.look.grade;
      gr.sky.push(...hex(St.frame.bg ?? "#000000")); gr.exp.push(gd.exposure - base.exposure); gr.sat.push(gd.saturation); gr.tint.push(...hex(gd.tint ?? "#ffffff")); gr.ta.push(gd.tintAmount ?? 0);      // Sun & time: sky + colour grade
      anim.forEach((a, k) => {
        const n = St.nodes[a.id], o = tr[k];
        if (!n) { o.T.push(...a.T0); o.R.push(...qCam); o.S.push(1, 1, 1); o.A.push(1); o.B.push(0); o.F.push(0, 0); alphaOf[k] = 1; return; }
        let pre: Aff | undefined;
        if (n.kind === "group" && n.gen?.asset === "moon" && sunT && n.children.length) { const c0 = St.nodes[n.children[0]]; if (c0) pre = [1, 0, 0, 1, sunT.x - c0.t.x, sunT.y - c0.t.y]; }      // the drawn sun / moon travels with Sun & time
        const we = worldEff(St, n, MIt, t, pre, a.copy), tm = we.tm; let Wt = we.m, op = we.op, bend = 0, fa = 0, fb = 0;
        if (a.ref) { const L = affMul(Wt, a.ref.rel); op *= ownMotion(a.ref.nd, L, tm); Wt = affMul(L, affInv(a.ref.rel)); }      // the item's own motion
        if (a.def && dSamp.has(fi)) {      // deformers: the grid through each (in its target's space), one shape key per sampled frame
          const d = a.def, arr = d.tg[Math.round(dAt(fi))]; let P = d.pts;
          for (const c of d.ctx) { const T = scene.nodes[c.target]; if (!T) continue; const M = affMul(affInv(worldAff(scene, T, false)), a.W0), Mi = affInv(M); P = deformPts(St, P.map(([x, y]) => affApply(M, x, y)), c, tm).map(([x, y]) => affApply(Mi, x, y)); }
          P.forEach(([x, y], v) => { const [wx, wy] = affApply(a.W0, x, y), [ox, oy] = affApply(a.W0, d.pts[v][0], d.pts[v][1]); arr[v * 3] = ((wx - ox) * a.z) / f; arr[v * 3 + 1] = (-(wy - oy) * a.z) / f; if (Math.abs(wx - ox) + Math.abs(wy - oy) > 0.05) o.deformed = true; });
        }
        if (a.sway) {      // wind sway (its own, or a Wind modifier on it / a parent) or a flame licking sideways: the tip's bend (frame px)
          const nd = a.sway.nd, Ls = affMul(Wt, a.sway.rel), b = geomBox(nd.geom), scL = Math.sqrt(Math.abs(Ls[0] * Ls[3] - Ls[1] * Ls[2]));
          const sm = nd.motion?.find((m) => m.type === "sway") as Extract<Motion, { type: "sway" }> | undefined, wc = we.wind;
          const sw = sm ?? (wc && wc.objBend > 0 ? { strength: wc.objBend, stiffness: wc.objStiff, root: undefined, h: undefined } : undefined), wnd = wc?.w ?? St.wind ?? { strength: 0, direction: 1, gustSize: 600, gustSpeed: 120 };
          const fl = nd.motion?.find((m) => m.type === "flicker") as Extract<Motion, { type: "flicker" }> | undefined;
          let on = true;
          if (sw && sw.strength > 0 && wnd.strength > 0) { const hl = sw.h ?? b.y1 - b.y0, rx = affApply(Ls, (b.x0 + b.x1) / 2, sw.root ?? b.y1)[0]; bend = swayBend(wnd, rx, tm, hl * scL, sw.strength, sw.stiffness, seedFor(nd), wc?.heightResp ?? 0.6, wc ? wc.turb * 0.75 : 0.3); }
          else if (fl) { const hl = fl.h ?? b.y1 - b.y0; bend = hl * scL * fl.amount * 0.3 * (noise1(tm * fl.speed * 2.2 + seedFor(nd) * 5 + (fl.phase ?? 0) * 7.1 + 90) - 0.5) * 2; }
          else on = false;
          if (on && a.sway.fl) { const ph = tm * 7.3 + seedFor(nd) * 6.283; fa = Math.sin(ph); fb = Math.cos(ph); }      // the flutter ripple (as the renderer's shader: sin(time + seed + height))
        }
        o.F.push(fa, fb);
        const D = affMul(Wt, affInv(a.W0));      // the 2D change since the rest pose (frame px)
        alphaOf[k] = op; o.A.push(op); if (Math.abs(op - 1) > 1e-3) o.faded = true;
        if (a.ground) {      // a ground band: slides sideways at its middle's distance, toward / away from the camera as it moves down / up
          const [gx, gy] = affApply(D, a.ground.cx, a.ground.cy), ux = gx - a.ground.cx, nz = groundZ(Math.max(hy + 2, gy)), tx = (ux * a.ground.zMid) / f, tz = -(nz - a.ground.zMid);
          o.T.push(tx, 0, tz); o.R.push(0, 0, 0, 1); o.S.push(1, 1, 1); o.B.push(0); o.F.splice(-2, 2, 0, 0);
          if (Math.abs(tx) + Math.abs(tz) > 1e-4) o.moved = true; return;
        }
        const sc = a.z / f, L00 = D[0], L10 = D[1], L01 = D[2], L11 = D[3], m00 = L00, m01 = -L01, m10 = -L10, m11 = L11;      // in the card's own (x right, y up) frame
        const ux = L00 * cx + L01 * cy + D[4] - cx, uy = L10 * cx + L11 * cy + D[5] - cy, tx = sc * ux, ty = -sc * uy;
        const phi = Math.atan2(m10, m00), sx = Math.hypot(m00, m10) || 1e-6, sy = (m00 * m11 - m01 * m10) / sx;
        o.T.push(a.T0[0] + tx, a.T0[1] + ty * upV[1], a.T0[2] + ty * upV[2]);
        o.R.push(...qmul(qCam, [0, 0, Math.sin(phi / 2), Math.cos(phi / 2)])); o.S.push(sx, sy, 1); o.B.push(bend / sx); if (Math.abs(bend) > 1e-3) o.bent = true;
        if (Math.abs(tx) + Math.abs(ty) > 1e-4 || Math.abs(phi) > 1e-4 || Math.abs(sx - 1) + Math.abs(sy - 1) > 1e-4) o.moved = true;
      });
      const C = St.camera ?? { x: 0, y: 0, zoom: 1 }, k = Math.max(0.05, C.zoom ?? 1), dx = ((C.x ?? 0) * zRef) / f, dy = (-(C.y ?? 0) * zRef) / f, dz = zRef * (1 - 1 / k);      // pan = truck, zoom = dolly in
      cam.T.push(dx + fwV[0] * dz, h + dy * upV[1] + fwV[1] * dz, dy * upV[2] + fwV[2] * dz);
      if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 1e-4) cam.moved = true;
      LTs.forEach((q, i) => {      // the lights now
        const o = lt[i]; let I = q.I, Cc = q.C;
        if (q.kind === "auto") I = q.I * (alphaOf[q.k] ?? 1);
        else if (q.kind === "time") {
          if (sunT) { I = 3 * Math.max(0.05, sunT.level); Cc = hex(sunT.color); const d: [number, number, number] = [-(sunT.x - cx), (sunT.y - cy) * 0.5 - FH * 0.2, -FW * 0.5]; o.R.push(...lookQuat(d)); } else { I = 0; o.R.push(...lookQuat([0, -1, -1])); }
        } else {
          const Lq = (St.lights ?? []).find((l) => l.id === q.lid);
          if (!Lq || !Lq.on) { I = 0; if (q.kind === "user") o.T.push(...(g.json.nodes[q.node] as { translation: number[] }).translation); }
          else {
            Cc = Lq.kelvin ? kelvinRGB(Lq.kelvin) : hex(Lq.color); const an = (Lq.angle * Math.PI) / 180;
            if (q.kind === "sun") { I = 3 * Lq.intensity; o.R.push(...lookQuat([-Math.cos(an), Math.sin(an), -0.6])); }
            else { const rw = (Lq.radius * q.z) / f; I = Math.max(1, Lq.intensity * 40 * rw * rw); o.T.push(...P3(Lq.x, Lq.y, q.z)); if (Lq.type === "spot") o.R.push(...lookQuat([Math.cos(an), -Math.sin(an), 0])); }
          }
          if (q.kind === "sun" && (!Lq || !Lq.on)) o.R.push(...(((g.json.nodes[q.node] as { rotation?: number[] }).rotation) ?? [0, 0, 0, 1]));
        }
        o.I.push(I / Math.max(1e-6, q.I)); o.C.push(...Cc);
      });
    }
    const tAcc = g.acc(new Float32Array(frames.map((fr) => fr / fps)), "SCALAR", 0, true), samplers: unknown[] = [], channels: unknown[] = [];
    const add = (node: number, path: "translation" | "rotation" | "scale" | "weights", vals: number[], type: "VEC3" | "VEC4" | "SCALAR") => { samplers.push({ input: tAcc, output: g.acc(new Float32Array(vals), type, 0), interpolation: "LINEAR" }); channels.push({ sampler: samplers.length - 1, target: { node, path } }); };
    const varies = (v: number[], n: number) => { for (let i = n; i < v.length; i++) if (Math.abs(v[i] - v[i % n]) > 1e-4) return true; return false; };
    anim.forEach((a, k) => {
      const o = tr[k], nd = g.json.nodes[a.node] as { extras: Record<string, unknown> };
      if (o.moved) { add(a.node, "translation", o.T, "VEC3"); if (!a.ground) { add(a.node, "rotation", o.R, "VEC4"); add(a.node, "scale", o.S, "VEC3"); } }
      const fit = (arr: Float32Array, acc: number) => { const ac = g.json.accessors[acc] as { min: number[]; max: number[] }; ac.min = [Infinity, Infinity, Infinity]; ac.max = [-Infinity, -Infinity, -Infinity]; for (let j = 0; j < arr.length; j++) { ac.min[j % 3] = Math.min(ac.min[j % 3], arr[j]); ac.max[j % 3] = Math.max(ac.max[j % 3], arr[j]); } };
      if ((a.sway && o.bent) || (a.def && o.deformed)) {      // shape keys: sway (scaled to the largest bend, weights 0..1 right / left), flutter, deform (blend between neighbouring keys)
        const U = Math.max(1e-3, ...o.B.map(Math.abs)), nT = (a.sway ? 2 + a.sway.fl : 0) + (a.def ? KD : 0), w = new Array<number>(frames.length * nT).fill(0);
        if (a.sway) for (let i = 0; i < 2; i++) { const arr = a.sway.tg[i]; for (let j = 0; j < arr.length; j++) arr[j] *= U; fit(arr, a.sway.acc[i]); }
        if (a.def) a.def.tg.forEach((arr, i) => fit(arr, a.def!.acc[i]));
        for (let i = 0; i < frames.length; i++) {
          const o0 = i * nT, b = o.B[i];
          if (a.sway) { w[o0] = Math.max(0, b) / U; w[o0 + 1] = Math.max(0, -b) / U; if (a.sway.fl) { const fa = o.F[i * 2], fb = o.F[i * 2 + 1]; w[o0 + 2] = Math.max(0, fa); w[o0 + 3] = Math.max(0, -fa); w[o0 + 4] = Math.max(0, fb); w[o0 + 5] = Math.max(0, -fb); } }
          if (a.def) { const u = dAt(i), j0 = Math.min(KD - 1, Math.floor(u)), tt = u - j0, base0 = o0 + (a.sway ? 2 + a.sway.fl : 0); w[base0 + j0] = 1 - tt; if (tt > 1e-6 && j0 + 1 < KD) w[base0 + j0 + 1] = tt; }
        }
        add(a.node, "weights", w, "SCALAR");
      }
      if (o.faded) nd.extras.toonerAlpha = o.A.map((v) => Math.round(v * 1000) / 1000);      // fades (twinkle, embers, blink): the add-on keys the material's alpha
    });
    if (cam.moved) add(camNode, "translation", cam.T, "VEC3");
    const r3 = (v: number[]) => v.map((x) => Math.round(x * 1000) / 1000);
    if (varies(gr.sky, 3) || varies(gr.exp, 1) || varies(gr.sat, 1) || varies(gr.tint, 3) || varies(gr.ta, 1)) (g.json.nodes[camNode] as { extras: Record<string, unknown> }).extras.toonerGrade = { sky: r3(gr.sky), exp: r3(gr.exp), sat: r3(gr.sat), tint: r3(gr.tint), tintAmt: r3(gr.ta) };      // the add-on keys the world colour, exposure + a grade
    LTs.forEach((q, i) => {
      const o = lt[i], nd = g.json.nodes[q.node] as { extras?: Record<string, unknown> };
      if (o.T.length === frames.length * 3 && varies(o.T, 3)) add(q.node, "translation", o.T, "VEC3");
      if (o.R.length === frames.length * 4 && varies(o.R, 4)) add(q.node, "rotation", o.R, "VEC4");
      if (varies(o.I, 1) || varies(o.C, 3)) (nd.extras ??= {}).toonerAnim = { i: o.I.map((v) => Math.round(v * 1000) / 1000), c: o.C.map((v) => Math.round(v * 1000) / 1000) };      // strength (x its value in the file) + colour: keyed by the add-on
    });
    if (channels.length) { (g.json as Record<string, unknown>).animations = [{ name: "Tooner animation", samplers, channels }]; animated = channels.length; }
    const keyed = channels.length || anim.some((_, k) => tr[k].faded) || !!(g.json.nodes[camNode] as { extras: Record<string, unknown> }).extras.toonerGrade || LTs.some((q) => (g.json.nodes[q.node] as { extras?: { toonerAnim?: unknown } }).extras?.toonerAnim);
    if (A || keyed || texT) { const cn = g.json.nodes[camNode] as { extras: Record<string, unknown> }; cn.extras.fps = fps; cn.extras.frames = total; cn.extras.animStep = step; }
  }
  if (texT) g.json.extensionsUsed = [...(g.json.extensionsUsed ?? []), "KHR_texture_transform"];
  if (anim.length && mbOf && cards.some((c) => mbOf(c.owner))) (g.json.nodes[camNode] as { extras: Record<string, unknown> }).extras.mbShutter = scene0.anim?.mb?.shutter ?? 180;      // motion blur: Blender's own
  g.json.scene = 0;
  return { bytes: g.bytes(), cards: cards.length, lights: nL, maps, animated };
}
export type { Light };
