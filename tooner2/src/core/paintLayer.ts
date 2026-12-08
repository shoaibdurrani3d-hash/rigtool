// BR3 (TOONER2_FEATURE_PLAN.md "BR plan", owner: "x2"): raster Paint layers. A Paint layer is a frame-sized rectangle whose fill is ONE
// picture tile (scene.textures, PNG at 2x the canvas resolution), so it draws, sorts, bends (GPU warp / bones / Bend & mesh) and saves like
// any shape. Brush strokes (Output: Raster) and the Eraser are stamped into its pixels by the same dab engine, with Photoshop's paint
// modes (Behind, Clear, Multiply, Screen... = canvas composite operations) and Lock transparency; every stroke = a new picture (undo
// keeps the old one). The decoded pixels stay cached per layer while its picture is current.
import { addNodes, makeShape, uid } from "./doc";
import { affApply, affInv, worldAff } from "./geom";
import { paintBrushStroke } from "./brushEngine";
import type { Geom, Id, Scene, SceneNode, ShapeNode, Stroke, Texture } from "./types";

export const PAINT_RES = 2;      // pixels per canvas unit (owner: x2)
export const RASTER_MODES: [GlobalCompositeOperation, string][] = [["source-over", "Normal"], ["destination-over", "Behind"], ["destination-out", "Clear"], ["darken", "Darken"], ["multiply", "Multiply"], ["color-burn", "Color Burn"], ["lighten", "Lighten"], ["screen", "Screen"], ["color-dodge", "Color Dodge"], ["lighter", "Linear Dodge (Add)"], ["overlay", "Overlay"], ["soft-light", "Soft Light"], ["hard-light", "Hard Light"], ["difference", "Difference"], ["exclusion", "Exclusion"], ["hue", "Hue"], ["saturation", "Saturation"], ["color", "Color"], ["luminosity", "Luminosity"]];
export interface PaintInfo { res: number; w: number; h: number }
export const paintOf = (n: SceneNode | undefined): PaintInfo | null => (n?.kind === "shape" && (n.extra as { paint?: PaintInfo } | undefined)?.paint) || null;
export const isPaintLayer = (n: SceneNode | undefined) => !!paintOf(n);

type Cv = OffscreenCanvas;
const CACHE = new Map<Id, { tex: string; cv: Cv }>();
const blank = (w: number, h: number) => { const c = new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); c.getContext("2d"); return c; };      // (a canvas needs its context before convertToBlob)
async function toDataURL(cv: Cv): Promise<string> {
  const b = await cv.convertToBlob({ type: "image/png" });
  return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
}
// owner 2026-12-08: a Paint layer is only as big as what is painted on it (+ a margin) and grows when a stroke goes past its edge
export type Box = { x0: number; y0: number; x1: number; y1: number };
const MARGIN = 24;
export async function newPaintLayer(s: Scene, box: Box, name = "Paint layer"): Promise<{ scene: Scene; id: Id }> {
  const x0 = Math.floor(box.x0 - MARGIN), y0 = Math.floor(box.y0 - MARGIN), W = Math.max(8, Math.ceil(box.x1 + MARGIN) - x0), H = Math.max(8, Math.ceil(box.y1 + MARGIN) - y0);
  const pw = Math.round(W * PAINT_RES), ph = Math.round(H * PAINT_RES), cv = blank(pw, ph);
  const tex: Texture = { id: uid("pl"), name: name + " pixels", kind: "image", data: await toDataURL(blank(1, 1)), w: pw, h: ph };
  const n = makeShape({ type: "rect", w: W, h: H }, x0 + W / 2, y0 + H / 2, "#000", name) as ShapeNode;
  n.fill = { type: "texture", tex: tex.id, scale: W, angle: 0, ox: -W / 2, oy: -H / 2, bg: null, tint: "#ffffff", tintAmount: 0 };
  n.extra = { ...(n.extra ?? {}), paint: { res: PAINT_RES, w: W, h: H } };
  CACHE.set(n.id, { tex: tex.id, cv });
  return { scene: { ...addNodes(s, [n]), textures: { ...(s.textures ?? {}), [tex.id]: tex } }, id: n.id };
}
// make the layer cover a world box too (only for an unturned, unscaled layer: else the stroke is clipped to the layer)
export function growLayer(s: Scene, id: Id, cv: Cv, box: Box): { scene: Scene; cv: Cv } {
  const n = s.nodes[id] as ShapeNode, P = paintOf(n)!, m = worldAff(s, n, false);
  if (Math.abs(m[0] - 1) > 1e-6 || Math.abs(m[3] - 1) > 1e-6 || Math.abs(m[1]) > 1e-6 || Math.abs(m[2]) > 1e-6 || n.fill?.type !== "texture") return { scene: s, cv };
  const lx0 = m[4] - P.w / 2, ly0 = m[5] - P.h / 2, lx1 = lx0 + P.w, ly1 = ly0 + P.h;
  if (box.x0 >= lx0 && box.y0 >= ly0 && box.x1 <= lx1 && box.y1 <= ly1) return { scene: s, cv };
  const x0 = Math.floor(Math.min(lx0, box.x0 - MARGIN)), y0 = Math.floor(Math.min(ly0, box.y0 - MARGIN)), x1 = Math.ceil(Math.max(lx1, box.x1 + MARGIN)), y1 = Math.ceil(Math.max(ly1, box.y1 + MARGIN)), W = x1 - x0, H = y1 - y0;
  const nc = blank(W * P.res, H * P.res); nc.getContext("2d")!.drawImage(cv, (lx0 - x0) * P.res, (ly0 - y0) * P.res);
  const par = n.parent ? s.nodes[n.parent] : undefined, pi = par ? affInv(worldAff(s, par, false)) : null, [cx, cy] = pi ? affApply(pi, x0 + W / 2, y0 + H / 2) : [x0 + W / 2, y0 + H / 2];
  const nn: ShapeNode = { ...n, t: { ...n.t, x: cx, y: cy }, geom: { type: "rect", w: W, h: H }, fill: { ...n.fill, scale: W, ox: -W / 2, oy: -H / 2 }, extra: { ...n.extra, paint: { ...P, w: W, h: H } } };
  CACHE.set(id, { tex: n.fill.tex, cv: nc });
  return { scene: { ...s, nodes: { ...s.nodes, [id]: nn } }, cv: nc };
}
// the layer's pixels (decoded once; again only when its picture changed, e.g. after undo)
export async function layerPixels(s: Scene, id: Id): Promise<Cv> {
  const n = s.nodes[id] as ShapeNode, P = paintOf(n); if (!P || n.fill?.type !== "texture") throw new Error("not a paint layer");
  const texId = n.fill.tex, hit = CACHE.get(id); if (hit && hit.tex === texId) return hit.cv;
  const t = s.textures?.[texId], cv = blank(P.w * P.res, P.h * P.res);
  if (t && t.kind === "image") { const bm = await createImageBitmap(await (await fetch(t.data)).blob()); cv.getContext("2d")!.drawImage(bm, 0, 0, cv.width, cv.height); }
  CACHE.set(id, { tex: texId, cv }); return cv;
}
// write the pixels back as the layer's new picture (the old picture leaves the scene; undo has it)
export async function commitPixels(s: Scene, id: Id, cv: Cv): Promise<Scene> {
  const n = s.nodes[id] as ShapeNode; if (n.fill?.type !== "texture") return s;
  const old = n.fill.tex, tex: Texture = { id: uid("pl"), name: n.name + " pixels", kind: "image", data: await toDataURL(cv), w: cv.width, h: cv.height };
  const textures = { ...(s.textures ?? {}), [tex.id]: tex };
  if (!Object.values(s.nodes).some((q) => q.id !== id && q.kind === "shape" && q.fill?.type === "texture" && q.fill.tex === old)) delete textures[old];      // (a real mirror may share the picture)
  CACHE.set(id, { tex: tex.id, cv });
  return { ...s, textures, nodes: { ...s.nodes, [id]: { ...n, fill: { ...n.fill, tex: tex.id } } } };
}
// a world-space stroke (centre path in world units + its brush) into the layer: mode = the paint mode (Clear = the Eraser), lock = Lock
// transparency (paint only where there are pixels), opacity = the stroke's opacity
export function stampInto(s: Scene, id: Id, cv: Cv, worldGeom: Geom, st: Stroke, mode: GlobalCompositeOperation, lock: boolean, opacity: number) {
  const n = s.nodes[id] as ShapeNode, P = paintOf(n)!, inv = affInv(worldAff(s, n, false)), k = Math.sqrt(Math.abs(inv[0] * inv[3] - inv[1] * inv[2])) || 1;
  const toLocal = (x: number, y: number) => affApply(inv, x, y);
  const g: Geom = worldGeom.type === "bezier" ? { ...worldGeom, nodes: worldGeom.nodes.map((q) => { const [x, y] = toLocal(q.x, q.y), [ix, iy] = toLocal(q.x + q.ix, q.y + q.iy), [ox, oy] = toLocal(q.x + q.ox, q.y + q.oy); return { x, y, ix: ix - x, iy: iy - y, ox: ox - x, oy: oy - y }; }) } : worldGeom;
  const x = cv.getContext("2d")!;
  x.save(); x.setTransform(P.res, 0, 0, P.res, (P.w / 2) * P.res, (P.h / 2) * P.res);
  x.globalCompositeOperation = lock && mode === "source-over" ? "source-atop" : mode; x.globalAlpha = Math.max(0, Math.min(1, opacity));
  paintBrushStroke(x, g, { ...st, width: st.width * k }, P.res);
  x.restore();
}
