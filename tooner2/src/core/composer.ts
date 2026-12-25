// A Face Creator face onto a rigged character's head (ui/faceCreator.tsx ✔ Put on): the old head drawing goes, the face comes as named head
// layers with its back view, turns in 360 and takes the character's skin colour (or gives it its own). The rest of the character stays.
import { deleteNodes, subtree, uid } from "./doc";
import { affApply, affInv, affMul, geomBox, worldAff } from "./geom";
import { boneMap } from "./boneMap";
import { ensureFx } from "./faceSetup";
import type { FaceParams } from "./faceCreator";
import { fillFace, turnOnChar } from "./faceCreator/toScene";
import { ensure360 } from "./head360Edit";
import { applyRigs, bindPart, fitPart, restAt, rigHeight, rigOf, setRig, turnMode, type Rig, type RigPart } from "./rig";
import { setOff } from "./views";
import type { Id, Scene, SceneNode, ShapeNode } from "./types";

export type PartSlot = "head" | "body" | "arms" | "hands" | "legs" | "feet";
export const PART_SLOTS: { id: PartSlot; icon: string; label: string }[] = [
  { id: "head", icon: "🙂", label: "Head & hair" }, { id: "body", icon: "👕", label: "Body" }, { id: "arms", icon: "💪", label: "Arms" },
  { id: "hands", icon: "✋", label: "Hands" }, { id: "legs", icon: "👖", label: "Legs & hips" }, { id: "feet", icon: "👟", label: "Feet" },
];
const STD_SLOT: Record<string, PartSlot> = { hips: "legs", chest: "body", neck: "body", head: "head", uaR: "arms", faR: "arms", uaL: "arms", faL: "arms", haR: "hands", haL: "hands", thR: "legs", shR: "legs", thL: "legs", shL: "legs", ftR: "feet", ftL: "feet", toeR: "feet", toeL: "feet" };
type G = SceneNode & { kind: "group"; children: Id[] };
const kidsOf = (s: Scene, id: Id): Id[] => (s.nodes[id]?.kind === "group" ? (s.nodes[id] as G).children : []);

// bone id -> its standard joint (uaR, thL...): the two characters' skeletons are matched by it
const stdOf = (r: Rig): Map<string, string> => new Map(Object.entries(boneMap(r)).filter(([, b]) => b).map(([std, b]) => [b, std]));
/** The parts of a character that belong to a slot (its rig parts, in drawing order). */
export function slotParts(s: Scene, charId: Id, slot: PartSlot): RigPart[] {
  const r = rigOf(s.nodes[charId]); if (!r) return []; const m = stdOf(r), order = kidsOf(s, charId);
  return r.parts.filter((p) => s.nodes[p.node] && STD_SLOT[m.get(p.bone) ?? ""] === slot).sort((a, b) => order.indexOf(a.node) - order.indexOf(b.node));
}
export const slotsOf = (s: Scene, charId: Id): PartSlot[] => PART_SLOTS.map((q) => q.id).filter((q) => slotParts(s, charId, q).length > 0);

/** Standing still, front view, no keys playing: the drawings as they were made (what a part is copied from). */
export const atRest = (s: Scene, charId: Id): Scene => applyRigs(setRig(s, charId, (r) => ({ ...r, view: 0, pitch: 0, pose: {}, fw: {}, z: {}, vo: {}, root: undefined, pins: undefined, hx: 0, hy: 0, fv: {}, m3: undefined })));

// ---- faces: made in the Face Creator (owner 2026-12-24: "when we have face generator why ... keep using faces of different charactor") ----
const FC_NAME = "head";
/** Its head was put on by the Composer (sized for this body): the Face Creator's ✔ Put on uses putFace for it too. */
export const hasPutFace = (s: Scene, charId: Id): boolean => slotParts(s, charId, "head").some((p) => !!(s.nodes[p.node].extra as { cmpFace?: unknown } | undefined)?.cmpFace);
/** The face on this character, if it was made in the Face Creator. */
export const faceOf = (s: Scene, charId: Id): FaceParams | null => { const h = slotParts(s, charId, "head").map((p) => s.nodes[p.node]).find((n) => (n.extra as { faceCreator?: unknown } | undefined)?.faceCreator); return h ? (h.extra as unknown as { faceCreator: FaceParams }).faceCreator : null; };
// where the face goes on this character (its own space, front view): the face made here before, else the old head's face without its hair, else the head bone
function faceSpot(s: Scene, charId: Id): { x: number; chin: number; w: number } {
  const r = rigOf(s.nodes[charId])!, inv = affInv(worldAff(s, s.nodes[charId], false)), heads = slotParts(s, charId, "head").map((p) => p.node);
  const kept = heads.map((q) => (s.nodes[q].extra as { cmpFace?: { x: number; chin: number; w: number } } | undefined)?.cmpFace).find(Boolean); if (kept) return kept;
  let best: { x0: number; y0: number; x1: number; y1: number } | null = null, a = 0;
  for (const h of heads) for (const q of subtree(s, h, [])) { const n = s.nodes[q]; if (n.kind !== "shape" || n.geom.type === "text" || !n.visible || !(n.parent && (/^(face|skin)$/i.test(s.nodes[n.parent].name) || /^(face|skin)/i.test(n.name)))) continue;
    const b = geomBox(n.geom), M = affMul(inv, worldAff(s, n, false)), P = [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([x, y]) => affApply(M, x, y)), X = P.map((p) => p[0]), Y = P.map((p) => p[1]), box = { x0: Math.min(...X), x1: Math.max(...X), y0: Math.min(...Y), y1: Math.max(...Y) }, A = (box.x1 - box.x0) * (box.y1 - box.y0); if (A > a) { a = A; best = box; } }
  if (isStick(s, charId)) { const b = heads.length ? heads.flatMap((h) => shapesIn(s, h).filter((n) => n.visible).map((n) => { const g = geomBox(n.geom), M = affMul(inv, worldAff(s, n, false)), p = affApply(M, g.x0, g.y0), q = affApply(M, g.x1, g.y1); return { x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]), y0: Math.min(p[1], q[1]), y1: Math.max(p[1], q[1]) }; })).sort((p, q) => (q.x1 - q.x0) * (q.y1 - q.y0) - (p.x1 - p.x0) * (p.y1 - p.y0))[0] : undefined; if (b) return { x: (b.x0 + b.x1) / 2, chin: b.y1 + (b.y1 - b.y0) * 0.06, w: (b.x1 - b.x0) * 0.95 }; }      // the stick head's circle
  if (best) return { x: (best.x0 + best.x1) / 2, chin: best.y1, w: best.x1 - best.x0 };
  const hb = r.bones.find((b) => b.role === "head"), H = rigHeight(r), t = hb ? restAt(hb, 0) : { x: 0, y: -H * 0.85, len: H * 0.15 }; return { x: t.x, chin: t.y, w: t.len * 0.8 };
}
// the back of the head (seen from 3/4 back and back): the Face Creator draws a front, so the skull, the ears and the hair's own outline
// (cap + long hair, one shape, no fringe) are put together from its layers; a hat and horns come along
function backOfHead(s: Scene, hid: Id, bid: Id, P: FaceParams): Record<Id, SceneNode> {
  const out: Record<Id, SceneNode> = {}, layer = (n: string) => kidsOf(s, hid).find((q) => s.nodes[q].name === n), kids: Id[] = [], T0 = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };
  const put = (name: string, d: string, fill: string | null, stroke: ShapeNode["stroke"]) => { const id = uid("s"); out[id] = { id, kind: "shape", name, parent: bid, visible: true, locked: false, opacity: 1, depth: 1, t: { ...T0 }, geom: { type: "path", d }, fill: fill ? { type: "solid", color: fill } : null, stroke } as ShapeNode; kids.push(id); };
  const copy = (id: Id) => { const map = new Map(subtree(s, id, []).map((q) => [q, uid("s")])), re = (v: unknown): unknown => typeof v === "string" ? map.get(v) ?? v : Array.isArray(v) ? v.map(re) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, q]) => [k, re(q)])) : v; for (const [a, b] of map) out[b] = { ...(re(JSON.parse(JSON.stringify(s.nodes[a]))) as SceneNode), ...(a === id ? { parent: bid } : {}) }; kids.push(map.get(id)!); };
  const face = layer("Face"), skin = face && kidsOf(s, face).map((q) => s.nodes[q]).find((n): n is ShapeNode => n.kind === "shape" && n.name === "Skin"); if (!skin) return out;
  const b = geomBox(skin.geom), W = b.x1 - b.x0, H = b.y1 - b.y0, cx = (b.x0 + b.x1) / 2, f = (v: number) => +v.toFixed(2), col = (q: ShapeNode["fill"], d: string) => (q?.type === "solid" ? q.color.slice(0, 7) : q && "stops" in q ? q.stops[Math.floor(q.stops.length / 2)].color.slice(0, 7) : d);
  const fl = shapesIn(s, face!).filter((n) => n.stroke && !(n.extra as { isMask?: boolean } | undefined)?.isMask && n.stroke.width < W * 0.08).sort((x, y) => y.stroke!.width - x.stroke!.width)[0]?.stroke, lw = ((0.4 + Number(P.outline ?? 0.45) * 2.6) * W) / (200 * (Number(P.faceW) || 1)),      // the Face Creator's own outline width (its face is 200 wide)
    own = (k: string, d: string) => (typeof P[k] === "string" && rgb(P[k]) ? (P[k] as string).slice(0, 7) : d), sk = own("skin", col(skin.fill, "#eebd97")), line = P.lineCol === "black" ? "#1a1418" : fl?.color?.slice(0, 7) ?? skin.stroke?.color ?? hex(rgb(sk)!.map((v) => v * 0.55));
  // a skull `r` wider than the face, from its top down to `to` (part of the face's height), closed with a soft round
  const skull = (r: number, to: number, round: number) => { const x0 = b.x0 - r, x1 = b.x1 + r, y0 = b.y0 - r, my = b.y0 + H * 0.42, y1 = b.y0 + H * to, k = 0.5523, hw = (x1 - x0) / 2, bw = hw * 0.72;
    return `M ${f(cx)} ${f(y0)} C ${f(cx + hw * k)} ${f(y0)} ${f(x1)} ${f(my - (my - y0) * k)} ${f(x1)} ${f(my)} C ${f(x1)} ${f(my + (y1 - my) * 0.6)} ${f(cx + bw + hw * 0.12)} ${f(y1)} ${f(cx + bw)} ${f(y1)} Q ${f(cx)} ${f(y1 + H * round)} ${f(cx - bw)} ${f(y1)} C ${f(cx - bw - hw * 0.12)} ${f(y1)} ${f(x0)} ${f(my + (y1 - my) * 0.6)} ${f(x0)} ${f(my)} C ${f(x0)} ${f(my - (my - y0) * k)} ${f(cx - hw * k)} ${f(y0)} ${f(cx)} ${f(y0)} Z`; };
  for (const n of ["Ear L", "Ear R"]) { const e = layer(n); if (e) copy(e); }
  put("Back of head", skull(0, 0.9, 0.06), sk, { color: line, width: lw });
  const solid = (id: Id | undefined) => (id ? shapesIn(s, id).filter((n) => n.fill?.type === "solid" && !(n.extra as { isMask?: boolean } | undefined)?.isMask && n.geom.type === "path") : []);
  const front = solid(layer("Hair front")), back = solid(layer("Hair back"));
  if (front.length || back.length) {
    const top = Math.max(0, ...front.map(area)), main = front.filter((n) => area(n) > top * 0.3), bt = Math.max(0, ...back.map(area)), long = back.filter((n) => area(n) > bt * 0.5).slice(0, 1);
    const hc = own("hairCol", "#4a3022"), dark = P.lineCol === "black" ? line : hex(rgb(hc)!.map((v) => v * 0.55)), ds = [skull(W * 0.03, 0.74, 0.05), ...[...main, ...long].map((n) => (n.geom as { d: string }).d)];
    for (const d of ds) put("Hair outline", d, dark, { color: dark, width: lw * 2 });
    for (const d of ds) put("Hair", d, hc, null);
    const low = Math.max(b.y0 + H * 0.66, ...long.map((n) => geomBox(n.geom).y1 - H * 0.12));      // a few strands from the crown down
    for (const [u, e] of [[-0.3, 0.86], [-0.1, 1], [0.12, 0.97], [0.32, 0.84]]) { const x = cx + W * u, y0 = b.y0 + H * 0.16, y1 = y0 + (low - y0) * e; put("Strand", `M ${f(cx + W * u * 0.35)} ${f(y0)} C ${f(cx + W * u * 0.9)} ${f(y0 + (y1 - y0) * 0.25)} ${f(x + W * u * 0.18)} ${f(y0 + (y1 - y0) * 0.6)} ${f(x)} ${f(y1)}`, null, { color: hex(rgb(hc)!.map((v) => v * 0.78)), width: lw * 0.9 }); }
  }
  for (const n of ["Hat", "Horns"]) { const e = layer(n); if (e) copy(e); }
  out[bid] = { id: bid, kind: "group", name: "head_back", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { ...s.nodes[hid].t }, children: kids } as SceneNode;
  return out;
}
/** Puts a Face Creator face on the character as its whole head (named layers that turn in 360); the body takes the face's skin colour. */
export function putFace(s0: Scene, charId: Id, P: FaceParams, spot?: { x: number; chin: number; w: number }): Scene {
  let sc = atRest(s0, charId); const r0 = rigOf(sc.nodes[charId]); if (!r0) return s0; const hb = boneMap(r0).head; if (!hb) return s0;
  const at = spot ?? faceSpot(sc, charId), old = slotParts(sc, charId, "head"), size = old[0]?.fit?.s ?? 1, skin0 = skinOf(sc, charId), main = old.find((p) => /^head$/i.test(sc.nodes[p.node].name)) ?? old[old.length - 1], hid = uid("fchead");
  const gone = new Set(old.map((p) => p.node)), swap = (l: Id[]): Id[] => { const o = main && l.includes(main.node) ? l.map((q) => (q === main.node ? hid : q)) : [...l, hid]; return o.filter((q) => !gone.has(q)); }, kids = swap(kidsOf(sc, charId));
  sc = deleteNodes(sc, [...gone]);
  sc = { ...sc, nodes: { ...sc.nodes, [hid]: { id: hid, kind: "group", name: FC_NAME, parent: charId, visible: true, locked: false, opacity: 1, depth: 1, t: { x: at.x, y: at.chin, rot: 0, sx: 1, sy: 1 }, children: [], extra: { cmpFace: at } } as unknown as SceneNode, [charId]: { ...(sc.nodes[charId] as G), children: kids } } };
  sc = fillFace(sc, hid, P, "head", at.w);
  // the chin where the old one was (the layers are made round the face's middle)
  const face = kidsOf(sc, hid).find((q) => sc.nodes[q].name === "Face"), skinShape = face && kidsOf(sc, face).map((q) => sc.nodes[q]).find((n): n is ShapeNode => n.kind === "shape" && n.name === "Skin"), down = skinShape ? geomBox(skinShape.geom).y1 : at.w * 0.6;
  sc = { ...sc, nodes: { ...sc.nodes, [hid]: { ...sc.nodes[hid], t: { ...sc.nodes[hid].t, y: at.chin - down } } } };
  sc = setRig(sc, charId, (r) => ({ ...r, parts: r.parts.filter((p) => !gone.has(p.node)), order: r.order && (Object.fromEntries(Object.entries(r.order).map(([v, l]) => [v, swap(l!)])) as Rig["order"]), turn: turnMode(r), headViews: undefined, h360: undefined, fx: undefined, fv: undefined }));
  // long hair behind the body from the front; from behind the face gives way to the back of the head (drawn from the same layers)
  const bid = uid("fcback"), backs = backOfHead(sc, hid, bid, P), hairB = kidsOf(sc, hid).filter((q) => /^(Hair|Hat) back$/.test(sc.nodes[q].name)), hb2 = uid("fchair");
  const addTo = (l: Id[]): Id[] => { const o = l.flatMap((q) => (q === hid ? [hid, ...(backs[bid] ? [bid] : [])] : [q])); return hairB.length ? [hb2, ...o] : o; };
  if (hairB.length) sc = { ...sc, nodes: { ...sc.nodes, [hid]: { ...(sc.nodes[hid] as G), children: kidsOf(sc, hid).filter((q) => !hairB.includes(q)) }, ...Object.fromEntries(hairB.map((q) => [q, { ...sc.nodes[q], parent: hb2 }])), [hb2]: { id: hb2, kind: "group", name: "hair_back", parent: charId, visible: true, locked: false, opacity: 1, depth: 1, t: { ...sc.nodes[hid].t }, children: hairB } as SceneNode } };
  if (backs[bid]) sc = { ...sc, nodes: { ...sc.nodes, ...backs, [bid]: { ...backs[bid], parent: charId } } };
  sc = { ...sc, nodes: { ...sc.nodes, [charId]: { ...(sc.nodes[charId] as G), children: addTo(kidsOf(sc, charId)) } } };
  const all = [hid, ...(backs[bid] ? [bid] : []), ...(hairB.length ? [hb2] : [])];
  sc = setRig(sc, charId, (r) => { let vt = r.vt; if (vt) vt = Object.fromEntries(Object.entries(vt).map(([k, o]) => [k, Object.fromEntries(Object.entries(o).filter(([q]) => !gone.has(q)))]));
    if (backs[bid]) { for (const q of all) if (q !== bid) { vt = setOff(vt, "90:0", q, { h: 0.001 }); vt = setOff(vt, "135:0", q, { h: 1 }); vt = setOff(vt, "180:0", q, { h: 1 }); } vt = setOff(vt, "0:0", bid, { h: 1 }); vt = setOff(vt, "90:0", bid, { h: 1 }); vt = setOff(vt, "135:0", bid, { h: 0.001 }); vt = setOff(vt, "180:0", bid, { h: 0.001 }); }      // 0.001 = "set, shown": the change is half way between side and 3/4 back
    return { ...r, vt, order: r.order && (Object.fromEntries(Object.entries(r.order).map(([v, l]) => [v, addTo(l!)])) as Rig["order"]) }; });
  for (const q of all) sc = bindPart(sc, charId, q, hb);
  if (size !== 1) for (const q of all) sc = fitPart(sc, charId, q, { x: 0, y: 0, r: 0, s: size });
  sc = turnOnChar(ensure360(applyRigs(sc), charId).scene, charId, hid, P, at.w);
  if (backs[bid]) sc = setRig(sc, charId, (r) => ({ ...r, h360: r.h360 && { ...r.h360, over: 0.25 } }));      // it goes on turning past the side until the back of the head takes over (it used to fall back to the front there)
  const skin1 = typeof P.skin === "string" ? P.skin.toLowerCase() : null;
  if (skin0 && skin1) { for (const k of PART_SLOTS) if (k.id !== "head") for (const p of slotParts(sc, charId, k.id)) sc = tintSkin(sc, charId, p.node, skin0, skin1); sc = { ...sc, nodes: { ...sc.nodes, [charId]: { ...sc.nodes[charId], extra: { ...(sc.nodes[charId].extra as object), cmpSkin: skin1 } as never } } }; }
  sc = ensureFx(applyRigs(sc), charId).scene;
  // back to the pose and view it had
  const keep = rigOf(s0.nodes[charId])!; sc = setRig(sc, charId, (r) => ({ ...r, view: keep.view, pitch: keep.pitch, pose: keep.pose, fw: keep.fw, z: keep.z, vo: keep.vo, root: keep.root, pins: keep.pins, m3: keep.m3, hx: keep.hx ?? 0, hy: keep.hy ?? 0 }));
  return applyRigs(sc);
}

// ---- colours -----------------------------------------------------------------------------------------------------------------------
const rgb = (c: string): [number, number, number] | null => { const m = /^#([0-9a-f]{6})/i.exec(c); if (!m) return null; const v = parseInt(m[1], 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const hex = (v: number[]) => "#" + v.map((q) => Math.max(0, Math.min(255, Math.round(q))).toString(16).padStart(2, "0")).join("");
const hsv = ([r, g, b]: number[]): [number, number, number] => { const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; let h = 0; if (d) h = M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, M ? d / M : 0, M / 255]; };
const shapesIn = (s: Scene, id: Id): ShapeNode[] => subtree(s, id, []).map((q) => s.nodes[q]).filter((n): n is ShapeNode => n?.kind === "shape");
const area = (n: ShapeNode): number => { const b = geomBox(n.geom); return Math.max(0, (b.x1 - b.x0) * (b.y1 - b.y0)); };
const biggest = (list: ShapeNode[]): string | null => { const m = new Map<string, number>(); for (const n of list) if (n.fill?.type === "solid" && rgb(n.fill.color)) m.set(n.fill.color.toLowerCase(), (m.get(n.fill.color.toLowerCase()) ?? 0) + area(n)); return [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null; };
const skinny = (c: string | null): c is string => { if (!c) return false; const q = rgb(c); if (!q) return false; const [h, sa, v] = hsv(q); return (h <= 45 || h >= 345) && sa > 0.08 && sa < 0.8 && v > 0.2; };
/** A stick person: lines, not a body - it takes a face, but clothes drawn for a body do not fit it. */
export const isStick = (s: Scene, charId: Id): boolean => { const p = slotParts(s, charId, "arms")[0]; return !!p && !shapesIn(s, p.node).some((n) => n.fill); };
/** The character's skin colour: its hands', else its face's. */
export function skinOf(s: Scene, charId: Id): string | null {
  const r = rigOf(s.nodes[charId]), kx = s.nodes[charId]?.extra as { partSkin?: string; cmpSkin?: string } | undefined, kept = kx?.cmpSkin ?? kx?.partSkin; if (!r) return null; if (kept) return kept;      // a saved part remembers its character's skin
  for (const p of slotParts(s, charId, "hands")) { const c = r.bh?.[p.node]?.col?.[0] ?? biggest(shapesIn(s, p.node)); if (skinny(c)) return c.toLowerCase(); }
  for (const p of slotParts(s, charId, "head")) { const f = subtree(s, p.node, []).map((q) => s.nodes[q]).find((n) => /^(face|skin|head)$/i.test(n.name) && n.id !== p.node), c = biggest(shapesIn(s, f?.id ?? p.node)); if (skinny(c)) return c.toLowerCase(); }
  return null;
}
const mapPaint = <T,>(p: T, f: (c: string) => string): T => { const q = p as unknown as { type?: string; color?: string } | null; return q && typeof q.color === "string" && (q.type === undefined || q.type === "solid") ? ({ ...q, color: f(q.color) } as unknown as T) : p; };
/** Changes colours of a part (its fills and lines, a bone hand's colours too). */
export function recolorPart(s: Scene, charId: Id, part: Id, f: (c: string) => string): Scene {
  const nodes = { ...s.nodes }; for (const n of shapesIn(s, part)) { const fill = mapPaint(n.fill, f), stroke = mapPaint(n.stroke, f), sk = skOf(n), was = (p: unknown) => (p as { color?: string } | null)?.color;
    nodes[n.id] = { ...n, fill, stroke, ...(sk ? { extra: { ...(n.extra as object), cmpSk: { f: was(fill) === was(n.fill) ? sk.f : undefined, s: was(stroke) === was(n.stroke) ? sk.s : undefined } } as never } : {}) }; }
  const out = { ...s, nodes }, bh = rigOf(s.nodes[charId])?.bh?.[part];
  return bh?.col ? setRig(out, charId, (r) => ({ ...r, bh: { ...r.bh, [part]: { ...bh, col: bh.col!.map(f) as [string, string, string] } } })) : out;
}
// Skin: the first time a part gets another skin colour, every skin-coloured fill / line on it is noted with how much darker or lighter it is
// than the skin (extra.cmpSk); from then on the notes are painted, so any skin -> green -> grey -> back to the first one is exact, and a
// white collar next to white ghost skin never turns into skin.
type Sk = { f?: number[]; s?: number[] };
const skOf = (n: SceneNode | undefined): Sk | undefined => (n?.extra as { cmpSk?: Sk } | undefined)?.cmpSk;
function tintSkin(s: Scene, charId: Id, part: Id, a: string, b: string): Scene {
  const A = rgb(a), B = rgb(b), pn = s.nodes[part]; if (!A || !B || !pn) return s; const [ha, sa, va] = hsv(A), px = pn.extra as { cmpSkin?: 1; cmpBh?: (number[] | null)[] } | undefined, noted = !!px?.cmpSkin;
  const ratio = (c: string | undefined): number[] | undefined => { const C = c ? rgb(c) : null; if (!C) return undefined; if (c!.slice(0, 7).toLowerCase() === a) return [1, 1, 1];
    const [h, sc, v] = hsv(C), dh = Math.abs(((h - ha + 540) % 360) - 180); return dh <= 14 && Math.abs(sc - sa) < 0.22 && v / va > 0.4 && v / va < 1.12 ? C.map((q, i) => (A[i] ? q / A[i] : 1)) : undefined; };
  const lit = (r: number[]) => hex(B.map((q, i) => q * r[i])), nodes = { ...s.nodes }, bh = rigOf(s.nodes[charId])?.bh?.[part];
  for (const n of shapesIn(s, part)) { const sk = noted ? skOf(n) : { f: n.fill?.type === "solid" ? ratio(n.fill.color) : undefined, s: ratio(n.stroke?.color) }; if (!sk || (!sk.f && !sk.s)) continue;
    nodes[n.id] = { ...n, fill: sk.f && n.fill?.type === "solid" ? { ...n.fill, color: lit(sk.f) + n.fill.color.slice(7) } : n.fill, stroke: sk.s && n.stroke ? { ...n.stroke, color: lit(sk.s) + n.stroke.color.slice(7) } : n.stroke, extra: { ...(n.extra as object), cmpSk: sk } as never }; }
  const cb = bh?.col ? (noted && px?.cmpBh ? px.cmpBh : bh.col.map((c) => ratio(c) ?? null)) : undefined;
  nodes[part] = { ...pn, extra: { ...(pn.extra as object), cmpSkin: 1, ...(cb ? { cmpBh: cb } : {}) } as never };
  const out = { ...s, nodes }; return cb && bh?.col ? setRig(out, charId, (r) => ({ ...r, bh: { ...r.bh, [part]: { ...bh, col: bh.col!.map((c, i) => (cb[i] ? lit(cb[i]!) : c)) as [string, string, string] } } })) : out;
}
/** The colours a slot shows, biggest first. */
