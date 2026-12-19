// Max and Mia, the base characters (owner 2026-12-19: "make a character with body, hands, leg and face and make it workable with all the
// features from 2d to 3d motion"). Their art is made by tests/browser/mockchars/gen.py from ONE 3D model per character, so every view
// matches: src/data/chars/max.json / mia.json hold, per view (0, 45, 90, 135, 180), every part's colour shapes, the part order and the
// joints. Built here into a biped rig the app already knows:
//  - the skeleton's joints are the model's own joints in every view (no fitting, no guessing);
//  - body parts: a group per part, each shape with its drawing for every view (extra.views, as the stick person); arms / legs bend at the
//    elbow / knee (smooth binding); the hips are their own part on the hips bone, over the shirt's hem;
//  - the head: a 360 head (core/head360.ts, layout Full) - the skull + ears and the hair are sprite layers with one drawing per angle
//    (left turns = the right ones mirrored), the face features (eyes, irises, brows, blush, mouth) are layers drawn once from the front,
//    moved / squeezed / hidden per angle exactly where the model has them; expressions (core/faceSetup.ts) made on them (blink, look,
//    brows, mouth shapes - the lip-sync mouths are Ben's set, fitted to the mouth).
import type { Geom, Id, Scene, SceneNode, ShapeNode } from "../core/types";
import { addNodes, emptyScene, subtree, uid } from "../core/doc";
import { affApply, affInv, affMul, geomBox, worldAff, type Aff } from "../core/geom";
import { geomToPaths, parseD, toD } from "../core/paths";
import { SLOTS, applyRigs, bipedBones, poseBones, rigOf, setPartSkin, setRig, type Bone, type BoneRest, type Rig, type Slot, type Views } from "../core/rig";
import type { HPoint, HXf, Head360 } from "../core/head360";
import { bendPreset } from "../core/bend";
import { ensureFx } from "../core/faceSetup";
import { setMasked } from "../core/headLayers";
import { importCharacter } from "./character";
import { LAYERED_CHARACTER_SVG } from "../data/layeredCharacter";

interface Sh { n: string; d: string; f: string; s: string | null; r: number }
export interface BaseCharData {
  name: string; lw: number; parts: string[];
  views: Record<string, { parts: Record<string, Sh[]>; order: string[]; joints: Record<string, [number, number]> }>;
  head: { shell: Record<string, Sh[]>; hair: Record<string, Sh[]>; feats: Record<string, { shapes: Sh[]; at: Record<string, number[]> }> };
}
export type BaseCharId = "max" | "mia";
export const BASE_CHARS: { id: BaseCharId; name: string; tip: string }[] = [
  { id: "max", name: "Max", tip: "Max: every view drawn from one model (front, 3/4, side, 3/4 back, back), exact skeleton, bending arms and legs, 360 head with face expressions - ready for poses, 2D and 3D motion" },
  { id: "mia", name: "Mia", tip: "Mia: every view drawn from one model (front, 3/4, side, 3/4 back, back), exact skeleton, bending arms and legs, long hair, 360 head with face expressions - ready for poses, 2D and 3D motion" },
];
const cache = new Map<BaseCharId, BaseCharData>();
export async function loadBaseChar(which: BaseCharId): Promise<BaseCharData> {
  let d = cache.get(which);
  if (!d) { const m = which === "max" ? await import("../data/chars/max.json") : await import("../data/chars/mia.json"); d = ((m as { default?: unknown }).default ?? m) as BaseCharData; cache.set(which, d); }
  return d;
}

const IDENT: Aff = [1, 0, 0, 1, 0, 0], FLIPX: Aff = [-1, 0, 0, 1, 0, 0];
const isIdent = (m: Aff) => m.every((v, i) => Math.abs(v - IDENT[i]) < 1e-9);
const r2 = (v: number) => Math.round(v * 100) / 100;
// path data through a matrix (anchors + handles: exact for curves)
function xfD(d: string, m: Aff): string {
  if (isIdent(m)) return d;
  return toD(parseD(d).map((sp) => ({ closed: sp.closed, nodes: sp.nodes.map((n) => { const [x, y] = affApply(m, n.x, n.y); return { x: r2(x), y: r2(y), ix: r2(m[0] * n.ix + m[2] * n.iy), iy: r2(m[1] * n.ix + m[3] * n.iy), ox: r2(m[0] * n.ox + m[2] * n.oy), oy: r2(m[1] * n.ox + m[3] * n.oy) }; }) })));
}
const VW = ["0", "45", "90", "135", "180"] as const;
// the sprite elements of a 360-head layer: the 5 drawn angles, then the 3 left turns (45, 90, 135 mirrored); pad x of each
const EL: { v: (typeof VW)[number]; flip: boolean; hx: number[] }[] = [
  { v: "0", flip: false, hx: [0] }, { v: "45", flip: false, hx: [0.5] }, { v: "90", flip: false, hx: [1] }, { v: "135", flip: false, hx: [1.5] }, { v: "180", flip: false, hx: [2, -2] },
  { v: "45", flip: true, hx: [-0.5] }, { v: "90", flip: true, hx: [-1] }, { v: "135", flip: true, hx: [-1.5] },
];
const EL_NAME = ["Front", "3/4 right", "Right", "3/4 back right", "Back", "3/4 left", "Left", "3/4 back left"];
const boneOfPart = (p: string): string => (p === "body" ? "chest" : p === "hips" ? "hips" : p === "hair_back" ? "head" : (p.startsWith("arm_") ? "ua" : p.startsWith("hand_") ? "ha" : p.startsWith("leg_") ? "th" : "ft") + p.slice(-1));
// part names as an SVG has them (Ben's way): _L / _R = the side of the PICTURE seen from the front (the character's own right arm is arm_L)
const nodeName = (p: string) => p.replace(/_(L|R)$/, (_m, c: string) => "_" + (c === "L" ? "R" : "L"));

// the skeleton: the biped's bones (roles, limits) with every view's rest taken from the model's joints
function bonesOf(D: BaseCharData): Bone[] {
  const H = -D.views["0"].joints.top[1], seg: Record<string, [string, string]> = { hips: ["hips", "chest"], chest: ["chest", "neck"], neck: ["neck", "head"], head: ["head", "top"] };
  for (const S of ["L", "R"]) { seg["ua" + S] = ["shoulder_" + S, "elbow_" + S]; seg["fa" + S] = ["elbow_" + S, "wrist_" + S]; seg["ha" + S] = ["wrist_" + S, "hand_" + S]; seg["th" + S] = ["hip_" + S, "knee_" + S]; seg["sh" + S] = ["knee_" + S, "ankle_" + S]; seg["ft" + S] = ["ankle_" + S, "toe_" + S]; }
  return bipedBones(H).map((b) => {
    const sg = seg[b.id]; if (!sg) return b;
    const rest: Partial<Record<Slot, BoneRest>> = {}, J9 = D.views["90"].joints, footLen = Math.hypot(J9[sg[1]][0] - J9[sg[0]][0], J9[sg[1]][1] - J9[sg[0]][1]);
    for (const v of SLOTS) { const J = D.views[String(v)].joints, a = J[sg[0]], t = J[sg[1]];
      rest[v] = b.role === "foot" ? { x: a[0], y: a[1], ang: 0, len: footLen }      // the foot bone points forward (the biped's way); its drawing per view does the rest
        : { x: a[0], y: a[1], ang: (Math.atan2(t[1] - a[1], t[0] - a[0]) * 180) / Math.PI, len: Math.hypot(t[0] - a[0], t[1] - a[1]) }; }
    return { ...b, rest };
  });
}

// Ben's mouth drawings (Smile + the 12 lip-sync mouths), each as shapes about its own middle, 1 unit = the Smile's width
interface MouthEl { name: string; shapes: { d: string; fill: ShapeNode["fill"]; stroke: ShapeNode["stroke"] }[] }
let MOUTHS: MouthEl[] | null = null;
function benMouths(): MouthEl[] {
  if (MOUTHS) return MOUTHS;
  const r = importCharacter(emptyScene(), LAYERED_CHARACTER_SVG, "biped"), s = r.scene, out: MouthEl[] = [];
  const mouth = r.id ? subtree(s, r.id).map((q) => s.nodes[q]).find((n) => n?.kind === "group" && n.name === "mouth") : undefined;
  if (mouth && mouth.kind === "group") {
    const world = (el: Id) => subtree(s, el).map((q) => s.nodes[q]).filter((n): n is ShapeNode => n?.kind === "shape").map((n) => ({ n, d: xfD(toD(geomToPaths(n.geom)), worldAff(s, n)) }));
    const first = world(mouth.children[0]); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of first) { const b = geomBox({ type: "path", d: q.d }); x0 = Math.min(x0, b.x0); x1 = Math.max(x1, b.x1); y0 = Math.min(y0, b.y0); y1 = Math.max(y1, b.y1); }
    const k = 1 / Math.max(1e-6, x1 - x0), M: Aff = [k, 0, 0, k, (-(x0 + x1) / 2) * k, (-(y0 + y1) / 2) * k];
    for (const c of mouth.children) out.push({ name: s.nodes[c].name, shapes: world(c).map((q) => ({ d: xfD(q.d, M), fill: q.n.fill, stroke: q.n.stroke ? { ...q.n.stroke, width: q.n.stroke.width * k } : null })) });
  }
  return (MOUTHS = out);
}

export function addBaseChar(s: Scene, D: BaseCharData, x: number, y: number): { scene: Scene; id: Id } {
  const bones = bonesOf(D), cid = uid("ch");
  const rig: Rig = { bones, parts: [], view: 0, pose: {}, template: "biped", morph: "swap", autoTurn: false, endsFollow: true };
  const MV = new Map(VW.map((v) => [v, poseBones(rig, +v)])), M0 = MV.get("0")!;
  // a view's drawing (character space as that view shows it) in the part's own space (the part is placed by its bone, whose rest differs per view)
  const frame = (bone: string, v: (typeof VW)[number]): Aff => affMul(M0.get(bone)!, affInv(MV.get(v)!.get(bone)!));
  const kids = new Map<Id, SceneNode[]>(), add = (parent: Id, n: SceneNode) => { const l = kids.get(parent) ?? []; l.push(n); kids.set(parent, l); return n.id; };
  const T0 = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };
  const group = (parent: Id, name: string, visible = true): Id => add(parent, { id: uid("g"), kind: "group", name, parent, visible, locked: false, opacity: 1, depth: 1, t: { ...T0 }, children: [] });
  const paint = (q: { f: string; s: string | null }) => ({ fill: { type: "solid" as const, color: q.f }, stroke: q.s ? { color: q.s, width: D.lw } : null });
  const shape = (parent: Id, name: string, geom: Geom, p: Pick<ShapeNode, "fill" | "stroke">, views?: Views, visible = true): Id =>
    add(parent, { id: uid("p"), kind: "shape", name, parent, visible, locked: false, opacity: 1, depth: 1, t: { ...T0 }, geom, fill: p.fill, stroke: p.stroke, ...(views ? { extra: { views } as never } : {}) } as ShapeNode);
  const label = (n: string): string => { const m = /^(.*)#(\d+)$/.exec(n), base = m ? m[1] : n, k = m ? +m[2] : 0, t = k ? `${base} ${k + 1}` : base; return t.charAt(0).toUpperCase() + t.slice(1); };
  const partId = new Map<string, Id>();
  const bind = (key: string, node: Id, bone: string) => { partId.set(key, node); rig.parts.push({ node, bone, bind: affInv(M0.get(bone)!) }); };

  // ---- body parts: every shape with its drawing in every view
  for (const p of D.parts) {
    if (p === "hair_back") continue;
    const bone = boneOfPart(p), gid = group(cid, nodeName(p)), slots = new Map<string, { r: number; sh: Sh; views: Views }>();
    for (const v of VW) for (const q of D.views[v].parts[p] ?? []) {
      const e = slots.get(q.n) ?? { r: q.r, sh: q, views: Object.fromEntries(SLOTS.map((k) => [k, null])) as Views };
      (e.views as Record<string, Geom | null>)[v] = { type: "path", d: xfD(q.d, frame(bone, v)) }; slots.set(q.n, e);
    }
    for (const [n, e] of [...slots].sort((a, b) => a[1].r - b[1].r || (a[0] < b[0] ? -1 : 1))) { const g0 = e.views[0] ?? null; shape(gid, label(n), g0 ?? SLOTS.map((k) => e.views[k]).find((g) => g)!, paint(e.sh), e.views, !!g0); }
    bind(p, gid, bone);
  }

  // ---- the head: sprite layers (skull + ears, hair) and the face features
  const hid = group(cid, "head"), HF = (v: (typeof VW)[number], flip: boolean): Aff => (flip ? affMul(FLIPX, frame("head", v)) : frame("head", v));
  const sprite = (parent: Id, name: string, src: Record<string, Sh[]>, m: (v: (typeof VW)[number], flip: boolean) => Aff): Id => {
    const g = group(parent, name);
    EL.forEach((e, i) => { const el = group(g, EL_NAME[i], i === 0); for (const q of src[e.v] ?? []) shape(el, label(q.n), { type: "path", d: xfD(q.d, m(e.v, e.flip)) }, paint(q)); });
    return g;
  };
  const faceId = sprite(hid, "face", D.head.shell, HF), F = D.head.feats, featId = new Map<string, Id>();
  const feat = (name: string, sub?: Record<string, string>): void => {
    const f = F[name]; if (!f) return; const g = group(hid, name); featId.set(name, g);
    const keys = sub ? Object.keys(sub) : [], rank = (n: string): number => keys.findIndex((k) => n.startsWith(k));
    const list: Sh[] = sub ? [...f.shapes].sort((a: Sh, b: Sh) => rank(a.n) - rank(b.n)) : f.shapes;
    for (const sh of list) { const inner = sub ? sub[keys[rank(sh.n)]] : undefined; shape(inner ? group(g, inner) : g, label(sh.n), { type: "path", d: sh.d }, paint(sh)); }
  };
  feat("blush_l"); feat("blush_r");
  feat("eye_l", { "eye white": "white_l", lash: "lid_l" }); feat("eye_r", { "eye white": "white_r", lash: "lid_r" });
  feat("iris_l"); feat("iris_r");
  { // the mouth: the model's own (closed, at rest) + Ben's Smile and lip-sync mouths fitted to it
    const f = F.mouth, b = f?.at["0"];
    if (f && b) { const g = group(hid, "mouth"); featId.set("mouth", g);
      const n0 = group(g, "Neutral"); for (const q of f.shapes) shape(n0, label(q.n), { type: "path", d: q.d }, paint(q));
      const k = b[2] * 1.15, M: Aff = [k, 0, 0, k, b[0], b[1] + b[3] * 0.3];
      for (const el of benMouths()) { const e = group(g, el.name, false); el.shapes.forEach((q, i) => shape(e, `${el.name} ${i + 1}`, { type: "path", d: xfD(q.d, M) }, { fill: q.fill, stroke: q.stroke ? { ...q.stroke, width: q.stroke.width * k } : null })); } }
  }
  feat("brow_l"); feat("brow_r");
  const hairId = sprite(hid, "hair_front", D.head.hair, HF);
  bind("head", hid, "head");
  let hbId: Id | null = null;
  if (D.parts.includes("hair_back")) { hbId = sprite(cid, "hair_back", Object.fromEntries(VW.map((v) => [v, D.views[v].parts.hair_back ?? []])), HF); bind("hair_back", hbId, "head"); }

  // ---- the 360 head's points: which drawing each sprite layer shows, and where each feature is, at every angle
  const pts: Record<string, HPoint> = {}, twin = (n: string) => n.replace(/_(l|r)$/, (_m, c: string) => "_" + (c === "l" ? "r" : "l"));
  EL.forEach((e, i) => { for (const hx of e.hx) {
    const p: HPoint = { spr: { [faceId]: i, [hairId]: i, ...(hbId ? { [hbId]: i } : {}) } };
    if (e.v !== "0") { const xf: Record<Id, HXf> = {};
      for (const [name, id] of featId) {
        const own = F[name].at["0"], src = F[e.flip ? twin(name) : name], b0 = src.at["0"], b = src.at[e.v]; if (!own || !b0 || !b) continue;
        const [cx, cy] = affApply(HF(e.v, e.flip), b[0], b[1]), seen = b[4] > 0;
        xf[id] = seen ? { x: r2(cx - own[0]), y: r2(cy - own[1]), sx: r2(Math.max(0.24, b[2] / b0[2])), sy: r2(Math.max(0.6, b[3] / b0[3])) } : { x: r2(cx - own[0]), y: r2(cy - own[1]), sx: 0.3, h: 1 };
      }
      p.xf = xf; }
    pts[`${hx}:0`] = p; } });
  const h360: Head360 = { layout: "full", frame: hid, pts };

  // ---- the part order per view (back to front), as the model has it
  const order: Partial<Record<Slot, Id[]>> = {};
  for (const v of SLOTS) order[v] = D.views[String(v)].order.map((p) => partId.get(p)).filter((q): q is Id => !!q);
  const root: SceneNode = { id: cid, kind: "group", name: D.name, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, children: [], extra: { rig: { ...rig, order, h360 } } as never };
  let sc = addNodes(s, [root]);
  const fill = (parent: Id) => { const l = kids.get(parent); if (!l) return; sc = addNodes(sc, l, parent); for (const n of l) if (n.kind === "group") fill(n.id); };
  fill(cid);
  // arms / legs bend at the elbow / knee; the thigh's top stays with the hips (Ben's settings)
  for (const S of ["L", "R"]) {
    sc = setPartSkin(sc, cid, partId.get("arm_" + S)!, true, 0.5, ["ua" + S, "fa" + S]);
    sc = setPartSkin(sc, cid, partId.get("leg_" + S)!, true, 0.5, ["th" + S, "sh" + S]);
  }
  // a clear elbow / knee (the Elbow bend: a short zone round the joint), not a rubber curve; a shin pointing straight away hides behind the knee
  sc = setRig(sc, cid, (q) => ({ ...q, parts: q.parts.map((p) => (p.skin ? { ...p, skin: { ...p.skin, ...bendPreset("elbow", p.skin.bones) } } : p)) }));
  sc = ensureFx(applyRigs(sc), cid).scene;
  // the features end at the face's edge (a mouth / eye / blush at the far side of a turned head never sticks out of it)
  sc = setMasked(sc, cid, ["mouth", "blush_l", "blush_r", "eye_l", "eye_r", "brow_l", "brow_r"].map((n) => featId.get(n)).filter((q): q is Id => !!q), true, faceId);
  if (!rigOf(sc.nodes[cid])) throw new Error("base character: no rig");
  return { scene: applyRigs(sc), id: cid };
}
