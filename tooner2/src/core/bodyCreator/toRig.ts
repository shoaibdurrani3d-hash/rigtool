// Character Creator C3: the body onto the stick person rig. The biped's bones (same ids, names, roles, parents, limits: library motions,
// motion layers and 360 Turn keep working) get their rest in every key view (0 / 45 / 90 / 135 / 180) from the stand-in's joints, projected
// with the same view maths as drawView. Each body part is a group on its bone (Arm R / L, Hand R / L, Leg R / L, Shoe R / L, Neck, Torso,
// Head shape) whose shapes carry a drawing for every key view (extra.views, as the stick person / Max and Mia), with the same points in
// every view so turning morphs. Arms and legs bend at the elbow / knee with the project's smooth binding (core/skin.ts, the Elbow bend:
// as Max and Mia's limbs); hands and shoes are their own parts on the hand / foot bones. Look kept from drawView: line width and ink
// (an ink copy under each colour piece, so joints merge), colours, and the part order per view (far arm, legs, neck, torso, near arm, head).
import type { Geom, Id, Scene, SceneNode, ShapeNode } from "../types";
import { addNodes, uid } from "../doc";
import { affApply, affInv, affMul, type Aff } from "../geom";
import { SLOTS, applyRigs, bipedBones, poseBones, rigOf, setPartSkin, setRig, type Bone, type BoneRest, type Rig, type RigPart, type Slot, type Views } from "../rig";
import { bendPreset } from "../bend";
import { add, prj, silhouettePts, type V3 } from "./geom3";
import { buildStandin, type StandIn } from "./standin";
import { handShape, shoeHull } from "./draw";
import type { BodyParams } from "./params";

type P2 = [number, number];
interface Piece { sp: P2[][]; closed: boolean }
interface Layer { name: string; fill: string | null; stroke: { color: string; width: number } | null; geo: Partial<Record<Slot, Piece>> }
export interface BodyPartDef { key: string; name: string; bone: string; skin?: string[]; layers: Layer[] }
export interface BodyRigDef { bones: Bone[]; parts: BodyPartDef[]; order: Record<Slot, string[]>; S: StandIn }

// ---- small 2D helpers ----
const area = (P: P2[]) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const ccw = (P: P2[]): P2[] => (area(P) < 0 ? P.slice().reverse() : P);      // one winding for every outline (overlapping pieces of one shape add up)
/** Catmull-Rom through closed points (as geom3.smooth draws them), k samples per span: a polygon that looks like the smooth outline */
function dense(P: P2[], k = 4): P2[] {
  const n = P.length, g = (i: number) => P[(i + n) % n], out: P2[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2), c1: P2 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2: P2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    for (let s = 0; s < k; s++) { const t = s / k, u = 1 - t; out.push([u * u * u * p1[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p2[0], u * u * u * p1[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p2[1]]); }
  }
  return out;
}
/** a closed outline resampled to n points evenly along it (a fixed count in every view: it morphs point to point) */
function resample(P: P2[], n: number): P2[] {
  if (P.length < 2) { const c = P[0] ?? [0, 0]; return Array.from({ length: n }, () => [c[0], c[1]] as P2); }
  const L: number[] = [0]; for (let i = 1; i <= P.length; i++) { const a = P[i - 1], b = P[i % P.length]; L.push(L[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const tot = L[L.length - 1] || 1, out: P2[] = []; let j = 0;
  for (let i = 0; i < n; i++) { const d = (i / n) * tot; while (j < P.length - 1 && L[j + 1] < d) j++; const a = P[j], b = P[(j + 1) % P.length], u = (d - L[j]) / Math.max(1e-9, L[j + 1] - L[j]); out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); }
  return out;
}
/** the part of a polygon below the line y = y0 (screen y down) */
function below(P: P2[], y0: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], ia = a[1] >= y0, ib = b[1] >= y0;
    if (ia) out.push(a);
    if (ia !== ib) { const u = (y0 - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * u, y0]); }
  }
  return out;
}
/** the cut line of `below` (its two ends on y = y0), or a point when the outline does not reach the line */
function cutLine(P: P2[], y0: number): P2[] {
  const on = below(P, y0).filter((p) => Math.abs(p[1] - y0) < 1e-6);
  if (on.length < 2) { const c = P.reduce((s, p) => [s[0] + p[0] / P.length, s[1] + p[1] / P.length] as P2, [0, 0] as P2); return [c, [c[0], c[1]]]; }
  const xs = on.map((p) => p[0]); return [[Math.min(...xs), y0], [Math.max(...xs), y0]];
}
/** a tapered tube along screen points from fraction t0 to t1 of its length, round at both ends, as ONE closed outline (fixed point count) */
function capsule(pts: P2[], W: number[], t0: number, t1: number, N = 12, K = 7): P2[] {
  const L: number[] = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const tot = L[L.length - 1] || 1e-9;
  const at = (t: number): { p: P2; w: number; d: P2 } => {
    const d = Math.max(0, Math.min(1, t)) * tot; let i = 0; while (i < pts.length - 2 && L[i + 1] < d) i++;
    const a = pts[i], b = pts[i + 1], sl = Math.max(1e-9, L[i + 1] - L[i]), u = Math.max(0, Math.min(1, (d - L[i]) / sl)), dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy);
    return { p: [a[0] + dx * u, a[1] + dy * u], w: W[i] + (W[i + 1] - W[i]) * u, d: m > 1e-9 ? [dx / m, dy / m] : [0, 1] };
  };
  const S = Array.from({ length: N + 1 }, (_, i) => at(t0 + ((t1 - t0) * i) / N)), left: P2[] = [], right: P2[] = [];
  for (const q of S) { const r = q.w / 2, nx = -q.d[1], ny = q.d[0]; left.push([q.p[0] + nx * r, q.p[1] + ny * r]); right.push([q.p[0] - nx * r, q.p[1] - ny * r]); }
  const cap = (q: (typeof S)[0], back: boolean): P2[] => { const r = q.w / 2, s = back ? -1 : 1, nx = -q.d[1] * s, ny = q.d[0] * s, tx = q.d[0] * s, ty = q.d[1] * s, o: P2[] = [];
    for (let j = 1; j < K; j++) { const th = (j / K) * Math.PI; o.push([q.p[0] + r * (Math.cos(th) * nx + Math.sin(th) * tx), q.p[1] + r * (Math.cos(th) * ny + Math.sin(th) * ty)]); } return o; };
  return ccw([...left, ...cap(S[N], false), ...right.reverse(), ...cap(S[0], true)]);
}
const r2 = (v: number) => Math.round(v * 100) / 100;
const pieceD = (pc: Piece, m: Aff): string => pc.sp.map((P) => P.map((p, i) => { const [x, y] = affApply(m, p[0], p[1]); return `${i ? "L" : "M"} ${r2(x)} ${r2(y)}`; }).join(" ") + (pc.closed ? " Z" : "")).join(" ");

// ---- the skeleton: the biped's bones with every key view's rest from the stand-in's joints ----
export function bodyBones(P: BodyParams, S: StandIn = buildStandin(P)): Bone[] {
  const J = S.joints, handLen = P.hand.size * S.hh * 0.85, footLen = P.shoe.L * S.hh * 0.6;
  const end: Record<string, () => V3> = { hips: () => J.chest, chest: () => J.neck, neck: () => J.head, head: () => J.headTop };
  for (const s of ["R", "L"] as const) {
    end[`ua${s}`] = () => J[`fa${s}`]; end[`fa${s}`] = () => J[`ha${s}`]; end[`ha${s}`] = () => add(J[`ha${s}`], S.arms[s].dir, handLen);
    end[`th${s}`] = () => J[`sh${s}`]; end[`sh${s}`] = () => J[`ft${s}`]; end[`ft${s}`] = () => add(J[`ft${s}`], [0, 0, 1], footLen);
  }
  return bipedBones(P.H).map((b) => {
    const st = J[b.id], en = end[b.id]; if (!st || !en) return b;
    const rest: Partial<Record<Slot, BoneRest>> = {};
    for (const v of SLOTS) {
      const a = prj(st, v), t = prj(en(), v), len = Math.hypot(t.x - a.x, t.y - a.y);
      rest[v] = b.role === "foot" ? { x: a.x, y: a.y, ang: 0, len: footLen }      // the foot bone points forward (the biped's way); the shoe's view drawing does the rest
        : { x: a.x, y: a.y, ang: len > 1e-3 ? (Math.atan2(t.y - a.y, t.x - a.x) * 180) / Math.PI : b.rest[v]?.ang ?? 90, len: Math.max(0.5, len) };
    }
    return { ...b, rest };
  });
}

// ---- the parts: every layer's outline in every key view (character space as that view shows it, unmirrored) ----
export function bodyRigDef(P: BodyParams, opts: { head?: boolean } = {}): BodyRigDef {
  const S = buildStandin(P), bones = bodyBones(P, S), st = P.style, ink = st.ink, ow = st.ow;
  const parts = new Map<string, BodyPartDef>(), order = {} as Record<Slot, string[]>;
  const part = (key: string, name: string, bone: string, skin?: string[]): BodyPartDef => { let p = parts.get(key); if (!p) parts.set(key, (p = { key, name, bone, skin, layers: [] })); return p; };
  const layer = (p: BodyPartDef, i: number, name: string, fill: string | null, stroke: Layer["stroke"], v: Slot, pc: Piece) => { const l = p.layers[i] ?? (p.layers[i] = { name, fill, stroke, geo: {} }); l.geo[v] = pc; };
  const inkS = ow > 0 ? { color: ink, width: 2 * ow } : null, line = (w: number) => (w > 0 ? { color: ink, width: w } : null);
  for (const v of SLOTS) {
    const pj = (q: V3): P2 => { const p = prj(q, v); return [p.x, p.y]; };
    const depth: Record<string, number> = {};
    for (const s of ["R", "L"] as const) {
      const sd = s === "R" ? -1 : 1;
      // arm: ink under the skin, sleeve over it (fraction "sleeve" along the arm)
      const c = S.arms[s], pts = c.pts.map(pj), full = capsule(pts, c.w, 0, 1), arm = part(`arm${s}`, `Arm ${s}`, `ua${s}`, [`ua${s}`, `fa${s}`]);
      layer(arm, 0, `Arm ${s} line`, ink, inkS, v, { sp: [full], closed: true }); layer(arm, 1, `Arm ${s} skin`, P.skin, null, v, { sp: [full], closed: true });
      if (P.top.sleeve > 0.01) layer(arm, 2, `Sleeve ${s}`, P.top.col, null, v, { sp: [capsule(pts, c.w, 0, Math.min(1, P.top.sleeve))], closed: true });
      depth[`arm${s}`] = prj(c.pts[0], v).d;
      // hand: palm + fingers (one shape of several outlines, ink copy under it)
      const H = handShape(c.pts[4], c.dir, sd, v, P.hand.size * S.hh, P.hand.fingers), hs = [ccw(resample(H.palm, 20)), ...H.fingers.map((f) => capsule(f.pts.map((q) => [q.x, q.y] as P2), f.w, 0, 1, 6, 5))];
      const hand = part(`hand${s}`, `Hand ${s}`, `ha${s}`);
      layer(hand, 0, `Hand ${s} line`, ink, inkS, v, { sp: hs, closed: true }); layer(hand, 1, `Hand ${s}`, P.skin, null, v, { sp: hs, closed: true });
      // leg: trousers (looser) down to "len", skin below
      const g = S.legs[s], bl = P.bottom.len, loose = P.bottom.type === "shorts" ? 1.3 : 1.08;
      const W = g.w.map((w, i) => ([0, 0.25, 0.5, 0.66, 1][i] <= bl + 0.02 ? Math.max(w * loose, g.w[0] * (P.bottom.type === "shorts" ? 0.95 : 0.7)) : w));
      const lp = g.pts.map(pj), lf = capsule(lp, W, 0, 1), leg = part(`leg${s}`, `Leg ${s}`, `th${s}`, [`th${s}`, `sh${s}`]);
      layer(leg, 0, `Leg ${s} line`, ink, inkS, v, { sp: [lf], closed: true }); layer(leg, 1, `Leg ${s} skin`, P.skin, null, v, { sp: [lf], closed: true });
      if (bl > 0.01) layer(leg, 2, `${P.bottom.type === "shorts" ? "Shorts" : "Trousers"} ${s}`, P.bottom.col, null, v, { sp: [capsule(lp, W, 0, Math.min(1, bl))], closed: true });
      depth[`leg${s}`] = prj(g.pts[0], v).d;
      // shoe: fill, sole (below the sole line), sole line, outline
      const a = g.pts[4], sh = ccw(resample(shoeHull([a[0], 0, a[2]], sd, v, P, S.hh), 44)), sole = ccw(resample(below(sh, -P.shoe.sole), 44)), shoe = part(`shoe${s}`, `Shoe ${s}`, `ft${s}`);
      layer(shoe, 0, `Shoe ${s}`, P.shoe.col, null, v, { sp: [sh], closed: true }); layer(shoe, 1, `Sole ${s}`, P.shoe.soleCol, null, v, { sp: [sole], closed: true });
      layer(shoe, 2, `Sole line ${s}`, null, line(ow * 0.8), v, { sp: [cutLine(sh, -P.shoe.sole)], closed: false }); layer(shoe, 3, `Shoe ${s} line`, null, line(ow), v, { sp: [sh], closed: true });
    }
    // neck
    const nk = [pj([0, S.chin - S.hh * 0.18, -S.hh * 0.08]), pj([0, S.shY + 6, -2])], nw = P.neck.w * S.hh, nc = capsule(nk, [nw, nw * 1.05], 0, 1, 6, 6), neck = part("neck", "Neck", "neck");
    layer(neck, 0, "Neck line", ink, inkS, v, { sp: [nc], closed: true }); layer(neck, 1, "Neck skin", P.skin, null, v, { sp: [nc], closed: true });
    // torso: top colour above the hem, bottom colour below it, hem line, outline
    const T = ccw(dense(silhouettePts(S.torso, v))), hemY = S.shY + P.top.hem * S.T, torso = part("torso", "Torso", "chest");
    layer(torso, 0, "Top", P.top.col, null, v, { sp: [T], closed: true }); layer(torso, 1, "Bottom", P.bottom.col, null, v, { sp: [ccw(resample(below(T, hemY), 48))], closed: true });
    layer(torso, 2, "Hem", null, line(ow), v, { sp: [cutLine(T, hemY)], closed: false }); layer(torso, 3, "Torso line", null, line(ow), v, { sp: [T], closed: true });
    // head shape (C6 brings the face, hair and head shapes in the Face Creator)
    if (opts.head !== false) { const Hd = ccw(dense(silhouettePts(S.head, v))), head = part("head", "Head shape", "head"); layer(head, 0, "Head shape", P.skin, line(ow), v, { sp: [Hd], closed: true }); }
    // draw order (as drawView): arms turned away behind, legs under the torso (far one first), neck, torso, near arms, head; hands / shoes over their limb
    const arms = (["R", "L"] as const).map((s) => ({ s, d: depth[`arm${s}`] })), far = arms.filter((q) => q.d < -2), nearA = arms.filter((q) => q.d >= -2);
    const legs = (["R", "L"] as const).map((s) => ({ s, d: depth[`leg${s}`] })).sort((x, y) => x.d - y.d);
    order[v] = [...far.flatMap((q) => [`arm${q.s}`, `hand${q.s}`]), ...legs.flatMap((q) => [`leg${q.s}`, `shoe${q.s}`]), "neck", "torso", ...nearA.flatMap((q) => [`arm${q.s}`, `hand${q.s}`]), ...(opts.head !== false ? ["head"] : [])];
  }
  return { bones, parts: [...parts.values()], order, S };
}

// ---- into the scene ----
const T0 = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };
interface Built { nodes: SceneNode[]; parts: RigPart[]; ids: Map<string, Id>; skins: [Id, string[]][]; def: BodyRigDef }
/** the part groups (children of `cid`) with their shapes; bind = the part in its bone's front-view rest frame, as Max / Mia */
function buildNodes(P: BodyParams, cid: Id, rig: Rig, head: boolean): Built {
  const def = bodyRigDef(P, { head }), r = { ...rig, bones: def.bones }, MV = new Map(SLOTS.map((v) => [v, poseBones({ ...r, view: v, pose: {}, fw: {}, z: {} }, v)])), M0 = MV.get(0)!;
  const frame = (bone: string, v: Slot): Aff => affMul(M0.get(bone)!, affInv(MV.get(v)!.get(bone)!));      // a view's drawing -> the part's own space
  const nodes: SceneNode[] = [], parts: RigPart[] = [], ids = new Map<string, Id>(), skins: [Id, string[]][] = [];
  for (const p of def.parts) {
    const gid = uid("g"), g: SceneNode = { id: gid, kind: "group", name: p.name, parent: cid, visible: true, locked: false, opacity: 1, depth: 1, t: { ...T0 }, children: [] } as SceneNode;
    nodes.push(g); ids.set(p.key, gid); parts.push({ node: gid, bone: p.bone, bind: affInv(M0.get(p.bone)!) }); if (p.skin) skins.push([gid, p.skin]);
    for (const l of p.layers) {
      const views = Object.fromEntries(SLOTS.map((v) => [v, { type: "path", d: pieceD(l.geo[v]!, frame(p.bone, v)) } as Geom])) as Views, sid = uid("p");
      const n: ShapeNode = { id: sid, kind: "shape", name: l.name, parent: gid, visible: true, locked: false, opacity: 1, depth: 1, t: { ...T0 }, geom: views[0]!, fill: l.fill ? { type: "solid", color: l.fill } : null, stroke: l.stroke ? { ...l.stroke } : null, extra: { views } as never };
      nodes.push(n); (g as SceneNode & { children: Id[] }).children.push(sid);
    }
  }
  return { nodes, parts, ids, skins, def };
}
const orderOf = (b: Built, extraHead: Id[] = []): Partial<Record<Slot, Id[]>> => Object.fromEntries(SLOTS.map((v) => [v, [...b.def.order[v].map((k) => b.ids.get(k)!).filter(Boolean), ...extraHead]])) as never;
/** arms / legs bend at the elbow / knee (smooth binding, the Elbow bend: a clear joint, as Max and Mia) */
function bendLimbs(s: Scene, cid: Id, b: Built): Scene {
  let sc = s; for (const [gid, bl] of b.skins) sc = setPartSkin(sc, cid, gid, true, 0.5, bl);
  return setRig(sc, cid, (q) => ({ ...q, parts: q.parts.map((p) => (p.skin && b.skins.some(([g]) => g === p.node) ? { ...p, skin: { ...p.skin, ...bendPreset("elbow", p.skin.bones) } } : p)) }));
}
const RIG_FLAGS = { template: "biped", morph: "auto", autoTurn: false, endsFollow: true } as const;

/** ➕ New character: a biped rig built from this body, at (x, y) (feet on y). */
export function addBodyChar(s: Scene, x: number, y: number, P: BodyParams, name = P.name || "Character"): { scene: Scene; id: Id } {
  const cid = uid("ch"), rig0: Rig = { bones: [], parts: [], view: 0, pose: {}, ...RIG_FLAGS }, b = buildNodes(P, cid, rig0, true);
  const rig: Rig = { ...rig0, bones: b.def.bones, parts: b.parts, order: orderOf(b) };
  const group: SceneNode = { id: cid, kind: "group", name, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, children: [], extra: { rig, bodyCreator: structuredClone(P) } as never };
  let sc = addNodes(s, [group]);
  const tops = b.nodes.filter((n) => n.parent === cid), byParent = new Map<Id, SceneNode[]>();
  for (const n of b.nodes) if (n.parent !== cid) { const l = byParent.get(n.parent!) ?? []; l.push(n); byParent.set(n.parent!, l); }
  sc = addNodes(sc, tops.map((n) => ({ ...n, children: [] }) as SceneNode), cid);
  for (const t of tops) sc = addNodes(sc, byParent.get(t.id) ?? [], t.id);
  return { scene: applyRigs(bendLimbs(sc, cid, b)), id: cid };
}

/** The body this character was made from (to edit it again), or null. */
export const bodyParamsOf = (s: Scene, charId: Id | null): BodyParams | null => (charId ? ((s.nodes[charId]?.extra as { bodyCreator?: BodyParams } | undefined)?.bodyCreator ?? null) : null);
const FC_HEAD_W = 33 * 1.9;      // the Face Creator's head width on a stick person (faceCreator/toScene.ts applyFace)
/** ✔ Apply: the character's body becomes this one (new bones per view, new parts). A Face Creator head is kept: it goes onto the new head
 *  bone, sized to the new head; without one the whole character is rebuilt (its own head too). Pose, keys, motion layers stay. */
export function applyBody(s: Scene, charId: Id, P: BodyParams): Scene {
  const ch = s.nodes[charId], rig0 = rigOf(ch); if (!ch || ch.kind !== "group" || !rig0) return s;
  const keep = ch.children.filter((c) => (s.nodes[c]?.extra as { faceCreator?: unknown } | undefined)?.faceCreator);
  const b = buildNodes(P, charId, { ...rig0, ...RIG_FLAGS }, !keep.length);
  const nodes: Record<Id, SceneNode> = { ...s.nodes };
  const drop = (id: Id) => { const q = nodes[id]; if (!q) return; if (q.kind === "group") q.children.forEach(drop); delete nodes[id]; };
  for (const c of ch.children) if (!keep.includes(c)) drop(c);
  for (const n of b.nodes) nodes[n.id] = n;
  const tops = b.nodes.filter((n) => n.parent === charId).map((n) => n.id);
  nodes[charId] = { ...ch, children: [...tops, ...keep], extra: { ...(ch.extra as object), bodyCreator: structuredClone(P) } as never } as SceneNode;
  // the kept head: its middle on the new head, its width the new head's width
  const S = b.def.S, M0 = poseBones({ ...rig0, ...RIG_FLAGS, bones: b.def.bones, view: 0, pose: {}, fw: {}, z: {}, root: undefined, mv: undefined, ls: undefined, vo: undefined }, 0), hw = 2 * Math.max(...S.head.lv.map((l) => l.hw));
  const kept: RigPart[] = keep.map((k) => { const w0 = (nodes[k].extra as { fcW?: number }).fcW ?? FC_HEAD_W, f = (nodes[k].extra as { fcWhat?: string }).fcWhat === "features" ? 0.95 : 1, sc = (hw * f) / w0;
    return { node: k, bone: "head", bind: affMul(affInv(M0.get("head")!), [sc, 0, 0, sc, 0, (S.top + S.chin) / 2 + (S.chin - S.top) * 0.02]) }; });
  const gone = new Set(rig0.parts.map((p) => p.node).filter((n) => !keep.includes(n)));
  const byNode = <T,>(m: Record<Id, T> | undefined) => (m ? Object.fromEntries(Object.entries(m).filter(([k]) => !gone.has(k))) : m);
  const rig: Rig = { ...rig0, ...RIG_FLAGS, bones: b.def.bones, parts: [...b.parts, ...kept], order: orderOf(b, keep),
    sprite: byNode(rig0.sprite), flip: byNode(rig0.flip), hf: byNode(rig0.hf), shape: byNode(rig0.shape), pa: byNode(rig0.pa), bh: byNode(rig0.bh), a360: undefined, a3ed: undefined, a3chk: undefined, clip: undefined, vt: undefined,
    ...(keep.length ? {} : { h360: undefined, fx: undefined, fv: undefined, headViews: undefined }) };
  nodes[charId] = { ...nodes[charId], extra: { ...(nodes[charId].extra as object), rig } as never } as SceneNode;
  return applyRigs(bendLimbs({ ...s, nodes }, charId, b));
}
