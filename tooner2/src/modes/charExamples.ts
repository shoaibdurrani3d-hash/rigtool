// Character examples (owner, 2026-12-02: "provide complete examples of how every feature works"): each opens in a NEW tab, plays on the
// timeline and has a note on the canvas saying what to watch and which control does it.
import type { Doc, GroupNode, Id, Scene, SceneNode, ShapeNode } from "../core/types";
import { addNodes, emptyScene, makeShape, newDoc, subtree } from "../core/doc";
import { addStickPerson } from "../core/stickPerson";
import { applyPose, newAnim, setKey } from "../core/anim";
import { applyRigs, poseBones, rigOf, setPartSkin, setRig, twoAngles, viewSide, withPins, lockPoint, type Rig } from "../core/rig";
import * as RK from "../core/rigKeys";
import * as SE from "../core/spriteEls";
import { BH_GESTURES } from "../core/boneHand";
import * as LK from "../core/layerKeys";
import { groundAt } from "../core/stage";
import { applyLibAnim, type MotionLib } from "../core/motionLib";
import { addProp } from "../core/props";
import { AGES, addDrawnState, addFace, addFaceTo, autoBlink, faceOf, lipSync, setFace } from "../core/face";
import { affApply, worldAff } from "../core/geom";
import LIB from "../data/stickrigLib.json";
import { applyWorldTemplate } from "../world/templates";
import { importCharacter, rigSelection } from "./character";
import { attachTo, autoAttachByNames } from "../core/charImport";
import { SAMPLE_CHARACTER_SVG } from "../data/sampleCharacter";
import { LAYERED_CHARACTER_SVG } from "../data/layeredCharacter";
import { attachRest } from "../core/charImport";
import { autoFitPerson } from "../ui/charEditor";
import { quickSetup, setHeadTurn } from "../core/head360Edit";
import { addQuickFaceChar } from "./quickFace";
import { QUICK_DEFAULT } from "../core/head360";
import * as FK from "../core/faceKeys";
import * as LP from "../core/lips";
import * as FC from "../core/faceClips";
import * as FL from "../core/fclipLib";
import * as VG from "../core/voiceGen";
import * as M3 from "../core/motion3d";
import * as MC from "../core/motionClips";
import * as MCO from "../core/motionClipOps";
import * as MM from "../core/myMotions";
import { toLib3D } from "../core/lib3d";
import { svgPartGroups } from "../core/charImport";
import { groupNodes } from "../core/doc";
import { makeBoneChar } from "../core/boneChar";
import { PILOT_DEFAULT, PUPPET_DEFAULT } from "../core/pilot";
import { pilotPath } from "../core/pilotRun";
import { ELASTIC, PROP_MOTIONS } from "../core/objAnims";
import { takeToPath } from "../core/takePath";
import { addGenerator, defaultSpec } from "../gen/generate";
import { quickScene } from "../gen/quick";
import { SCENE_DEFAULT, sceneTake, type SIn } from "../core/scenePilot";
import { SPRING_SAMPLES, addSpringSample } from "../core/springSamples";
import { humanBones } from "../core/fbHuman";
import { bakeFbClip } from "../core/fbMotion";
import * as A3 from "../core/angle360Edit";
import { benSetup } from "../core/benSetup";
import { pointName as A3pointName } from "../core/angle360";
import { libPoseRig } from "../core/motionLib";
import { geomBox } from "../core/geom";
import { geomToPaths, mapPaths, toD } from "../core/paths";
import { fullBodySkeleton, stickmanSkeleton } from "../core/skelVariants";
import { addToeBones } from "../core/toes";
import { setSpr } from "../core/head360Edit";
import { ensureFx, propOf } from "../core/faceSetup";
import { setMasked } from "../core/headLayers";

const PAPER = "#ece6d8";
function base(): Scene { const s = emptyScene(); return { ...s, frame: { ...s.frame, bg: PAPER }, anim: newAnim() }; }
function note(s: Scene, text: string, dark = false): Scene {
  const n = makeShape({ type: "text", text, size: 26, align: "left", lead: 1.25 }, 60, s.frame.h - 140, dark ? "#ffffff" : "#23232b", "Note") as ShapeNode;      // at the bottom (the tool hint covers the top left)
  return addNodes(s, [{ ...n, depth: 0, stroke: dark ? { color: "#1b2233", width: 5 } : null }]);
}
const keys = (s: Scene, id: Id, prop: string, kv: [number, number][]) => kv.reduce((q, [f, v]) => setKey(q, id, prop, f, v), s);
const frames = (s: Scene, n: number): Scene => ({ ...s, anim: { ...s.anim!, frames: n } });
const by = (s: Scene, ch: Id, nm: string) => Object.values(s.nodes).find((n) => n.parent === ch && n.name === nm)!.id;

// A1 speed test: one filled limb shape over two bones (upper + lower) in place of the two stick lines, skinned (bends round the joint)
function skinLimb(s: Scene, ch: Id, a: string, b: string, w: [number, number, number], fill: string): Scene {
  const r = rigOf(s.nodes[ch])!, M = poseBones({ ...r, pose: {} } as Rig, 0), A = M.get(a)!, B = M.get(b)!, la = r.bones.find((x) => x.id === a)!.rest[0]!.len, lb = r.bones.find((x) => x.id === b)!.rest[0]!.len;
  const P = [[A[4], A[5]], affApply(A, la, 0), affApply(B, lb, 0)];
  const nrm = (i: number) => { const p = P[Math.max(0, i - 1)], q = P[Math.min(2, i + 1)], dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy) || 1; return [-dy / L, dx / L]; };
  const side = (k: number) => P.map((p, i) => { const n = nrm(i); return `${(p[0] + n[0] * w[i] * k).toFixed(1)} ${(p[1] + n[1] * w[i] * k).toFixed(1)}`; });
  const L = side(1), R = side(-1).reverse(), id = `${ch}-${a}${b}`;
  const old = new Set(r.parts.filter((q) => (q.bone === a || q.bone === b) && s.nodes[q.node]?.name.match(/^(Upper arm|Forearm|Thigh|Shin)/)).map((q) => q.node));
  const n: ShapeNode = { id, kind: "shape", name: `Limb ${a}`, parent: ch, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 },
    geom: { type: "path", d: `M ${L.join(" L ")} L ${R.join(" L ")} Z` }, fill: { type: "solid", color: fill }, stroke: { color: "#1c1c24", width: 3 } };
  const g = s.nodes[ch] as SceneNode & { children: Id[] }, nodes = { ...s.nodes, [id]: n, [ch]: { ...g, children: [id, ...g.children.filter((c) => !old.has(c))] } as SceneNode };
  for (const o of old) delete nodes[o];
  let out = setRig({ ...s, nodes }, ch, (q) => ({ ...q, parts: [...q.parts.filter((x) => !old.has(x.node)), { node: id, bone: a, bind: invA(A) }] }));
  out = setPartSkin(out, ch, id, true, 0.5, [a, b]);
  return out;
}
const invA = (m: number[]): [number, number, number, number, number, number] => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
// a speed-test walker: limbs skinned over two bones, a looping 48-frame march (o = frames later)
function walker(s: Scene, x: number, y: number, H: number, name: string, col: string[], o: number): { scene: Scene; id: Id } {
  const a = addStickPerson(s, x, y, H, name); s = a.scene; const id = a.id, k = H / 440;
  for (const sd of ["R", "L"]) { s = skinLimb(s, id, `ua${sd}`, `fa${sd}`, [13 * k, 11 * k, 9 * k], col[0]); s = skinLimb(s, id, `th${sd}`, `sh${sd}`, [17 * k, 14 * k, 11 * k], col[1]); }
  // arms swing out and the elbows bend, legs lift with the knees bending
  const wave = (amp: number, ph: number, base0 = 0) => Array.from({ length: 7 }, (_, j) => [j * 8, base0 + amp * Math.sin(((j * 8 + o) / 48) * Math.PI * 2 + ph)] as [number, number]);
  s = keys(s, id, "rig.r.uaR", wave(35, 0)); s = keys(s, id, "rig.r.faR", wave(40, 0.6, -45));
  s = keys(s, id, "rig.r.uaL", wave(35, Math.PI)); s = keys(s, id, "rig.r.faL", wave(40, Math.PI + 0.6, 45));
  s = keys(s, id, "rig.r.thR", wave(10, 0)); s = keys(s, id, "rig.r.shR", wave(30, Math.PI + 0.8, 25));
  s = keys(s, id, "rig.r.thL", wave(10, 0)); s = keys(s, id, "rig.r.shL", wave(30, 0.8, -25));
  return { scene: s, id };
}
// n swaying plants in a row at ground y (behind everything already there)
function plantsRow(s: Scene, n: number, x0: number, y: number, dx: number, tag = "plant"): Scene {
  const plants: ShapeNode[] = [];
  for (let i = 0; i < n; i++) {
    const h = 90 + ((i * 37) % 80), x = x0 + i * dx + ((i * 13) % 20), w = 14 + (i % 3) * 4;
    plants.push({ id: `${tag}${i}`, kind: "shape", name: `Plant ${i + 1}`, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 },
      geom: { type: "path", d: `M ${-w} 0 C ${-w} ${-h * 0.5} ${-w * 0.3} ${-h * 0.8} 0 ${-h} C ${w * 0.3} ${-h * 0.8} ${w} ${-h * 0.5} ${w} 0 Z` }, fill: { type: "solid", color: i % 2 ? "#5aa04a" : "#3f8a4f" }, stroke: { color: "#1c1c24", width: 2 },
      motion: [{ type: "sway" as const, strength: 0.9, stiffness: 0.4, flutter: 0.5, root: 0, h }] } as ShapeNode);
  }
  s = addNodes(s, plants); const ids = new Set(plants.map((q) => q.id));
  return { ...s, root: [...plants.map((q) => q.id), ...s.root.filter((r) => !ids.has(r))] };
}
// F1-F3 demo character (owner 2026-12-12 "use better art"): the base character with its head as named face layers; a feature's elements
// other than its first are hidden (one drawing shows: the smile, the front nose)
export function addLayeredCharacter(s: Scene, opt: { raw?: boolean } = {}): { scene: Scene; id: Id } {      // raw = without Ben's 360 setup (core/benSetup.ts)
  const r = importCharacter(s, LAYERED_CHARACTER_SVG, "biped"), id = r.id!; let out = attachRest(autoFitPerson(r.scene, id), id).scene;
  const nodes = { ...out.nodes }, mine = subtree(out, id).map((q) => nodes[q]).filter(Boolean);      // (its own layers: a scene may hold two of them, F8 example 21)
  for (const nm of ["mouth", "nose"]) { const g = mine.find((n) => n.name === nm && n.kind === "group"); if (g && g.kind === "group") g.children.slice(1).forEach((c) => { nodes[c] = { ...nodes[c], visible: false }; }); }
  // the brows over the front hair (as cartoon heads draw them): raised, they slid under his fringe and could not be seen
  const brows = mine.filter((n) => /^brow_[lr]$/.test(n.name ?? "")), hf = mine.find((n) => n.name === "hair_front"), hd = hf?.parent ? nodes[hf.parent] : undefined;
  if (hf && hd?.kind === "group" && brows.length && brows.every((b) => b.parent === hd.id)) { const rest = hd.children.filter((c) => !brows.some((b) => b.id === c)), at = rest.indexOf(hf.id) + 1; nodes[hd.id] = { ...hd, children: [...rest.slice(0, at), ...brows.map((b) => b.id), ...rest.slice(at)] }; }
  out = { ...out, nodes };
  return { scene: opt.raw ? out : benSetup(head360(out, id), id), id };      // Ben: his 360 head (turns the face in every view) + his 360 setup
}
// the 360 head (Quick setup, a side nose at Left / Right, cheeks masked at the face's edge)
function head360(s0: Scene, id: Id): Scene {
  const { scene: s, covers } = backCovers(s0, id);
  let out = quickSetup(s, id, { ...QUICK_DEFAULT, r: 85, l: 85 });      /* a full turn = the profile: the 3D view turns the face up to the side view */
  if (covers) {      // the back of the head comes round as it turns: the far side's cover slides onto the face (clipped by it)
    out = setMasked(out, id, [covers.l, covers.r], true);
    out = setRig(out, id, (r) => { const h = r.h360!;
      let pts = { ...h.pts }; const put = (k: string, lay: Id, x: number) => { pts = { ...pts, [k]: { ...(pts[k] ?? {}), xf: { ...(pts[k]?.xf ?? {}), [lay]: { x } } } }; };
      put("0:0", covers.l, 0); put("0:0", covers.r, 0); put("1:0", covers.l, covers.dx); put("1:0", covers.r, 0); put("-1:0", covers.r, -covers.dx); put("-1:0", covers.l, 0);      /* only the far side's cover moves */
      put("1.5:0", covers.l, 0.97 * covers.back); put("1.5:0", covers.r, 0); put("-1.5:0", covers.r, -0.97 * covers.back); put("-1.5:0", covers.l, 0);      /* 3/4 back: a sliver of cheek */
      put("2:0", covers.l, covers.back); put("2:0", covers.r, 0); put("-2:0", covers.r, -covers.back); put("-2:0", covers.l, 0);      /* from behind: the whole face is the back of the head */
      for (const k of ["1.5:0", "2:0", "-1.5:0", "-2:0"]) for (const hf of covers.hairF) pts = { ...pts, [k]: { ...(pts[k] ?? {}), xf: { ...(pts[k]?.xf ?? {}), [hf]: { h: 1 } } } };      /* the fringe is on the far side */
      // FFD on the face at the side (owner: Ben's own face, turned + FFD): the chin a little forward, the jaw line up toward the ear,
      // mirrored for the other side; from behind the face is the plain outline again (under the hair)
      { const F: number[] = JSON.parse("[0,0,0,0,0,0,-0.03,0, 0,0,0,0,0,0,0.04,0, 0.08,0,0.02,0,0,0,0.07,0, 0.26,-0.26,0.13,-0.1,0.08,0.01,0.12,0.02]");
        const mir = (d: number[]) => { const o = new Array(32).fill(0); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { o[2 * (j * 4 + (3 - i))] = -d[2 * (j * 4 + i)]; o[2 * (j * 4 + (3 - i)) + 1] = d[2 * (j * 4 + i) + 1]; } return o; };
        const putDv = (k: string, d: number[]) => { pts = { ...pts, [k]: { ...(pts[k] ?? {}), dv: { ...(pts[k]?.dv ?? {}), [covers.face]: d } } }; };
        putDv("1:0", F); putDv("-1:0", mir(F)); putDv("2:0", new Array(32).fill(0)); putDv("-2:0", new Array(32).fill(0)); }
      // the covers a little taller than the face (no skin wedge left under the fringe at the side); the side nose a bit bigger and out
      for (const k of ["1:0", "-1:0", "1.5:0", "-1.5:0", "2:0", "-2:0"]) for (const c of [covers.l, covers.r]) { const o = pts[k]?.xf?.[c]; if (o) pts = { ...pts, [k]: { ...pts[k], xf: { ...pts[k].xf, [c]: { ...o, sy: 1.25 } } } }; }
      for (const [k, sg] of [["1:0", 1], ["-1:0", -1]] as const) { const o = pts[k]?.xf?.[covers.nose] ?? {}; pts = { ...pts, [k]: { ...(pts[k] ?? {}), xf: { ...(pts[k]?.xf ?? {}), [covers.nose]: { ...o, x: (o.x ?? 0) + sg * 0.06 * covers.W, sx: 1.5, sy: 1.2 } } } }; }
      // ears: the near one comes over the face from the profile on (it sits on the side of the head); from behind both are back at the sides
      const head = out.nodes[covers.head] as SceneNode & { children: Id[] }, ex = (q: Id) => { let x0 = Infinity, x1 = -Infinity; for (const k of subtree(out, q)) { const n = out.nodes[k]; if (n?.kind === "shape") for (const p of geomToPaths(n.geom)) for (const v of p.nodes) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); } } return (x0 + x1) / 2; };
      const ears = covers.ears.slice().sort((a, b) => ex(a) - ex(b));      /* [the one on the left, the one on the right] */
      const order = (k: string, up: Id[]) => { const base = pts[k]?.order?.[head.id] ?? head.children, top = Math.max(...[covers.l, covers.r].map((c) => base.indexOf(c))), rest = base.filter((q) => !up.includes(q)), at = rest.indexOf(base[top]) + 1;
        pts = { ...pts, [k]: { ...(pts[k] ?? {}), order: { ...(pts[k]?.order ?? {}), [head.id]: [...rest.slice(0, at), ...up, ...rest.slice(at)] } } }; };
      if (ears.length === 2) { for (const k of ["1:0", "1.5:0"]) order(k, [ears[0]]); for (const k of ["-1:0", "-1.5:0"]) order(k, [ears[1]]); order("2:0", ears); order("-2:0", ears);
        const dx = ex(ears[1]) - ex(ears[0]);      /* seen from behind the two ears have changed sides */
        for (const k of ["2:0", "-2:0"]) ears.forEach((e, i) => { pts = { ...pts, [k]: { ...(pts[k] ?? {}), xf: { ...(pts[k]?.xf ?? {}), [e]: { x: i ? -dx : dx } } } }; }); }
      return { ...r, h360: { ...h, layout: "full", pts } }; });
  }
  const own = subtree(out, id).map((q) => out.nodes[q]).filter(Boolean), nose = own.find((n) => n.name === "nose")!.id;
  out = setSpr(setSpr(out, id, "1:0", nose, 1), id, "-1:0", nose, 2);      // the side nose pointing the way the head turns
  const cheeks = ["blush_l", "blush_r"].map((nm) => own.find((n) => n.name === nm)?.id).filter((q): q is Id => !!q);
  out = setMasked(out, id, cheeks, true);      // the cheeks vanish at the face's edge like the eyes
  return setHeadTurn(out, id, 0, 0);
}
// two hair-coloured copies of the face just above it, one off each side (clipped by the face they do not show from the front); at the
// profile one has slid over the back half of the face - the hair of the back of the head seen from the side
function backCovers(s: Scene, id: Id): { scene: Scene; covers: { l: Id; r: Id; dx: number; back: number; head: Id; ears: Id[]; hairF: Id[]; face: Id; nose: Id; W: number } | null } {
  const own = subtree(s, id).map((q) => s.nodes[q]).filter(Boolean), face = own.find((n) => n.name === "face" && n.kind === "group"), hb = own.find((n) => n.name === "hair_back" && n.kind === "group");
  if (!face || face.kind !== "group" || !hb || hb.kind !== "group" || !face.parent) return { scene: s, covers: null };
  const fs = s.nodes[face.children[0]], hs = s.nodes[hb.children[0]], head = s.nodes[face.parent];
  if (!fs || fs.kind !== "shape" || !hs || hs.kind !== "shape" || !head || head.kind !== "group") return { scene: s, covers: null };
  let x0 = Infinity, x1 = -Infinity; for (const p of geomToPaths(fs.geom)) for (const v of p.nodes) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); }
  const W = (x1 - x0) / 2, nodes = { ...s.nodes }, kids = [...head.children], ids: Id[] = [];
  for (const [side, sx] of [["l", -1], ["r", 1]] as const) {
    const gid = face.id + "_cover_" + side, sid = gid + "_s"; ids.push(gid);
    nodes[sid] = { ...fs, id: sid, name: "Back cover " + side.toUpperCase(), parent: gid, fill: hs.fill, stroke: undefined, extra: undefined } as never;
    nodes[gid] = { ...face, id: gid, name: "back_cover_" + side, parent: head.id, children: [sid], t: { ...face.t, x: face.t.x + sx * 2.6 * W }, extra: { h3only: 1 } } as never;      /* only while the 360 head draws the turn */
  }
  kids.splice(kids.indexOf(face.id) + 1, 0, ...ids); nodes[head.id] = { ...head, children: kids } as never;
  for (const n of own) if (n.kind === "group" && n.parent === head.id && /^(eye|white|lid|iris|brow|nose|mouth|blush)/.test(n.name)) nodes[n.id] = { ...nodes[n.id], extra: { ...((nodes[n.id].extra as object) ?? {}), h3only: 2 } } as never;      /* the face's features: drawn by the 360 head, out of sight past the profile */
  return { scene: { ...s, nodes }, covers: { l: ids[0], r: ids[1], dx: 1.6 * W, back: 2.6 * W, face: face.id, W, nose: own.find((n) => n.kind === "group" && n.name === "nose")?.id ?? "", head: head.id, ears: own.filter((n) => n.kind === "group" && n.parent === head.id && /^ear/.test(n.name)).map((n) => n.id), hairF: own.filter((n) => n.kind === "group" && n.parent === head.id && n.name === "hair_front").map((n) => n.id) } };      /* at the profile its edge is at the face's middle; at 3/4 a sliver */
}
// the same, with the facial expressions made
export function addLayeredHead360(s: Scene): { scene: Scene; id: Id } {
  const a = addLayeredCharacter(s); return { scene: setHeadTurn(ensureFx(a.scene, a.id).scene, a.id, 0, 0), id: a.id };
}
export interface CharExample { id: string; title: string; make: () => { scene: Scene; select: Id } }
export const CHAR_EXAMPLES: CharExample[] = [
  { id: "views", title: "1 · Turnaround: every view is a drawing", make: () => {
    let { scene: s, id } = addStickPerson(base(), 960, 840, 420);
    s = frames(keys(s, id, "rig.view", [[0, 0], [96, 360]]), 96);
    s = note(s, "TURNAROUND - the View slider (Character > View) keyed 0 -> 360.\nFront, 3/4, side, 3/4 back, back are real drawings; the left side is the mirror.\nWatch: the eyes slide round the head (one eye from the side, none from the back),\nthe torso gets narrower, the shoulders stack, the far arm goes behind the body.");
    return { scene: s, select: id }; } },
  { id: "swing", title: "2 · Arms / legs in front of or behind the body", make: () => {
    let a = addStickPerson(base(), 640, 840, 380), s = a.scene;
    const b = addStickPerson(s, 1300, 840, 380); s = b.scene; s = setRig(s, b.id, (r) => ({ ...r, view: 90 }));
    for (const id of [a.id, b.id]) {      // the SAME keys on both: the forward / back swing shows as a turn from the side, as front / behind + shorter from the front
      const sw = (b0: string, k: number) => { s = keys(s, id, "rig.f." + b0, [[0, 30 * k], [24, -30 * k], [48, 30 * k]]); };
      sw("uaR", 1); sw("uaL", -1); sw("thR", -1); sw("thL", 1);
    }
    s = frames(s, 48);
    s = note(s, "FRONT / BEHIND - Bones and pose > \"Forward / back\" (the same keys on both characters).\nLeft: the front view. An arm swung BACK goes behind the body, swung FORWARD comes in\nfront and looks shorter (foreshortening). Right: the side view: the swing shows as a turn.\nThe far arm and leg stay behind the body - both hands can never run in front.");
    return { scene: s, select: a.id }; } },
  { id: "look", title: "3 · Head over the shoulder (own view turn)", make: () => {
    let { scene: s, id } = addStickPerson(base(), 960, 840, 420);
    s = frames(keys(s, id, "rig.v.head", [[0, 0], [20, 90], [44, 90], [64, -90], [88, -90], [108, 0]]), 108);
    s = note(s, "OWN VIEW TURN - select the Head bone (Bones tool), then \"Own view turn\".\nThe body faces front while the head turns to its side drawing (one eye),\nthen to the other side (the mirrored drawing), then back.");
    return { scene: s, select: id }; } },
  { id: "blink", title: "4 · Shape sets: the face blinks (Shape slider)", make: () => {
    let { scene: s, id } = addStickPerson(base(), 960, 840, 420); const face = by(s, id, "Face");
    s = frames(keys(s, id, "rig.s." + face, [[0, 0], [30, 0], [33, 1], [36, 0], [70, 0], [73, 1], [76, 0], [96, 0]]), 96);
    s = keys(s, id, "rig.view", [[0, 0], [48, 0], [60, 45], [96, 45]]);
    s = note(s, "SHAPE SETS - the Face part has two shapes: Base (eyes open) and \"Eyes closed\".\nSelect the Face (Scene list), Part and its views > Shapes / Shape slider (keyed here).\n\"+ Shape\" makes a new one from the current drawing; edit its points (Edit points, D).\nIt works in every view: here it also blinks after turning to 3/4.");
    return { scene: s, select: id }; } },
  { id: "pose", title: "5 · Posing: turn bones (FK) and reach (IK)", make: () => {
    let { scene: s, id } = addStickPerson(base(), 960, 840, 420);
    s = keys(s, id, "rig.r.uaR", [[0, 0], [12, -125], [60, -125], [72, 0]]);
    s = keys(s, id, "rig.r.faR", [[0, 0], [12, 0], [18, -35], [24, 25], [30, -35], [36, 25], [42, -35], [48, 25], [60, 0], [72, 0]]);
    s = keys(s, id, "rig.r.uaL", [[0, 0], [12, 20], [60, 20], [72, 0]]);
    s = frames(s, 72);
    s = note(s, "POSING - Bones tool (B): coloured bones (right = orange, left = blue, middle = yellow).\nDrag the END of a bone to turn it (the forearm, the hand and everything on it follow).\nDrag a white round handle (hand / foot) and the whole arm / leg reaches for it (IK).\nAlt + drag = only that bone. The Turn slider and keys on the timeline do the same (a wave here).");
    return { scene: s, select: id }; } },
  { id: "stage", title: "6 · In the 3D world: walk toward the camera, then away", make: () => {
    let s: Scene = { ...applyWorldTemplate(emptyScene(), "w-street"), anim: newAnim() }; const W = s.frame.w, H = s.frame.h, cam = s.world!.cam;
    const g = groundAt(cam, W, H, W * 0.55, H * 0.8) ?? [cam.x, cam.z + 800];
    const r = addStickPerson(s, 0, 0, 300); s = r.scene; const id = r.id;
    s = setRig(s, id, (q) => ({ ...q, step: 3, stage: { on: true, x: g[0] + 260, z: g[1] + 260, h: 180, auto: true } }));
    s = keys(s, id, "rig.stage.x", [[0, g[0] + 260], [40, g[0]], [96, g[0]]]); s = keys(s, id, "rig.stage.z", [[0, g[1] + 260], [40, g[1]], [96, g[1] + 1400]]);
    s = frames(s, 96);
    s = note(s, "3D STAGE - Character > 3D stage and timing > \"Stand in the 3D world\".\nIt walks diagonally toward the camera (3/4 front view), then away (back view, smaller).\n\"Turn to where it walks\" picks the view from the camera and its motion. It is animated\non THREES (Animate on). Stage tool (Alt+G): drag it on the ground, Shift + drag turns it.", true);
    return { scene: s, select: id }; } },
  { id: "rig", title: "7 · Rig your own art (person + animal)", make: () => {
    let s = base(); const ink = "#2b2b33";
    const sh = (nm: string, x: number, y: number, w: number, h: number, c: string, el = false) => ({ ...makeShape(el ? { type: "ellipse", rx: w / 2, ry: h / 2 } : { type: "rect", w, h, r: Math.min(w, h) * 0.3 }, x, y, c, nm), stroke: { color: ink, width: 4 } });
    // _l / _r = the CHARACTER's left / right: facing you, its left arm is on the screen's right
    const person = [sh("leg_r", 470, 820, 26, 150, "#5a6b8c"), sh("leg_l", 530, 820, 26, 150, "#5a6b8c"), sh("body", 500, 640, 120, 190, "#d9774a"), sh("arm_r", 430, 640, 24, 150, "#d9774a"), sh("arm_l", 570, 640, 24, 150, "#d9774a"), sh("head", 500, 495, 110, 110, "#f2d3b3", true)];
    const dog = [sh("thigh_l", 1150, 820, 26, 110, "#8a5a3a"), sh("arm_l", 1420, 820, 26, 110, "#8a5a3a"), sh("body", 1290, 740, 320, 120, "#b0764d", true), sh("tail", 1100, 690, 120, 22, "#b0764d"), sh("thigh_r", 1180, 830, 26, 110, "#9a6a48"), sh("arm_r", 1390, 830, 26, 110, "#9a6a48"), sh("head", 1480, 650, 120, 100, "#c08560", true)];
    s = addNodes(s, [...person, ...dog]);
    let a = rigSelection(s, person.map((n) => n.id), "biped"); s = a.scene;
    const b = rigSelection(s, dog.map((n) => n.id), "quadruped"); s = b.scene;
    s = keys(s, a.id!, "rig.r.uaL", [[0, 0], [12, 140], [24, 120], [36, 140], [48, 120], [60, 0]]);
    s = keys(s, b.id!, "rig.r.tail", [[0, -20], [8, 20], [16, -20], [24, 20], [32, -20], [40, 20], [48, -20], [60, -20]]);
    s = keys(s, b.id!, "rig.r.head", [[0, 0], [30, -15], [60, 0]]);
    s = frames(s, 60);
    s = note(s, "RIG YOUR OWN ART - select loose shapes, then Build & rig > ＋ New character… > Use art from the canvas.\nStep ② Skeleton: pick Person or Animal (4 legs); step ③: Auto-attach by names. Names bind the parts: head, body, arm_l, leg_r, tail...\n(_l = the character's LEFT = on the screen's right when it faces you; other names: nearest bone). Here: a person waving, a dog wagging its tail.\nDraw your parts in Environment mode (or import an SVG), then rig them here.");
    return { scene: s, select: a.id! }; } },
  { id: "keying", title: "8 · Keying every option (◆ buttons, Auto-key, box + I)", make: () => {
    let { scene: s, id } = addStickPerson(base(), 960, 840, 420);
    s = keys(s, id, "rig.view", [[0, 0], [30, 0], [60, 45], [96, 45]]);
    s = keys(s, id, "rig.root.y", [[0, 0], [12, 30], [24, 0], [96, 0]]);
    s = keys(s, id, "rig.r.uaR", [[0, 0], [24, 70], [72, 70], [96, 0]]); s = keys(s, id, "rig.f.uaL", [[0, 0], [24, 60], [72, 60], [96, 0]]);
    s = keys(s, id, "rig.z.uaL", [[0, 0], [24, 0.8], [72, 0.8], [96, 0]]); s = keys(s, id, "rig.v.head", [[0, 0], [36, 0], [48, 60], [84, 60], [96, 0]]);
    s = frames(s, 96);
    s = note(s, "KEYING - every setting in Character has a key button: ◆ red = a key at this frame (click = remove), ◇ orange = animated.\nKeyed here: View (turns to 3/4), Body up / down (a dip), right arm side to side, left arm forward / back +\ntoward front, head own view turn. Auto-key ON (Bones and pose): whatever you change gets a key at the playhead.\nPose tool (B): drag a box over bones (or Shift+click), press I = key just those. The Timeline shows every row.");
    return { scene: s, select: id }; } },
  { id: "studio", title: "9 · Draw character views (views studio)", make: () => {
    let { scene: s, id } = addStickPerson(base(), 960, 840, 420);
    s = frames(keys(s, id, "rig.view", [[0, 0], [48, 180]]), 48);
    s = note(s, "VIEWS STUDIO - Character > View > \"Add / draw character views\" (open now, bar on top). Top: every view - click one to draw it.\nPick a part, \"Start from nearest view\" (same points: it MORPHS when turning), then Edit points / Liquify it; or \"Draw it new\" and\nuse the Pen / Brush: the strokes go into that part, only in this view. Dashed outlines: the views before (orange) / after (green).\nThe morph check slider turns toward them. ⤓ View sheet saves every view side by side (SVG).");
    return { scene: s, select: id }; } },
  { id: "library", title: "10 · Pose and animation library (665 poses, 164 animations)", make: () => {
    const lib = LIB as unknown as MotionLib, A = (id: string) => lib.anims.find((a) => a.id === id)!;
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 96 } };
    const a = addStickPerson(s, 380, 840, 360); s = setRig(a.scene, a.id, (r) => ({ ...r, view: 90 }));
    s = applyLibAnim(s, a.id, A("walk"), { start: 0, loops: 3 }).scene; s = applyLibAnim(s, a.id, A("wave"), { start: 72, loops: 1 }).scene;
    const b = addStickPerson(s, 1500, 840, 360); s = b.scene;
    s = applyLibAnim(s, b.id, A("celebrate"), { start: 0, loops: 2 }).scene; s = applyLibAnim(s, b.id, A("dance"), { start: 40, loops: 2 }).scene;
    s = frames(s, 104);
    s = note(s, "LIBRARY - Character > Poses and animations: Tooner Studio's 665 poses and 164 animations, with pictures and search.\nLeft: Walk (3 loops, side view - it walks forward by its stride), then Wave. Right: Celebrate, then Dance.\nClick a POSE: the character takes it (Blend %, keyed at the playhead). Click an ANIMATION: its keys go in at the playhead\n(Loops, Speed, Move forward). Side poses / animations also read right from the front (two angles per bone).");
    return { scene: s, select: b.id }; } },
  { id: "props", title: "11 · Props in hands (coffee, broom, sword…)", make: () => {
    const lib = LIB as unknown as MotionLib, A = (id: string) => lib.anims.find((a) => a.id === id)!;
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 96 } };
    const a = addStickPerson(s, 300, 840, 320); s = setRig(a.scene, a.id, (r) => ({ ...r, view: 90 })); s = addProp(s, a.id, "cup", "haR").scene; s = applyLibAnim(s, a.id, A("walkcoffee"), { start: 0, loops: 4 }).scene;
    const b = addStickPerson(s, 1080, 840, 320); s = setRig(b.scene, b.id, (r) => ({ ...r, view: 90 })); s = addProp(s, b.id, "broom", "haR").scene; s = applyLibAnim(s, b.id, A("sweep"), { start: 0, loops: 4, travel: false }).scene;
    const c = addStickPerson(s, 1560, 840, 320); s = setRig(c.scene, c.id, (r) => ({ ...r, view: 60 })); s = addProp(s, c.id, "sword", "haR").scene; s = applyLibAnim(s, c.id, A("swordcombo"), { start: 0, loops: 1 }).scene; s = applyLibAnim(s, c.id, A("fightidle"), { start: 40, loops: 3 }).scene;
    s = frames(s, 96);
    s = note(s, "PROPS - Character > Props (objects in hands): pick a hand, click a prop (or attach one of your own objects).\nThe prop follows the hand in every pose, view and animation, and goes in front of / behind the body with the arm.\nLeft: Walk with coffee (library). Middle: Sweep with a broom. Right: Sword combo, then fight idle.\nPer prop: move it to the other hand, grip (along / across / turn / size), visible (keyable), detach.");
    return { scene: s, select: c.id }; } },
  { id: "face", title: "12 · Face rig: baby, young man, elder by sliders", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 96 } }; const K = (q: Scene, i: Id, p: string, f: number, v: number) => setKey(q, i, p, f, v);
    const ids: Id[] = [], faces: Id[] = [];
    (["baby", "young", "elder"] as const).forEach((age, i) => {
      const a = addStickPerson(s, 420 + i * 540, 860, age === "baby" ? 240 : 340); s = a.scene; ids.push(a.id);
      const f = addFace(s, a.id, "western"); s = f.scene; faces.push(f.id);
      for (const [k, v] of Object.entries(AGES.find((q) => q.id === age)!.p)) s = { ...s, nodes: { ...s.nodes, [f.id]: { ...s.nodes[f.id], extra: { face: { ...(s.nodes[f.id].extra as { face: object }).face, [k]: v } } as never } } };
      s = setKey(setKey(setKey(s, a.id, "rig.view", 0, 0), a.id, "rig.view", 40, 0), a.id, "rig.view", 60, 70); s = setKey(s, a.id, "rig.view", 96, 0);
      s = setKey(setKey(setKey(s, f.id, "face.smile", 0, 0.3), f.id, "face.smile", 20, 1), f.id, "face.smile", 40, -0.2);
      s = setKey(setKey(setKey(s, f.id, "face.open", 0, 0), f.id, "face.open", 20, 0.6), f.id, "face.open", 30, 0);
      s = setKey(setKey(s, f.id, "face.surprise", 30, 0), f.id, "face.surprise", 40, age === "elder" ? 0 : 1); s = setKey(s, f.id, "face.surprise", 56, 0);
      s = autoBlink(s, f.id, 0, 96, K);
    });
    s = frames(s, 96);
    s = note(s, "FACE RIG - Character > Face: one face made from sliders (no drawing). Left to right: the SAME face with Age = baby, young man,\nelder (Age buttons; elder adds wrinkles, eye bags, beard, moustache, glasses - each its own slider). Watch: smile, mouth open,\nsurprise and auto blinks (keys); at frame 60 they turn - the features slide round the head and the far eye hides.\nStyles: round, oval, square, long, heart, chibi, western, anime, animal muzzle, bird beak. Every slider has its ◆ key; Lip-sync to voice.");
    return { scene: s, select: ids[1] }; } },
  { id: "faceany", title: "13 · Face on anything + Build (a talking tree)", make: () => {
    let s: Scene = { ...base(), wind: { strength: 0.8, direction: 1, gustSize: 600, gustSpeed: 140 }, anim: { ...newAnim(), fps: 24, frames: 96 } };
    const K = (q: Scene, i: Id, p: string, f: number, v: number) => setKey(q, i, p, f, v);
    const sh = (id: string, parent: string | null, x: number, y: number, geom: ShapeNode["geom"], fill: string, extra: Partial<ShapeNode> = {}): ShapeNode => ({ id, kind: "shape", name: id, parent, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: { type: "solid", color: fill }, stroke: { color: "#2a2a30", width: 3 }, ...extra });
    // a tree (every part sways from the ground: root 0, height 420), a cup and a rock
    const sw = { motion: [{ type: "sway" as const, strength: 0.9, stiffness: 0.4, flutter: 0.4, root: 0, h: 420 }] };
    const tree: SceneNode = { id: "tree", kind: "group", name: "Tree", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 520, y: 760, rot: 0, sx: 1, sy: 1 }, children: ["trunk", "crown"] };
    s = { ...s, nodes: { ...s.nodes, tree, trunk: sh("trunk", "tree", 0, 0, { type: "path", d: "M -30 0 L 30 0 L 18 -200 L -18 -200 Z" }, "#7a4f2e", sw), crown: sh("crown", "tree", 0, 0, { type: "path", d: "M -170 -230 C -170 -440 170 -440 170 -230 C 170 -120 -170 -120 -170 -230 Z" }, "#5aa04a", sw) }, root: [...s.root, "tree"] };
    s = addNodes(s, [sh("cup", null, 1100, 640, { type: "rect", w: 120, h: 140, r: 14 }, "#e8eef8"), sh("rock", null, 1560, 680, { type: "ellipse", rx: 130, ry: 80 }, "#8a909c")]);
    s = setKey(setKey(setKey(s, "cup", "t.x", 0, 1000), "cup", "t.x", 48, 1200), "cup", "t.x", 96, 1000);
    const t = addFaceTo(s, "tree", "western")!; s = t.scene;
    // Build: the tree's mouth drawn in 3 states (closed, half, open) - lip-sync opens it
    const F = s.nodes[t.id], W = worldAff(s, F, false), R = faceOf(F)!.size, mx = W[4], my = W[5] + 0.45 * R * W[3];
    const mouth = (id: string, d: string, fill: string) => { s = addNodes(s, [sh(id, null, mx, my, { type: "path", d }, fill)]); s = addDrawnState(s, t.id, "mouth", [id]); };
    mouth("m1", `M ${-R * 0.4} 0 Q 0 ${R * 0.12} ${R * 0.4} 0 Q 0 ${R * 0.05} ${-R * 0.4} 0 Z`, "#3a1e14");
    mouth("m2", `M ${-R * 0.38} 0 Q 0 ${-R * 0.08} ${R * 0.38} 0 Q 0 ${R * 0.3} ${-R * 0.38} 0 Z`, "#5a1e1e");
    mouth("m3", `M ${-R * 0.34} ${-R * 0.05} Q 0 ${-R * 0.2} ${R * 0.34} ${-R * 0.05} Q ${R * 0.3} ${R * 0.5} 0 ${R * 0.52} Q ${-R * 0.3} ${R * 0.5} ${-R * 0.34} ${-R * 0.05} Z`, "#5a1e1e");
    const talk = Array.from({ length: 96 }, (_, i) => (i < 8 || (i > 40 && i < 52) ? 0 : Math.max(0, Math.sin(i * 0.55) * 0.6 + Math.sin(i * 1.3) * 0.4)));
    s = lipSync(s, t.id, talk, 0, K); s = autoBlink(s, t.id, 0, 96, K);
    const c = addFaceTo(s, "cup", "chibi")!; s = c.scene; s = autoBlink(s, c.id, 10, 96, K);
    const r = addFaceTo(s, "rock", "square")!; s = r.scene;
    s = setKey(setKey(setKey(s, r.id, "face.angry", 0, 0), r.id, "face.angry", 30, 1), r.id, "face.angry", 70, 0); s = setKey(setKey(s, r.id, "face.lookX", 0, -1), r.id, "face.lookX", 60, 1);
    s = frames(s, 96);
    s = note(s, "FACE ON ANYTHING - select any object, Character > Face, pick a style: the face goes into one group with it and follows its keys,\nmodifiers and wind sway (the tree bends, its face bends with it). The cup slides (its keys moved to the group); the rock gets angry.\nBUILD: the tree's mouth is DRAWN (Face > Build: pick Mouth, draw, Add as state - 3 times: closed, half, open); Mouth open\n(lip-sync) morphs between the drawings. Eyes follow Blink (draw open, then closed); nose / brows / ears / extra get their own slider.");
    return { scene: s, select: t.id }; } },
  { id: "facev2", title: "14 · Face builder: SVG sets, gender, detail, lip-sync shapes", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 96 } }; const ids: Id[] = [];
    const looks: [number, "female" | "male" | "neutral", number][] = [[1, "female", 0.8], [2, "male", 0.5], [12, "neutral", 0.2], [21, "female", 1]];
    looks.forEach(([v, gd, det], i) => {
      const a = addStickPerson(s, 380 + i * 400, 860, 340); s = a.scene; ids.push(a.id);
      const f = addFace(s, a.id, "round"); s = setFace(f.scene, f.id, { head: "chibi", headH: 0.92, hair: "none", nose: "none", skin: "#f8e1d4", gender: gd, detail: det, hairSet: "chibi-hair", hairV: v, eyesSet: "chibi-eyes", eyesV: v, browsSet: "chibi-brows", browsV: v, mouthSet: i === 3 ? "lipsync" : "chibi-mouth", mouthV: i === 3 ? 0 : v });
      // expressions: the eyes / brows / mouth drawings change (hold keys)
      const seq = [v, 3, 17, v], hold = (q: Scene, p: string, fr: number, val: number) => { const r = setKey(q, f.id, p, fr, val), tr = r.anim!.tracks[f.id][p]; return { ...r, anim: { ...r.anim!, tracks: { ...r.anim!.tracks, [f.id]: { ...r.anim!.tracks[f.id], [p]: tr.map((k) => ({ ...k, o: "hold" as const })) } } } }; };
      if (i < 3) seq.forEach((x, k) => { for (const p of ["face.eyesV", "face.browsV", "face.mouthV"]) s = hold(s, p, k * 24, x); });
      else ["AEI", "L", "O", "BMP", "EE", "U", "FV", "BMP", "AEI", "CHJSH", "O", "BMP"].forEach((vz, k) => { s = hold(s, "face.mouthV", k * 8, ["AEI", "L", "QW", "TH", "N", "CDGKNRSTXYZ", "BMP", "FV", "EE", "O", "U", "CHJSH"].indexOf(vz)); });
      s = setKey(setKey(setKey(s, a.id, "rig.view", 0, 0), a.id, "rig.view", 60, 0), a.id, "rig.view", 80, 40);
    });
    s = frames(s, 96);
    s = note(s, "FACE BUILDER - Character > Face, step by step: 1 face type (double-click the head = Liquify; Erase / add head shapes), 2 detail\n(flat .. full detail), 3 age + gender, 4 features: pick SVG sets (your chibi sheets: 40 hair / eyes / brows / mouths, the 12 lip-sync\nmouths) with a picture picker + a Drawing slider, plus position / size / turn / opacity / lines-or-shapes and pen edits per part,\n5 expressions + lip-sync (right: mouth shapes keyed from sounds). Left three: expressions by keyed drawings; at frame 80 they turn.");
    return { scene: s, select: ids[0] }; } },
  { id: "speed", title: "15 · Speed test: bending with bones (mesh)", make: () => {
    let s: Scene = { ...base(), wind: { strength: 0.9, direction: 1, gustSize: 600, gustSpeed: 140 }, anim: { ...newAnim(), fps: 24, frames: 48 } }; const ids: Id[] = [];
    const cols = [["#e0574f", "#3b5b8c"], ["#4f9d5a", "#6b4a2e"], ["#d9a03a", "#444a58"]];
    for (let i = 0; i < 3; i++) { const w = walker(s, 560 + i * 400, 900, 440, `Walker ${i + 1}`, cols[i], i * 6); s = w.scene; ids.push(w.id); }
    s = plantsRow(s, 40, 80, 880, 44);
    s = note(s, "SPEED TEST - three walkers whose arms and legs are ONE shape each over two bones (bend round the elbow / knee), 40 plants in the wind.\nPlay it and watch \"fps\" in the status bar. Bend: mesh = the picture is drawn once and bent on the graphics card (fast, like Cartoon Animator);\nBend: outline = the outline is reshaped every frame (the old way, to compare). ▦ Mesh shows the bend grids.");
    return { scene: s, select: ids[0] }; } },
  { id: "focus", title: "16 · Focus solo: a big scene, one layer soloed", make: () => {
    let s: Scene = { ...base(), wind: { strength: 0.9, direction: 1, gustSize: 600, gustSpeed: 140 }, anim: { ...newAnim(), fps: 24, frames: 48 } }; const ids: Id[] = [];
    const cols = [["#e0574f", "#3b5b8c"], ["#4f9d5a", "#6b4a2e"], ["#d9a03a", "#444a58"], ["#8a5ad0", "#2e5a4a"]];
    for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) { const w = walker(s, 260 + i * 280, 470 + r * 350, 280, `Walker ${r * 6 + i + 1}`, cols[(r * 6 + i) % 4], ((r * 6 + i) * 4) % 48); s = w.scene; ids.push(w.id); }
    for (let r = 0; r < 5; r++) s = plantsRow(s, 40, 40 + r * 9, 480 + r * 85, 47, `p${r}-`);
    s = { ...s, anim: { ...s.anim!, layers: { ...(s.anim!.layers ?? {}), [ids[2]]: { solo: true } } } };
    s = note(s, "FOCUS SOLO - 12 walkers + 200 plants; Walker 3 and this note are SOLOED (◐ on their timeline rows). While a layer is soloed,\nplaying and scrubbing calculate only it and what it needs: the status bar shows \"◐ Focus: 2 of 213 layers computed\".\nTurn ◐ off to see (and time) the whole scene. Export always uses everything.");
    s = { ...s, anim: { ...s.anim!, layers: { ...(s.anim!.layers ?? {}), [s.root[s.root.length - 1]]: { solo: true } } } };      // the note stays visible too
    return { scene: s, select: ids[2] }; } },
  { id: "import", title: "17 · Import an SVG character, attach, bend", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 48 } };
    const r = importCharacter(s, SAMPLE_CHARACTER_SVG, "biped"); s = r.scene; const id = r.id!;
    s = autoAttachByNames(s, id).scene; s = attachTo(s, id, Object.values(s.nodes).find((n) => n.parent === id && n.name === "scarf")!.id, "neck");      // what the editor does with Auto-attach + one drag
    // an accessory with its own animation: a bag that swings (its own rotation keys) - attached to the right hand, it keeps swinging
    s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], t: { ...s.nodes[id].t, y: s.frame.h * 0.8, sx: 0.8, sy: 0.8 } } } };      // smaller, above the note
    const ch = s.nodes[id], W = worldAff(s, ch), k = 1.6, hm = poseBones(rigOf(ch)!, 0).get("haR")!, [hx, hy] = affApply(W, hm[4], hm[5]);
    const bag: ShapeNode = { id: "bag", kind: "shape", name: "Bag", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: hx, y: hy, rot: 0, sx: 1, sy: 1 },
      geom: { type: "path", d: `M ${-4 * k} 0 L ${-22 * k} ${46 * k} L ${22 * k} ${46 * k} L ${4 * k} 0 Z M ${-22 * k} ${46 * k} L ${-26 * k} ${86 * k} L ${26 * k} ${86 * k} L ${22 * k} ${46 * k} Z` }, fill: { type: "solid", color: "#8a5ad0" }, stroke: { color: "#1c1c24", width: 3 } };
    s = addNodes(s, [bag]); s = keys(s, "bag", "t.rot", [[0, -14], [12, 14], [24, -14], [36, 14], [48, -14]]);
    s = attachTo(s, id, "bag", "haR");
    // a walk-in-place: the arms and legs bend at the elbows / knees (each limb is ONE shape)
    const wave = (amp: number, ph: number, b0 = 0) => Array.from({ length: 7 }, (_, j) => [j * 8, b0 + amp * Math.sin((j / 6) * Math.PI * 2 + ph)] as [number, number]);
    s = keys(s, id, "rig.r.uaR", wave(25, 0)); s = keys(s, id, "rig.r.faR", wave(30, 0.6, -40)); s = keys(s, id, "rig.r.uaL", wave(25, Math.PI)); s = keys(s, id, "rig.r.faL", wave(30, Math.PI + 0.6, 40));
    s = keys(s, id, "rig.r.thR", wave(8, 0)); s = keys(s, id, "rig.r.shR", wave(25, Math.PI + 0.8, 20)); s = keys(s, id, "rig.r.thL", wave(8, 0)); s = keys(s, id, "rig.r.shL", wave(25, 0.8, -20));
    s = note(s, "CHARACTER EDITOR - this character came in as an SVG with named groups (Build & rig > ＋ New character… > Import an SVG).\nThe 🦴 Character Editor goes step by step: ① Import ② Skeleton ③ Attach parts ④ IK / FK. In ③ every part is a slot at the top - drag it onto a bone,\nor onto a joint ● so it bends (arms and legs here are ONE shape each); drag a box to select several. Auto-attach by names does the named ones.\nSelect the character and press 🦴 Character Editor (or double-click it) to open it again.");
    return { scene: s, select: id }; } },
  { id: "head360", title: "18 · Head from your own layers: 360 turn + expressions", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 120 } };
    const a = addLayeredHead360(s); s = a.scene; const id = a.id;
    s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], t: { ...s.nodes[id].t, x: s.frame.w * 0.5, y: s.frame.h * 0.98 } } } };
    s = keys(s, id, "rig.hx", [[0, 0], [20, 1], [40, 1], [55, 0], [70, -1], [90, -1], [108, 0]]);      // the head turns right, back, left, back
    s = keys(s, id, "rig.hy", [[0, 0], [40, 0], [48, 0.8], [55, 0], [95, 0], [100, -0.6], [108, 0]]);
    for (const f of ["eyeL", "eyeR"]) s = keys(s, id, propOf(f as "eyeL", "Blink"), [[0, 0], [28, 0], [31, 1], [34, 0], [84, 0], [87, 1], [90, 0]]);
    for (const f of ["eyeL", "eyeR"]) s = keys(s, id, propOf(f as "eyeL", "Happy"), [[0, 0], [100, 0], [108, 1], [120, 1]]);
    const talk: [number, string][] = [[56, "AEI"], [59, "BMP"], [62, "O"], [65, "EE"], [68, "L"], [71, "U"], [74, "BMP"], [77, "AEI"], [80, "CHJSH"], [83, "O"]];
    for (const v of ["AEI", "BMP", "O", "EE", "L", "U", "CHJSH"]) s = keys(s, id, propOf("mouth", v), [[0, 0], ...talk.flatMap(([f, w]) => [[f, w === v ? 1 : 0]] as [number, number][]), [86, 0]]);
    s = keys(s, id, propOf("mouth", "Smile"), [[0, 0], [100, 0], [108, 1], [120, 1]]);
    s = note(s, "HEAD FROM YOUR OWN LAYERS - this character's head is named layers (hair back / front, ears, face, eyes, irises, brows, nose with a\nfront + side drawing, mouth with the smile + 12 lip-sync drawings). Face mode: 🗂 Layer Manager (masks), 🔄 360 Head Creator (the turn: Quick\nsetup + a side nose at Left / Right), 🙂 Facial Animation Setup (expressions). Play: the head turns, blinks, talks (lip-sync shapes) and smiles.");
    return { scene: s, select: id }; } },
  { id: "facekeys", title: "19 · Face Key Editor + Face Puppet: keyed expressions, head keys, a puppet take", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 144 } };
    const a = addLayeredHead360(s); s = a.scene; const id = a.id;
    s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], t: { ...s.nodes[id].t, x: s.frame.w * 0.5, y: s.frame.h * 0.98 } } } };
    // what the 😀 Face Key Editor keys: templates (Template tab), head keys (Head Orientation / Tilting), a Transform and a Deform key
    const tpl = (n: string) => FK.TEMPLATE_STYLES.Comic.find((q) => q.name === n)!, hb = FK.headBoneOf(s, id), mouth = FK.fpickLayer(s, id, "mouth")!;
    s = FK.defaultKey(s, id, 0);
    s = FK.applyTemplate(s, id, 14, tpl("Happy"), 1); s = FK.keyMany(s, id, 14, { "rig.hx": 0.6, "rig.hy": 0.2 });
    s = FK.applyTemplate(s, id, 32, tpl("Surprise"), 1); s = FK.keyMany(s, id, 32, { "rig.hx": 0, "rig.hy": 0.5, ...(hb ? { ["rig.r." + hb]: -10 } : {}) }); s = FK.keyFrameXf(s, id, 32, mouth, { sy: 0.3 });
    s = FK.applyTemplate(s, id, 50, tpl("Angry"), 1); s = FK.keyMany(s, id, 50, { "rig.hx": -0.4, "rig.hy": -0.4, ...(hb ? { ["rig.r." + hb]: 6 } : {}) }); s = FK.keyFrameXf(s, id, 50, mouth, {});
    const frown = new Array(24).fill(0); for (const k of [0, 11, 10, 9, 3, 4, 5, 6]) frown[2 * k + 1] = 0.35; for (const k of [1, 2]) frown[2 * k + 1] = -0.12;
    s = FK.keyFrameDv(s, id, 50, mouth, frown);      // the mouth's ends bent down, its middle up: a frown arch at the angry frame (a Deform key)
    s = FK.applyTemplate(s, id, 68, tpl("Sad"), 1); s = FK.keyMany(s, id, 68, { "rig.hx": 0, "rig.hy": -0.6, ...(hb ? { ["rig.r." + hb]: 0 } : {}) }); s = FK.resetAll(s, id, 68, "both");
    s = FK.defaultKey(s, id, 84);
    // what the 🎎 Face Puppet records: the Talk preset driven by a mouse path - one facial clip
    const talk = FK.PROFILES.Comic[0];
    const take: Record<string, number>[] = []; for (let f = 86; f <= 134; f++) { const t = (f - 86) / 24; take.push(FK.puppetVals(s, id, talk.feats, talk.w ?? {}, talk.base, { x: 0.7 * Math.sin(t * 2.2), y: 0.35 * Math.sin(t * 3.1), speed: f < 126 ? 1.2 : 0, t: t + 0.11 })); }
    s = FC.addFClip(s, { ...FC.clipFromFrames(id, "Puppet take 1", 86, take), blendIn: 6 });      // F6: the take as ONE clip on the 🎬 Facial Clip row (F7: easing in from neutral)
    const look = FK.PROFILES.Comic.find((q) => q.name === "Look Around")!, take2: Record<string, number>[] = [];
    for (let f = 126; f < 144; f++) { const t = (f - 126) / 24; take2.push(FK.puppetVals(s, id, look.feats, look.w ?? {}, look.base, { x: -0.6 + 1.2 * t, y: 0.3, speed: 0, t: t + 1.5 })); }
    s = FC.addFClip(s, FC.clipFromFrames(id, "Puppet take 2", 126, take2));      // F7: overlapping the end of take 1 (126-135) = a 9-frame crossfade
    s = FK.defaultKey(s, id, 144);
    s = note(s, "FACE KEY EDITOR + FACE PUPPET (Animate) - select him, Ctrl+K = 😀 Face Key Editor: Morph (pick features on the dummy, drag in the pane),\nTemplate (Happy, Sad...) × strength, Detail Settings, Default Key, Head Orientation / Tilting, Transform / Deform one feature at a frame.\n🎎 Face Puppet: Talk / Laugh... + the mouse (Space = preview, Ctrl+Enter = record). Play: Happy, Surprise (mouth stretched), Angry, Sad, then a puppet take.");
    return { scene: s, select: id }; } },
  { id: "lips", title: "20 · Voice & Lips: lip-sync keys on the Lips row (from typed words)", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 120 } };
    const a = addLayeredHead360(s); s = a.scene; const id = a.id;
    s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], t: { ...s.nodes[id].t, x: s.frame.w * 0.5, y: s.frame.h * 0.98 } } } };
    // what 👄 Voice & Lips › Lips from text writes (with a voice clip: 🗣 Lip-sync from the voice writes the same kind of keys)
    s = LP.lipsFromNames(s, id, LP.textToVisemes("Hi! I'm Tooner. Nice to meet you!", 3), 10);
    s = FK.keyMany(s, id, 0, { "rig.hx": 0, "rig.hy": 0 }); s = FK.keyMany(s, id, 40, { "rig.hx": 0.35, "rig.hy": 0.15 }); s = FK.keyMany(s, id, 80, { "rig.hx": -0.25, "rig.hy": 0 }); s = FK.keyMany(s, id, 110, { "rig.hx": 0, "rig.hy": 0 });
    s = FK.applyTemplate(s, id, 0, FK.TEMPLATE_STYLES.Basic.find((q) => q.name === "Smile")!, 0.5);
    for (const f of ["eyeL", "eyeR"]) s = keys(s, id, propOf(f as "eyeL", "Blink"), [[0, 0], [52, 0], [55, 1], [58, 0], [100, 0], [103, 1], [106, 0]]);
    s = note(s, "VOICE & LIPS (Animate) - select him and open 👄 on the tool rail: import a voice (it becomes his 🗣 Voice row) and 🗣 Lip-sync from the voice,\nor ✍ type the words (Lips from text). The 👄 Lips row holds the mouth shapes (AEI, O, BMP...) - click a shape in the window or double-click the\nrow to key one by hand. Here: \"Hi! I'm Tooner. Nice to meet you!\" typed as lips from frame 10, with a smile and small head turns.");
    return { scene: s, select: id }; } },
  { id: "fcliplib", title: "21 · Facial clips: copy / paste onto another character + the Facial Clip Library", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 150 } };
    const a = addLayeredHead360(s); s = a.scene; const b = addLayeredHead360(s); s = b.scene;
    const place = (id: Id, x: number, name: string) => { s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], name, t: { ...s.nodes[id].t, x: s.frame.w * x, y: s.frame.h * 0.98 } } } }; };
    place(a.id, 0.3, "Ben"); place(b.id, 0.7, "Sam");
    for (const id of [a.id, b.id]) s = FK.defaultKey(s, id, 0);
    // Ben's Face Puppet take (Talk) - one clip
    const talk = FK.PROFILES.Comic[0], take: Record<string, number>[] = [];
    for (let f = 0; f < 48; f++) { const t = f / 24; take.push(FK.puppetVals(s, a.id, talk.feats, talk.w ?? {}, talk.base, { x: 0.55 * Math.sin(t * 2) + 0.25, y: 0.25 * Math.sin(t * 3), speed: f < 42 ? 1.2 : 0, t: t + 0.2 })); }
    s = FC.addFClip(s, { ...FC.clipFromFrames(a.id, "Ben talks", 6, take), blendIn: 4, blendOut: 4 });
    // ⧉ copied from Ben, 📋 pasted on Sam at 60: the same take on another character (it answers)
    s = FL.placeClip(s, b.id, FL.clipData(s, FC.fclipsOf(s, a.id)[0]), 60).scene;
    // 📚 Ready-made clips from the library: Sam listens (Happy) while Ben talks, Ben nods while Sam talks, both laugh at the end
    const R = (id: string) => FL.READY_CLIPS.find((q) => q.id === id)!, lib = (char: Id, id: string, at: number) => { const d = FL.readyData(s, char, R(id)); if (d) s = FL.placeClip(s, char, d, at).scene; };
    lib(b.id, "happy", 6); lib(a.id, "nod", 70); lib(a.id, "laugh", 112); lib(b.id, "laugh", 114);
    s = note(s, "FACIAL CLIPS: COPY / PASTE + THE LIBRARY (Animate) - Ben's 🎎 Face Puppet take \"Ben talks\" (frames 6-54) was ⧉ copied and 📋 pasted on Sam at 60:\nthe same head moves, eyes and talking on another character. From the 📚 Facial Clip Library (🎬 on the rail): Sam's Happy while Ben talks, Ben's Nod yes\nwhile Sam talks, and Laugh on both at the end. Open the timeline: each one is a bar on that character's 🎬 Facial Clip row - right-click a bar: Copy, Cut,\nPaste, Duplicate, ★ Add to the library.");
    return { scene: s, select: a.id }; } },
  { id: "tts", title: "22 · Text to speech: two characters talk (Built-in voices), lips keyed from the words", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 150 } };
    const a = addLayeredHead360(s); s = a.scene; const b = addLayeredHead360(s); s = b.scene;
    const place = (id: Id, x: number, name: string) => { s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], name, t: { ...s.nodes[id].t, x: s.frame.w * x, y: s.frame.h * 0.98 } } } }; };
    place(a.id, 0.3, "Ben"); place(b.id, 0.7, "Sam");
    for (const id of [a.id, b.id]) s = FK.defaultKey(s, id, 0);
    // 🗣 Text to speech › Built-in: man for Ben at 6, Built-in: kid for Sam after him - each a clip on the voice track + its Lips keys
    const line = (id: Id, text: string, voice: string, at: number) => { const v = VG.BUILTIN_VOICES.find((q) => q.id === voice)!, sp = VG.speakBuiltIn(text, 24, { pitch: v.pitch });
      s = VG.withVoice(s, id, "🗣 " + text, VG.encodeWav(sp.samples, sp.sr), at, sp.visemes).scene; return at + sp.visemes.length; };
    const end1 = line(a.id, "Hi Sam! Do you want to play a game?", "builtin:man", 6);
    line(b.id, "Yes! Let me go first.", "builtin:kid", end1 + 8);
    // the listener looks at the speaker
    s = FK.keyMany(s, b.id, 0, { "rig.hx": -0.45 }); s = FK.keyMany(s, a.id, end1, { "rig.hx": 0 }); s = FK.keyMany(s, a.id, end1 + 8, { "rig.hx": 0.45 });
    s = FK.applyTemplate(s, b.id, end1 + 4, FK.TEMPLATE_STYLES.Basic.find((q) => q.name === "Smile")!, 0.7);
    s = note(s, "TEXT TO SPEECH (Animate) - 👄 Voice & Lips › 🗣 Text to speech: type the line, pick a voice (Built-in man / woman / kid / robot here;\nin the desktop app on Windows also the Windows voices), 🗣 Say it - a clip on the character's 🗣 Voice row from the playhead + its 👄 Lips\nkeyed from the words. Ben says his line (Built-in: man), Sam answers (Built-in: kid). 🎙 Record voice does the same with your microphone.");
    return { scene: s, select: a.id }; } },
  { id: "lipstr", title: "23 · Lip key strength: the same word whispered, said and shouted (45 / 100 / 170 %)", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 120 } };
    const a = addLayeredHead360(s); s = a.scene; const id = a.id;
    s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], name: "Ben", t: { ...s.nodes[id].t, x: s.frame.w * 0.5, y: s.frame.h * 0.98 } } } };
    s = FK.defaultKey(s, id, 0);
    // three "Hello!" lines (🗣 Text to speech, Built-in: man, quiet -> loud), then 💪 Strength: All the voice's keys -> 45 / 100 / 170 %
    let at = 6; for (const [vol, pct] of [[0.35, 45], [0.7, 100], [1, 170]] as const) {
      const sp = VG.speakBuiltIn("Hello!", 24, { pitch: 110, volume: vol }); s = VG.withVoice(s, id, `🗣 Hello! (${pct} %)`, VG.encodeWav(sp.samples, sp.sr), at, sp.visemes).scene;
      s = LP.setLipStrengths(s, id, at, at + sp.visemes.length, pct); at += sp.visemes.length + 10; }
    s = FK.applyTemplate(s, id, 70, FK.TEMPLATE_STYLES.Comic.find((q) => q.name === "Surprise") ?? FK.TEMPLATE_STYLES.Comic[0], 0.5);
    s = note(s, "LIP KEY STRENGTH (Animate) - 👄 Voice & Lips › 💪 Strength: each Lips key has a strength, 0 - 200 %. Here Ben says \"Hello!\" three times:\nwhispered (45 %: the same mouth shapes, smaller), said (100 %) and shouted (170 %: wider). Put the playhead on a key and drag Strength, click\n25 ... 200, \"All the voice's keys\", or 🔊 From the voice's loudness. The 👄 Lips row shows a key's strength next to its shape when it is not 100 %.");
    return { scene: s, select: id }; } },
  { id: "m3import", title: "24 · Import 3D Motion: a 3D walk seen at 3/4, then a run from the side (bands on the timeline)", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 150 } };
    const a = addLayeredCharacter(s); s = a.scene; const id = a.id;
    s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], name: "Ben", t: { ...s.nodes[id].t, x: s.frame.w * 0.3, y: s.frame.h * 0.98 } } } };
    // what Pose › Animation 3D › Walk + Import 3D Motion (projection 45, Apply to Timeline) and then Run (projection 90) put on the timeline
    const L3 = toLib3D(LIB as unknown as MotionLib), band = (anim: string, o: Partial<M3.M3Opts>, start: number) => {
      const src: M3.M3Source = { kind: "lib", anim: L3.anims.find((q) => q.id === anim)! }, oo: M3.M3Opts = { ...M3.M3_DEFAULT, ...o, start }, r = M3.applyMotion3D(s, id, src, oo);
      s = setRig(r.scene, id, (q) => ({ ...q, m3: { bands: [...(q.m3?.bands ?? []), { id: "m3" + anim + start, name: M3.sourceName(src), src: { kind: "lib", id: anim, d3: true }, o: oo, start: r.start, end: r.end }] } })); return r.end; };
    const e1 = band("walk", { proj: 45, loops: 2 }, 0); band("run", { proj: 90, loops: 2 }, e1 + 6);
    s = note(s, "IMPORT 3D MOTION (Character › Pose › Animation 3D) - click a 3D motion (or drag it onto the character): the 🎥 Import 3D Motion window opens linked.\nHere: Walk seen from 45° (3/4), then Run from 90° (the side) - two 🎥 bands on Ben's timeline row; click one (timeline, or On the timeline) to change it:\nCamera Projection presets, Lock to Hip / Flip Body, Ground Offset, contacts, mark in / out, Apply to Timeline.");
    return { scene: s, select: id }; } },
  { id: "m3skel", title: "25 · Our 3D library on 3 skeletons: a person, a stickman and a full body with shoulders (bone mapping)", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 150 } };
    const L3 = toLib3D(LIB as unknown as MotionLib), ids: Id[] = [];
    // the same character on 3 skeletons: the person skeleton (16 bones), a stickman (10: no chest, neck, hands, feet) and a full body
    // (22: a 3-bone spine, shoulders, toes, mocap names) - what Import 3D Motion › Bones maps automatically
    ([["Person (16 bones)", 0.2, null], ["Stickman (10 bones)", 0.5, stickmanSkeleton], ["Full body (22 bones)", 0.8, fullBodySkeleton]] as [string, number, ((s: Scene, id: Id) => Scene) | null][]).forEach(([nm, x, f]) => {
      const a = addLayeredCharacter(s); s = f ? f(a.scene, a.id) : a.scene; const id = a.id; ids.push(id);
      s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], name: nm, t: { ...s.nodes[id].t, x: s.frame.w * x, y: s.frame.h * 0.95 } } } };
      let at = 0; const band = (anim: string, o: Partial<M3.M3Opts>) => {
        const src: M3.M3Source = { kind: "lib", anim: L3.anims.find((q) => q.id === anim)! }, oo: M3.M3Opts = { ...M3.M3_DEFAULT, root: false, ...o, start: at }, r = M3.applyMotion3D(s, id, src, oo);
        s = setRig(r.scene, id, (q) => ({ ...q, m3: { bands: [...(q.m3?.bands ?? []), { id: "m3" + anim + at, name: M3.sourceName(src), src: { kind: "lib", id: anim, d3: true }, o: oo, start: r.start, end: r.end }] } })); at = r.end + 2; };
      band("t3_turn180", { proj: 0, blend: 0, loops: 1 }); band("t3_bow", { proj: 90, loops: 1 }); band("t3_hug", { proj: 45, loops: 1 }); band("t3_bounce", { proj: 0, loops: 2 });
    });
    s = note(s, "OUR 3D LIBRARY ON ANY BIPED (3D-L): the same motions - Turn Around, Polite Bow (seen from the side), Hug (3/4), Dance Bounce - on the same art with 3 skeletons: the person skeleton, a stickman and a full body with a 3-bone spine and shoulders.\nSelect one › Import 3D Motion (🎥) › Bones: what was found automatically (change a slot if you like). The spine bones share the bow; the shoulders stay at rest.");
    return { scene: s, select: ids[2] }; } },
  { id: "m3body", title: "26 · Body tab + toe bones: toe roll in a walk, an uphill walk (offsets), walking toward the camera (Z 600)", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 120 } };
    const L3 = toLib3D(LIB as unknown as MotionLib), ids: Id[] = [];
    // what Import 3D Motion › Body puts on the timeline: Ben with toe bones (Bones › ＋ Add toe bones) walking from the side with Toe Roll,
    // the same walk uphill (the Uphill preset: Hip 4, Torso 8, Neck -6), and Walk Toward Camera with Z strength 600
    ([["Toe roll", 0.2, "walk", { proj: 90 }], ["Uphill", 0.5, "walk", { proj: 90, hDeg: 4, tDeg: 8, nDeg: -6 }], ["Z 600", 0.8, "t3_walkto", { proj: 0, zOn: true, zAmount: 600 }]] as [string, number, string, Partial<M3.M3Opts>][]).forEach(([nm, x, anim, o]) => {
      const a = addLayeredCharacter(s); s = addToeBones(a.scene, a.id); const id = a.id; ids.push(id);
      s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], name: "Ben · " + nm, t: { ...s.nodes[id].t, x: s.frame.w * x, y: s.frame.h * (anim === "t3_walkto" ? 0.62 : 0.95), sx: s.nodes[id].t.sx * (anim === "t3_walkto" ? 0.55 : 1), sy: s.nodes[id].t.sy * (anim === "t3_walkto" ? 0.55 : 1) } } } };
      const src: M3.M3Source = { kind: "lib", anim: L3.anims.find((q) => q.id === anim)! }, oo: M3.M3Opts = { ...M3.M3_DEFAULT, root: anim === "t3_walkto", loops: anim === "t3_walkto" ? 4 : 4, blend: 0, ...o, start: 0 }, r = M3.applyMotion3D(s, id, src, oo);
      s = setRig(r.scene, id, (q) => ({ ...q, m3: { bands: [...(q.m3?.bands ?? []), { id: "m3" + anim + nm, name: M3.sourceName(src), src: { kind: "lib", id: anim, d3: true }, o: oo, start: r.start, end: r.end }] } }));
    });
    s = note(s, "BODY TAB + TOE BONES (3D-2): left - a walk with Toe Roll (the toes stay on the floor and the shoe bends as the heel lifts); middle - the same walk with the Uphill offsets (Hip 4, Torso 8, Neck -6); right - Walk Toward Camera with Z strength 600.\nSelect one › 🎥 Import 3D Motion › Body to change them; Bones › Toe R / Toe L are the toe bones (＋ Add toe bones on your own character).");
    return { scene: s, select: ids[0] }; } },
  { id: "a360", title: "27 · 360 Angle Creator: each part's drawing per angle - Ben kneeling, the far foot fixed at its point", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 48 } };
    const L3 = toLib3D(LIB as unknown as MotionLib), kneel = L3.anims.find((q) => q.id === "t3_kneeldown")!.keys[2][1], ids: Id[] = [];
    // left: Ben as he is; right: ⚡ Generate on the legs and feet, then the kneeling foot's point drawn shorter toward the heel (only
    // the heel end shows when it points back) and lifted 4 px - what the 360 Angle Creator does in the Kneel test pose at 0°
    for (const [nm, x] of [["Without a pad", 0.3], ["With 3D-A (foot point fixed)", 0.7]] as [string, number][]) {
      const a = addLayeredCharacter(s, { raw: true }); s = a.scene; const id = a.id; ids.push(id);      /* both plain Ben: the creator's own fix shows (the Ready-made Ben has it made) */
      s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], name: nm, t: { ...s.nodes[id].t, x: s.frame.w * x, y: s.frame.h * 0.95 } } } };
      s = setRig(s, id, (q) => ({ ...libPoseRig({ ...q, pose: {}, fw: {} }, kneel), view: 0 }));
    }
    const id = ids[1], r = rigOf(s.nodes[id])!, legs = r.parts.filter((p) => /^(th|ft)[LR]$/.test(p.bone)).map((p) => p.node);
    s = A3.generate(s, id, legs);
    const foot = r.parts.find((p) => p.bone === "ftL")!.node, at = A3.placeOf(rigOf(s.nodes[id])!, foot)!, key = A3.nearestPoint(A3.padOf(s, id, foot)!, at[0], at[1]);
    // one box round the whole shoe (upper + sole) at that point, so the pieces stay together: shortened to 45 % toward the heel
    const own = A3.shapesOf(s, foot).map((n) => [n, (n.extra as { a3d?: Record<string, string> } | undefined)?.a3d?.[key]] as const).filter(([, d]) => !!d);
    const bx = own.map(([, d]) => geomBox({ type: "path", d } as ShapeNode["geom"])), hx = Math.min(...bx.map((q) => q.x0));
    for (const [n, d] of own) {
      const d2 = toD(mapPaths(geomToPaths({ type: "path", d } as ShapeNode["geom"]), (px, py) => [hx + (px - hx) * 0.45, py]));
      s = { ...s, nodes: { ...s.nodes, [n.id]: { ...n, extra: { ...(n.extra as object), a3d: { ...(n.extra as { a3d: object }).a3d, [key]: d2 }, a3e: { ...((n.extra as { a3e?: object }).a3e ?? {}), [key]: 1 } } } as never } };
    }
    s = A3.setXf(s, id, foot, key, { y: -4 });
    s = note(s, "360 ANGLE CREATOR (Character › Pose › Animation 3D › 🔄 360 Angle Creator) - every part has an angle pad: columns = which side faces the camera, rows = its bone\npointing at / across / away from the camera. In a 3D motion each part picks its drawing from where ITS bone points. Right: ⚡ Generate on the legs and feet, then the kneeling\nfoot's point (" + A3pointName(key) + ") drawn shorter toward the heel with the pen (it points back, away from us) and lifted - it shows in every pose that points the foot that way. Select him › 🔄 360 Angle Creator to see the pad.");
    return { scene: s, select: id }; } },
  { id: "mclips", title: "28 · Motion clips: Ben walks (2 loops), waves, sits down - clips joined by Blend in + Align, one fix on top", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 120 } };
    const a = addLayeredCharacter(s); s = a.scene; const id = a.id;
    s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], name: "Ben", t: { ...s.nodes[id].t, x: s.frame.w * 0.25, y: s.frame.h * 0.98 } } } };
    // what Import 3D Motion › Apply to Timeline puts down three times (each one clip on the 🎥 Motion row): Walk ×2 at 45°, Wave (Blend in
    // 6, Align Feet: it starts where the walk stopped), Sit Down (Blend in 8); then a fix on top: the left hand on the hip during the wave
    const L3 = toLib3D(LIB as unknown as MotionLib), put = (anim: string, o: Partial<M3.M3Opts>, at: number) => {
      const src: M3.M3Source = { kind: "lib", anim: L3.anims.find((q) => q.id === anim)! }, c = MCO.bakeMClip(s, id, src, { kind: "lib", id: anim, d3: true }, { ...M3.M3_DEFAULT, proj: 45, blend: 0, ...o, start: at }, at, M3.sourceName(src))!;
      s = MCO.settleClips(MC.putMClips(s, [...MC.mclipsOf(s), { ...c, id: "mc28" + anim }]), id); return MC.mend(c); };
    const e1 = put("walk", { loops: 2 }, 0), e2 = put("wave", { loops: 1, blend: 6 }, e1 - 2); put("sitdown", { loops: 1, blend: 8 }, e2);
    for (const [p, v] of [["rig.r.uaL", -55], ["rig.r.faL", 95]] as const) { s = setKey(s, id, MC.FIX + p, e1 + 4, v); s = setKey(s, id, MC.FIX + p, e2 - 2, v); s = setKey(s, id, MC.FIX + p, e2 + 4, 0); }
    s = note(s, "MOTION CLIPS (3D-4) - each Apply to Timeline is ONE clip on Ben's 🎥 Motion row: Walk ×2 (45°), Wave (blends in from the walk, starts where the walk stopped: Align Feet), Sit Down (Blend in 8).\nDrag a clip = move · right edge = loop (⏩ Speed on, or Ctrl = speed) · left edge = trim · gold dot = Blend in · B = break at the playhead · right-click = menu (Flatten, Align, Copy / Paste, Collect).\n✎ Fixes row: the left hand on the hip during the wave is a fix ON TOP of the clip (red keys; the grey key = back to the clip). Pose him inside a clip to add your own. 🎞 = every setting of the picked clip.");
    return { scene: applyPose(s, 30), select: id }; } },
  { id: "mke", title: "29 · Motion Key Editor: Ben squats and reaches - hands / feet locked (red keys, straight) vs not locked (grey, arcs)", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 72 } };
    const mk = (x: number, name: string) => { const a = addLayeredCharacter(s); s = a.scene; s = { ...s, nodes: { ...s.nodes, [a.id]: { ...s.nodes[a.id], name, t: { ...s.nodes[a.id].t, x: s.frame.w * x, y: s.frame.h * 0.97, sx: (s.nodes[a.id].t.sx ?? 1) * 0.82, sy: (s.nodes[a.id].t.sy ?? 1) * 0.82 } } } }; s = setRig(applyRigs(s), a.id, (r) => ({ ...r, view: 45 })); return a.id; };
    const L = mk(0.3, "Ben (locked)"), U = mk(0.72, "Ben (not locked)");
    // left Ben: every hand / foot locked at frame 0 (a red key, Keep End Effector Angle = the shoes stay flat); at 24 the hips go down
    // 70 and both hands' locks move out in front at shoulder height (a red key: they go there in a straight line); 48 = back up
    s = setRig(s, L, (r) => ({ ...r, ik: { keepAngle: true } }));
    for (const e of RK.endsOf(rigOf(s.nodes[L])!)) s = RK.toggleLock(s, L, e, 0, false);
    s = RK.keyLocks(s, L, 0); s = setKey(s, L, "rig.root.y", 0, 0);
    // the squat pose at 24: hips 70 lower, both arms straight out in front at shoulder height (forward / back 90) - the hands' locks go there
    const p0 = rigOf(s.nodes[L])!.pins!, sq = ((r: Rig): Rig => ({ ...r, root: { ...(r.root ?? { x: 0, y: 0 }), y: 70 }, pins: Object.fromEntries(Object.entries(r.pins!).filter(([e]) => !/^ha/.test(e))),
      pose: { ...r.pose, uaR: 0, faR: 0, haR: 0, uaL: 0, faL: 0, haL: 0 }, fw: { ...(r.fw ?? {}), uaR: 90, faR: 0, haR: 0, uaL: 90, faL: 0, haL: 0 } }))(rigOf(s.nodes[L])!);
    const reach = Object.fromEntries(Object.keys(p0).filter((e) => /^ha/.test(e)).map((e) => [e, lockPoint(sq, e)!]));
    s = setRig(s, L, (r) => ({ ...r, root: { ...(r.root ?? { x: 0, y: 0 }), y: 70 }, pins: { ...r.pins!, ...reach } }));
    s = setKey(s, L, "rig.root.y", 24, 70); s = RK.keyLocks(s, L, 24);
    s = setRig(s, L, (r) => ({ ...r, root: { ...(r.root ?? { x: 0, y: 0 }), y: 0 }, pins: { ...p0 } })); s = setKey(s, L, "rig.root.y", 48, 0); s = RK.keyLocks(s, L, 48);
    // right Ben: the same two poses keyed bone by bone with nothing locked (grey keys): in between, each bone just turns - the hand
    // swings in an arc and the feet slide and dip through the floor
    const solved = (f: number) => { const sc = applyPose(s, f), r = rigOf(sc.nodes[L])!, a = viewSide(r.view).a; return { ...withPins(r, a), pins: undefined, pinv: undefined, ik: undefined }; };
    const two = twoAngles(rigOf(s.nodes[U])!);
    for (const f of [0, 24, 48]) { const r = solved(f); s = setKey(s, U, "rig.root.y", f, r.root?.y ?? 0);
      for (const b of r.bones) { s = setKey(s, U, "rig.r." + b.id, f, Math.round((r.pose[b.id] ?? 0) * 100) / 100); if (two) s = setKey(s, U, "rig.f." + b.id, f, Math.round((r.fw?.[b.id] ?? 0) * 100) / 100); } }
    s = note(s, "2D MOTION KEY EDITOR (Shift + K) - LEFT: every hand / foot locked (🔒, or Ctrl + click it): the 🤸 Pose keys are RED, so the locked hand goes to\nthe next key in a STRAIGHT line and the feet stay put while the hips go down (Keep End Effector Angle on: the shoes stay flat). RIGHT: the same poses keyed\nwithout locks (GREY keys): in between each bone only turns, so the hand swings in an arc and the feet slide. Open the editor and scrub frames 0-24.");
    { const nid = s.root[s.root.length - 1]; s = { ...s, nodes: { ...s.nodes, [nid]: { ...s.nodes[nid], t: { ...s.nodes[nid].t, y: 190 } } } }; }      // the note at the top: the Bens stand below it
    return { scene: applyPose(s, 12), select: L }; } },
  { id: "sprites", title: "30 · Sprite Editor + Hand Pose: Ben punches (a Fist key), waves (Auto Hand Flip: his palm), thumbs up (library hand)", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 84 } };
    const a = addLayeredCharacter(s); s = a.scene; const id = a.id;
    s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], name: "Ben", t: { ...s.nodes[id].t, x: s.frame.w * 0.5, y: s.frame.h * 0.97, sx: (s.nodes[id].t.sx ?? 1) * 0.85, sy: (s.nodes[id].t.sy ?? 1) * 0.85 } } } };
    s = setRig(applyRigs(s), id, (r) => ({ ...r, view: 45 }));
    const R = rigOf(s.nodes[id])!, part = (b: string) => R.parts.find((p) => p.bone === b)!.node, hR = part("haR"), hL = part("haL");
    const pose = (f: number, v: Record<string, number>) => { for (const [k, x] of Object.entries(v)) s = setKey(s, id, k, f, x); };
    const rest = { "rig.r.uaR": 0, "rig.f.uaR": 0, "rig.r.faR": 0, "rig.f.faR": 0, "rig.r.uaL": 0, "rig.r.faL": 0 };
    // 0-30 a punch: the right arm straight out in front; a Fist key just before it lands (Sprite Editor), Auto again after
    pose(0, rest); pose(10, rest); pose(18, { ...rest, "rig.f.uaR": 90 }); pose(26, { ...rest, "rig.f.uaR": 90 }); pose(32, rest);
    s = SE.addSheetEl(s, id, hR, "Fist"); s = SE.keyElement(s, id, hR, 12, { sheet: "Fist" }); s = SE.keyElement(s, id, hR, 30, null);
    // 36-58 a wave: the arm up beside his head, the forearm swinging - no key on the hand: Auto Hand Flip shows his palm
    pose(38, { ...rest, "rig.r.uaR": 150, "rig.r.faR": 25 }); pose(44, { ...rest, "rig.r.uaR": 150, "rig.r.faR": 5 }); pose(50, { ...rest, "rig.r.uaR": 150, "rig.r.faR": 30 }); pose(56, rest);
    // 62-84 a thumbs up with the left hand: library hand 34 (Hand Pose Editor › Sign), Auto at the end
    pose(62, rest); pose(68, { ...rest, "rig.r.uaL": -40, "rig.r.faL": -110 }); pose(80, { ...rest, "rig.r.uaL": -40, "rig.r.faL": -110 });
    s = SE.keyElement(s, id, hL, 66, { lib: "hands", i: 33 }); s = SE.keyElement(s, id, hL, 82, null);
    s = note(s, "SPRITE EDITOR (Alt+S) + HAND POSE EDITOR (Alt+H) - 0-30: a punch, his right hand keyed to Fist at 12 (Ben's sheet drawing; the 🖐 Sprites row says Fist), Auto at 30.\n36-58: a wave with NO hand key - Auto Hand Flip (Import 3D Motion › Hand) shows his Palm because the palm turns to the camera. 62-84: a thumbs up - library hand 34 (Sign) on his\nleft hand. Select Ben › Alt+S: every drawing of the hand, click one = a key; Alt+H: Hands Facing, gestures by style.");
    { const nid = s.root[s.root.length - 1]; s = { ...s, nodes: { ...s.nodes, [nid]: { ...s.nodes[nid], t: { ...s.nodes[nid].t, y: 150 } } } }; }
    return { scene: applyPose(s, 22), select: id }; } },
  { id: "layers", title: "31 · Layer Editor: Ben puts his hands behind his back (a Bottom key), then crosses his arms and swaps the top one", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 72 } };
    const a = addLayeredCharacter(s); s = a.scene; const id = a.id;
    s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], name: "Ben", t: { ...s.nodes[id].t, x: s.frame.w * 0.5, y: s.frame.h * 0.97, sx: (s.nodes[id].t.sx ?? 1) * 0.85, sy: (s.nodes[id].t.sy ?? 1) * 0.85 } } } };
    s = setRig(applyRigs(s), id, (r) => ({ ...r, view: 0 }));
    const pose = (f: number, k: number, x: number, y: number) => { for (const [p, v] of [["rig.r.uaR", -x * k], ["rig.r.faR", -y * k], ["rig.r.uaL", x * k], ["rig.r.faL", y * k]] as const) s = setKey(s, id, p, f, v); };
    // 0-24: the hands go from his sides to behind his back - one Move to Bottom key on both arms (whole limbs) at 12, when they pass his hips
    pose(0, 0, 12, 95); pose(24, 1, 12, 95); pose(30, 1, 12, 95);
    const kid = (n: string) => (s.nodes[id] as { children: string[] }).children.find((c) => s.nodes[c]?.name === n)!;
    s = LK.layerMove(applyPose(s, 12), id, kid("arm_L"), "bottom", 12, true).scene; s = LK.layerMove(applyPose(s, 12), id, kid("arm_R"), "bottom", 12, true).scene;
    // 36-72: Release, then the arms cross on his chest; at 54 Send to Front on Arm R: the right forearm over the left
    pose(36, 0, 12, 95); pose(46, 1, 20, 125); pose(72, 1, 20, 125);
    s = LK.keyLay(s, id, 36, "");
    s = LK.layerMove(applyPose(s, 54), id, kid("arm_R"), "front", 54, true).scene;
    s = note(s, "LAYER EDITOR (Alt+L) - 0-30: his hands go behind his back: the same 2D pose as arms crossed on his belly, so a ⤓ Move to Bottom key on both arms at 12\n(Move the whole limb: arm + hand) says 'behind'. 36: ↺ Release All. 46-72: arms crossed; at 54 ▲ Send to Front on Arm R puts the right forearm over the left.\nThe ⧉ Layer keys row says what each key does. Select Ben › Alt+L: the parts front to back, auto or held.");
    { const nid = s.root[s.root.length - 1]; s = { ...s, nodes: { ...s.nodes, [nid]: { ...s.nodes[nid], t: { ...s.nodes[nid].t, y: 150 } } } }; }
    return { scene: applyPose(s, 24), select: id }; } },
  { id: "bonehands", title: "32 · Bone hands: Ben's right hand closes smoothly into a fist and points; the left waves open", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 72 } };
    const a = addLayeredCharacter(s); s = a.scene; const id = a.id;
    s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], name: "Ben", t: { ...s.nodes[id].t, x: s.frame.w * 0.5, y: s.frame.h * 0.97, sx: (s.nodes[id].t.sx ?? 1) * 0.85, sy: (s.nodes[id].t.sy ?? 1) * 0.85 } } } };
    s = setRig(applyRigs(s), id, (r) => ({ ...r, view: 0 }));
    const R = rigOf(s.nodes[id])!, part = (b: string) => R.parts.find((p) => p.bone === b)!.node, hR = part("haR"), hL = part("haL");
    s = SE.setBoneHand(SE.setBoneHand(s, id, hR, true), id, hL, true);      // ✋ Make bone hands from Ben's hand
    const pose = (f: number, v: Record<string, number>) => { for (const [k, x] of Object.entries(v)) s = setKey(s, id, k, f, x); };
    const rest = { "rig.r.uaR": 0, "rig.r.faR": 0, "rig.r.uaL": 0, "rig.r.faL": 0 };
    // right hand held out in front of him (palm toward us), 0-24 Open -> Fist over 12 frames, 36 Point, 60 Relaxed
    pose(0, { ...rest, "rig.r.uaR": -70, "rig.r.faR": -60 }); pose(66, { ...rest, "rig.r.uaR": -70, "rig.r.faR": -60 });
    s = SE.keyFingers(s, id, hR, 0, BH_GESTURES.Open); s = SE.keyFingers(s, id, hR, 6, BH_GESTURES.Open); s = SE.keyFingers(s, id, hR, 18, BH_GESTURES.Fist); s = SE.keyFingers(s, id, hR, 30, BH_GESTURES.Fist);
    s = SE.keyFingers(s, id, hR, 38, BH_GESTURES.Point); s = SE.keyFingers(s, id, hR, 54, BH_GESTURES.Point); s = SE.keyFingers(s, id, hR, 66, BH_GESTURES.Relaxed);
    // left hand: a wave, fingers open and spread - no Hands Facing key: Auto Hand Flip turns the palm to the camera
    pose(0, { "rig.r.uaL": 0, "rig.r.faL": 0 }); pose(10, { "rig.r.uaL": -150, "rig.r.faL": -25 }); pose(18, { "rig.r.uaL": -150, "rig.r.faL": -5 }); pose(26, { "rig.r.uaL": -150, "rig.r.faL": -30 }); pose(34, { "rig.r.uaL": -150, "rig.r.faL": -5 }); pose(44, { "rig.r.uaL": 0, "rig.r.faL": 0 });
    s = SE.keyFingers(s, id, hL, 0, BH_GESTURES.Relaxed); s = SE.keyFingers(s, id, hL, 10, BH_GESTURES.Open); s = SE.keyFingers(s, id, hL, 34, BH_GESTURES.Open); s = SE.keyFingers(s, id, hL, 44, BH_GESTURES.Relaxed);
    s = note(s, "BONE HANDS (Pose › Hands & feet › Hands: Bone hand; ✋ Hand Pose Editor Alt+H) - his right hand: Open at 6 -> Fist at 18, the fingers close joint by joint\n(no pop like a sprite), Point at 38, Relaxed at 66. His left hand waves Open: no Hands Facing key, Auto Hand Flip turns the palm to us. The ✋ Fingers rows name each key.\nScrub frames 6-18 to see the fist close; Alt+H to change a gesture or curl one finger.");
    { const nid = s.root[s.root.length - 1]; s = { ...s, nodes: { ...s.nodes, [nid]: { ...s.nodes[nid], t: { ...s.nodes[nid].t, y: 150 } } } }; }
    return { scene: applyPose(s, 12), select: id }; } },
  { id: "mymotions", title: "33 · 3D-9: Ben walks and turns from front to side (projection keys); Ben's kneel saved and put on a short kid (retargeted)", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 72 } };
    const a = addLayeredCharacter(s); s = a.scene; const id = a.id;
    s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], name: "Ben", t: { ...s.nodes[id].t, x: s.frame.w * 0.2, y: s.frame.h * 0.97, sx: (s.nodes[id].t.sx ?? 1) * 0.8, sy: (s.nodes[id].t.sy ?? 1) * 0.8 } } } };
    const k = addStickPerson(s, s.frame.w * 0.78, s.frame.h * 0.97, s.frame.h * 0.32, "Kid"); s = k.scene;
    const L3 = toLib3D(LIB as unknown as MotionLib), src = (anim: string): M3.M3Source => ({ kind: "lib", anim: L3.anims.find((q) => q.id === anim)! });
    // Ben: Walk x2 with two ◆ projection keys in the clip (0 at its frame 0, 90 at 20): he turns from the front to the side as he walks
    const w = MCO.bakeMClip(s, id, src("walk"), { kind: "lib", id: "walk", d3: true }, { ...M3.M3_DEFAULT, proj: 0, blend: 0, loops: 2, start: 0, pk: [{ f: 0, v: 0, i: "linear" }, { f: 20, v: 90, i: "linear" }] }, 0, "Walk (turns 0 → 90)")!;
    s = MCO.settleClips(MC.putMClips(s, [{ ...w, id: "mc33walk" }]), id);
    // Ben's Kneel Down saved as a ★ My 3D motion, then dropped on the kid: the hip drop scaled by his short legs (he kneels ON the floor)
    const kn = MCO.bakeMClip(s, id, src("t3_kneeldown"), { kind: "lib", id: "t3_kneeldown", d3: true }, { ...M3.M3_DEFAULT, proj: 45, blend: 0, loops: 1, start: 0 }, 0, "Kneel Down")!;
    const saved = MM.motionFromClip(s, kn, MM.MINC_ALL).m, onKid = MM.clipFromMotion(s, k.id, saved, { id: "ex33", name: "Ben kneels (saved)" }, 30).clip!;
    s = MCO.settleClips(MC.putMClips(s, [...MC.mclipsOf(s), { ...onKid, id: "mc33kneel" }]), k.id);
    s = note(s, "3D-9 - BEN: one Walk clip with ◆ projection keys (🎞 Motion clip window › ◆ Projection): 0° at its frame 0, 90° at 20 - he turns from the front to the side as he walks (diamonds on the clip bar).\nKID: Ben's Kneel Down saved (right-click a clip › ★ Save to My 3D motions) and put on the kid at 30: bone turns copied, the hip drop scaled by leg length (x0.27) - he kneels on the floor.\nTry: right-click Ben's clip › ⧉ Multi-angle copies… · Pose › Animation 3D › ★ My 3D motions · 📂 FBX file (Mixamo, with fingers) · 🧊 3D View (Alt+V) with example 6.");
    { const nid = s.root[s.root.length - 1]; s = { ...s, nodes: { ...s.nodes, [nid]: { ...s.nodes[nid], t: { ...s.nodes[nid].t, y: 150 } } } }; }
    return { scene: applyPose(s, 14), select: id }; } },
  { id: "fbben", title: "34 · 3D-B: free-bone Ben (layers + bones, no rig) walks, waves and kneels from 3D motions - Human bones, end effectors, Custom Rig GUI", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 100 } };
    // Ben's layers (head, body, arms, legs, hands, feet) as a free-bone character: 🧍 Human bones from the layer names, then 3D motions as clips on the bone rows
    const r = svgPartGroups(s, LAYERED_CHARACTER_SVG, s.frame.w * 0.5, s.frame.h * 0.95, s.frame.h * 0.7); s = r.scene;
    const g = groupNodes(s, r.ids, "Ben (free bones)"); s = humanBones(makeBoneChar(g.scene, g.id!), g.id!).scene; const id = g.id!;
    const L3 = toLib3D(LIB as unknown as MotionLib), src = (anim: string): M3.M3Source => ({ kind: "lib", anim: L3.anims.find((q) => q.id === anim)! }), o = (p: Partial<M3.M3Opts>): M3.M3Opts => ({ ...M3.M3_DEFAULT, proj: 0, blend: 0, loops: 1, start: 0, turnWith: false, zOn: false, ...p });
    const put = (anim: string, at: number, name: string, p: Partial<M3.M3Opts>, cid: string) => { const c = bakeFbClip(s, id, src(anim), { kind: "lib", id: anim, d3: true }, o(p), at, name); if (c) s = MCO.settleClips(MC.putMClips(s, [...MC.mclipsOf(s), { ...c, id: cid }]), id); };
    put("walk", 0, "Walk", { loops: 2 }, "mc34walk"); put("wave", 48, "Wave", {}, "mc34wave"); put("t3_kneeldown", 74, "Kneel Down", {}, "mc34kneel");
    s = note(s, "3D-B - FREE-BONE BEN: his layers with bones (Animate › 🦴 Bone Editor › 🧍 Human body › Human bones from layer names: 16 bones in one body, red rings = end effectors).\nThree 3D motions put on him as clips (🎥 3D Motion…, drawn at Front 0): Walk x2 at 0, Wave at 48, Kneel Down at 74 - each bone turns as the 3D skeleton does on screen,\nlimbs toward the camera look shorter, the hip drops. Double-click a clip on the 🎥 Motion row to change it; 📷 Custom Rig GUI = the dummy in the 🤸 Motion Key Editor.");
    { const nid = s.root[s.root.length - 1]; s = { ...s, nodes: { ...s.nodes, [nid]: { ...s.nodes[nid], t: { ...s.nodes[nid].t, y: 150 } } } }; }
    return { scene: applyPose(s, 10), select: id }; } },
  { id: "pilot", title: "35 · Motion Pilot: Ben walks under the mouse and back (Move X, Flip, Walk by mouse movement), five butterflies follow a leader (Turn + Flock)", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 150 } };
    // Ben: a take recorded along a drawn mouse path (what 🕹 Motion Pilot › Walk under the cursor + ● Record makes): right, a stop, back
    const a = addLayeredCharacter(s); s = a.scene; const id = a.id;
    s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], name: "Ben", t: { ...s.nodes[id].t, x: s.frame.w * 0.2, y: s.frame.h * 0.98, sx: s.nodes[id].t.sx * 0.8, sy: s.nodes[id].t.sy * 0.8 } } } };
    const L3 = toLib3D(LIB as unknown as MotionLib), walk = L3.anims.find((q) => q.id === "walk")!, W = s.frame.w;
    const ob = { ...PILOT_DEFAULT, mx: 1, my: 0, faceOn: true, face: "flip" as const, motion: true, mKind: "lib" as const, mId: "walk", mName: "Walk", trig: "move" as const, mSpeed: 3 }, sb = { ...PUPPET_DEFAULT, lazy: 35 };      // Transform: Move X only + Face Cursor Flip; Motion: Walk by mouse movement
    const bx = (i: number) => (i < 64 ? i * 9 : i < 76 ? 63 * 9 : (63 - (i - 76)) * 9);
    s = pilotPath(s, [id], ob, sb, { kind: "lib", src: { kind: "lib", anim: walk }, id: "walk", name: "Walk" }, 0, 140, (i) => ({ x: W * 0.2 + bx(i), y: 300, click: false })).scene;
    // five butterflies (Props › Spring Library sample: wings flap on springs), Flock: the leader flies a loop, the others follow it 6 frames apart
    const bf = SPRING_SAMPLES.find((q) => q.id === "butterfly")!, ids: Id[] = [];
    for (let i = 0; i < 5; i++) { const r = addSpringSample(s, bf, W * 0.3 - i * 60, s.frame.h * 0.3 + (i % 2) * 30, 0.42 - i * 0.03); s = r.scene; s = { ...s, nodes: { ...s.nodes, [r.id]: { ...s.nodes[r.id], name: "Butterfly " + (i + 1) } } }; ids.push(r.id); }
    for (const b of ids) s = { ...s, nodes: { ...s.nodes, [b]: { ...s.nodes[b], extra: { ...(s.nodes[b].extra ?? {}), pilotFwd: 0 } } } };      // Set Forward Angle 0° on each butterfly (drawn pointing up)
    const of = { ...PILOT_DEFAULT, faceOn: true, face: "turn" as const, smooth: 5, wm: true, wy0: -1.2, wy1: 1.2, wmLen: 10, wMouse: true, leader: ids[0], members: ids.slice(1), delay: "uniform" as const, delayF: 6 }, sf = { ...PUPPET_DEFAULT, lazy: 25 };      // Transform: Move X / Y, Face Cursor Turn (drawn pointing up: Forward Angle 0); Wave: a flutter that runs with the mouse; Flock: Uniform 6
    s = pilotPath(s, ids, of, sf, null, 0, 140, (i) => ({ x: W * 0.3 + i * 7, y: s.frame.h * 0.3 - Math.sin(i / 13) * 120, click: false })).scene;
    s = note(s, "MOTION PILOT - Animate › 🕹 Motion Pilot (Ctrl+M): the mouse puppets the selected character or object. ● Record + Space = transform KEYS on its rows + one \"🕹 Puppet Clip\" on its 🎥 Motion row.\nBen: Transform Move X 1.0 / Y 0, Face Cursor Flip; Motion: Walk by Use Mouse Movement (his standing foot stays planted). Butterflies: Face Cursor Turn (Forward Angle 0°: drawn pointing up), Wave Move Amplitude, Flock Uniform 6 - the leader flies, the others follow.\nPlay it; select Ben, 🕹 Motion Pilot, 👁 Preview, Space, move the mouse - or right-click one of his Position X keys › Convert to Path.");
    { const nid = s.root[s.root.length - 1]; s = { ...s, nodes: { ...s.nodes, [nid]: { ...s.nodes[nid], t: { ...s.nodes[nid].t, y: 110 } } } }; }      // the note above the scene (not over Ben)
    return { scene: applyPose(s, 40), select: id }; } },
  { id: "pilot2", title: "36 · Motion Pilot samples: bubbles fade in on a click one after another (Flock), a flame of 4 pictures, a jellyfish (Scale + Wave) whose take was converted to a path", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 150 } }; const W = s.frame.w, H = s.frame.h;
    // five bubbles, invisible at first: Motion = the elastic "Fade In" on Use Mouse Click › Click to play; Flock Uniform 8 = they appear one after another
    const bub = SPRING_SAMPLES.find((q) => q.id === "bubble")!, fade = ELASTIC.find((a) => a.id === "el_fadein")!, ids: Id[] = [];
    for (let i = 0; i < 5; i++) { const r = addSpringSample(s, bub, W * 0.14 + i * 80, H * 0.42 + (i % 2) * 50, 0.55 - i * 0.04); s = r.scene; s = { ...s, nodes: { ...s.nodes, [r.id]: { ...s.nodes[r.id], name: "Bubble " + (i + 1), opacity: 0 } } }; ids.push(r.id); }
    s = pilotPath(s, ids, { ...PILOT_DEFAULT, wm: true, wx0: -0.6, wx1: 0.6, wy0: 0, wy1: 0, wmLen: 30, motion: true, mKind: "anim", mId: fade.id, mName: fade.name, trig: "click", click: "play", leader: ids[0], members: ids.slice(1), delay: "uniform", delayF: 8 }, { ...PUPPET_DEFAULT, lazy: 30 }, { kind: "anim", anim: fade }, 0, 140, (i) => ({ x: W * 0.14 + i * 3, y: H * 0.42 - i * 1.6, click: i === 10 })).scene;
    // a flame of 4 pictures (four fires from the Fire generator in one group): Motion = Picture sequence by Use Mouse Movement - the pictures change while it is carried
    const fl: Id[] = []; for (let k = 0; k < 4; k++) { const r = addGenerator(s, defaultSpec("fire", "single", undefined, { seed: 500 + k * 91, points: [{ x: W * 0.5, y: H * 0.93, s: 1.7, seed: 100 + k * 37 }] }), "Flame picture " + (k + 1)); s = r.scene; fl.push(r.id); }
    const fg = groupNodes(s, fl, "Flame (4 pictures)"); s = fg.scene;
    if (fg.id) s = pilotPath(s, [fg.id], { ...PILOT_DEFAULT, mx: 1, my: 0, motion: true, mKind: "seq", mId: "seq", mName: "Picture sequence", trig: "move", mSpeed: 3 }, { ...PUPPET_DEFAULT, lazy: 20 }, { kind: "seq" }, 0, 140, (i) => ({ x: W * 0.5 + Math.sin(i / 22) * W * 0.11, y: H * 0.9, click: false })).scene;
    // a jellyfish swims up and away: Scale W 1.2 on -Y (smaller as the mouse goes up = depth), Wave sway; then its position keys › Convert to Path
    const jl = SPRING_SAMPLES.find((q) => q.id === "jelly")!, jr = addSpringSample(s, jl, W * 0.8, H * 0.8, 0.75); s = { ...jr.scene, nodes: { ...jr.scene.nodes, [jr.id]: { ...jr.scene.nodes[jr.id], name: "Jellyfish" } } };
    s = pilotPath(s, [jr.id], { ...PILOT_DEFAULT, scale: true, sw: 1.2, swAx: "-y", uni: true, wr: true, wr0: -6, wr1: 6, wrLen: 30 }, { ...PUPPET_DEFAULT, lazy: 45 }, null, 0, 140, (i) => ({ x: W * 0.8 - Math.sin(i / 26) * W * 0.09, y: H * 0.8 - i * 3.2, click: false })).scene;
    const cp = takeToPath(s, jr.id); if (cp) s = cp.scene;
    s = note(s, "MOTION PILOT SAMPLES - BUBBLES: Motion › Blend Motion = Fade In (Elastic motions), Use Mouse Click › Click to play, Flock Uniform 8: one click at frame 10, they appear one after another.\nFLAME: a group of 4 fire pictures; Blend Motion = Picture sequence, Use Mouse Movement - the pictures change while it is carried (its Picture row on the timeline).\nJELLYFISH: Scale W 1.2 on -Y (smaller as the mouse goes up), Wave Rotate; its position keys were converted to the green path (right-click a position key › Convert to Path) - select it: 🕹 Motion Pilot › Path Properties.");
    { const nid = s.root[s.root.length - 1]; s = { ...s, nodes: { ...s.nodes, [nid]: { ...s.nodes[nid], t: { ...s.nodes[nid].t, y: 110 } } } }; }
    return { scene: applyPose(s, 70), select: jr.id }; } },
  { id: "pilot3", title: "37 · Motion Pilot: a cartoon car drives under the mouse and back - Move X, Flip, Y-axis Vibration (engine), its two tires turn (Rotating tires by mouse movement)", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 150 } }; const W = s.frame.w, H = s.frame.h, gy = H * 0.86, ink = "#26262e";
    const road = { ...makeShape({ type: "rect", w: W + 200, h: H - gy + 60, r: 0 }, W / 2, gy + (H - gy) / 2 + 20, "#6c6f78", "Road"), stroke: null } as ShapeNode;
    const line = makeShape({ type: "path", d: Array.from({ length: 12 }, (_, i) => `M ${i * 180 - 40} 0 L ${i * 180 + 60} 0 L ${i * 180 + 60} 10 L ${i * 180 - 40} 10 Z`).join(" ") }, 0, gy + 60, "#f1f1e6", "Road lines");
    s = addNodes(s, [road, line]);
    // the car: one group at its ground centre (Flip turns it there); the parts are drawn around (0, 0)
    const sh = (nm: string, g: ShapeNode["geom"], x: number, y: number, c: string, sw = 5): ShapeNode => ({ ...makeShape(g, x, y, c, nm), stroke: sw ? { color: ink, width: sw } : null } as ShapeNode);
    const grp = (nm: string, x: number, y: number): GroupNode => ({ id: "g" + Math.random().toString(36).slice(2, 9), kind: "group", name: nm, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, children: [] });
    const car = grp("Car", W * 0.22, gy); s = addNodes(s, [car]);
    const shadow = { ...sh("Shadow", { type: "ellipse", rx: 300, ry: 22 }, 0, 4, "#000000", 0), opacity: 0.22 } as ShapeNode;
    const body = sh("Body", { type: "path", d: "M -290 -60 C -300 -110 -290 -150 -250 -160 L -170 -168 C -140 -230 -100 -262 -20 -265 L 70 -265 C 120 -262 150 -230 185 -170 L 250 -160 C 295 -150 305 -110 296 -62 C 292 -48 280 -42 265 -42 L -268 -42 C -282 -42 -288 -50 -290 -60 Z" }, 0, 0, "#e2463c");
    const arches = sh("Arches", { type: "path", d: "M -232 -42 C -232 -81.8 -199.8 -114 -160 -114 C -120.2 -114 -88 -81.8 -88 -42 Z M 98 -42 C 98 -81.8 130.2 -114 170 -114 C 209.8 -114 242 -81.8 242 -42 Z" }, 0, 0, "#3a1714", 0);
    const win = sh("Windows", { type: "path", d: "M -150 -172 C -125 -220 -95 -244 -35 -246 L -35 -172 Z M -15 -172 L -15 -246 L 62 -246 C 100 -244 125 -218 160 -172 Z" }, 0, 0, "#a9dcf2", 4);
    const shine = { ...sh("Window shine", { type: "path", d: "M -110 -190 L -80 -232 L -66 -232 L -96 -190 Z M 20 -196 L 44 -236 L 56 -236 L 32 -196 Z" }, 0, 0, "#ffffff", 0), opacity: 0.7 } as ShapeNode;
    const door = sh("Door line", { type: "path", d: "M -25 -168 L -25 -50 M -28 -120 L -28 -118 M 150 -165 L 150 -50" }, 0, 0, "#e2463c", 3);
    const handle = sh("Door handle", { type: "rect", w: 34, h: 9, r: 4 }, -60, -128, "#f4f4f4", 3);
    const head = sh("Headlight", { type: "ellipse", rx: 18, ry: 14 }, 278, -122, "#ffe774", 4);
    const tail = sh("Tail light", { type: "rect", w: 16, h: 30, r: 5 }, -286, -118, "#ff3b3b", 4);
    const bumpF = sh("Bumper front", { type: "rect", w: 60, h: 18, r: 8 }, 280, -54, "#c9ccd3", 4), bumpB = sh("Bumper back", { type: "rect", w: 60, h: 18, r: 8 }, -282, -54, "#c9ccd3", 4);
    const tireB = grp("Tire back", -160, -42), tireF = grp("Tire front", 170, -42);
    s = addNodes(s, [shadow, arches, body, win, shine, door, handle, head, tail, bumpF, bumpB, tireB, tireF], car.id);
    // a tire: rubber, a silver hubcap with 5 spokes and a red dot (so the roll can be seen)
    const kids = (): ShapeNode[] => [sh("Rubber", { type: "ellipse", rx: 58, ry: 58 }, 0, 0, "#2c2c33"), sh("Hubcap", { type: "ellipse", rx: 34, ry: 34 }, 0, 0, "#d6d9e0", 4),
      sh("Spokes", { type: "path", d: Array.from({ length: 5 }, (_, i) => { const a = (i * 72 - 90) * Math.PI / 180, c = Math.cos(a), n = Math.sin(a), q = (r: number, o: number) => `${(c * r - n * o).toFixed(1)} ${(n * r + c * o).toFixed(1)}`; return `M ${q(8, -4)} L ${q(31, -6)} L ${q(31, 6)} L ${q(8, 4)} Z`; }).join(" ") }, 0, 0, "#8a8e98", 0),
      sh("Hub", { type: "ellipse", rx: 9, ry: 9 }, 0, 0, "#5b5f69", 3), sh("Valve dot", { type: "ellipse", rx: 6, ry: 6 }, 0, -46, "#e2463c", 0)];
    s = addNodes(s, kids(), tireB.id); s = addNodes(s, kids(), tireF.id);
    // the take: drives right, waits, backs to the left (Flip faces it the way it goes); Y-axis Vibration = the engine; Rotating tires by mouse movement
    const tires = PROP_MOTIONS.find((q) => q.id === "pm_tires")!;
    const o = { ...PILOT_DEFAULT, mx: 1, my: 0, faceOn: true, face: "flip" as const, wm: true, wx0: 0, wx1: 0, wy0: -0.3, wy1: 0.3, wmLen: 3, motion: true, mKind: "anim" as const, mId: tires.id, mName: tires.name, trig: "move" as const, mSpeed: 3 };
    const bx = (i: number) => (i < 70 ? i * 13 : i < 84 ? 69 * 13 : (69 - (i - 84) * 1.3) * 13);
    s = pilotPath(s, [car.id], o, { ...PUPPET_DEFAULT, lazy: 30 }, { kind: "anim", anim: tires }, 0, 140, (i) => ({ x: W * 0.22 + bx(i), y: gy, click: false })).scene;
    s = note(s, "MOTION PILOT - A CAR: select the Car, 🕹 Motion Pilot (Ctrl+M). Transform Move X 1.0 / Y 0, Face Cursor Flip; Wave › Y-axis Vibration (the engine shakes it a little); Motion › Blend Motion = Prop motions › Rotating tires, Use Mouse Movement:\nits parts named \"Tire front\" and \"Tire back\" turn while it moves (the red dot shows the roll) and stop when the mouse stops. Play it, or ● Record your own take.");
    { const nid = s.root[s.root.length - 1]; s = { ...s, nodes: { ...s.nodes, [nid]: { ...s.nodes[nid], t: { ...s.nodes[nid].t, y: 110 } } } }; }
    return { scene: applyPose(s, 30), select: car.id }; } },
  { id: "scenepilot", title: "38 · Motion Pilot › 🌿 Scene: a windy meadow - three mouse swipes = gusts through the grass and trees, a click = a camera jolt, the clouds drift after the mouse; Ben stands in it", make: () => {
    let s: Scene = quickScene("meadow", "day", base()); s = { ...s, anim: { ...newAnim(), fps: 24, frames: 150 }, wind: { ...s.wind, strength: 0.25, direction: 1 } }; const W = s.frame.w, H = s.frame.h;
    const a = addLayeredCharacter(s); s = a.scene; s = { ...s, nodes: { ...s.nodes, [a.id]: { ...s.nodes[a.id], name: "Ben", t: { ...s.nodes[a.id].t, x: W * 0.4, y: H * 0.97, sx: s.nodes[a.id].t.sx * 0.62, sy: s.nodes[a.id].t.sy * 0.62 } } } };
    // the performance (what ● Record + Space keeps, one sample per frame): the cursor drifts, three swipes (press, drag, let go), one click
    const fr: SIn[] = []; let x = W * 0.15, y = H * 0.7;
    const still = (n: number) => { for (let i = 0; i < n; i++) { x += 3; fr.push({ x, y, down: false }); } };
    const swipe = (x0: number, y0: number, x1: number, n: number) => { x = x0; y = y0; for (let i = 0; i < n; i++) { x = x0 + ((x1 - x0) * i) / (n - 1); fr.push({ x, y, down: true }); } };
    still(8); swipe(W * 0.05, H * 0.72, W * 0.95, 22); still(18); swipe(W * 0.9, H * 0.6, W * 0.2, 14); still(16); fr.push({ x, y, down: true }, { x, y, down: true }); still(20); swipe(W * 0.1, H * 0.8, W * 0.9, 34); still(10);
    s = sceneTake(s, fr, { ...SCENE_DEFAULT, light: false, wStr: 1.2, gustW: 350, calm: 30, skyLazy: 80 }, 0).scene;
    s = note(s, "MOTION PILOT › 🌿 SCENE - Animate › 🕹 Motion Pilot (Ctrl+M) › 🌿 Scene: the mouse drives the scenery; nothing needs to be selected. ● Record + Space, then swipe / click / move; Space stops.\nHere: Wind (Swipe = a gust) 1.2, width 350, calm 30 · Shake (Click = a burst) · Sky (clouds follow, Lazy 80). Play it: the gusts run through the grass the way they were swiped. The events are on the timeline's 🌿 Scene take row (drag a marker to move a gust).");
    { const nid = s.root[s.root.length - 1]; s = { ...s, nodes: { ...s.nodes, [nid]: { ...s.nodes[nid], t: { ...s.nodes[nid].t, y: 110 } } } }; }
    return { scene: applyPose(s, 0), select: a.id }; } },
  { id: "facemodel", title: "39 · Face model (0.8): one front drawing turns in 360 on a ball (Auto turn) + a face on a cup turns on its ball", make: () => {
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 144 } };
    const q = addQuickFaceChar(s, s.frame.w * 0.36, s.frame.h * 0.95); s = q.scene;
    s = keys(s, q.id, "rig.hx", [[0, 0], [24, 1], [48, 2], [72, 0], [96, -1], [120, -2], [144, 0]]);      // right to the profile, round the back, back to the front, the left side
    s = keys(s, q.id, "rig.hy", [[0, 0], [60, 0], [66, 0.7], [76, 0], [130, 0], [136, -0.6], [144, 0]]);
    const cup: ShapeNode = { id: "cup", kind: "shape", name: "Cup", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: s.frame.w * 0.7, y: s.frame.h * 0.62, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 170, h: 200, r: 18 }, fill: { type: "solid", color: "#e8eef8" }, stroke: { color: "#2a2a30", width: 3 } };
    s = addNodes(s, [cup]); const c = addFaceTo(s, "cup", "chibi")!; s = c.scene;
    s = keys(s, c.id, "face.turn", [[0, 0], [36, 60], [72, 0], [108, -60], [144, 0]]);
    s = note(s, "FACE MODEL - the head on the left is ONE front drawing of named layers (Hair back / front, Ears, Face, Eyes, Brows, Nose, Mouth, Blush), no views drawn:\nFace › 🔄 360 Head Creator › Auto turn (on a ball) turns it round in 360 - the eyes and mouth slide round the head and go behind it, the nose sticks out,\nthe front hair bends round, the ears go behind. Elements: each layer's role / depth / turn. Fill all points from Auto turn = every point set, to fine-tune.\nThe cup's face (Face step on an object) turns on its own ball with its Turn key. Max / Mia: their drawn views turn on the ball between the angles.");
    return { scene: s, select: q.id }; } },
];
// the example as a document (posed at frame 0)
export function exampleDoc(ex: CharExample): { doc: Doc; select: Id } {
  const r = ex.make(), d = newDoc(ex.title.replace(/^\d+ · /, "Example: "));
  return { doc: { ...d, scene: applyPose(r.scene, 0) }, select: r.select };
}
