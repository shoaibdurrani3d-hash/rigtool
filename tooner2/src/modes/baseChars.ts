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
import { setBoneHand, setBoneHandOpts } from "../core/spriteEls";
import { addToeBones } from "../core/toes";
import { importCharacter } from "./character";
import { LAYERED_CHARACTER_SVG } from "../data/layeredCharacter";

interface Sh { n: string; d: string; f: string; s: string | null; r: number }
// a colour region in every view: the same number of points in each (it morphs as the character turns); null = not seen from there
interface VSh { n: string; f: string; s: string | null; r: number; views: Record<string, string | null> }
export interface BaseCharData {
  name: string; lw: number; parts_list: string[]; parts: Record<string, VSh[]>;
  views: Record<string, { order: string[]; joints: Record<string, [number, number]> }>;
  head: { shell: VSh[]; hair: VSh[]; beard?: VSh[]; feats: Record<string, { shapes: Sh[]; at: Record<string, number[]> }> };      // beard: on the face, under the features (the mouth shows in it)
  boneHands?: boolean;      // false = keep the drawn hands (a base drawn to match a reference); bone hands stay one click away (Pose > Hands & feet)
}
export type BaseCharId = "max" | "mia" | "tall";
export const BASE_CHARS: { id: BaseCharId; name: string; tip: string }[] = [
  { id: "max", name: "Max", tip: "Max: every view drawn from one model (front, 3/4, side, 3/4 back, back), exact skeleton, bending arms and legs, 360 head with face expressions - ready for poses, 2D and 3D motion" },
  { id: "mia", name: "Mia", tip: "Mia: every view drawn from one model (front, 3/4, side, 3/4 back, back), exact skeleton, bending arms and legs, long hair, 360 head with face expressions - ready for poses, 2D and 3D motion" },
  { id: "tall", name: "Tall man", tip: "Tall man (Character System step 1): the first base made to match a reference sheet - long thin legs, rolled sleeves and cuffs, big hands, turned-out shoes, full beard; every view drawn from one model, exact skeleton, bending arms and legs, 360 head with face expressions" },
];
const cache = new Map<BaseCharId, BaseCharData>();
export async function loadBaseChar(which: BaseCharId): Promise<BaseCharData> {
  let d = cache.get(which);
  if (!d) { const m = which === "max" ? await import("../data/chars/max.json") : which === "tall" ? await import("../data/chars/tall.json") : await import("../data/chars/mia.json"); d = ((m as { default?: unknown }).default ?? m) as BaseCharData; cache.set(which, d); }
  return d;
}

const IDENT: Aff = [1, 0, 0, 1, 0, 0], FLIPX: Aff = [-1, 0, 0, 1, 0, 0];
// a drawing with all its points at its middle (the same number of points: it morphs to / from nothing)
function shrink(d: string): string {
  const sp = parseD(d); let sx = 0, sy = 0, n = 0; for (const q of sp) for (const v of q.nodes) { sx += v.x; sy += v.y; n++; }
  const cx = r2(sx / Math.max(1, n)), cy = r2(sy / Math.max(1, n));
  return toD(sp.map((q) => ({ closed: q.closed, nodes: q.nodes.map(() => ({ x: cx, y: cy, ix: 0, iy: 0, ox: 0, oy: 0 })) })));
}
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
  const rig: Rig = { bones, parts: [], view: 0, pose: {}, template: "biped", morph: "auto", autoTurn: false, endsFollow: true, headViews: true, footOver: true };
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

  // ---- every region with its drawing in every view (in the part's own space); a view that does not see it: the nearest view's drawing
  // shrunk to its middle (the same points), so it shrinks away / grows in place as the character turns instead of popping
  const viewShapes = (parent: Id, list: VSh[], bone: string) => {
    for (const q of list) {
      const own = Object.fromEntries(VW.map((v) => [v, q.views[v] ? xfD(q.views[v]!, frame(bone, v)) : null])) as Record<string, string | null>;
      const views = {} as Record<string, Geom>;
      VW.forEach((v, k) => {
        let d = own[v];
        if (!d) { const near = [...VW].map((w, m) => [w, Math.abs(m - k)] as const).filter(([w]) => own[w]).sort((a, b) => a[1] - b[1])[0]?.[0]; if (near) d = shrink(own[near]!); }
        if (d) views[v] = { type: "path", d };
      });
      shape(parent, label(q.n), views["0"], paint(q), views as unknown as Views);
    }
  };
  for (const p of D.parts_list) {
    if (p === "hair_back") continue;
    const bone = boneOfPart(p), gid = group(cid, nodeName(p)); viewShapes(gid, D.parts[p] ?? [], bone); bind(p, gid, bone);
  }

  // ---- the head: skull + ears + shade and the hair drawn in every view (they follow the head's own turn: rig.headViews), the face features
  const hid = group(cid, "head"), HF = (v: (typeof VW)[number], flip: boolean): Aff => (flip ? affMul(FLIPX, frame("head", v)) : frame("head", v));
  // the hair cap behind the face (no back hair drawn): the skull under the hair, so a lifted hairline (looking up) shows hair, not the
  // background - CTA's 360 heads keep a back-hair layer behind the face for the same reason
  if (!D.parts.hair_back) viewShapes(group(hid, "hair_cap"), D.head.hair, "head");
  const faceId = group(hid, "face"); viewShapes(faceId, D.head.shell, "head");
  if (D.head.beard?.length) viewShapes(group(hid, "beard"), D.head.beard, "head");      // over the face skin, under the eyes / mouth
  const F = D.head.feats, featId = new Map<string, Id>();
  const feat = (name: string, sub?: Record<string, string>): void => {
    const f = F[name]; if (!f) return; const g = group(hid, name); featId.set(name, g);
    const keys = sub ? Object.keys(sub) : [], rank = (n: string): number => keys.findIndex((k) => n.startsWith(k));
    const list: Sh[] = sub ? [...f.shapes].sort((a: Sh, b: Sh) => rank(a.n) - rank(b.n)) : f.shapes;
    for (const sh of list) { const inner = sub ? sub[keys[rank(sh.n)]] : undefined; shape(inner ? group(g, inner) : g, label(sh.n), { type: "path", d: sh.d }, paint(sh)); }
  };
  feat("blush_l"); feat("blush_r");
  feat("eye_l", { "eye white": "white_l", lash: "lid_l" }); feat("eye_r", { "eye white": "white_r", lash: "lid_r" });
  // the picture eyes (Cry, Dizzy, Heart, Star): our own drawings in a hidden group inside each eye, shown by the expression (faceSetup:
  // the eye's own drawing shrinks away, one of these shows; Cry keeps the eye and adds the tear)
  for (const sd of ["l", "r"] as const) {
    const eg = featId.get("eye_" + sd), wh = F["eye_" + sd]?.shapes.filter((q: Sh) => q.n.startsWith("eye white")) ?? []; if (!eg || !wh.length) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of wh) { const b = geomBox({ type: "path", d: q.d }); x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = Math.max(x1 - x0, y1 - y0) / 2, f2 = (v: number) => +v.toFixed(2), P = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? "L" : "M"} ${f2(cx + x * r)} ${f2(cy + y * r)}`).join(" ") + " Z";
    const fx = group(eg, "fx_" + sd), ink = { color: "#2a1a14", width: Math.max(0.6, r * 0.12) };
    shape(fx, "Heart", { type: "path", d: `M ${f2(cx)} ${f2(cy + 0.85 * r)} C ${f2(cx - 1.25 * r)} ${f2(cy)} ${f2(cx - 0.75 * r)} ${f2(cy - 0.95 * r)} ${f2(cx)} ${f2(cy - 0.35 * r)} C ${f2(cx + 0.75 * r)} ${f2(cy - 0.95 * r)} ${f2(cx + 1.25 * r)} ${f2(cy)} ${f2(cx)} ${f2(cy + 0.85 * r)} Z` }, { fill: { type: "solid", color: "#e8406a" }, stroke: ink }, undefined, false);
    shape(fx, "Star", { type: "path", d: P(Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, k = i % 2 ? 0.42 : 1; return [Math.cos(a) * k, Math.sin(a) * k] as [number, number]; })) }, { fill: { type: "solid", color: "#ffd23f" }, stroke: ink }, undefined, false);
    const sp: string[] = []; for (let i = 0; i <= 40; i++) { const t = i / 40, a = t * Math.PI * 5 * (sd === "l" ? 1 : -1), k = 0.08 + 0.85 * t; sp.push(`${i ? "L" : "M"} ${f2(cx + Math.cos(a) * k * r)} ${f2(cy + Math.sin(a) * k * r)}`); }
    shape(fx, "Dizzy", { type: "path", d: sp.join(" ") }, { fill: null, stroke: { ...ink, width: Math.max(0.6, r * 0.16) } }, undefined, false);
    const tx = cx + (sd === "l" ? -0.35 : 0.35) * r, ty = cy + 1.05 * r;
    shape(fx, "Tear", { type: "path", d: `M ${f2(tx)} ${f2(ty - 0.45 * r)} C ${f2(tx + 0.3 * r)} ${f2(ty)} ${f2(tx + 0.32 * r)} ${f2(ty + 0.42 * r)} ${f2(tx)} ${f2(ty + 0.42 * r)} C ${f2(tx - 0.32 * r)} ${f2(ty + 0.42 * r)} ${f2(tx - 0.3 * r)} ${f2(ty)} ${f2(tx)} ${f2(ty - 0.45 * r)} Z` }, { fill: { type: "solid", color: "#7cc8ff" }, stroke: { color: "#3a7fc0", width: Math.max(0.5, r * 0.08) } }, undefined, false);
  }
  feat("iris_l"); feat("iris_r");
  { // the mouth: the model's own (closed, at rest) + Ben's Smile and lip-sync mouths fitted to it
    const f = F.mouth, b = f?.at["0"];
    if (f && b) { const g = group(hid, "mouth"); featId.set("mouth", g);
      const n0 = group(g, "Neutral"); for (const q of f.shapes) shape(n0, label(q.n), { type: "path", d: q.d }, paint(q));
      const k = b[2] * 1.15, M: Aff = [k, 0, 0, k, b[0], b[1] + b[3] * 0.3];
      for (const el of benMouths()) { const e = group(g, el.name, false); el.shapes.forEach((q, i) => shape(e, `${el.name} ${i + 1}`, { type: "path", d: xfD(q.d, M) }, { fill: q.fill, stroke: q.stroke ? { ...q.stroke, width: q.stroke.width * k } : null })); } }
  }
  feat("brow_l"); feat("brow_r");
  const hairF = group(hid, "hair_front"); viewShapes(hairF, D.head.hair, "head");
  bind("head", hid, "head");
  if (D.parts.hair_back) { const hb = group(cid, "hair_back"); viewShapes(hb, D.parts.hair_back, "head"); bind("hair_back", hb, "head"); }

  // ---- the 360 head's points: which drawing each sprite layer shows, and where each feature is, at every angle
  const pts: Record<string, HPoint> = {}, twin = (n: string) => n.replace(/_(l|r)$/, (_m, c: string) => "_" + (c === "l" ? "r" : "l"));
  EL.forEach((e, i) => { for (const hx of e.hx) {
    const p: HPoint = {};
    if (e.v !== "0") { const xf: Record<Id, HXf> = {};
      for (const [name, id] of featId) {
        const own = F[name].at["0"], src = F[e.flip ? twin(name) : name], b0 = src.at["0"], b = src.at[e.v]; if (!own || !b0 || !b) continue;
        const [cx, cy] = affApply(HF(e.v, e.flip), b[0], b[1]), seen = b[4] > 0;
        xf[id] = seen ? { x: r2(cx - own[0]), y: r2(cy - own[1]), sx: r2(Math.max(0.24, b[2] / b0[2])), sy: r2(Math.max(0.6, b[3] / b0[3])) } : { x: r2(cx - own[0]), y: r2(cy - own[1]), sx: 0.3, h: 1 };
      }
      p.xf = xf; }
    pts[`${hx}:0`] = p; } });
  // (owner 2026-12-20, CTA's 9 / 25 angle points: up, down and the corners) looking up / down: every feature at every turn sits on the head's
  // ball and turns with it round the ear-to-ear axis - it slides, flattens toward the edge and hides past it; the front hair goes along
  // (down: it covers more forehead, up: it shows more). 25 deg at Up / Down, half at the half points. The ball: the head shell + hair at
  // the front view (eyes on its middle line, as drawn).
  { const nums = (vs: VSh[]) => vs.flatMap((q) => (q.views["0"] ? (q.views["0"].match(/-?\d+\.?\d*/g) ?? []).map(Number) : []));
    const all = nums([...D.head.shell, ...D.head.hair]), X = all.filter((_, i) => i % 2 === 0), Y = all.filter((_, i) => i % 2 === 1);
    const Cx = (Math.min(...X) + Math.max(...X)) / 2, Cy = (Math.min(...Y) + Math.max(...Y)) / 2, Rx = (Math.max(...X) - Math.min(...X)) / 2, Ry = (Math.max(...Y) - Math.min(...Y)) / 2;
    const hb = (() => { const n = nums(D.head.hair), hx = n.filter((_, i) => i % 2 === 0), hy = n.filter((_, i) => i % 2 === 1); return [(Math.min(...hx) + Math.max(...hx)) / 2, Math.min(...hy), Math.max(...hy)] as [number, number, number]; })();      // the front hair: middle x, top, hairline
    // a point (x, y) on the ball, facing the camera by fz (1 front, 0 edge, -1 back), turned by th (rad, + = up): its new y, its height factor, hidden
    const tilt = (x: number, y: number, fz: number, th: number): [number, number, boolean] => {
      const nx = Math.max(-1, Math.min(1, (x - Cx) / Rx)), ny = Math.max(-1, Math.min(1, (y - Cy) / Ry)), r = Math.sqrt(Math.max(1e-6, 1 - nx * nx)), nz = Math.sign(fz || 1) * Math.sqrt(Math.max(0, r * r - ny * ny)) * Math.max(0.05, Math.abs(fz));
      const a = Math.atan2(ny, nz), a2 = a - th, rr = Math.hypot(ny, nz);
      return [Cy + Math.sin(a2) * rr * Ry, Math.abs(Math.cos(a)) > 0.05 ? Math.max(0.25, Math.min(1.6, Math.cos(a2) / Math.cos(a))) : 1, Math.cos(a2) < 0.17];
    };
    const xs = Object.keys(pts).map((k) => +k.split(":")[0]);
    for (const hx of xs) for (const hy of [1, 0.5, -0.5, -1]) {
      const base = pts[`${hx}:0`] ?? {}, th = (hy * 25 * Math.PI) / 180, fz = Math.cos((hx * Math.PI) / 2), xf: Record<Id, HXf> = {};
      for (const [name, id] of featId) {
        const own = F[name].at["0"]; if (!own) continue; const o = base.xf?.[id] ?? {}, x = own[0] + (o.x ?? 0), y = own[1] + (o.y ?? 0);
        if (o.h) { xf[id] = { ...o }; continue; }
        const [y2, k, hide] = tilt(x, y, fz, th);
        xf[id] = { x: r2(x - own[0]), y: r2(y2 - own[1]), sx: r2(o.sx ?? 1), sy: r2(Math.max(0.2, (o.sy ?? 1) * k)), ...(hide ? { h: 1 } : {}) };
      }
      // the front hair keeps its top (it covers the crown at every angle); only its hairline moves with the ball, and only on the face side
      // (seen from the side / back the hair is the back hair: it stays)
      if (fz > 0.05) { const [y2] = tilt(hb[0], hb[2], fz, th), H = hb[2] - hb[1], d = (y2 - hb[2]) * fz, sy = Math.max(0.7, Math.min(1.4, (H + d) / H)); xf[hairF] = { y: r2(d / 2), sy: r2(sy) }; }
      else xf[hairF] = { y: 0, sy: 1 };      // set (not left out): a point without it would take the face side's move along its row
      pts[`${hx}:${hy}`] = { xf };
    } }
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
  // hands with fingers (bone hands: gestures, Hand Pose Editor, finger keys), in the character's own skin colour; toe bones (Toe Roll)
  if (D.boneHands !== false) { const sk = D.parts.hand_L?.[0]?.f ?? "#eebd97", dk = (c: string, k: number) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("");
    for (const pt of rigOf(sc.nodes[cid])!.parts.filter((q) => /^ha/.test(q.bone))) { sc = setBoneHand(sc, cid, pt.node, true); sc = setBoneHandOpts(sc, cid, pt.node, { size: 1.9, col: [sk, dk(sk, 0.72), sk] }); } }
  sc = addToeBones(applyRigs(sc), cid);
  sc = ensureFx(applyRigs(sc), cid).scene;
  // the features end at the face's edge (a mouth / eye / blush at the far side of a turned head never sticks out of it)
  sc = setMasked(sc, cid, ["mouth", "blush_l", "blush_r", "eye_l", "eye_r", "brow_l", "brow_r"].map((n) => featId.get(n)).filter((q): q is Id => !!q), true, faceId);
  if (!rigOf(sc.nodes[cid])) throw new Error("base character: no rig");
  return { scene: applyRigs(sc), id: cid };
}
