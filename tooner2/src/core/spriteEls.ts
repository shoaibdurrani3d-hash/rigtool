// 3D-7 Sprite Editor + Hand Pose Editor (Cartoon Animator's Sprite Editor (S) and Hand Pose Editor; mockup tests/browser/mockups-3d7-sprites.html):
// a hand / foot's drawings ("elements"). Two kinds:
//  - element drawings inside the part: Ben's sheet drawings (Relaxed, 3/4, Side, Back, Palm, Fist... ids <part>_sheet_<tag>_<i>) or ones
//    made here (extra.el = the name). Point-only shapes: the 360 Angle Creator's table picks one per angle ("Auto"), a key forces one;
//  - sprites in the part's list (core/sprites.ts: the 54-hand library, an SVG sheet, the part's own drawing) shown in its slot shapes.
// A sprite key is the part's "rig.p.<part>" hold key (0 = Auto, n = the list's n-th: a list entry may name an element: { sheet: name }).
// Hands Facing = "rig.hf.<part>" (rig.ts HF_NAMES). Auto Hand Flip / Palm Facing / Hand Flip = rig.hand (the Hand tab).
import type { Id, Scene, SceneNode, ShapeNode } from "./types";
import { setKey } from "./anim";
import { elOfShape, elTag, partBind, rigOf, setRig, type HandOpts, type Rig } from "./rig";
import { handLibrary, setSprites, spriteOf, spriteSetOf, type Sprite, type SpriteRef } from "./sprites";
import { akey } from "./angle360";
import { SHEET_NAMES, addSheetDrawing } from "./benSetup";
import { affInv } from "./geom";
import { BH_COLS, BH_REST, FC_KEYS, FINGERS, JOINT_KEYS, curlsOf, nearestGesture, type BoneHandOpts, type Curls, type Finger, type Joints } from "./boneHand";
import { geomToPaths, mapPaths, parseD, toD } from "./paths";

export const COLS = [0, 45, 90, 135, 180];
// CTA's gesture styles over the 54-hand library (1-based numbers as the library shows them)
export const GESTURES: Record<string, number[]> = {
  Natural: [21, 22, 23, 40, 44, 45, 13, 41, 8], Number: [1, 52, 24, 12, 38, 32, 7, 27], Sign: [6, 28, 4, 30, 5, 29, 31, 34, 42, 16, 3],
  Hold: [18, 48, 49, 25, 26, 39, 2, 51], Reach: [9, 10, 53, 15, 19, 35, 47, 20, 46], Open: [11, 14, 36, 37, 33, 43, 17, 50, 54],
};
const NAMES = new Map([...SHEET_NAMES.hands, ...SHEET_NAMES.feet].map((n) => [elTag(n), n]));
export interface El { name: string; tag: string; ids: Id[]; angles: number[]; keys: string[] }
const shapeKids = (s: Scene, part: Id): ShapeNode[] => { const g = s.nodes[part]; return g && g.kind === "group" ? g.children.map((c) => s.nodes[c]).filter((q): q is ShapeNode => q?.kind === "shape") : []; };
const a3dOf = (n: SceneNode) => (n.extra as { a3d?: Record<string, string> } | undefined)?.a3d ?? {};
// the part's element drawings, in Ben's sheet order, with the angles (row "across") and all pad points that use them
export function elementsOf(s: Scene, part: Id): El[] {
  const by = new Map<string, El>();
  for (const n of shapeKids(s, part)) {
    const tag = elOfShape(n); if (!tag) continue; const e = by.get(tag) ?? { name: (n.extra as { el?: string } | undefined)?.el ?? NAMES.get(tag) ?? tag, tag, ids: [], angles: [], keys: [] }; by.set(tag, e); e.ids.push(n.id);
    for (const [k, d] of Object.entries(a3dOf(n))) if (d && !e.keys.includes(k)) e.keys.push(k);
  }
  for (const e of by.values()) e.angles = COLS.filter((c) => e.keys.includes(akey(c, 0)));
  const order = [...NAMES.keys()]; return [...by.values()].sort((a, b) => (order.indexOf(a.tag) + 1 || 99) - (order.indexOf(b.tag) + 1 || 99));
}
export const roleOf = (r: Rig, part: Id): "hand" | "foot" | null => { const b = r.bones.find((q) => q.id === r.parts.find((p) => p.node === part)?.bone); return b?.role === "hand" || b?.role === "foot" ? b.role : null; };
// Ben's sheet drawings not in this part yet (one click adds them); only for parts that already hold sheet drawings
export function sheetMissing(s: Scene, char: Id, part: Id): string[] {
  const r = rigOf(s.nodes[char]), role = r ? roleOf(r, part) : null; if (!role || !shapeKids(s, part).some((n) => /_sheet_/.test(n.id))) return [];
  const have = new Set(elementsOf(s, part).map((e) => e.tag)); return SHEET_NAMES[role === "hand" ? "hands" : "feet"].filter((n) => !have.has(elTag(n)));
}
export const addSheetEl = (s: Scene, char: Id, part: Id, name: string): Scene => addSheetDrawing(s, char, part, name);
// the parts the editor lists: hands and feet first, then any part with drawings to switch
export function spriteParts(s: Scene, char: Id): { node: Id; label: string; role: "hand" | "foot" | null }[] {
  const r = rigOf(s.nodes[char]); if (!r) return [];
  return r.parts.map((p) => ({ node: p.node, label: r.bones.find((b) => b.id === p.bone)?.name ?? s.nodes[p.node]?.name ?? p.node, role: roleOf(r, p.node) }))
    .filter((q) => q.role || elementsOf(s, q.node).length || spriteSetOf(s.nodes[q.node])?.list.length)
    .sort((a, b) => (a.role === "hand" ? 0 : a.role === "foot" ? 2 : 4) + (/(^|\W)L$/.test(a.label) ? 1 : 0) - (b.role === "hand" ? 0 : b.role === "foot" ? 2 : 4) - (/(^|\W)L$/.test(b.label) ? 1 : 0));      // R before L
}
export const handParts = (s: Scene, char: Id) => spriteParts(s, char).filter((q) => q.role === "hand");
// ---- the list + keys ----
const sameRef = (a: SpriteRef, b: SpriteRef) => ("sheet" in a && "sheet" in b ? elTag(a.sheet) === elTag(b.sheet) : "lib" in a && "lib" in b ? a.i === b.i : "own" in a && "own" in b ? a.own === b.own : false);
export const refName = (ref: SpriteRef | undefined): string => (!ref ? "Auto" : "sheet" in ref ? ref.sheet : "lib" in ref ? `Hand ${ref.i + 1}` : ref.own.name);
export const refIndex = (s: Scene, part: Id, ref: SpriteRef): number => (spriteSetOf(s.nodes[part])?.list.findIndex((q) => sameRef(q, ref)) ?? -1) + 1;
export function ensureRef(s: Scene, part: Id, ref: SpriteRef): { scene: Scene; idx: number } {
  const i = refIndex(s, part, ref); if (i) return { scene: s, idx: i };
  const R = rigOf(s.nodes[s.nodes[part]?.parent ?? ""]), left = R?.bones.find((b) => b.id === R.parts.find((p) => p.node === part)?.bone)?.side === "L";      // a left hand's library hands mirrored (as Pose › Hands & feet)
  const out = setSprites(s, part, (q) => ({ ...q, list: [...q.list, ref], ...(q.list.length ? {} : { flip: left }) })); return { scene: out, idx: spriteSetOf(out.nodes[part])!.list.length };
}
// a sprite key at f: this element / sprite (null = back to Auto)
// the first key of a track also keys frame 0 as it was (a key at 20 does not reach back over 0 - 19)
const first = (s: Scene, char: Id, p: string, f: number, was: number): Scene => (f > 0 && !s.anim?.tracks[char]?.[p]?.length ? setKey(s, char, p, 0, was) : s);
export function keyElement(s: Scene, char: Id, part: Id, f: number, ref: SpriteRef | null): Scene {
  let out = first(s, char, "rig.p." + part, f, Math.round(rigOf(s.nodes[char])?.sprite?.[part] ?? 0)), idx = 0; if (ref) ({ scene: out, idx } = ensureRef(out, part, ref));
  out = setRig(out, char, (r) => ({ ...r, sprite: { ...(r.sprite ?? {}), [part]: idx } }));
  return setKey(out, char, "rig.p." + part, f, idx);
}
export const keyFacing = (s: Scene, char: Id, part: Id, f: number, v: number): Scene => setKey(setRig(first(s, char, "rig.hf." + part, f, Math.round(rigOf(s.nodes[char])?.hf?.[part] ?? 0)), char, (r) => ({ ...r, hf: { ...(r.hf ?? {}), [part]: v } })), char, "rig.hf." + part, f, v);
// what the part shows by its key now (the list entry; undefined = Auto)
export const refNow = (s: Scene, char: Id, part: Id): SpriteRef | undefined => { const i = Math.round(rigOf(s.nodes[char])?.sprite?.[part] ?? 0), L = spriteSetOf(s.nodes[part])?.list ?? []; return i > 0 ? L[Math.min(i, L.length) - 1] : undefined; };
// the list without entry k (1-based): keys past it shift down, keys on it go back to Auto
function dropRef(s: Scene, char: Id, part: Id, k: number): Scene {
  let out = setSprites(s, part, (q) => ({ ...q, list: q.list.filter((_, i) => i !== k - 1) })), tr = out.anim?.tracks[char]?.["rig.p." + part];
  const m = (v: number) => (v === k ? 0 : v > k ? v - 1 : v);
  if (tr && out.anim) out = { ...out, anim: { ...out.anim, tracks: { ...out.anim.tracks, [char]: { ...out.anim.tracks[char], ["rig.p." + part]: tr.map((q) => ({ ...q, v: m(Number(q.v)) })) } } } };
  return setRig(out, char, (r) => ({ ...r, sprite: { ...(r.sprite ?? {}), [part]: m(Math.round(r.sprite?.[part] ?? 0)) } }));
}
// ---- element edits ----
export type ElSel = { tag: string } | { idx: number };
// delete: an element drawing still picked by an angle cannot go (pick another drawing for those angles first)
export function deleteEl(s: Scene, char: Id, part: Id, sel: ElSel): { scene: Scene; err?: string } {
  if ("idx" in sel) return { scene: dropRef(s, char, part, sel.idx) };
  const e = elementsOf(s, part).find((q) => q.tag === sel.tag); if (!e) return { scene: s };
  if (e.keys.length) return { scene: s, err: `${e.name} is the drawing at ${e.angles.length ? e.angles.map((c) => c + "°").join(", ") : e.keys.length + " pad point(s)"} - pick another drawing for ${e.angles.length > 1 ? "those angles" : "that angle"} first (Auto by angle)` };
  let out = s; const k = refIndex(out, part, { sheet: e.name }); if (k) out = dropRef(out, char, part, k);
  const g = out.nodes[part] as SceneNode & { children: Id[] }, nodes = { ...out.nodes }; for (const id of e.ids) delete nodes[id];
  nodes[part] = { ...g, children: g.children.filter((c) => !e.ids.includes(c)) } as never; return { scene: { ...out, nodes } };
}
export function renameEl(s: Scene, part: Id, tag: string, name: string): Scene {
  const e = elementsOf(s, part).find((q) => q.tag === tag); name = name.trim(); if (!e || !name || elTag(name) === tag && name === e.name) return s;
  const nodes = { ...s.nodes }; for (const id of e.ids) nodes[id] = { ...nodes[id], extra: { ...((nodes[id].extra as object) ?? {}), el: name } } as never;
  return setSprites({ ...s, nodes }, part, (q) => ({ ...q, list: q.list.map((r) => ("sheet" in r && elTag(r.sheet) === tag ? { sheet: name } : r)) }));
}
const freeName = (s: Scene, part: Id, base: string) => { const have = new Set(elementsOf(s, part).map((e) => e.tag)); let i = 2; while (have.has(elTag(`${base} ${i}`))) i++; return `${base} ${i}`; };
function putEl(s: Scene, part: Id, name: string, items: { d: string; fill: unknown; stroke?: unknown }[], keys: Record<string, number> = {}): Scene {
  const g = s.nodes[part] as SceneNode & { children: Id[] }, tag = elTag(name), nodes = { ...s.nodes }, kids = [...g.children];
  items.forEach((it, i) => { const id = `${part}_el_${tag}_${i}`; nodes[id] = { id, kind: "shape", name: name + (i ? " " + i : ""), parent: part, visible: false, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: it.d }, fill: it.fill, stroke: it.stroke ?? null, extra: { el: name, a3only: 1, a3d: Object.fromEntries(Object.keys(keys).map((k) => [k, it.d])), a3e: keys } } as never; if (!kids.includes(id)) kids.push(id); });
  nodes[part] = { ...g, children: kids } as never; return { ...s, nodes };
}
export function duplicateEl(s: Scene, part: Id, tag: string): { scene: Scene; name: string } {
  const e = elementsOf(s, part).find((q) => q.tag === tag); if (!e) return { scene: s, name: "" }; const name = freeName(s, part, e.name);
  return { scene: putEl(s, part, name, e.ids.map((id) => { const n = s.nodes[id] as ShapeNode; return { d: toD(geomToPaths(n.geom)), fill: n.fill, stroke: n.stroke }; })), name };
}
// Flip: mirrored about the wrist / ankle (an element drawing) or its own middle (a list sprite)
export function flipEl(s: Scene, char: Id, part: Id, sel: ElSel): Scene {
  const r = rigOf(s.nodes[char]), p = r?.parts.find((q) => q.node === part); if (!r || !p) return s;
  if ("idx" in sel) {
    const ref = spriteSetOf(s.nodes[part])?.list[sel.idx - 1], sp = spriteOf(ref); if (!sp) return s; const cx = (sp.box.x0 + sp.box.x1) / 2, m = (d: string) => toD(mapPaths(parseD(d), (x, y) => [2 * cx - x, y]));
    const own: Sprite = { ...sp, name: sp.name.endsWith(" (flipped)") ? sp.name.slice(0, -10) : sp.name + " (flipped)", items: sp.items.map((it) => ({ ...it, d: m(it.d) })) };
    return setSprites(s, part, (q) => ({ ...q, list: q.list.map((x, i) => (i === sel.idx - 1 ? { own } : x)) }));
  }
  const e = elementsOf(s, part).find((q) => q.tag === sel.tag); if (!e) return s; const jx = affInv(partBind(r, p))[4], m = (d: string) => (d ? toD(mapPaths(parseD(d), (x, y) => [2 * jx - x, y])) : d), nodes = { ...s.nodes };
  for (const id of e.ids) { const n = nodes[id] as ShapeNode; nodes[id] = { ...n, geom: { type: "path", d: m(toD(geomToPaths(n.geom))) }, extra: { ...(n.extra as object), a3d: Object.fromEntries(Object.entries(a3dOf(n)).map(([k, d]) => [k, m(d)])) } } as never; }
  return { ...s, nodes };
}
// Replace: an element drawing -> the new drawing fitted into its box (top = the wrist / ankle side, centred); a list sprite -> the new one
export function replaceEl(s: Scene, char: Id, part: Id, sel: ElSel, sp: Sprite): Scene {
  if ("idx" in sel) return setSprites(s, part, (q) => ({ ...q, list: q.list.map((x, i) => (i === sel.idx - 1 ? { own: { ...sp, local: false } } : x)) }));
  const e = elementsOf(s, part).find((q) => q.tag === sel.tag); if (!e) return s;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const id of e.ids) for (const q of geomToPaths((s.nodes[id] as ShapeNode).geom)) for (const v of q.nodes) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
  const b = sp.box, k = Math.min((x1 - x0) / Math.max(1e-6, b.x1 - b.x0), (y1 - y0) / Math.max(1e-6, b.y1 - b.y0)), ox = (x0 + x1) / 2 - ((b.x0 + b.x1) / 2) * k, oy = y0 - b.y0 * k;
  const keys: Record<string, number> = {}; for (const kk of e.keys) keys[kk] = 1;
  const nodes = { ...s.nodes }, g = nodes[part] as SceneNode & { children: Id[] }; for (const id of e.ids) delete nodes[id]; nodes[part] = { ...g, children: g.children.filter((c) => !e.ids.includes(c)) } as never;
  return putEl({ ...s, nodes }, part, e.name, sp.items.map((it) => ({ d: toD(mapPaths(parseD(it.d), (x, y) => [ox + x * k, oy + y * k])), fill: it.fill, stroke: it.stroke })), keys);
}
// a list sprite (library / SVG) becomes an element drawing of the part (so the angle table can use it): ＋ Add › Draw from it
export function addElFromSprite(s: Scene, part: Id, sp: Sprite, name = sp.name): { scene: Scene; name: string } {
  const have = new Set(elementsOf(s, part).map((e) => e.tag)), nm = have.has(elTag(name)) ? freeName(s, part, name) : name;
  const g = s.nodes[part]; if (!g || g.kind !== "group") return { scene: s, name: "" };
  const own = elementsOf(s, part)[0]; if (!own) return { scene: s, name: "" };      // placed like the first element drawing: same box
  const tmp = putEl(s, part, nm, own.ids.map((id) => ({ d: toD(geomToPaths((s.nodes[id] as ShapeNode).geom)), fill: (s.nodes[id] as ShapeNode).fill })));
  return { scene: replaceEl(tmp, "", part, { tag: elTag(nm) }, sp), name: nm };
}
// ---- Auto by angle (the 360 Angle Creator's Sprite points, row "across") ----
export function angleTable(s: Scene, part: Id): Record<number, string | null> {
  const E = elementsOf(s, part); return Object.fromEntries(COLS.map((c) => [c, E.find((e) => e.angles.includes(c))?.tag ?? null]));
}
export function setAngleEl(s: Scene, part: Id, col: number, tag: string): Scene {
  const k = akey(col, 0), nodes = { ...s.nodes };
  for (const n of shapeKids(s, part)) { const t = elOfShape(n); if (!t) continue; const ex = (n.extra ?? {}) as { a3d?: Record<string, string>; a3e?: Record<string, number> };
    nodes[n.id] = { ...n, extra: { ...ex, a3d: { ...(ex.a3d ?? {}), [k]: t === tag ? toD(geomToPaths(n.geom)) : "" }, a3e: { ...(ex.a3e ?? {}), [k]: 1 } } } as never; }
  return { ...s, nodes };
}
// ---- Hand tab ----
export const handOpts = (s: Scene, char: Id): HandOpts => rigOf(s.nodes[char])?.hand ?? {};
export const setHand = (s: Scene, char: Id, f: (h: HandOpts) => HandOpts): Scene => setRig(s, char, (r) => ({ ...r, hand: f(r.hand ?? {}) }));
export const setHandPart = (s: Scene, char: Id, part: Id, k: "back" | "flip", on: boolean): Scene => setHand(s, char, (h) => { const q = { ...(h.p?.[part] ?? {}) }; if (on) q[k] = 1; else delete q[k]; return { ...h, p: { ...(h.p ?? {}), [part]: q } }; });
export const libSprite = (i: number): Sprite | null => handLibrary()[i - 1] ?? null;
// ---- 3D-5 bone hands (core/boneHand.ts draws them; rig.bh = which hands, rig.fc = the finger curls, keys "rig.fc.<part>.<k>" 0..100) ----
export const isBoneHand = (s: Scene, char: Id, part: Id): boolean => !!rigOf(s.nodes[char])?.bh?.[part];
// the hand's colours from its own drawing: skin = the light warm fill covering the most, crease = the next light fill darker than the skin, else
// the outline colour (else a darker skin), cuff = the darkest fill
export function handColors(s: Scene, part: Id): [string, string, string] {
  const fills = new Map<string, number>(), strokes = new Map<string, number>(); let dark: [string, number] | null = null;
  const lum = (c: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(c.trim()); if (!m) return -1; const v = parseInt(m[1], 16); return (0.3 * (v >> 16) + 0.59 * ((v >> 8) & 255) + 0.11 * (v & 255)) / 255; };
  const warm = (c: string) => { const v = parseInt(c.replace("#", ""), 16), r = v >> 16, g = (v >> 8) & 255, b = v & 255; return r >= g && r >= b; };      // skin tones: red the strongest (not the sleeve)
  const area = (n: ShapeNode) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of geomToPaths(n.geom)) for (const v of q.nodes) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); } return isFinite(x0) ? (x1 - x0) * (y1 - y0) : 0; };
  for (const n of shapeKids(s, part)) { const f = n.fill?.type === "solid" ? n.fill.color : null; if (f) { const l = lum(f); if (l > 0.55 && warm(f)) fills.set(f, (fills.get(f) ?? 0) + area(n)); if (l >= 0 && l < 0.35 && (!dark || l < dark[1])) dark = [f, l]; } if (n.stroke?.color && lum(n.stroke.color) > 0.3) strokes.set(n.stroke.color, (strokes.get(n.stroke.color) ?? 0) + 1); }
  const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const skin = top(fills) ?? BH_COLS[0], second = [...fills.entries()].filter(([c]) => c !== skin && lum(c) < lum(skin)).sort((a, b) => b[1] - a[1])[0]?.[0];
  const crease = second ?? top(strokes) ?? (skin === BH_COLS[0] ? BH_COLS[1] : darker(skin)), cuff = (dark as [string, number] | null)?.[0] ?? BH_COLS[2];
  return [skin, crease, cuff];
}
const darker = (c: string) => { const v = parseInt(c.replace("#", ""), 16), f = (x: number) => Math.round(x * 0.86).toString(16).padStart(2, "0"); return "#" + f(v >> 16) + f((v >> 8) & 255) + f(v & 255); };
// Sprite hand <-> Bone hand (switching back keeps every sprite, sprite key and finger key)
export function setBoneHand(s: Scene, char: Id, part: Id, on: boolean): Scene {
  return setRig(s, char, (r) => { const bh = { ...(r.bh ?? {}) }; if (on) bh[part] = bh[part] ?? { col: handColors(s, part) }; else delete bh[part]; return { ...r, bh: Object.keys(bh).length ? bh : undefined }; });
}
export const setBoneHandOpts = (s: Scene, char: Id, part: Id, o: Partial<BoneHandOpts>): Scene => setRig(s, char, (r) => (r.bh?.[part] ? { ...r, bh: { ...r.bh, [part]: { ...r.bh[part], ...o } } } : r));
// the curls now (as the hand shows them at the playhead)
export const curlsNow = (s: Scene, char: Id, part: Id): Curls => curlsOf(rigOf(s.nodes[char])?.fc, part);
// every finger prop of a bone hand: the 7 curls + the joint offsets ("<finger>.<1|2|3>", Ctrl + drag)
export const fingerProps = (part: Id): string[] => [...FC_KEYS, ...JOINT_KEYS].map((k) => `rig.fc.${part}.${k}`);
const putFc = (s: Scene, char: Id, part: Id, k: string, f: number, v: number, was: number): Scene => { const p = `rig.fc.${part}.${k}`; let out = first(s, char, p, f, was); out = setRig(out, char, (r) => ({ ...r, fc: { ...(r.fc ?? {}), [`${part}.${k}`]: v } })); return setKey(out, char, p, f, v); };
// finger keys at frame f: the given values (others as they are now); the first key also keys frame 0 as it was (so earlier frames keep it).
// joints = "reset": a gesture - joints bent on their own go straight again (only those that have keys or are bent)
export function keyFingers(s: Scene, char: Id, part: Id, f: number, c: Partial<Curls>, joints?: "reset"): Scene {
  const now = curlsNow(s, char, part); let out = s;
  for (const k of FC_KEYS) out = putFc(out, char, part, k, f, Math.round(((c as Record<string, number>)[k] ?? now[k]) * 100), Math.round(now[k] * 100));
  if (joints === "reset") { const tr = s.anim?.tracks[char] ?? {};
    for (const jk of JOINT_KEYS) { const [fi, i] = jk.split("."), was = Math.round((now.j?.[fi as Finger]?.[+i - 1] ?? 0) * 100); if (was || tr[`rig.fc.${part}.${jk}`]?.length) out = putFc(out, char, part, jk, f, 0, was); } }
  return out;
}
// Ctrl + drag on the canvas: one joint of one finger bent on its own (an offset on top of the finger's curl, -1..1), a key at frame f
export function keyJoint(s: Scene, char: Id, part: Id, f: number, finger: Finger, joint: 1 | 2 | 3, off: number): Scene {
  const now = curlsNow(s, char, part), was = Math.round((now.j?.[finger]?.[joint - 1] ?? 0) * 100);
  return putFc(s, char, part, `${finger}.${joint}`, f, Math.round(Math.max(-1, Math.min(1, off)) * 100), was);
}
// the ✋ Fingers row: one pill per keyed frame, named by its nearest gesture (Custom when a joint is bent on its own)
export function fingerKeys(s: Scene, char: Id, part: Id): { f: number; name: string }[] {
  const tr = s.anim?.tracks[char] ?? {}, fs = new Set<number>(); for (const p of fingerProps(part)) for (const q of tr[p] ?? []) fs.add(q.f);
  const at = (k: string, f: number, d: number) => { const q = (tr[`rig.fc.${part}.${k}`] ?? []).find((x) => x.f === f); return q ? Number(q.v) / 100 : d; };
  return [...fs].sort((a, b) => a - b).map((f) => { const c = Object.fromEntries(FC_KEYS.map((k) => [k, at(k, f, BH_REST[k])])) as unknown as Curls, j: Joints = {};
    for (const fi of FINGERS) { const o = [1, 2, 3].map((i) => at(`${fi}.${i}`, f, 0)) as [number, number, number]; if (o.some((v) => v)) j[fi] = o; }
    return { f, name: nearestGesture(Object.keys(j).length ? { ...c, j } : c) }; });
}
export function removeFingerKeys(s: Scene, char: Id, part: Id, f: number): Scene {
  const A = s.anim; if (!A?.tracks[char]) return s; const tr = { ...A.tracks[char] };
  for (const p of fingerProps(part)) { if (tr[p]) { const L = tr[p].filter((q) => q.f !== f); if (L.length) tr[p] = L; else delete tr[p]; } }
  return { ...s, anim: { ...A, tracks: { ...A.tracks, [char]: tr } } };
}
