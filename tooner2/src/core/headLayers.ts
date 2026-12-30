// F1 (owner 2026-12-12, face mockup sheet F1 = Cartoon Animator's head from your own layers + the Layer Manager's mask switch): the
// head of a rigged character as layers. The rows are the parts on the Head bone (and parts elsewhere whose name says they are a face
// feature), each part's own layers under it (a group's children). Each layer is found by its name (Face, Eye L, Brow R, Nose, Mouth,
// Ear L, Hair front / back...). The ✂ switch clips a feature by the Face in EVERY view (CTA: one mask per layer, the same at every
// angle), so a feature that slides round the head vanishes at the face's edge. Uses the rig's per-view clip (rig.clip, charViews.setClip).
import type { Id, Scene } from "./types";
import { geomBox, worldAff } from "./geom";
import { SLOTS, nearestSlot, rigOf, setRig, sideOfName, viewSide } from "./rig";
import { clipOf, setClip, shapesOf } from "./charViews";
import { attachTo } from "./charImport";

export type Feature = "face" | "eye" | "iris" | "brow" | "nose" | "mouth" | "ear" | "hairF" | "hairB" | "neck";
export const FEATURE_LABEL: Record<Feature, string> = { face: "Face", eye: "Eye", iris: "Iris", brow: "Brow", nose: "Nose", mouth: "Mouth", ear: "Ear", hairF: "Hair front", hairB: "Hair back", neck: "Neck" };
// a layer's feature from its name (any drawing program's spelling: eye_l, EyeL, "Left brow", mouth-open, hair back...)
export function featureOf(name: string): Feature | null {
  const n = name.toLowerCase().replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_\-.]+/g, " ");
  if (/brow/.test(n)) return "brow";
  if (/iris|pupil/.test(n)) return "iris";      // F3: its own feature (Iris L / R expressions)
  if (/\beyes?|\blash|\blids?\b/.test(n)) return "eye";      // whole words: "ellipse" is no lip, "solid" no lid
  if (/nose|nostril/.test(n)) return "nose";
  if (/mouth|\blips?\b|teeth|tooth|tongue|\bjaw/.test(n)) return "mouth";
  if (/\bears?\b|earring/.test(n)) return "ear";
  if (/hair|bang|fringe|ponytail|pony tail|bun\b|braid/.test(n)) return /back|behind|rear|\bbk\b/.test(n) ? "hairB" : "hairF";
  if (/neck/.test(n)) return "neck";
  if (/face|skin|head ?shape|head ?base|^head$/.test(n.trim())) return "face";
  return null;
}
// the side in its name (camelCase too: EyeL, browR)
const sideOf = (name: string): "L" | "R" | null => { const v = sideOfName(name.replace(/([a-z])([LR])$/, "$1 $2")); return v === "L" || v === "R" ? v : null; };

/** the head's other drawings (from the side, 3/4 back, back): their eye and mouth follow the front's, they are no features of their own */
const SIDE_HEAD = /^head_(side|back)/;
export interface HeadLayer {
  id: Id; part: Id; depth: 0 | 1; name: string; feature: Feature | null; side: "L" | "R" | null;
  bound: boolean;      // the part rides the Head bone (false = a part named like a feature that is loose or on another bone: ● puts it on the Head)
  count: number;       // drawings (shapes) in it
  kids: number;        // its own layers listed under it (a part with layers)
}
export const headBone = (s: Scene, charId: Id): string | null => rigOf(s.nodes[charId])?.bones.find((b) => b.role === "head")?.id ?? null;
// the character's parts in the drawing order of the view it shows now (back to front)
function partOrderNow(s: Scene, charId: Id): Id[] {
  const ch = s.nodes[charId], r = rigOf(ch); if (!ch || ch.kind !== "group" || !r) return [];
  const o = r.order?.[nearestSlot(viewSide(r.view ?? 0).a)]; if (!o?.length) return ch.children;
  const rank = new Map(o.map((q, i) => [q, i])); return [...ch.children].sort((a, b) => (rank.get(a) ?? -1) - (rank.get(b) ?? -1));
}
// the head's layers, FRONT FIRST (the Layer Manager's rows): each head part, then its own layers (front first)
export function headLayers(s: Scene, charId: Id): HeadLayer[] {
  const r = rigOf(s.nodes[charId]), hb = headBone(s, charId); if (!r || !hb) return [];
  const bound = new Set(r.parts.filter((p) => p.bone === hb).map((p) => p.node));
  const head = partOrderNow(s, charId).filter((id) => s.nodes[id] && (bound.has(id) || !!featureOf(s.nodes[id].name))).reverse();
  const out: HeadLayer[] = [];
  const row = (id: Id, part: Id, depth: 0 | 1, kids: number): HeadLayer => { const n = s.nodes[id]; return { id, part, depth, name: n.name, feature: SIDE_HEAD.test(s.nodes[part].name) ? null : featureOf(n.name), side: sideOf(n.name), bound: bound.has(part), count: shapesOf(s, id).length, kids }; };
  for (const p of head) {
    const n = s.nodes[p], kids = n.kind === "group" ? n.children.filter((c) => !!s.nodes[c]) : [];
    const own = kids.length > 1 ? kids : [];
    out.push(row(p, p, 0, own.length));
    for (const c of [...own].reverse()) out.push(row(c, p, 1, 0));
  }
  return out;
}
const area = (s: Scene, id: Id) => { let a = 0; for (const n of shapesOf(s, id)) { const b = geomBox(n.geom), W = worldAff(s, n); a += Math.abs((b.x1 - b.x0) * (b.y1 - b.y0) * (W[0] * W[3] - W[1] * W[2])); } return a; };
// the mask shape: the layer named Face (or Skin / Head shape); else the biggest layer that is no feature (a part's own layer, not the part
// holding the others - a parent cannot cut its own children)
export function faceLayer(s: Scene, charId: Id, rows = headLayers(s, charId)): Id | null {
  const named = rows.find((q) => q.feature === "face" && !q.kids); if (named) return named.id;
  const cand = rows.filter((q) => !SIDE_HEAD.test(s.nodes[q.part].name) && !q.feature && !q.kids && q.bound && q.count); let best: Id | null = null, ba = 0;
  for (const q of cand) { const a = area(s, q.id); if (a > ba) { ba = a; best = q.id; } }
  return best;
}
// ✂ state: clipped by the Face in every view (on), in some views only (part: set per view in the Views studio), or not (off)
export type MaskState = "on" | "part" | "off";
export function maskState(s: Scene, charId: Id, id: Id, face: Id | null): MaskState {
  if (!face) return "off"; let k = 0;
  for (const q of SLOTS) { const c = clipOf(s, charId, id, q); if (c && c.by === face && !c.out) k++; }
  return k === SLOTS.length ? "on" : k ? "part" : "off";
}
// ✂ on / off for these layers, in every view (CTA: a mask is global for the layer)
export function setMasked(s: Scene, charId: Id, ids: Id[], on: boolean, face = faceLayer(s, charId)): Scene {
  const list = ids.filter((q) => q !== face); if ((on && !face) || !list.length) return s;
  return setClip(s, charId, list, SLOTS, on ? face : null);
}
// ✂ Auto mask: the eyes and brows are clipped by the Face (they slide round the head and vanish at its edge); returns the layers masked
export function autoMask(s: Scene, charId: Id): { scene: Scene; ids: Id[]; face: Id | null } {
  const rows = headLayers(s, charId), face = faceLayer(s, charId, rows); if (!face) return { scene: s, ids: [], face };
  const faceRow = rows.find((q) => q.id === face)!;
  // a feature that is a whole part with layers (an "eyes" group) is masked as one; a feature row inside the Face's own part only when it is not the face's parent
  const ids = rows.filter((q) => (q.feature === "eye" || q.feature === "iris" || q.feature === "brow") && q.id !== faceRow.part).map((q) => q.id);
  return { scene: ids.length ? setMasked(s, charId, ids, true, face) : s, ids, face };
}
// ● a loose part named like a face feature rides the Head bone from now on
export function bindToHead(s: Scene, charId: Id, partId: Id): Scene { const hb = headBone(s, charId); return hb ? attachTo(s, charId, partId, hb) : s; }
// the same order inside a list, only the positions held by `ids` re-filled in the order `rel` (the others stay where they are)
function refill(list: Id[], rel: Id[]): Id[] { const set = new Set(rel), seq = rel.filter((q) => list.includes(q)); let i = 0; return list.map((q) => (set.has(q) ? seq[i++] : q)); }
// drag rows = draw order. Rows under one part: that part's order (every view). Head parts: their order among themselves in every view
// (the body's own order per view - an arm behind the body - is kept). `frontFirst` = the siblings' new order as the rows show it.
export function orderHead(s: Scene, charId: Id, container: Id, frontFirst: Id[]): Scene {
  const back = [...frontFirst].reverse();
  if (container !== charId) {
    const g = s.nodes[container]; if (!g || g.kind !== "group") return s;
    const next = refill(g.children, back); if (next.every((q, i) => q === g.children[i])) return s;
    return { ...s, nodes: { ...s.nodes, [container]: { ...g, children: next } } };
  }
  const ch = s.nodes[charId]; if (!ch || ch.kind !== "group") return s;
  const kids = refill(ch.children, back), out: Scene = { ...s, nodes: { ...s.nodes, [charId]: { ...ch, children: kids } } };
  return setRig(out, charId, (r) => (r.order ? { ...r, order: Object.fromEntries(Object.entries(r.order).map(([k, v]) => [k, refill(v ?? [], back)])) } : r));
}
