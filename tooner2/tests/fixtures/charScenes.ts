// Character examples (owner, 2026-12-02: "provide complete examples of how every feature works"): each opens in a NEW tab, plays on the
// timeline and has a note on the canvas saying what to watch and which control does it.
import type { Doc, GroupNode, Id, Scene, SceneNode, ShapeNode } from "../../src/core/types";
import { addNodes, emptyScene, makeShape, newDoc } from "../../src/core/doc";
import { addStickPerson } from "../../src/core/stickPerson";
import { applyPose, newAnim, setKey } from "../../src/core/anim";
import { poseBones, rigOf, setPartSkin, setRig, type Rig } from "../../src/core/rig";
import { groundAt } from "../../src/core/stage";
import { applyLibAnim, type MotionLib } from "../../src/core/motionLib";
import { addProp } from "../../src/core/props";
import { affApply, worldAff } from "../../src/core/geom";
import LIB from "../../src/data/stickrigLib.json";
import { applyWorldTemplate } from "../../src/world/templates";
import { importCharacter, rigSelection } from "../../src/modes/character";
import { attachTo, autoAttachByNames } from "../../src/core/charImport";
import { SAMPLE_CHARACTER_SVG } from "../../src/data/sampleCharacter";
import { groupNodes } from "../../src/core/doc";
import { PILOT_DEFAULT, PUPPET_DEFAULT } from "../../src/core/pilot";
import { pilotPath } from "../../src/core/pilotRun";
import { ELASTIC, PROP_MOTIONS } from "../../src/core/objAnims";
import { takeToPath } from "../../src/core/takePath";
import { addGenerator, defaultSpec } from "../../src/gen/generate";
import { SPRING_SAMPLES, addSpringSample } from "../../src/core/springSamples";

export const PAPER = "#ece6d8";
export function base(): Scene { const s = emptyScene(); return { ...s, frame: { ...s.frame, bg: PAPER }, anim: newAnim() }; }
export function note(s: Scene, text: string, dark = false): Scene {
  const n = makeShape({ type: "text", text, size: 26, align: "left", lead: 1.25 }, 60, s.frame.h - 140, dark ? "#ffffff" : "#23232b", "Note") as ShapeNode;      // at the bottom (the tool hint covers the top left)
  return addNodes(s, [{ ...n, depth: 0, stroke: dark ? { color: "#1b2233", width: 5 } : null }]);
}
export const keys = (s: Scene, id: Id, prop: string, kv: [number, number][]) => kv.reduce((q, [f, v]) => setKey(q, id, prop, f, v), s);
export const frames = (s: Scene, n: number): Scene => ({ ...s, anim: { ...s.anim!, frames: n } });
export const by = (s: Scene, ch: Id, nm: string) => Object.values(s.nodes).find((n) => n.parent === ch && n.name === nm)!.id;

// A1 speed test: one filled limb shape over two bones (upper + lower) in place of the two stick lines, skinned (bends round the joint)
export function skinLimb(s: Scene, ch: Id, a: string, b: string, w: [number, number, number], fill: string): Scene {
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
export const invA = (m: number[]): [number, number, number, number, number, number] => { const d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
// a speed-test walker: limbs skinned over two bones, a looping 48-frame march (o = frames later)
export function walker(s: Scene, x: number, y: number, H: number, name: string, col: string[], o: number): { scene: Scene; id: Id } {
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
export function plantsRow(s: Scene, n: number, x0: number, y: number, dx: number, tag = "plant"): Scene {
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
  { id: "library", title: "9 · Pose and animation library (665 poses, 164 animations)", make: () => {
    const lib = LIB as unknown as MotionLib, A = (id: string) => lib.anims.find((a) => a.id === id)!;
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 96 } };
    const a = addStickPerson(s, 380, 840, 360); s = setRig(a.scene, a.id, (r) => ({ ...r, view: 90 }));
    s = applyLibAnim(s, a.id, A("walk"), { start: 0, loops: 3 }).scene; s = applyLibAnim(s, a.id, A("wave"), { start: 72, loops: 1 }).scene;
    const b = addStickPerson(s, 1500, 840, 360); s = b.scene;
    s = applyLibAnim(s, b.id, A("celebrate"), { start: 0, loops: 2 }).scene; s = applyLibAnim(s, b.id, A("dance"), { start: 40, loops: 2 }).scene;
    s = frames(s, 104);
    s = note(s, "LIBRARY - Character > Poses and animations: Tooner Studio's 665 poses and 164 animations, with pictures and search.\nLeft: Walk (3 loops, side view - it walks forward by its stride), then Wave. Right: Celebrate, then Dance.\nClick a POSE: the character takes it (Blend %, keyed at the playhead). Click an ANIMATION: its keys go in at the playhead\n(Loops, Speed, Move forward). Side poses / animations also read right from the front (two angles per bone).");
    return { scene: s, select: b.id }; } },
  { id: "props", title: "10 · Props in hands (coffee, broom, sword…)", make: () => {
    const lib = LIB as unknown as MotionLib, A = (id: string) => lib.anims.find((a) => a.id === id)!;
    let s: Scene = { ...base(), anim: { ...newAnim(), fps: 24, frames: 96 } };
    const a = addStickPerson(s, 300, 840, 320); s = setRig(a.scene, a.id, (r) => ({ ...r, view: 90 })); s = addProp(s, a.id, "cup", "haR").scene; s = applyLibAnim(s, a.id, A("walkcoffee"), { start: 0, loops: 4 }).scene;
    const b = addStickPerson(s, 1080, 840, 320); s = setRig(b.scene, b.id, (r) => ({ ...r, view: 90 })); s = addProp(s, b.id, "broom", "haR").scene; s = applyLibAnim(s, b.id, A("sweep"), { start: 0, loops: 4, travel: false }).scene;
    const c = addStickPerson(s, 1560, 840, 320); s = setRig(c.scene, c.id, (r) => ({ ...r, view: 60 })); s = addProp(s, c.id, "sword", "haR").scene; s = applyLibAnim(s, c.id, A("swordcombo"), { start: 0, loops: 1 }).scene; s = applyLibAnim(s, c.id, A("fightidle"), { start: 40, loops: 3 }).scene;
    s = frames(s, 96);
    s = note(s, "PROPS - Character > Props (objects in hands): pick a hand, click a prop (or attach one of your own objects).\nThe prop follows the hand in every pose, view and animation, and goes in front of / behind the body with the arm.\nLeft: Walk with coffee (library). Middle: Sweep with a broom. Right: Sword combo, then fight idle.\nPer prop: move it to the other hand, grip (along / across / turn / size), visible (keyable), detach.");
    return { scene: s, select: c.id }; } },
  { id: "speed", title: "11 · Speed test: bending with bones (mesh)", make: () => {
    let s: Scene = { ...base(), wind: { strength: 0.9, direction: 1, gustSize: 600, gustSpeed: 140 }, anim: { ...newAnim(), fps: 24, frames: 48 } }; const ids: Id[] = [];
    const cols = [["#e0574f", "#3b5b8c"], ["#4f9d5a", "#6b4a2e"], ["#d9a03a", "#444a58"]];
    for (let i = 0; i < 3; i++) { const w = walker(s, 560 + i * 400, 900, 440, `Walker ${i + 1}`, cols[i], i * 6); s = w.scene; ids.push(w.id); }
    s = plantsRow(s, 40, 80, 880, 44);
    s = note(s, "SPEED TEST - three walkers whose arms and legs are ONE shape each over two bones (bend round the elbow / knee), 40 plants in the wind.\nPlay it and watch \"fps\" in the status bar. Bend: mesh = the picture is drawn once and bent on the graphics card (fast, like Cartoon Animator);\nBend: outline = the outline is reshaped every frame (the old way, to compare). ▦ Mesh shows the bend grids.");
    return { scene: s, select: ids[0] }; } },
  { id: "focus", title: "12 · Focus solo: a big scene, one layer soloed", make: () => {
    let s: Scene = { ...base(), wind: { strength: 0.9, direction: 1, gustSize: 600, gustSpeed: 140 }, anim: { ...newAnim(), fps: 24, frames: 48 } }; const ids: Id[] = [];
    const cols = [["#e0574f", "#3b5b8c"], ["#4f9d5a", "#6b4a2e"], ["#d9a03a", "#444a58"], ["#8a5ad0", "#2e5a4a"]];
    for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) { const w = walker(s, 260 + i * 280, 470 + r * 350, 280, `Walker ${r * 6 + i + 1}`, cols[(r * 6 + i) % 4], ((r * 6 + i) * 4) % 48); s = w.scene; ids.push(w.id); }
    for (let r = 0; r < 5; r++) s = plantsRow(s, 40, 40 + r * 9, 480 + r * 85, 47, `p${r}-`);
    s = { ...s, anim: { ...s.anim!, layers: { ...(s.anim!.layers ?? {}), [ids[2]]: { solo: true } } } };
    s = note(s, "FOCUS SOLO - 12 walkers + 200 plants; Walker 3 and this note are SOLOED (◐ on their timeline rows). While a layer is soloed,\nplaying and scrubbing calculate only it and what it needs: the status bar shows \"◐ Focus: 2 of 213 layers computed\".\nTurn ◐ off to see (and time) the whole scene. Export always uses everything.");
    s = { ...s, anim: { ...s.anim!, layers: { ...(s.anim!.layers ?? {}), [s.root[s.root.length - 1]]: { solo: true } } } };      // the note stays visible too
    return { scene: s, select: ids[2] }; } },
  { id: "import", title: "13 · Import an SVG character, attach, bend", make: () => {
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
  { id: "pilot2", title: "14 · Motion Pilot samples: bubbles fade in on a click one after another (Flock), a flame of 4 pictures, a jellyfish (Scale + Wave) whose take was converted to a path", make: () => {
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
  { id: "pilot3", title: "15 · Motion Pilot: a cartoon car drives under the mouse and back - Move X, Flip, Y-axis Vibration (engine), its two tires turn (Rotating tires by mouse movement)", make: () => {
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
];
// the example as a document (posed at frame 0)
export function exampleDoc(ex: CharExample): { doc: Doc; select: Id } {
  const r = ex.make(), d = newDoc(ex.title.replace(/^\d+ · /, "Example: "));
  return { doc: { ...d, scene: applyPose(r.scene, 0) }, select: r.select };
}
