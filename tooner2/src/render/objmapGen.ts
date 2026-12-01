// Object maps (9d), renderer side: draws an object's art (its shapes at their rest transforms, in the owner's own space) into a small
// canvas and turns it into its normal + mask maps (objmaps.ts), or takes the imported normal / mask pictures. The result is one RGBA
// block 2W x H: normal on the left, mask on the right, uploaded to the atlas like any bitmap.
import { affApply, affInv, affMul, geomBox, hashStr, paintShape, strokePad, texImage, worldAff, type Aff } from "../core/geom";
import type { Scene, SceneNode, ShapeNode } from "../core/types";
import { buildMaps, type MapSpec } from "../core/objmaps";

export const MAP_SKIP = /(light cone|light pool|glint|halo|lamp glass|flame|ember|cast shadow|light shape|shadow shape|lit windows?|blink)$/i;
export interface MapArt { list: { nd: ShapeNode; rel: Aff }[]; box: { x0: number; y0: number; x1: number; y1: number }; sig: string }
const IDS = new WeakMap<object, number>(); let nextId = 1;
const idOf = (o: object) => { let v = IDS.get(o); if (!v) IDS.set(o, (v = nextId++)); return v; };
const ART = new WeakMap<object, Map<string, { ids: string; art: MapArt | null }>>();

// the shapes of an object (rest pose), split into its items / objects once per change of the scene's nodes; item = a generator item
// (gi, or a shape id), obj = one object of an imported drawing
const GROUPS = new WeakMap<object, { stamp: object; by: Map<string, ShapeNode[]> }>();
const keyOf = (n: ShapeNode, item: boolean, obj: boolean) => (item ? String(n.gi ?? n.id) : "") + "#" + (obj ? ((n.extra as { obj?: string } | undefined)?.obj ?? "").replace(/~$/, "") : "");
export function mapArt(scene: Scene, owner: SceneNode, item?: string, obj?: string): MapArt | null {
  const wantI = item !== undefined, wantO = obj !== undefined, gk = (wantI ? "I" : "") + (wantO ? "O" : "");
  let gc = GROUPS.get(owner);
  if (!gc || gc.stamp !== scene.nodes) { gc = { stamp: scene.nodes, by: new Map() }; GROUPS.set(owner, gc); }
  if (!gc.by.has(gk + "|built")) {
    gc.by.set(gk + "|built", []);
    const eat = (n: SceneNode | undefined) => {
      if (!n || !n.visible || (n.extra as { isMask?: boolean } | undefined)?.isMask) return;
      if (n.kind === "shape") {
        if ((n.fill || n.stroke) && n.geom.type !== "text" && !MAP_SKIP.test(n.name) && !(n.glow && n.glow.strength > 0)) { const k = gk + "|" + keyOf(n, wantI, wantO), l = gc!.by.get(k); if (l) l.push(n); else gc!.by.set(k, [n]); }
      } else n.children.forEach((c) => eat(scene.nodes[c]));
    };
    eat(owner);
  }
  const key = (wantI ? item : "") + "#" + (wantO ? obj : ""), shapes = gc.by.get(gk + "|" + key) ?? [];
  let ids = String(idOf(owner)); for (const s0 of shapes) ids += "," + idOf(s0);
  let per = ART.get(owner); if (!per) ART.set(owner, (per = new Map()));
  const hit = per.get(key); if (hit && hit.ids === ids) return hit.art;
  let art: MapArt | null = null;
  if (shapes.length) {
    const Oi = affInv(worldAff(scene, owner, false)), list = shapes.map((nd) => ({ nd, rel: affMul(Oi, worldAff(scene, nd, false)) }));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of list) {
      const b = geomBox(q.nd.geom), p = strokePad(q.nd.stroke);
      for (const [x, y] of [[b.x0 - p, b.y0 - p], [b.x1 + p, b.y0 - p], [b.x0 - p, b.y1 + p], [b.x1 + p, b.y1 + p]]) { const [u, v] = affApply(q.rel, x, y); x0 = Math.min(x0, u); y0 = Math.min(y0, v); x1 = Math.max(x1, u); y1 = Math.max(y1, v); }
    }
    if (x1 > x0 && y1 > y0 && Number.isFinite(x0 + x1 + y0 + y1)) {
      const sig = hashStr(list.map((q) => JSON.stringify([q.nd.geom, q.nd.fill, q.nd.stroke]) + q.rel.map((v) => Math.round(v * 100) / 100).join(",")).join(";"));
      art = { list, box: { x0, y0, x1, y1 }, sig };
    }
  }
  per.set(key, { ids, art });
  return art;
}

// size of the map (px on its longest side) for an object this big on screen
export const mapRes = (screenPx: number) => (screenPx <= 90 ? 64 : screenPx <= 200 ? 128 : screenPx <= 420 ? 256 : 384);

export interface MapOut { data: Uint8Array; W: number; H: number; s: number; x0: number; y0: number }
export function renderMaps(art: MapArt, spec: MapSpec, res: number, full?: MapArt["box"]): MapOut | null {      // full = the whole object's box (painted layers cover it)
  const bw = art.box.x1 - art.box.x0, bh = art.box.y1 - art.box.y0, s = res / Math.max(bw, bh);
  const W = Math.max(4, Math.ceil(bw * s) + 4), H = Math.max(4, Math.ceil(bh * s) + 4), x0 = art.box.x0 - 2 / s, y0 = art.box.y0 - 2 / s;
  if (typeof OffscreenCanvas === "undefined") return null;
  const cv = new OffscreenCanvas(W, H), ctx = cv.getContext("2d", { willReadFrequently: true })!;
  for (const q of art.list) {
    ctx.setTransform(s, 0, 0, s, -x0 * s, -y0 * s); ctx.transform(q.rel[0], q.rel[1], q.rel[2], q.rel[3], q.rel[4], q.rel[5]);
    paintShape(ctx, q.nd.geom, q.nd.fill, q.nd.stroke, (q.nd.blur ?? 0) * s);
  }
  const px = ctx.getImageData(0, 0, W, H).data, auto = buildMaps(px, W, H, spec);
  const pic = (id: string | undefined): Uint8ClampedArray | null => {      // an imported map, stretched over the object's box
    const img = id ? texImage(id) : undefined; if (!img) return null;
    const c2 = new OffscreenCanvas(W, H), x2 = c2.getContext("2d", { willReadFrequently: true })!;
    x2.drawImage(img, 2, 2, W - 4, H - 4); return x2.getImageData(0, 0, W, H).data;
  };
  const painted = (id: string | undefined): Uint8ClampedArray | null => {      // a painted layer (over the whole object's box): this map's part of it
    const img = id ? texImage(id) : undefined, B = full ?? art.box; if (!img) return null;
    const c2 = new OffscreenCanvas(W, H), x2 = c2.getContext("2d", { willReadFrequently: true })!;
    x2.drawImage(img, (B.x0 - x0) * s, (B.y0 - y0) * s, (B.x1 - B.x0) * s, (B.y1 - B.y0) * s); return x2.getImageData(0, 0, W, H).data;
  };
  const nIn = pic(spec.normalTex), mIn = pic(spec.maskTex), pN = painted(spec.paintN), pM = painted(spec.paintM), pk = spec.paintK ?? 1, pkm = spec.paintKM ?? 1, out = new Uint8Array(W * 2 * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, o = (y * W * 2 + x) * 4, om = o + W * 4;
    if (nIn && nIn[i + 3] > 8) { out[o] = nIn[i]; out[o + 1] = spec.flipG ? 255 - nIn[i + 1] : nIn[i + 1]; out[o + 2] = nIn[i + 2]; }
    else { out[o] = auto.normal[i]; out[o + 1] = auto.normal[i + 1]; out[o + 2] = auto.normal[i + 2]; }
    const sB = nIn ? 109 : auto.mask[i + 2];      // painted shading to lift off (109 = none: an imported normal map does not read it)
    if (mIn) { out[om] = mIn[i]; out[om + 1] = mIn[i + 1]; out[om + 2] = sB; }
    else { out[om] = auto.mask[i]; out[om + 1] = auto.mask[i + 1]; out[om + 2] = sB; }
    if (pN && pN[i + 3]) { const a = (pN[i + 3] / 255) * pk; out[o] += (pN[i] - out[o]) * a; out[o + 1] += (pN[i + 1] - out[o + 1]) * a; out[o + 2] += (pN[i + 2] - out[o + 2]) * a; }
    if (pM && pM[i + 3]) { const a = (pM[i + 3] / 255) * pkm; out[om] += (pM[i] - out[om]) * a; out[om + 1] += (pM[i + 1] - out[om + 1]) * a; }
    out[o + 3] = out[om + 3] = 255;
  }
  return { data: out, W, H, s, x0, y0 };
}
