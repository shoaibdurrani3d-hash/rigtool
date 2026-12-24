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
import { capsule, capsuleBand, ccw, dense, smoothLimb, type P2 } from "./shape2";
import { cuffLayers, legCloth, skirtClothes, torsoClothes } from "./clothes";
import type { JointMerge } from "../outlineMerge";
import { buildStandin, type StandIn } from "./standin";
import { footLayers } from "./foot";
import { shaped } from "./morph";
import { effOf, hasEdits, orderWith, PART_BY, PARTS, viewEdit, type ViewEdit } from "./edits";
import { frameCount, framesOf, sheetLayers, type SheetRole } from "./sheets";
import { setSprites, type SpriteRef } from "../sprites";
import { setOff } from "../views";
import { handDrawing, wristColour } from "./hand2";
import type { BodyParams } from "./params";
import { RIM_INK, SHADE_INK, rimBand, shadeBand } from "./shading";
import { fullFace, headSpot } from "./face";
import { faceOf, hasPutFace, putFace } from "../composer";

interface Piece { sp: P2[][]; closed: boolean }
interface Layer { name: string; fill: string | null; stroke: { color: string; width: number } | null; geo: Partial<Record<Slot, Piece>> }
export interface BodyPartDef { key: string; name: string; bone: string; skin?: string[]; layers: Layer[] }
export interface BodyRigDef { bones: Bone[]; parts: BodyPartDef[]; order: Record<Slot, string[]>; S: StandIn; ed: Record<Slot, ViewEdit>; P: BodyParams }      // P = the body with its morph worked in; ed = the hand edits of each angle

const LN = 26;      // points along a limb's side
const r2 = (v: number) => Math.round(v * 100) / 100;
const pieceD = (pc: Piece, m: Aff): string => pc.sp.map((P) => P.map((p, i) => { const [x, y] = affApply(m, p[0], p[1]); return `${i ? "L" : "M"} ${r2(x)} ${r2(y)}`; }).join(" ") + (pc.closed ? " Z" : "")).join(" ");

// a bone's end after the edits: the next joint, or (hand, foot, head: no bone after them) its own part's move
const NEXT: Record<string, string> = { hips: "chest", chest: "neck", neck: "head", head: "headTop", uaR: "faR", uaL: "faL", faR: "haR", faL: "haL", thR: "shR", thL: "shL", shR: "ftR", shL: "ftL" };
const tipOf = (E: ViewEdit, id: string, t: P2): { x: number; y: number } => { const m = E.M(id), q: P2 = NEXT[id] ? E.joint(NEXT[id]) : [m[0] * t[0] + m[2] * t[1] + m[4], m[1] * t[0] + m[3] * t[1] + m[5]]; return { x: q[0], y: q[1] }; };
// ---- the skeleton: the biped's bones with every key view's rest from the stand-in's joints ----
export function bodyBones(P: BodyParams, S: StandIn = buildStandin(P), ed?: Partial<Record<Slot, ViewEdit>>): Bone[] {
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
      const E = ed?.[v], pa = E ? E.joint(b.id) : null, a = pa ? { x: pa[0], y: pa[1] } : prj(st, v), t0 = prj(en(), v), t = E ? tipOf(E, b.id, [t0.x, t0.y]) : t0, len = Math.hypot(t.x - a.x, t.y - a.y);
      rest[v] = b.role === "foot" ? { x: a.x, y: a.y, ang: 0, len: footLen }      // the foot bone points forward (the biped's way); the shoe's view drawing does the rest
        : { x: a.x, y: a.y, ang: len > 1e-3 ? (Math.atan2(t.y - a.y, t.x - a.x) * 180) / Math.PI : b.rest[v]?.ang ?? 90, len: Math.max(0.5, len) };
    }
    return { ...b, rest, curve: 1 as const };      // the turn on one smooth curve
  });
}

// ---- the parts: every layer's outline in every key view (character space as that view shows it, unmirrored) ----
export function bodyRigDef(P0: BodyParams, opts: { head?: boolean } = {}): BodyRigDef {
  const P = shaped(P0), S = buildStandin(P), st = P.style, ink = st.ink, ow = st.ow;
  const parts = new Map<string, BodyPartDef>(), order = {} as Record<Slot, string[]>;
  const part = (key: string, name: string, bone: string, skin?: string[]): BodyPartDef => { let p = parts.get(key); if (!p) parts.set(key, (p = { key, name, bone, skin, layers: [] })); return p; };
  const layer = (p: BodyPartDef, i: number, name: string, fill: string | null, stroke: Layer["stroke"], v: Slot, pc: Piece) => { const l = p.layers[i] ?? (p.layers[i] = { name, fill, stroke, geo: {} }); l.geo[v] = pc; };
  const addL = (p: BodyPartDef, name: string, fill: string | null, stroke: Layer["stroke"], v: Slot, pc: Piece) => { const i = p.layers.findIndex((q) => q.name === name); layer(p, i >= 0 ? i : p.layers.length, name, fill, stroke, v, pc); };      // by name: the same order in every view
  const line = (w: number) => (w > 0 ? { color: ink, width: w } : null);
  const alpha = (c: string, a: number) => c + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, "0");
  // C7: the shaded side (and the rim light) of a part, over its colours and under its lines
  const shadeOn = (p: BodyPartDef, name: string, P2s: P2[], depth: number, v: Slot) => { if (st.shade === "flat") return;
    addL(p, `${name} shade`, alpha(SHADE_INK, 0.12 + 0.4 * st.shadeK), null, v, { sp: [shadeBand(P2s, st.light, depth)], closed: true });
    if (st.shade === "rim") addL(p, `${name} rim`, alpha(RIM_INK, 0.45), null, v, { sp: [rimBand(P2s, st.light, ow * 0.5 + depth * 0.1, Math.max(1, depth * 0.16))], closed: true }); };
  for (const v of SLOTS) {
    const pj = (q: V3): P2 => { const p = prj(q, v); return [p.x, p.y]; };
    const depth: Record<string, number> = {};
    for (const s of ["R", "L"] as const) {
      // arm: skin, sleeve over it (fraction "sleeve" along the arm), cuff, then the OUTLINE as a line on top (not an ink copy under the
      // skin: masks at joints / the swing wipe then only ever touch a line, never stacked fills that would mix into a light halo)
      const c = S.arms[s], { pts, W: aw } = smoothLimb(c.pts.map(pj), c.w), full = capsuleBand(pts, aw, 0, 1, LN), arm = part(`arm${s}`, `Arm ${s}`, `ua${s}`, [`ua${s}`, `fa${s}`]);
      // sleeve and bare skin are two pieces side by side (a hair of overlap), never one on top of the other: a cut through stacked fills
      // (merged outlines, the swing wipe) would let the lower one show through the smoothed edge
      const sl = Math.min(1, P.top.sleeve);
      if (sl < 0.98) addL(arm, `Arm ${s} skin`, P.skin, null, v, { sp: [sl > 0.01 ? capsuleBand(pts, aw, Math.max(0, sl - 0.015), 1, LN) : full], closed: true });
      if (sl > 0.01) addL(arm, `Sleeve ${s}`, P.top.col, null, v, { sp: [capsuleBand(pts, aw, 0, sl < 0.98 ? sl : 1, LN)], closed: true });      // a hair wider than the skin: no light rim at the shared edge
      if (P.top.sleeve > 0.08 && P.top.cuff === "on") cuffLayers(`Cuff ${s}`, pts, aw, P.top.sleeve, P.top.acc, P).forEach((l) => addL(arm, l.name, l.fill, l.stroke, v, { sp: l.sp, closed: l.closed }));
      shadeOn(arm, `Arm ${s}`, full, c.w[1] * 0.36, v);
      addL(arm, `Arm ${s} line`, null, line(ow), v, { sp: [full], closed: true });
      depth[`arm${s}`] = prj(c.pts[0], v).d;
      // hand (hand2.ts): a 3D hand of any shape projected in this view
      const Hd = handDrawing(P, S, s, v, ow / 2), hand = part(`hand${s}`, `Hand ${s}`, `ha${s}`), sheetH = P.sheets?.hand;
      if (sheetH) for (const l of sheetLayers(P, S, sheetH, "hand", s, v, sheetH.at[v] ?? 0)) addL(hand, l.name, l.fill, l.stroke, v, { sp: l.sp, closed: l.closed });
      else {
      // the ink round every piece, the wrist patch, the skin of all the pieces (they merge), detail lines on top
      layer(hand, 0, `Hand ${s} line`, null, line(ow * 2), v, { sp: Hd.ink, closed: false }); layer(hand, 1, `Hand ${s} wrist`, wristColour(P), null, v, { sp: [Hd.wrist], closed: true });
      layer(hand, 2, `Hand ${s}`, P.hand.glove === "on" ? P.hand.gloveCol : P.skin, null, v, { sp: Hd.fill, closed: true }); layer(hand, 3, `Hand ${s} details`, null, line(ow * 0.55), v, { sp: Hd.lines, closed: false }); }
      // leg: trousers (looser) down to "len", skin below
      const g = S.legs[s], bl = legCloth(P), loose = (P.bottom.type === "shorts" ? 1.3 : 1.08) * (P.bottom.loose ?? 1);
      const W = g.w.map((w, i) => ([0, 0.25, 0.5, 0.66, 1][i] <= bl + 0.02 ? Math.max(w * loose, g.w[0] * (P.bottom.type === "shorts" ? 0.95 : 0.7)) : w));
      const { pts: lp, W: lw } = smoothLimb(g.pts.map(pj), W), lf = capsuleBand(lp, lw, 0, 1, LN), leg = part(`leg${s}`, `Leg ${s}`, `th${s}`, [`th${s}`, `sh${s}`]);
      const bl1 = Math.min(1, bl);      // trousers and bare skin side by side too
      if (bl1 < 0.98) addL(leg, `Leg ${s} skin`, P.skin, null, v, { sp: [bl1 > 0.01 ? capsuleBand(lp, lw, Math.max(0, bl1 - 0.015), 1, LN) : lf], closed: true });
      if (bl1 > 0.01) addL(leg, `${P.bottom.type === "shorts" ? "Shorts" : "Trousers"} ${s}`, P.bottom.col, null, v, { sp: [capsuleBand(lp, lw, 0, bl1 < 0.98 ? bl1 : 1, LN)], closed: true });
      if (bl > 0.08 && P.bottom.cuff === "on") cuffLayers(`Cuff ${s}`, lp, lw, bl, P.bottom.acc, P).forEach((l) => addL(leg, l.name, l.fill, l.stroke, v, { sp: l.sp, closed: l.closed }));
      shadeOn(leg, `Leg ${s}`, lf, W[1] * 0.36, v);
      addL(leg, `Leg ${s} line`, null, line(ow), v, { sp: [lf], closed: true });
      depth[`leg${s}`] = prj(g.pts[0], v).d;
      // shoe: fill, sole (below the sole line), sole line, outline
      const a = g.pts[4], shoe = part(`shoe${s}`, `Shoe ${s}`, `ft${s}`), sheetF = P.sheets?.foot;
      if (sheetF) for (const l of sheetLayers(P, S, sheetF, "foot", s, v, sheetF.at[v] ?? 0)) addL(shoe, l.name, l.fill, l.stroke, v, { sp: l.sp, closed: l.closed });
      else { const Ft = footLayers([a[0], 0, a[2]], s, v, P, S.hh); for (const l of Ft.layers) addL(shoe, l.name, l.fill, l.stroke === "line" ? line(ow) : l.stroke ? line(ow * (/^Sole/.test(l.name) ? 0.8 : 0.5)) : null, v, { sp: l.sp, closed: l.closed });
        shadeOn(shoe, `Shoe ${s}`, Ft.outline, P.shoe.h * 0.3, v); addL(shoe, `Shoe ${s} line`, null, line(ow), v, { sp: [Ft.outline], closed: true }); }
    }
    // neck
    const nk = [pj([0, S.chin - S.hh * 0.18, -S.hh * 0.08]), pj([0, S.shY + 6, -2])], nw = P.neck.w * S.hh, nc = capsule(nk, [nw, nw * 1.05], 0, 1, 6, 6), neck = part("neck", "Neck", "neck");
    addL(neck, "Neck skin", P.skin, null, v, { sp: [nc], closed: true }); shadeOn(neck, "Neck", nc, nw * 0.4, v); addL(neck, "Neck line", null, line(ow), v, { sp: [nc], closed: true });
    // torso: top colour above the hem, bottom colour below it, hem line, outline
    // torso + its clothes details (C4: patterns, open front, neckline, collar / lapels, buttons, pockets, belt, hood: clothes.ts)
    const torso = part("torso", "Torso", "chest"); { const tw = Math.max(...S.torso.lv.map((l) => l.hw)); for (const l of torsoClothes(P, S, v)) { if (l.name === "Torso line") shadeOn(torso, "Torso", l.sp[0], tw * 0.24, v); addL(torso, l.name, l.fill, l.stroke, v, { sp: l.sp, closed: l.closed }); } }
    // skirt / dress (C4): its own part on the HIPS bone (rigid; the legs swing under it)
    const sk = skirtClothes(P, S, v); if (sk) { const skirt = part("skirt", P.bottom.type === "dress" ? "Dress skirt" : "Skirt", "hips"); for (const l of sk) { if (/line$/.test(l.name)) shadeOn(skirt, l.name.replace(/ line$/, ""), l.sp[0], Math.max(...S.torso.lv.map((q) => q.hw)) * 0.24, v); addL(skirt, l.name, l.fill, l.stroke, v, { sp: l.sp, closed: l.closed }); } }
    // head shape (C6 brings the face, hair and head shapes in the Face Creator)
    if (opts.head !== false) { const Hd = ccw(dense(silhouettePts(S.head, v))), head = part("head", "Head shape", "head"); layer(head, 0, "Head shape", P.skin, line(ow), v, { sp: [Hd], closed: true }); }
    // draw order (as drawView): arms turned away behind, legs under the torso (far one first), neck, torso, near arms, head; hands / shoes over their limb
    const arms = (["R", "L"] as const).map((s) => ({ s, d: depth[`arm${s}`] })), far = arms.filter((q) => q.d < -2), nearA = arms.filter((q) => q.d >= -2);
    const legs = (["R", "L"] as const).map((s) => ({ s, d: depth[`leg${s}`] })).sort((x, y) => x.d - y.d);
    order[v] = [...far.flatMap((q) => [`arm${q.s}`, `hand${q.s}`]), ...legs.flatMap((q) => [`leg${q.s}`, `shoe${q.s}`]), "neck", "torso", ...(sk ? ["skirt"] : []), ...nearA.flatMap((q) => [`arm${q.s}`, `hand${q.s}`]), ...(opts.head !== false ? ["head"] : [])];
  }
  // ---- the hand edits: every layer of every angle, the joints, the layer order, drawn strokes
  const list = [...parts.values()], raw = (v: Slot) => (key: string): P2[] => { const p = parts.get(key); if (!p) return []; const o = p.layers.find((l) => / line$/.test(l.name) && l.geo[v]?.closed) ?? p.layers.find((l) => l.geo[v]?.closed && l.fill); return o ? o.geo[v]!.sp.flat() : p.layers.flatMap((l) => l.geo[v]?.sp.flat() ?? []); };
  const boxes = Object.fromEntries(SLOTS.map((v) => [v, new Map(list.map((p) => [p.key, raw(v)(p.key)]))])) as unknown as Record<Slot, Map<string, P2[]>>;
  const ed = Object.fromEntries(SLOTS.map((v) => [v, viewEdit(P0.morph ? { ...P, morph: P0.morph } : P, S, v, (k) => boxes[v].get(k) ?? [])])) as Record<Slot, ViewEdit>;
  if (hasEdits(P)) {
    for (const [i, d] of (P.edits?.draw ?? []).entries()) { const q = PART_BY[d.part], p = q && parts.get(q.layer); if (!p) continue;      // a stroke shows in its own angle; elsewhere it waits as a point in the part's middle
      for (const v of SLOTS) { const b = ed[v].box(d.part); const n = d.pts.length, m: P2 = b ? [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2] : [0, 0]; addL(p, `Drawn ${i + 1}`, null, { color: d.col, width: Math.max(0.2, d.w * P.H) }, v, { sp: [v === d.v && b ? d.pts.map(([x, y]): P2 => [b.x0 + x * (b.x1 - b.x0), b.y0 + y * (b.y1 - b.y0)]) : Array.from({ length: n }, (): P2 => m)], closed: false }); } }
    for (const v of SLOTS) for (const p of list) { const E = ed[v], keys = PARTS.filter((q) => q.layer === p.key).map((q) => q.key), hid = keys.length && keys.every((k) => E.hidden(k)); for (const l of p.layers) { const g = l.geo[v]; if (g) g.sp = g.sp.map((q) => q.map((pt) => (hid ? E.joint(PART_BY[keys[0]].joint) : E.point(p.key, pt)))); } }
  }
  for (const v of SLOTS) order[v] = orderWith(order[v], P.edits?.order?.[v]?.filter((k) => k !== "hair"));
  return { bones: bodyBones(P, S, hasEdits(P) ? ed : undefined), parts: list, order, S, ed, P };
}

// ---- into the scene ----
const T0 = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };
interface Built { nodes: SceneNode[]; parts: RigPart[]; ids: Map<string, Id>; skins: [Id, string[]][]; def: BodyRigDef }
/** the part groups (children of `cid`) with their shapes; bind = the part in its bone's front-view rest frame, as Max / Mia */
function buildNodes(P: BodyParams, cid: Id, rig: Rig, head: boolean): Built {
  const def = bodyRigDef(P, { head }), r = { ...rig, bones: def.bones }, MV = new Map(SLOTS.map((v) => [v, poseBones({ ...r, view: v, pose: {}, fw: {}, z: {} }, v)])), M0 = MV.get(0)!;
  const frame = (bone: string, v: Slot): Aff => affMul(M0.get(bone)!, affInv(MV.get(v)!.get(bone)!));      // a view's drawing -> the part's own space
  const nodes: SceneNode[] = [], parts: RigPart[] = [], ids = new Map<string, Id>(), skins: [Id, string[]][] = [], outlines = new Map<string, Id>();
  for (const p of def.parts) {
    const gid = uid("g"), g: SceneNode = { id: gid, kind: "group", name: p.name, parent: cid, visible: true, locked: false, opacity: 1, depth: 1, t: { ...T0 }, children: [] } as SceneNode;
    nodes.push(g); ids.set(p.key, gid); parts.push({ node: gid, bone: p.bone, bind: affInv(M0.get(p.bone)!), ...(p.key === "skirt" ? { cover: "legs" as const } : {}), ...(/^(arm|hand)[RL]$/.test(p.key) ? { swingFade: true } : {}) }); if (p.skin) skins.push([gid, p.skin]);
    for (const l of p.layers) {
      const views = Object.fromEntries(SLOTS.map((v) => [v, { type: "path", d: pieceD(l.geo[v]!, frame(p.bone, v)) } as Geom])) as Views, sid = uid("p");
      const n: ShapeNode = { id: sid, kind: "shape", name: l.name, parent: gid, visible: true, locked: false, opacity: 1, depth: 1, t: { ...T0 }, geom: views[0]!, fill: l.fill ? { type: "solid", color: l.fill } : null, stroke: l.stroke ? { ...l.stroke } : null, extra: { views, tw: P.edits?.turn && PARTS.some((q) => q.layer === p.key && P.edits!.turn![q.key]) ? "snap" : "curve" } as never };
      nodes.push(n); (g as SceneNode & { children: Id[] }).children.push(sid);
      if (/^(Arm|Leg|Hand) [RL] line$|^Neck line$|^Torso line$/.test(l.name)) outlines.set(p.key, sid);      // the part's outline (merged at joints)
    }
  }
  addJointNotes(P, def, nodes, ids, outlines);
  return { nodes, parts, ids, skins, def };
}
/** merged outlines (core/outlineMerge.ts): the outline shape of each part hides its line inside the part it joins, near that joint
 *  (hips, shoulders, neck base; not the wrists: arm and hand skin do not overlap there, merging showed a gap); the joint = the joining bone's start in the front rest, in its part group's units */
export function jointList(P: BodyParams, S: StandIn): { line: string; by: string; at: string; bone: string; r: number }[] {
  const L: { line: string; by: string; at: string; bone: string; r: number }[] = [], note = (line: string, by: string, at: string, bone: string, r: number) => L.push({ line, by, at, bone, r });
  const hipR = Math.max(P.leg.w[0] * 1.8, Math.abs(S.T) * 0.32), shR = P.arm.w[0] * 1.7, nkR = P.neck.w * S.hh * 2.2;
  for (const s of ["R", "L"] as const) {
    note("torso", `leg${s}`, `leg${s}`, `th${s}`, hipR); note(`leg${s}`, "torso", `leg${s}`, `th${s}`, hipR);
    note("torso", `arm${s}`, `arm${s}`, `ua${s}`, shR); note(`arm${s}`, "torso", `arm${s}`, `ua${s}`, shR);
  }
  note("torso", "neck", "neck", "neck", nkR); note("neck", "torso", "neck", "neck", nkR); return L;
}
function addJointNotes(P: BodyParams, def: BodyRigDef, nodes: SceneNode[], ids: Map<string, Id>, outlines: Map<string, Id>) {
  const rest = new Map(def.bones.map((b) => [b.id, b.rest[0]])), S = def.S, notes = new Map<string, JointMerge[]>();
  const note = (line: string, by: string, at: string, bone: string, r: number) => {
    const b = rest.get(bone), byId = ids.get(by), atId = ids.get(at); if (!b || !byId || !atId || !outlines.has(line) || !(r > 0)) return;
    const l = notes.get(line) ?? []; l.push({ by: byId, at: atId, x: b.x, y: b.y, r }); notes.set(line, l);
  };
  for (const q of jointList(def.P, S)) note(q.line, q.by, q.at, q.bone, q.r);
  for (const [k, jm] of notes) { const id = outlines.get(k)!, i = nodes.findIndex((n) => n.id === id); if (i >= 0) nodes[i] = { ...nodes[i], extra: { ...(nodes[i].extra as object), jm } as never } as SceneNode; }
}
const orderOf = (b: Built, extraHead: Id[] = []): Partial<Record<Slot, Id[]>> => Object.fromEntries(SLOTS.map((v) => [v, [...b.def.order[v].map((k) => b.ids.get(k)!).filter(Boolean), ...extraHead]])) as never;
/** arms / legs bend at the elbow / knee (smooth binding, the Elbow bend: a clear joint, as Max and Mia) */
function bendLimbs(s: Scene, cid: Id, b: Built): Scene {
  let sc = s; for (const [gid, bl] of b.skins) sc = setPartSkin(sc, cid, gid, true, 0.5, bl);
  return setRig(sc, cid, (q) => ({ ...q, parts: q.parts.map((p) => (p.skin && b.skins.some(([g]) => g === p.node) ? { ...p, skin: { ...p.skin, ...bendPreset("elbow", p.skin.bones) } } : p)) }));
}
const RIG_FLAGS = { template: "biped", morph: "auto", autoTurn: false, endsFollow: true } as const;

/** where the face goes, with the head moved by hand in the front view */
const spotOf = (def: BodyRigDef) => { const at = headSpot(def.S), E = def.ed[0], a = E.joint0("head"), b = E.joint("head"); return { ...at, x: at.x + b[0] - a[0], chin: at.chin + b[1] - a[1] }; };
/** what the drawings alone cannot hold: the head turned / sized by hand per angle, the hair's place in the layer order, the sheets as sliders */
function finish(s0: Scene, cid: Id, P: BodyParams, b: Built): Scene {
  let s = s0; const r = rigOf(s.nodes[cid]); if (!r) return s; const heads = r.parts.filter((p) => r.bones.find((q) => q.id === p.bone)?.role === "head").map((p) => p.node), kids = (s.nodes[cid] as SceneNode & { children: Id[] }).children;
  const E = SLOTS.map((v) => effOf(b.def.ed ? { ...b.def.P, morph: P.morph, edits: P.edits } : P, v, "head")); const r0 = (E[0]?.r ?? 0) + b.def.ed[0].turn("head");      // the head's bone already turns it from the front to each angle; the front's own turn comes on top
  if (r0 || E.some((e) => e && (e.sx !== 1 || e.sy !== 1 || e.h))) s = setRig(s, cid, (q) => { let vt = q.vt; SLOTS.forEach((v, i) => { const e = E[i]; for (const h of heads) { const was = vt?.[`${v}:0`]?.[h]?.h ?? (s.nodes[h].name === "head_back" && v < 113 ? 1 : 0); vt = setOff(vt, `${v}:0`, h, { r: r0, s: e ? Math.sqrt(Math.abs(e.sx * e.sy)) : 1, h: e?.h ? 1 : was || 0.001 }); } }); return { ...q, vt }; });
  const hair = kids.find((q) => s.nodes[q].name === "hair_back" && heads.includes(q)), O = P.edits?.order;
  if (hair && O && Object.values(O).some((l) => l?.includes("hair"))) s = setRig(s, cid, (q) => ({ ...q, order: Object.fromEntries(Object.entries(q.order ?? {}).map(([v, l]) => { const own = O[+v as Slot], i = own?.indexOf("hair") ?? -1; if (!own || i < 0) return [v, l]; const rest = l!.filter((x) => x !== hair), before = own.slice(0, i).map((k) => (k === "head" ? heads.find((h) => s.nodes[h].name === "head") : b.ids.get(k))).filter((x): x is Id => !!x && rest.includes(x)), at = before.length ? Math.max(...before.map((x) => rest.indexOf(x))) + 1 : 0; return [v, [...rest.slice(0, at), hair, ...rest.slice(at)]]; })) as Rig["order"] }));
  for (const role of ["hand", "foot"] as SheetRole[]) { const sh = P.sheets?.[role]; if (!sh) continue; const def = b.def, D = def.P, n = frameCount(D, sh), r1 = rigOf(s.nodes[cid])!, M0 = poseBones({ ...r1, view: 0, pose: {}, fw: {}, z: {}, root: undefined, pins: undefined }, 0);
    for (const sd of ["R", "L"] as const) { const id = b.ids.get(role === "hand" ? `hand${sd}` : `shoe${sd}`), bone = role === "hand" ? `ha${sd}` : `ft${sd}`, m = M0.get(bone); if (!id || !m) continue; void m;
      // the frames as they stand in the front view, already in the part's own space (its bind = the bone's front rest)
      const list: SpriteRef[] = Array.from({ length: n }, (_, f) => { const L = sheetLayers(D, def.S, sh, role, sd, 0, f), key = role === "hand" ? `hand${sd}` : `shoe${sd}`, items = L.map((l) => ({ d: pieceD({ sp: l.sp.map((q) => q.map((p) => def.ed[0].point(key, p))), closed: l.closed }, [1, 0, 0, 1, 0, 0]), fill: l.fill ? { type: "solid" as const, color: l.fill } : null, stroke: l.stroke ? { ...l.stroke } : null })), pts = L.flatMap((l) => l.sp.flat());
        return { own: { name: framesOf(D, sh)[f]?.name ?? `${f + 1}`, items, local: true, box: { x0: Math.min(...pts.map((p) => p[0])), y0: Math.min(...pts.map((p) => p[1])), x1: Math.max(...pts.map((p) => p[0])), y1: Math.max(...pts.map((p) => p[1])) } } }; });
      s = setSprites(s, id, () => ({ list, ...(sh.morph ? { morph: true } : {}) })); } }
  return applyRigs(s);
}
/** the skin the body is drawn in (the face takes over from it: a hand sheet has its own colours, so it cannot be read off the hands) */
const skinNow = (P: BodyParams): string | undefined => (typeof P.skin === "string" ? P.skin.slice(0, 7).toLowerCase() : undefined);
/** ➕ New character: a biped rig built from this body, at (x, y) (feet on y). */
export function addBodyChar(s: Scene, x: number, y: number, P: BodyParams, name = P.name || "Character"): { scene: Scene; id: Id } {
  const cid = uid("ch"), rig0: Rig = { bones: [], parts: [], view: 0, pose: {}, ...RIG_FLAGS }, b = buildNodes(P, cid, rig0, true);
  const rig: Rig = { ...rig0, bones: b.def.bones, parts: b.parts, order: orderOf(b) };
  const group: SceneNode = { id: cid, kind: "group", name, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, children: [], extra: { rig, bodyCreator: structuredClone(P), cmpSkin: skinNow(P) } as never };
  let sc = addNodes(s, [group]);
  const tops = b.nodes.filter((n) => n.parent === cid), byParent = new Map<Id, SceneNode[]>();
  for (const n of b.nodes) if (n.parent !== cid) { const l = byParent.get(n.parent!) ?? []; l.push(n); byParent.set(n.parent!, l); }
  sc = addNodes(sc, tops.map((n) => ({ ...n, children: [] }) as SceneNode), cid);
  for (const t of tops) sc = addNodes(sc, byParent.get(t.id) ?? [], t.id);
  sc = applyRigs(bendLimbs(sc, cid, b)); const f = fullFace(P); return { scene: finish(f ? putFace(sc, cid, f, spotOf(b.def)) : sc, cid, P, b), id: cid };
}

/** The body this character was made from (to edit it again), or null. */
export const bodyParamsOf = (s: Scene, charId: Id | null): BodyParams | null => (charId ? ((s.nodes[charId]?.extra as { bodyCreator?: BodyParams } | undefined)?.bodyCreator ?? null) : null);
const FC_HEAD_W = 33 * 1.9;      // the Face Creator's head width on a stick person (faceCreator/toScene.ts applyFace)
/** ✔ Apply: the character's body becomes this one (new bones per view, new parts). A Face Creator head is kept: it goes onto the new head
 *  bone, sized to the new head; without one the whole character is rebuilt (its own head too). Pose, keys, motion layers stay. */
export function applyBody(s: Scene, charId: Id, P: BodyParams): Scene {
  const ch = s.nodes[charId], rig0 = rigOf(ch); if (!ch || ch.kind !== "group" || !rig0) return s;
  // a face from this window, or one the Composer / Face Creator fitted to the body: made again for the new head; any other head is kept as it is
  const f = fullFace(P) ?? (hasPutFace(s, charId) ? faceOf(s, charId) : null), keep = f ? [] : ch.children.filter((c) => (s.nodes[c]?.extra as { faceCreator?: unknown } | undefined)?.faceCreator);
  const b = buildNodes(P, charId, { ...rig0, ...RIG_FLAGS }, !keep.length);
  const nodes: Record<Id, SceneNode> = { ...s.nodes };
  const drop = (id: Id) => { const q = nodes[id]; if (!q) return; if (q.kind === "group") q.children.forEach(drop); delete nodes[id]; };
  for (const c of ch.children) if (!keep.includes(c)) drop(c);
  for (const n of b.nodes) nodes[n.id] = n;
  const tops = b.nodes.filter((n) => n.parent === charId).map((n) => n.id);
  nodes[charId] = { ...ch, children: [...tops, ...keep], extra: { ...(ch.extra as object), bodyCreator: structuredClone(P), cmpSkin: skinNow(P) } as never } as SceneNode;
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
  const out = applyRigs(bendLimbs({ ...s, nodes }, charId, b)); return finish(f ? putFace(out, charId, f, spotOf(b.def)) : out, charId, P, b);
}
