// Phase 14I: a "shot pack" (scene SVG + audio + timeline JSON from the Remotion cartoon) -> one animated Tooner project.
// Pure logic (no DOM, no files): scripts/shots-to-projects.ts reads the pack, this builds the Project + a report.
//
// Conventions of the source engine (see the notes, "14I"): arm FK with L1 / L2, up 0 = hanging, 90 = horizontal outward, positive = clockwise
// on screen (y down); `l` = the screen-left arm = bone *_R, `r` = screen-right arm = bone *_L; the rig art is drawn with up = 9, bend = 0.
// Tooner's bone rotations (fk in rig/skeleton.ts) use the same sign (R(theta) with y down), so a bone's own rotation = target - drawn.
import { defaultCamera } from "./camera";
import { newProject, newRigLayer, uid } from "./project";
import { depthFromOrder, importSvgLayers, vectorLayersFromSvg } from "./vectorLayers";
import type { AudioLayer, FaceKitLayer, Key, Layer, Project, RigLayer, ShapeLayer, SkBone } from "./types";
import { applyExpression } from "../facekit/ops";
import { mouthMap } from "../facekit/lipsync";
import { exprPoseFor } from "../facekit/kit";
import { newFaceKit } from "../facekit/new";
import { splitGroup } from "../rig/bones";
import { humanoidFromJoints } from "../rig/skeleton";
import { importSvg } from "../rig/svg";
import { descendants, makeGroup } from "./groups";
import { groupImported, roleOf } from "./svgGroups";

const R2D = 180 / Math.PI;
export const SRC_L1 = 128, SRC_L2 = 120;     // adult arm lengths of the source rig (art units); the rig's own joints are used for the real build
export const ART_UP = 9;                      // the rig art is drawn with up = 9 degrees, bend = 0
export const REST_STANCE = 40;                // stance = half the distance between the feet; 40 = rest

// ------------------------------------------------------------------ input --
export interface ArmKey { up: number; bend: number }
export interface ShotKey {
  f: number; kind?: string; pose?: string; emotion?: string; talk?: number; x: number; y: number; scale: number; flip?: boolean; sil?: boolean; hold?: string;
  l?: ArmKey; r?: ArmKey; lean?: number; headTilt?: number; headDx?: number; stance?: number; hipShift?: number; chained?: boolean; age?: number; holding?: string;
  [extra: string]: unknown;
}
export interface ShotChar { rig: string; face?: string; keys: ShotKey[] }
export interface ShotCamera { from: { x: number; y: number; z: number }; to: { x: number; y: number; z: number }; dur: number; shake?: { at: number; amp: number; dur: number } | null; linear?: boolean }
export interface ShotJson {
  id: string; part?: string; fps: number; frames: number; audio?: string; scene_svg?: string; camera?: ShotCamera | null;
  labels?: { text: string; f: number }[]; chars?: Record<string, ShotChar>;
}
export interface ShotInput {
  shot: ShotJson;
  sceneSvg: string;
  audio?: { src: string; name: string; dur: number; peaks: number[] } | null;
  bodies: Record<string, string>;     // rig name -> <rig>_rig.svg text
  group?: boolean;                    // 14L: build layer groups (default true; false = the flat 14I layout)
  faces: Record<string, string>;      // face name -> <face>_face.svg text ("" or missing = the premade kit)
}
export interface ShotReport {
  id: string; frames: number; layers: number; groups: number; sceneLayers: number; rigged: number; keys: number; faceKeys: number; cameraKeys: number;
  held: string[]; silhouettes: string[]; labels: string[]; kidFields: string[]; chained: string[]; warnings: string[];
  arms: Record<string, { L1: number; L2: number }>;
}
const KNOWN_KEY = new Set(["f", "kind", "pose", "emotion", "talk", "x", "y", "scale", "flip", "sil", "hold", "l", "r", "lean", "headTilt", "headDx", "stance", "hipShift", "chained", "age", "holding"]);

// ------------------------------------------------------------------ maths --
const rotv = (v: [number, number], deg: number): [number, number] => { const a = deg / R2D, c = Math.cos(a), s = Math.sin(a); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c]; };
/** the source engine's arm FK: character space, y down, positive = clockwise. side "l" (screen left): rot = up, b = bend; "r": rot = -up, b = -bend. */
export function armFK(shoulder: [number, number], side: "l" | "r", up: number, bend: number, L1 = SRC_L1, L2 = SRC_L2): { elbow: [number, number]; hand: [number, number] } {
  const rot = side === "l" ? up : -up, b = side === "l" ? bend : -bend;
  const d1 = rotv([0, L1], rot), d2 = rotv([0, L2], rot + b);
  const elbow: [number, number] = [shoulder[0] + d1[0], shoulder[1] + d1[1]];
  return { elbow, hand: [elbow[0] + d2[0], elbow[1] + d2[1]] };
}
/** where the source puts the hand, for a rig whose arm lengths are taken from its own joints (shoulder -> elbow -> wrist) */
export function ourHand(joints: Record<string, [number, number]>, side: "l" | "r", up: number, bend: number, shoulder?: [number, number]) {
  const S = side === "l" ? "R" : "L", L = armLengths(joints, side);
  return armFK(shoulder || joints["shoulder" + S], side, up, bend, L.L1, L.L2);
}
export function armLengths(joints: Record<string, [number, number]>, side: "l" | "r") {
  const S = side === "l" ? "R" : "L", d = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  return { L1: d(joints["shoulder" + S], joints["elbow" + S]), L2: d(joints["elbow" + S], joints["wrist" + S]) };
}
// angle of a bone as the source measures an arm: from straight down, clockwise positive (R(theta)(0, L) = (-L sin, L cos))
const downAngle = (a: [number, number], b: [number, number]) => Math.atan2(-(b[0] - a[0]), b[1] - a[1]) * R2D;

// ------------------------------------------------------------------- keys --
const EPS: Record<string, number> = { rot: 0.02, px: 0.05, scale: 0.0005 };
/** keys for a channel sampled at the pack's key frames: between keys the value is eased (smooth for long gaps, linear for the 3-frame samples);
 *  flat runs are thinned (a key that equals both neighbours changes nothing); a constant channel is one key (or none when it equals `rest`). */
export function channelKeys(frames: number[], values: number[], fps: number, eps: number, rest: number | null, hold = false): Key<number>[] {
  const out: Key<number>[] = [];
  for (let i = 0; i < frames.length; i++) {
    const prev = out[out.length - 1];
    if (prev && frames[i] === Math.round(prev.t * fps)) { prev.v = values[i]; continue; }
    out.push({ t: frames[i] / fps, v: values[i], ease: "linear" });
  }
  const keep = out.filter((k, i) => i === 0 || i === out.length - 1 || Math.abs(k.v - out[i - 1].v) > eps || Math.abs(k.v - out[i + 1].v) > eps);
  while (keep.length > 1 && Math.abs(keep[keep.length - 1].v - keep[keep.length - 2].v) <= eps) keep.pop();       // the last value holds by itself
  if (keep.length > 1 && keep.every((k) => Math.abs(k.v - keep[0].v) <= eps)) keep.splice(1);
  if (keep.length === 1 && rest !== null && Math.abs(keep[0].v - rest) <= eps) return [];
  keep.forEach((k, i) => { const nx = keep[i + 1]; k.ease = hold ? "hold" : nx && (nx.t - k.t) * fps >= 12 ? "smooth" : "linear"; });
  return keep.length === 1 ? [{ t: 0, v: keep[0].v, ease: "linear" }] : keep;
}
const round = (v: number, n = 3) => Math.round(v * 10 ** n) / 10 ** n;

// ------------------------------------------------------------------ scene --
// parallax of the Remotion layer types (sky 0.02 ... characters / main 1 ... foreground 1.3); other names are spread between their neighbours
const PAR_OF: [RegExp, number][] = [[/^\d*-?background/i, 0.02], [/^\d*-?sky/i, 0.02], [/^\d*-?mid/i, 0.5], [/^\d*-?main/i, 1], [/^\d*-?(fg|fore|front)/i, 1.3]];
export function sceneDepths(names: string[]): number[] {
  const known = names.map((n) => PAR_OF.find(([re]) => re.test(n))?.[1]);
  const out: number[] = [];
  for (let i = 0; i < names.length; i++) {
    if (known[i] !== undefined) { out.push(known[i]!); continue; }
    let a = i - 1, b = i + 1;
    while (a >= 0 && known[a] === undefined) a--;
    while (b < names.length && known[b] === undefined) b++;
    const da = a >= 0 ? known[a]! : undefined, db = b < names.length ? known[b]! : undefined;
    if (da !== undefined && db !== undefined) out.push(round(da + ((db - da) * (i - a)) / (b - a), 3));
    else out.push(da ?? db ?? depthFromOrder(i, names.length));
  }
  for (let i = 1; i < out.length; i++) out[i] = Math.max(out[i], out[i - 1]);      // the SVG's drawing order is kept
  return out;
}

// -------------------------------------------------------------------- rig --
const BONE_OF_PART: [RegExp, (S: string) => string][] = [
  [/^(TORSO|CHEST|SPINE)/, () => "Upper torso"], [/^(HIPS|PELVIS)/, () => "Lower torso"], [/^NECK/, () => "Neck"], [/^HEAD/, () => "Head"],
  [/^ARM_([RL])_UPPER|^ARM_([RL])$/, (S) => "Arm " + S + " 1"], [/^ARM_([RL])_LOWER/, (S) => "Arm " + S + " 2"], [/^HAND_([RL])/, (S) => "Hand " + S],
  [/^LEG_([RL])_UPPER|^LEG_([RL])$/, (S) => "Leg " + S + " 1"], [/^LEG_([RL])_LOWER/, (S) => "Leg " + S + " 2"], [/^FOOT_([RL])/, (S) => "Foot " + S]
];
function buildRig(p: Project, name: string, bodySvg: string): RigLayer {
  const r = newRigLayer(p, importSvg(bodySvg, { split: splitGroup }), name, "front");
  const bones = humanoidFromJoints(r.joints);
  r.skeleton = { bones, library: false };       // keys drive every bone; the library's rest pose must not move it
  for (const part of r.parts) {
    for (const [re, name] of BONE_OF_PART) {
      const m = re.exec(part.bone);
      if (!m) continue;
      const b = bones.find((q) => q.name === name(m[1] || m[2] || ""));
      if (b) { part.bone = b.id; part.mode = "rigid"; }
      break;
    }
  }
  // any part the table did not match: nearest bone (as the custom skeleton's own auto-bind does)
  const ids = new Set(bones.map((b) => b.id));
  for (const part of r.parts) if (!ids.has(part.bone)) part.bone = bones[0].id;
  r.life = undefined;
  return r;
}
const byName = (bones: SkBone[], n: string) => bones.find((b) => b.name === n)!;

function rigTracks(r: RigLayer, keys: ShotKey[], fps: number, d: number, tx: number, ty: number, zWorld: number, report: ShotReport) {
  const bones = r.skeleton!.bones, J = r.joints, fr = keys.map((k) => k.f);
  const num = (f: (k: ShotKey) => number | undefined, def = 0) => keys.map((k) => f(k) ?? def);
  const tracks: Record<string, Key<number>[]> = {};
  const put = (name: string, ks: Key<number>[]) => { if (ks.length) tracks[name] = ks; };
  const K = (v: number[], eps: number, rest: number | null, hold = false) => channelKeys(fr, v, fps, eps, rest, hold);

  // placement: feet (x, y) of the pack at the rest camera -> world place at the character's depth d (same look at rest, see sceneDepths)
  r.x = K(num((k) => k.x).map((x) => round(tx + (x - tx) / d, 2)), EPS.px, null);
  r.gy = K(num((k) => k.y).map((y) => round(ty + (y - ty) / d, 2)), EPS.px, null);
  r.z = [{ t: 0, v: round(r.skeleton ? zWorld : 0, 2) }];
  const sc = num((k) => k.scale, 1).map((s) => s / d);
  r.scale = round(sc[0], 4);
  put("root.scale", K(sc.map((s) => round(s / sc[0], 5)), EPS.scale, 1));
  put("root.flip", K(num((k) => (k.flip ? 1 : 0)), 0.01, 0, true));

  // arms: own rotation of the bone = (source angle) - (angle the art is drawn at), the forearm relative to the upper arm
  for (const side of ["l", "r"] as const) {
    const S = side === "l" ? "R" : "L", sg = side === "l" ? 1 : -1;
    const up = byName(bones, "Arm " + S + " 1"), lo = byName(bones, "Arm " + S + " 2");
    const thU = downAngle(up.head, up.tail), thL = downAngle(lo.head, lo.tail);       // as drawn (about +9 for l, -9 for r)
    const U = keys.map((k) => sg * (k[side]?.up ?? ART_UP) - thU), B = keys.map((k) => sg * (k[side]?.bend ?? 0) + thU - thL);
    put("rot." + up.id, K(U.map((v) => round(v, 2)), EPS.rot, 0));
    put("rot." + lo.id, K(B.map((v) => round(v, 2)), EPS.rot, 0));
    const AL = armLengths(J, side);
    report.arms[r.name + "." + side] = { L1: round(AL.L1, 1), L2: round(AL.L2, 1) };
    if (keys[0].kind !== "kid" && (Math.abs(AL.L1 / SRC_L1 - 1) > 0.1 || Math.abs(AL.L2 / SRC_L2 - 1) > 0.1) && side === "l")
      report.warnings.push(`${r.name}: arm lengths ${round(AL.L1, 0)} / ${round(AL.L2, 0)} (rig joints) differ from the source's ${SRC_L1} / ${SRC_L2}: hands reach to the rig's own lengths`);
  }
  // torso lean about the pelvis (the whole upper body, the arms and head with it); the legs counter-turn so they stay under the hips
  const lean = num((k) => k.lean), tilt = num((k) => k.headTilt), dx = num((k) => k.headDx), stance = num((k) => k.stance, REST_STANCE), hip = num((k) => k.hipShift);
  put("rot." + byName(bones, "Lower torso").id, K(lean.map((v) => round(v, 2)), EPS.rot, 0));
  // head: headDx slides it sideways by turning the neck about the chest, headTilt is its own turn about the neck (world tilt = headTilt)
  const dChest = Math.hypot(J.headTop[0] - J.chest[0], J.headTop[1] - J.chest[1]) / 2 + Math.hypot(J.neck[0] - J.chest[0], J.neck[1] - J.chest[1]);
  const neck = dx.map((v) => Math.atan2(v, dChest) * R2D);
  put("rot." + byName(bones, "Neck").id, K(neck.map((v) => round(v, 2)), EPS.rot, 0));
  put("rot." + byName(bones, "Head").id, K(tilt.map((v, i) => round(v - neck[i], 2)), EPS.rot, 0));
  // pelvis sideways (hipShift): the root moves, the legs swing back under it so the feet stay planted
  put("root.x", K(hip.map((v) => round(v, 2)), EPS.px, 0));
  for (const S of ["R", "L"]) {
    const sg = S === "R" ? 1 : -1, leg = byName(bones, "Leg " + S + " 1"), foot = byName(bones, "Foot " + S);
    const Ll = Math.hypot(J["ankle" + S][0] - J["hip" + S][0], J["ankle" + S][1] - J["hip" + S][1]);
    const asin = (v: number) => Math.asin(Math.max(-1, Math.min(1, v / Ll))) * R2D;
    const swing = keys.map((_, i) => sg * asin(stance[i] - REST_STANCE) + asin(hip[i]));       // feet apart (stance) + pelvis shift
    put("rot." + leg.id, K(swing.map((v, i) => round(v - lean[i], 2)), EPS.rot, 0));
    put("rot." + foot.id, K(swing.map((v) => round(-v, 2)), EPS.rot, 0));
  }
  r.tracks = tracks;
  r.trackAnim = Object.fromEntries(Object.keys(tracks).map((k) => [k, true]));
}

// ------------------------------------------------------------------- face --
export const EMOTION_EXPR: Record<string, string> = { neutral: "calm", happy: "happy", sad: "sad", angry: "angry", shock: "shocked", scared: "scared", soft: "pleased", cry: "crying", smirk: "devious", tired: "tired", bored: "bored" };
export const TALK_STEP = 3;
export function talkShape(talk: number): "REST" | "U" | "E" | "AEI" { return talk < 0.08 ? "REST" : talk < 0.32 ? "U" : talk < 0.62 ? "E" : "AEI"; }

function buildFace(p: Project, rig: RigLayer, name: string, kitSvg: string | undefined, keys: ShotKey[], fps: number, frames: number, report: ShotReport): FaceKitLayer {
  const { warnings: w, ...kit } = newFaceKit(kitSvg || undefined, name + " face");
  report.warnings.push(...w.map((x) => name + " face: " + x));
  const L = { ...kit, id: uid("kit"), name: name + " face", x: 0, y: 0, attach: { layer: rig.id } } as FaceKitLayer;
  L.blink = { ...L.blink, auto: true };
  const mouth = L.parts.find((q) => q.kind === "mouth");
  // expression blocks where the emotion changes
  const exprAt: { f: number; name: string }[] = [];
  let last = "";
  for (const k of keys) {
    const em = String(k.emotion ?? "neutral"), ex = EMOTION_EXPR[em];
    if (!ex) { report.warnings.push(`${name}: unknown emotion "${em}" at frame ${k.f} (calm used)`); }
    const nx = ex || "calm";
    if (nx === last) continue;
    last = nx;
    exprAt.push({ f: k.f, name: nx });
    const id = applyExpression(L, nx, k.f / fps, { ease: "smooth", frames: 6 }, fps);
    if (!L.parts.some((q) => q.kind === "eye" && q.poses.includes(nx))) report.warnings.push(`${name}: the face kit has no "${nx}" expression`);
    if (mouth) L.poseKeys[mouth.id] = (L.poseKeys[mouth.id] || []).filter((q) => q.src !== id);       // the mouth is keyed from the voice below
  }
  // lip sync: the talk value every 3 frames (held between the pack's keys) -> mouth pose; silence = the expression's own mouth
  if (mouth) {
    const map = mouthMap(L, mouth), samples = new Set<number>();
    for (let f = 0; f < frames; f += TALK_STEP) samples.add(f);
    for (const e of exprAt) samples.add(e.f);
    const at = (f: number) => { let k = keys[0]; for (const q of keys) if (q.f <= f) k = q; return k; };
    const exprOf = (f: number) => { let n = exprAt[0]?.name || "calm"; for (const e of exprAt) if (e.f <= f) n = e.name; return n; };
    const lip = uid("lip");
    const ks: typeof L.poseKeys[string] = [];
    let prev = "";
    for (const f of [...samples].sort((a, b) => a - b)) {
      const sh = talkShape(at(f).talk ?? 0), pose = sh === "REST" ? (exprPoseFor(mouth, exprOf(f)) || mouth.rest) : map[sh];
      if (pose === prev) continue;
      prev = pose;
      ks.push({ t: f / fps, v: pose, ease: "smooth", frames: 2, src: lip });
    }
    L.poseKeys[mouth.id] = ks;
    if (ks.length) L.exprs = [...(L.exprs || []), { id: lip, name: "Lip sync (voice)", t: ks[0].t }];
  }
  return L;
}

// ----------------------------------------------------------------- camera --
/** the Remotion camera at frame f for the main layer (p = 1): pan (x, y) px and zoom z */
export function remotionCam(c: ShotCamera, f: number) {
  const u = Math.max(0, Math.min(1, f / Math.max(1, c.dur))), e = c.linear ? u : u * u * (3 - 2 * u);
  return { x: c.from.x + (c.to.x - c.from.x) * e, y: c.from.y + (c.to.y - c.from.y) * e, z: c.from.z + (c.to.z - c.from.z) * e };
}
/** screen position of a point of a layer with parallax p, as the Remotion layers draw it */
export function remotionScreen(c: ShotCamera, f: number, W: number, H: number, P: [number, number], p: number): [number, number] {
  const cam = remotionCam(c, f), zoom = 1 + (cam.z - 1) * Math.min(p, 1.2);
  return [W / 2 + zoom * (P[0] - W / 2 - cam.x * p), H / 2 + zoom * (P[1] - H / 2 - cam.y * p)];
}
function simplify(ks: Key<number>[], tol: number): Key<number>[] {      // Douglas-Peucker on linear keys
  if (ks.length < 3) return ks;
  const lin = (a: Key<number>, b: Key<number>, t: number) => a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t || 1);
  let worst = 0, wi = -1;
  for (let i = 1; i < ks.length - 1; i++) { const e = Math.abs(ks[i].v - lin(ks[0], ks[ks.length - 1], ks[i].t)); if (e > worst) { worst = e; wi = i; } }
  if (worst <= tol) return [ks[0], ks[ks.length - 1]];
  return [...simplify(ks.slice(0, wi + 1), tol).slice(0, -1), ...simplify(ks.slice(wi), tol)];
}
function cameraKeys(p: Project, c: ShotCamera, frames: number, fps: number): number {
  const base = p.camera.base, keys: NonNullable<Project["camera"]["keys"]> = {};
  const last = Math.max(frames - 1, Math.min(frames - 1, c.dur));
  const tx: Key<number>[] = [], ty: Key<number>[] = [], dist: Key<number>[] = [];
  for (let f = 0; f <= last; f++) {
    const m = remotionCam(c, f), t = f / fps;
    tx.push({ t, v: round(base.tx + m.x, 3), ease: "linear" }); ty.push({ t, v: round(base.ty + m.y, 3), ease: "linear" });
    dist.push({ t, v: round(base.dist / Math.max(0.05, m.z), 3), ease: "linear" });       // dolly: p = 1 scales by z
  }
  keys.tx = simplify(tx, 0.05); keys.ty = simplify(ty, 0.05); keys.dist = simplify(dist, 0.05);
  const sh = c.shake;
  if (sh && sh.amp > 0 && sh.dur > 0) {
    // decaying shake: Tooner's camera shake (amount keyed from amp down to 0), fast
    const t0 = sh.at / fps, t1 = (sh.at + sh.dur) / fps;
    keys.shake = [...(t0 > 0 ? [{ t: 0, v: 0, ease: "hold" as const }] : []), { t: t0, v: sh.amp, ease: "linear" as const }, { t: t1, v: 0, ease: "linear" as const }];
    keys.shakeSpeed = [{ t: 0, v: 3, ease: "linear" }];
  }
  p.camera.keys = keys;
  return Object.values(keys).reduce((n, k) => n + (k?.length || 0), 0);
}

// ------------------------------------------------------------------ build --
const countKeys = (o?: Record<string, Key<number>[]>) => Object.values(o || {}).reduce((n, k) => n + k.length, 0);

export function buildShotProject(inp: ShotInput): { project: Project; report: ShotReport } {
  const { shot } = inp, fps = shot.fps || 30, frames = Math.max(1, shot.frames);
  const p = newProject(1920, 1080, fps);
  p.name = shot.id; p.duration = (frames + 3) / fps;
  p.camera = defaultCamera(p.width, p.height);
  const report: ShotReport = { id: shot.id, frames, layers: 0, groups: 0, sceneLayers: 0, rigged: 0, keys: 0, faceKeys: 0, cameraKeys: 0, held: [], silhouettes: [], labels: (shot.labels || []).map((l) => `${l.text}@${l.f}`), kidFields: [], chained: [], warnings: [], arms: {} };

  // 1. audio
  const layers: Layer[] = [];
  if (inp.audio) {
    const a: AudioLayer = { id: uid("aud"), kind: "audio", name: shot.id, visible: true, src: inp.audio.src, start: 0, offset: 0, dur: Math.min(inp.audio.dur, p.duration), srcDur: inp.audio.dur, volume: 1, peaks: inp.audio.peaks };
    layers.push(a);
  } else report.warnings.push("no audio");

  // 2. scene (names stay; parallax by layer type)
  const svg = importSvgLayers(inp.sceneSvg, shot.scene_svg || shot.id + "_scene.svg");
  const scene = vectorLayersFromSvg(p, svg, { parallax: true });
  const depths = sceneDepths(scene.map((l) => l.name));
  scene.forEach((l: ShapeLayer, i) => { l.depth = depths[i]; });
  report.sceneLayers = scene.length;
  const grouping = inp.group !== false;
  // 14L: objects -> groups (the same rule as the SVG import option "Group parts of one object"), then one group per backdrop role (Sky, Far)
  const sceneAll: Layer[] = grouping ? groupImported(p, scene, { bySubgroups: false }) : scene;
  if (grouping) {
    const tmp = { ...p, layers: sceneAll } as Project;
    for (const role of ["sky", "far"]) {
      const roleHit = (l: Layer) => l.kind === "group" ? descendants(tmp, l.id).some((d) => d.kind === "shape" && roleOf(d.name) === role) : roleOf(l.name) === role;
      const tops = sceneAll.filter((l) => !l.parent && roleHit(l));
      if (tops.length >= 2) makeGroup(tmp, tops.map((l) => l.id), role[0].toUpperCase() + role.slice(1));
    }
    sceneAll.splice(0, sceneAll.length, ...tmp.layers);
  }
  layers.push(...sceneAll);
  report.warnings.push(...svg.warnings);
  const chars = Object.entries(shot.chars || {});

  // 3. + 4. characters, in JSON order = back to front. They stand in front of everything up to depth 1 (the main layers), behind the foreground.
  chars.forEach(([uidName, ch], i) => {
    const keys = (ch.keys || []).slice().sort((a, b) => a.f - b.f);
    if (!keys.length) { report.warnings.push(`${uidName}: no keys`); return; }
    if (keys.every((k) => k.sil)) { report.silhouettes.push(uidName); return; }
    if (keys.some((k) => k.sil)) report.silhouettes.push(uidName + "(partly)");
    const body = inp.bodies[ch.rig];
    if (!body) { report.warnings.push(`${uidName}: rig body "${ch.rig}" missing`); return; }
    for (const k of keys) {
      if (k.hold && k.hold !== "none") report.held.push(`${uidName}:${k.hold}`);
      if (k.chained) report.chained.push(uidName);
      const extra = Object.keys(k).filter((q) => !KNOWN_KEY.has(q));
      if (k.kind === "kid") for (const q of ["age", "holding", ...extra]) if (k[q] !== undefined && k[q] !== null && !report.kidFields.includes(uidName + "." + q)) report.kidFields.push(uidName + "." + q);
    }
    report.held = Array.from(new Set(report.held)); report.chained = Array.from(new Set(report.chained));
    const rig = buildRig(p, uidName, body), d = round(1 + 0.003 * (i + 1), 4), cb = p.camera.base;
    rigTracks(rig, keys, fps, d, cb.tx, cb.ty, round(cb.dist / d - cb.dist, 3), report);
    layers.push(rig);
    report.rigged++;
    const kit = buildFace(p, rig, uidName, inp.faces[ch.face || ch.rig], keys, fps, frames, report);
    layers.push(kit);
    if (grouping) { const tmp = { ...p, layers } as Project; makeGroup(tmp, [rig.id, kit.id], uidName); layers.splice(0, layers.length, ...tmp.layers); }
    report.keys += countKeys(rig.tracks) + rig.x.length + (rig.gy?.length || 0);
    report.faceKeys += Object.values(kit.poseKeys).reduce((n, k) => n + k.length, 0);
  });
  p.layers = layers;

  // 5. camera
  if (shot.camera) report.cameraKeys = cameraKeys(p, shot.camera, frames, fps);
  report.keys += report.faceKeys + report.cameraKeys;
  report.layers = layers.length;
  report.groups = layers.filter((l) => l.kind === "group").length;
  return { project: p, report };
}

export const REPORT_HEADER = ["shot", "frames", "layers", "groups", "scene_layers", "rigged_characters", "keys", "held_objects", "silhouettes", "labels", "kid_extra_fields", "warnings"];
export function reportRow(r: ShotReport): string[] {
  return [r.id, r.frames, r.layers, r.groups, r.sceneLayers, r.rigged, r.keys, r.held.join(" "), r.silhouettes.join(" "), r.labels.join(" | "), r.kidFields.join(" "), r.warnings.join(" | ")].map(String);
}
export const csvLine = (cells: string[]) => cells.map((c) => (/[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c)).join(",");
