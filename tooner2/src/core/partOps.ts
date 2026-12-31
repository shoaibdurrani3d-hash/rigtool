// 🧩 One part of a rigged character at any frame (owner 2026-12-29: "every part of the character can be changed at any moment: its
// position, scale, rotation, flip it, change its order ... by replacing that part, edit it"; as Cartoon Animator's Motion Key + Sprite + Layer
// editors, in one place). Everything here is ordinary rig data with its own key:
//   move / turn / size: "with the limb" = the part's BONE (rig.mx / my, rig.r / f, rig.bs) and what hangs on it follows; "only this part" =
//                       rig.t.<part>.x|y|r|w|h, round its joint (core/rig.ts partXf)
//   flip: rig.x.<part>   drawing: rig.p.<part> (the part's list, core/sprites.ts)   order: rig.lay (core/layerKeys.ts)
import type { Geom, Id, Scene, SceneNode, ShapeNode } from "./types";
import { affApply, affInv, affMul, affOf, geomBox, worldAff, type Aff } from "./geom";
import { counterparts, decompose, drawOf, restAt, drawnRig, isIkEnd, moveEnd, moveRoot, pairPart, partBind, partXf, personalPairs, rigOf, SLOTS, turnBone, twinRig, twoAngles, viewSide, withXf, paAff, nearestSlot, type PartXf, type Rig, type Slot } from "./rig";
import { pointAt } from "./itemPose";
import { geomToPaths, mapPaths, parseD, toD } from "./paths";
import { carrier, carryPath } from "./bodyMaker/edit";
import { isMelt } from "./meltPass";
import { isSpriteSlot, setSprites, slotItem, spriteOf, spriteSetOf, type Sprite, type SpriteItem } from "./sprites";

/** what a drag of a part on the canvas carries: true = everything that hangs on it (as a bone does) */
export const partMode = { whole: true };
const wrap = (d: number) => ((d % 360) + 540) % 360 - 180;
export const isItem = (r: Rig | null | undefined, part: Id): boolean => !!r?.parts.find((q) => q.node === part)?.holds;
const heldAt = (r: Rig, p: Rig["parts"][number]) => p.holds![Math.max(0, Math.min(p.holds!.length - 1, Math.round(r.it?.[p.node] ?? 0)))];
/** the bone a part shows now, in the character's own names, and whether the view is drawn mirrored */
function shownBone(s: Scene, r: Rig, part: Id): { bone: string; mirror: boolean; twin: boolean } | null {
  const p = r.parts.find((q) => q.node === part); if (!p) return null; const d = drawnRig(r), mirror = viewSide(d.view).mirror, twin = mirror && twoAngles(d);
  return { bone: twin && !personalPairs(s, r).has(part) ? counterparts(r).get(p.bone) ?? p.bone : p.bone, mirror, twin };
}
/** Turned left, a pair that is alike trades places (the right hand's drawing is shown where the left hand is). A change makes the two
 *  different and each goes to its own bone: so what is changed is the part whose place it is - this one. */
export function truePart(s: Scene, char: Id, part: Id, r = rigOf(s.nodes[char])): Id { const p = r?.parts.find((q) => q.node === part); if (!r || !p || p.holds) return part; const d = drawnRig(r); return viewSide(d.view).mirror && twoAngles(d) && !personalPairs(s, r).has(part) ? pairPart(s, r, p) ?? part : part; }
/** the picked parts after a change: a part that traded places is followed to where it was picked */
export function followPicked(a: Scene, b: Scene, sel: Id[]): Id[] {
  let any = false; const out = sel.map((id) => { const char = a.nodes[id]?.parent, ra = char ? rigOf(a.nodes[char]) : null, rb = char ? rigOf(b.nodes[char]) : null; if (!char || !ra || !rb || ra === rb || ra.view !== rb.view || !ra.parts.some((p) => p.node === id)) return id;
    const x = truePart(a, char, id, ra), y = truePart(b, char, id, rb); if ((x === id) === (y === id)) return id; any = true; return x === id ? y : x; }); return any ? out : sel;
}
/** turn a bone by what is SEEN (degrees on the screen), in any view */
export function turnSeen(r: Rig, bone: string, deg: number): Rig {
  const d = drawnRig(r), { a, mirror } = viewSide(d.view); if (!mirror || !twoAngles(d)) return { ...turnBone(d, bone, mirror ? -deg : deg, a), view: r.view };
  return { ...twinRig(turnBone(twinRig(d), counterparts(d).get(bone) ?? bone, -deg, a)), view: r.view };
}
/** the hand / foot at the end of an arm / leg bone (null = not a limb) */
function endOf(r: Rig, bone: string): string | null { const b = r.bones.find((q) => q.id === bone); if (!b || !["upperArm", "forearm", "thigh", "shin"].includes(b.role)) return null; let at: string | undefined = bone; for (let k = 0; at && k < 4; k++) { const q: Rig["bones"][number] | undefined = r.bones.find((z) => z.parent === at && ["forearm", "hand", "shin", "foot"].includes(z.role)); if (!q) return null; if (isIkEnd(r, q)) return q.id; at = q.id; } return null; }
/** a part changed by hand on the canvas: from = its matrix where the rig put it, to = where it is now -> the rig that shows it there */
export function partDelta(s: Scene, char: Id, r: Rig, part: Id, from: Aff, to: Aff, whole = partMode.whole): Rig {
  const p = r.parts.find((q) => q.node === part), sb = shownBone(s, r, part); if (!p || !sb) return r;
  if (p.holds) {      // 🎒 an item: always itself, round its grip
    const g = heldAt(r, p).g, A = pointAt(from, g[0], g[1]), B = pointAt(to, g[0], g[1]), ax = (m: Aff, i: number) => Math.hypot(m[i], m[i + 1]) || 1e-9, t0 = partXf(r, part) ?? { x: 0, y: 0, r: 0, w: 1, h: 1 }, tn = wrap(((Math.atan2(to[1], to[0]) - Math.atan2(from[1], from[0])) * 180) / Math.PI), sg = sb.mirror ? -1 : 1;
    return withXf(r, part, { x: t0.x + sg * (B[0] - A[0]), y: t0.y + B[1] - A[1], r: t0.r + sg * tn, w: t0.w * (ax(to, 0) / ax(from, 0)), h: t0.h * (ax(to, 2) / ax(from, 2)) });
  }
  const own = affMul(affMul(partBind(r, p), p.adj ?? [1, 0, 0, 1, 0, 0]), paAff(r.pa, part) ?? [1, 0, 0, 1, 0, 0]), inv = affInv(own), A = affMul(from, inv), B = affMul(to, inv), len = (x: number, y: number) => Math.hypot(x, y) || 1e-9;
  const dx = B[4] - A[4], dy = B[5] - A[5], h = len(B[0], B[1]) / len(A[0], A[1]), det = (m: Aff) => m[0] * m[3] - m[1] * m[2], q = det(B) / (det(A) || 1e-9), w = Math.abs(q) / h;
  let turn = wrap(((Math.atan2(B[1], B[0]) - Math.atan2(A[1], A[0])) * 180) / Math.PI), out = r; const flip = q < 0; if (flip && Math.abs(turn) > 90) turn = wrap(turn + 180);
  const me = truePart(s, char, part, r); if (flip) out = { ...out, flip: { ...(out.flip ?? {}), [me]: (out.flip?.[me] ?? 0) >= 0.5 ? 0 : 1 } };
  const k = whole ? Math.sqrt(h * w) : 1, now: PartXf = partXf(out, me) ?? { x: 0, y: 0, r: 0, w: 1, h: 1 }, near1 = (v: number) => Math.abs(v - 1) < 1e-3, set: Partial<PartXf> = {};
  if (whole) {
    const b = out.bones.find((z) => z.id === sb.bone); if (!b) return out;
    if (dx || dy) { if (!b.parent || b.role === "spine") { const legs = out.bones.filter((z) => z.role === "foot" && isIkEnd(out, z)).map((z) => z.id); out = moveRoot(out, dx, dy, 0); for (const f of legs) out = moveEnd(out, f, -dx, -dy); }      // the hips or the body: all of it goes, the feet stay where they stand, the knees bend
      else if (isIkEnd(out, b) || endOf(out, b.id)) out = moveEnd(out, isIkEnd(out, b) ? b.id : endOf(out, b.id)!, dx, dy);      // a hand / foot (or the arm / leg it is on, never pulled out of the shoulder): the arm / leg follows
      else { const o = out.mv?.[b.id] ?? [0, 0]; out = { ...out, mv: { ...(out.mv ?? {}), [b.id]: [o[0] + dx, o[1] + dy] } }; } }
    if (Math.abs(turn) > 1e-3) out = turnSeen(out, b.id, turn);
    if (!near1(k)) out = { ...out, bs: { ...(out.bs ?? {}), [b.id]: Math.max(0.05, (out.bs?.[b.id] ?? 1) * k) } };
  } else { if (dx || dy) { set.x = now.x + (sb.mirror ? -dx : dx); set.y = now.y + dy; } if (Math.abs(turn) > 1e-3) set.r = now.r + (sb.mirror ? -turn : turn); }
  if (!near1(w / k)) set.w = now.w * (w / k); if (!near1(h / k)) set.h = now.h * (h / k);
  return Object.keys(set).length ? withXf(out, me, set) : out;
}
export interface PartVals { x: number; y: number; r: number; k: number; w: number; h: number; flip: boolean; idx: number }
/** the values the Part window shows */
export function partVals(s: Scene, char: Id, part: Id, whole: boolean): PartVals | null {
  const r = rigOf(s.nodes[char]), sb = r ? shownBone(s, r, part) : null; if (!r || !sb) return null; if (isItem(r, part)) whole = false; const t = partXf(r, part) ?? { x: 0, y: 0, r: 0, w: 1, h: 1 }, b = r.bones.find((q) => q.id === sb.bone);
  const mv = b?.parent ? r.mv?.[sb.bone] ?? [0, 0] : [r.root?.x ?? 0, r.root?.y ?? 0], common = { w: t.w, h: whole ? r.ls?.[sb.bone] ?? 1 : t.h, flip: (r.flip?.[part] ?? 0) >= 0.5, idx: Math.round(r.sprite?.[part] ?? 0) };
  return whole ? { x: mv[0], y: mv[1], r: r.pose[sb.bone] ?? 0, k: r.bs?.[sb.bone] ?? 1, ...common } : { x: t.x, y: t.y, r: t.r, k: 1, ...common };
}
/** one value set (the keys follow by themselves: core/anim.ts autoKey) */
export function setPartVal(s: Scene, char: Id, part: Id, whole: boolean, k: "x" | "y" | "r" | "k" | "w" | "h", v: number): Rig | null {
  const r = rigOf(s.nodes[char]), sb = r ? shownBone(s, r, part) : null; if (!r || !sb) return null; if (isItem(r, part)) whole = false; if (!whole || k === "w") { const me = truePart(s, char, part, r); if (k === "k") return withXf(r, me, { w: v, h: v }); return withXf(r, me, { [k]: k === "w" || k === "h" ? Math.max(0.05, v) : v }); }
  const id = sb.bone, b = r.bones.find((q) => q.id === id); if (!b) return r;
  if (k === "k") return { ...r, bs: { ...(r.bs ?? {}), [id]: Math.max(0.05, v) } }; if (k === "h") return { ...r, ls: { ...(r.ls ?? {}), [id]: Math.max(0.2, v) } }; if (k === "r") return { ...r, pose: { ...r.pose, [id]: v } };
  if (!b.parent) return { ...r, root: { x: 0, y: 0, ...(r.root ?? {}), [k]: v } }; const o = r.mv?.[id] ?? [0, 0]; return { ...r, mv: { ...(r.mv ?? {}), [id]: k === "x" ? [v, o[1]] : [o[0], v] } };
}
/** back to how the part stands by itself: its move, turn, size, flip, drawing (order: layerKeys release) */
/** keep = the bone's turn stays (it belongs to a motion with keys at other frames) */
export function restPart(s: Scene, char: Id, part: Id, keep = false): Rig | null {
  const r = rigOf(s.nodes[char]), sb = r ? shownBone(s, r, part) : null; if (!r || !sb) return null; if (isItem(r, part)) { const o = { ...r, flip: { ...(r.flip ?? {}), [part]: 0 }, sprite: { ...(r.sprite ?? {}), [part]: 0 } }; return partXf(o, part) ? withXf(o, part, { x: 0, y: 0, r: 0, w: 1, h: 1 }) : o; } const id = sb.bone, b = r.bones.find((q) => q.id === id)!, set = <T,>(o: Record<string, T> | undefined, k: string, v: T) => (o && k in o ? { ...o, [k]: v } : o);
  const o: Rig = { ...r, mv: set(r.mv, id, [0, 0] as [number, number]), bs: set(r.bs, id, 1), ls: set(r.ls, id, 1), flip: set(r.flip, part, 0), sprite: set(r.sprite, part, 0), fd: set(r.fd, id, 0), fy: set(r.fy, id, 0), ...(keep ? {} : { pose: { ...r.pose, [id]: 0 }, ...(r.fw ? { fw: { ...r.fw, [id]: 0 } } : {}) }), ...(b.parent || keep ? {} : { root: { ...(r.root ?? {}), x: 0, y: 0 } }) };
  return partXf(o, part) ? withXf(o, part, { x: 0, y: 0, r: 0, w: 1, h: 1 }) : o;
}

// ---- drawings ----
const boxOf = (L: SpriteItem[]) => { const bs = L.map((q) => geomBox({ type: "path", d: q.d })); return { x0: Math.min(...bs.map((b) => b.x0)), y0: Math.min(...bs.map((b) => b.y0)), x1: Math.max(...bs.map((b) => b.x1)), y1: Math.max(...bs.map((b) => b.y1)) }; };
const pathD = (g: Geom, L: Aff): string => { const id = L[0] === 1 && !L[1] && !L[2] && L[3] === 1 && !L[4] && !L[5]; return id && g.type === "path" ? g.d : toD(mapPaths(geomToPaths(g), (x, y) => affApply(L, x, y))); };
/** what a part shows now as a drawing of its own, with every angle it has (to change it from one frame on) */
export function captureDrawing(s: Scene, part: Id, name: string): Sprite | null {
  const p = s.nodes[part]; if (!p || p.kind !== "group") return null; const slots = p.children.map((c) => s.nodes[c]).filter((n) => isSpriteSlot(n) && n.visible) as ShapeNode[];
  if (slots.length) { const ch = p.parent ? rigOf(s.nodes[p.parent]) : null, set = spriteSetOf(p), i = Math.round(ch?.sprite?.[part] ?? 0), sp = set && i > 0 ? spriteOf(set.list[Math.min(i, set.list.length) - 1]) : null;
    if (sp?.local) return { ...sp, name, items: sp.items.map((q) => ({ ...q })), ...(sp.views ? { views: Object.fromEntries(Object.entries(sp.views).map(([k, L]) => [k, L!.map((q) => ({ ...q }))])) } : {}) };
    const items = slots.map((n): SpriteItem => ({ ...(slotItem(n) ?? {}), d: n.geom.type === "path" ? n.geom.d : pathD(n.geom, [1, 0, 0, 1, 0, 0]), fill: n.fill, stroke: n.stroke })); return items.length ? { name, items, local: true, box: boxOf(items) } : null; }
  const src: { n: ShapeNode; L: Aff }[] = [], walk = (id: Id, L: Aff) => { const n = s.nodes[id]; if (!n || isSpriteSlot(n) || isMelt(n)) return; const M = affMul(L, affOf(n.t)); if (n.kind === "group") { if (n.visible) n.children.forEach((c) => walk(c, M)); return; } if (n.kind === "shape" && (n.visible || drawOf(n)?.views)) src.push({ n, L: M }); };
  p.children.forEach((c) => walk(c, [1, 0, 0, 1, 0, 0])); if (!src.length) return null;
  const at = (v: Slot | null): SpriteItem[] => { const L: (SpriteItem & { id: Id; by?: Id })[] = []; for (const { n, L: M } of src) { const vs = drawOf(n)?.views, g = v === null || !vs ? (n.visible || vs ? ((n.extra as { skin0?: Geom } | undefined)?.skin0 ?? n.geom) : null) : vs[v] !== undefined ? vs[v]! : null; if (!g || (v === null && !n.visible) || (!vs && !n.visible)) continue; const m = (n.extra as { mask?: { id: Id } } | undefined)?.mask;
      L.push({ id: n.id, d: pathD(g, M), fill: n.fill, stroke: n.stroke, ...(n.opacity < 1 ? { opacity: n.opacity } : {}), ...(g.type === "path" && g.evenodd ? { evenodd: true } : {}), tag: n.name, ...(m ? { by: m.id } : {}) }); }
    return L.map(({ id: _i, by, ...q }) => { void _i; const k = by ? L.findIndex((z) => z.id === by) : -1; return k >= 0 ? { ...q, mask: k } : q; }); };
  const many = src.some(({ n }) => Object.keys(drawOf(n)?.views ?? {}).length > 1), items = at(null), views = many ? Object.fromEntries(SLOTS.map((v) => [v, at(v)] as const).filter(([, L]) => L.length)) : undefined; if (!items.length) return null;
  return { name, items, local: true, box: boxOf(items), ...(views ? { views } : {}) };
}
const numName = (list: { own?: Sprite }[], base: string) => { const have = new Set(list.map((q) => q.own?.name)); if (!have.has(base)) return base; let i = 2; while (have.has(`${base} ${i}`)) i++; return `${base} ${i}`; };
/** puts a drawing in the part's list (once) and shows it; the key follows by itself */
export function useDrawing(s: Scene, char: Id, part: Id, sp: Sprite): Scene {
  const L = spriteSetOf(s.nodes[part])?.list ?? []; let i = L.findIndex((q) => "own" in q && (q.own === sp || (!!sp.from && q.own.from === sp.from))), out = s; if (i < 0) { out = setSprites(s, part, (q) => ({ ...q, list: [...q.list, { own: { ...sp, name: numName(q.list as { own?: Sprite }[], sp.name) } }] })); i = L.length; }
  const n = out.nodes[char], r = rigOf(n)!; return { ...out, nodes: { ...out.nodes, [char]: { ...n, extra: { ...(n.extra as object), rig: { ...r, sprite: { ...(r.sprite ?? {}), [part]: i + 1 } } } as never } } };
}
/** "Edit from this frame": what shows now becomes a drawing of its own */
export function copyDrawing(s: Scene, char: Id, part: Id): Scene | null { const sp = captureDrawing(s, part, "Changed"); return sp ? useDrawing(s, char, part, { ...sp, from: undefined }) : null; }

/** edits on the shapes of a drawing go into THAT drawing (never into the others of the list); its other angles follow */
export function foldDrawings(prev: Scene, next: Scene): Scene {
  let nodes: Record<Id, SceneNode> | null = null;
  for (const id in prev.nodes) {
    const pp = prev.nodes[id], pn = next.nodes[id]; if (pp.kind !== "group" || !pn || pn.kind !== "group") continue; const slots = pp.children.filter((c) => slotItem(prev.nodes[c])); if (!slots.length) continue;
    const news = pn.children.filter((c) => !pp.children.includes(c) && next.nodes[c]?.kind === "shape" && !isSpriteSlot(next.nodes[c])); if (!news.length && slots.every((c) => next.nodes[c] === prev.nodes[c])) continue;
    const ch = [] as { it: SpriteItem; to: SpriteItem | null }[];
    for (const c of slots) { const b = prev.nodes[c] as ShapeNode, a = next.nodes[c] as ShapeNode | undefined; if (a === b || !b.visible) continue; const it = slotItem(a ?? b)!; if (!a) { ch.push({ it, to: null }); continue; } if (a.kind !== "shape" || !a.visible) continue;
      const g = (a.extra as { skin0?: Geom } | undefined)?.skin0 ?? a.geom, L = affOf(a.t), d = pathD(g, L), f = JSON.stringify; if (d === it.d && f(a.fill) === f(it.fill) && f(a.stroke) === f(it.stroke) && a.opacity === (it.opacity ?? 1)) continue;
      ch.push({ it, to: { ...it, d, fill: a.fill, stroke: a.stroke, opacity: a.opacity } }); }
    if (!ch.length && !news.length) continue; const set = spriteSetOf(pn), any = ch[0]?.it ?? slotItem(prev.nodes[slots[0]])!; if (!set) continue;
    // which drawing of the list these items belong to (a library / sheet drawing: as placed on the bone, it becomes one of the part's own)
    const holds = (sp: Sprite) => sp.items.includes(any) || Object.values(sp.views ?? {}).some((L) => L!.includes(any)), rr = pn.parent ? rigOf(next.nodes[pn.parent]) : null; let k = set.list.findIndex((q) => { const sp = spriteOf(q); return !!sp && holds(sp); }), shown: SpriteItem[] | null = null;
    if (k < 0) { k = Math.round(rr?.sprite?.[id] ?? 0) - 1; shown = slots.map((c) => prev.nodes[c]).filter((n) => n.visible).map((n) => slotItem(n)!); } const sp0 = set.list[k] ? spriteOf(set.list[k]) : null; if (!sp0) continue; const sp: Sprite = shown ? { name: sp0.name, items: shown, local: true, box: boxOf(shown) } : sp0;
    const vk = Object.keys(sp.views ?? {}).find((v) => sp.views![+v]!.includes(any)), base = vk !== undefined ? sp.views![+vk]! : sp.items, add = news.map((c): SpriteItem => { const n = next.nodes[c] as ShapeNode; return { d: pathD(n.geom, affOf(n.t)), fill: n.fill, stroke: n.stroke, ...(n.opacity < 1 ? { opacity: n.opacity } : {}), tag: n.name }; });
    const apply = (L: SpriteItem[], here: boolean): SpriteItem[] => { const gone = new Set<number>(), out = L.map((q, i) => { const j = here ? i : base.findIndex((z, m) => z.tag !== undefined && z.tag === q.tag && base.slice(0, m).filter((y) => y.tag === q.tag).length === L.slice(0, i).filter((y) => y.tag === q.tag).length), e = j >= 0 ? ch.find((z) => z.it === base[j]) : undefined; if (!e) return q; if (!e.to) { gone.add(i); return q; } if (here) return e.to;
        let d = q.d; if (e.to.d !== e.it.d) { try { d = carryPath(e.to.d, carrier(e.it.d, q.d)); } catch { /* this angle keeps its outline */ } } return { ...q, d, fill: e.to.fill, stroke: e.to.stroke, opacity: e.to.opacity }; }), map = new Map<number, number>(); let m = 0; out.forEach((_, i) => { if (!gone.has(i)) map.set(i, m++); });
      return [...out.filter((_, i) => !gone.has(i)).map((q) => (q.mask === undefined ? q : map.has(q.mask) ? { ...q, mask: map.get(q.mask) } : (({ mask: _m, ...z }) => { void _m; return z; })(q))), ...(here ? add : [])]; };
    const own: Sprite = { ...sp, from: undefined, local: true, items: apply(sp.items, vk === undefined), ...(sp.views ? { views: Object.fromEntries(Object.entries(sp.views).map(([v, L]) => [v, apply(L!, v === vk)])) } : {}) }; if (!own.items.length) continue; own.box = boxOf(own.items);
    nodes ??= { ...next.nodes }; const list = set.list.map((q, i) => (i === k ? { own } : q)); for (const c of news) delete nodes[c]; const gone = slots.filter((c) => !next.nodes[c]); for (const c of gone) nodes[c] = prev.nodes[c];
    nodes[id] = { ...pn, children: [...pn.children.filter((c) => !news.includes(c)), ...gone], extra: { ...(pn.extra as object), spr: { ...set, list } } as never };
  }
  return nodes ? { ...next, nodes } : next;
}
export { nearestSlot, parseD };

// ---- where a part turns: its joint, on the canvas ----
/** the part's joint and the way its bone points, in the units of the canvas (null = not a part of a rigged character) */
export function jointOf(s: Scene, part: Id): { char: Id; x: number; y: number; dx: number; dy: number; len: number } | null {
  const n = s.nodes[part], ch = n?.parent ? s.nodes[n.parent] : undefined, r = rigOf(ch), p = r?.parts.find((q) => q.node === part); if (!n || !ch || !r || !p) return null;
  if (p.holds) { const M = worldAff(s, n), g = heldAt(r, p).g, G = pointAt(M, g[0], g[1]), l = Math.hypot(M[2], M[3]) || 1; return { char: ch.id, x: G[0], y: G[1], dx: -M[2] / l, dy: -M[3] / l, len: 10 * l }; }
  const own = affMul(affMul(partBind(r, p), p.adj ?? [1, 0, 0, 1, 0, 0]), paAff(r.pa, part) ?? [1, 0, 0, 1, 0, 0]), M = affMul(worldAff(s, n), affInv(own)), len = restAt(r.bones.find((b) => b.id === p.bone)!, 0).len, l = Math.hypot(M[0], M[1]) || 1; return { char: ch.id, x: M[4], y: M[5], dx: M[0] / l, dy: M[1] / l, len: len * l };
}
/** a part put on the canvas with another matrix (world): only its own place changes; what that means for keys and joints is worked out in core/rigEdit.ts */
export function placePart(s: Scene, part: Id, world: Aff): Scene { const n = s.nodes[part], W = n.parent ? worldAff(s, s.nodes[n.parent]) : ([1, 0, 0, 1, 0, 0] as Aff); return { ...s, nodes: { ...s.nodes, [part]: { ...n, t: { ...n.t, ...decompose(affMul(affInv(W), world)) } } as SceneNode } }; }
