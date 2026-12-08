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
// a new, empty Paint layer over the frame (the caller puts it where it belongs)
export async function newPaintLayer(s: Scene, name = "Paint layer"): Promise<{ scene: Scene; id: Id }> {
  const W = s.frame.w, H = s.frame.h, pw = Math.round(W * PAINT_RES), ph = Math.round(H * PAINT_RES), cv = blank(pw, ph);
  const tex: Texture = { id: uid("pl"), name: name + " pixels", kind: "image", data: await toDataURL(cv), w: pw, h: ph };
  const n = makeShape({ type: "rect", w: W, h: H }, W / 2, H / 2, "#000", name) as ShapeNode;
  n.fill = { type: "texture", tex: tex.id, scale: W, angle: 0, ox: -W / 2, oy: -H / 2, bg: null, tint: "#ffffff", tintAmount: 0 };
  n.extra = { ...(n.extra ?? {}), paint: { res: PAINT_RES, w: W, h: H } };
  CACHE.set(n.id, { tex: tex.id, cv });
  return { scene: { ...addNodes(s, [n]), textures: { ...(s.textures ?? {}), [tex.id]: tex } }, id: n.id };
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
  const textures = { ...(s.textures ?? {}), [tex.id]: tex }; delete textures[old];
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
