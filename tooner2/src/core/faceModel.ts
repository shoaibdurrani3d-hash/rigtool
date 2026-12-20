// Phase 0.8 (owner 2026-12-20 "we will create our face rig and use those faces on the body of any object we want to have face - don't we need
// to create our face model first?"): THE FACE MODEL. Every face is one record - the 360 head (Head360) of its character, grown into a face
// model: its ELEMENTS (each head layer: role, depth on the head's ball, how it turns), Auto turn on a ball, Smooth Mode, the angle points
// (Transform / Deform / Sprite / Layer order) and the expressions / Face Keys / lip-sync that already work on the same layers. One turn
// engine (head360.ts ballXf / ballYaw) turns all of them:
//  - "views"  : a character drawn in every view (Max / Mia from their 3D model): each drawn view is a sprite at its pad point (0 / 45 / 90 /
//               135 / 180 deg = pad x 0 / .5 / 1 / 1.5 / 2); between two of them both drawings turn on the ball and meet half way
//  - "layers" : a head from your own layers / Photoshop layers: each element turns on the ball from the front drawing (or follows your points)
//  - "face"   : a face made in the Face step (put on a character or on any object): its pieces are made from its settings on its own ball;
//               on a character the 360 head's turn turns it too (face.ts faceView)
import type { Id, Scene } from "./types";
import { rigOf, setRig } from "./rig";
import { autoAngles, ballXf, elDepth, elTurn, padPoints, pkey, ROLE_DEPTH, roleTurn, smoothDeg, xfLayers, type FaceEl, type FaceTurn, type Head360, type HPoint, type HXf } from "./head360";
import { autoMask, featureOf, faceLayer, headLayers, maskState } from "./headLayers";
import { boxIn, centreIn, ensure360, h360Of } from "./head360Edit";
import { faceOfChar } from "./face";

export type FaceSource = "views" | "face" | "layers";
export const SOURCE_LABEL: Record<FaceSource, string> = { views: "Drawn views (3D model)", face: "Face step", layers: "Layers / PSD" };
export function faceSource(s: Scene, charId: Id): FaceSource { const r = rigOf(s.nodes[charId]); if (r?.headViews) return "views"; if (faceOfChar(s, charId)) return "face"; return "layers"; }
export const ROLE_LABEL: Record<string, string> = { face: "Head shape", eye: "Eye", iris: "Iris", brow: "Brow", nose: "Nose", mouth: "Mouth", ear: "Ear", hairF: "Front hair", hairB: "Back hair", neck: "Neck", blush: "Blush", extra: "Extra" };
// a layer's role from its name (headLayers' names + blush / cheeks); Max / Mia's hair cap is back hair, their head shell the head shape
export function roleOf(name: string): string {
  const n = name.toLowerCase(); if (/blush|cheek/.test(n)) return "blush"; if (/hair.?cap|cap$/.test(n)) return "hairB"; if (/shell|skull/.test(n)) return "face";
  return featureOf(name) ?? "extra";
}
export interface ElRow { id: Id; name: string; role: string; depth: number; turn: FaceTurn; mask: boolean; mine: boolean; part: boolean }      // mine = you set it at a point (it follows your points); part = a head part (holds layers)
// the face's elements: every head layer (its own layers under each head part; a part without layers is one element itself)
export function faceElements(s: Scene, charId: Id): ElRow[] {
  const h = h360Of(s, charId), rows = headLayers(s, charId), face = faceLayer(s, charId, rows), mine = new Set(h ? xfLayers(h) : []), views = faceSource(s, charId) === "views";
  return rows.filter((q) => !q.kids || q.depth === 1).map((q) => { const role = h?.el?.[q.id]?.r ?? roleOf(q.name), e = h?.el?.[q.id];      // (drawn views: on the face and turning on the ball unless set - the engine's own default there)
    const drawn = views && hasViews(s, q.id);      // drawn in every view: its drawings turn on the ball (a move you set at a point only places it)
    return { id: q.id, name: q.name, role, depth: views ? e?.d ?? 1 : elDepth(h ?? undefined, q.id, role), turn: views ? e?.t ?? "ball" : elTurn(h ?? undefined, q.id, role), mask: !!face && q.id !== face && maskState(s, charId, q.id, face) === "on", mine: mine.has(q.id) && !drawn, part: q.depth === 0 }; });
}
// a layer with drawings for several views (Max / Mia's hair, head shell)
function hasViews(s: Scene, id: Id, d = 0): boolean {
  const n = s.nodes[id]; if (!n || d > 12) return false; if (n.kind === "group") return n.children.some((c) => hasViews(s, c, d + 1));
  const v = (n.extra as { views?: Record<string, unknown> } | undefined)?.views; return !!v && Object.keys(v).length > 1;
}
const put = (s: Scene, charId: Id, f: (h: Head360) => Head360): Scene => setRig(s, charId, (r) => (r.h360 ? { ...r, h360: f(r.h360) } : r));
// change one element (role / depth / turn); written as its own entry so the engine knows it
export function setEl(s: Scene, charId: Id, id: Id, patch: FaceEl): Scene {
  const e = ensure360(s, charId); if (!e.ok) return s;
  return put(e.scene, charId, (h) => { const role = patch.r ?? h.el?.[id]?.r ?? roleOf(e.scene.nodes[id]?.name ?? ""); return { ...h, el: { ...(h.el ?? {}), [id]: { ...(h.el?.[id] ?? {}), r: role, ...patch } } }; });
}
// Auto turn on / off. On: every element gets its entry (role from its name, its depth / turn by role), the ball = the Face layer, the eyes
// and brows clipped by the Face (Auto Masking, as Quick setup). Max / Mia: their drawn views turn on the ball (off = the 0.7 switch)
export function setAuto(s: Scene, charId: Id, on: boolean): Scene {
  const e = ensure360(s, charId); if (!e.ok) return s; let out = e.scene;
  const src = faceSource(out, charId), rows = headLayers(out, charId), face = faceLayer(out, charId, rows);
  out = put(out, charId, (h) => {
    const el = { ...(h.el ?? {}) }; if (on) for (const q of rows) if ((!q.kids || q.depth === 1) && !el[q.id]) { const r = roleOf(q.name); el[q.id] = { r }; }
    const wrap = src === "views" || !face ? h.wrap : { face, layers: h.wrap?.layers ?? [] };
    return { ...h, auto: on, el, ...(wrap ? { wrap } : {}) };
  });
  if (on && src !== "views" && face) out = autoMask(out, charId).scene;
  return out;
}
export const autoOn = (s: Scene, charId: Id): boolean => { const r = rigOf(s.nodes[charId]), h = r?.h360; return h ? (h.auto ?? !!r?.headViews) : false; };
export const setSmooth = (s: Scene, charId: Id, deg: number): Scene => { const e = ensure360(s, charId); return e.ok ? put(e.scene, charId, (h) => ({ ...h, smooth: Math.max(0, Math.min(30, Math.round(deg))) })) : s; };
export { smoothDeg };
// a pad point the Auto turn makes (nothing set there, Auto on)
export const isAutoPoint = (h: Head360, key: string, on: boolean): boolean => on && key !== "0:0" && !(h.pts[key] && Object.keys(h.pts[key]).length);
// the elements the Auto turn moves as a whole (not the head shape / neck / back hair, not the front hair - it bends round the head - and not
// the ones you set at a point)
export function autoElements(s: Scene, charId: Id): Id[] {
  const h = h360Of(s, charId); if (!h?.el) return []; const mine = new Set(xfLayers(h));
  return Object.entries(h.el).filter(([id, e]) => s.nodes[id] && id !== h.frame && id !== h.wrap?.face && e.r !== "hairF" && !mine.has(id) && elTurn(h, id) === "ball").map(([id]) => id);
}
// Fill all points from Auto turn: what the Auto turn makes is written into every point of the layout (each element's move / width /
// height / hide), so you can fine-tune any angle by hand; the elements then follow the points (they count as yours)
export function fillFromAuto(s: Scene, charId: Id): Scene {
  const h = h360Of(s, charId); if (!h || faceSource(s, charId) === "views") return s; const face = h.wrap?.face ?? faceLayer(s, charId); if (!face) return s;
  const fb = boxIn(s, charId, h.frame, face); if (!fb) return s;
  const cx = (fb.x0 + fb.x1) / 2, cy = (fb.y0 + fb.y1) / 2, R = (fb.x1 - fb.x0) / 2 || 1, Ry = (fb.y1 - fb.y0) / 2 || 1, ids = autoElements(s, charId);
  const at = new Map(ids.map((id) => [id, centreIn(s, charId, h.frame, id)] as const));
  const pts = { ...h.pts }, r2 = (v: number) => Math.round(v * 100) / 100;
  for (const [x, y] of padPoints(h.layout)) {
    if (x === 0 && y === 0) continue; const k = pkey(x, y), [yaw, pitch] = autoAngles(h, x, y), xf: Record<Id, HXf> = { ...(pts[k]?.xf ?? {}) };
    for (const id of ids) { const c = at.get(id); if (!c) continue; const role = h.el?.[id]?.r, b = ballXf((c[0] - cx) / R, (c[1] - cy) / Ry, elDepth(h, id), yaw, pitch, role !== "nose" && role !== "ear");
      xf[id] = { x: r2(b.dx * R), y: r2(b.dy * Ry), ...(Math.abs(b.sx - 1) > 1e-3 ? { sx: r2(b.sx) } : {}), ...(Math.abs(b.sy - 1) > 1e-3 ? { sy: r2(b.sy) } : {}), ...(b.hide ? { h: 1 } : {}) }; }
    const p: HPoint = { ...(pts[k] ?? {}), xf }; pts[k] = p;
  }
  return put(s, charId, (hh) => ({ ...hh, pts }));
}
export { ROLE_DEPTH, roleTurn };
