// 🧍 Body Creator -> a rigged Tooner character with no head: the same bones, part names, sprite lists and layer order as every other
// character, so the 2D Motion Key Editor, Sprite / Hand / Layer Editor, the library and 3D Motion work on it as they are. The spec stays on
// the character (extra.body): changing the body later keeps its place, poses, keys, motions, its head and your own layer keys.
import type { ShadeSpec } from "../shading";
import type { Geom, Id, Scene, SceneNode, ShapeNode, Stroke, Paint as Fill } from "../types";
import { addNodes, uid } from "../doc";
import { geomBox, affInv } from "../geom";
import { SLOTS, applyRigs, bipedBones, poseBones, rigOf, setRig, type Bone, type BoneRest, type Rig, type Slot, type Views } from "../rig";
import { bendPreset } from "../bend";
import { addToeBones } from "../toes";
import type { JointMerge } from "../outlineMerge";
import type { SpriteItem, SpriteRef } from "../sprites";
import { drawBody, type Body0, type Paint, type Prim } from "./draw";
import type { BodySpec } from "./styles";

const T0 = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, r2 = (n: number) => Math.round(n * 100) / 100;
type G = SceneNode & { children: Id[] };
/** a colour lighter (k > 0) or darker (k < 0) */
export function mixC(c: string, k: number): string { const t = k > 0 ? 255 : 0, a = Math.abs(k); return "#" + [1, 3, 5].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * (1 - a) + t * a).toString(16).padStart(2, "0")).join(""); }
/** colours of the extra pieces when you did not pick them */
const EXTRA = { over: (s: BodySpec) => s.col.over ?? mixC(s.col.bottom, 0.12), acc: (s: BodySpec) => s.col.acc ?? s.col.trim, acc2: (s: BodySpec) => s.col.acc2 ?? mixC(s.col.over ?? s.col.top, -0.28), glove: (s: BodySpec) => s.col.glove ?? s.col.skin, sock: (s: BodySpec) => s.col.sock ?? "#f1efe9" };
export function paintOf(s: BodySpec, p: Paint): string { return p in EXTRA ? EXTRA[p as keyof typeof EXTRA](s) : p === "collar" ? mixC(s.col.top, 0.14) : p === "sole" ? mixC(s.col.shoe, parseInt(s.col.shoe.slice(1, 3), 16) > 150 ? -0.22 : 0.62) : p === "dot" ? (s.col.trim === s.col.skin ? mixC(s.col.trim, 0.55) : s.col.trim) : s.col[p as "skin"]; }
/** the pattern of a piece as a fill (null = plain) */
export function patOf(s: BodySpec, p: Paint | undefined): Fill | null { const q = p === "top" || p === "bottom" || p === "over" ? s.wear?.pat?.[p] : undefined; if (!q) return null; const k = q.s ?? 1, size = q.k === "dots" ? 0.42 : q.k === "grid" ? 0.3 : 0.5;
  return { type: "pattern", kind: q.k === "vstripes" ? "stripes" : q.k, color: q.c, bg: paintOf(s, p!), scale: (q.k === "stripes" || q.k === "vstripes" ? 11 : 9) * k, angle: q.k === "stripes" ? 90 : q.k === "hatch" ? 45 : 0, size }; }

function bonesFrom(B: Body0): Bone[] {
  const seg: Record<string, [string, string]> = { hips: ["hips", "chest"], chest: ["chest", "neck"], neck: ["neck", "head"], head: ["head", "top"] };
  for (const S of ["L", "R"]) { seg["ua" + S] = ["shoulder_" + S, "elbow_" + S]; seg["fa" + S] = ["elbow_" + S, "wrist_" + S]; seg["ha" + S] = ["wrist_" + S, "hand_" + S]; seg["th" + S] = ["hip_" + S, "knee_" + S]; seg["sh" + S] = ["knee_" + S, "ankle_" + S]; seg["ft" + S] = ["ankle_" + S, "toe_" + S]; }
  return bipedBones(300).map((b) => { const q = seg[b.id], rest: Partial<Record<Slot, BoneRest>> = {};
    for (const v of SLOTS) { const a = B.J[q[0]][v], t = B.J[q[1]][v], dx = t[0] - a[0], dy = t[1] - a[1]; rest[v] = { x: r2(a[0]), y: r2(a[1]), ang: b.role === "foot" ? 0 : (Math.atan2(dy, dx) * 180) / Math.PI, len: Math.max(0.5, Math.hypot(dx, dy)) }; }
    return { ...b, rest, curve: 1 as const }; });
}
/** the soft shade of a part (off until you switch 3D on in Look) */
function shadeOf(s: BodySpec, g: Geom, c: string, part: string, e?: Prim["edge"]): { shade?: ShadeSpec } {
  if (e) { const b = geomBox(g), size = Math.max(1, Math.min(b.x1 - b.x0, b.y1 - b.y0)); return { shade: { on: true, type: "soft", amount: Math.max(0.1, Math.min(1, (e.wid + e.blur) / (0.55 * size))), opacity: e.op, color: e.color, hi: "#ffffff", tone: 0, light: "angle", angle: e.ang - 180, own: true } }; }
  const k = s.ed?.look?.d3 ?? 0; if (k < 0.02) return {}; const b = geomBox(g), size = Math.max(1, Math.min(b.x1 - b.x0, b.y1 - b.y0)); if (size < 5) return {};
  return { shade: { on: true, type: "soft", amount: Math.max(0.15, Math.min(0.85, (/^(arm|leg)/.test(part) ? 9 : 13) / (0.55 * size))), opacity: Math.min(0.75, 0.6 * k), color: mixC(c, -0.55), hi: "#ffffff", tone: 0.15, light: "angle", angle: (/^(arm|leg)/.test(part) ? -165 : -145) + (s.ed?.look?.light ?? 0), own: true } };
}
interface Made { rig: Rig; nodes: SceneNode[]; kids: Id[]; skins: Record<Id, string[]> }
/** the nodes of a body for character `cid` (ids are made from the part names, so a change keeps them) */
// how a limb bends: a soft elbow / knee, the inside squashes to one clean crease (a sharper bend folds the outline over itself)
const LIMB = (b: string[]) => ({ shape: "custom" as const, smooth: 0.6, keep: 0.1, mesh: { bend: 20, across: 8 }, zones: Object.fromEntries(b.map((q) => [q, { a: q.startsWith("fa") ? 0.3 : 0.4, b: 0.4 }])) });
export function makeBody(spec: BodySpec, cid: Id): Made {
  const B = drawBody(spec), bones = bonesFrom(B), rig: Rig = { bones, parts: [], view: 0, pose: {}, template: "biped", morph: "auto", autoTurn: false, endsFollow: true, footOver: true, olMerge: !!spec.join }, M0 = poseBones({ ...rig, view: 0 }, 0);
  const nodes: SceneNode[] = [], kids: Id[] = [], skins: Record<Id, string[]> = {}, idOf = (k: string) => `${cid}_${k}`, rest = new Map(bones.map((b) => [b.id, b.rest[0]!])), m = B.m;
  const solid = (p: Paint | undefined): Fill | null => (p ? patOf(spec, p) ?? { type: "solid", color: paintOf(spec, p) } : null), stroke = (w: number | undefined): Stroke | null => (w ? ({ color: spec.col.ink, width: r2(w), join: m.corner > 0.4 ? "miter" : "round", cap: "round" } as Stroke) : null);
  const notes = (part: string, jm: "arm" | "neck"): JointMerge[] => { const N = (by: string, at: string, bone: string, r: number): JointMerge => { const q = rest.get(bone)!; return { by: idOf(by), at: idOf(at), x: q.x, y: q.y, r: r2(r) }; }, r = m.armW[0] * 2.7;
    if (jm === "neck") return [N("torso", "neck", "neck", m.neckW * 3)]; const S = /_([RL])$/.exec(part)?.[1]; return S ? [N("torso", part, "ua" + S, r)] : ["R", "L"].map((q) => N("arm_" + q, "torso", "ua" + q, r)); };
  for (const p of B.parts) {
    const gid = idOf(p.key), ch: Id[] = [];
    for (const q of p.prims) { const id = `${gid}_${q.key}`, own = q.mask ? { mask: { id: `${gid}_${q.mask}`, mode: "alpha", invert: false } } : {}, views = Object.fromEntries(SLOTS.map((s) => [s, q.v[s] ? { type: "path", d: q.v[s]! } : null])) as Views, g0 = views[0] ?? SLOTS.map((s) => views[s]).find((g) => !!g); if (!g0) continue; ch.push(id);
      nodes.push({ id, kind: "shape", name: q.name, parent: gid, visible: !!views[0], locked: false, opacity: 1, depth: 1, t: { ...T0 }, geom: g0, fill: q.line ? null : q.paint ?? solid(q.fill), stroke: (q.inkc || (q.ink && q.ink !== "ink")) && q.line ? { ...stroke(q.line)!, color: q.inkc ?? paintOf(spec, q.ink!) } : stroke(q.line), ...(q.shade ? { opacity: q.shade.op, blur: r2(q.shade.blur), ...(q.shade.mode === "normal" ? {} : { blend: q.shade.mode }) } : {}), extra: { views, turn: "smooth", tw: q.tw, ...own, ...(q.fill && !q.shade && !q.line && q.fill !== "ink" ? shadeOf(spec, g0 as Geom, q.paint?.type === "solid" ? q.paint.color : paintOf(spec, q.fill), p.key, q.edge) : {}), ...(q.jm ? { jm: notes(p.key, q.jm) } : {}) } } as unknown as ShapeNode); }
    const list: SpriteRef[] = (p.sheet ?? []).map((q, si) => { const items: SpriteItem[] = q.prims.map((z) => ({ d: z.d, fill: z.line ? null : z.paint ?? solid(z.fill), stroke: stroke(z.line) })), bs = items.map((z) => geomBox({ type: "path", d: z.d })); return { own: { from: p.key.startsWith("hand") ? `h-${spec.hk ?? "natural"}-${si}` : `f-${spec.fk ?? "shoe"}-${si}`, name: q.name, items, local: true, box: { x0: Math.min(...bs.map((b) => b.x0)), y0: Math.min(...bs.map((b) => b.y0)), x1: Math.max(...bs.map((b) => b.x1)), y1: Math.max(...bs.map((b) => b.y1)) } } }; });
    nodes.push({ id: gid, kind: "group", name: p.name, parent: cid, visible: true, locked: false, opacity: 1, depth: 1, t: { ...T0 }, children: ch, ...(list.length ? { extra: { spr: { list, morph: false } } } : {}) } as SceneNode); kids.push(gid);
    rig.parts.push({ node: gid, bone: p.bone, bind: affInv(M0.get(p.bone)!), ...(p.cover ? { cover: "legs" as const } : /^(hips|neck|torso|outer)$/.test(p.key) ? { cover: "hem" as const } : {}) }); if (p.bend) skins[gid] = p.bend; else if (p.key === "neck") skins[gid] = ["chest", "neck", "head"];      // (the neck runs from the chest to the head)
  }
  const nodeOf = (k: string): Id => { const [pk, qk] = k.includes("/") ? k.split("/") : [(spec.ed?.add.find((u) => u.id === k)?.on ?? "").split("/")[0], k]; return `${idOf(pk)}_${qk.split("#")[0]}`; };
  if (spec.ed?.blend?.length) rig.blend = spec.ed.blend.map((g) => ({ ...g, parts: g.parts.map(nodeOf), ...(g.m ? { m: Object.fromEntries(Object.entries(g.m).map(([k, v]) => [nodeOf(k), v])) } : {}) }));      // 🫧 what melts together (core/meltPass.ts)
  rig.order = Object.fromEntries(SLOTS.map((s) => [s, B.order[s].map(idOf)])) as Rig["order"];
  return { rig, nodes, kids: B.order[0].map(idOf), skins };
}
/** elbows, knees and the waist bend as one skin; toes */
function finish(s: Scene, cid: Id, skins: Record<Id, string[]>): Scene {
  const sc = setRig(s, cid, (q) => ({ ...q, parts: q.parts.map((p) => { const b = skins[p.node]; return b ? { ...p, skin: { bones: b, ...(b[0] === "chest" ? { soft: 0.5, ...bendPreset("round", b) } : b.length > 2 ? { soft: 0.35, cloth: true } : { soft: 0.5, ...(b[0] === "hips" ? bendPreset("round", b) : LIMB(b)) }) } } : p; }) })); return addToeBones(sc, cid);
}
/** the spec of a character made here, or null */
export function bodyOf(s: Scene, id: Id | null | undefined): BodySpec | null { const x = id ? (s.nodes[id]?.extra as { body?: BodySpec; cmpSkin?: string } | undefined) : undefined; if (!x?.body) return null;
  return x.cmpSkin && x.body.style !== "stick" && x.cmpSkin !== x.body.col.skin.toLowerCase() ? { ...x.body, col: { ...x.body.col, skin: x.cmpSkin } } : x.body; }      // (a head put on it later may have brought its own skin colour)
/** where a head goes on this body: the chin, and how wide a head of this style is */
export function headSpot(s: Scene, id: Id): { x: number; chin: number; w: number } | null { const b = bodyOf(s, id); if (!b) return null; const B = drawBody(b); return { x: 0, chin: B.chin, w: B.m.headW }; }
/** ➕ a new body, feet at (x, y) */
export function addBody(s: Scene, spec: BodySpec, x: number, y: number): { scene: Scene; id: Id } {
  const cid = uid("ch"), M = makeBody(spec, cid), root = { id: cid, kind: "group", name: spec.name || "Body", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { ...T0, x, y }, children: M.kids, extra: { rig: M.rig, body: spec, cmpSkin: spec.col.skin.toLowerCase() } } as unknown as SceneNode;
  let sc = addNodes(s, [root]); sc = { ...sc, nodes: { ...sc.nodes, ...Object.fromEntries(M.nodes.map((n) => [n.id, n])), [cid]: { ...sc.nodes[cid], children: M.kids } as SceneNode } };
  return { scene: applyRigs(finish(sc, cid, M.skins)), id: cid };
}
/** ✔ the same character with another body: its place, pose, keys, motions, head and whatever you hung on it stay */
export function applyBody(s: Scene, cid: Id, spec: BodySpec): Scene {
  const ch = s.nodes[cid] as G | undefined, r0 = rigOf(ch); if (!ch || !r0) return s; const M = makeBody(spec, cid), mine = (id: Id) => (bodyParts(s, cid).includes(id)), nodes = { ...s.nodes }, others = ch.children.filter((q) => !mine(q));
  const drop = (id: Id) => { const q = nodes[id]; if (!q) return; if (q.kind === "group") q.children.forEach(drop); delete nodes[id]; }; ch.children.filter(mine).forEach(drop);
  for (const n of M.nodes) nodes[n.id] = n;
  const spot = (() => { const B = drawBody(spec); return { x: 0, chin: B.chin }; })(); for (const q of others) { const c = (nodes[q].extra as { cmpFace?: { x: number; chin: number; w: number } } | undefined)?.cmpFace; if (c) nodes[q] = { ...nodes[q], extra: { ...nodes[q].extra, cmpFace: { ...c, ...spot } } } as SceneNode; }      // another face later goes to the new chin
  // what is not the body's own (head, hair, props) keeps its place in the order: right in front of the part it was in front of
  const weave = (own: Id[], old: Id[]): Id[] => { const out = [...own]; old.forEach((q, i) => { if (!others.includes(q)) return; let k = -1; for (let j = i - 1; j >= 0 && k < 0; j--) k = out.indexOf(old[j]); out.splice(k + 1, 0, q); }); for (const q of others) if (!out.includes(q)) out.push(q); return out; };
  const order = Object.fromEntries(SLOTS.map((v) => [v, weave(M.rig.order![v]!, r0.order?.[v] ?? ch.children)])) as Rig["order"], keepBones = r0.bones.filter((b) => !M.rig.bones.some((q) => q.id === b.id) && r0.parts.some((p) => others.includes(p.node) && p.bone === b.id));
  const rig: Rig = { ...r0, bones: [...M.rig.bones, ...keepBones], parts: [...M.rig.parts, ...r0.parts.filter((p) => others.includes(p.node))], order, olMerge: M.rig.olMerge, blend: M.rig.blend ?? (r0.blend ? [] : undefined) };
  const keepSpr = (n: SceneNode): SceneNode => { const a = (n.extra as { spr?: { list: SpriteRef[] } } | undefined)?.spr, b = (s.nodes[n.id]?.extra as { spr?: { list: SpriteRef[] } } | undefined)?.spr; return a && b && b.list.length > a.list.length ? ({ ...n, extra: { ...n.extra, spr: { ...b, list: [...a.list, ...b.list.slice(a.list.length)] } } } as SceneNode) : n; }; for (const n of M.nodes) if (n.kind === "group") nodes[n.id] = keepSpr(n);      // sprites you added yourself stay in the list
  nodes[cid] = { ...ch, name: spec.name || ch.name, children: weave(M.kids, ch.children), extra: { ...(ch.extra as object), rig, body: spec, cmpSkin: spec.col.skin.toLowerCase() } } as SceneNode;
  return applyRigs(finish({ ...s, nodes }, cid, M.skins));
}
/** the parts the Body Creator made (not a head, a prop...) */
export function bodyParts(s: Scene, cid: Id): Id[] { const ch = s.nodes[cid]; if (!ch || ch.kind !== "group") return []; const own = /_(hips|neck|torso|outer|outer_low|(arm|hand|leg|foot)_[RL])$/; return ch.children.filter((q) => q.startsWith(cid + "_") && own.test(q)); }
