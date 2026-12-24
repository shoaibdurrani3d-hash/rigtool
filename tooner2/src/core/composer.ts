// 🧩 Composer (owner 2026-12-24: "continue with cartoon animator"): a character is put together from DRAWN parts, the way Cartoon
// Animator's Actor Composer does it - pick a head, a body, arms, hands, legs or feet from any other character and it replaces the part
// here. Nothing is generated: the part's own drawings (every view, its layers, sprites, 360 points, bends) come over as they are.
//   - A part hangs on a bone. Its drawing is kept in the BONE's space, so it sits on the same joint here in every view; it is sized by
//     the bone's length (an arm: the whole arm, shoulder to wrist).
//   - The skeleton, poses, library motions, keys and the 360 turn stay: they work on bones, not on drawings.
//   - The part takes the replaced part's place in the layer order of every view.
import { deleteNodes, subtree, uid } from "./doc";
import { affMul, geomBox, type Aff } from "./geom";
import { boneMap } from "./boneMap";
import { noSlots, packCharacter, placeCharacter, shapesOf, type SavedChar } from "./myChars";
import { applyRigs, partBind, restAt, rigHeight, rigOf, setRig, SLOTS, type Rig, type RigPart, type Slot } from "./rig";
import type { Id, Scene, SceneNode, ShapeNode } from "./types";

export type PartSlot = "head" | "body" | "arms" | "hands" | "legs" | "feet";
export const PART_SLOTS: { id: PartSlot; icon: string; label: string }[] = [
  { id: "head", icon: "🙂", label: "Head & hair" }, { id: "body", icon: "👕", label: "Body" }, { id: "arms", icon: "💪", label: "Arms" },
  { id: "hands", icon: "✋", label: "Hands" }, { id: "legs", icon: "👖", label: "Legs & hips" }, { id: "feet", icon: "👟", label: "Feet" },
];
const STD_SLOT: Record<string, PartSlot> = { hips: "legs", chest: "body", neck: "body", head: "head", uaR: "arms", faR: "arms", uaL: "arms", faL: "arms", haR: "hands", haL: "hands", thR: "legs", shR: "legs", thL: "legs", shL: "legs", ftR: "feet", ftL: "feet", toeR: "feet", toeL: "feet" };
const CHAIN: Partial<Record<string, string[]>> = { uaR: ["uaR", "faR"], uaL: ["uaL", "faL"], thR: ["thR", "shR"], thL: ["thL", "shL"], chest: ["chest"], hips: ["hips"] };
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

const chainLen = (r: Rig, back: Record<string, string>, std: string): number => {
  let L = 0; for (const q of CHAIN[std] ?? [std]) { const b = r.bones.find((x) => x.id === back[q]); if (b) L += Math.max(...SLOTS.map((v) => restAt(b, v).len)); }
  return L;
};
// a part's own data in the rig, keyed by the part's (or a layer's) id
const ID_KEYS = ["a360", "sprite", "flip", "shape", "bh", "hf"] as const;

const mS0 = (r: Rig, p: RigPart) => stdOf(r).get(p.bone);

/** Puts the slot's parts of character `from` (in scene `src`) on character `to`. The part keeps its drawings; bones, motion and keys stay. */
export function swapParts(s0: Scene, to: Id, src0: Scene, from: Id, slot: PartSlot, opt: { skin?: boolean } = {}): Scene {
  const r0 = rigOf(s0.nodes[to]); if (!r0 || !rigOf(src0.nodes[from])) return s0;
  const src1 = atRest(src0, from), src = { ...src1, nodes: noSlots(src1.nodes) }, rs = rigOf(src.nodes[from])!, take = slotParts(src, from, slot); if (!take.length) return s0;
  // legs drawn without a hips piece (they go up under a long top) leave this character's own hips where they are, in the new trousers' colour
  const stdT = stdOf(r0), hasHips = take.some((p) => mS0(rs, p) === "hips"), old = slotParts(s0, to, slot).filter((p) => hasHips || stdT.get(p.bone) !== "hips"), keptHips = slot === "legs" && !hasHips ? slotParts(s0, to, slot).filter((p) => stdT.get(p.bone) === "hips") : [];
  const oldIds = old.map((p) => p.node), mS = stdOf(rs), bS = boneMap(rs) as Record<string, string>, bT = boneMap(r0) as Record<string, string>;
  const usable = take.filter((p) => bT[mS.get(p.bone)!]); if (!usable.length) return s0;
  // ---- the copies: new ids; every reference between the part's own layers follows (masks, sprites, 360 points)
  const map = new Map<Id, Id>(); for (const p of usable) for (const q of subtree(src, p.node, [])) map.set(q, uid(src.nodes[q].kind === "group" ? "g" : "s"));
  const re = (v: unknown): unknown => typeof v === "string" ? map.get(v) ?? v : Array.isArray(v) ? v.map(re) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, q]) => [map.get(k) ?? k, re(q)])) : v;
  const copy = <T,>(v: T): T => re(JSON.parse(JSON.stringify(v))) as T;
  const nodes: Record<Id, SceneNode> = {}; for (const q of map.keys()) { const n = copy(src.nodes[q]); nodes[n.id] = n; }
  for (const p of usable) nodes[map.get(p.node)!].parent = to;
  // ---- on this skeleton's bone: the same joint, sized by the bones
  // (head, hands and feet by the whole body's height - their bones are only stubs, drawn differently in every character; a body by the
  // spine, hips to neck: characters split it differently between the two bones)
  const up = (r: Rig, back: Record<string, string>) => chainLen(r, back, "chest") + chainLen(r, back, "hips");
  const sizeOf = (std: string): number => { if (slot === "head" || slot === "hands" || slot === "feet") { const a = rigHeight(rs), b = rigHeight(r0); return a > 1e-6 && b > 1e-6 ? b / a : 1; }
    if (slot === "body") { const a = up(rs, bS), b = up(r0, bT); return a > 1e-6 && b > 1e-6 ? b / a : 1; }
    const a = chainLen(rs, bS, std), b = chainLen(r0, bT, std); return a > 1e-6 && b > 1e-6 ? b / a : 1; };
  const parts: RigPart[] = usable.map((p) => {
    const std = mS.get(p.bone)!, k = sizeOf(std), K: Aff = [k, 0, 0, k, 0, 0], { fit: _f, adj, ...rest } = copy(p);
    void _f; const skin = rest.skin ? { ...rest.skin, bones: rest.skin.bones.map((b) => bT[mS.get(b) ?? ""]).filter((b): b is string => !!b) } : undefined;
    const zones = skin?.zones ? Object.fromEntries(Object.entries(skin.zones).map(([b, z]) => [bT[mS.get(b) ?? ""] ?? b, z])) : undefined;
    return { ...rest, bone: bT[std], bind: affMul(K, partBind(rs, p)), ...(adj ? { adj } : {}), ...(skin ? { skin: { ...skin, ...(zones ? { zones } : {}) } } : {}) };
  });
  // ---- which new part stands for which old one (same bone, in order): it takes that one's layer place and keys
  // (the same name first - head to head, hair_back to hair_back; else the biggest of each bone)
  const twin = new Map<Id, Id>(), done = new Set<Id>(), big = (s: Scene | null, id: Id) => { let a = 0; for (const q of s ? subtree(s, id, []) : []) { const n = s!.nodes[q]; if (n.kind === "shape") a = Math.max(a, area(n)); } return a; };
  for (const p of parts) { const o = old.find((q) => q.bone === p.bone && !twin.has(q.node) && s0.nodes[q.node].name.toLowerCase() === nodes[p.node].name.toLowerCase()); if (o) { twin.set(o.node, p.node); done.add(p.node); } }
  for (const b of new Set(parts.map((p) => p.bone))) { const mine = parts.filter((p) => p.bone === b), its = old.filter((q) => q.bone === b); if (!its.length || mine.some((p) => done.has(p.node))) continue;
    const at = { nodes } as unknown as Scene; mine.sort((x, y) => big(at, y.node) - big(at, x.node)); its.sort((x, y) => big(s0, y.node) - big(s0, x.node)); twin.set(its[0].node, mine[0].node); }
  // the counterpart of a part of the source character on this one (for a part that has no old one here: it goes next to its neighbour)
  const there = (id: Id): Id | null => { if (map.has(id)) return map.get(id)!; const p = rs.parts.find((q) => q.node === id), b = p && bT[mS.get(p.bone) ?? ""]; return (b && r0.parts.find((q) => q.bone === b && !oldIds.includes(q.node))?.node) || null; };
  const place = (list: Id[], srcList: Id[]): Id[] => {
    const out = list.map((q) => twin.get(q) ?? q).filter((q) => !oldIds.includes(q)), mine = srcList.filter((q) => map.has(q));
    for (const q of mine) { const n = map.get(q)!; if (out.includes(n)) continue;
      const i = srcList.indexOf(q); let at = 0;
      for (let k = i - 1; k >= 0; k--) { const t = there(srcList[k]), j = t ? out.indexOf(t) : -1; if (j >= 0) { at = j + 1; break; } }
      out.splice(at, 0, n); }
    return out;
  };
  const kids = place(kidsOf(s0, to), kidsOf(src, from));
  let sc = deleteNodes(s0, oldIds);
  const gone = new Set<Id>(); for (const q of oldIds) subtree(s0, q, []).forEach((x) => gone.add(x));
  sc = { ...sc, nodes: { ...sc.nodes, ...nodes, [to]: { ...(sc.nodes[to] as G), children: kids } } };
  const merge = <T,>(a?: Record<string, T>, b?: Record<string, T>) => (b ? { ...b, ...(a ?? {}) } : a);
  sc = { ...sc, textures: merge(s0.textures, src0.textures), lib: merge(s0.lib, src0.lib), fonts: merge(s0.fonts, src0.fonts) };
  // ---- the rig: the new parts, their order in every view, their own settings
  sc = setRig(sc, to, (r) => {
    const q: Rig = { ...r, parts: [...r.parts.filter((p) => !gone.has(p.node)), ...parts] };
    const slots = SLOTS.filter((v) => r.order?.[v] || rs.order?.[v]);
    if (slots.length) q.order = Object.fromEntries(slots.map((v) => [v, place(r.order?.[v] ?? kidsOf(s0, to), rs.order?.[v] ?? kidsOf(src, from))])) as Partial<Record<Slot, Id[]>>;
    for (const k of ID_KEYS) { const mine = Object.entries((r[k] ?? {}) as Record<Id, unknown>).filter(([id]) => !gone.has(id)), its = Object.entries((rs[k] ?? {}) as Record<Id, unknown>).filter(([id]) => map.has(id)).map(([id, v]) => [map.get(id)!, copy(v)] as [Id, unknown]), all = [...mine, ...its];
      (q as unknown as Record<string, unknown>)[k] = all.length ? Object.fromEntries(all) : undefined; }
    const clip: Partial<Record<Slot, Record<Id, import("./rig").ViewClip>>> = {};
    for (const v of SLOTS) { const m: Record<Id, import("./rig").ViewClip> = {}; for (const [id, c] of Object.entries(r.clip?.[v] ?? {})) if (!gone.has(id) && !gone.has(c.by)) m[id] = c;
      for (const [id, c] of Object.entries(rs.clip?.[v] ?? {})) if (map.has(id) && map.has(c.by)) m[map.get(id)!] = copy(c); if (Object.keys(m).length) clip[v] = m; }
    q.clip = Object.keys(clip).length ? clip : undefined;
    if (q.a3ed && gone.has(q.a3ed.part)) q.a3ed = undefined;
    if (slot === "head") { q.h360 = rs.h360 && map.has(rs.h360.frame) ? copy(rs.h360) : undefined; q.fx = rs.fx && map.has(rs.fx.frame) ? copy(rs.fx) : undefined; q.fv = q.fx ? r.fv : undefined; }
    if (rs.headViews && slot === "head") q.headViews = true;
    return q;
  });
  // ---- keys that name the part (fingers, sprites, flips): on to the new one
  const tr = sc.anim?.tracks[to];
  if (tr && twin.size) { const out: typeof tr = {}; for (const [k, v] of Object.entries(tr)) { let kk = k; for (const [a, b] of twin) kk = kk.split(a).join(b); out[kk] = v; } sc = { ...sc, anim: { ...sc.anim!, tracks: { ...sc.anim!.tracks, [to]: out } } }; }
  if (opt.skin !== false) { const a = skinOf(src, from), b = skinOf(s0, to); if (a && b && a !== b) for (const p of parts) sc = tintSkin(sc, to, p.node, a, b); }
  if (keptHips.length) { const leg = biggest(parts.flatMap((p) => shapesIn(sc, p.node))); if (leg) for (const h of keptHips) { const was = biggest(shapesIn(sc, h.node)); if (was) sc = recolorPart(sc, to, h.node, (c) => (c.toLowerCase() === was ? leg : c)); } }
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
/** The character's skin colour: its hands', else its face's. */
export function skinOf(s: Scene, charId: Id): string | null {
  const r = rigOf(s.nodes[charId]), kept = (s.nodes[charId]?.extra as { partSkin?: string } | undefined)?.partSkin; if (!r) return null; if (kept) return kept;      // a saved part remembers its character's skin
  for (const p of slotParts(s, charId, "hands")) { const c = r.bh?.[p.node]?.col?.[0] ?? biggest(shapesIn(s, p.node)); if (skinny(c)) return c.toLowerCase(); }
  for (const p of slotParts(s, charId, "head")) { const f = subtree(s, p.node, []).map((q) => s.nodes[q]).find((n) => /^(face|skin|head)$/i.test(n.name) && n.id !== p.node), c = biggest(shapesIn(s, f?.id ?? p.node)); if (skinny(c)) return c.toLowerCase(); }
  return null;
}
const mapPaint = <T,>(p: T, f: (c: string) => string): T => { const q = p as unknown as { type?: string; color?: string } | null; return q && typeof q.color === "string" && (q.type === undefined || q.type === "solid") ? ({ ...q, color: f(q.color) } as unknown as T) : p; };
/** Changes colours of a part (its fills and lines, a bone hand's colours too). */
export function recolorPart(s: Scene, charId: Id, part: Id, f: (c: string) => string): Scene {
  const nodes = { ...s.nodes }; for (const n of shapesIn(s, part)) nodes[n.id] = { ...n, fill: mapPaint(n.fill, f), stroke: mapPaint(n.stroke, f) };
  const out = { ...s, nodes }, bh = rigOf(s.nodes[charId])?.bh?.[part];
  return bh?.col ? setRig(out, charId, (r) => ({ ...r, bh: { ...r.bh, [part]: { ...bh, col: bh.col!.map(f) as [string, string, string] } } })) : out;
}
// skin a -> skin b, with its own shades (a shade keeps how much darker it is); other colours stay
function tintSkin(s: Scene, charId: Id, part: Id, a: string, b: string): Scene {
  const A = rgb(a)!, B = rgb(b)!, [ha, sa, va] = hsv(A);
  return recolorPart(s, charId, part, (c) => {
    const C = rgb(c); if (!C) return c; if (c.toLowerCase() === a) return b;
    const [h, sc, v] = hsv(C), dh = Math.abs(((h - ha + 540) % 360) - 180);
    return dh <= 14 && Math.abs(sc - sa) < 0.22 && v / va > 0.55 && v / va < 1.12 ? hex(C.map((q, i) => (A[i] ? (q / A[i]) * B[i] : B[i]))) : c;
  });
}
/** The colours a slot shows, biggest first. */
export function slotColors(s: Scene, charId: Id, slot: PartSlot): string[] {
  const m = new Map<string, number>(), add = (c: string | undefined, a: number) => { if (c && rgb(c)) m.set(c.toLowerCase(), (m.get(c.toLowerCase()) ?? 0) + a); }, bh = rigOf(s.nodes[charId])?.bh;
  for (const p of slotParts(s, charId, slot)) { if (bh?.[p.node]?.col) { bh[p.node].col!.forEach((c, i) => add(c, 1000 - i)); continue; } for (const n of shapesIn(s, p.node)) if (n.fill?.type === "solid") add(n.fill.color, area(n)); }
  return [...m].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}
/** One colour of a slot -> another, on every part of the slot; an outline drawn as a darker shade of it follows (it stays as much darker). */
export function recolorSlot(s: Scene, charId: Id, slot: PartSlot, from: string, to: string): Scene {
  let out = s; const a = from.toLowerCase(), A = rgb(a), B = rgb(to); if (!A || !B) return s; const [ha, , va] = hsv(A);
  const shade = (c: string): string => { const C = rgb(c); if (!C) return c; const [h, sa, v] = hsv(C); return sa > 0.15 && Math.abs(((h - ha + 540) % 360) - 180) <= 20 ? hex(B.map((q) => q * Math.min(1, v / (va || 1)))) : c; };
  for (const p of slotParts(s, charId, slot)) {
    const nodes = { ...out.nodes }; for (const n of shapesIn(out, p.node)) if (n.stroke && n.fill?.type === "solid" && n.fill.color.toLowerCase() === a && n.stroke.color.toLowerCase() !== a) nodes[n.id] = { ...n, stroke: { ...n.stroke, color: shade(n.stroke.color) } };
    out = recolorPart({ ...out, nodes }, charId, p.node, (c) => (c.toLowerCase() === a ? to : c));
  }
  return applyRigs(out);
}

// ---- pictures ----------------------------------------------------------------------------------------------------------------------
const esc = (t: string) => t.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);
/** The character (or only some of its parts) as an SVG picture, as it stands now. */
export function partsSvg(s: Scene, charId: Id, only: Id[] | null = null, box?: { x0: number; y0: number; x1: number; y1: number }): { svg: string; box: { x0: number; y0: number; x1: number; y1: number } | null } {
  const lists = only ? only.map((q) => shapesOf(s, q)) : [shapesOf(s, charId)]; let b = box ?? null;
  if (!b) for (const l of lists) if (l.box) b = b ? { x0: Math.min(b.x0, l.box.x0), y0: Math.min(b.y0, l.box.y0), x1: Math.max(b.x1, l.box.x1), y1: Math.max(b.y1, l.box.y1) } : l.box;
  const r = (v: number) => Math.round(v * 10) / 10; if (!b) return { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>', box: null };
  const m = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.05, defs: string[] = []; let i = 0;
  const body = lists.flatMap((l) => l.paths).filter((p) => { const q = (p.d.match(/-?\d+\.?\d*(?:e-?\d+)?/g) ?? []).map(Number); let a = Infinity, z = -Infinity, c = Infinity, w = -Infinity; q.forEach((v, k) => { if (k % 2) { c = Math.min(c, v); w = Math.max(w, v); } else { a = Math.min(a, v); z = Math.max(z, v); } }); return Math.max(z - a, w - c) > 0.3; }).map(      /* a drawing shrunk to a point (not seen from this side) is left out */(p) => { let cl = ""; if (p.clip && !p.clipOut) { const id = "c" + i++; defs.push(`<clipPath id="${id}"><path d="${esc(p.clip)}"/></clipPath>`); cl = ` clip-path="url(#${id})"`; }
    return `<path d="${esc(p.d)}" fill="${esc(p.fill)}"${p.ev ? ' fill-rule="evenodd"' : ""} stroke="${esc(p.stroke)}" stroke-width="${r(p.w)}" stroke-linejoin="round" stroke-linecap="round"${p.op < 1 ? ` opacity="${r(p.op)}"` : ""}${cl}/>`; }).join("");
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r(b.x0 - m)} ${r(b.y0 - m)} ${r(b.x1 - b.x0 + 2 * m)} ${r(b.y1 - b.y0 + 2 * m)}"><defs>${defs.join("")}</defs>${body}</svg>`, box: b };
}

// ---- My parts: a saved part = a saved character with only that slot's parts left (so it opens like any character and swaps the same way)
export interface SavedPart { format: "tooner2-part"; version: 1; id: string; name: string; slot: PartSlot; created: number; thumb: string; char: SavedChar }
export function packPart(s: Scene, charId: Id, slot: PartSlot, name: string): SavedPart | null {
  const keep = new Set(slotParts(s, charId, slot).map((p) => p.node)); if (!keep.size) return null;
  const sk = skinOf(s, charId), rest = atRest(s, charId), thumb = partsSvg(rest, charId, kidsOf(rest, charId).filter((q) => keep.has(q))).svg;
  const drop = kidsOf(rest, charId).filter((q) => !keep.has(q)); let bare = deleteNodes(rest, drop);
  bare = setRig(bare, charId, (r) => ({ ...r, parts: r.parts.filter((p) => keep.has(p.node)), order: r.order && Object.fromEntries(Object.entries(r.order).map(([k, l]) => [k, l!.filter((q) => keep.has(q))])), ...(slot === "head" ? {} : { h360: undefined, fx: undefined, fv: undefined }) }));
  const c = packCharacter(bare, charId, name, "p" + uid("")); if (!c) return null;
  c.thumb = ""; const root = c.nodes[c.roots[0]]; root.extra = { ...root.extra, partSkin: sk } as never;
  return { format: "tooner2-part", version: 1, id: c.id, name: c.name, slot, created: Date.now(), thumb, char: c };
}
export const openPart = (p: SavedPart, empty: Scene): { scene: Scene; id: Id } => placeCharacter(empty, p.char, 0, 0);
export function parsePart(text: string): SavedPart | null { try { const p = JSON.parse(text) as SavedPart; return p?.format === "tooner2-part" && p.char?.nodes && p.char.roots?.length && PART_SLOTS.some((q) => q.id === p.slot) ? p : null; } catch { return null; } }
