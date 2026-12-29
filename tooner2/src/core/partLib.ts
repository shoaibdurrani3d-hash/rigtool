// 📚 What a part of a character can be replaced with (the Part window's Replace): drawings made for THIS character, so they sit on its
// bones and take its colours. Hands: the new hands in five shapes (bodyMaker/hands.ts), for every character. A body made in the Body
// Creator: its feet, sleeves, tops, trousers, coats of every outfit, drawn for its own proportions, at all five angles. Any character: the
// same part of the other characters on the canvas. Nothing of the older hand sheets is offered.
import type { Id, Paint, Scene, ShapeNode, Stroke, Texture } from "./types";
import { affApply, affInv, affMul, geomBox, type Aff } from "./geom";
import { mapPaths, parseD, toD } from "./paths";
import { partBind, restAt, rigOf, SLOTS, type Rig, type RigPart } from "./rig";
import type { Sprite, SpriteItem } from "./sprites";
import { captureDrawing } from "./partOps";
import { handColors } from "./spriteEls";
import { bodyOf, paintOf, patOf } from "./bodyMaker/scene";
import { drawPlain, curve, type P, type Part0, type Prim, type Sprite0 } from "./bodyMaker/draw";
import { HANDS, handShapes } from "./bodyMaker/hands";
import { FOOT_KINDS, HAND_KINDS, type BodySpec, type HandKind, type Shoe } from "./bodyMaker/styles";
import { dressIn, GROUPS, OUTFITS } from "./bodyMaker/outfits";

export interface LibItem { id: string; n: string; make: () => Sprite | null }
export interface LibGroup { id: string; n: string; items: LibItem[] }
const boxOf = (L: SpriteItem[]) => { const bs = L.map((q) => geomBox({ type: "path", d: q.d })); return { x0: Math.min(...bs.map((b) => b.x0)), y0: Math.min(...bs.map((b) => b.y0)), x1: Math.max(...bs.map((b) => b.x1)), y1: Math.max(...bs.map((b) => b.y1)) }; };
const solid = (c: string): Paint => ({ type: "solid", color: c });
const partOf0 = (r: Rig, part: Id): RigPart | undefined => r.parts.find((q) => q.node === part);
export const roleIn = (r: Rig, part: Id): string => r.bones.find((b) => b.id === partOf0(r, part)?.bone)?.role ?? "";

// ---- from a Body Creator body: its own drawing code with other settings ----
const ink = (s: BodySpec, w: number | undefined): Stroke | null => (w ? ({ color: s.col.ink, width: Math.round(w * 100) / 100, join: "round", cap: "round" } as Stroke) : null);
function primsAt(s: BodySpec, p: Part0, v: (q: Prim) => string | null | undefined): SpriteItem[] {
  const L: (SpriteItem & { key: string; by?: string })[] = [];
  for (const q of p.prims) { const d = v(q); if (d) L.push({ key: q.key, tag: q.name, d, fill: q.line ? null : q.paint ?? patOf(s, q.fill) ?? solid(paintOf(s, q.fill ?? "skin")), stroke: q.line ? { ...ink(s, q.line)!, color: q.ink ? paintOf(s, q.ink) : s.col.ink } : null, ...(q.mask ? { by: q.mask } : {}) }); }
  return L.map(({ key: _k, by, ...q }) => { void _k; const k = by ? L.findIndex((z) => z.key === by) : -1; return k >= 0 ? { ...q, mask: k } : q; });
}
function partSprite(s: BodySpec, key: string, name: string, from: string): Sprite | null {
  const p = drawPlain(s).parts.find((q) => q.key === key); if (!p) return null; const items = primsAt(s, p, (q) => q.v[0]); if (!items.length) return null;
  const views = Object.fromEntries(SLOTS.map((v) => [v, primsAt(s, p, (q) => q.v[v])] as const).filter(([, L]) => L.length)); return { name, items, local: true, box: boxOf(items), views, from };
}
const cellSprite = (s: BodySpec, c: Sprite0, name: string, from: string): Sprite => { const items = c.prims.map((q): SpriteItem => ({ d: q.d, fill: q.line ? null : q.paint ?? solid(paintOf(s, q.fill ?? "skin")), stroke: ink(s, q.line), ...(q.key ? { tag: q.key } : {}) })); return { name, items, local: true, box: boxOf(items), from }; };
const lazy = <T,>(f: () => T): (() => T) => { let v: T | undefined, on = false; return () => { if (!on) { v = f(); on = true; } return v as T; }; };
function bodyGroups(spec: BodySpec, key: string): LibGroup[] {
  const s: BodySpec = { ...spec, ed: undefined };
  if (key.startsWith("hand_")) return HAND_KINDS.map(([k, n]) => { const B = lazy(() => drawPlain({ ...s, hk: k }).parts.find((q) => q.key === key)!.sheet!); return { id: "h-" + k, n, items: HANDS.map((h, i) => ({ id: `h-${k}-${i}`, n: h.n, make: lazy(() => cellSprite(s, B()[i], h.n, `h-${k}-${i}`)) })) }; });
  if (key.startsWith("foot_")) { const shoes: [Shoe, string][] = [["sneaker", "Sneaker"], ["boot", "Boot"], ["flat", "Flat shoe"], ["sandal", "Sandal"], ["bare", "Bare foot"]];
    return [{ id: "shoes", n: "Shoes", items: shoes.map(([k, n]) => ({ id: "s-" + k, n, make: lazy(() => partSprite({ ...s, shoe: k }, key, n, "s-" + k)) })) },
      ...FOOT_KINDS.map(([k, n]): LibGroup => { const B = lazy(() => drawPlain({ ...s, fk: k }).parts.find((q) => q.key === key)!.sheet!); return { id: "f-" + k, n, items: ["Front", "Outward", "Side", "Side, other way", "Tiptoe", "Back"].map((c, i) => ({ id: `f-${k}-${i}`, n: c, make: lazy(() => cellSprite({ ...s, fk: k }, B()[i], c, `f-${k}-${i}`)) })) }; })]; }
  const seen = new Set<string>();
  return GROUPS.map((g): LibGroup => ({ id: "o-" + g, n: g, items: OUTFITS.filter((o) => o.g === g).map((o) => ({ id: `o-${o.id}`, n: o.n, make: lazy(() => { const sp = partSprite(dressIn(s, o), key, o.n, `o-${o.id}`); return sp; }) })) }))
    .map((g) => ({ ...g, items: g.items.filter((q) => { const o = OUTFITS.find((z) => "o-" + z.id === q.id)!, w = o.wear ?? {}, k = JSON.stringify(/^arm/.test(key) ? [o.top, w.sleeve, w.sleeveW, w.over?.sleeve, w.over?.wide, o.col.top, w.over ? o.col.over : 0, w.pat?.top, w.pat?.over] : /^leg/.test(key) ? [o.bottom, w.legLen, w.cut, o.col.bottom, w.pat?.bottom, o.shoe === "boot"] : key === "neck" ? [w.neck, o.top] : [o.id]); if (seen.has(k)) return false; seen.add(k); return /^outer/.test(key) ? !!w.over && (key === "outer" || w.over.len > 0.02) : true; }) })).filter((g) => g.items.length);
}
// ---- the new hands for a character made another way (wrist on its bone, its colours, the size of its own hand) ----
function handGroups(s: Scene, part: Id): LibGroup[] {
  const [skin] = handColors(s, part), g = s.nodes[part], kids = g?.kind === "group" ? g.children.map((c) => s.nodes[c] as ShapeNode) : [], st = kids.find((n) => n?.kind === "shape" && n.stroke?.color)?.stroke, dark = (c: string) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * 0.42).toString(16).padStart(2, "0")).join(""), line = st?.color ?? dark(skin), m = { finger: 1, tip: 0.2 } as never;
  const make = (k: HandKind, i: number) => (): Sprite => { const H = handShapes(i, m, k), up = (L: P[]) => L.map(([x, y, r]) => [-x, -Math.max(-4, y), r] as P), w = st?.width ? st.width * 0.85 : 2.6, items: SpriteItem[] = [], ln = (l: P[], k2 = 1): Stroke => { void l; return { color: line, width: w * k2, join: "round", cap: "round" } as Stroke; };
    const one = (q: { p: P[]; line: P[]; line2?: P[]; n: string }) => { items.push({ d: curve(up(q.p)), fill: solid(skin), stroke: null, tag: q.n }); for (const l of [q.line, q.line2]) if (l) items.push({ d: curve(up(l), false), fill: null, stroke: ln(l), tag: q.n + " line" }); };
    one(H.palm); for (const f of H.folds) items.push({ d: curve(up(f as P[]), false), fill: null, stroke: ln(f as P[], 0.55), tag: "Crease" }); H.over.forEach(one); return { name: HANDS[i].n, items, box: { x0: -44, y0: -100, x1: 44, y1: 2 }, from: `h-${k}-${i}` }; };
  return HAND_KINDS.map(([k, n]) => ({ id: "h-" + k, n, items: HANDS.map((h, i) => ({ id: `h-${k}-${i}`, n: h.n, make: lazy(make(k, i)) })) }));
}
// ---- the same part of another character: carried over by its bone ----
function carried(s: Scene, from: Id, fp: Id, to: Id, tp: Id): Sprite | null {
  const rf = rigOf(s.nodes[from]), rt = rigOf(s.nodes[to]); if (!rf || !rt) return null; const pf = partOf0(rf, fp), pt = partOf0(rt, tp), sp = captureDrawing(s, fp, s.nodes[from].name); if (!pf || !pt || !sp) return null; const bf = rf.bones.find((b) => b.id === pf.bone)!, bt = rt.bones.find((b) => b.id === pt.bone)!, k = restAt(bt, 0).len / Math.max(1e-6, restAt(bf, 0).len), side = bf.side !== bt.side && bf.side !== "C" && bt.side !== "C";
  const local = !!sp.local, M: Aff = affMul(affInv(partBind(rt, pt)), affMul([k, 0, 0, side ? -k : k, 0, 0], partBind(rf, pf))); if (!local) return sp; const mv = (L: SpriteItem[]) => L.map((q) => ({ ...q, d: toD(mapPaths(parseD(q.d), (x, y) => affApply(M, x, y))), ...(q.stroke ? { stroke: { ...q.stroke, width: q.stroke.width * k } } : {}) })), items = mv(sp.items);
  return { name: s.nodes[from].name, items, local: true, box: boxOf(items), ...(sp.views ? { views: Object.fromEntries(Object.entries(sp.views).map(([v, L]) => [v, mv(L!)])) } : {}), from: `c-${from}-${fp}` };
}
/** everything this part can be replaced with, in groups (each picture is drawn only when it is asked for) */
export function partLibrary(s: Scene, char: Id, part: Id): LibGroup[] {
  const r = rigOf(s.nodes[char]), n = s.nodes[part]; if (!r || !n) return []; const role = roleIn(r, part), spec = bodyOf(s, char), key = part.startsWith(char + "_") ? part.slice(char.length + 1) : "", out: LibGroup[] = [];
  if (spec && key && drawPlain({ ...spec, ed: undefined }).parts.some((p) => p.key === key)) out.push(...bodyGroups(spec, key)); else if (role === "hand") out.push(...handGroups(s, part));
  const others: LibItem[] = []; for (const c of Object.values(s.nodes)) { const rc = c.id !== char ? rigOf(c) : null; if (!rc) continue; const side = r.bones.find((b) => b.id === partOf0(r, part)?.bone)?.side; for (const p of rc.parts) { const b = rc.bones.find((q) => q.id === p.bone); if (b?.role === role && b.side === side && s.nodes[p.node]) others.push({ id: `c-${c.id}-${p.node}`, n: c.name, make: lazy(() => carried(s, c.id, p.node, char, part)) }); } }
  if (others.length) out.push({ id: "chars", n: "From other characters", items: others }); return out;
}
/** a drawing from a file, fitted into the place of the part's own drawing (a hand: on the wrist, fingers up in the file, core/sprites.ts) */
export function fitDrawing(s: Scene, char: Id, part: Id, sp: Sprite): Sprite {
  const r = rigOf(s.nodes[char]); if (!r || roleIn(r, part) === "hand") return sp; const own = captureDrawing(s, part, "x"); if (!own) return sp; const a = own.box, b = sp.box, k = (a.y1 - a.y0) / Math.max(1e-6, b.y1 - b.y0), ox = (a.x0 + a.x1) / 2 - ((b.x0 + b.x1) / 2) * k, oy = a.y0 - b.y0 * k;
  const items = sp.items.map((q) => ({ ...q, d: toD(mapPaths(parseD(q.d), (x, y) => [ox + x * k, oy + y * k])), ...(q.stroke ? { stroke: { ...q.stroke, width: q.stroke.width * k } } : {}) })); return { ...sp, items, local: true, box: boxOf(items) };
}
/** a picture (PNG, JPG) as a drawing of the part: a hand stands on its wrist (fingers up in the picture), any other part fills the place of its own drawing */
export function pictureDrawing(s: Scene, char: Id, part: Id, tex: Texture): Sprite | null {
  const r = rigOf(s.nodes[char]), p = r && partOf0(r, part), own = captureDrawing(s, part, "x"); if (!r || !p || !own) return null; const b = own.box, hand = roleIn(r, part) === "hand", bi = affInv(partBind(r, p));
  const k = hand ? Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / Math.hypot(tex.w, tex.h) : (b.y1 - b.y0) / Math.max(1, tex.h), w = tex.w * k, h = tex.h * k, th = hand ? Math.atan2(bi[1], bi[0]) + Math.PI / 2 : 0, co = Math.cos(th), si = Math.sin(th);
  const at = (x: number, y: number): [number, number] => (hand ? [bi[4] + co * (x - w / 2) - si * (y - h), bi[5] + si * (x - w / 2) + co * (y - h)] : [(b.x0 + b.x1) / 2 - w / 2 + x, b.y0 + y]);
  const f2 = (v: number) => Math.round(v * 100) / 100, n = 6, side = (x0: number, y0: number, x1: number, y1: number) => Array.from({ length: n }, (_, i) => at(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n)), pts = [...side(0, 0, w, 0), ...side(w, 0, w, h), ...side(w, h, 0, h), ...side(0, h, 0, 0)], o = at(0, 0);
  const items: SpriteItem[] = [{ d: pts.map((q, i) => `${i ? "L" : "M"} ${f2(q[0])} ${f2(q[1])}`).join(" ") + " Z", fill: { type: "texture", tex: tex.id, scale: w, angle: (th * 180) / Math.PI, ox: o[0], oy: o[1], bg: null, tint: "#ffffff", tintAmount: 0 }, stroke: null, tag: "Picture" }];
  return { name: tex.name, items, local: true, box: boxOf(items) };
}
