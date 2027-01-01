// Character rig (phase C1, TOONER2_CHARACTER_PLAN.md sections 1 + 4b). A character is a group node with `extra.rig`; its direct children
// are the PARTS (shapes or groups), each bound to a bone. Bones have a ROLE (what they are: upper arm, shin, tail...) and a SIDE, never a
// fixed name, so clips / poses work on any character.
// VIEWS: every view is a real drawing. Slots 0 front, 45 3/4 front, 90 side, 135 3/4 back, 180 back (facing screen right); 181..359 are
// the mirror (the whole character flipped). Per slot each bone has a rest layout (joint position, angle, length) and each part's shapes
// may have their own drawing (`extra.views[slot]`, null = hidden in that view). Between two drawn slots shapes MORPH when their outlines
// have the same points (made with "start from neighbour"), else they swap at the middle. Per slot the parts have a draw order.
// applyRigs(scene) poses every character: part transforms from the bones (FK), drawings from the view. Pure; reuses node objects when
// nothing changed (the renderer caches by node identity). A shape edited while the view sits exactly on a drawn slot writes back into it.
import { drawFoot, footForm, sideShapes, type FootForm } from "./foot3d";
import { applyStage } from "./stage";
import { applyFaces } from "./face";
import { evenLines } from "./evenLine";
import { meltPass, type Blend } from "./meltPass";
import { drawHook } from "./faceDrawHook";
import { isBent, isSkinned, skinPart, unskinPart, type Skin, type SkinBone } from "./skin";
import { byHand, levelled, nearer, pointAt, rotAt, turned, type Hold } from "./itemPose";
import { bendOpts, bendPreset, chainOf, roundOf, zoneLengths, type BendChain, type BendOpts, creased } from "./bend";
import { offsetAff, offsetAt, type ViewTable } from "./views";
import { bodyHidden, bodyMats } from "./turnBody";
import { applyHead360, ballYaw, baseGeom, BALL_SMALL, emptyHead, headPartOrder, smoothDeg, type Head360 } from "./head360";
import { sameWarp, type H360Warp, type Warp } from "./warp";
import { apply360, aparse, layer360, restore360, rowOf } from "./angle360";
import { exprOut, FEATS, mergeFrameKeys, propOf, twinsToo, type FaceFx } from "./faceSetup";
import { lipFk, withLip } from "./lips";
import type { Geom, Id, Paint, Scene, SceneNode } from "./types";
import { affApply, affInv, affMul, affOf, geomBox, type Aff } from "./geom";
import { geomOfPaths, kept, parseD, pathsOfGeom, toD, type SubPath } from "./paths";
import { BH_COLS, BH_REST as BH_REST0, FC_KEYS, type CurlVals, curlsOf, drawBoneHand, gestureOfName, placeBoneHand, type BoneHandOpts, type Template } from "./boneHand";
import { SLOT, elOfShape, elTag, isSpriteSlot, placeSprite, spriteOf, spriteSetOf, sprEdApply, type SprEd, type SpriteItem } from "./sprites";

export type Role = "root" | "spine" | "chest" | "neck" | "head" | "upperArm" | "forearm" | "hand" | "thigh" | "shin" | "foot" | "tail" | "wing" | "ear" | "antenna" | "jaw" | "extra";
export type Side = "L" | "R" | "C";
export const ROLES: Role[] = ["root", "spine", "chest", "neck", "head", "upperArm", "forearm", "hand", "thigh", "shin", "foot", "tail", "wing", "ear", "antenna", "jaw", "extra"];
export const SLOTS = [0, 45, 90, 135, 180] as const;
export type Slot = (typeof SLOTS)[number];
export const VIEW_NAMES: Record<number, string> = { 0: "Front", 45: "3/4 front", 90: "Side", 135: "3/4 back", 180: "Back" };
export interface BoneRest { x: number; y: number; ang: number; len: number }      // joint (head) in character space, angle (deg, 0 = +x, 90 = down), length
export interface Bone { id: string; curve?: 1; name: string; parent: string | null; role: Role; side: Side; rest: Partial<Record<Slot, BoneRest>>; min?: number; max?: number; fwMin?: number; fwMax?: number; lock?: boolean; ik?: boolean; bend?: 1 | -1 }      // E2: ik = this end bone drags its limb (IK handle; default: hands / feet); bend = which way the limb's middle joint bends (on the lower bone)      // min / max limit the side turn, fwMin / fwMax the forward swing; lock = it does not turn (posing skips it)
export interface RigPart { node: Id; bone: string; bind: Aff; holds?: Hold[]; swing?: number; hold?: Hold; /* 🎒 an item (core/items.ts): its places (rig.it.<node> = which one now, keyed), how much it swings; hold = the place now (worked out) */ skin?: Skin; fit?: PartFit; adj?: Aff; cover?: "legs" | "hem"; swingFade?: boolean }      // cover "hem" (Body Creator): a body part (seat, shirt) stays over the legs too, until a thigh is lifted high (sitting, a high kick); cover (C4): a skirt / dress on the hips stays drawn over the legs when a leg swings in front of the body; swingFade (outline fix): an arm part that swings behind the body FADES behind it where they overlap (extra.behind, drawn by the renderer) instead of jumping a layer in one frame      // adj (Phase 0.5): the part moved / turned / sized by hand, in its own space (core/rigEdit.ts)      // bind = the part's matrix in its bone's rest frame; skin = smooth binding to several bones (core/skin.ts)
// S1 (owner 2026-12-07 "move rotate and scale on hand and foot parts so after adding rig I can move them under the leg"): a part's fit to
// its bone after attaching - moved (x / y along the character's own axes, as drawn from the front), turned (r degrees) and sized (s) round
// its joint (the bone's start: the ankle, the wrist...). Kept apart from the binding: the values show, Reset is exact, a bone moved later keeps it.
export interface PartFit { x: number; y: number; r: number; s: number }
export function partBind(rig: Rig, p: RigPart): Aff {
  const f = p.fit; if (!f) return p.bind;
  const b = rig.bones.find((q) => q.id === p.bone), th = b ? (-restAt(b, 0).ang * Math.PI) / 180 : 0, c = Math.cos(th), sn = Math.sin(th), rr = (f.r * Math.PI) / 180, k = f.s || 1;
  return affMul([k * Math.cos(rr), k * Math.sin(rr), -k * Math.sin(rr), k * Math.cos(rr), c * f.x - sn * f.y, sn * f.x + c * f.y], p.bind);
}
export function fitPart(s: Scene, charId: Id, partId: Id, f: PartFit | null): Scene {
  return setRig(s, charId, (r) => ({ ...r, parts: r.parts.map((p) => (p.node !== partId ? p : f && (f.x || f.y || f.r || f.s !== 1) ? { ...p, fit: f } : (({ fit: _f, ...q }) => q)(p))) }));
}
// pose = bone turns (deg); z = how far a bone swings toward the character's FRONT (-1 back .. 1 forward: drives front / behind and
// foreshortening, C2); vo = a bone's own turn on top of the view (deg: the head looks over the shoulder - its subtree is drawn in that view);
// fw = the bone's FORWARD / BACK swing (deg, + = its tip goes toward the character's front); pose is then its side-to-side turn as seen from
// the FRONT. Each view shows the right mix (front = side turn, side view = forward swing, 3/4 = both, back = side turn mirrored): one pose
// reads right from every view (persons, twoAngles; other templates keep one flat angle for every view)
// shape = a part's shape-set value (0 = its base drawings, 1, 2... = its other sets, fractions morph: hand open -> fist)
// stage = standing in the 3D world (C2b, core/stage.ts); step = animate on ones / twos / threes (the pose holds for that many frames)
// root = the whole body moved (hips offset, character units); pins = hands / feet locked to a point (character space): the arm / leg
// bends (IK) to keep them there whatever the body does - crouch by lowering the hips, the feet stay planted. Persons (twoAngles): both are
// in 3D, x = to the side as seen from the front, z = toward the character's front, so they turn with the view (a pin: from its limb's
// hip / shoulder)
// clip = per view (Views studio ✂): a part / shape shows only inside (out: only outside) another part or shape of the character
export interface ViewClip { by: Id; out?: boolean }
// sprite = the sprite each hand / foot part shows (0 = its own drawing, 1.. = its sprite list; core/sprites.ts)
// flip = a hand / foot part mirrored left <-> right about its joint (keyable "rig.x.<part>", hold keys): a shoe pointing the wrong way
// 3D-6 (Cartoon Animator's 2D Motion Key Editor): a lock (pin) holds a hand / foot at a point in the character's space as drawn; r = the
// end bone's on-screen angle there (Keep End Effector Angle). pinv = the keyed lock points (rig.pin.<end>.x / y / z / r), pins = the locks on now
export interface Pin { x: number; y: number; z?: number; r?: number }
// the Motion Key Editor's constraints: on = IK chains + locks (off = plain FK, locks do nothing); eeRot = a locked end may turn (tiptoe);
// keepAngle = a locked end keeps its angle; stretch = a limb stretches to keep a locked end on its point; keepBend = knees / elbows keep their bend side
// 3D-7 Hand tab (sprite hands): auto = Auto Hand Flip (the Palm / Back drawing from the 3D wrist; default on); per hand part: back =
// Palm Facing Back (the hand's palm and back drawings trade roles), flip = Hand Flip "Fingers up" (the drawing mirrored about the wrist)
export interface HandOpts { auto?: boolean; p?: Record<Id, { back?: number; flip?: number }> }
// 3D-7 Hands Facing (the Hand Pose Editor's key "rig.hf.<part>"): 0 = none, 1 = Up (palm: the Palm drawing), 2 = Down (the Back
// drawing); + 3 = Flip (mirrored): 3 = Flip only, 4 = Up Flip, 5 = Down Flip
// 3D-5 + 6 = Front (bone hands: the Palm Front template; a sprite hand: the angle's own drawing, no Auto Hand Flip), 7 = Front Flip
export const HF_NAMES = ["", "Up", "Down", "Flip", "Up Flip", "Down Flip", "Front", "Front Flip"];
export const hfFlip = (v: number) => v === 3 || v === 4 || v === 5 || v === 7;
export const hfFace = (v: number): 0 | 1 | 2 | 3 => (v >= 6 ? 3 : ((v % 3) as 0 | 1 | 2));      // 0 none, 1 Up, 2 Down, 3 Front
export interface IkOpts { on?: boolean; eeRot?: boolean; keepAngle?: boolean; stretch?: boolean; keepBend?: boolean }
export const ikOn = (r: Rig) => r.ik?.on !== false;
export const keepBendOn = (r: Rig) => r.ik?.keepBend !== false;
// hl = where the head looks while the body faces the front (degrees, + = the picture's right): Dexter-style characters are drawn with the head in 3/4; it goes away over the first 45 degrees of the body's turn
/** ✨ Smoother (ui/smoother.tsx): shape = bent limbs with a clean outline, line = equally thick lines, fold = how much of the fold line of a limb folded over itself shows (0..1), round = how round a bent elbow is inside (0..1), motion = how much a motion is evened out (0..1) */
export interface Smooth { shape?: boolean; line?: boolean; fold?: number; round?: number; motion?: number }
export interface Rig { it?: Record<Id, number>; hose?: Record<string, number>; el?: Record<string, number>; reach?: Record<string, 1>; /* 〰 a limb, by its upper bone: how much of a rubber hose it is (0..1), how elastic (it stretches with its speed, 0..2), it stretches to where it is pulled */ fq?: Record<string, number>; fy?: Record<string, number>; fd?: Record<string, number>; mc?: 1; feet?: "drawn"; /* 👟 core/foot3d.ts: toes down (deg), the foot turned round, which view of it (FEET), a motion plays, the old side drawings only */ spr?: Record<string, import("./partSpring").BoneSpring>; sprLook?: Record<string, string>; sk?: Record<string, number>; sd?: Record<string, number>; /* 🌀 the springs of its bones: settings, their look, strength (keyed), their turn at this frame (worked out, core/partSpring.ts) */ smooth?: Smooth; blend?: Blend[]; bfix?: import("./turnBody").BodyFix; hl?: number; olMerge?: boolean; pa?: Record<string, number>; pt?: Record<string, number>; bs?: Record<string, number>; a360?: Record<Id, import("./angle360").APad>; a3ed?: import("./angle360").A3Ed; a3chk?: Record<string, string>; libMap?: Record<string, string>; h360?: Head360; hx?: number; hy?: number; fx?: FaceFx; fv?: Record<string, number>; fk?: Record<string, number>; lip?: number; voice?: import("./lips").VoiceLink; autoTurn?: boolean; endsFollow?: boolean; headViews?: boolean; footOver?: boolean; sprite?: Record<Id, number>; flip?: Record<Id, number>; clip?: Partial<Record<Slot, Record<Id, ViewClip>>>; m3?: { bands: import("./motion3d").M3Band[] }; m3cam?: number; pitch?: number; vt?: ViewTable; root?: { x: number; y: number; z?: number }; pins?: Record<string, Pin>; hp?: Record<string, Pin>; /* 🤝 core/holds.ts: the locks of this frame's holds (a hand on the other character). Made again at every frame, never keyed; they hold even with the constraints off */ pinv?: Record<string, Pin>; ik?: IkOpts; bendDir?: Record<string, number>; fh?: number; lay?: string; hf?: Record<Id, number>; hand?: HandOpts; bh?: Record<Id, BoneHandOpts>; fc?: Record<string, number>; mv?: Record<string, [number, number]>; ls?: Record<string, number>; bones: Bone[]; parts: RigPart[]; view: number; pose: Record<string, number>; fw?: Record<string, number>; z?: Record<string, number>; vo?: Record<string, number>; shape?: Record<Id, number>; order?: Partial<Record<Slot, Id[]>>; template?: string; stage?: import("./stage").Stage; step?: number; morph?: "auto" | "swap"; turn?: "switch" | "morph" }
export type Views = Partial<Record<Slot, Geom | null>>;
// a shape's drawings: views = base set (right side), sets = more sets (hand shapes...), viewsL = own drawings for the LEFT side (details that
// (tw = how it turns between its drawn angles: "curve" = every point on one smooth curve through all the angles, no change of speed at a drawn
// angle; "snap" = the nearest angle's drawing, no blend; none = straight from drawing to drawing)
// must not be mirrored: a badge, a parting, a sword on one hip), noMirror = use them
export interface ShapeDraw { span?: [number, number]; spanL?: [number, number]; fade?: [number, number]; fadeL?: [number, number];      /* span = shown only from .. to these angles (spanL: turned left), fade = full at the first of these angles, gone at the second (fadeL: turned left) */ seenL?: Slot[]; seen?: Slot[];      /* drawn at every angle (so it turns without a jump) but shown only near these angles: the same piece in front here, behind there */ tw?: "curve" | "snap" | "mono"; views?: Views; sets?: Views[]; setNames?: string[]; viewsL?: Views; noMirror?: boolean }
export const drawOf = (n: SceneNode | undefined): ShapeDraw | null => (n && n.kind === "shape" && (n.extra as { views?: Views } | undefined)?.views ? (n.extra as ShapeDraw) : null);

export const rigOf = (n: SceneNode | undefined): Rig | null => (n && n.kind === "group" ? ((n.extra as { rig?: Rig } | undefined)?.rig ?? null) : null);
export const viewsOf = (n: SceneNode | undefined): Views | null => (n && n.kind === "shape" ? ((n.extra as { views?: Views } | undefined)?.views ?? null) : null);
// the character a node belongs to (itself, or the nearest group above it with a rig)
export function charOf(s: Scene, id: Id | undefined): SceneNode | null { for (let n = id ? s.nodes[id] : undefined; n; n = n.parent ? s.nodes[n.parent] : undefined) if (rigOf(n)) return n; return null; }
// the part (direct child of the character) a node is in
export function partOf(s: Scene, id: Id | undefined): SceneNode | null { for (let n = id ? s.nodes[id] : undefined; n; n = n.parent ? s.nodes[n.parent] : undefined) if (n.parent && rigOf(s.nodes[n.parent])) return n; return null; }

// ---- views ----
export const normView = (v: number) => ((v % 360) + 360) % 360;
// a view as (angle 0..180 on the drawn side, mirrored?)
export function viewSide(v: number): { a: number; mirror: boolean } { const n = normView(v); return n > 180 ? { a: 360 - n, mirror: true } : { a: n, mirror: false }; }
export const nearestSlot = (a: number): Slot => SLOTS.reduce((b, q) => (Math.abs(q - a) < Math.abs(b - a) ? q : b), 0 as Slot);
// the two slots (among `have`) around angle a, and the blend between them
export function around(a: number, have: Slot[]): { s0: Slot; s1: Slot; u: number } | null {
  if (!have.length) return null;
  const lo = [...have].filter((q) => q <= a).sort((x, y) => y - x)[0], hi = [...have].filter((q) => q >= a).sort((x, y) => x - y)[0];
  if (lo === undefined) return { s0: hi, s1: hi, u: 0 };
  if (hi === undefined || hi === lo) return { s0: lo, s1: lo, u: 0 };
  return { s0: lo, s1: hi, u: (a - lo) / (hi - lo) };
}
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
// The turn on one curve (owner 2026-12-24: "body 360 view also needs to work same as face 360 with smooth transitions"): the weights of the 5
// drawn angles between angle i and i + 1. A cubic through the neighbours (Catmull-Rom); past the front and the back it goes on as a turning
// body does (a point at c + a cos t + b sin t), so the turn also runs on smoothly into the mirrored side.
const CW = new Map<number, number[]>();
export function curveW(i: number, u: number): number[] {
  const key = i * 1e4 + Math.round(u * 2000); let w = CW.get(key); if (w) return w; w = [0, 0, 0, 0, 0]; const t = u, c = [(-t * t * t + 2 * t * t - t) / 2, (3 * t * t * t - 5 * t * t + 2) / 2, (-3 * t * t * t + 4 * t * t + t) / 2, (t * t * t - t * t) / 2], h = Math.SQRT1_2, d = 1 - 2 * h;
  c.forEach((q, k) => { const j = i - 1 + k; if (j >= 0 && j <= 4) w![j] += q; else { const [a, b, e] = j < 0 ? [0, 1, 2] : [4, 3, 2]; w![a] += q * (-h / d + h); w![b] += q / d; w![e] += q * (-h / d - h); } });
  if (CW.size > 9000) CW.clear(); CW.set(key, w); return w;
}
const lerpAng = (a: number, b: number, u: number) => { let d = ((b - a) % 360 + 540) % 360 - 180; return a + d * u; };
export function restAt(b: Bone, a: number): BoneRest {
  const have = SLOTS.filter((q) => b.rest[q]), r = around(a, have);
  if (!r) return { x: 0, y: 0, ang: 90, len: 10 };
  const p = b.rest[r.s0]!, q = b.rest[r.s1]!;
  if (b.curve && have.length === SLOTS.length && r.u > 0) { const i = SLOTS.indexOf(r.s0), R = SLOTS.map((k) => b.rest[k]!), W = curveW(i, r.u), sum = (f: (o: BoneRest) => number) => R.reduce((t, o, k) => t + W[k] * f(o), 0);
    const ux = sum((o) => Math.cos((o.ang * Math.PI) / 180) * o.len), uy = sum((o) => Math.sin((o.ang * Math.PI) / 180) * o.len), len = Math.hypot(ux, uy); return { x: sum((o) => o.x), y: sum((o) => o.y), ang: b.role === "foot" || len < 1e-6 ? lerpAng(p.ang, q.ang, r.u) : (Math.atan2(uy, ux) * 180) / Math.PI, len: Math.max(0.5, len) }; }
  return { x: lerp(p.x, q.x, r.u), y: lerp(p.y, q.y, r.u), ang: lerpAng(p.ang, q.ang, r.u), len: lerp(p.len, q.len, r.u) };
}
const T = (x: number, y: number): Aff => [1, 0, 0, 1, x, y];
const R = (deg: number): Aff => { const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return [c, s, -s, c, 0, 0]; };
const restWorld = (r: BoneRest): Aff => affMul(T(r.x, r.y), R(r.ang));

// ---- forward kinematics ----
// a bone's effective view: the character's view + its own turn + its parents' (the head turned over the shoulder), folded to 0..180
// (mirrored = drawn as the other side)
export function effView(rig: Rig, a: number): Map<string, { a: number; mirror: boolean }> {
  const by = new Map(rig.bones.map((b) => [b.id, b])), out = new Map<string, { a: number; mirror: boolean }>(), raw = new Map<string, number>();
  const r = (b: Bone): number => { let v = raw.get(b.id); if (v !== undefined) return v; v = (b.parent && by.get(b.parent) ? r(by.get(b.parent)!) : a) + (rig.vo?.[b.id] ?? 0); raw.set(b.id, v); return v; };
  for (const b of rig.bones) { const v = r(b), n = ((v % 360) + 360) % 360; out.set(b.id, n > 180 ? { a: 360 - n, mirror: true } : { a: n, mirror: false }); }
  return out;
}
const restEff = (b: Bone, e: { a: number; mirror: boolean }): BoneRest => { const q = restAt(b, e.a); return e.mirror ? { x: -q.x, y: q.y, ang: 180 - q.ang, len: q.len } : q; };
// ---- V5.1 true 3D (owner 2026-12-06: "hands and legs are cutting out on rotation"): a bone's two angles are a real 3D turn - its forward
// swing (the side view's plane, about the body's left-right axis) and then its side turn (the front view's plane, about the axis toward
// the front), carried down the chain (a parent's swing carries its children). Seen from view a, the rest direction of that view's
// drawing turned by it is projected: the bone's angle on screen and how long it looks. For small angles this is exactly the old blend
// (side x cos a + forward x sin a); big swings toward / away from the camera are now right (a guard's forearm points UP seen from the
// front instead of hanging down). x = screen right seen from the front, y = down, z = toward screen right seen from the side (view 90).
type M3 = [number, number, number, number, number, number, number, number, number];
const I3: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const mul3 = (A: M3, B: M3): M3 => [A[0] * B[0] + A[1] * B[3] + A[2] * B[6], A[0] * B[1] + A[1] * B[4] + A[2] * B[7], A[0] * B[2] + A[1] * B[5] + A[2] * B[8], A[3] * B[0] + A[4] * B[3] + A[5] * B[6], A[3] * B[1] + A[4] * B[4] + A[5] * B[7], A[3] * B[2] + A[4] * B[5] + A[5] * B[8], A[6] * B[0] + A[7] * B[3] + A[8] * B[6], A[6] * B[1] + A[7] * B[4] + A[8] * B[7], A[6] * B[2] + A[7] * B[5] + A[8] * B[8]];
const turn3 = (side: number, fw: number): M3 => {      // Rz(side) after Rx(fw): x' = x c - y s, y' = x s + y c (front plane); y' = y c + z s, z' = -y s + z c (side plane)
  const a = (side * Math.PI) / 180, b = (fw * Math.PI) / 180, cz = Math.cos(a), sz = Math.sin(a), cx = Math.cos(b), sx = Math.sin(b);
  return mul3([cz, -sz, 0, sz, cz, 0, 0, 0, 1], [1, 0, 0, 0, cx, sx, 0, -sx, cx]);
};
const q3 = (rig: Rig, b: Bone): M3 => turn3(rig.pose[b.id] ?? 0, (rig.fw?.[b.id] ?? 0) * fwSign(b));
// owner 2026-12-07 ("over bone stretching": a crawl / a fall seen from the back stood upright with the legs splayed flat): the hips'
// forward swing is a real 3D pitch of the whole body (it was only an on-screen tilt times sin(view): nothing from the front / back);
// their side turn stays an on-screen tilt
const rootPitch = (rig: Rig): M3 => { const r = rig.bones.find((q) => !q.parent); return r && twoAngles(rig) && rig.fw?.[r.id] ? turn3(0, (rig.fw[r.id] ?? 0) * fwSign(r)) : I3; };
// a bone turned on its own (rig.vo: a head looking aside) carries its turn into its own frame: its leans are its own (a nod goes the way it looks)
const spin3 = (rig: Rig, b: Bone): M3 | null => { const v = rig.vo?.[b.id]; if (!v) return null; const t = (v * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const next3 = (W: M3, rig: Rig, b: Bone): M3 => { const v = spin3(rig, b); return mul3(v ? mul3(W, v) : W, q3(rig, b)); };
// the rest direction rho (screen deg) of view a's drawing, turned by W, seen from view a: [screen angle deg, length factor 0..1]
function proj3(W: M3, rho: number, a: number, from = a): [number, number] {      // from = the view its drawing is of, when it has its own turn (signed: - = its left)
  const t = (a * Math.PI) / 180, ca = Math.cos(t), sa = Math.sin(t), r = (rho * Math.PI) / 180, w = from === a ? t : (from * Math.PI) / 180, ux = Math.cos(r) * Math.cos(w), uy = Math.sin(r), uz = Math.cos(r) * Math.sin(w);
  const vx = W[0] * ux + W[1] * uy + W[2] * uz, vy = W[3] * ux + W[4] * uy + W[5] * uz, vz = W[6] * ux + W[7] * uy + W[8] * uz, X = vx * ca + vz * sa;
  return [(Math.atan2(vy, X) * 180) / Math.PI, Math.hypot(X, vy)];
}
const wrapD = (d: number) => ((d % 360) + 540) % 360 - 180;
/** A real 3D pose for a rig (a recording: owner 2026-12-30 "hand and leg positioning issues"). `aim` = where each bone points or how it is turned, in the
 *  BODY's frame (x = its left, y = down, z = its front): `dir` a unit vector, or `turn` = a turn from its rest [to the side, forward, round (deg)].
 *  Every bone's two angles are solved so that, seen in `view`, it shows exactly that: direction and length. (Angles read off the front and the side
 *  picture on their own are right for small swings only: a boxer's raised forearms hung down.) `prev` = the frame before: the angles go on from it. */
export type Aim = { dir: [number, number, number] } | { turn: [number, number, number] } | { pitch: number };      // pitch: a foot, its toes down (deg): seen from the side it turns by all of it, from the front it keeps its drawing
export function solvePose(rig: Rig, aim: Record<string, Aim>, view: number, prev?: { pose: Record<string, number>; fw: Record<string, number> }): { pose: Record<string, number>; fw: Record<string, number> } {
  const { a, mirror } = viewSide(view); if (mirror) {      // a mirrored view draws the twin: solved as the twin, then back
    const cp = counterparts(rig), m = (id: string) => cp.get(id) ?? id, am: Record<string, Aim> = {}; for (const k in aim) { const q = aim[k]; am[m(k)] = "dir" in q ? { dir: [-q.dir[0], q.dir[1], q.dir[2]] } : "turn" in q ? { turn: [-q.turn[0], q.turn[1], -q.turn[2]] } : q; }
    const tw = (p: { pose: Record<string, number>; fw: Record<string, number> }) => ({ pose: Object.fromEntries(Object.entries(p.pose).map(([k, v]) => [m(k), -v])), fw: Object.fromEntries(Object.entries(p.fw).map(([k, v]) => [m(k), v])) });
    return tw(solvePose(twinRig(rig), am, a, prev && tw(prev))); }
  const pose = { ...rig.pose }, fw = { ...(rig.fw ?? {}) }, by = new Map(rig.bones.map((b) => [b.id, b])), W = new Map<string, M3>(), ev = effView(rig, a), D = Math.PI / 180, up = (A: M3, v: number[]) => [A[0] * v[0] + A[3] * v[1] + A[6] * v[2], A[1] * v[0] + A[4] * v[1] + A[7] * v[2], A[2] * v[0] + A[5] * v[1] + A[8] * v[2]], on = (A: M3, v: number[]) => [A[0] * v[0] + A[1] * v[1] + A[2] * v[2], A[3] * v[0] + A[4] * v[1] + A[5] * v[2], A[6] * v[0] + A[7] * v[1] + A[8] * v[2]];
  const go = (b: Bone): M3 => { const had = W.get(b.id); if (had) return had; const P = b.parent ? by.get(b.parent) : undefined; let w: M3;
    if (!P) w = rootPitch({ ...rig, pose, fw }); else {
      const wp = go(P), sp = spin3(rig, b), Wp = sp ? mul3(wp, sp) : wp, q = aim[b.id];
      if (q && rig.endsFollow && P.parent && (b.role === "hand" || b.role === "foot")) {      // a hand / foot that follows its limb as drawn: its own turn = what is left to the wanted one
        const e = ev.get(b.id)!, rho = restEff(b, e).ang, pe = ev.get(P.id)!, pr = restEff(P, pe).ang, pt = wrapD(proj3(wp, pr, a, pe.mirror ? -pe.a : pe.a)[0] - pr), c = Math.cos(e.a * D), s1 = Math.sin(e.a * D); let want = pt;
        if ("pitch" in q) want = q.pitch * Math.sin((e.mirror ? -e.a : e.a) * D); else if ("dir" in q) { const X = q.dir[0] * Math.cos(a * D) + q.dir[2] * Math.sin(a * D), l = Math.hypot(X, q.dir[1]), u0 = Math.max(0, Math.min(1, (l - 0.3) / 0.4)), k = u0 * u0 * (3 - 2 * u0); want = pt + Math.max(-75, Math.min(75, wrapD(Math.atan2(q.dir[1], X) / D - rho - pt))) * k; }
        const d = wrapD(want - pt); pose[b.id] = d * c; fw[b.id] = d * s1 * fwSign(b);
      } else if (q) { const e = ev.get(b.id)!, rho = restEff(b, e).ang * D, at = (e.mirror ? -e.a : e.a) * D, u = [Math.cos(rho) * Math.cos(at), Math.sin(rho), Math.cos(rho) * Math.sin(at)], sg = fwSign(b);
        let g: number[]; if ("dir" in q) g = q.dir; else if ("pitch" in q) { const d = q.pitch * Math.sin(at) * D, ca = Math.cos(at), sa = Math.sin(at), p = u[0] * ca + u[2] * sa, n = -u[0] * sa + u[2] * ca, p1 = p * Math.cos(d) - u[1] * Math.sin(d); g = [p1 * ca - n * sa, p * Math.sin(d) + u[1] * Math.cos(d), p1 * sa + n * ca]; }
        else { const T0 = turn3(q.turn[0], q.turn[1]), c = Math.cos(q.turn[2] * D), s = Math.sin(q.turn[2] * D); g = on(mul3([c, 0, s, 0, 1, 0, -s, 0, c], T0), u); }
        const t = up(Wp, g), R = Math.hypot(u[1], u[2]) || 1e-9, ph = Math.atan2(u[1], u[2]), k = Math.acos(Math.max(-1, Math.min(1, t[2] / R))), s0 = prev?.pose[b.id] ?? 0, f0 = (prev?.fw[b.id] ?? 0) * sg; let best = Infinity, S = 0, F = 0;
        for (const r of [k - ph, -k - ph]) { const y = u[1] * Math.cos(r) + u[2] * Math.sin(r), flat = Math.hypot(t[0], t[1]), sd = flat > 0.02 ? (Math.atan2(t[1], t[0]) - Math.atan2(y, u[0])) / D : s0, fd = r / D, s1 = s0 + wrapD(sd - s0), f1 = f0 + wrapD(fd - f0), cost = Math.abs(s1 - s0) * Math.max(0.15, flat) + Math.abs(f1 - f0) + 0.12 * (Math.abs(wrapD(s1)) + Math.abs(wrapD(f1))); if (cost < best) { best = cost; S = s1; F = f1; } }
        pose[b.id] = S; fw[b.id] = F * sg; }
      w = mul3(Wp, turn3(pose[b.id] ?? 0, (fw[b.id] ?? 0) * fwSign(b))); }
    W.set(b.id, w); return w; };
  rig.bones.forEach(go); return { pose, fw };
}
/** A hand or a foot moved by (dx, dy) as you see it: the arm / leg follows in 3D (the elbow / knee stays on its side), the hand / foot keeps the way it
 *  points. The parts drag, the hips drag (the feet stay) and the fixes on a motion use it. */
export function moveEnd(r0: Rig, endId: string, dx: number, dy: number): Rig {
  const id = viewSide(r0.view).mirror ? counterparts(r0).get(endId) ?? endId : endId, c = ikChain(r0, id), here = (q: Rig): Aff | undefined => poseBones(viewRig(q), viewSide(q.view).a).get(endMirror(r0, id));
  if (!c || !r0.reach?.[c[0]]) return moveEnd1(r0, endId, dx, dy);      // 〰 stretch to reach: first at its own length; still too far = longer
  const m0 = here(r0)!, to = [m0[4] + dx * (viewSide(r0.view).mirror ? -1 : 1), m0[5] + dy], ls0 = { ...(r0.ls ?? {}), [c[0]]: 1, [c[1]]: 1 }, r1: Rig = { ...r0, ls: ls0 }, m1 = here(r1)!, go = (q: Rig, m: Aff) => moveEnd1(q, endId, (to[0] - m[4]) * (viewSide(r0.view).mirror ? -1 : 1), to[1] - m[5]);
  let out = go(r1, m1); for (let k = 0; k < 4; k++) { const m = here(out)!, up = poseBones(viewRig(out), viewSide(out.view).a).get(endMirror(r0, c[0]))!, now = Math.hypot(m[4] - up[4], m[5] - up[5]), want = Math.hypot(to[0] - up[4], to[1] - up[5]); if (want - now < 0.5) break; const f = Math.max(0.4, Math.min(4, (out.ls?.[c[0]] ?? 1) * (want / Math.max(1, now)))); out = { ...out, ls: { ...out.ls, [c[0]]: f, [c[1]]: f } }; out = go(out, here(out)!); }
  return out;
}
const endMirror = (r: Rig, id: string) => (viewSide(r.view).mirror ? counterparts(r).get(id) ?? id : id);
function moveEnd1(r0: Rig, endId: string, dx: number, dy: number): Rig {
  const { a, mirror } = viewSide(r0.view), id = mirror ? counterparts(r0).get(endId) ?? endId : endId, r = mirror ? twinRig(r0) : r0, c = ikChain(r, id), back = (q: Rig) => (mirror ? twinRig(q) : q); if (!c || (!dx && !dy)) return r0; if (mirror) dx = -dx;
  const by = new Map(r.bones.map((b) => [b.id, b])), M0 = poseBones(r, a), seen = (M: Map<string, Aff>) => boneAngle(M.get(id)!), end0 = seen(M0), eb = by.get(id)!, low = by.get(c[1])!, rel0 = wrapD(end0 - boneAngle(M0.get(low.id)!)), keep = (q: Rig): Rig => {      // the foot keeps its angle; a hand too, as far as a wrist goes
    const M = poseBones(q, a), lo = boneAngle(M.get(low.id)!); let want = end0; if (eb.role === "hand") want = lo + rel0 + Math.max(-35, Math.min(35, wrapD(end0 - lo - rel0))); const d = wrapD(want - seen(M)); if (Math.abs(d) < 1e-3) return q;
    if (!q.endsFollow || !twoAngles(q)) return turnBone(q, id, d, a); const e = (effView(q, a).get(id)!.a * Math.PI) / 180; return { ...q, pose: { ...q.pose, [id]: (q.pose[id] ?? 0) + d * Math.cos(e) }, fw: { ...(q.fw ?? {}), [id]: (q.fw?.[id] ?? 0) + d * Math.sin(e) * fwSign(eb) } }; }, at = (q: Rig): [number, number] => { const m = poseBones(q, a).get(id)!; return [m[4], m[5]]; }, p0: [number, number] = [M0.get(id)![4], M0.get(id)![5]], tx = p0[0] + dx, ty = p0[1] + dy;
  if (!twoAngles(r)) return back(keep(solveIK2(r, c[0], c[1], tx, ty, a)));
  const ev = effView(r, a), D = Math.PI / 180, W = new Map<string, M3>(), wOf = (b: Bone): M3 => { let w = W.get(b.id); if (w) return w; const P = b.parent ? by.get(b.parent) : undefined; w = P ? next3(wOf(P), r, b) : rootPitch(r); W.set(b.id, w); return w; };
  const dirOf = (q: string) => { const b = by.get(q)!, e = ev.get(q)!, rho = restEff(b, e).ang * D, w = (e.mirror ? -e.a : e.a) * D, u = [Math.cos(rho) * Math.cos(w), Math.sin(rho), Math.cos(rho) * Math.sin(w)], m = wOf(b); return [m[0] * u[0] + m[1] * u[1] + m[2] * u[2], m[3] * u[0] + m[4] * u[1] + m[5] * u[2], m[6] * u[0] + m[7] * u[1] + m[8] * u[2]]; }, L = (q: string) => restAt(by.get(q)!, ev.get(q)!.a).len * (r.ls?.[q] ?? 1);
  const l1 = L(c[0]), l2 = L(c[1]), t0 = dirOf(c[0]), s0 = dirOf(c[1]), ca = Math.cos(a * D), sa = Math.sin(a * D), D0 = [0, 1, 2].map((i) => t0[i] * l1 + s0[i] * l2), k0 = (() => { const l = Math.hypot(...D0) || 1, n = D0.map((v) => v / l), al = t0.reduce((x, v, i) => x + v * n[i], 0); return t0.map((v, i) => v - al * n[i]); })(), kl = Math.hypot(...k0), leg = by.get(c[0])!.role === "thigh"; let hint = kl > 0.04 ? k0.map((v) => v / kl) : [0, 0, leg ? 1 : -1];
  if ((r.hose?.[c[0]] ?? 0) > 0.3) {      // 〰 a rubber hose curves in the picture, not towards you (there it would only look short): the side it bends to stays; a straight one bends out and down
    const dep = [-sa, 0, ca], flat = (v: number[]) => { const q = v.reduce((x, z, i) => x + z * dep[i], 0); return v.map((z, i) => z - q * dep[i]); }; D0.splice(0, 3, ...flat(D0)); const h = flat(hint), hl = Math.hypot(...h);
    if (kl > 0.04 && hl > 0.3) hint = h.map((v) => v / hl); else { const u: [number, number] = [D0[0] * ca + D0[2] * sa + dx, D0[1] + dy], ul = Math.hypot(...u) || 1, out = Math.sign(M0.get(c[0])![4] - (M0.get(by.get(c[0])!.parent ?? c[0])?.[4] ?? 0)) || 1, g = (-u[1] * out + u[0] * (leg ? 0 : 1)) < 0 ? -1 : 1, k: [number, number] = [(-u[1] / ul) * g, (u[0] / ul) * g]; hint = [k[0] * ca, k[1], k[0] * sa]; } }
  let best = r, bd = Infinity, ax = dx, ay = dy; for (let i = 0; i < 6; i++) {      // (the drawings of an angle are not a perfect 3D body: aimed again until the hand / foot is under the pointer)
    let T = [D0[0] + ax * ca, D0[1] + ay, D0[2] + ax * sa]; const depth = -T[0] * sa + T[2] * ca, X = T[0] * ca + T[2] * sa, reach = (l1 + l2) * 0.9995, flat = Math.hypot(X, T[1]); if (Math.hypot(flat, depth) > reach) { const f = Math.min(1, reach / flat), z = Math.sqrt(Math.max(0, reach * reach - (flat * f) ** 2)) * Math.sign(depth || 1), x1 = X * f; T = [x1 * ca - z * sa, T[1] * f, x1 * sa + z * ca]; }      // too far: first straight in the picture plane
    const len = Math.max(Math.abs(l1 - l2) + 0.01, Math.min(reach, Math.hypot(...T))), n = T.map((v) => v / (Math.hypot(...T) || 1)), hd = hint.reduce((x, v, j) => x + v * n[j], 0); let kn = hint.map((v, j) => v - hd * n[j]); const nl = Math.hypot(...kn); kn = nl > 1e-3 ? kn.map((v) => v / nl) : [0, 0, 1];
    const cs = (l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), sn = Math.sqrt(Math.max(0, 1 - cs * cs)), t1 = n.map((v, j) => v * cs + kn[j] * sn), e1 = n.map((v, j) => (v * len - t1[j] * l1) / l2), q = solvePose({ ...r, view: a }, { [c[0]]: { dir: t1 as [number, number, number] }, [c[1]]: { dir: e1 as [number, number, number] } }, a, { pose: r.pose, fw: r.fw ?? {} }), z: Rig = { ...r, pose: q.pose, fw: q.fw }, now = at(z), ex = tx - now[0], ey = ty - now[1], er = Math.hypot(ex, ey);
    if (er < bd) { bd = er; best = z; } if (er < 0.05) break; ax += ex; ay += ey; }
  return back(keep(best));
}
// one bone's 3D-projected screen angle + length factor in view a (its non-root ancestors' turns included)
function screenOf(rig: Rig, b: Bone, a: number): [number, number] {
  const by = new Map(rig.bones.map((q) => [q.id, q])), chain: Bone[] = [];
  for (let q: Bone | undefined = b; q && q.parent && by.get(q.parent); q = by.get(q.parent)) chain.unshift(q);
  let W = rootPitch(rig); for (const q of chain) W = next3(W, rig, q);
  const ev = effView(rig, a).get(b.id) ?? { a, mirror: false }; return proj3(W, restEff(b, ev).ang, a, ev.mirror ? -ev.a : ev.a);
}
// the limb's swing toward the front, inherited down the chain (hand follows forearm follows upper arm) until a centre bone
export function zOf(rig: Rig, boneId: string): number {
  const by = new Map(rig.bones.map((b) => [b.id, b]));
  for (let b = by.get(boneId); b; b = b.parent ? by.get(b.parent) : undefined) { const z = rig.z?.[b.id]; if (z) return z; if (b.side === "C") break; }
  return 0;
}
// every bone's posed matrix (character space, unmirrored) at view angle a. A limb swung toward / away from the camera is foreshortened
// along itself (its drawing and where its children start), never squashed across
export const twoAngles = (r: Rig) => r.template === "biped";
// +1 when the bone points up in the side view (a forward swing turns it clockwise there), -1 when it hangs down / points forward
export const fwSign = (b: Bone) => (Math.sin((restAt(b, 90).ang * Math.PI) / 180) < -0.3 ? 1 : -1);
// the turn a bone shows at view angle a (deg on screen, before the mirror)
export function dispRot(rig: Rig, b: Bone, a: number): number {
  const side = rig.pose[b.id] ?? 0; if (!twoAngles(rig)) return side;
  const r = (a * Math.PI) / 180, fw = (rig.fw?.[b.id] ?? 0) * fwSign(b) * Math.sin(r);
  if (!b.parent) return side + fw;      // the hips (they carry the whole body): side to side = a tilt of the whole body on screen, the same in every view
  return side * Math.cos(r) + fw;
}
// turn a bone by d degrees AS SEEN in view angle a: split into its side turn and forward swing (exact: it then shows d more)
export function turnBone(rig: Rig, id: string, d: number, a: number): Rig {
  const b = rig.bones.find((q) => q.id === id); if (!b || !d) return rig;
  if (!twoAngles(rig) || !b.parent) return { ...rig, pose: { ...rig.pose, [id]: (rig.pose[id] ?? 0) + d } };      // the hips: an on-screen tilt
  const ea = ((effView(rig, a).get(id)?.a ?? a) * Math.PI) / 180, c = Math.cos(ea), sn = Math.sin(ea);
  const at = (t: number): Rig => ({ ...rig, pose: Math.abs(c) > 1e-9 ? { ...rig.pose, [id]: (rig.pose[id] ?? 0) + t * c } : rig.pose, fw: Math.abs(sn) > 1e-9 ? { ...(rig.fw ?? {}), [id]: (rig.fw?.[id] ?? 0) + t * fwSign(b) * sn } : rig.fw });
  // V5.1: in true 3D the split shows d more only for small angles - scale it (secant steps) until the bone shows exactly d more
  const th0 = screenOf(rig, b, a)[0], err = (t: number) => wrapD(screenOf(at(t), b, a)[0] - th0 - d);
  let t0 = d, e0 = err(t0); if (Math.abs(e0) < 1e-5) return at(t0);
  let t1 = d - e0, e1 = err(t1), best = Math.abs(e1) < Math.abs(e0) ? t1 : t0, bestE = Math.min(Math.abs(e0), Math.abs(e1));
  for (let k = 0; k < 12 && bestE > 1e-5; k++) {
    const den = e1 - e0; if (Math.abs(den) < 1e-9) break;
    const t2 = Math.max(d - 360, Math.min(d + 360, t1 - (e1 * (t1 - t0)) / den)); t0 = t1; e0 = e1; t1 = t2; e1 = err(t1);
    if (Math.abs(e1) < bestE) { bestE = Math.abs(e1); best = t1; }
  }
  if (bestE <= 1e-4) return at(best);
  // the split cannot show it (a bone pointing almost at the camera): the smallest change of both angles that does (Newton, minimum norm)
  const sg = fwSign(b), base = at(best); let sd = base.pose[id] ?? 0, fd = (base.fw?.[id] ?? 0) * sg;
  const errSF = (S: number, F: number) => wrapD(screenOf({ ...rig, pose: { ...rig.pose, [id]: S }, fw: { ...(rig.fw ?? {}), [id]: F * sg } }, b, a)[0] - th0 - d);
  let e = errSF(sd, fd);
  for (let k = 0; k < 16 && Math.abs(e) > 1e-5; k++) {
    const h = 0.01, gs = (errSF(sd + h, fd) - e) / h, gf = (errSF(sd, fd + h) - e) / h, n2 = gs * gs + gf * gf; if (n2 < 1e-12) break;
    let ds = (-e * gs) / n2, df = (-e * gf) / n2; const m = Math.hypot(ds, df); if (m > 30) { ds *= 30 / m; df *= 30 / m; }
    let ok = false; for (let j = 0; j < 5; j++) { const e2 = errSF(sd + ds, fd + df); if (Math.abs(e2) < Math.abs(e)) { sd += ds; fd += df; e = e2; ok = true; break; } ds /= 2; df /= 2; }
    if (!ok) break;
  }
  return Math.abs(e) < bestE ? { ...rig, pose: { ...rig.pose, [id]: sd }, fw: { ...(rig.fw ?? {}), [id]: fd * sg } } : base;
}
export function clampRig(rig: Rig): Rig {
  let pose = rig.pose, fw = rig.fw;
  for (const b of rig.bones) {
    if ((b.min !== undefined || b.max !== undefined) && pose[b.id] !== undefined) { const v = Math.max(b.min ?? -1e9, Math.min(b.max ?? 1e9, pose[b.id])); if (v !== pose[b.id]) pose = { ...pose, [b.id]: v }; }
    if (twoAngles(rig) && (b.fwMin !== undefined || b.fwMax !== undefined) && fw?.[b.id] !== undefined) { const v = Math.max(b.fwMin ?? -1e9, Math.min(b.fwMax ?? 1e9, fw[b.id])); if (v !== fw[b.id]) fw = { ...fw, [b.id]: v }; }
  }
  return pose === rig.pose && fw === rig.fw ? rig : { ...rig, pose, fw };
}
const overLimits = (rig: Rig, ids: string[]) => ids.reduce((e, id) => {
  const b = rig.bones.find((q) => q.id === id)!, p = rig.pose[id] ?? 0, f = rig.fw?.[id] ?? 0;
  return e + Math.max(0, (b.min ?? -1e9) - p) + Math.max(0, p - (b.max ?? 1e9)) + (twoAngles(rig) ? Math.max(0, (b.fwMin ?? -1e9) - f) + Math.max(0, f - (b.fwMax ?? 1e9)) : 0);
}, 0);
// the left / right twin of each bone (same role, other side, in order); centre bones are their own
export function counterparts(rig: Rig): Map<string, string> {
  const out = new Map<string, string>(), list = (role: Role, side: Side) => rig.bones.filter((b) => b.role === role && b.side === side);
  for (const b of rig.bones) { if (b.side === "C") continue; const mine = list(b.role, b.side), other = list(b.role, b.side === "L" ? "R" : "L"), i = mine.indexOf(b); if (other[i]) out.set(b.id, other[i].id); }
  return out;
}
// the mirror twin: the same pose with left and right exchanged (what a mirrored view draws, flipped). Applying it twice gives the rig back
export function twinRig(r: Rig): Rig {
  const cp = counterparts(r), m = (id: string) => cp.get(id) ?? id;
  const map = (o: Record<string, number> | undefined, f: (v: number) => number) => { if (!o) return o; const out: Record<string, number> = {}; for (const b of r.bones) { const v = o[m(b.id)]; if (v !== undefined) out[b.id] = f(v); } return out; };
  const pinsOf = (P: Record<string, Pin> | undefined) => (P ? Object.fromEntries(Object.entries(P).map(([k, p]) => [m(k), { ...p, x: -p.x, ...(p.r !== undefined ? { r: 180 - p.r } : {}) }])) : undefined), pins = pinsOf(r.pins), hp = pinsOf(r.hp);
  const mv = r.mv ? Object.fromEntries(Object.entries(r.mv).map(([k, v]) => [m(k), [-v[0], v[1]] as [number, number]])) : undefined;      // 3D-6: moves / stretches / bend sides mirrored too
  const same = (o: Record<string, number> | undefined) => map(o, (v) => v);
  return { ...r, ...(r.hose ? { hose: same(r.hose) } : {}), ...(r.el ? { el: same(r.el) } : {}), ...(r.reach ? { reach: same(r.reach) as Record<string, 1> } : {}), ...(r.sd ? { sd: { ...map(r.sd, (v) => -v), ...Object.fromEntries(Object.entries(r.sd).filter(([k]) => k[0] === "=").map(([k, v]) => ["=" + m(k.slice(1)), v])) } } : {}), ...(r.fq ? { fq: map(r.fq, (v) => v) } : {}), ...(r.fy ? { fy: map(r.fy, (v) => -v) } : {}), ...(r.fd ? { fd: map(r.fd, (v) => (v === 4 ? 5 : v === 5 ? 4 : v)) } : {}), pose: map(r.pose, (v) => -v)!, fw: map(r.fw, (v) => v), z: map(r.z, (v) => v), vo: map(r.vo, (v) => -v), pins, ...(hp ? { hp } : {}), root: r.root ? { ...r.root, x: -r.root.x } : undefined, ...(mv ? { mv } : {}), ...(r.ls ? { ls: map(r.ls, (v) => v) } : {}), ...(r.bs ? { bs: map(r.bs, (v) => v) } : {}), ...(r.bendDir ? { bendDir: map(r.bendDir, (v) => -v) } : {}) };
}
// the rig as the current view poses it: the mirror twin in mirrored views (so turning past the back / front never swaps the sides)
export const viewRig = (r: Rig): Rig => (viewSide(r.view).mirror && twoAngles(r) ? twinRig(r) : r);
// the body offset as view a shows it
export function rootAt(rig: Rig, a: number): [number, number] {
  const r = rig.root; void a; return r ? [r.x, r.y] : [0, 0];      // on screen, the same in every view: turning spins the character where it stands (owner video 2026-12-03)
}
// move the body by (dx, dy) on screen
export function moveRoot(rig: Rig, dx: number, dy: number, a: number): Rig {
  const r = rig.root ?? { x: 0, y: 0 }; void a; return { ...rig, root: { x: r.x + dx, y: r.y + dy } };
}
// the hip / shoulder (rest, without the body offset) a pin is measured from, at view a
function pinBase(rig: Rig, endId: string, a: number): number {
  const c = ikChain(rig, endId), up = c && rig.bones.find((q) => q.id === c[0]); if (!up) return 0;
  return restEff(up, effView(rig, a).get(up.id)!).x;
}
// where a pin holds its hand / foot in view a (character space, unmirrored)
export function pinTarget(rig: Rig, endId: string, a: number): { x: number; y: number } | null {
  const p = rig.hp?.[endId] ?? rig.pins?.[endId]; if (!p) return null; if (!twoAngles(rig) || p.z === undefined) return { x: p.x, y: p.y };
  const t = (a * Math.PI) / 180; return { x: pinBase(rig, endId, a) + p.x * Math.cos(t) + p.z * Math.sin(t), y: p.y };
}
// a pin at the point (x, y) as seen in view a
export function pinFrom(rig: Rig, endId: string, x: number, y: number, a: number): { x: number; y: number; z?: number } {
  if (!twoAngles(rig)) return { x, y };
  const t = (a * Math.PI) / 180, rel = x - pinBase(rig, endId, a); return { x: rel * Math.cos(t), y, z: rel * Math.sin(t) };
}
// a limb's world forward / back angle in the side view (deg): its rest there plus every swing above it
function sagittal(rig: Rig): (b: Bone) => number {
  const by = new Map(rig.bones.map((b) => [b.id, b])), acc = new Map<string, number>(), two = twoAngles(rig);
  const rho = (b: Bone): number => { let v = acc.get(b.id); if (v !== undefined) return v; v = (two ? (rig.fw?.[b.id] ?? 0) * fwSign(b) : 0) + (b.parent && by.get(b.parent) ? rho(by.get(b.parent)!) : 0); acc.set(b.id, v); return v; };
  return (b) => restAt(b, 90).ang + rho(b);
}
// how far a bone swings toward the character's front (-1 .. 1): its manual "toward front" plus its forward swing; decides front / behind
export function depthZ(rig: Rig, boneId: string): number {
  const b = rig.bones.find((q) => q.id === boneId); if (!b) return 0;
  let z = zOf(rig, boneId);
  if (twoAngles(rig) && b.side !== "C") {
    const sg = sagittal(rig), by = new Map(rig.bones.map((q) => [q.id, q])); let top = b; while (top.parent && by.get(top.parent)?.side !== "C" && by.get(top.parent)) top = by.get(top.parent)!;
    const fwd = (q: Bone) => Math.cos((sg(q) * Math.PI) / 180) - Math.cos((restAt(q, 90).ang * Math.PI) / 180);
    z += 1.2 * (fwd(top) + fwd(b)) / 2;
  }
  return Math.max(-1, Math.min(1, z));
}
// every bone's posed matrix (character space, unmirrored) at view angle a. A limb swung toward / away from the camera is foreshortened
// along itself (its drawing and where its children start), never squashed across
// (owner 2026-12-14 "connected with their parent parts") rig.endsFollow: a hand / foot turns exactly as its forearm / shin turns on screen
// (fixed to it at the wrist / ankle like one piece), plus only its own bend (the pose); its view drawing (360 Angle Creator) does the shape
// (owner 2026-12-13 "make the character look fit") a hand / foot seen end-on keeps the line of its forearm / shin as drawn (its own
// on-screen angle means nothing then: the shoe stood on its side), turning with its bone again as it comes round
export function poseBones(rig: Rig, a: number): Map<string, Aff> {
  const by = new Map(rig.bones.map((b) => [b.id, b])), ev = effView(rig, a), rest = new Map<string, Aff>(), un = new Map<string, Aff>(), out = new Map<string, Aff>();
  const restOf = (b: Bone) => { let m = rest.get(b.id); if (!m) rest.set(b.id, (m = restWorld(restEff(b, ev.get(b.id)!)))); return m; };
  const two = twoAngles(rig), FS = new Map<string, number>(), W3 = new Map<string, M3>(), D3 = new Map<string, [number, number]>();
  const wOf = (b: Bone): M3 => { let w = W3.get(b.id); if (w) return w; const P = b.parent ? by.get(b.parent) : undefined; w = P ? next3(wOf(P), rig, b) : rootPitch(rig); W3.set(b.id, w); return w; };      // the hips: their pitch (3D); their side turn stays an on-screen tilt
  const d3 = (b: Bone): [number, number] => { let q = D3.get(b.id); if (q) return q; { const e = ev.get(b.id)!, r = restEff(b, e), [th, l] = proj3(wOf(b), r.ang, a, e.mirror ? -e.a : e.a); q = [wrapD(th - r.ang), l]; } D3.set(b.id, q); return q; };      // [turn on screen from its rest, length factor]
  const endTurn = (b: Bone) => { const [t, l] = d3(b), P = b.parent ? by.get(b.parent) : undefined; if ((b.role !== "hand" && b.role !== "foot") || !P) return t; if (rig.endsFollow) return d3(P)[0] + dispRot(rig, b, ev.get(b.id)!.a); const u0 = Math.max(0, Math.min(1, (l - 0.15) / 0.45)), u = u0 * u0 * (3 - 2 * u0), pt = d3(P)[0]; return pt + wrapD(t - pt) * u; };
  const topOf = (b: Bone) => (b.role === "upperArm" || b.role === "thigh" ? b.id : (b.role === "forearm" || b.role === "shin") && b.parent ? b.parent : null), springy = (b: Bone): number => { if (!rig.sd) return 1; const t = topOf(b); return t ? rig.sd["=" + t] ?? 1 : 1; }, thin = (b: Bone): number => { const t = topOf(b); return t && (rig.reach?.[t] || rig.sd?.["=" + t] !== undefined) ? 1 / Math.sqrt(Math.max(0.3, Math.min(4, (rig.ls?.[b.id] ?? 1) * springy(b)))) : 1; };      // (longer = thinner)
  const fs = (b: Bone) => {
    let f = FS.get(b.id); if (f !== undefined) return f; f = (rig.ls?.[b.id] ?? 1) * springy(b);      // 3D-6 Stretch Bone: the bone's own length factor; 〰 an elastic limb's stretch now
    const ea = (ev.get(b.id)!.a * Math.PI) / 180;
    if (b.side !== "C") { const z = zOf(rig, b.id); if (z) f = 1 - 0.35 * Math.min(1, Math.abs(z)) * Math.abs(Math.cos(ea)); }
    if (two && b.parent && b.role !== "hand" && b.role !== "foot" && (b.side !== "C" || b.role === "spine" || b.role === "chest" || b.role === "neck")) f *= Math.max(0.06, d3(b)[1]);      // (owner 2026-12-13 "make the character look fit": a hand / foot is a drawing that turns as one piece - squeezed along its bone it became a sliver when it pointed at the camera (kneeling / sitting / reaching seen from the front); its view drawing does the turning)      // swung toward / away from the camera: shorter (seen end-on almost a point, as it really looks; a floor keeps the matrix whole)
    FS.set(b.id, f); return f;
  };
  const posed = (b: Bone): Aff => {
    let m = un.get(b.id); if (m) return m;
    const P = b.parent ? by.get(b.parent) : undefined;
    const rot = R((rig.sd?.[b.id] ?? 0) + (!two ? dispRot(rig, b, ev.get(b.id)!.a) : !P ? (rig.pose[b.id] ?? 0) + d3(b)[0] : endTurn(b) - d3(P)[0]));      // each bone turns by its own projected turn minus its parent's (the hips: side tilt + their pitch seen)
    if (P) { const L = affMul(affInv(restOf(P)), restOf(b)), f = fs(P); m = affMul(affMul(posed(P), [L[0], L[1], L[2], L[3], L[4] * f, L[5]]), rot); }
    else { const [rx, ry] = rootAt(rig, a); m = affMul(T(rx, ry), affMul(restOf(b), rot)); }      // the body moved
    const mv = rig.mv?.[b.id]; if (mv && (mv[0] || mv[1])) m = affMul(T(mv[0], mv[1]), m); const bs = rig.bs?.[b.id]; if (bs !== undefined && bs !== 1) m = affMul(m, [bs, 0, 0, bs, 0, 0]);      // 3D-6 E: the bone moved on its own (its children go with it)
    un.set(b.id, m); const f = fs(b); { const w = thin(b); out.set(b.id, f === 1 && w === 1 ? m : affMul(m, [f, 0, 0, w, 0, 0])); } return m;
  };
  rig.bones.forEach(posed);
  if (two) uncrossLegs(rig, a, out);
  return out;
}
// owner 2026-12-13 ("cheat it so the legs never cross"): seen at an angle, a stride whose near leg is forward makes the legs cross (true 3D:
// the near hip is on the far side of the step) - on a flat-coloured character that reads as an X. The cartoon way: the hips swap over with
// the feet, so the legs always open out from their own side. Each leg is sheared about its ankle (the feet stay exactly where they are, the
// hip end moves), smoothly by how far the feet have passed each other (no pops), only at the 3/4 views (from the front / back a crossing
// is the pose's own; from the side the hips are one behind the other) and never when the legs are crossed on purpose (seen crossed from the front too: ankles crossed, cross-legged)
function uncrossLegs(rig: Rig, a: number, out: Map<string, Aff>) {
  const ra = (a * Math.PI) / 180, w = Math.min(1, Math.abs(Math.sin(ra)) / 0.5) * Math.min(1, Math.abs(Math.cos(ra)) / 0.5); if (w <= 1e-3) return;      // full at the 3/4 views, none at front / side / back (side: the hips are one behind the other)
  const thigh = (s: Side) => rig.bones.find((b) => b.role === "thigh" && b.side === s), R = thigh("R"), L = thigh("L"); if (!R || !L) return;
  const legOf = (t: Bone) => { const ids = new Set([t.id]); for (let grow = true; grow; ) { grow = false; for (const b of rig.bones) if (b.parent && ids.has(b.parent) && !ids.has(b.id)) { ids.add(b.id); grow = true; } } return { ids, ft: rig.bones.find((b) => ids.has(b.id) && b.role === "foot") }; };
  const lr = legOf(R), ll = legOf(L); if (!lr.ft || !ll.ft) return;
  const geo = (M: Map<string, Aff>, t: Bone, ft: Bone) => { const h = M.get(t.id), f = M.get(ft.id); return h && f ? [h[4], h[5], f[4], f[5]] : null; };
  const gR = geo(out, R, lr.ft), gL = geo(out, L, ll.ft); if (!gR || !gL) return;
  const hd = gR[0] - gL[0]; if (Math.abs(hd) < 1) return;
  const r = (gR[2] - gL[2]) / hd; if (r >= 0.5) return;
  const F = poseBones(rig, 0), fR = geo(F, R, lr.ft), fL = geo(F, L, ll.ft);
  if (fR && fL && Math.abs(fR[0] - fL[0]) >= 1 && (fR[2] - fL[2]) / (fR[0] - fL[0]) < 0.5) return;      // crossed on purpose
  // over the whole step, not in the frame the feet pass each other: in 2 frames both legs jumped sideways at every step (owner 2026-12-31: "why is there vibration")
  const leg = Math.max(Math.hypot(gR[2] - gR[0], gR[3] - gR[1]), Math.hypot(gL[2] - gL[0], gL[3] - gL[1])), far = (0.42 * leg) / Math.abs(hd), t = Math.max(0, Math.min(1, (0.5 - r) / (0.5 + far))), k = 1 - 2 * w * t * t * (3 - 2 * t), c = (gR[0] + gL[0]) / 2;
  const below = new Set<string>([lr.ft.id, ll.ft.id]); for (let grow = true; grow; ) { grow = false; for (const b of rig.bones) if (b.parent && below.has(b.parent) && !below.has(b.id)) { below.add(b.id); grow = true; } }
  for (const [g, ids] of [[gR, lr.ids], [gL, ll.ids]] as const) {
    const dx = (k - 1) * (g[0] - c), span = g[3] - g[1], len = Math.hypot(g[2] - g[0], g[3] - g[1]); if (Math.abs(dx) < 1e-3) continue;
    const se = Math.max(span, 0.3 * len, 1e-3), S: Aff = [1, 0, -dx / se, 1, (dx * g[3]) / se, 0];      // a leg raised (foot level with / above the hip): its hip end moves less (smoothly, no pops)
    for (const id of ids) { if (below.has(id)) continue; const m = out.get(id); if (m) out.set(id, affMul(S, m)); }      // the foot (and toe) keep their drawing exactly: the ankle does not move
  }
}
// 3D-A: every bone's facing seen from view a - its own view (the pad column: which side of the part faces the camera, 0..180 +
// mirrored) and how much its tip points at the camera (tow: 1 = straight at it, -1 = straight away, 0 = across; the pad row)
export function boneFacing(rig: Rig, a: number): Map<string, { a: number; mirror: boolean; tow: number }> {
  const by = new Map(rig.bones.map((b) => [b.id, b])), ev = effView(rig, a), two = twoAngles(rig), W3 = new Map<string, M3>(), out = new Map<string, { a: number; mirror: boolean; tow: number }>();
  const wOf = (b: Bone): M3 => { let w = W3.get(b.id); if (w) return w; const P = b.parent ? by.get(b.parent) : undefined; w = P ? next3(wOf(P), rig, b) : rootPitch(rig); W3.set(b.id, w); return w; };
  for (const b of rig.bones) {
    const e = ev.get(b.id)!; let tow = 0;
    if (two) { const W = wOf(b), r = restEff(b, e), t = (e.a * Math.PI) / 180, ca = Math.cos(t), sa = Math.sin(t), rh = (r.ang * Math.PI) / 180, ux = Math.cos(rh) * ca, uy = Math.sin(rh), uz = Math.cos(rh) * sa;
      const vx = W[0] * ux + W[1] * uy + W[2] * uz, vy = W[3] * ux + W[4] * uy + W[5] * uz, vz = W[6] * ux + W[7] * uy + W[8] * uz, n = Math.hypot(vx, vy, vz) || 1; tow = (-vx * sa + vz * ca) / n; }
    out.set(b.id, { a: e.a, mirror: e.mirror, tow });
  }
  return out;
}
// 3D-7 Auto Hand Flip: where the palm faces in the 3D pose. No twist in our motion data, so the palm's direction is carried along with
// the arm's 3D turn from its rest (palm toward the body), and a hand raised above the elbow turns its palm forward (a wave, "hands up").
// Returns how much the palm faces the camera now and in the rest pose (-1 away .. 1 toward)
export function palmAt(rig: Rig, a: number, hand: string): { now: number; rest: number } | null {
  if (!twoAngles(rig)) return null; const by = new Map(rig.bones.map((b) => [b.id, b])), b = by.get(hand); if (!b) return null;
  const W3 = new Map<string, M3>(), wOf = (q: Bone): M3 => { let w = W3.get(q.id); if (w) return w; const P = q.parent ? by.get(q.parent) : undefined; w = P ? next3(wOf(P), rig, q) : rootPitch(rig); W3.set(q.id, w); return w; };
  const e = effView(rig, a).get(hand)!, r = restEff(b, e), t = (e.a * Math.PI) / 180, ca = Math.cos(t), sa = Math.sin(t), rh = (r.ang * Math.PI) / 180, u = [Math.cos(rh) * ca, Math.sin(rh), Math.cos(rh) * sa];
  const R0 = poseBones({ ...rig, pose: {}, sd: undefined, fw: {}, root: undefined, pins: undefined, mv: undefined }, 0), hips = rig.bones.find((q) => !q.parent), hj = R0.get(hand), hp = hips ? R0.get(hips.id) : undefined; if (!hj || !hp) return null;
  const sg = hj[4] < hp[4] ? 1 : -1, W = wOf(b), app = (v: number[]) => [W[0] * v[0] + W[1] * v[1] + W[2] * v[2], W[3] * v[0] + W[4] * v[1] + W[5] * v[2], W[6] * v[0] + W[7] * v[1] + W[8] * v[2]];
  const v = app(u), vl = Math.hypot(v[0], v[1], v[2]) || 1, vh = v.map((q) => q / vl), nt = app([sg, 0, 0]);
  const up = Math.max(0, Math.min(1, (-vh[1] - 0.15) / 0.6)), k = up * up * (3 - 2 * up), F = [-vh[2] * vh[0], -vh[2] * vh[1], 1 - vh[2] * vh[2]], fl = Math.hypot(F[0], F[1], F[2]) || 1;
  const n = nt.map((q, i) => q * (1 - k) + (F[i] / fl) * k), nl = Math.hypot(n[0], n[1], n[2]) || 1, cam = [-sa, 0, ca];
  return { now: (n[0] * cam[0] + n[2] * cam[2]) / nl, rest: sg * cam[0] };
}
// 3D-5 a bone hand's 3D frame now, in the view (x right, y down on the screen, z toward the camera): v = the fingers' direction, n = the
// palm's normal (as palmAt: carried by the arm, forward when raised), t = the thumb's side (rest: forward). null = a 2D-only rig
export function handFrame(rig: Rig, a: number, hand: string): { v: number[]; n: number[]; t: number[] } | null {
  if (!twoAngles(rig)) return null; const by = new Map(rig.bones.map((b) => [b.id, b])), b = by.get(hand); if (!b) return null;
  const W3 = new Map<string, M3>(), wOf = (q: Bone): M3 => { let w = W3.get(q.id); if (w) return w; const P = q.parent ? by.get(q.parent) : undefined; w = P ? next3(wOf(P), rig, q) : rootPitch(rig); W3.set(q.id, w); return w; };
  const e = effView(rig, a).get(hand)!, r = restEff(b, e), t = (e.a * Math.PI) / 180, ca = Math.cos(t), sa = Math.sin(t), rh = (r.ang * Math.PI) / 180, u = [Math.cos(rh) * ca, Math.sin(rh), Math.cos(rh) * sa];
  const R0 = poseBones({ ...rig, pose: {}, sd: undefined, fw: {}, root: undefined, pins: undefined, mv: undefined }, 0), hips = rig.bones.find((q) => !q.parent), hj = R0.get(hand), hp = hips ? R0.get(hips.id) : undefined; if (!hj || !hp) return null;
  const sg = hj[4] < hp[4] ? 1 : -1, W = wOf(b), app = (v: number[]) => [W[0] * v[0] + W[1] * v[1] + W[2] * v[2], W[3] * v[0] + W[4] * v[1] + W[5] * v[2], W[6] * v[0] + W[7] * v[1] + W[8] * v[2]];
  const nrm = (v: number[]) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return v.map((q) => q / l); };
  const vh = nrm(app(u)), nt = app([sg, 0, 0]), up = Math.max(0, Math.min(1, (-vh[1] - 0.15) / 0.6)), k = up * up * (3 - 2 * up), F = nrm([-vh[2] * vh[0], -vh[2] * vh[1], 1 - vh[2] * vh[2]]);
  let n = nrm(nt.map((q, i) => q * (1 - k) + F[i] * k)); const dn = n[0] * vh[0] + n[1] * vh[1] + n[2] * vh[2]; n = nrm(n.map((q, i) => q - dn * vh[i]));
  const th = nrm([vh[1] * n[2] - vh[2] * n[1], vh[2] * n[0] - vh[0] * n[2], vh[0] * n[1] - vh[1] * n[0]].map((q) => -sg * q));      // the thumb: toward the body's middle with the palm forward, forward at rest
  const cam = [-sa, 0, ca], rt = [ca, 0, sa], view = (q: number[]) => [q[0] * rt[0] + q[2] * rt[2], q[1], q[0] * cam[0] + q[2] * cam[2]];
  return { v: view(vh), n: view(n), t: view(th) };
}
// 3D-5 a bone hand's length / its own drawing's diagonal; the last drawn bones of each bone hand (part space, for Show Bone)
export const BH_LEN = 0.5;
export const BH_LAST = new Map<Id, { char: Id; bones: [number, number][][]; names: string[]; len: number }>();
// 3D-7 the hand / foot drawings (elements): a part's point-only drawings named by element - Ben's sheet drawings (ids <part>_sheet_<tag>_<i>)
// or extra.el (made in the Sprite Editor)
export { elTag, elOfShape } from "./sprites";
// 3D-7 which drawing each hand / foot shows at this frame: a sprite key (Sprite Editor: one of its element drawings, or a library / SVG
// sprite in its slot), else the Hands Facing key (Up = Palm, Down = Back), else Auto Hand Flip (the palm turned to / away from the camera),
// else the angle's own drawing (3D-A). force = the element tag shown at every point ("-" = none: a slot sprite shows); flip = mirrored
export interface ElPlan { idx: number; force: string | null; flip: boolean }
export function elPlan(rig0: Rig, rig: Rig, a: number, get: (id: Id) => SceneNode | undefined): Map<Id, ElPlan> {
  const out = new Map<Id, ElPlan>(), has = (part: Id, tag: string) => { const g = get(part); return !!g && g.kind === "group" && g.children.some((c) => elOfShape(get(c)) === tag); };
  for (const p of rig.parts) {
    const g = get(p.node); if (!g || g.kind !== "group") continue; const role = rig.bones.find((b) => b.id === p.bone)?.role;
    const set = spriteSetOf(g), raw = rig0.sprite?.[p.node] ?? 0, idx = set?.morph && raw >= 1 ? raw : Math.round(raw), ref = set && idx > 0 ? set.list[Math.floor(Math.min(idx, set.list.length)) - 1] : undefined;
    const hf = role === "hand" ? Math.round(rig0.hf?.[p.node] ?? 0) : 0, ho = role === "hand" ? rig0.hand?.p?.[p.node] : undefined, flip = hfFlip(hf) !== !!ho?.flip;
    if (role === "hand" && rig0.bh?.[p.node]) { out.set(p.node, { idx: 0, force: "-", flip }); continue; }      // 3D-5 a bone hand: drawn by bonePass (its own drawings hidden)
    let force: string | null = null, slot = idx;
    if (ref && "sheet" in ref) { force = elTag(ref.sheet); slot = 0; }
    else if (ref) force = "-";
    else if (role === "hand") {
      const f = hfFace(hf); let want: string | null = f === 1 ? "palm" : f === 2 ? "back" : null;
      if (!f && rig0.hand?.auto !== false && (has(p.node, "palm") || has(p.node, "back"))) { const q = palmAt(rig, a, p.bone); if (q) { const d = q.now - q.rest; want = q.now > 0.45 && d > 0.45 ? "palm" : q.now < -0.45 && d < -0.45 ? "back" : null; } }
      if (want && ho?.back) want = want === "palm" ? "back" : "palm";
      if (want && has(p.node, want)) force = want;
    }
    if (force || flip || slot !== idx) out.set(p.node, { idx: slot, force, flip });
  }
  return out;
}
export const boneTip = (m: Aff, len: number): [number, number] => [m[4] + m[0] * len, m[5] + m[1] * len];
export const boneAngle = (m: Aff) => (Math.atan2(m[1], m[0]) * 180) / Math.PI;

// ---- IK: two bones (upper -> lower, e.g. thigh -> shin) reach toward a point (character space, the view's own rig); returns the new rig ----
// the turns go in AS SEEN in the view (split into side turn / forward swing). A leg seen from the front or back bends its knee FORWARD
// (toward / away from the camera: the leg gets shorter) instead of sideways
export function solveIK2(rig: Rig, upperId: string, lowerId: string, tx: number, ty: number, a = viewSide(rig.view).a, force?: number): Rig {
  const up = rig.bones.find((b) => b.id === upperId), lo = rig.bones.find((b) => b.id === lowerId);
  if (!up || !lo) return rig;
  const ang = (x: number, y: number) => (Math.atan2(y, x) * 180) / Math.PI, wrap = (d: number) => ((d % 360) + 540) % 360 - 180, ea = effView(rig, a).get(upperId)!.a;
  const EV = effView(rig, a), BS0 = rig.bs && Object.keys(rig.bs).length ? poseBones(rig, a) : null, lenOf = (b: Bone) => { const q = BS0?.get(b.id); return restAt(b, EV.get(b.id)!.a).len * (q ? Math.hypot(q[2], q[3]) : 1); };
  if (twoAngles(rig) && up.role === "thigh" && Math.abs(Math.cos((ea * Math.PI) / 180)) > 0.75) {
    let r: Rig = rig;
    const L = lenOf(up) + lenOf(lo), sa = Math.sin((ea * Math.PI) / 180);
    let kf = 1;      // the real reach / the straight leg's (the parted knees bend it a little)
    for (let k = 0; k < 6; k++) {
      let M = poseBones(r, a); const mu = M.get(upperId)!, d = Math.hypot(tx - mu[4], ty - mu[5]), q = Math.min(1, d / (L * kf));
      const c2 = Math.max(0, Math.min(1, (q * q - sa * sa) / Math.max(1e-6, 1 - sa * sa))), th = (Math.acos(Math.sqrt(c2)) * 180) / Math.PI;
      const o = up.side === "L" ? -1 : 1;      // the knees part a little as they come forward (a crouch reads from the front)
      r = clampRig({ ...r, fw: { ...(r.fw ?? {}), [upperId]: th, [lowerId]: -2 * th }, pose: { ...r.pose, [lowerId]: -o * 0.5 * th } });
      M = poseBones(r, a); const m2 = M.get(upperId)!, [ex, ey] = boneTip(M.get(lowerId)!, lenOf(lo));
      kf = Math.max(0.5, Math.min(1, Math.hypot(ex - m2[4], ey - m2[5]) / Math.max(1e-6, L * Math.sqrt(c2 + (1 - c2) * sa * sa))));
      r = turnBone(r, upperId, wrap(ang(tx - m2[4], ty - m2[5]) - ang(ex - m2[4], ey - m2[5])), a);
    }
    return refineIK(r, upperId, lowerId, tx, ty, a, lenOf(lo));
  }
  const M0 = poseBones(rig, a), cur = wrap(boneAngle(M0.get(lowerId)!) - boneAngle(M0.get(upperId)!));
  // both ways a knee / elbow can bend; keep the one its limits allow (a knee only bends back), else the way it bends now
  const solve = (bend: number) => {
    let r = rig;
    for (let k = 0; k < (twoAngles(rig) ? 4 : 1); k++) {      // persons: again with the new lengths (a swing toward the camera shortens the limb)
      let M = poseBones(r, a); const mu = M.get(upperId)!;
      const ml = M.get(lowerId)!, L1 = lenOf(up) * (Math.hypot(mu[0], mu[1]) / (BS0 ? Math.hypot(mu[2], mu[3]) : 1)), L2 = lenOf(lo) * (Math.hypot(ml[0], ml[1]) / (BS0 ? Math.hypot(ml[2], ml[3]) : 1));
      const sx = mu[4], sy = mu[5], dx = tx - sx, dy = ty - sy, d = Math.max(1e-6, Math.min(L1 + L2 - 1e-6, Math.hypot(dx, dy)));
      const base = ang(dx, dy), aIn = (Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)))) * 180) / Math.PI;
      const want1 = base - bend * aIn, kx = sx + Math.cos((want1 * Math.PI) / 180) * L1, ky = sy + Math.sin((want1 * Math.PI) / 180) * L1, want2 = ang(tx - kx, ty - ky);
      r = turnBone(r, upperId, wrap(want1 - boneAngle(mu)), a);
      M = poseBones(r, a); r = turnBone(r, lowerId, wrap(want2 - boneAngle(M.get(lowerId)!)), a);
    }
    if (twoAngles(rig)) r = refineIK(r, upperId, lowerId, tx, ty, a, lenOf(lo));      // V5.1 true 3D: bending also changes how long the limb looks - finish exactly
    return { r, over: overLimits(r, [upperId, lowerId]) };
  };
  // 3D-6: Reverse Joint Angle forces a side; Keep Bend Direction keeps the side the joint bends to (recorded, or for a leg: the knee
  // toward the toes) - no flipping when the hips pass over the feet
  if (force) return clampRig(solve(force).r);
  const kept = keepBendOn(rig) ? rig.bendDir?.[lowerId] ?? (up.role === "thigh" ? kneeSide(rig, upperId, lowerId, a, solve) : undefined) : undefined;
  if (kept) return clampRig(solve(kept).r);
  const pref = lo.bend ?? (cur >= 0 ? 1 : -1), A = solve(pref), B = solve(-pref);      // E2: a set bend direction wins (unless only the other way keeps the limits)
  return clampRig((B.over + 1e-6 < A.over ? B : A).r);
}
// a leg's natural bend side: the one that puts the knee toward the toes (the foot's direction on screen)
function kneeSide(rig: Rig, upperId: string, lowerId: string, a: number, solve: (b: number) => { r: Rig }): number | undefined {
  const ft = rig.bones.find((q) => q.parent === lowerId && q.role === "foot"); if (!ft) return undefined;
  const M0 = poseBones(rig, a), fm = M0.get(ft.id); if (!fm) return undefined; const dx = fm[0], dy = fm[1];
  const side = (r: Rig) => { const M = poseBones(r, a), h = M.get(upperId)!, k = M.get(lowerId)!; return (k[4] - h[4]) * dx + (k[5] - h[5]) * dy; };
  return side(solve(1).r) >= side(solve(-1).r) ? 1 : -1;
}
// 3D-6 Reverse Joint Angle: the limb that holds this bone bends the other way, its end (wrist / ankle) where it is; the new side is kept
export function limbOf(rig: Rig, id: string): [string, string] | null {
  const b = rig.bones.find((q) => q.id === id); if (!b) return null;
  if (b.role === "hand" || b.role === "foot") return ikChain(rig, id);
  if (b.role === "forearm" || b.role === "shin") return b.parent ? [b.parent, b.id] : null;
  if (b.role === "upperArm" || b.role === "thigh") { const c = rig.bones.find((q) => q.parent === id && (q.role === "forearm" || q.role === "shin")); return c ? [id, c.id] : null; }
  return null;
}
export function reverseJoint(rig: Rig, id: string, a = viewSide(rig.view).a): Rig {
  const c = limbOf(rig, id); if (!c) return rig; const [u, l] = c, M = poseBones(rig, a), lo = rig.bones.find((q) => q.id === l)!, [tx, ty] = boneTip(M.get(l)!, restAt(lo, effView(rig, a).get(l)!.a).len);
  const up = rig.bones.find((q) => q.id === u)!, ea = effView(rig, a).get(u)!.a;
  if (twoAngles(rig) && up.role === "thigh" && Math.abs(Math.cos((ea * Math.PI) / 180)) > 0.75) {      // seen from the front / back the knee bends toward / away from us: swap that
    const fw = { ...(rig.fw ?? {}) }; fw[u] = -(fw[u] ?? 0); fw[l] = -(fw[l] ?? 0); const r1: Rig = { ...rig, fw, bendDir: { ...(rig.bendDir ?? {}), [l]: -(rig.bendDir?.[l] ?? 1) } };
    return withEnd(r1, u, l, tx, ty, a, rig);
  }
  const cur = wrapD(boneAngle(M.get(l)!) - boneAngle(M.get(u)!)), side = cur >= 0 ? 1 : -1, r = solveIK2(rig, u, l, tx, ty, a, -side);
  return { ...r, bendDir: { ...(rig.bendDir ?? {}), [l]: -side } };
}
const withEnd = (r: Rig, u: string, l: string, tx: number, ty: number, a: number, _o: Rig) => refineIK(r, u, l, tx, ty, a, restAt(r.bones.find((q) => q.id === l)!, effView(r, a).get(l)!.a).len);
// V5.1: a few Newton steps on the two bones' on-screen turns until the end reaches (tx, ty) - in true 3D a bend toward / away from the
// camera changes the limb's length on screen, so the law-of-cosines step alone converges slowly between the front and the side
function refineIK(r: Rig, upperId: string, lowerId: string, tx: number, ty: number, a: number, len: number): Rig {
  const tip = (q: Rig) => { const M = poseBones(q, a); return boneTip(M.get(lowerId)!, len); }, h = 0.5;
  for (let k = 0; k < 4; k++) {
    const p = tip(r), ex = tx - p[0], ey = ty - p[1]; if (Math.hypot(ex, ey) < 0.05) break;
    const r1 = turnBone(r, upperId, h, a), r2 = turnBone(r, lowerId, h, a), p1 = tip(r1), p2 = tip(r2);
    const j11 = (p1[0] - p[0]) / h, j21 = (p1[1] - p[1]) / h, j12 = (p2[0] - p[0]) / h, j22 = (p2[1] - p[1]) / h, det = j11 * j22 - j12 * j21;
    if (Math.abs(det) < 1e-9) break;
    let d1 = (ex * j22 - j12 * ey) / det, d2 = (j11 * ey - j21 * ex) / det; const m = Math.max(Math.abs(d1), Math.abs(d2)); if (m > 25) { d1 *= 25 / m; d2 *= 25 / m; }
    const next = turnBone(turnBone(r, upperId, d1, a), lowerId, d2, a), q = tip(next);
    if (Math.hypot(tx - q[0], ty - q[1]) >= Math.hypot(ex, ey)) break;      // no better: keep what we have
    r = next;
  }
  return r;
}
// the chain IK drags from an end bone (hand -> forearm + upper arm, foot -> shin + thigh); else the bone and its parent
export function ikChain(rig: Rig, endId: string): [string, string] | null {
  const b = rig.bones.find((q) => q.id === endId); if (!b) return null;
  const P = b.parent ? rig.bones.find((q) => q.id === b.parent) : undefined, G = P?.parent ? rig.bones.find((q) => q.id === P.parent) : undefined;
  if ((b.role === "hand" || b.role === "foot") && P && G) return [G.id, P.id];
  return P ? [P.id, b.id] : null;
}

// ---- part drawings per view: morph or swap ----
const pathsOf = pathsOfGeom;
const same = (a: SubPath[], b: SubPath[]) => a.length === b.length && a.every((s, i) => s.nodes.length === b[i].nodes.length && s.closed === b[i].closed);
// ---- auto morph: two drawings with different points still morph (both outlines resampled to the same number of points, closed ones
// turned / reversed to line up best, extra pieces grow out of a point) - the view changes smoothly instead of popping (owner 2026-12-04)
type P2p = [number, number];
const NS = 48;
function flat(sp: SubPath): P2p[] {
  const N = sp.nodes; if (!N.length) return [];
  const out: P2p[] = [], segs = sp.closed ? N.length : N.length - 1;
  for (let i = 0; i < segs; i++) {
    const a = N[i], b = N[(i + 1) % N.length], c1: P2p = [a.x + a.ox, a.y + a.oy], c2: P2p = [b.x + b.ix, b.y + b.iy];
    for (let t = 0; t < 12; t++) { const u = t / 12, v = 1 - u; out.push([v * v * v * a.x + 3 * v * v * u * c1[0] + 3 * v * u * u * c2[0] + u * u * u * b.x, v * v * v * a.y + 3 * v * v * u * c1[1] + 3 * v * u * u * c2[1] + u * u * u * b.y]); }
  }
  if (!sp.closed || !segs) out.push([N[N.length - 1].x, N[N.length - 1].y]);
  return out;
}
function resample(pts: P2p[], closed: boolean, n = NS): P2p[] {
  if (pts.length < 2) return Array.from({ length: n }, () => (pts[0] ? [pts[0][0], pts[0][1]] : [0, 0]) as P2p);
  const P = closed ? [...pts, pts[0]] : pts, L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const tot = L[L.length - 1] || 1, out: P2p[] = []; let j = 1;
  for (let k = 0; k < n; k++) { const d = (tot * k) / (closed ? n : n - 1); while (j < P.length - 1 && L[j] < d) j++; const u = (d - L[j - 1]) / (L[j] - L[j - 1] || 1); out.push([P[j - 1][0] + (P[j][0] - P[j - 1][0]) * u, P[j - 1][1] + (P[j][1] - P[j - 1][1]) * u]); }
  return out;
}
function align(A: P2p[], B: P2p[]): P2p[] {      // closed outlines: the start point and direction of B that best match A
  let best = B, bd = Infinity;
  for (const rev of [false, true]) { const C = rev ? [...B].reverse() : B; for (let o = 0; o < C.length; o++) { let d = 0; for (let i = 0; i < A.length && d < bd; i++) { const q = C[(i + o) % C.length]; d += (A[i][0] - q[0]) ** 2 + (A[i][1] - q[1]) ** 2; } if (d < bd) { bd = d; best = C.map((_, i) => C[(i + o) % C.length]); } } }
  return best;
}
const centroid = (p: P2p[]): P2p => p.length ? [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length] : [0, 0];
const PAIRS = new WeakMap<object, WeakMap<object, { a: P2p[][]; b: P2p[][]; closed: boolean[] }>>();
function autoPair(g0: Geom, g1: Geom) {
  let m = PAIRS.get(g0); if (!m) PAIRS.set(g0, (m = new WeakMap())); let r = m.get(g1); if (r) return r;
  const A = pathsOf(g0), B = pathsOf(g1), n = Math.max(A.length, B.length), a: P2p[][] = [], b: P2p[][] = [], closed: boolean[] = [];
  const lastA = A.length ? resample(flat(A[A.length - 1]), A[A.length - 1].closed) : [[0, 0] as P2p], lastB = B.length ? resample(flat(B[B.length - 1]), B[B.length - 1].closed) : [[0, 0] as P2p];
  for (let i = 0; i < n; i++) {
    const sa = A[i], sb = B[i], cl = (sa ?? sb)!.closed && (sb ?? sa)!.closed;
    const pa = sa ? resample(flat(sa), sa.closed) : Array.from({ length: NS }, () => centroid(lastA)), pb0 = sb ? resample(flat(sb), sb.closed) : Array.from({ length: NS }, () => centroid(lastB));
    a.push(pa); b.push(cl && sa && sb ? align(pa, pb0) : pb0); closed.push(cl);
  }
  r = { a, b, closed }; m.set(g1, r); return r;
}
function autoMorph(g0: Geom, g1: Geom, u: number): Geom {
  const r = autoPair(g0, g1), sp: SubPath[] = r.a.map((pa, i) => ({ closed: r.closed[i], nodes: pa.map((p, k) => { const q = r.b[i][k]; return { x: p[0] + (q[0] - p[0]) * u, y: p[1] + (q[1] - p[1]) * u, ix: 0, iy: 0, ox: 0, oy: 0 }; }) }));
  const ev = (g0.type === "path" && g0.evenodd) || undefined;
  return geomOfPaths(sp, ev);
}
export function morphGeom(g0: Geom, g1: Geom, u: number, auto = false): Geom {
  if (u <= 0) return g0; if (u >= 1) return g1;
  const a = pathsOf(g0), b = pathsOf(g1);
  if (!same(a, b)) return auto ? autoMorph(g0, g1, u) : u < 0.5 ? g0 : g1;      // different outlines: auto morph, or swap at the middle
  const m = a.map((s, i) => ({ closed: s.closed, nodes: s.nodes.map((p, j) => { const q = b[i].nodes[j]; return { x: lerp(p.x, q.x, u), y: lerp(p.y, q.y, u), ix: lerp(p.ix, q.ix, u), iy: lerp(p.iy, q.iy, u), ox: lerp(p.ox, q.ox, u), oy: lerp(p.oy, q.oy, u) }; }) }));
  const ev = (g0.type === "path" && g0.evenodd) || undefined;
  return geomOfPaths(m, ev);
}
// ---- Phase 0.7 (owner 2026-12-20 "work as Cartoon Animator or better"): TURN BY SWITCHING, not by melting. Between two drawn angles a
// piece keeps ONE drawing that is moved / sized with its whole part (the part's box goes smoothly from one angle's box to the next), and
// switches to the next drawing half way - all pieces of a part together, so hair + its shade + its line stay together (CTA 360 Head /
// 360 Creator, Character Animator Head Turner, Moho switch layers). Better than a hard switch: a quick blend over 8 deg round the switch
// (SW_HALF each side). A drawing shrunk to a point (a view that does not see the piece) = hidden, never a ring on the face.
// Smooth (a true morph all the way) only where the piece is set to it (extra.turn = "smooth", or rig.turn = "morph"): for two drawings
// with matched points (Copy angle + edit, like CTA's deform / Live2D's warp keys).
export const SW_HALF = 4 / 45;      // half the switch blend, as a fraction of the 45 deg between two drawn angles
export type Box4 = [number, number, number, number];
export interface TurnPlan { B: Partial<Record<Slot, Box4>>; pre?: Partial<Record<0 | 180, Aff>>; rigid?: boolean }      // rigid: a bending limb - its drawings as drawn (no move / size: the bones place it)      // pre: (turned left) the flip back for the front / back drawings, in the part's space
const isShrunk = (g: Geom) => { if (g.type !== "path") return false; const sp = parseD(g.d); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of sp) for (const v of q.nodes) { x0 = Math.min(x0, v.x); y0 = Math.min(y0, v.y); x1 = Math.max(x1, v.x); y1 = Math.max(y1, v.y); } return !(x1 - x0 > 0.05 || y1 - y0 > 0.05); };
const SHRUNK = new WeakMap<object, boolean>();
export const shownDrawing = (g: Geom | null | undefined): Geom | null => { if (!g) return null; let k = SHRUNK.get(g); if (k === undefined) { k = isShrunk(g); SHRUNK.set(g, k); } return k ? null : g; };
// a drawing's box in its part's space (anchors + handles: the same rule for every angle)
export function partBox(g: Geom, L: Aff): Box4 | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of pathsOf(g)) for (const v of q.nodes) for (const [px, py] of [[v.x, v.y], [v.x + v.ix, v.y + v.iy], [v.x + v.ox, v.y + v.oy]] as [number, number][]) { const [x, y] = affApply(L, px, py); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return isFinite(x0) ? [x0, y0, x1, y1] : null;
}
const boxU = (a: Box4 | undefined, b: Box4 | null): Box4 | undefined => (!b ? a : !a ? b : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
export function addToPlan(P: TurnPlan, d: ShapeDraw, L: Aff) { const v = d.views; if (!v) return; for (const s of SLOTS) { const g = shownDrawing(v[s]); if (g) P.B[s] = boxU(P.B[s], partBox(g, L)); } }
const XFG = new WeakMap<object, Map<string, Geom>>();
function xfGeom(g: Geom, m: Aff): Geom {
  const key = m.map((q) => Math.round(q * 1e4)).join(","); let c = XFG.get(g); if (!c) XFG.set(g, (c = new Map())); kept.stale(c); const hit = c.get(key); if (hit) return hit;
  const sp = pathsOf(g).map((q) => ({ closed: q.closed, nodes: q.nodes.map((v) => { const [x, y] = affApply(m, v.x, v.y); return { x, y, ix: m[0] * v.ix + m[2] * v.iy, iy: m[1] * v.ix + m[3] * v.iy, ox: m[0] * v.ox + m[2] * v.oy, oy: m[1] * v.ox + m[3] * v.oy }; }) }));
  const out = geomOfPaths(sp, g.type === "path" && g.evenodd);
  if (c.size > 300) c.clear(); c.set(key, out); kept.add(out); return out;
}
// the drawing of a piece at angle a by switching (see above); undefined = not handled here (no plan / one angle) - the caller morphs
// out: when given, the move / size is NOT baked into the drawing - the drawing itself is returned (unchanged object) and out.A is the
// shape-space matrix to put on the shape: its bitmap is made once per drawing, not every frame (no blank / stale pictures while turning)
// Phase 0.8 (opt.z = the piece's depth: turn on a ball): between two drawn angles each drawing is TURNED ON THE HEAD'S BALL toward the angle
// shown (front points slide, the far side folds away, a small piece moves as a whole and narrows) instead of being moved / sized as a box;
// the two meet half way and blend over opt.half (Smooth Mode). out.W = the turn as a mesh warp on the drawing (the GPU bends its bitmap:
// nothing re-drawn, no blank frames); inside the blend the two turned drawings are morphed (baked)
export interface BallOpt { z?: number; half?: number }
const BOXX = new WeakMap<object, Map<string, [number, number]>>();
function xRange(g: Geom, M: Aff): [number, number] {
  const key = M.map((q) => Math.round(q * 1e3)).join(","); let c = BOXX.get(g); if (!c) BOXX.set(g, (c = new Map())); const hit = c.get(key); if (hit) return hit;
  let x0 = Infinity, x1 = -Infinity; for (const q of pathsOf(g)) for (const v of q.nodes) { const X = M[0] * v.x + M[2] * v.y + M[4]; x0 = Math.min(x0, X); x1 = Math.max(x1, X); }
  const r: [number, number] = [x0, x1]; if (c.size > 200) c.clear(); c.set(key, r); return r;
}
export function switchedGeom(v: Views, a: number, L: Aff, P: TurnPlan, out?: { A?: Aff; W?: H360Warp }, opt?: BallOpt): Geom | null | undefined {
  if (out) { out.A = undefined; out.W = undefined; }
  const have = SLOTS.filter((q) => q in v); const r = around(a, have); if (!r) return undefined;
  if (r.u <= 1e-6 || r.s0 === r.s1) return v[r.s0] ?? null;
  if (r.u >= 1 - 1e-6) return v[r.s1] ?? null;
  const preOf = (sl: Slot): Aff | undefined => (sl === 0 || sl === 180 ? P.pre?.[sl] : undefined);
  const flipBox = (b: Box4 | undefined, K: Aff | undefined): Box4 | undefined => { if (!b || !K) return b; const c = [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]].map(([x, y]) => affApply(K, x, y)); return [Math.min(...c.map((q) => q[0])), Math.min(...c.map((q) => q[1])), Math.max(...c.map((q) => q[0])), Math.max(...c.map((q) => q[1]))]; };
  const B0 = flipBox(P.B[r.s0], preOf(r.s0)), B1 = flipBox(P.B[r.s1], preOf(r.s1)); if (!B0 || !B1) return undefined;
  const T: Box4 = [0, 1, 2, 3].map((i) => B0[i] + (B1[i] - B0[i]) * r.u) as Box4, Li = affInv(L);
  const mat = (S: Box4, sl: Slot): Aff => { if (P.rigid) return [1, 0, 0, 1, 0, 0]; const sx = (T[2] - T[0]) / Math.max(1e-6, S[2] - S[0]), sy = (T[3] - T[1]) / Math.max(1e-6, S[3] - S[1]); const A: Aff = [sx, 0, 0, sy, T[0] - S[0] * sx, T[1] - S[1] * sy]; const K = preOf(sl); return affMul(Li, affMul(K ? affMul(A, K) : A, L)); };
  const fit = (g: Geom, S: Box4, sl: Slot): Geom => (P.rigid ? g : xfGeom(g, mat(S, sl)));
  const ball = opt?.z !== undefined && !P.rigid, z = opt?.z ?? 1;
  // Phase 0.8: the drawing of angle sl turned on the ball toward a (its part's box at sl = the ball)
  // ... and then fitted so the part's box goes smoothly from one angle's box to the next (as 0.7): the outline never jumps at the switch
  const turnW = (g: Geom, S: Box4, sl: Slot): H360Warp => {
    const K = preOf(sl), M = K ? affMul(K, L) : L, cx = (S[0] + S[2]) / 2, R = Math.max(1e-6, (S[2] - S[0]) / 2), xr = xRange(g, M), d = a - sl;
    const e0 = ballYaw(cx, R, d, z, undefined, S[0], 0)[0], e1 = ballYaw(cx, R, d, z, undefined, S[2], 0)[0], kx = (T[2] - T[0]) / Math.max(1e-6, e1 - e0), ky = (T[3] - T[1]) / Math.max(1e-6, S[3] - S[1]);
    const Fx: Aff = [kx, 0, 0, ky, T[0] - e0 * kx, T[1] - S[1] * ky];
    return { kind: "h360", M, Mi: affMul(Li, Fx), bs: [{ t: "ball", cx, R, d, z, ...(xr[1] - xr[0] < BALL_SMALL * R ? { s: xr } : {}) }] };
  };
  const bake = (g: Geom, w: H360Warp): Geom => { const b = w.bs[0] as { cx: number; R: number; d: number; z: number; s?: [number, number] }, W = (x: number, y: number): [number, number] => { const [X, Y] = affApply(w.M, x, y), q = ballYaw(b.cx, b.R, b.d, b.z, b.s, X, Y); return affApply(w.Mi, q[0], q[1]) as [number, number]; };
    const sp = pathsOf(g).map((q) => ({ closed: q.closed, nodes: q.nodes.map((n) => { const [x, y] = W(n.x, n.y), [ix, iy] = W(n.x + n.ix, n.y + n.iy), [ox, oy] = W(n.x + n.ox, n.y + n.oy); return { x, y, ix: ix - x, iy: iy - y, ox: ox - x, oy: oy - y }; }) }));
    return geomOfPaths(sp, g.type === "path" && g.evenodd); };
  const keep = (g: Geom, S: Box4, sl: Slot): Geom => { if (ball) { const w = turnW(g, S, sl); if (out) { out.W = w; return g; } return bake(g, w); } if (!out || P.rigid) return fit(g, S, sl); out.A = mat(S, sl); return g; };      // the drawing as it is + its matrix (or its ball turn)
  const g0 = shownDrawing(v[r.s0]), g1 = shownDrawing(v[r.s1]);
  const half = opt?.half ?? SW_HALF, lo = 0.5 - half, hi = 0.5 + half;
  if (!g0 || !g1) return r.u < 0.5 + 1e-9 ? (g0 ? keep(g0, B0, r.s0) : null) : g1 ? keep(g1, B1, r.s1) : null;      // seen from one side only: it shows / hides at the switch
  if (r.u <= lo || (half <= 1e-6 && r.u < 0.5)) return keep(g0, B0, r.s0);
  if (r.u >= hi || half <= 1e-6) return keep(g1, B1, r.s1);
  const t = (r.u - lo) / (hi - lo), k = t * t * (3 - 2 * t);
  // (one of the two flipped in place - turned left, the front / back drawing - : its points run the other way round, so they are matched by
  // shape, not by number: a point-by-point blend twisted the hair into spikes)
  const flipMix = !!preOf(r.s0) !== !!preOf(r.s1), mix = (a0: Geom, a1: Geom) => (flipMix ? autoMorph(a0, a1, k) : morphGeom(a0, a1, k, true));
  if (ball) return mix(bake(g0, turnW(g0, B0, r.s0)), bake(g1, turnW(g1, B1, r.s1)));      // Smooth Mode: both turned to this angle, blended
  return mix(fit(g0, B0, r.s0), fit(g1, B1, r.s1));      // the quick blend (8 deg): baked
}
export const turnMode = (rig: Rig): "switch" | "morph" => rig.turn ?? (rig.headViews ? "switch" : "morph");
// the drawing of a shape at view angle a (undefined = it has no views; null = hidden)
const GEO = new WeakMap<object, Map<number, Geom | null>>();
export function geomAt(v: Views, a: number, auto = false): Geom | null | undefined {
  const have = SLOTS.filter((q) => q in v); if (!have.length) return undefined;
  const key = Math.round(a * 4) / 4 + (auto ? 1000 : 0); let c = GEO.get(v); if (!c) GEO.set(v, (c = new Map())); kept.stale(c);
  if (c.has(key)) return c.get(key)!;
  const r = around(a, have)!; const g0 = v[r.s0] ?? null, g1 = v[r.s1] ?? null;
  const g = !g0 || !g1 ? (r.u < 0.5 + 1e-9 ? g0 : g1) : morphGeom(g0, g1, r.u, auto);      // (exactly half way = still the angle before, as the layer order)
  if (c.size > 400) c.clear(); c.set(key, g); if (g && g !== g0 && g !== g1) kept.add(g); return g;
}
/** the drawing on the smooth curve through its drawn angles (drawings with the same points; anything else: as geomAt). A shape that is not
 *  drawn at every angle (a shirt under a jacket: front to side only) runs on the same curve between the angles it has: where its next drawing
 *  is missing, the curve goes on as its mirror image, which is what a body does at the side view. Before, such a shape went in a straight
 *  line while the jacket over it ran on the curve, and a sliver of it showed at the jacket's edge between 68 and 82 degrees. */
const CGEO = new WeakMap<object, { p: (SubPath[] | null)[] | null; full: boolean; eo: boolean; fl: boolean[]; c: Map<number, Geom> }>();
const CR = (t: number) => [(-t * t * t + 2 * t * t - t) / 2, (3 * t * t * t - 5 * t * t + 2) / 2, (-3 * t * t * t + 4 * t * t + t) / 2, (t * t * t - t * t) / 2];
function partW(i: number, u: number, has: boolean[], fl: boolean[]): number[] {
  const w = [0, 0, 0, 0, 0], h = Math.SQRT1_2, d = 1 - 2 * h, ends = fl[i] || fl[i + 1];      // (a drawing pressed flat where the piece is not seen - geom.flat - is a place to arrive at, never a direction: the angles before it run as if it were not there)
  CR(u).forEach((q, k) => { const j = i - 1 + k, mid = k === 1 || k === 2; if (j >= 0 && j <= 4 && has[j] && (mid || (!fl[j] && !ends))) { w[j] += q; return; }
    if (!ends && (j < 0 || j > 4)) { const [a, b, e] = j < 0 ? [0, 1, 2] : [4, 3, 2]; if (has[a] && has[b] && has[e]) { w[a] += q * (-h / d + h); w[b] += q / d; w[e] += q * (-h / d - h); return; } }      // past the front / the back: as curveW
    w[k === 0 ? i + 1 : i] += q; });      // not drawn there: the mirror image of the drawing on the other side
  return w;
}
export function curveAt(v: Views, a: number, auto = false): Geom | null | undefined {
  if (SLOTS.includes(a as Slot)) return geomAt(v, a, auto);
  let e = CGEO.get(v); if (!e) { const G = SLOTS.map((k) => v[k] ?? null), P = G.map((g) => (g ? pathsOf(g) : null)), ref = P.find((q) => !!q) ?? null, ok = !!ref && P.filter((q) => !!q).length > 1 && P.every((q) => !q || same(ref, q)), g0 = G.find((g) => !!g); CGEO.set(v, (e = { p: ok ? P : null, full: ok && P.every((q) => !!q) && !G.some((g) => g?.type === "path" && g.flat), eo: g0?.type === "path" && !!g0.evenodd, fl: G.map((g) => g?.type === "path" && !!g.flat), c: new Map() })); }
  if (!e.p) return geomAt(v, a, auto); const k = Math.round(a * 8), x = Math.max(0, Math.min(179.999, k / 8)), i = Math.min(3, Math.floor(x / 45)), P = e.p;
  if (!P[i] || !P[i + 1]) return geomAt(v, a, auto);      // seen from one side only here: it shows / hides at the switch
  kept.stale(e.c); const hit = e.c.get(k); if (hit) return hit;
  const W = e.full ? curveW(i, x / 45 - i) : partW(i, x / 45 - i, P.map((q) => !!q), e.fl), sum = (f: (q: SubPath[]) => number) => P.reduce((t, q, m) => t + (W[m] && q ? W[m] * f(q) : 0), 0);
  const sp = P[i]!.map((s0, m) => ({ closed: s0.closed, nodes: s0.nodes.map((_, n) => ({ x: sum((q) => q[m].nodes[n].x), y: sum((q) => q[m].nodes[n].y), ix: sum((q) => q[m].nodes[n].ix), iy: sum((q) => q[m].nodes[n].iy), ox: sum((q) => q[m].nodes[n].ox), oy: sum((q) => q[m].nodes[n].oy) })) }));
  const g = geomOfPaths(sp, e.eo); if (e.c.size > 500) e.c.clear(); e.c.set(k, g); kept.add(g); return g;
}
/** the drawing on a smooth curve through the 5 angles that never swings past a drawing (every number of the outline runs monotone between two
 *  angles; for heads: a feature that goes round the edge stops there). Drawings with other points: as geomAt. */
const MGEO = new WeakMap<object, { p: Float64Array[] | null; sp: SubPath[]; eo: boolean; c: Map<number, Geom> }>();
const flatP = (q: SubPath[]): Float64Array => { let n = 0; for (const s of q) n += s.nodes.length * 6; const o = new Float64Array(n); let i = 0; for (const s of q) for (const v of s.nodes) { o[i++] = v.x; o[i++] = v.y; o[i++] = v.ix; o[i++] = v.iy; o[i++] = v.ox; o[i++] = v.oy; } return o; };
export function monoAt(v: Views, a: number, auto = false): Geom | null | undefined {
  if (SLOTS.includes(a as Slot)) return geomAt(v, a, auto);
  let e = MGEO.get(v); if (!e) { const G = SLOTS.map((k) => v[k]), P = G.every((g) => !!g) ? G.map((g) => pathsOf(g!)) : null, ok = !!P && P.every((q) => same(P[0], q)); MGEO.set(v, (e = { p: ok ? P!.map(flatP) : null, sp: ok ? P![0] : [], eo: v[0]?.type === "path" && !!v[0].evenodd, c: new Map() })); }
  if (!e.p) return geomAt(v, a, auto); kept.stale(e.c); const k = Math.round(a * 8), hit = e.c.get(k); if (hit) return hit;
  const x = Math.max(0, Math.min(179.999, k / 8)), i = Math.min(3, Math.floor(x / 45)), t = x / 45 - i, t2 = t * t, t3 = t2 * t, A = e.p[i], B = e.p[i + 1], P = i > 0 ? e.p[i - 1] : null, Q = i < 3 ? e.p[i + 2] : null, h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = 3 * t2 - 2 * t3, h3 = t3 - t2, slope = (p: number, q: number) => (p * q <= 0 ? 0 : (2 * p * q) / (p + q));
  const N = new Float64Array(A.length); for (let n = 0; n < N.length; n++) { const d = B[n] - A[n]; if (d === 0) { N[n] = A[n]; continue; } N[n] = h0 * A[n] + h1 * (P ? slope(A[n] - P[n], d) : d) + h2 * B[n] + h3 * (Q ? slope(d, Q[n] - B[n]) : d); }
  let n = 0; const sp = e.sp.map((s) => ({ closed: s.closed, nodes: s.nodes.map(() => { const q = { x: N[n], y: N[n + 1], ix: N[n + 2], iy: N[n + 3], ox: N[n + 4], oy: N[n + 5] }; n += 6; return q; }) }));
  const g = geomOfPaths(sp, e.eo); if (e.c.size > 400) e.c.clear(); e.c.set(k, g); kept.add(g); return g;
}

/** a place between two drawings of a sprite list whose Morph is on: item by item, colours blend too; an item only one of them has grows / goes */
const blendHex = (a: string, b: string, u: number): string => { const f = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), A = f(a), B = f(b); return A.some(isNaN) || B.some(isNaN) ? (u < 0.5 ? a : b) : "#" + A.map((q, i) => Math.round(q + (B[i] - q) * u).toString(16).padStart(2, "0")).join(""); };
export function blendItems(A: SpriteItem[], B: SpriteItem[], u: number): SpriteItem[] {
  return Array.from({ length: Math.max(A.length, B.length) }, (_, i) => { const a = A[i], b = B[i]; if (!a || !b) return { ...(a ?? b)!, opacity: ((a ?? b)!.opacity ?? 1) * (a ? 1 - u : u) };
    const g = morphGeom({ type: "path", d: a.d }, { type: "path", d: b.d }, u, true) as { d: string }, fa = a.fill, fb = b.fill;
    return { ...(u < 0.5 ? a : b), d: g.d, fill: fa?.type === "solid" && fb?.type === "solid" ? { ...fa, color: blendHex(fa.color, fb.color, u) } : u < 0.5 ? fa : fb, stroke: a.stroke && b.stroke ? { ...a.stroke, color: blendHex(a.stroke.color, b.stroke.color, u), width: a.stroke.width + (b.stroke.width - a.stroke.width) * u } : u < 0.5 ? a.stroke : b.stroke }; });
}
// ---- pose every character in the scene ----
export const decompose = (m: Aff) => { const sx = Math.hypot(m[0], m[1]), rot = (Math.atan2(m[1], m[0]) * 180) / Math.PI, sy = sx > 1e-9 ? (m[0] * m[3] - m[1] * m[2]) / sx : 1, k = sx > 1e-9 ? (m[0] * m[2] + m[1] * m[3]) / sx : 0; return Math.abs(k) > 1e-6 ? { x: m[4], y: m[5], rot, sx, sy, k } : { x: m[4], y: m[5], rot, sx, sy }; };      // V4: the shear too (a foreshortened bone squashes its part along the bone, at an angle to the drawing)
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const FLIP: Aff = [-1, 0, 0, 1, 0, 0];
// files made before the 3/4 back arm fix (owner 2026-12-06 "fix the back view arms", bipedBones): the 3/4 back rest of the arms had the
// front's lean (inward there); turn it to lean out like the back view. Only a rest that still has the old lean is changed (a rest you set yourself stays as it is); the forearm / hand follow on.
export function fixArmRests(r: Rig): Rig {
  if (r.template !== "biped") return r;
  let bones = r.bones, hit = false;
  for (const side of ["R", "L"] as const) {
    const ua = bones.find((q) => q.role === "upperArm" && q.side === side), f = ua?.rest[0], m = ua?.rest[135], k = ua?.rest[180]; if (!ua || !f || !m || !k) continue;
    const lean = (x: number) => Math.sign(Math.round(Math.cos((x * Math.PI) / 180) * 1000));
    if (!(lean(f.ang) !== 0 && lean(k.ang) === -lean(f.ang) && lean(m.ang) === lean(f.ang) && Math.abs(Math.cos((m.ang * Math.PI) / 180)) < 0.26 && Math.sign(m.x - (bones.find((q) => q.id === ua.parent)?.rest[135]?.x ?? 0)) === Math.sign(k.x - (bones.find((q) => q.id === ua.parent)?.rest[180]?.x ?? 0)))) continue;
    // the chain: upper arm -> forearm -> hand (each head where the one before ends, as before)
    const ids: string[] = [ua.id]; for (let q = bones.find((x) => x.parent === ids[ids.length - 1] && x.side === side); q && ids.length < 4; q = bones.find((x) => x.parent === ids[ids.length - 1] && x.side === side)) ids.push(q.id);
    const nb = new Map<string, BoneRest>(); let px = m.x, py = m.y, prevOld: BoneRest | null = null, prevNew: BoneRest | null = null;
    for (const id of ids) {
      const q = bones.find((x) => x.id === id)!, o = q.rest[135]; if (!o) break;
      if (prevOld && prevNew) { const ox = prevOld.x + Math.cos((prevOld.ang * Math.PI) / 180) * prevOld.len, oy = prevOld.y + Math.sin((prevOld.ang * Math.PI) / 180) * prevOld.len; px = prevNew.x + Math.cos((prevNew.ang * Math.PI) / 180) * prevNew.len + (o.x - ox); py = prevNew.y + Math.sin((prevNew.ang * Math.PI) / 180) * prevNew.len + (o.y - oy); }
      const n: BoneRest = { ...o, x: px, y: py, ang: lean(o.ang) === lean(f.ang) ? 180 - o.ang : o.ang }; nb.set(id, n); prevOld = o; prevNew = n;
    }
    bones = bones.map((q) => (nb.has(q.id) ? { ...q, rest: { ...q.rest, 135: nb.get(q.id)! } } : q)); hit = true;
  }
  return hit ? { ...r, bones } : r;
}
const BENT = new WeakMap<object, Geom>();
const MIRG = new WeakMap<object, { jx: number; g: Geom }>();
// a drawing mirrored about x = jx (a head shape turned left shows its right-turn drawing mirrored); cached, and known as derived (not a user edit)
function mirrorGeom(g: Geom, jx: number): Geom {
  if (DERIVED.has(g) && MIRV.has(g)) return g;
  const c = MIRG.get(g); if (c && c.jx === jx) return c.g;
  const sp = pathsOf(g).map((q) => ({ closed: q.closed, nodes: q.nodes.map((v) => ({ x: 2 * jx - v.x, y: v.y, ix: -v.ix, iy: v.iy, ox: -v.ox, oy: v.oy })) }));
  const out = geomOfPaths(sp, g.type === "path" && g.evenodd);
  DERIVED.add(out); MIRV.add(out); MIRG.set(g, { jx, g: out }); return out;
}
const MIRV = new WeakSet<object>();      // 3D-2: a shoe bent at its toe -> the drawing it was bent from
const DERIVED = new WeakSet<object>();      // geometries applyRigs produced (anything else on a shape = the user edited it)
// its right drawings with its own left ones in their place (one object per shape: its curves stay in the cache)
const LEFTV = new WeakMap<object, { r: Views | undefined; t: Views }>();
const leftViews = (d: ShapeDraw): Views => { const c = LEFTV.get(d.viewsL!); if (c && c.r === d.views) return c.t; const t: Views = { ...d.views, ...d.viewsL }; LEFTV.set(d.viewsL!, { r: d.views, t }); return t; };
/** has drawings of its own for the left side (nothing of it is mirrored) */
export const ownLeft = (d: ShapeDraw | null | undefined): boolean => { const v = d?.noMirror ? d.viewsL : undefined; return !!v && (0 in v || 45 in v || 90 in v || 135 in v || 180 in v); };
// a shape's drawing at view a, shape-set value sv, side (left = own left drawings when it has them)
export function drawingAt(d: ShapeDraw, a: number, sv = 0, left = false, auto = false): Geom | null | undefined {
  const tab = (i: number): Views | undefined => { if (i <= 0) { if (left && d.noMirror && d.viewsL && SLOTS.some((q) => q in d.viewsL!)) return leftViews(d); return d.views; } return d.sets?.[i - 1] ?? d.views; };
  const n = (d.sets?.length ?? 0), v = Math.max(0, Math.min(n, sv)), i0 = Math.floor(v), i1 = Math.min(n, i0 + 1), u = v - i0;
  const t0 = tab(i0); if (!t0) return undefined;
  const one = (t: Views) => (d.tw === "mono" ? monoAt(t, a, auto) : d.tw === "curve" ? curveAt(t, a, auto) : geomAt(t, d.tw === "snap" ? nearestSlot(a) : a, auto));
  const g0 = one(t0); if (u < 1e-6 || i1 === i0) return g0;
  const g1 = one(tab(i1) ?? t0);
  if (g0 === undefined) return g1; if (!g0 || !g1) return u < 0.5 ? g0 : g1;
  return morphGeom(g0, g1, u, auto);
}
// where an edit goes: the table the current drawing comes from (only on a drawn slot and a whole shape-set value)
function editTarget(d: ShapeDraw, a: number, sv: number, left: boolean): { key: "views" | "viewsL" | "sets"; i: number } | null {
  if (!SLOTS.includes(a as Slot) || Math.abs(sv - Math.round(sv)) > 1e-6) return null;
  const i = Math.round(sv); if (i > 0) return d.sets?.[i - 1] ? { key: "sets", i: i - 1 } : null;
  return left && d.noMirror ? { key: "viewsL", i: 0 } : { key: "views", i: 0 };
}
// (Max / Mia after a load) the shape still shows one of its own drawings (the same outline, another object after the file was read): not an edit
// (jx: a head's drawing, also as it is shown turned left - mirrored about x = jx)
const sameAsADrawing = (d: ShapeDraw, g: Geom, jx: number | null = null): boolean => g.type === "path" && allGeoms(d).some((q) => !!q && (q as Geom).type === "path" && ((q as { d: string }).d === g.d || (jx !== null && (mirrorGeom(q as Geom, jx) as { d: string }).d === g.d)));
const allGeoms = (d: ShapeDraw): unknown[] => [...Object.values(d.views ?? {}), ...Object.values(d.viewsL ?? {}), ...(d.sets ?? []).flatMap((q) => Object.values(q))];
// front / behind: a part bound to a limb that swings (z) is moved in front of the body (toward the camera) or behind it; the side of the
// body a limb is on counts in 3/4 views (near side toward the camera). Parts with no swing keep the view's own order
function depthClasses(rig: Rig, a: number, kids: Id[]): Map<Id, number> {
  const bone = new Map(rig.parts.map((p) => [p.node, rig.bones.find((b) => b.id === p.bone)])), byId = new Map(rig.bones.map((q) => [q.id, q])), ca = Math.cos((a * Math.PI) / 180), sa = Math.sin((a * Math.PI) / 180);
  const topOf = (b: Bone) => { let t = b; while (t.parent && byId.get(t.parent) && byId.get(t.parent)!.side !== "C") t = byId.get(t.parent)!; return t.id; };
  const dOf = (b: Bone) => { const z = depthZ(rig, b.id); return z ? z * ca + (b.side === "R" ? 0.6 : b.side === "L" ? -0.6 : 0) * sa : 0; }, limb = new Map<string, number>(), out = new Map<Id, number>();
  for (const b of rig.bones) { if (b.side === "C") continue; const t = topOf(b), d = dOf(b); if (Math.abs(d) > Math.abs(limb.get(t) ?? 0)) limb.set(t, d); }
  for (const id of kids) { const b = bone.get(id); if (!b) continue; const d = b.side === "C" ? dOf(b) : limb.get(topOf(b)) ?? 0; out.set(id, Math.abs(d) > 0.15 ? Math.sign(d) : 0); }
  return out;
}
// V4: the rig a frame before / after (applyPose fills it for animated characters): a limb changes layer only when 2 of the 3 frames agree
export const depthNeighbours = new WeakMap<Rig, [Rig, Rig]>();
export function depthOrder(rig: Rig, a: number, kids: Id[], nbs?: Rig[]): Id[] {
  const bone = new Map(rig.parts.map((p) => [p.node, rig.bones.find((b) => b.id === p.bone)])), body = (id: Id) => { const b = bone.get(id); return !!b && b.side === "C" && (b.role === "root" || b.role === "spine" || b.role === "chest"); };
  const ca = Math.cos((a * Math.PI) / 180), sa = Math.sin((a * Math.PI) / 180), moved = new Map<Id, number>();
  // V4 (motions at every turn): a limb is layered as ONE unit (upper arm, forearm, hand together), from its bone furthest in front of /
  // behind the body - a bone passing its rest angle (z = 0 for a frame) no longer drops out of the layering (the one-frame flicker)
  const byId = new Map(rig.bones.map((q) => [q.id, q])), topOf = (b: Bone) => { let t = b; while (t.parent && byId.get(t.parent) && byId.get(t.parent)!.side !== "C") t = byId.get(t.parent)!; return t.id; };
  const dOf = (b: Bone) => { const z = depthZ(rig, b.id); return z ? z * ca + (b.side === "R" ? 0.6 : b.side === "L" ? -0.6 : 0) * sa : 0; }, limb = new Map<string, number>();
  for (const b of rig.bones) { if (b.side === "C") continue; const t = topOf(b), d = dOf(b); if (Math.abs(d) > Math.abs(limb.get(t) ?? 0)) limb.set(t, d); }
  const fb = kids.findIndex(body), lb = kids.length - 1 - [...kids].reverse().findIndex(body);      // the body in the view's own order: a part already on the right side of it keeps its place (no flicker at the threshold)
  const idx = new Map(kids.map((k, i) => [k, i])), side = (id: Id, c: number) => (c || fb < 0 ? c : (idx.get(id) ?? 0) < fb ? -1 : (idx.get(id) ?? 0) > lb ? 1 : 0);      // "at rest" = the side of the body its layer slot is on
  const vote = nbs?.map((q) => depthClasses(q, a, kids)), cls = (id: Id, d: number) => { const c = side(id, Math.abs(d) > 0.15 ? Math.sign(d) : 0); if (!vote) return c; const [p, n] = vote.map((m) => side(id, m.get(id) ?? 0)); return p === n ? p : c; };
  const fade = new Set(rig.parts.filter((p) => p.swingFade).map((p) => p.node));      // these keep their place (they fade instead: swingBehind)
  for (const [i, id] of kids.entries()) { const b = bone.get(id); if (!b || fade.has(id)) continue; const d = b.side === "C" ? dOf(b) : limb.get(topOf(b)) ?? 0, c = cls(id, d); if (c && !(fb >= 0 && ((c < 0 && i < fb) || (c > 0 && i > lb)))) moved.set(id, c * Math.max(0.16, Math.abs(d))); }
  if (!moved.size || !kids.some(body)) return coverLegs(rig, a, kids);
  const rest = kids.filter((k) => !moved.has(k)), first = rest.findIndex(body), last = rest.length - 1 - [...rest].reverse().findIndex(body);
  const back = kids.filter((k) => (moved.get(k) ?? 0) < 0), front = kids.filter((k) => (moved.get(k) ?? 0) > 0);
  return coverLegs(rig, a, [...rest.slice(0, first), ...back, ...rest.slice(first, last + 1), ...front, ...rest.slice(last + 1)]);
}
/** outline fix: how far each swingFade part has swung BEHIND the body at view a (0 = not behind .. 1 = fully behind), from the same limb
 *  depth the layering uses (a limb's bone furthest in front of / behind the body); only parts drawn after the body (kids order) fade */
export function swingBehind(rig: Rig, a: number, kids: Id[]): Map<Id, number> {
  const out = new Map<Id, number>(), fp = rig.parts.filter((p) => p.swingFade); if (!fp.length) return out;
  const byId = new Map(rig.bones.map((q) => [q.id, q])), topOf = (b: Bone) => { let t = b; while (t.parent && byId.get(t.parent) && byId.get(t.parent)!.side !== "C") t = byId.get(t.parent)!; return t.id; };
  const ca = Math.cos((a * Math.PI) / 180), sa = Math.sin((a * Math.PI) / 180), dOf = (b: Bone) => { const z = depthZ(rig, b.id); return z ? z * ca + (b.side === "R" ? 0.6 : b.side === "L" ? -0.6 : 0) * sa : 0; }, limb = new Map<string, number>();
  for (const b of rig.bones) { if (b.side === "C") continue; const t = topOf(b), d = dOf(b); if (Math.abs(d) > Math.abs(limb.get(t) ?? 0)) limb.set(t, d); }
  const bodyAt = Math.max(...rig.parts.filter((p) => { const r = byId.get(p.bone)?.role; return r === "root" || r === "spine" || r === "chest"; }).map((p) => kids.indexOf(p.node)));
  for (const p of fp) { const b = byId.get(p.bone), i = kids.indexOf(p.node); if (!b || i < 0 || i < bodyAt) continue;
    const d = limb.get(topOf(b)) ?? 0, u = Math.max(0, Math.min(1, (-d - 0.02) / 0.7)); if (u > 0) out.set(p.node, u * u * (3 - 2 * u)); }
  return out;
}
/** a skirt over two thighs: its two edges follow the legs as they show on screen - the left edge the leg that points more to the left, the right edge the
 *  other - so crossing legs (a stride seen from the side) open it like cloth instead of folding it over */
function drape(bones: SkinBone[], own: string, seat = false): SkinBone[] {
  const legs = bones.filter((b) => b.id !== own && b.id !== "hips"); if (legs.length !== 2) return bones;
  const len = Math.max(...legs.map((b) => Math.hypot(b.t[0] - b.h[0], b.t[1] - b.h[1]))), hx = (legs[0].h[0] + legs[1].h[0]) / 2, hy = (legs[0].h[1] + legs[1].h[1]) / 2, w = Math.max(Math.abs(legs[0].h[0] - legs[1].h[0]) / 2, len * 0.12);
  const P = legs.map((b) => affApply(b.D, b.h[0], b.h[1])), px = (P[0][0] + P[1][0]) / 2, py = (P[0][1] + P[1][1]) / 2, dir = legs.map((b, i) => affApply(b.D, b.t[0], b.t[1])[0] - P[i][0] - (b.t[0] - b.h[0]));
  const L = dir[0] <= dir[1] ? 0 : 1, body = bones.find((b) => b.id === "hips") ?? bones.find((b) => b.id === own), hipM = body ? body.D : null;
  return [...bones.filter((b) => !legs.includes(b)), ...(seat && body ? [-1, 1].map((sd): SkinBone => ({ id: body.id, D: body.D, h: [hx + sd * w * 2.4, hy - len * 0.45], t: [hx + sd * w * 2.4, hy - len * 0.08] })) : []), ...([[L, -1], [1 - L, 1]] as const).map(([i, sd]) => {
    const D = legs[i].D, h: [number, number] = [hx + sd * w, hy], t: [number, number] = [hx + sd * w * 1.6, hy + len], off = hipM ? [hipM[0] * sd * w, hipM[1] * sd * w] : [sd * w, 0];
    return { id: legs[i].id, h, t, D: [D[0], D[1], D[2], D[3], px + off[0] - D[0] * h[0] - D[2] * h[1], py + off[1] - D[1] * h[0] - D[3] * h[1]] as Aff };
  })];
}
/** cover "hem": the seat, neck and shirt of the body stay over a leg that swings (a stride must not lift the leg over the shirt); a thigh lifted
 *  toward the camera (higher than about 45 degrees seen from the side, nearly level seen from the front, where it only looks shorter) is really in front of the body: it goes over the shirt and over the standing leg */
function coverHem(rig: Rig, a: number, kids: Id[]): Id[] {
  const hem = new Set(rig.parts.filter((p) => p.cover === "hem").map((p) => p.node)); if (!hem.size) return kids;
  const skirt = rig.parts.filter((p) => p.cover === "legs").map((p) => p.node); for (const k of skirt) hem.add(k);      // a skirt keeps its place among them (the belt over the shirt), and no leg goes over it
  const by = new Map(rig.bones.map((b) => [b.id, b])), sg = sagittal(rig), ca = Math.cos((a * Math.PI) / 180), sa = Math.sin((a * Math.PI) / 180);
  const thigh = (id: string): Bone | null => { for (let b = by.get(id); b; b = b.parent ? by.get(b.parent) : undefined) if (b.role === "thigh") return b; return null; }, low = new Set<Id>(), high = new Set<Id>();
  for (const p of rig.parts) { const t = thigh(p.bone); if (!t) continue; const q = (sg(t) * Math.PI) / 180; if (skirt.length || Math.cos(q) <= 0 || Math.sin(q) > 0.71 - 0.44 * Math.abs(ca)) low.add(p.node); else if (depthZ(rig, t.id) * ca + (t.side === "R" ? 0.6 : -0.6) * sa > 0.15) high.add(p.node); }
  const own = kids.filter((k) => hem.has(k)); if (!own.length) return kids;
  const rest = kids.filter((k) => !hem.has(k) && !high.has(k)), up = kids.filter((k) => high.has(k)), first = kids.findIndex((k) => hem.has(k)); let last = -1; rest.forEach((k, i) => { if (low.has(k)) last = i; });
  const at = Math.max(kids.slice(0, first).filter((k) => !high.has(k)).length, last + 1);
  return [...rest.slice(0, at), ...own, ...up, ...rest.slice(at)];
}
/** C4: a part marked cover "legs" (a skirt / dress) is drawn after every leg part (thigh / shin / foot bones), wherever the legs swing */
function coverLegs(rig: Rig, a: number, kids: Id[]): Id[] {
  kids = coverHem(rig, a, kids);
  const cov = rig.parts.filter((p) => p.cover === "legs").map((p) => p.node); if (!cov.length) return kids;
  const roles = new Map(rig.bones.map((b) => [b.id, b.role])), leg = new Set(rig.parts.filter((p) => { const r = roles.get(p.bone); return r === "thigh" || r === "shin" || r === "foot"; }).map((p) => p.node));
  let out = kids;
  for (const c of cov) { const i = out.indexOf(c); if (i < 0) continue; const rest = out.filter((k) => k !== c); let j = -1; rest.forEach((k, n) => { if (leg.has(k)) j = n; }); const at = Math.max(i, j + 1); out = [...rest.slice(0, at), c, ...rest.slice(at)]; }
  return out;
}
// the pose with the pins held: each pinned hand / foot's limb bends (two-bone IK) so its end stays on the pin
// E2: does this bone carry an IK handle (drag it = its limb reaches)? Set per bone in the Character Editor (Bones & IK); default hands / feet
export const isIkEnd = (r: Rig, b: Bone) => (b.ik ?? (b.role === "hand" || b.role === "foot")) && !!ikChain(r, b.id);
// E2 test pose: the pose seen in a mirror (left <-> right; side turns flip, forward swings stay)
export function mirrorPose(r: Rig): Pick<Rig, "pose" | "fw"> {
  const cp = counterparts(r), pose: Record<string, number> = {}, fw: Record<string, number> = {};
  for (const b of r.bones) { const t = cp.get(b.id) ?? b.id, p = r.pose[t], f = r.fw?.[t]; if (p) pose[b.id] = -p; if (f) fw[b.id] = f; }
  return { pose, fw };
}
export function withPins(rig: Rig, a: number): Rig {
  const held = rig.hp && Object.keys(rig.hp).length ? rig.hp : null, own = rig.pins && Object.keys(rig.pins).length && ikOn(rig) ? rig.pins : null;      // 3D-6: Constraints off = locks do nothing (a hold of this frame always holds)
  if (!held && !own) return rig; const ends = [...new Set([...Object.keys(own ?? {}), ...Object.keys(held ?? {})])];
  let r = own ? rig : { ...rig, pins: undefined };
  for (let k = 0; k < 2; k++) for (const b of ends) { const c = ikChain(r, b), p = pinTarget(r, b, a); if (c && p) r = solveIK2(r, c[0], c[1], p.x, p.y, a); }
  if (rig.ik?.stretch) for (const b of ends) {      // 3D-6 Stretch Bone: a limb that cannot reach its locked end grows to it
    const c = ikChain(r, b), p = pinTarget(r, b, a); if (!c || !p) continue; const M = poseBones(r, a), hu = M.get(c[0])!, lo = r.bones.find((q) => q.id === c[1])!, tip = boneTip(M.get(c[1])!, restAt(lo, effView(r, a).get(lo.id)!.a).len);
    const d0 = Math.hypot(tip[0] - hu[4], tip[1] - hu[5]), d1 = Math.hypot(p.x - hu[4], p.y - hu[5]); if (d1 - d0 > 0.5 && Math.hypot(tip[0] - p.x, tip[1] - p.y) > 0.5 && d0 > 1e-6) { const k = Math.min(3, d1 / d0); r = { ...r, ls: { ...(r.ls ?? {}), [c[0]]: (r.ls?.[c[0]] ?? 1) * k, [c[1]]: (r.ls?.[c[1]] ?? 1) * k } }; r = solveIK2(r, c[0], c[1], p.x, p.y, a); }
  }
  if (rig.ik?.keepAngle) for (const [b, p] of Object.entries(own ?? {})) { if (p.r === undefined || held?.[b]) continue; const m = poseBones(r, a).get(b); if (m) { const bb = r.bones.find((q) => q.id === b), pm = bb?.role === "hand" && bb.parent ? poseBones(r, a).get(bb.parent) : undefined, la = pm ? boneAngle(pm) : 0, want = pm ? la + Math.max(-90, Math.min(90, wrapD(p.r - la))) : p.r, t0 = turnBone(r, b, wrapD(want - boneAngle(m)), a), miss = (q: Rig) => Math.abs(wrapD(boneAngle(poseBones(q, a).get(b)!) - want));
    let t = clampRig({ ...t0, pose: { ...t0.pose, [b]: wrapD(t0.pose[b] ?? 0) }, ...(t0.fw?.[b] !== undefined ? { fw: { ...t0.fw, [b]: wrapD(t0.fw[b]) } } : {}) });
    if (miss(t) > 3) { const p0 = r.pose[b] ?? 0, tryS = (v: number) => clampRig({ ...r, pose: { ...r.pose, [b]: wrapD(v) } }); let bv = p0, be = miss(r);      // the split solver missed (a foreshortened hand): scan its turn
      for (let v = -180; v < 180; v += 5) { const e = miss(tryS(v)); if (e < be) { be = e; bv = v; } }
      for (const st of [2, 0.5]) for (const v of [bv - st * 2, bv - st, bv + st, bv + st * 2]) { const e = miss(tryS(v)); if (e < be) { be = e; bv = v; } }
      if (be < miss(t)) t = tryS(bv); }
    r = t; } }      // 3D-6 Keep End Effector Angle (wrapped + the joint's limits; a hand bends at most 90° from its forearm, so a raised arm does not fold the wrist back)
  return r;
}
// where a pin holds an end bone now: the tip of its limb's lower bone (the wrist / ankle). Pins are in the character's space as drawn
// (in a mirrored view: the twin's space, flipped back)
export function pinPoint(rig: Rig, endId: string): { x: number; y: number; z?: number } | null {
  const vr = viewRig(rig), tw = vr !== rig, id = tw ? counterparts(rig).get(endId) ?? endId : endId;
  const c = ikChain(vr, id); if (!c) return null; const a = viewSide(rig.view).a, lo = vr.bones.find((q) => q.id === c[1])!, m = poseBones(withPins(vr, a), a).get(c[1])!, [x, y] = boneTip(m, restAt(lo, a).len);
  const p = pinFrom(vr, id, x, y, a); return tw ? { ...p, x: -p.x } : p;
}
// V4 (motions at every turn): a part with no left / right twin part - a prop in one hand, a watch on one wrist, a sword on one hip - on a
// sided bone. The mirrored (left-facing) views draw the twin rig flipped, where paired parts trade places (they look alike); a part
// like this must stay with ITS hand: it follows the counterpart bone of the twin (= its own bone, seen from the left)
const SIDE_SWAP: [RegExp, (m: string) => string][] = [[/(^|[\s_.\-])([rl])$/i, (m) => m.slice(0, -1) + ({ r: "l", l: "r", R: "L", L: "R" } as Record<string, string>)[m.slice(-1)]], [/right|left/i, (m) => ({ right: "left", left: "right", Right: "Left", Left: "Right", RIGHT: "LEFT", LEFT: "RIGHT" } as Record<string, string>)[m] ?? m]];
const mirrorName = (n: string): string | null => { for (const [re, f] of SIDE_SWAP) if (re.test(n)) return n.replace(re, f); return null; };
/** left / right parts that no longer look alike (one is replaced, flipped, sized, moved on its own, or has a layer key): part -> its twin part. Turned left they must not trade places */
/** the same part of the other side (the right hand's = the left hand) */
export function pairPart(s: Scene, r: Rig, p: RigPart, cp = counterparts(r)): Id | null {
  const o = cp.get(p.bone); if (!o) return null; const mine = r.parts.filter((q) => q.bone === p.bone), them = r.parts.filter((q) => q.bone === o), nm = mirrorName(s.nodes[p.node]?.name ?? ""); return (them.find((q) => s.nodes[q.node]?.name === nm) ?? (mine.length === 1 && them.length === 1 ? them[0] : undefined))?.node ?? null;
}
export function personalPairs(s: Scene, r: Rig, cp = counterparts(r)): Map<Id, Id> {
  const out = new Map<Id, Id>(), lay = r.lay ? new Map(parseLay(r.lay).flatMap((e) => e.ids.map((q) => [q, e.op] as const))) : null;      // (one hand in front and the other behind = not alike: each stays on its own side)
  const val = (id: Id) => JSON.stringify([Math.round(r.sprite?.[id] ?? 0), (r.flip?.[id] ?? 0) >= 0.5, PT_KEYS.map((k) => r.pt?.[id + "." + k] ?? null), PA_KEYS.map((k) => r.pa?.[id + "." + k] ?? null), lay?.get(id) ?? null, r.hf?.[id] ?? 0]);
  for (const p of r.parts) { if (out.has(p.node)) continue; const t = pairPart(s, r, p, cp); if (t && val(p.node) !== val(t)) { out.set(p.node, t); out.set(t, p.node); } }
  return out;
}
/** the parts as a view turned left shows them: one-sided and personal parts on their OWN bone (seen from the other side) */
function sideParts(parts: RigPart[], solo: Map<Id, string>, own: Map<Id, Id>, cp: Map<string, string>): RigPart[] {
  return parts.map((p) => { const b = solo.get(p.node); if (!b) return p; if (!own.has(p.node)) return { ...p, bone: b }; const m = (id: string) => cp.get(id) ?? id, zones = (p.skin as { zones?: Record<string, unknown> } | undefined)?.zones;
    return { ...p, bone: b, bind: affMul([1, 0, 0, -1, 0, 0], p.bind), ...(p.skin ? { skin: { ...p.skin, bones: p.skin.bones.map(m), ...(zones ? { zones: Object.fromEntries(Object.entries(zones).map(([k, v]) => [m(k), v])) } : {}) } as Skin } : {}) }; });
}
export function soloParts(s: Scene, r: Rig): Map<Id, string> {
  const cp = counterparts(r), out = new Map<Id, string>(), on = new Map<string, Id[]>(), isProp = (id: Id) => !!(s.nodes[id]?.extra as { prop?: unknown } | undefined)?.prop;
  for (const p of r.parts) if (!isProp(p.node)) on.set(p.bone, [...(on.get(p.bone) ?? []), p.node]);
  const own = personalPairs(s, r, cp);
  for (const p of r.parts) {
    const o = cp.get(p.bone); if (o && own.has(p.node)) { out.set(p.node, o); continue; } if (!o || p.skin?.bones.length) continue;
    if (!isProp(p.node)) { const mine = on.get(p.bone) ?? [], them = on.get(o) ?? [], nm = mirrorName(s.nodes[p.node]?.name ?? "");
      if ((nm && them.some((q) => s.nodes[q]?.name === nm)) || (mine.length === 1 && them.length === 1)) continue; }
    out.set(p.node, o);
  }
  return out;
}
// ---- auto turn (owner 2026-12-07 "why its view are not affecting its body"): a part drawn only from the front (no drawing for any other
// view) turns on its own. The head and the body are seen as an upright ellipse (width = the part's, depth = DEPTH x that): shapes as wide
// as the part (the silhouette: face, hair, hoodie) narrow to the depth from the side; smaller shapes (eyes, mouth, pocket, strings) slide
// round it and narrow, and go out of sight on the far side (no face from the back). A drawing made for a view (Views studio) wins.
// Hands and feet (S1, owner: "feet / hands are drawn front-on") turn as one piece: a shoe seen from the side is long (its depth = FOOT x its
// width) and reaches forward from the ankle (the heel a quarter behind it), a hand narrows to its edge.
const DEPTH: Record<string, number> = { head: 0.9, neck: 0.55, spine: 0.55, root: 0.55 };
// (a shoe: as long as LEN x its height, never shorter than it is wide - the front width alone says little: cartoon shoes are drawn wide)
const RIGID: Record<string, { k: number; fwd: number; len?: number }> = { foot: { k: 1, fwd: 0.4, len: 2.4 }, hand: { k: 0.8, fwd: 0.15 } };
// a shoe drawn turned out in the front view is the cartoon way to draw a foot pointing FORWARD: as the body turns, the shoe pointing the
// other way swings round to the facing side within the first ~15 deg (owner 2026-12-13, 45 deg walk: with its true turn-out it was
// still seen toe-on at 45 deg - a narrow stub for the near foot next to a whole far shoe, so the legs read the wrong way round)
const TOE_SWING = 4;
type TurnShape = { L: Aff; g: Geom; bx0: number; bx1: number; by0?: number; by1?: number };
type TurnPart = { wd?: number; cx: number; W: number; k: number; fwd?: number; toe?: number; jx?: number; hair?: string; sy0?: number; sy1?: number };      // toe = which way the front drawing's toe points (+1 / -1: feet)      // fwd set = the whole part turns as one (hands, feet); sy0 / sy1 = the outline's top / bottom
const AUTOG = new WeakSet<object>();
const HAIRF = new Map<string, Paint>();
const mixHex = (a: string, b: string, u: number) => { const p = (h: string) => { const x = h.replace("#", ""), f = x.length === 3 ? x.split("").map((q) => q + q).join("") : x.slice(0, 6); return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) || 0); }; const A = p(a), B = p(b); return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * u).toString(16).padStart(2, "0")).join(""); };
function hairFill(f: Paint & { type: "solid" }, hair: string, u: number): Paint { const k = f.color + "|" + hair + "|" + Math.round(u * 20); let o = HAIRF.get(k); if (!o) { if (HAIRF.size > 200) HAIRF.clear(); HAIRF.set(k, (o = { ...f, color: mixHex(f.color, hair, Math.round(u * 20) / 20) })); } return o; }
export const autoTurned = (g: unknown): boolean => !!g && typeof g === "object" && AUTOG.has(g);      // a drawing made by the auto turn (Views studio: start from what you see)
const BOX = new WeakMap<object, { x0: number; y0: number; x1: number; y1: number }>();
const boxOfG = (g: Geom) => { let b = BOX.get(g); if (!b) BOX.set(g, (b = geomBox(g))); return b; };
const yBounds = (L: Aff, g: Geom): [number, number] => { const b = boxOfG(g); let y0 = Infinity, y1 = -Infinity; for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const Y = L[1] * x + L[3] * y + L[5]; y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); } return [y0, y1]; };
const xBounds = (L: Aff, g: Geom): [number, number] => { const b = boxOfG(g); let x0 = Infinity, x1 = -Infinity; for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const X = L[0] * x + L[2] * y + L[4]; x0 = Math.min(x0, X); x1 = Math.max(x1, X); } return [x0, x1]; };
export const frontOnly = (d: ShapeDraw | null): boolean => !d || (!d.sets?.length && !(d.viewsL && Object.keys(d.viewsL).length) && Object.keys(d.views ?? {}).every((k) => k === "0"));
const TURNED = new WeakMap<object, Map<string, Geom | null>>();
// the shape's drawing seen from view a (0 front .. 180 back; the mirrored side is the renderer's flip): null = out of sight
export function turnGeom(sh: TurnShape, P: TurnPart, a: number): Geom | null {
  const key = Math.round(a * 4) / 4 + "|" + P.cx.toFixed(2) + "|" + P.W.toFixed(2) + "|" + (P.wd?.toFixed(2) ?? "") + "|" + P.k + "|" + (P.fwd ?? "") + "|" + (P.toe ?? "") + "|" + (P.jx?.toFixed(2) ?? "") + "|" + (P.sy0 ?? "") + "|" + (P.sy1 ?? "") + "|" + sh.L.map((v) => v.toFixed(3)).join(",");
  let c = TURNED.get(sh.g); if (!c) TURNED.set(sh.g, (c = new Map())); if (c.has(key)) return c.get(key)!;
  const r = (a * Math.PI) / 180, cv = Math.cos(r), sv = Math.sin(r), D = P.W * P.k, sw = (sh.bx1 - sh.bx0) / 2, mx = (sh.bx0 + sh.bx1) / 2;
  let T: Aff;
  if (P.fwd !== undefined) { let f = Math.sqrt(cv * cv + P.k * P.k * sv * sv);
    if (P.toe) { const lin = cv + P.toe * TOE_SWING * sv; f = Math.sign(lin || 1) * Math.max(0.4, f * Math.min(1, Math.abs(lin) / 0.5)); }      // a foot drawn turned out: the toe swings round to the front, seen toe-on (40 % wide) on the way - a drawing for that angle (Views studio) replaces it      // a foot: the toe turns forward (a shoe drawn pointing out to the left points FORWARD from the side, not back)
    const px = P.jx ?? P.cx; T = [f, 0, 0, 1, px - f * px + P.fwd * D * sv, 0]; }      // round the wrist / ankle (the joint stays, the toe turns about it)      // a hand / foot: one piece, the toe forward
  else if (sw >= 0.7 * P.W || (P.sy0 !== undefined && sh.by0 !== undefined && sh.by1 !== undefined && (P.sy0 - sh.by0 > 0.25 * (sh.by1 - sh.by0) || sh.by1 - P.sy1! > 0.25 * (sh.by1 - sh.by0)))) { const f = Math.sqrt(cv * cv + P.k * P.k * sv * sv); T = [f, 0, 0, 1, P.cx - f * P.cx, 0]; }      // the silhouette: narrower from the side
  else {
    const u = Math.max(-1, Math.min(1, (mx - P.cx) / Math.max(1e-6, P.wd ?? P.W))), th = Math.abs(u) > 0.85 ? Math.sign(u) * Math.PI / 2 : Math.asin(u);
    // (owner 2026-12-13 "make the character look fit": a front detail reached the outline exactly at the side view and stayed as a sliver
    // there - the strings / pocket / mouth as lines beside the hoodie / face): out of sight just before the edge (where it is end-on anyway)
    const vis = Math.cos(th + r); if (vis < 0.12) { c.set(key, null); return null; }      // round the far side
    const Wd = P.wd ?? P.W, nx = P.cx + Wd * Math.sin(th) * cv + Wd * Math.min(P.k, 0.7) * Math.cos(th) * sv, f = Math.max(0, Math.min(1, (vis - 0.12) / (Math.max(0.3, Math.cos(th)) - 0.12)));      // narrows to nothing as it goes out of sight (no pop at the edge)
    T = [f, 0, 0, 1, nx - f * mx, 0];
  }
  const G = affMul(affMul(affInv(sh.L), T), sh.L), sp = pathsOf(sh.g).map((q) => ({ closed: q.closed, nodes: q.nodes.map((n) => ({ x: G[0] * n.x + G[2] * n.y + G[4], y: G[1] * n.x + G[3] * n.y + G[5], ix: G[0] * n.ix + G[2] * n.iy, iy: G[1] * n.ix + G[3] * n.iy, ox: G[0] * n.ox + G[2] * n.oy, oy: G[1] * n.ox + G[3] * n.oy })) }));
  const ev = (sh.g.type === "path" && sh.g.evenodd) || undefined, out: Geom = { type: "path", d: toD(sp), ...(ev ? { evenodd: true } : {}) };
  if (c.size > 300) c.clear(); c.set(key, out); AUTOG.add(out); return out;
}
/** 🎒 where an item goes among the parts: held = under the fingers of the hand that holds it; on the body = behind it or over it, by how it is turned (d = how far it is toward the camera) */
function itemOrder(rig: Rig, p: RigPart, kids0: Id[], d: number): Id[] {
  const h = p.hold!, kids = kids0.filter((k) => k !== p.node), items = new Set(rig.parts.filter((q) => q.holds).map((q) => q.node)), role = new Map(rig.bones.map((b) => [b.id, b.role])), at = (f: (q: RigPart) => boolean) => rig.parts.filter((q) => !items.has(q.node) && f(q)).map((q) => kids.indexOf(q.node)).filter((i) => i >= 0), put = (i: number) => [...kids.slice(0, i), p.node, ...kids.slice(i)];
  if (h.over === "front") return [...kids, p.node]; if (h.over === "back") return put(0); const own = at((q) => q.bone === h.bone), body = at((q) => ["root", "spine", "chest"].includes(role.get(q.bone) ?? ""));
  if (h.d3 && !h.over) { if (role.get(h.bone) === "head") return own.length ? put(Math.max(...own) + 1) : [...kids, p.node]; const eps = 0.015 * rigHeight(rig); if (!body.length) return d < -eps ? put(0) : [...kids, p.node]; return d < -eps ? put(0) : d > eps || h.d3.z >= 0 ? put(Math.max(...body) + 1) : put(Math.min(...body)); }
  if (!own.length) return [...kids, p.node]; const under = h.over ? h.over === "below" : role.get(h.bone) === "hand"; return put(under ? Math.min(...own) : Math.max(...own) + 1);
}
/** 〰 towards a rubber hose: the bend takes the whole of both bones, in one round curve */
const hosed = (o: BendOpts, h: number): BendOpts => (h <= 0 ? o : { ...o, zones: Object.fromEntries(Object.entries(o.zones).map(([k, z]) => [k, { a: z.a + (0.95 - z.a) * h, b: z.b + (0.95 - z.b) * h }])), smooth: o.smooth + (0.62 - o.smooth) * h });
/** 🎒 the items at their place of this frame (a rig without items stays the same object) */
export const itemsNow = (r: Rig): Rig => (r.parts.some((p) => p.holds) ? { ...r, parts: r.parts.map((p) => { if (!p.holds) return p; const i = Math.round(r.it?.[p.node] ?? 0), h = p.holds[Math.max(0, Math.min(p.holds.length - 1, i))]; return { ...p, bone: h.bone, bind: h.bind, hold: h }; }) } : r);
export const itemHidden = (r: Rig, node: Id): boolean => (r.it?.[node] ?? 0) < -0.5;
export function applyRigs(s0: Scene, keep?: Set<Id> | null): Scene {      // keep (A2 focus solo): only characters in these top layers
  const s = applyStage(s0);
  const top = (id: Id) => { let n = s.nodes[id], k = 0; while (n?.parent && s.nodes[n.parent] && k++ < 999) n = s.nodes[n.parent]; return n?.id ?? id; };      // characters on the 3D stage: placed + turned by the world camera first
  let nodes: Record<Id, SceneNode> | null = null;
  const put = (n: SceneNode) => { nodes ??= { ...s.nodes }; nodes[n.id] = n; };
  const get = (id: Id) => (nodes ?? s.nodes)[id];
  for (const id in s.nodes) {
    const ch = s.nodes[id], rigS = rigOf(ch); if (!rigS || ch.kind !== "group") continue; const rigD = drawnRig(rigS), rig0 = itemsNow(rigD);      // 3D-6 Flip Hip
    if (keep && !keep.has(top(id))) continue;
    const tw = withPins(viewRig(rig0), viewSide(rig0.view).a), solo = viewSide(rig0.view).mirror && twoAngles(rig0) ? soloParts(s, rig0) : null;      // mirrored views: the twin (left / right exchanged), so turning never swaps the sides
    const ownP = solo?.size ? personalPairs(s, rig0) : new Map<Id, Id>(), cpB = solo?.size ? counterparts(rig0) : new Map<string, string>(), rig = solo?.size ? { ...tw, parts: sideParts(tw.parts, solo, ownP, cpB) } : tw;      // one-sided parts: on their own hand (see soloParts)
    const { a, mirror } = viewSide(rig.view), M = poseBones(rig, a), ev = effView(rig, a);
    // F2 + 3D: a character with a 360 head turns its FACE with the head bone's view (not the auto turn's squash): up to the profile the
    // head keeps its front drawing and the 360 head moves the features (rig.hx = the head's own turn on top); past it the back view
    // (a Full 360 head draws the back too; extra.h3only: 1 = a layer shown only while the 360 head draws, 2 = only while the face is toward us)
    const hb = rig0.h360 ? rig.bones.find((b) => b.role === "head") : undefined, he = hb ? ev.get(hb.id) : undefined, h3o9 = !!rig0.h360?.over, h3f = !!he && (he.a <= (h3o9 ? 112.5 : 90) || rig0.h360?.layout === "full");      /* Full 360: all the way round (2 = the back) */
    // two = a head with its own drawings for both sides (never a mirror picture): in a body turned left (drawn mirrored) it is put on the right
    // way round and turned as it is seen, so face, parting and light stay on their side when the body crosses the front
    const hVol = !!rig0.h360?.vol && !!he, two9 = hVol ? mirror !== he!.mirror : mirror && h3f && !!rig0.headViews && !!rig0.h360?.two;      // (a volume head turns either way as it is seen: never a mirror picture)
    const hOwn = !!hb && !!rig0.vt && rig.parts.some((p) => p.bone === hb.id && get(p.node)?.name === "head_side");      // a head with its own side and back drawings: the front one turns fully by 60 deg, the side one takes over at 67
    const hxE = hVol ? (rig0.hx ?? 0) + ((two9 ? -1 : 1) * he!.a) / 90 + (rig0.hl ?? 0) / 90 : (rig0.hx ?? 0) + (h3f ? ((he!.mirror !== two9 ? -1 : 1) * (hOwn ? Math.min(90, he!.a * 1.45) : he!.a)) / 90 + (rig0.hl && !rig0.mc ? (rig0.hl / 90) * Math.max(0, 1 - he!.a / 45) : 0) : 0);
    const hyE = rig0.hy ?? 0;      // (up / down only from the face's own keys: a body that leans does not nod the face)
    const h3o = (n: SceneNode) => !!(n.extra as { h3only?: number } | undefined)?.h3only, h3vis = (n: SceneNode) => h3f && ((n.extra as { h3only?: number }).h3only !== 2 || he!.a <= 95);
    const pads = rig0.a360; if (pads) restore360(get, put, Object.keys(pads), rig0.a3ed, (g) => DERIVED.add(g), (g) => DERIVED.has(g) || isSkinned(g));      // 3D-A: the drawings back before the views work on them (a pen edit in the creator -> its point)
    // a head with its own side and back drawings (head_side, head_back34, head_back): the drawing follows the HEAD's own view (the body's + its own turn), the one looking left is the right one mirrored
    const hView = hOwn ? (he!.mirror ? -1 : 1) * he!.a : rig0.view;
    const EP = elPlan(rig0, rig, a, get);      // 3D-7 sprite keys / Hands Facing / Auto Hand Flip
    const bF = rig0.bfix?.vt ? bodyMats(rig0.bfix, rig.bones, (b) => { const q = M.get(b); return q ? [mirror ? -q[4] : q[4], q[5]] : null; }, (b) => rig.parts.some((p) => p.bone === b), rig0.view) : null;
    // a part in its bone's space: its own width / length (rig.pt), then flipped across its bone (a foot: left <-> right); a bending limb is
    // flipped and sized as DRAWN, before it bends, so it stays on its joints
    const innerOf = (p: RigPart, pb: Aff, t: PartXf | null): Aff => { let q = pb; if (((rig0.flip?.[p.node] ?? 0) >= 0.5) !== !!EP.get(p.node)?.flip) { if (rig.bones.find((b) => b.id === p.bone)?.role === "foot") { const jx = affInv(pb)[4]; q = affMul(pb, [-1, 0, 0, 1, 2 * jx, 0]); } else q = affMul([1, 0, 0, -1, 0, 0], pb); } return t && (t.w !== 1 || t.h !== 1) ? affMul([t.h, 0, 0, t.w, 0, 0], q) : q; };
    const partM = new Map<Id, Aff>();      // Phase 0.7: each part's matrix (its left-side flip undone for the front / back drawings)
    for (const p of rig.parts) {
      const n = get(p.node), bm = M.get(p.bone); if (!n || !bm || n.parent !== ch.id) continue;
      if (p.hold) {      // 🎒 an item: on its bone (in a hand), or on the body and round with it (on the back)
        const h = p.hold, e = ev.get(p.bone)!, b = rig.bones.find((q) => q.id === p.bone)!; let m: Aff;
        if (h.d3) { const v = (mirror ? -1 : 1) * (e.mirror ? -1 : 1) * e.a, r0 = restWorld(restAt(b, 0)), rel = affMul(r0, h.bind), lean = wrapD(boneAngle(bm) - restAt(b, e.a).ang) * (mirror ? -1 : 1); m = affMul(affMul([1, 0, 0, 1, mirror ? -bm[4] : bm[4], bm[5]], rotAt(lean, 0, 0)), turned([rel[0], rel[1], rel[2], rel[3], rel[4] - r0[4], rel[5] - r0[5]], h.d3, h.g, v)); }
        else { m = affMul(bm, h.bind); const l = Math.hypot(bm[0], bm[1]) || 1, w = Math.hypot(bm[2], bm[3]) || 1; if (Math.abs(l - w) > 1e-3 * w) { const G = pointAt(m, h.g[0], h.g[1]), q: Aff = affMul([(bm[0] / l) * w, (bm[1] / l) * w, bm[2], bm[3], 0, 0], [h.bind[0], h.bind[1], h.bind[2], h.bind[3], 0, 0]); m = [q[0], q[1], q[2], q[3], G[0] - q[0] * h.g[0] - q[2] * h.g[1], G[1] - q[1] * h.g[0] - q[3] * h.g[1]]; }      // (a hand pointing at the camera is shorter: what it holds is not)
          if (mirror) m = affMul(FLIP, m); if (h.level && h.up !== undefined) m = levelled(m, h, mirror ? 180 - h.up : h.up); }
        const sw = rig0.sd?.["~" + p.node]; if (sw) { const G = pointAt(m, h.g[0], h.g[1]); m = affMul(rotAt(sw, G[0], G[1]), m); }
        if ((rig0.flip?.[p.node] ?? 0) >= 0.5) m = affMul(m, [-1, 0, 0, 1, 2 * h.g[0], 0]); const ptx = partXf(rig0, p.node); if (ptx) m = byHand(m, h.g, ptx, mirror);
        partM.set(p.node, m); const t = decompose(m); if (!(near(t.x, n.t.x) && near(t.y, n.t.y) && near(t.rot, n.t.rot) && near(t.sx, n.t.sx) && near(t.sy, n.t.sy) && near(t.k ?? 0, n.t.k ?? 0))) put({ ...n, t }); continue;
      }
      const pb = partBind(rig, p), ptx = partXf(rig0, p.node), inn = innerOf(p, pb, ptx); let m = affMul(bm, inn); if (ptx) m = affMul(outerOf(ptx, bm), m);
      // Flip (hands / feet): mirrored about the joint, whatever it shows (its drawing, a sprite, a view drawing)
      if (ev.get(p.bone)?.mirror && !(h3f && p.bone === hb?.id && rig0.headViews && rig0.h360?.two)) m = affMul(m, FLIP); if (mirror) m = affMul(FLIP, m);      // (a head with drawings for both sides is never mirrored: turned a little past the front it jumped to the other side)
      if (two9 && p.bone === hb!.id) { const jx = affInv(pb)[4]; m = affMul(m, [-1, 0, 0, 1, 2 * jx, 0]); }
      if (rig.vt) { const o = offsetAt(rig.vt, p.node, rig0.view, rig0.pitch ?? 0); if (o.x || o.y || o.s !== 1 || o.sy !== 1 || o.r) m = affMul(offsetAff(o, mirror ? -bm[4] : bm[4], bm[5]), m); }      // V4: the part's own move / scale / turn in this view, round its joint
      if (bF) { const F = bF.get(p.bone); if (F) m = affMul(F, m); }      // 🔄 Body 360 (core/turnBody.ts): your move / turn / size of this bone at this angle, and of what it hangs on
      if (p.adj) m = affMul(m, p.adj); { const k = paAff(rig0.pa, p.node); if (k) m = affMul(m, k); }      // Phase 0.5: moved / turned / sized by hand - kept in the part's own space, in every pose and view
      partM.set(p.node, m); const t = decompose(m);
      if (!(near(t.x, n.t.x) && near(t.y, n.t.y) && near(t.rot, n.t.rot) && near(t.sx, n.t.sx) && near(t.sy, n.t.sy) && near(t.k ?? 0, n.t.k ?? 0))) put({ ...n, t });
    }
    // drawings by view (each part in its bone's view), shape set and side
    const partBone = new Map(rig.parts.map((p) => [p.node, p.bone]));
    const swMode = turnMode(rig0) === "switch";
    const ownT = (n: SceneNode): Aff => { const A = (n.extra as { swt?: Aff } | undefined)?.swt; return A ? affMul(affOf(n.t), affInv(A)) : affOf(n.t); };      // a shape's own move (the switch's matrix left out)
    const smoothOf = (n: SceneNode) => (n.extra as { turn?: string } | undefined)?.turn === "smooth";
    // Phase 0.7: the part's switch plan - the box of all its drawn pieces at every drawn angle (in the part's own space)
    const planOf = (nid: Id): TurnPlan | undefined => {
      const P: TurnPlan = { B: {} }; let any = false;
      const walk = (id: Id, L: Aff, top: boolean) => { const n = get(id); if (!n || isSpriteSlot(n) || h3o(n) || smoothOf(n)) return; const Ln = top ? L : affMul(L, ownT(n));
        if (n.kind === "group") { n.children.forEach((c) => walk(c, Ln, false)); return; } const d = drawOf(n); if (d?.views && Object.keys(d.views).length > 1) { addToPlan(P, d, Ln); any = true; } };
      walk(nid, [1, 0, 0, 1, 0, 0], true); if (!any) return undefined;
      // turned left the whole character is the right side mirrored: the FRONT and BACK drawings (the only ones of their kind) are flipped back
      // inside the part, so an uneven detail (Max's parting, a back pocket) stays on its own side there; the swap happens at the switch
      // (each mirrored in its own place: about the upright line through its middle - an arm's drawing stays on its arm)
      const rp = rig.parts.find((q) => q.node === nid), pm = partM.get(nid); if (rp?.skin?.bones.length) P.rigid = true;
      if (mirror && pm && rp && !rp.skin?.bones.length) { P.pre = {};      /* a bending limb (arm / leg) keeps the mirrored drawing, as CTA does: flipped inside it would no longer lie along its bones for the bend */ for (const sl of [0, 180] as const) { const b = P.B[sl]; if (!b) continue; const [cx] = affApply(pm, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2); P.pre[sl] = affMul(affInv(pm), affMul([-1, 0, 0, 1, 2 * cx, 0], pm)); } }
      return P;
    };
    // Phase 0.7: put the switch's matrix A on a shape: t = (its own move) x A; extra.swt remembers A so its own move is recovered next time
    const setSwT = (id: Id, A: Aff | undefined) => {
      const n = get(id); if (!n) return; const ex = n.extra as { swt?: Aff } | undefined, prev = ex?.swt; if (!prev && !A) return;
      if (prev && A && prev.every((q, i) => Math.abs(q - A[i]) < 1e-9)) return;
      const user = prev ? affMul(affOf(n.t), affInv(prev)) : affOf(n.t), m = A ? affMul(user, A) : user, { swt: _o, ...rest } = (ex ?? {}) as { swt?: Aff }; void _o;
      put({ ...n, t: decompose(m), extra: (A ? { ...rest, swt: A } : Object.keys(rest).length ? rest : undefined) as never });
    };
    // Phase 0.8: Max / Mia's drawn head views turn on the ball (the face model's Auto turn; Smooth Mode = the blend's width). ballH = the
    // head being drawn now (set round its eat), a piece's depth / turn = its own element's or the nearest group's above it (else on the face, ball)
    let mirJ: number | null = null, headJ: number | null = null;      // (a head drawn in every view: the upright line it is mirrored about; mirJ only while it is turned left)
    let ballH: Head360 | null = null, ballR: Aff | null = null;      // ballR: turned left, the head is mirrored afterwards - its warp is put on mirrored (R W R)
    const ballOf = (nid: Id): BallOpt | undefined => {
      const h = ballH; if (!h) return undefined; const half = smoothDeg(h) / 2 / 45;
      for (let q: SceneNode | undefined = get(nid), d = 0; q && q.id !== ch.id && d < 14; q = q.parent ? get(q.parent) : undefined, d++) { const e = h.el?.[q.id]; if (e) return (e.t ?? "ball") === "ball" ? { z: e.d ?? 1, half } : { half }; }
      return { z: 1, half };
    };
    // the ball turn's mesh warp on a shape (extra.bw keeps the warp it had before, put back when the turn stops)
    const setBallW = (id: Id, W: H360Warp | undefined) => {
      const n = get(id); if (!n || n.kind !== "shape") return; const ex = n.extra as { bw?: { w: Warp | null } } | undefined;
      if (!W) { if (ex?.bw) { const { bw: _b, ...rest } = ex; void _b; put({ ...n, warp: ex.bw.w ?? undefined, extra: (Object.keys(rest).length ? rest : undefined) as never }); } return; }
      const W2: H360Warp = ballR ? { ...W, M: affMul(W.M, ballR), Mi: affMul(ballR, W.Mi) } : W, base = ex?.bw ? ex.bw.w ?? undefined : n.warp, w: H360Warp = base ? { ...W2, base } : W2;
      if (sameWarp(n.warp, w)) return; put({ ...n, warp: w, extra: { ...(ex ?? {}), bw: { w: base ?? null } } as never });
    };
    const eat = (nid: Id, pa: { a: number; mirror: boolean }, sv: number, L: Aff = [1, 0, 0, 1, 0, 0], P?: TurnPart, top = true, plan?: TurnPlan | null) => {
      let n = get(nid); if (!n || isSpriteSlot(n) || h3o(n)) return;      // sprite shapes: the sprite pass draws them (360-head-only layers: the 360 head)
      const Ln = top ? L : affMul(L, ownT(n));      // this node's drawing -> the part's own space (the part's own transform left out)
      if (top && plan === undefined) plan = swMode ? planOf(nid) ?? null : null;
      if (smoothOf(n)) plan = null;      // this piece (and what is in it) morphs all the way
      if (n.kind === "group") { n.children.forEach((c) => eat(c, pa, sv, Ln, P, false, plan)); return; }
      let d = drawOf(n);
      if (!d && P && n.kind === "shape" && Math.abs(pa.a) > 0.5) { const nd: ShapeDraw = { views: { 0: BENT.get(n.geom) ?? n.geom } }; n = { ...n, extra: { ...(n.extra as object), ...nd } as never }; put(n); d = nd; }      // keep the front drawing (it turns from it)
      if (!d) return;
      const left = mirror !== pa.mirror, cur = editTarget(d, pa.a, sv, left), dd = d;
      const auto = !!P && frontOnly(d) && Math.abs(pa.a) > 0.5, autoG = auto ? (() => { const g0 = drawingAt(dd, pa.a, sv, left, rig.morph !== "swap"); if (!g0) return g0; const b = xBounds(Ln, g0), y = yBounds(Ln, g0); return turnGeom({ L: Ln, g: g0, bx0: b[0], bx1: b[1], by0: y[0], by1: y[1] }, P!, pa.a); })() : undefined;
      const isAuto = (x: Geom) => !!autoG && (x === autoG || (x.type === "path" && autoG.type === "path" && x.d === autoG.d));      // the turn's own drawing (also after a reload: same outline) is not an edit
      const own = baseGeom(n);      // (an expression's bend is not an edit: the drawing it was bent from counts)
      if (cur && n.visible && !DERIVED.has(own) && !isAuto(own) && !isBent(n) && !allGeoms(d).includes(own) && !sameAsADrawing(d, own, headJ)) {      // edited on its slot: keep it there
        const mine: Geom = mirJ !== null && !(left && ownLeft(d)) ? { ...mirrorGeom(own, mirJ) } : own;      // (a head turned left shows its drawing mirrored: the edit goes back the right way round)
        const nd: ShapeDraw = cur.key === "sets" ? { ...d, sets: d.sets!.map((q, i) => (i === cur.i ? { ...q, [pa.a]: mine } : q)) } : { ...d, [cur.key]: { ...(d[cur.key] ?? {}), [pa.a]: mine } };
        put({ ...n, extra: { ...(n.extra as object), ...nd } as never }); return;
      }
      const swo: { A?: Aff; W?: H360Warp } = {}, sw = !auto && plan && !sv && d.views && !(left && d.noMirror && d.viewsL) ? switchedGeom(d.views, pa.a, Ln, plan, swo, ballOf(nid)) : undefined;      // Phase 0.7: switch, not melt (0.8: turned on the ball)
      const seen = left && ownLeft(d) ? d.seenL ?? (d.seen && SLOTS) : d.seen, aa = Math.abs(pa.a), sp9 = left && ownLeft(d) ? d.spanL ?? d.span : d.span, off = (!!sp9 && (aa <= sp9[0] || aa > sp9[1])) || !!seen && !seen.includes(SLOTS[Math.max(0, Math.min(4, Math.ceil(Math.abs(pa.a) / 45 - 0.5 - 1e-12)))]);
      const g = off ? null : auto ? autoG : sw !== undefined ? sw : drawingAt(d, pa.a, sv, left, rig.morph !== "swap");      // drawings with different points: auto morph (unless the character is set to swap)
      if (g === undefined) return;
      if (g === null) { if (n.visible) put({ ...n, visible: false }); setBallW(nid, undefined); return; }
      if (isSkinned(n.geom) && (n.extra as { skin0?: Geom } | undefined)?.skin0 === g && n.visible) return;      // already bent from this drawing
      if (g !== n.geom || !n.visible) { if (typeof g === "object") DERIVED.add(g); put({ ...n, geom: g, visible: true }); }
      const fd9 = left && ownLeft(d) ? d.fadeL : d.fade; if (d.fade || d.fadeL) { const n9 = get(nid)!, e9 = n9.extra as { op0?: number }, u9 = fd9 ? Math.max(0, Math.min(1, (aa - fd9[0]) / (fd9[1] - fd9[0]))) : 0, k9 = 1 - u9 * u9 * (3 - 2 * u9), op = e9.op0 ?? n9.opacity;      // (what lies under it is the same at the other end: nothing changes in one step)
        if (k9 < 1) { if (Math.abs(n9.opacity - op * k9) > 1e-4) put({ ...n9, opacity: Math.round(op * k9 * 1e4) / 1e4, extra: { ...(n9.extra as object), op0: op } as never }); }
        else if (e9.op0 !== undefined) { const { op0: _o, ...rest } = e9; void _o; put({ ...n9, opacity: op, extra: rest as never }); } }
      setSwT(nid, sw ? swo.A : undefined);      // Phase 0.7: the switch's move / size on the shape (its own move kept)
      setBallW(nid, sw ? swo.W : undefined);      // Phase 0.8: the ball turn as a mesh warp
      const hn = get(nid);
      if (P?.hair && hn?.kind === "shape") {      // the back of a head drawn only from the front: its face outline takes the hair's colour as it turns away
        const ex = hn.extra as { fill0?: Paint } | undefined, f0 = ex?.fill0 ?? hn.fill, b0 = d.views?.[0] ? xBounds(Ln, d.views[0]!) : null;
        const sil = !!b0 && b0[1] - b0[0] >= 1.4 * P.W && f0?.type === "solid" && f0.color.toLowerCase() !== P.hair.toLowerCase();
        const t = auto && sil ? Math.max(0, Math.min(1, (Math.abs(pa.a) - 112) / 18)) : 0, u = t * t * (3 - 2 * t);
        if (sil && u > 0) { const want = hairFill(f0 as Paint & { type: "solid" }, P.hair, u); if (hn.fill !== want) put({ ...hn, fill: want, extra: { ...(hn.extra as object), fill0: f0 } as never }); }
        else if (ex?.fill0) { const { fill0: _f, ...rest } = ex; void _f; put({ ...hn, fill: ex.fill0, extra: rest as never }); }
      }
    };
    // auto turn: the head / body parts drawn only from the front (not bent by bones: skinned parts keep their drawing)
    const turnPart = (c: Id): TurnPart | undefined => {
      if (rig.autoTurn === false) return undefined;
      const b = rig.bones.find((q) => q.id === partBone.get(c)), rg = b ? RIGID[b.role] : undefined, k = b ? DEPTH[b.role] ?? rg?.k : undefined, part = rig.parts.find((p) => p.node === c);
      if (k === undefined || part?.skin?.bones.length) return undefined;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      const walk = (id: Id, L: Aff, top: boolean) => { const n = get(id); if (!n || isSpriteSlot(n) || h3o(n)) return; const Ln = top ? L : affMul(L, affOf(n.t));
        if (n.kind === "group") { n.children.forEach((q) => walk(q, Ln, false)); return; }
        if (n.kind !== "shape") return; const d = drawOf(n);
        const g = d?.views?.[0] ?? (d ? null : n.geom); if (!g) return;      // the front drawing (the part's box is the front's)
        const [a0, a1] = xBounds(Ln, g); x0 = Math.min(x0, a0); x1 = Math.max(x1, a1);
        if (rg?.len) { const b = boxOfG(g); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y1], [b.x0, b.y1], [b.x1, b.y0]]) { const Y = Ln[1] * x + Ln[3] * y + Ln[5]; y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); } } };
      walk(c, [1, 0, 0, 1, 0, 0], true);
      if (!(isFinite(x0) && x1 > x0)) return undefined;
      const kk = rg?.len && y1 > y0 ? Math.max(1, (rg.len * (y1 - y0)) / (x1 - x0)) : k;
      let sy0 = Infinity, sy1 = -Infinity;      // the outline's top / bottom: shapes sticking out of it (a hood, a collar) turn with it, never vanish
      const sil = (id: Id, L: Aff, top: boolean) => { const n = get(id); if (!n || isSpriteSlot(n) || h3o(n)) return; const Ln = top ? L : affMul(L, affOf(n.t));
        if (n.kind === "group") { n.children.forEach((q) => sil(q, Ln, false)); return; } if (n.kind !== "shape") return; const d = drawOf(n), g = d?.views?.[0] ?? (d ? null : n.geom); if (!g) return;
        const [a0, a1] = xBounds(Ln, g); if (a1 - a0 < 0.7 * (x1 - x0)) return; const [b0, b1] = yBounds(Ln, g); sy0 = Math.min(sy0, b0); sy1 = Math.max(sy1, b1); };
      if (!rg) sil(c, [1, 0, 0, 1, 0, 0], true);
      // the surface the details sit on: the narrowest big shape (a face inside hair + ears, a hoodie front) - details turn round IT
      let wd = Infinity; const big = (id: Id, L: Aff, top: boolean) => { const n = get(id); if (!n || isSpriteSlot(n) || h3o(n)) return; const Ln = top ? L : affMul(L, affOf(n.t));
        if (n.kind === "group") { n.children.forEach((q) => big(q, Ln, false)); return; } if (n.kind !== "shape") return; const d = drawOf(n), g = d?.views?.[0] ?? (d ? null : n.geom); if (!g) return;
        const [a0, a1] = xBounds(Ln, g); if (a1 - a0 >= 0.55 * (x1 - x0)) wd = Math.min(wd, (a1 - a0) / 2); };
      if (!rg) big(c, [1, 0, 0, 1, 0, 0], true);
      let hair: string | undefined, hy = Infinity;      // a head: its hair = the topmost solid-coloured shape (its colour covers the back of the head)
      if (b?.role === "head") { const top = (id: Id, L: Aff, t0: boolean) => { const n = get(id); if (!n || isSpriteSlot(n) || h3o(n)) return; const Ln = t0 ? L : affMul(L, affOf(n.t));
          if (n.kind === "group") { n.children.forEach((q) => top(q, Ln, false)); return; } if (n.kind !== "shape") return; const d = drawOf(n), g = d?.views?.[0] ?? (d ? null : n.geom), f = (n.extra as { fill0?: Paint } | undefined)?.fill0 ?? n.fill; if (!g || f?.type !== "solid") return;
          const [y0] = yBounds(Ln, g); if (y0 < hy) { hy = y0; hair = f.color; } };
        top(c, [1, 0, 0, 1, 0, 0], true); }
      const jx = part ? affInv(partBind(rig, part))[4] : (x0 + x1) / 2, toe = rg?.len ? ((x0 + x1) / 2 - jx > 0.2 * (x1 - x0) ? 1 : (x0 + x1) / 2 - jx < -0.2 * (x1 - x0) ? -1 : undefined) : undefined;      // only a shoe clearly turned out (a round / symmetric foot keeps the plain turn)      // a foot: the toe is the side the shoe reaches past its ankle
      return { ...(isFinite(wd) && wd < 0.97 * (x1 - x0) / 2 ? { wd } : {}), cx: (x0 + x1) / 2, W: (x1 - x0) / 2, k: kk, ...(rg ? { fwd: rg.fwd, jx } : {}), ...(toe ? { toe } : {}), ...(hair ? { hair } : {}), ...(isFinite(sy0) ? { sy0, sy1 } : {}) };
    };
    // 3D-5 a bone hand's drawing: the template (a Hands Facing key, else from the 3D wrist: palm / back of the hand toward the camera =
    // Palm Front, edge on = Palm Up / Down by where the palm points on the screen), the thumb's side from the 3D pose, the curls from the
    // finger keys (none: the gesture a sprite key names, else relaxed)
    const boneItems = (c: Id, part: RigPart, o: BoneHandOpts, J: [number, number], dir: number, diag: number) => {
      const bm = M.get(part.bone)!; let mm = affMul(bm, partBind(rig, part)); if (ev.get(part.bone)?.mirror) mm = affMul(mm, FLIP);
      const Li = affInv([mm[0], mm[1], mm[2], mm[3], 0, 0]), loc = (q: number[]) => [Li[0] * q[0] + Li[2] * q[1], Li[1] * q[0] + Li[3] * q[1]];
      const t = (dir * Math.PI) / 180, perp = [-Math.sin(t), Math.cos(t)], across = (q: number[]) => q[0] * perp[0] + q[1] * perp[1];
      const hf = Math.round(rig0.hf?.[c] ?? 0), face = hfFace(hf), ho = rig0.hand?.p?.[c], HF = handFrame(rig, a, part.bone), nz = HF ? HF.n[2] * (ho?.back ? -1 : 1) : 1;
      let tpl: Template = "front", mir = HF ? across(loc(HF.t)) < 0 : false;
      if (face === 1 || face === 2) { const sy = mm[1] * perp[0] + mm[3] * perp[1]; tpl = (face === 1) === sy < 0 ? "down" : "up"; mir = false; }      // Palm Up / Down: the palm toward the top / bottom of the screen
      else if (face === 3 || !HF || rig0.hand?.auto === false) tpl = nz < 0 && face !== 3 ? "back" : "front";
      else if (Math.abs(nz) > 0.55) tpl = nz > 0 ? "front" : "back";
      else { tpl = across(loc(HF.n)) * (ho?.back ? -1 : 1) > 0 ? "down" : "up"; mir = false; }
      const ref = spriteSetOf(get(c))?.list[Math.round(rig0.sprite?.[c] ?? 0) - 1], nm = ref ? ("sheet" in ref ? ref.sheet : "own" in ref ? ref.own.name : null) : null;
      const d = placeBoneHand(drawBoneHand(curlsOf(rig0.fc, c, gestureOfName(nm)), tpl, o.col ?? BH_COLS, mir), J, dir, (o.size ?? 1) * BH_LEN * diag);
      BH_LAST.set(c, { char: id, bones: d.bones, names: d.names ?? [], len: (o.size ?? 1) * BH_LEN * diag });
      return d.items;
    };
    const FT3 = new Set<Id>(), footItems = (c: Id, part: RigPart) => {
      const b = rig.bones.find((q) => q.id === part.bone); if (b?.role !== "foot" || !b.parent || !twoAngles(rig) || rig0.feet === "drawn" || pads?.[c]) return null; const how = footShows(rig, a, b.id, !!rig0.mc); if (!how) return null;
      const bm = M.get(b.id), km = M.get(b.parent), sh = rig.bones.find((q) => q.id === b.parent)!, n = get(c); if (!bm || !km || !n) return null; let F = FORMS.get(c); const key = part.bind.join(); if (!F || F.key !== key) { F = { key, f: footForm(sideShapes(get, c, affMul(affOf({ x: 0, y: 0, rot: 0, sx: 1, sy: 1 }), partBind(rig, part)))) }; FORMS.set(c, F); } if (!F.f) return null;
      const T = affOf(n.t), k0 = Math.sqrt(Math.abs((T[0] * T[3] - T[1] * T[2]) / ((pbDet(partBind(rig, part))) || 1))), e = ev.get(b.id)!, view = how.view ?? (e.mirror ? -e.a : e.a), roll = how.view !== undefined ? 0 : wrapD(boneAngle(bm) - how.pitch * Math.sin((view * Math.PI) / 180)), L = restAt(sh, ev.get(sh.id)!.a).len * (rig.ls?.[sh.id] ?? 1), hx = rig.bones.find((q) => q.id === sh.parent), sd = Math.sign(hx ? restAt(hx, 0).x : 0) || (b.side === "R" ? -1 : 1), flip = (rig0.flip?.[c] ?? 0) >= 0.5;
      return drawFoot(F.f, { ankle: [bm[4], bm[5]], knee: [km[4], km[5]], shin: L, view, yaw: flip ? -how.yaw : how.yaw, pitch: how.pitch, roll: Math.abs(roll) < 0.5 ? 0 : roll, k: k0, out: how.view !== undefined && how.view === 0 && Math.abs(how.yaw) > 60 ? 0 : (flip ? -3 : 3) * sd }, affMul(affInv(T), mirror ? FLIP : [1, 0, 0, 1, 0, 0]));
    };
    // sprite switch (hands / feet, core/sprites.ts): the chosen sprite in the part's slot shapes, its own shapes hidden; 0 = back to them
    const spritePass = (c: Id): boolean => {
      const pn = get(c); if (!pn || pn.kind !== "group") return false;
      const set = spriteSetOf(pn), raw = rig0.sprite?.[c] ?? 0, idx = EP.get(c)?.idx ?? (set?.morph && raw >= 1 ? raw : Math.round(raw)), i0 = set ? Math.floor(Math.min(idx, set.list.length)) : 0, sp = set && idx > 0 ? spriteOf(set.list[i0 - 1]) : null, mu = set?.morph ? Math.min(idx, set.list.length) - i0 : 0, sp1 = mu > 1e-3 && set ? spriteOf(set.list[i0]) : null, part = rig.parts.find((p) => p.node === c);
      const bhO = part && rig0.bh?.[c];      // 3D-5 a bone hand: drawn here from its finger curls (in the sprite slots, its own drawings hidden)
      if (!bhO && BH_LAST.has(c)) BH_LAST.delete(c);
      const ft3 = !bhO && !sp && part ? footItems(c, part) : null;      // 👟 a foot seen from the front / back in a motion, or turned by hand
      if (ft3) FT3.add(c);
      if (!bhO && !ft3 && (!sp || !set || !part)) {
        for (const k of pn.children) { const q = get(k); if (!q) continue;
          if (isSpriteSlot(q)) { if (q.visible) put({ ...q, visible: false }); }
          else if ((q.extra as { sprHid?: number } | undefined)?.sprHid) { const { sprHid: _h, ...ex } = q.extra as { sprHid?: number }; void _h; put({ ...q, visible: true, extra: (Object.keys(ex).length ? ex : undefined) as never }); } }
        return false;
      }
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;      // the part's own drawing (front), in its space
      const own = (id: Id, L: Aff, top: boolean) => { const n = get(id); if (!n || isSpriteSlot(n) || (n.extra as { sprKeep?: 1 } | undefined)?.sprKeep) return; const Ln = top ? L : affMul(L, affOf(n.t));
        if (n.kind === "group") { n.children.forEach((q) => own(q, Ln, false)); return; } if (n.kind !== "shape") return;
        const g = drawOf(n)?.views?.[0] ?? n.geom; if (!g) return; const b = boxOfG(g);
        for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y1], [b.x0, b.y1], [b.x1, b.y0]]) { const X = Ln[0] * x + Ln[2] * y + Ln[4], Y = Ln[1] * x + Ln[3] * y + Ln[5]; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); } };
      own(c, [1, 0, 0, 1, 0, 0], true);
      const bi = affInv(partBind(rig, part!)), J: [number, number] = [bi[4], bi[5]], dir = (Math.atan2(bi[1], bi[0]) * 180) / Math.PI;
      const diag = isFinite(x0) ? Math.hypot(x1 - x0, y1 - y0) : 50, items = ft3 ?? (bhO ? boneItems(c, part!, bhO, J, dir, diag) : sp1 ? blendItems(placeSprite(set!, sp!, J, dir, diag), placeSprite(set!, sp1, J, dir, diag), mu) : sp!.views?.[nearestSlot(ev.get(part!.bone)?.a ?? a)] ?? placeSprite(set!, sp!, J, dir, diag));
      for (const k of pn.children) { const q = get(k); if (!q || isSpriteSlot(q)) continue; const qx = q.extra as { sprKeep?: 1; sprHid?: number } | undefined;
        if (qx?.sprKeep) { if (qx.sprHid) { const { sprHid: _h, ...ex } = qx; void _h; put({ ...q, visible: true, extra: ex as never }); } continue; }
        if (!q.visible) continue; put({ ...q, visible: false, extra: { ...(q.extra as object), sprHid: 1 } as never }); }      // Phase 0.5: a shape drawn onto the hand by the user (sprKeep) stays over it
      const sed = (pn.extra as { sprEd?: Record<number, SprEd> } | undefined)?.sprEd;      // Phase 0.5: edits made on the drawn hand's shapes (colour, outline, delete)
      let kids = (get(c) as typeof pn).children; const nSlots = Math.max(items.length, kids.filter((k) => isSpriteSlot(get(k))).length);
      for (let k = 0; k < nSlots; k++) {
        const sid = SLOT(c, k), q = get(sid) as SceneNode | undefined, it = sed?.[k] ? sprEdApply(items[k], sed[k]) : items[k];
        if (!it || sed?.[k]?.del) { if (q?.visible) put({ ...q, visible: false }); continue; }
        const geom: Geom = { type: "path", d: it.d, ...(it.evenodd ? { evenodd: true } : {}) }, sx = { sprSlot: k, ...(bhO || ft3 || sp1 || sed?.[k] ? {} : { it }), ...((it as SpriteItem).mask !== undefined ? { mask: { id: SLOT(c, (it as SpriteItem).mask!), mode: "alpha", invert: false } } : {}) }, ox = q?.extra as { it?: SpriteItem; mask?: { id: Id } } | undefined, same = ox?.it === (sx as { it?: SpriteItem }).it && ox?.mask?.id === (sx as { mask?: { id: Id } }).mask?.id, base0 = q ? (isSkinned((q as SceneNode & { geom: Geom }).geom) ? (q.extra as { skin0?: Geom }).skin0 : (q as SceneNode & { geom: Geom }).geom) : undefined;
        if (!q) { put({ id: sid, kind: "shape", name: "Sprite shape " + (k + 1), parent: c, visible: true, locked: false, opacity: it.opacity ?? 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom, fill: it.fill, stroke: it.stroke, extra: sx } as SceneNode); kids = [...kids, sid]; continue; }
        if (q.kind === "shape" && (!same || base0?.type !== "path" || base0.d !== it.d || q.fill !== it.fill || q.stroke !== it.stroke || !q.visible || q.opacity !== (it.opacity ?? 1))) put({ ...q, geom, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, fill: it.fill, stroke: it.stroke, opacity: it.opacity ?? 1, visible: true, extra: sx as never });
      }
      const g2 = get(c) as typeof pn; if (kids !== g2.children && kids.length !== g2.children.length) put({ ...g2, children: kids });
      return true;
    };
    if (rig0.h360?.two) for (const p of rig.parts) {      // the light stays on its side of the picture when the body is drawn mirrored: its colour run goes the other way (extra.lm); the soft shade stays by itself
      if (p.bone === hb?.id) continue; const w = (q: Id) => { const n = get(q); if (!n) return; if (n.kind === "group") { n.children.forEach(w); return; } if (n.kind !== "shape") return;
        const f = n.fill, { lm, ...rest } = (n.extra ?? {}) as { lm?: 1 }; if (f?.type !== "linear" || f.y0 !== f.y1 || !!lm === mirror) return;
        put({ ...n, fill: { ...f, x0: f.x1, x1: f.x0 }, extra: mirror ? { ...rest, lm: 1 } : rest } as never); }; w(p.node); }
    for (const c of ch.children) {
      const n = get(c), hid = partBone.has(c) && ((rig0.it !== undefined && itemHidden(rig0, c)) || (!!rig.vt && offsetAt(rig.vt, c, hOwn && partBone.get(c) === hb!.id ? hView : rig0.view, rig0.pitch ?? 0).h > 0.50051) || (!!rig0.bfix?.hide && !!n && bodyHidden(rig0.bfix, n.name, rig0.view))), vh = !!(n?.extra as { vh?: number } | undefined)?.vh;      // V4: hidden in this view ("shown" is kept as 0.001: exactly half way between two views 0.5005 for both, and neither was drawn)
      if (n && hid) { if (n.visible || !vh) put({ ...n, visible: false, extra: { ...(n.extra as object), vh: 1 } as never }); continue; }
      if (n && vh) { const { vh: _v, ...ex } = n.extra as { vh?: number }; put({ ...n, visible: true, extra: (Object.keys(ex).length ? ex : undefined) as never }); }
      if (spritePass(c)) continue;
      if (hb && partBone.get(c) === hb.id) {      /* 360 head: the layers it alone uses (the back-of-head covers) show only while it draws the turn */
        const hc = (q: Id) => { const m = get(q); if (!m) return; if (h3o(m)) { const v = h3vis(m); if (m.visible !== v) put({ ...m, visible: v }); return; } if (m.kind === "group") m.children.forEach(hc); }; hc(c);
        if (h3f && rig0.headViews) {      // (Max / Mia) head shapes drawn in every view: the drawing of the HEAD's own turn (body view + head turn), morphing between views; turned left = the right one mirrored about the head's middle
          const ang = ((((hxE * 90) % 360) + 540) % 360) - 180, pt = rig.parts.find((q) => q.node === c), jx = pt ? affInv(partBind(rig, pt))[4] : 0;
          ballH = rig0.h360 && rig0.h360.auto !== false && swMode ? rig0.h360 : null; ballR = ang < -0.01 && ang > -179.99 ? [-1, 0, 0, 1, 2 * jx, 0] : null; headJ = jx; mirJ = ballR ? jx : null;
          eat(c, { a: Math.abs(ang), mirror: ballR ? !mirror : mirror }, rig.shape?.[c] ?? 0); ballH = null; ballR = null; headJ = null; mirJ = null;
          if (ang < -0.01 && ang > -179.99) { const mir = (id: Id) => { const n = get(id); if (!n) return; if (n.kind === "group") { n.children.forEach(mir); return; } if (n.kind !== "shape" || !drawOf(n) || !n.visible || ownLeft(drawOf(n))) return; const g = mirrorGeom(n.geom, jx); if (g !== n.geom) put({ ...n, geom: g }); const R: Aff = [-1, 0, 0, 1, 2 * jx, 0]; const A = (n.extra as { swt?: Aff } | undefined)?.swt; if (A) setSwT(id, affMul(R, affMul(A, R)));
            }; mir(c); }      // (0.8: its ball turn was put on mirrored: setBallW / ballR)
          continue;
        }
        if (h3f) { eat(c, { a: 0, mirror }, rig.shape?.[c] ?? 0); continue; }
      }
      eat(c, ev.get(partBone.get(c) ?? "") ?? { a, mirror: false }, rig.shape?.[c] ?? 0, undefined, turnPart(c));
    }
    // 3D-A outlines first (each part's point drawing at its place), so the skin below bends the point drawing of a bending part
    const places = new Map<Id, [number, number]>(), F3 = pads ? boneFacing(rig, a) : null;
    if (pads) for (const p of rig.parts) {
      if (hb && p.bone === hb.id) continue;      /* a 360 head: its own creator, not the part angles */
      const pad = pads[p.node], f = pad ? F3!.get(p.bone) : undefined; if (!pad || !f) continue; const fr = (pad.rowBy && F3!.get(pad.rowBy)) || f;
      const at: [number, number] = rig0.a3ed?.part === p.node ? aparse(rig0.a3ed.key) : [f.a, rowOf(fr.tow)]; places.set(p.node, at);
      apply360(get, put, p.node, pad, at[0], at[1], 0, 0, (g) => DERIVED.has(g), (g) => { DERIVED.add(g); }, rig0.a3ed?.part === p.node, "outline", undefined, undefined, rig0.a3ed?.part === p.node ? null : EP.get(p.node)?.force, (b) => { const f = F3!.get(b); return f ? rowOf(f.tow) : undefined; });
    }
    // smooth binding: skinned parts bend with every bone they follow (core/skin.ts)
    if (rig.parts.some((p) => p.skin?.bones.length)) {
      const melted = new Set((rig0.blend ?? []).filter((q) => q.on).flatMap((q) => q.parts.map((x) => get(x)?.parent)));
      const RM = poseBones({ ...rig, pose: {}, ls: undefined, sd: undefined, fw: {}, z: {}, root: undefined, pins: undefined }, a), FA = boneFacing(rig, a);
      const sb = (id: string): SkinBone | null => { const b = rig.bones.find((q) => q.id === id), m = M.get(id), r = RM.get(id); if (!b || !m || !r) return null; return { id, D: affMul(m, affInv(r)), h: [r[4], r[5]], t: boneTip(r, restAt(b, ev.get(id)?.a ?? a).len) }; };
      for (const p of rig.parts) {
        if (!p.skin?.bones.length) continue;
        let bones = [...new Set([p.bone, ...p.skin.bones])].map(sb).filter((q): q is SkinBone => !!q); if (p.skin.cloth) bones = drape(bones, p.bone, p.skin.seat);
        const bm = M.get(p.bone), br = RM.get(p.bone); if (!bm || !br || bones.length < 1) continue;
        const F = ev.get(p.bone)?.mirror ? FLIP : ([1, 0, 0, 1, 0, 0] as Aff);
        // V3: bones that form one chain (upper arm + forearm...) bend along a curved centre line (core/bend.ts); others the old way
        const order = chainOf(rig.bones, bones.map((q) => q.id)), byId = new Map(bones.map((q) => [q.id, q])), o = hosed(bendOpts(p.skin), order?.length ? Math.max(...order.map((q) => rig.hose?.[q] ?? 0)) : 0);
        let chain: BendChain | undefined;
        if (order) {
          // 3D-A (skin.hideAway): a bone of the chain (thigh too: a knee pointing away seen from behind) pointing (almost) straight away from the camera is behind its joint - its stretch of the
          // outline shrinks into the joint instead of showing its end (the cuff) edge-on beside the knee / elbow
          const cb = order.map((q, i) => { const sbn = byId.get(q)!, tw = p.skin?.hideAway ? FA.get(q)?.tow ?? 0 : 0;
            const c = Math.max(0, Math.min(1, (-tw - 0.7) / 0.25), i === order.length - 1 && i > 0 ? Math.min(1, (tw - 0.9) / 0.05) : 0); if (c <= 0) return sbn;      /* the last bone (a shin) pointing straight AT the camera folds too: its cuff seen edge-on would be a sliver - the foot's sole covers the knee */
            const sc = 1 - 0.97 * c * c * (3 - 2 * c), P = affApply(sbn.D, sbn.h[0], sbn.h[1]); return { ...sbn, D: affMul([sc, 0, 0, sc, P[0] - sc * P[0], P[1] - sc * P[1]], sbn.D) }; }), lt = order.length > 1 ? FA.get(order[order.length - 1])?.tow ?? 0 : 0, shut = order.length > 1 && foldedShut(M.get(order[order.length - 2]), M.get(order[order.length - 1])), fold: 1 | -1 | 0 = lt < -0.25 ? -1 : lt > 0.45 || shut ? 1 : 0, lens = cb.map((q) => Math.hypot(q.t[0] - q.h[0], q.t[1] - q.h[1]));
          if (cb.every((q, i) => i === 0 || Math.hypot(cb[i - 1].t[0] - q.h[0], cb[i - 1].t[1] - q.h[1]) <= Math.max(1, 0.03 * lens[i])) && lens.every((q) => q > 1e-6))
            chain = { c: cb.flatMap((q) => [...q.D, q.h[0], q.h[1], q.t[0], q.t[1]]), z: zoneLengths(lens, order.slice(1).map((q) => o.zones[q])), r: roundOf(o.smooth), keep: o.keep, ...(fold ? { fold } : {}) };
          // 3D-A hip / shoulder joint (skin.hip = the part above the joint, as a fraction of the first bone): that top follows the PARENT
          // bone (the seat stays with the pelvis, the shoulder cap with the chest) and the first bone bends round the joint like a knee
          const first = rig.bones.find((q) => q.id === order[0]), par = p.skin.hip && first?.parent ? sb(first.parent) : null;
          if (chain && par) {
            const f = cb[0], k = p.skin.hip!, fb = Math.cos(((ev.get(order[0])?.a ?? a) * Math.PI) / 180), wb = Math.max(0, Math.min(1, (-fb - 0.75) / 0.2)), wb2 = wb * wb * (3 - 2 * wb), synD = par.D.map((v, i) => v + (f.D[i] - v) * wb2) as Aff;      // from straight behind the thigh points away (folds to nothing on screen): the link fades out there
            const syn = { D: synD, h: [f.h[0] - (f.t[0] - f.h[0]) * k, f.h[1] - (f.t[1] - f.h[1]) * k] as [number, number], t: f.h };
            const c2 = [syn, ...cb], l2 = [lens[0] * k, ...lens], hzS = p.skin.hipZone ?? 0.3, hzF = p.skin.hipZoneFront ?? hzS, hzB = p.skin.hipZoneBack ?? hzF, fc = Math.cos(((ev.get(order[0])?.a ?? a) * Math.PI) / 180), hz = hzS + (hzF - hzS) * Math.max(0, fc) + (hzB - hzS) * Math.max(0, -fc);      // its own width seen from the front, the side (the seat's corner) and the back
            chain = { c: c2.flatMap((q) => [...q.D, q.h[0], q.h[1], q.t[0], q.t[1]]), z: zoneLengths(l2, [{ a: p.skin.hipUp ?? 0.95, b: hz }, ...order.slice(1).map((q) => o.zones[q])]), r: roundOf(o.smooth), keep: o.keep, ...(fold ? { fold } : {}) };
          }
        }
        const sharp = !!chain && creased({ ...chain }); if (chain && rig0.smooth?.shape !== false) { chain.clean = 0.25 + 0.75 * (rig0.smooth?.round ?? 0.4); chain.line = rig0.smooth?.fold ?? 1; }
        const inn = innerOf(p, partBind(rig, p), partXf(rig0, p.node)); skinPart(get, put, p.node, affMul(affMul(br, inn), F), affMul(affMul(bm, inn), F), bones, p.skin.soft, chain, o.mesh, melted.has(p.node) ? 3 : sharp ? 2 : chain?.clean ? 1 : 0);
      }
    }
    // 3D-A (360 Angle Creator): each part with a pad takes the drawing / lattice / Transform of ITS place on the pad - its bone's own
    // facing (column) and where its bone points (toward / away from the camera = the row); the point being edited shows exactly
    if (pads) for (const p of rig.parts) {      // then the lattice + Transform on what shows (bent or not)
      const pad = pads[p.node], at = places.get(p.node); if (!pad || !at) continue;
      const bi = affInv(partBind(rig, p)), pb = rig.bones.find((q) => q.id === p.bone), pm = pb?.parent ? M.get(pb.parent) : undefined, pn = get(p.node);
      const pj = pm && pn ? affApply(affInv(affOf(pn.t)), mirror ? -pm[4] : pm[4], pm[5]) : undefined;      // the parent bone's joint (a foot's knee) in the part's own space: an Upright point can hang from it
      apply360(get, put, p.node, pad, at[0], at[1], bi[4], bi[5], (g) => DERIVED.has(g), (g) => { DERIVED.add(g); }, rig0.a3ed?.part === p.node, "rest", pj, mirror && twoAngles(rig0));
    }
    // 3D-2 toe bone: a shoe bends at the ball by its toe bone's turn (Toe Roll keeps the toes flat on the floor while the heel lifts); the
    // shoe keeps its own drawing / turn for the view, only the part past the ball turns with the toe (a short soft zone at the ball)
    for (const p of rig.parts) {
      const fb = rig.bones.find((q) => q.id === p.bone); if (fb?.role !== "foot" || FT3.has(p.node)) continue;
      const toe = rig.bones.find((q) => q.parent === fb.id && /toe/i.test(q.id + " " + q.name)); if (!toe) continue;
      const mf = M.get(fb.id), mt = M.get(toe.id); if (!mf || !mt) continue;
      const ea = ev.get(fb.id)?.a ?? a; let rel = wrapD(boneAngle(mt) - boneAngle(mf) - (restAt(toe, ea).ang - restAt(fb, ea).ang));
      if (Math.abs(rel) < 0.3) { const back = (nid: Id) => { const n = get(nid); if (!n) return; if (n.kind === "group") { n.children.forEach(back); return; } if (n.kind === "shape" && BENT.has(n.geom)) put({ ...n, geom: BENT.get(n.geom)! }); }; back(p.node); continue; }
      const fl = Math.hypot(mf[0], mf[1]) || 1; let px = mt[4], dx = mf[0] / fl; const py = mt[5], dy = mf[1] / fl; if (mirror) { px = -px; dx = -dx; rel = -rel; }
      const zone = Math.max(2, 0.3 * restAt(toe, ea).len), rr = (rel * Math.PI) / 180;
      const bendP = (x: number, y: number): [number, number] => { const sp = (x - px) * dx + (y - py) * dy; if (sp <= 0) return [x, y]; const u = Math.min(1, sp / zone), w = u * u * (3 - 2 * u), t = rr * w, c = Math.cos(t), sn = Math.sin(t); return [px + (x - px) * c - (y - py) * sn, py + (x - px) * sn + (y - py) * c]; };
      const walkB = (nid: Id, W: Aff) => { const n = get(nid); if (!n || !n.visible) return; const Wn = affMul(W, affOf(n.t));
        if (n.kind === "group") { n.children.forEach((q) => walkB(q, Wn)); return; } if (n.kind !== "shape") return;
        const g0 = BENT.get(n.geom) ?? n.geom, Wi = affInv(Wn), sp = pathsOf(g0).map((q) => ({ closed: q.closed, nodes: q.nodes.map((v) => { const X = Wn[0] * v.x + Wn[2] * v.y + Wn[4], Y = Wn[1] * v.x + Wn[3] * v.y + Wn[5], [bx, by] = bendP(X, Y), h = (hx: number, hy: number) => { const [ax, ay] = bendP(X + Wn[0] * hx + Wn[2] * hy, Y + Wn[1] * hx + Wn[3] * hy); return [Wi[0] * (ax - bx) + Wi[2] * (ay - by), Wi[1] * (ax - bx) + Wi[3] * (ay - by)]; }, [ix, iy] = h(v.ix, v.iy), [ox, oy] = h(v.ox, v.oy); return { x: Wi[0] * bx + Wi[2] * by + Wi[4], y: Wi[1] * bx + Wi[3] * by + Wi[5], ix, iy, ox, oy }; }) }));
        const ev2 = (g0.type === "path" && g0.evenodd) || undefined, g2: Geom = { type: "path", d: toD(sp), ...(ev2 ? { evenodd: true } : {}) }; DERIVED.add(g2); BENT.set(g2, g0); put({ ...n, geom: g2 }); };
      const pn = get(p.node); if (pn) walkB(p.node, [1, 0, 0, 1, 0, 0]);
    }
    // draw order: the view's own order, then the limbs that swing in front of / behind the body
    let cur = get(id) as typeof ch, ordAll = rig.order; const slot = nearestSlot(a);
    if (!ordAll && slot !== 0 && rig0.template === "biped") {      // imported characters (owner 2026-12-07: limbs behind the body by view): the first time it turns, the front keeps the drawing's own order and the other views get the biped order by bone - kept on the rig (edit it like the stick person's)
      const k0 = cur.children, o: Partial<Record<Slot, Id[]>> = { 0: k0 }; for (const q of SLOTS) if (q !== 0) { const v = autoOrder(rig0, q, k0); if (v) o[q] = v; }
      if (Object.keys(o).length > 1) { ordAll = o; cur = { ...cur, extra: { ...(cur.extra as object), rig: { ...rigS, order: o } } as never }; put(cur); }
    }
    const bo = rig0.bfix?.order?.[slot], byName = bo ? new Map(cur.children.map((q) => [get(q)?.name ?? "", q] as const)) : null;      // 🔄 Body 360: your order of the parts at this angle (by name)
    const ord = bo && byName ? bo.map((q) => byName.get(q)).filter((q): q is Id => !!q) : ownP.size ? ordAll?.[slot]?.map((q) => ownP.get(q) ?? q) : ordAll?.[slot], h3c = (cur.extra as { h3c?: { base: Id[]; at: Id[] } } | undefined)?.h3c, lb = (cur.extra as { lbase?: { base: Id[]; at: Id[] } } | undefined)?.lbase;
    const c0 = lb && lb.at.length === cur.children.length && lb.at.every((q, i) => q === cur.children[i]) ? lb.base : cur.children;      // 3D-8: the order before the layer keys moved it (so Release = auto again)
    let kids = !ord?.length && h3c && h3c.at.length === c0.length && h3c.at.every((q, i) => q === c0[i]) ? h3c.base : c0;      // F2: the drawing's own order under a head-turn order
    if (ord?.length) {      // parts added later (props, drawings) go just above a part on the same bone
      const rank = new Map(ord.map((q, i) => [q, i])), boneRank = new Map<string, number>();
      for (const p of rig.parts) { const k = rank.get(p.node); if (k !== undefined) boneRank.set(p.bone, Math.max(boneRank.get(p.bone) ?? -1, k)); }
      const rk = (x: Id) => rank.get(x) ?? ((boneRank.get(partBone.get(x) ?? "") ?? -1.5) + 0.5);
      kids = [...kids].sort((x, y) => rk(x) - rk(y));
    }
    const nb = depthNeighbours.get(rigD), prep = (q0: Rig): Rig => { const q = itemsNow(q0), t = withPins(viewRig({ ...q, view: rig0.view }), a); return solo?.size ? { ...t, parts: sideParts(t.parts, solo, ownP, cpB) } : t; };
    kids = depthOrder(rig, a, kids, nb?.map(prep));
    { const sb = swingBehind(rig, a, kids), roles = new Map(rig.bones.map((b) => [b.id, b.role])), byB = new Map(rig.bones.map((b) => [b.id, b]));      // arms swinging behind: a wipe from the shoulder (renderer: extra.behind)
      const under = rig.parts.filter((p) => ["root", "spine", "chest", "thigh", "shin", "foot"].includes(roles.get(p.bone) ?? "")).map((p) => p.node);
      for (const p of rig.parts) { if (!p.swingFade) continue; const g = get(p.node); if (!g) continue; const u = sb.get(p.node) ?? 0, ex = g.extra as { behind?: { u: number } } | undefined, r = Math.round(u * 100) / 100;
        let top = byB.get(p.bone); while (top?.parent && byB.get(top.parent)?.side !== "C" && byB.get(top.parent)) top = byB.get(top.parent)!;
        const armP = top ? rig.parts.find((q) => q.bone === top!.id) : undefined, r0 = top?.rest[0];
        let len = 0; for (let b = top; b; b = rig.bones.find((q) => q.parent === b!.id && q.side === b!.side)) len += b.rest[0]?.len ?? 0;
        if (r > 0 ? ex?.behind?.u !== r : ex?.behind) { const { behind: _b, ...rest } = (ex ?? {}) as Record<string, unknown>; void _b;
          put({ ...g, extra: (r > 0 && armP && r0 ? { ...rest, behind: { by: under, u: r, at: armP.node, x: r0.x, y: r0.y, R: len * 1.25 } } : Object.keys(rest).length ? rest : undefined) as never }); } } }
    if (pads && places.size) kids = layer360(pads, places, kids);      // 3D-A: a part above / below another at its points
    kids = raisedArms(rig, M, a, kids); if (rig0.footOver) kids = handsAtFace(rig, M, a, kids);
    if (rig0.footOver) kids = feetOver(rig, a, kids, M, !!rig0.mc && rig0.feet !== "drawn");      // (Max / Mia) a shin pointing at the camera: its foot is nearer than the leg      // 3D-A finish: an arm raised above the shoulder goes behind the head at the side views
    if (rig0.h360 || h3c) {      // F2 (360 Head Creator): the head parts' order at this head turn (the drawing's own order kept on the node)
      const k2 = rig0.h360 ? headPartOrder(rig0.h360, id, kids, hxE, hyE) : kids, moved = k2.some((k, i) => k !== kids[i]), { h3c: _c, ...rest } = (cur.extra ?? {}) as Record<string, unknown>; void _c;
      if (moved || h3c) { cur = { ...cur, extra: (moved ? { ...rest, h3c: { base: kids, at: k2 } } : rest) as never }; put(cur); }
      kids = k2;
    }
    for (const p of rig.parts) if (p.hold && kids.includes(p.node)) kids = itemOrder(rig, p, kids, (() => { const e = ev.get(p.bone)!, r0 = affMul(restWorld(restAt(rig.bones.find((q) => q.id === p.bone)!, 0)), p.hold!.bind); return p.hold!.d3 ? nearer(pointAt(r0, p.hold!.g[0], p.hold!.g[1])[0], p.hold!.d3.z, (mirror ? -1 : 1) * (e.mirror ? -1 : 1) * e.a) : 0; })());
    { const k2 = rig0.lay ? applyLay(kids, rig0.lay) : kids, moved = k2.some((k, i) => k !== kids[i]);      // 3D-8 layer keys: on top of the auto order (the order before them kept on the node)
      if (moved || lb) { const { lbase: _l, ...rest } = (cur.extra ?? {}) as Record<string, unknown>; void _l; cur = { ...cur, extra: (moved ? { ...rest, lbase: { base: kids, at: k2 } } : Object.keys(rest).length ? rest : undefined) as never }; put(cur); }
      kids = k2; }
    if (kids.some((k, i) => k !== cur.children[i])) put({ ...cur, children: kids });
    // per-view clipping (Views studio ✂): the part / shape is cut by another one in this view (the renderer's mask; the cutter stays drawn)
    const masks = pads ? Object.fromEntries(Object.entries(pads).filter(([, q]) => q.mask).map(([pid, q]) => [pid, { by: q.mask!.by, out: q.mask!.out }])) : {};
    if (rig0.clip || Object.keys(masks).length) {
      const cl = { ...masks, ...(rig0.clip?.[slot] ?? {}) };      // 3D-A Mask: the part clipped by another in every view (a view's own ✂ wins)
      const walkC = (nid: Id) => {
        const n = get(nid); if (!n) return; const c = cl[nid], ex = n.extra as { mask?: { id: Id; invert?: boolean }; vclip?: 1 } | undefined;
        if (c && c.by !== nid && get(c.by)) { if (!ex?.mask || ex.vclip) { if (!ex?.vclip || ex.mask?.id !== c.by || !!ex.mask?.invert !== !!c.out) put({ ...n, extra: { ...(ex ?? {}), mask: { id: c.by, mode: "alpha", invert: !!c.out }, vclip: 1 } as never }); } }
        else if (ex?.vclip) { const { mask: _m, vclip: _v, ...rest } = ex; void _m; void _v; put({ ...n, extra: (Object.keys(rest).length ? rest : undefined) as never }); }
        const g = get(nid); if (g?.kind === "group") g.children.forEach(walkC);
      };
      (get(id) as typeof ch).children.forEach(walkC);
    }
    if (rig0.fx && drawHook.f) drawHook.f(get, put, rig0.fx, rig0.lip ? withLip(rig0.fx, rig0.fv ?? {}, rig0.lip) : rig0.fv ?? {});      // 🙂 the expressions drawn (core/faceDraw.ts)
    if (rig0.h360 || rig0.fx) applyHead360(get, put, id, rig0.h360 ?? emptyHead(rig0.fx!.frame), hxE, hyE, rig0.fx ? twinsToo(mergeFrameKeys(exprOut(rig0.fx, rig0.lip ? withLip(rig0.fx, rig0.fv ?? {}, rig0.lip) : rig0.fv ?? {}), rig0.lip ? lipFk(rig0.fx, rig0.lip, rig0.fk) : rig0.fk), rig0.fx.twin) : null);      // F5: + the Lips track's mouth shape      // F4: + the Face Key Editor's per-frame Transform / Deform keys      // F2: the head's layers at this head turn; F3: + the facial expressions
    if (rig0.blend) meltPass(get, put, id, rig0.blend, rig0.view);      // 🫧 parts that melt together: one outline, from the posed shapes
    evenLines(get, put, id, rig0.smooth?.line !== false);      // ✨ lines equally thick on a part that is drawn shorter
  }
  return applyFaces(nodes ? { ...s, nodes } : s);      // face rigs (C6): their shapes are made from their sliders + the head's view
}
// the character's height in its own units (feet to the top of the head; animals / chains: their length)
export function rigHeight(r: Rig): number {
  let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity;
  for (const b of r.bones) { const q = restAt(b, 0), tx = q.x + Math.cos((q.ang * Math.PI) / 180) * q.len, ty = q.y + Math.sin((q.ang * Math.PI) / 180) * q.len; y0 = Math.min(y0, q.y, ty); y1 = Math.max(y1, q.y, ty); x0 = Math.min(x0, q.x, tx); x1 = Math.max(x1, q.x, tx); }
  const head = r.bones.find((b) => b.role === "head"); if (head && r.template === "biped") y0 -= restAt(head, 0).len * 0.25;
  return Math.max(10, r.template === "quadruped" || r.template === "chain" ? x1 - x0 : y1 - y0);
}
// change a character's rig (pose, view, bones...) and re-pose it
export function setRig(s: Scene, charId: Id, f: (r: Rig) => Rig): Scene {
  const n = s.nodes[charId], r = rigOf(n); if (!n || !r) return s;
  return applyRigs({ ...s, nodes: { ...s.nodes, [charId]: { ...n, extra: { ...(n.extra as object), rig: f(r) } as never } } });
}
// keyable rig values (timeline): "rig.view", "rig.r.<bone>" (turn), "rig.z.<bone>" (toward the front), "rig.v.<bone>" (own view turn),
// "rig.s.<part>" (shape set)
// "rig.f.<bone>" (forward / back swing, persons)
const RK: Record<string, "pose" | "fw" | "z" | "vo" | "shape" | "sprite" | "flip"> = { r: "pose", f: "fw", z: "z", v: "vo", s: "shape", p: "sprite", x: "flip" };      // p = "rig.p.<part>": the sprite (hold keys)
// every keyable value of a character (Auto-key compares them, "Key pose" keys them). The view is left out while the 3D stage camera turns it
// Phase 0.5 Animate (keys): a part moved / turned / sized by hand = keyable values in its own space, "rig.a.<part>.x|y|r|sx|sy" (rig.pa)
const PA0: Record<string, number> = { x: 0, y: 0, r: 0, sx: 1, sy: 1 };
export const PA_KEYS = ["x", "y", "r", "sx", "sy"] as const;
export function paAff(pa: Record<string, number> | undefined, part: Id): Aff | null {
  if (!pa) return null; const v = (k: string) => pa[part + "." + k] ?? PA0[k], x = v("x"), y = v("y"), r = (v("r") * Math.PI) / 180, sx = v("sx"), sy = v("sy");
  if (!x && !y && !r && sx === 1 && sy === 1) return null; const c = Math.cos(r), si = Math.sin(r);
  return [c * sx, si * sx, -si * sy, c * sy, x, y];
}
// a part moved / turned / sized on its own at any frame, ROUND ITS JOINT (so it never drifts off it between two keys): "rig.t.<part>.x|y|r|w|h"
// (rig.pt). x, y = on screen, r = degrees, w = across its bone, h = along it. With everything that hangs on it: the bone (rig.mx / my, rig.r / f, rig.bs)
export interface PartXf { x: number; y: number; r: number; w: number; h: number }
export const PT_KEYS = ["x", "y", "r", "w", "h"] as const;
const PT0: PartXf = { x: 0, y: 0, r: 0, w: 1, h: 1 };
export function partXf(rig: Rig, part: Id): PartXf | null { const t = rig.pt; if (!t) return null; const v = (k: keyof PartXf) => t[part + "." + k] ?? PT0[k], q = { x: v("x"), y: v("y"), r: v("r"), w: v("w"), h: v("h") }; return q.x || q.y || q.r || q.w !== 1 || q.h !== 1 ? q : null; }
export const outerOf = (t: PartXf, bm: Aff): Aff => { const a = (t.r * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), x = bm[4], y = bm[5]; return [c, s, -s, c, x - c * x + s * y + t.x, y - s * x - c * y + t.y]; };
export const withXf = (r: Rig, part: Id, t: Partial<PartXf>): Rig => ({ ...r, pt: { ...(r.pt ?? {}), ...Object.fromEntries(Object.entries(t).map(([k, v]) => [part + "." + k, Math.round(v! * 1e4) / 1e4])) } });
export function rigKeyProps(r: Rig, n?: SceneNode): string[] {
  const out: string[] = [], camView = !!r.stage?.on && r.stage.face !== false;
  if (!camView) out.push("rig.view");
  out.push("rig.pitch");      // V4: up / down
  if (r.h360) out.push("rig.hx", "rig.hy");      // F2: the head's own turn (360 Head Creator)
  if (r.fx) for (const f of FEATS) for (const e of Object.keys(r.fx.exp[f] ?? {})) out.push(propOf(f, e));      // F3: the facial expressions' strengths
  for (const k of Object.keys(r.fk ?? {})) out.push("rig." + k);
  for (const k of Object.keys(r.pa ?? {})) out.push("rig.a." + k); for (const k of Object.keys(r.pt ?? {})) out.push("rig.t." + k); for (const k of Object.keys(r.bs ?? {})) out.push("rig.bs." + k); for (const k of Object.keys(r.ls ?? {})) out.push("rig.ls." + k); for (const k of Object.keys(r.mv ?? {})) out.push("rig.mx." + k, "rig.my." + k);      // Phase 0.5 part moves keyed in Animate
  if (r.fx) out.push("rig.lip");      // F5: the Lips track (mouth shape, hold keys)      // F4: per-frame face Transform / Deform keys
  out.push("rig.root.x", "rig.root.y");
  if (r.stage?.on) out.push("rig.stage.x", "rig.stage.z", "rig.stage.h", "rig.stage.height");
  for (const b of r.bones) { out.push("rig.r." + b.id, "rig.z." + b.id, "rig.v." + b.id); if (twoAngles(r)) out.push("rig.f." + b.id); }
  if (n && n.kind === "group") for (const c of n.children) out.push("rig.s." + c, "rig.p." + c, "rig.x." + c); for (const p of r.parts) if (p.holds) out.push("rig.it." + p.node); for (const k of Object.keys(r.hose ?? {})) out.push("rig.hose." + k); for (const k of Object.keys(r.el ?? {})) out.push("rig.el." + k);
  for (const b of r.bones) if (b.role === "foot" && twoAngles(r)) { out.push("rig.fy." + b.id, "rig.fd." + b.id); if (r.fq?.[b.id] !== undefined) out.push("rig.fq." + b.id); }      // 👟
  for (const p of r.parts) if (r.bones.find((b) => b.id === p.bone)?.role === "hand") { out.push("rig.hf." + p.node); if (r.bh?.[p.node]) for (const k of FC_KEYS) out.push(`rig.fc.${p.node}.${k}`); }      // 3D-7 Hands Facing; 3D-5 a bone hand's fingers
  return out;
}
export function getRigProp(n: SceneNode, p: string): number | undefined {
  const r = rigOf(n); if (!r) return undefined;
  if (p === "rig.view") return r.view;
  if (p === "rig.pitch") return r.pitch ?? 0;
  if (p === "rig.hx" || p === "rig.hy") return r[p === "rig.hx" ? "hx" : "hy"] ?? 0;
  if (p.startsWith("rig.e.")) return r.fv?.[p.slice(6)] ?? 0;
  if (p.startsWith("rig.k.") || p.startsWith("rig.d.")) return r.fk?.[p.slice(4)] ?? 0;
  if (p === "rig.lip") return r.lip ?? 0;
  if (p === "rig.m3cam") return r.m3cam ?? 0;      // V5.1: the 3D camera angle (3D Motion)
  if (p.startsWith("rig.stage.")) { const v = (r.stage as unknown as Record<string, number> | undefined)?.[p.slice(10)]; return typeof v === "number" ? v : undefined; }
  if (p === "rig.root.x" || p === "rig.root.y" || p === "rig.root.z") return r.root?.[p.slice(9) as "x" | "y" | "z"] ?? 0;
  if (p === "rig.fh") return r.fh ?? 0;
  if (p.startsWith("rig.a.")) { const k = p.slice(6); return r.pa?.[k] ?? PA0[k.slice(k.lastIndexOf(".") + 1)] ?? 0; }
  if (p.startsWith("rig.t.")) { const k = p.slice(6); return r.pt?.[k] ?? PT0[k.slice(k.lastIndexOf(".") + 1) as keyof PartXf] ?? 0; }
  if (p.startsWith("rig.bs.")) return r.bs?.[p.slice(7)] ?? 1;
  if (p.startsWith("rig.it.")) return r.it?.[p.slice(7)] ?? 0; if (p.startsWith("rig.hose.")) return r.hose?.[p.slice(9)] ?? 0; if (p.startsWith("rig.el.")) return r.el?.[p.slice(7)] ?? 0;      // 🎒 which place an item is at (-1 = away); how much of a rubber hose a limb is
  if (p.startsWith("rig.hf.")) return r.hf?.[p.slice(7)] ?? 0;
  if (p.startsWith("rig.fc.")) { const k = p.slice(7), f = k.slice(k.lastIndexOf(".") + 1) as keyof CurlVals; return r.fc?.[k] ?? (BH_REST0[f] ?? 0) * 100; }      // 3D-5 a bone hand's finger curl (0..100)      // 3D-7 Hands Facing      // 3D-6 Flip Hip
  if (p.startsWith("rig.mx.") || p.startsWith("rig.my.")) return r.mv?.[p.slice(7)]?.[p[5] === "x" ? 0 : 1] ?? 0;      // 3D-6 E: a bone's own move
  if (p.startsWith("rig.fq.")) return r.fq?.[p.slice(7)]; if (p.startsWith("rig.fy.")) return r.fy?.[p.slice(7)] ?? 0; if (p.startsWith("rig.fd.")) return r.fd?.[p.slice(7)] ?? 0;      // 👟 a foot turned in 3D
  if (p.startsWith("rig.sk.")) return r.sk?.[p.slice(7)] ?? (r.spr?.[p.slice(7)] ? 1 : 0);      // 🌀 how strong a bone's spring is
  if (p.startsWith("rig.ls.")) return r.ls?.[p.slice(7)] ?? 1;      // 3D-6 a bone's length factor
  if (p.startsWith("rig.pin.")) { const [e, c] = p.slice(8).split("."), q = r.pinv?.[e] ?? r.pins?.[e]; return q ? (q as unknown as Record<string, number>)[c] ?? 0 : undefined; }      // 3D-6 a lock's point
  const k = RK[p.slice(4, 5)]; if (!k || p[5] !== ".") return undefined;
  return (r[k] as Record<string, number> | undefined)?.[p.slice(6)] ?? 0;
}
export function setRigProp(n: SceneNode, p: string, v: number): SceneNode {
  const r = rigOf(n); if (!r || typeof v !== "number") return n;
  let nr = r;
  if (p === "rig.view") nr = { ...r, view: v };
  else if (p === "rig.pitch") nr = { ...r, pitch: v };
  else if (p === "rig.hx") nr = { ...r, hx: v };
  else if (p.startsWith("rig.a.")) nr = { ...r, pa: { ...(r.pa ?? {}), [p.slice(6)]: v } };
  else if (p.startsWith("rig.t.")) nr = { ...r, pt: { ...(r.pt ?? {}), [p.slice(6)]: v } };
  else if (p.startsWith("rig.bs.")) nr = { ...r, bs: { ...(r.bs ?? {}), [p.slice(7)]: Math.max(0.05, v) } };
  else if (p.startsWith("rig.it.")) nr = { ...r, it: { ...(r.it ?? {}), [p.slice(7)]: Math.round(v) } };
  else if (p.startsWith("rig.hose.")) nr = { ...r, hose: { ...(r.hose ?? {}), [p.slice(9)]: Math.max(0, Math.min(1, v)) } };
  else if (p.startsWith("rig.el.")) nr = { ...r, el: { ...(r.el ?? {}), [p.slice(7)]: Math.max(0, Math.min(2, v)) } };
  else if (p === "rig.hy") nr = { ...r, hy: v };
  else if (p.startsWith("rig.e.")) nr = { ...r, fv: { ...(r.fv ?? {}), [p.slice(6)]: v } };
  else if (p.startsWith("rig.k.") || p.startsWith("rig.d.")) nr = { ...r, fk: { ...(r.fk ?? {}), [p.slice(4)]: v } };
  else if (p === "rig.lip") nr = { ...r, lip: v };
  else if (p === "rig.m3cam") nr = { ...r, m3cam: v };
  else if (p.startsWith("rig.hf.")) nr = { ...r, hf: { ...(r.hf ?? {}), [p.slice(7)]: Math.max(0, Math.min(7, Math.round(v))) } };      // 3D-7 Hands Facing
  else if (p.startsWith("rig.fc.")) { const jnt = /\.[123]$/.test(p); nr = { ...r, fc: { ...(r.fc ?? {}), [p.slice(7)]: Math.max(jnt ? -100 : 0, Math.min(100, v)) } }; }      // 3D-5 (a joint offset: -100..100)
  else if (p.startsWith("rig.stage.")) { if (r.stage) nr = { ...r, stage: { ...r.stage, [p.slice(10)]: v } }; }
  else if (p === "rig.root.x" || p === "rig.root.y" || p === "rig.root.z") nr = { ...r, root: { x: 0, y: 0, ...(r.root ?? {}), [p.slice(9)]: v } };
  else if (p === "rig.fh") nr = { ...r, fh: v >= 0.5 ? 1 : 0 };
  else if (p.startsWith("rig.mx.") || p.startsWith("rig.my.")) { const id = p.slice(7), o = r.mv?.[id] ?? [0, 0]; nr = { ...r, mv: { ...(r.mv ?? {}), [id]: p[5] === "x" ? [v, o[1]] : [o[0], v] } }; }
  else if (/^rig\.f[qyd]\./.test(p)) { const k = p.slice(4, 6) as "fq" | "fy" | "fd"; nr = { ...r, [k]: { ...(r[k] ?? {}), [p.slice(7)]: v } }; }
  else if (p.startsWith("rig.sk.")) nr = { ...r, sk: { ...(r.sk ?? {}), [p.slice(7)]: Math.max(0, Math.min(2, v)) } };
  else if (p.startsWith("rig.ls.")) nr = { ...r, ls: { ...(r.ls ?? {}), [p.slice(7)]: Math.max(0.2, v) } };
  else if (p.startsWith("rig.pin.")) { const [e, c] = p.slice(8).split("."), q = { x: 0, y: 0, ...(r.pinv?.[e] ?? r.pins?.[e] ?? {}), [c]: v }; nr = { ...r, pinv: { ...(r.pinv ?? {}), [e]: q }, ...(r.pins?.[e] ? { pins: { ...r.pins, [e]: q } } : {}) }; }
  else { const k = RK[p.slice(4, 5)]; if (k && p[5] === ".") nr = { ...r, [k]: { ...((r[k] as Record<string, number> | undefined) ?? {}), [p.slice(6)]: v } }; }
  return nr === r ? n : { ...n, extra: { ...(n.extra as object), rig: nr } as never };
}
// 3D-6 a lock where the hand / foot is now, with its angle on screen (Keep End Effector Angle)
export function lockPoint(rig: Rig, endId: string): Pin | null {
  const p = pinPoint(rig, endId); if (!p) return null; const vr = viewRig(rig), tw = vr !== rig, id = tw ? counterparts(rig).get(endId) ?? endId : endId, a = viewSide(rig.view).a, m = poseBones(withPins(vr, a), a).get(id);
  return m ? { ...p, r: tw ? 180 - boneAngle(m) : boneAngle(m) } : p;
}
// 3D-6 the locks as one keyable value: the locked hands / feet ("ftL,ftR"); a lock keeps its keyed point (rig.pin.*), else where it is now
export const getRigLock = (n: SceneNode): string | undefined => { const r = rigOf(n); return r ? Object.keys(r.pins ?? {}).sort().join(",") : undefined; };
// 3D-8 Layer Editor: layer keys ("rig.lay", a hold key) = moves applied in turn on the auto draw order. Each entry: parts (moved together,
// keeping their own order) | top / bottom / above=<part> / below=<part>, entries joined by ";" (e.g. "armL+handL|bottom;armR+handR|above=armL")
export interface LayEntry { ids: Id[]; op: string }
export const parseLay = (v: string | undefined): LayEntry[] => (v ?? "").split(";").filter(Boolean).map((e) => { const [a, op] = e.split("|"); return { ids: (a ?? "").split("+").filter(Boolean), op: op ?? "" }; }).filter((e) => e.ids.length && e.op);
export const fmtLay = (L: LayEntry[]): string => L.map((e) => e.ids.join("+") + "|" + e.op).join(";");
// 3D-A finish (owner's choice 12a): at the side views (45..135 deg, and the mirrored 225..315) an arm whose UPPER arm points above the
// shoulder (arms up, a raised hand) is drawn just behind the head, with its forearm and hand, so it never covers the face. Arms below
// the shoulder (a wave with the elbow down, a reach) are not touched; a layer key (3D-8) still wins (applied after this)
export function raisedArms(rig: Rig, M: Map<string, Aff>, a: number, kids: Id[]): Id[] {
  if (a < 40 || a > 140) return kids;
  const head = rig.bones.find((b) => b.role === "head"); if (!head) return kids;
  const headParts = new Set(rig.parts.filter((p) => p.bone === head.id).map((p) => p.node)); let out = kids;
  for (const ua of rig.bones.filter((b) => b.role === "upperArm")) {
    const m = M.get(ua.id); if (!m) continue; const len = restAt(ua, a).len, tip = boneTip(m, len);
    if (!(tip[1] < m[5] - 0.35 * len * Math.hypot(m[0], m[1]))) continue;      // the elbow well above the shoulder
    const chain = new Set<string>([ua.id]); let grew = true; while (grew) { grew = false; for (const b of rig.bones) if (b.parent && chain.has(b.parent) && !chain.has(b.id)) { chain.add(b.id); grew = true; } }
    const arm = new Set(rig.parts.filter((p) => chain.has(p.bone)).map((p) => p.node)), hi = out.findIndex((k) => headParts.has(k));
    if (hi < 0 || !out.some((k, i) => arm.has(k) && i > hi)) continue;      // already behind the head
    const moving = out.filter((k) => arm.has(k)), rest = out.filter((k) => !arm.has(k)), at = rest.findIndex((k) => headParts.has(k));
    out = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
  }
  return out;
}
// a hand at the face (a phone, a face-palm, tears, a cup): seen from the front half it is nearer than the head, so its arm lies over the face -
// unless the arm is up over the shoulder (raisedArms) or on the far side / behind
export function handsAtFace(rig: Rig, M: Map<string, Aff>, a: number, kids: Id[]): Id[] {
  if (a > 100) return kids; const head = rig.bones.find((b) => b.role === "head"), hm = head && M.get(head.id); if (!head || !hm) return kids;
  const hl = restAt(head, a).len * Math.hypot(hm[0], hm[1]), hd = boneTip(hm, restAt(head, a).len), ux = (hd[0] - hm[4]) / (hl || 1), uy = (hd[1] - hm[5]) / (hl || 1), headParts = new Set(rig.parts.filter((p) => p.bone === head.id).map((p) => p.node)), ca = Math.cos((a * Math.PI) / 180), sa = Math.sin((a * Math.PI) / 180); let out = kids;
  for (const ha of rig.bones.filter((b) => b.role === "hand")) {
    const fa = rig.bones.find((b) => b.id === ha.parent), ua = fa && rig.bones.find((b) => b.id === fa.parent), m = M.get(ha.id), um = ua && M.get(ua.id); if (!fa || !ua || !m || !um) continue;
    const el = boneTip(um, restAt(ua, a).len), tip = boneTip(m, restAt(ha, a).len); if (a >= 40 && el[1] < um[5] - 0.35 * restAt(ua, a).len * Math.hypot(um[0], um[1])) continue;
    if (![[m[4], m[5]], tip].some(([x, y]) => { const u = (x - hm[4]) * ux + (y - hm[5]) * uy, v = Math.abs((x - hm[4]) * uy - (y - hm[5]) * ux); return u > -0.1 * hl && u < 1.05 * hl && v < 0.55 * hl; })) continue;
    if (Math.max(depthZ(rig, fa.id), depthZ(rig, ua.id)) * ca + (ha.side === "R" ? 0.6 : ha.side === "L" ? -0.6 : 0) * sa <= 0.05) continue;
    const chain = new Set([ua.id, fa.id, ha.id]), arm = new Set(rig.parts.filter((p) => chain.has(p.bone)).map((p) => p.node)), hi = Math.max(...out.map((k, i) => (headParts.has(k) ? i : -1))); if (hi < 0 || !out.some((k, i) => arm.has(k) && i < hi)) continue;
    const moving = out.filter((k) => arm.has(k)), rest = out.filter((k) => !arm.has(k)), at = Math.max(...rest.map((k, i) => (headParts.has(k) ? i : -1))) + 1; out = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
  }
  return out;
}
// (owner 2026-12-19, Max / Mia fault: a shin kicked back seen from behind ended at the knee - the foot was drawn under the leg) a foot whose
// shin points toward the camera goes just above its leg part (the parts the views order puts behind the leg stay there otherwise)
// a joint bent so far that the lower bone lies flat on the upper one (a hand at the chin, a thumb up at the chest)
const foldedShut = (u?: Aff, m?: Aff): boolean => !!u && !!m && (m[0] * u[0] + m[1] * u[1]) / ((Math.hypot(m[0], m[1]) * Math.hypot(u[0], u[1])) || 1) < -0.78;
/** 👟 which view of a foot shows (rig.fd): the number is keyed; 0 = by itself */
export const FEET: { v: number; n: string; t: string }[] = [{ v: 0, n: "Auto", t: "By itself: from the front and the back it is turned like the foot in the motion, from the side its own drawing" }, { v: 2, n: "Front", t: "The toes to us" }, { v: 4, n: "Side →", t: "The toes to the right" }, { v: 5, n: "Side ←", t: "The toes to the left" }, { v: 3, n: "Back", t: "The heel to us" }, { v: 6, n: "Toes down", t: "Lifted behind, seen from the front" }, { v: 7, n: "Sole", t: "Lifted behind, seen from the back" }, { v: 1, n: "As drawn", t: "The character's own drawing for this angle" }];
const FORMS = new Map<Id, { key: string; f: FootForm | null }>(), pbDet = (m: Aff) => Math.abs(m[0] * m[3] - m[1] * m[2]), FZ = 38;
/** null = its own drawing; else how it is turned: view (undefined = the body's), yaw, toes down */
export function footShows(rig: Rig, a: number, foot: string, moving: boolean): { view?: number; yaw: number; pitch: number } | null {
  const c = Math.round(rig.fd?.[foot] ?? 0), y = rig.fy?.[foot] ?? 0; if (c === 1) return null; const own = rig.fq?.[foot], e = effView(rig, a).get(foot); if (!e) return null;
  let pitch = own; if (pitch === undefined) { const W = foot3(rig, foot), p = (Math.asin(Math.max(-1, Math.min(1, W[1] / (Math.hypot(W[0], W[1], W[2]) || 1)))) * 180) / Math.PI; pitch = W[2] < -0.2 && p > 0 ? 180 - p : p; pitch = Math.max(-40, Math.min(100, Math.sign(pitch) * Math.max(0, Math.abs(pitch) - 14))); }
  if (c === 8) return { yaw: y, pitch }; if (c >= 2) return { view: 0, yaw: (c === 3 || c === 7 ? 180 : c === 4 ? 90 : c === 5 ? -90 : 0) + y, pitch: c === 6 || c === 7 ? Math.max(68, pitch) : pitch };
  if (Math.abs(y) < 0.5 && ((!moving && Math.abs(own ?? 0) < 0.5) || moving && (e.a > FZ && e.a < 180 - FZ))) return null; return { yaw: y, pitch: e.a < 90 ? Math.max(-14, pitch) : pitch };      // (from the front a heel that lands would show the whole sole)
}
/** where the toes are seen when the foot is drawn in 3D (null = its side drawing: the bone itself says it); rig, a, M = as the view poses them */
export function toeSeen(rig: Rig, a: number, M: Map<string, Aff>, foot: string, moving: boolean): [number, number] | null {
  const w = rig.feet === "drawn" ? null : footShows(rig, a, foot, moving), m = M.get(foot), b = rig.bones.find((q) => q.id === foot), e = effView(rig, a).get(foot); if (!w || !m || !b || !e) return null; const D = Math.PI / 180, v = (w.view ?? (e.mirror ? -e.a : e.a)) * D, y = w.yaw * D, q = w.pitch * D, L = restAt(b, 90).len, f = [Math.sin(y) * Math.cos(q), Math.sin(q), Math.cos(y) * Math.cos(q)], u = [Math.sin(y) * Math.sin(q), -Math.cos(q), Math.cos(y) * Math.sin(q)], P = [0, 1, 2].map((i) => f[i] * L - u[i] * L * 0.35);
  return [m[4] + P[0] * Math.cos(v) + P[2] * Math.sin(v), m[5] + P[1]];
}
/** the foot of a character in each of the FEET views, for the buttons */
export function footPics(s: Scene, char: Id, part: Id): Map<number, SpriteItem[]> | null {
  const r = rigOf(s.nodes[char]), p = r?.parts.find((q) => q.node === part), b = r?.bones.find((q) => q.id === p?.bone); if (!r || !p || b?.role !== "foot" || !b.parent || !twoAngles(r)) return null; const F = footForm(sideShapes((id) => s.nodes[id], part, partBind(r, p))); if (!F) return null; const out = new Map<number, SpriteItem[]>(), len = (F.toe - F.heel) * 1.5;
  for (const { v } of FEET) { if (v < 2) continue; const back = v === 3 || v === 7, dn = v === 6 || v === 7; out.set(v, drawFoot(F, { ankle: [0, 0], knee: [0, dn ? -len * 0.3 : -len], shin: len, view: 0, yaw: back ? 180 : v === 4 ? 90 : v === 5 ? -90 : 0, pitch: dn ? 68 : 0, roll: 0, k: 1, out: 0 }, [1, 0, 0, 1, 0, 0])); } return out;
}
/** where the toes point in the body's own space (x = to the right seen from the front, y = down, z = its front) */
function foot3(rig: Rig, id: string): [number, number, number] { const by = new Map(rig.bones.map((b) => [b.id, b])), w = (b: Bone): M3 => { const P = b.parent ? by.get(b.parent) : undefined; return P ? next3(w(P), rig, b) : rootPitch(rig); }, W = w(by.get(id)!); return [W[2], W[5], W[8]]; }
export function feetOver(rig: Rig, a: number, kids: Id[], M?: Map<string, Aff>, moving = false): Id[] {
  const F = boneFacing(rig, a); let out = kids;
  for (const ft of rig.bones.filter((b) => b.role === "foot" || b.role === "hand")) {      // (a fist coming at you in a run / a punch: over its own sleeve, not behind it)
    const sh = rig.bones.find((b) => b.id === ft.parent); if (!sh) continue; const tow = F.get(sh.id)?.tow ?? 0;      // 👟 a foot in 3D is always over the end of its own leg
    if (tow < 0.3 && !(moving && ft.role === "foot" && footShows(rig, a, ft.id, true)) && !(ft.role === "hand" && tow > -0.25 && sh.parent && foldedShut(M?.get(sh.parent), M?.get(sh.id)))) continue;
    const feet = rig.parts.filter((p) => p.bone === ft.id).map((p) => p.node), legs = rig.parts.filter((p) => p.bone === sh.id || p.bone === sh.parent || p.skin?.bones.includes(sh.id)).map((p) => p.node);
    const li = Math.max(...legs.map((q) => out.indexOf(q))); if (li < 0) continue;
    const move = feet.filter((q) => { const i = out.indexOf(q); return i >= 0 && i < li; }); if (!move.length) continue;
    const rest = out.filter((q) => !move.includes(q)), at = rest.indexOf(out[li]) + 1; out = [...rest.slice(0, at), ...move, ...rest.slice(at)];
  }
  return out;
}
export function applyLay(kids: Id[], v: string): Id[] {
  let out = [...kids];
  for (const e of parseLay(v)) {
    const g = out.filter((k) => e.ids.includes(k)); if (!g.length) continue; const rest = out.filter((k) => !e.ids.includes(k));
    let at = -1; if (e.op === "top") at = rest.length; else if (e.op === "bottom") at = 0;
    else if (e.op.startsWith("above=")) { const i = rest.indexOf(e.op.slice(6)); if (i >= 0) at = i + 1; } else if (e.op.startsWith("below=")) { const i = rest.indexOf(e.op.slice(6)); if (i >= 0) at = i; }
    if (at >= 0) out = [...rest.slice(0, at), ...g, ...rest.slice(at)];
  }
  return out;
}
export function setRigLock(n: SceneNode, v: string): SceneNode {
  const r = rigOf(n); if (!r) return n; const want = v.split(",").filter((e) => r.bones.some((b) => b.id === e)); if (want.join(",") === getRigLock(n)) return n;
  const pins: Record<string, Pin> = {}; for (const e of want) { const q = r.pinv?.[e] ?? r.pins?.[e] ?? lockPoint(r, e); if (q) pins[e] = q; }
  return { ...n, extra: { ...(n.extra as object), rig: { ...r, pins: Object.keys(pins).length ? pins : undefined } } as never };
}
// 3D-6 Flip Hip: the character drawn mirrored (its view turned to the other side: 45 <-> -45, 90 <-> -90)
export const drawnRig = (r: Rig): Rig => (r.fh ? { ...r, view: -r.view } : r);
// ---- binding ----
// bind a part to a bone where it is now (its current matrix in the bone's frame at the current view)
export function bindPart(s: Scene, charId: Id, partId: Id, boneId: string): Scene {
  const ch = s.nodes[charId], r = rigOf(ch), n = s.nodes[partId]; if (!ch || !r || !n) return s;
  const { a, mirror } = viewSide(r.view), vr = viewRig(r), bm = poseBones(withPins(vr, a), a).get(boneId); if (!bm) return s;      // parts follow the view's rig (applyRigs)
  let pm: Aff = [Math.cos((n.t.rot * Math.PI) / 180) * n.t.sx, Math.sin((n.t.rot * Math.PI) / 180) * n.t.sx, -Math.sin((n.t.rot * Math.PI) / 180) * n.t.sy, Math.cos((n.t.rot * Math.PI) / 180) * n.t.sy, n.t.x, n.t.y];
  if (mirror) pm = affMul(FLIP, pm);
  const old = r.parts.find((q) => q.node === partId), bind = affMul(affInv(bm), pm), parts = [...r.parts.filter((q) => q.node !== partId), { ...(old ?? {}), node: partId, bone: boneId, bind, fit: undefined }];      // attached where it is now: an old fit is in the new binding      // a bending part keeps bending (B1)
  return setRig(s, charId, (q) => ({ ...q, parts }));
}
// automatic binding of every part: name hints first (head, arm_l, shin...), else the nearest bone segment to the part's centre
const HINTS: [RegExp, Role | Role[]][] = [[/head|face|skull|hat|hair/i, "head"], [/neck/i, "neck"], [/chest|torso|body|shirt/i, ["chest", "spine"]], [/hip|pelvis|waist|belly/i, "root"],
  [/fore.?arm|lower.?arm/i, "forearm"], [/upper.?arm|arm/i, "upperArm"], [/hand|fist|palm/i, "hand"], [/shin|calf|lower.?leg/i, "shin"], [/thigh|upper.?leg|leg/i, "thigh"],
  [/foot|shoe|boot/i, "foot"], [/tail/i, "tail"], [/wing/i, "wing"], [/ear/i, "ear"], [/antenna/i, "antenna"], [/jaw|mouth/i, "jaw"]];
export const nameHint = (nm: string) => HINTS.some(([re]) => re.test(nm));      // the name says which bone (B1 binding check)
export const sideOfName = (nm: string): Side | null => (/(^|[\s_.-])(l|left)([\s_.-]|$)/i.test(nm) ? "L" : /(^|[\s_.-])(r|right)([\s_.-]|$)/i.test(nm) ? "R" : null);
// swap = the name's L / R are the PICTURE's sides (charImport.namesByPicture): arm_L on the picture's left is the character's RIGHT arm
export function autoBindPart(rig: Rig, name: string, cx: number, cy: number, swap = false): string | null {
  const M = poseBones(rig, viewSide(rig.view).a), segD = (b: Bone) => { const m = M.get(b.id)!, L = restAt(b, viewSide(rig.view).a).len, [x1, y1] = boneTip(m, L), x0 = m[4], y0 = m[5], vx = x1 - x0, vy = y1 - y0, u = Math.max(0, Math.min(1, ((cx - x0) * vx + (cy - y0) * vy) / Math.max(1e-9, vx * vx + vy * vy))); return Math.hypot(cx - (x0 + vx * u), cy - (y0 + vy * u)); };
  const hint = HINTS.find(([re]) => re.test(name))?.[1], s0 = sideOfName(name), side = s0 && swap ? (s0 === "L" ? "R" : "L") : s0;
  let pool = rig.bones; if (hint) { const hs = ([] as Role[]).concat(hint), q = pool.filter((b) => hs.includes(b.role) && (!side || b.side === side)); if (q.length) pool = q; }
  let best: Bone | null = null, bd = Infinity; for (const b of pool) { const d = segD(b); if (d < bd) { bd = d; best = b; } }
  return best?.id ?? null;
}

// ---- templates ----
// a chain of bones: each starts where the previous ends. start / angles per slot (angles: one per bone), lengths as part of the height H
type P2 = [number, number];
function chain(out: Bone[], H: number, ids: string[], names: string[], roles: Role[], side: Side, parent: string | null, start: Partial<Record<Slot, P2>>, angs: Partial<Record<Slot, number[]>>, lens: number[]) {
  ids.forEach((id, i) => {
    const rest: Bone["rest"] = {};
    for (const sl of SLOTS) {
      const st = start[sl], an = angs[sl]; if (!st || !an) continue;
      let x = st[0] * H, y = st[1] * H;
      for (let k = 0; k < i; k++) { const r = (an[k] * Math.PI) / 180; x += Math.cos(r) * lens[k] * H; y += Math.sin(r) * lens[k] * H; }
      rest[sl] = { x, y, ang: an[i], len: lens[i] * H };
    }
    out.push({ id, name: names[i], parent: i ? ids[i - 1] : parent, role: roles[i], side, rest });
  });
}
const all = <V>(v: V): Partial<Record<Slot, V>> => Object.fromEntries(SLOTS.map((q) => [q, v])) as never;
const per = <V>(f: V, q: V, s: V, qb: V, b: V): Partial<Record<Slot, V>> => ({ 0: f, 45: q, 90: s, 135: qb, 180: b });
// a person, feet at y = 0, height H (up = -y). Per view the joints move: shoulders / hips apart from the front, stacked from the side,
// right and left change sides from the back. R = the character's right: screen left from the front, the NEAR side from the side
// (facing screen right), screen right from the back
export function bipedBones(H = 300): Bone[] {
  const b: Bone[] = [];
  chain(b, H, ["hips", "chest", "neck", "head"], ["Hips", "Chest", "Neck", "Head"], ["root", "spine", "neck", "head"], "C", null, all<P2>([0, -0.5]), all([-90, -90, -90, -90]), [0.07, 0.16, 0.05, 0.22]);      // hips short, chest up to the shoulders, neck, head
  b[0].rest = Object.fromEntries(SLOTS.map((q) => [q, { ...b[0].rest[q]!, x: q === 90 ? 0.01 * H : 0 }])) as never;
  for (const [side, k] of [["R", -1], ["L", 1]] as const) {
    const sx = per(0.16 * k, side === "R" ? -0.09 : 0.13, side === "R" ? 0.015 : -0.015, side === "R" ? 0.13 : -0.09, -0.16 * k);
    const ax = per(90 - 10 * k, 90 - 5 * k, 90, 90 + 5 * k, 90 + 10 * k);      // the arms lean out: right arm on screen left from the front, screen right from 3/4 back on
    chain(b, H, [`ua${side}`, `fa${side}`, `ha${side}`], [`Upper arm ${side}`, `Forearm ${side}`, `Hand ${side}`], ["upperArm", "forearm", "hand"], side, "chest",
      Object.fromEntries(SLOTS.map((q) => [q, [sx[q]!, -0.73] as P2])) as never, Object.fromEntries(SLOTS.map((q) => [q, [ax[q]!, ax[q]!, ax[q]!]])) as never, [0.16, 0.15, 0.04]);
    const hx = per(0.07 * k, side === "R" ? -0.03 : 0.06, side === "R" ? 0.01 : -0.01, side === "R" ? 0.06 : -0.03, -0.07 * k);
    chain(b, H, [`th${side}`, `sh${side}`, `ft${side}`], [`Thigh ${side}`, `Shin ${side}`, `Foot ${side}`], ["thigh", "shin", "foot"], side, "hips",
      Object.fromEntries(SLOTS.map((q) => [q, [hx[q]!, -0.5] as P2])) as never, all([90, 90, 0]), [0.25, 0.25, 0.04]);      // the foot bone points forward; its drawing per view does the rest
  }
  for (const x of b) if (x.role === "forearm") { x.fwMin = -5; x.fwMax = 150; }      // elbows / knees bend one way (forward / back; side to side stays free)
  for (const x of b) if (x.role === "shin") { x.fwMin = -150; x.fwMax = 5; }
  return b;
}
// skeleton-only templates for your own art (same rest in every view until you set the views)
export function quadrupedBones(H = 200): Bone[] {
  const b: Bone[] = [];
  chain(b, H, ["hips", "chest"], ["Hips", "Chest"], ["root", "spine"], "C", null, all<P2>([-0.45, -0.6]), all([0, 0]), [0.9, 0.0001]);
  chain(b, H, ["neck", "head"], ["Neck", "Head"], ["neck", "head"], "C", "chest", all<P2>([0.45, -0.62]), all([-50, -10]), [0.25, 0.28]);
  chain(b, H, ["tail"], ["Tail"], ["tail"], "C", "hips", all<P2>([-0.47, -0.62]), all([200]), [0.35]);
  for (const [side, dx] of [["R", 0.03], ["L", -0.03]] as const) {
    chain(b, H, [`fl${side}`, `fs${side}`, `ff${side}`], [`Front leg ${side}`, `Front shin ${side}`, `Front paw ${side}`], ["upperArm", "forearm", "hand"], side, "chest", all<P2>([0.38 + dx, -0.55]), all([90, 90, 0]), [0.27, 0.27, 0.06]);
    chain(b, H, [`hl${side}`, `hs${side}`, `hf${side}`], [`Back leg ${side}`, `Back shin ${side}`, `Back paw ${side}`], ["thigh", "shin", "foot"], side, "hips", all<P2>([-0.4 + dx, -0.55]), all([80, 100, 0]), [0.27, 0.27, 0.06]);
  }
  return b;
}
export function birdBones(H = 120): Bone[] {
  const b: Bone[] = [];
  chain(b, H, ["body", "neck", "head"], ["Body", "Neck", "Head"], ["root", "neck", "head"], "C", null, all<P2>([-0.2, -0.5]), all([-10, -60, 0]), [0.5, 0.2, 0.18]);
  chain(b, H, ["tail"], ["Tail"], ["tail"], "C", "body", all<P2>([-0.2, -0.5]), all([170]), [0.4]);
  for (const side of ["R", "L"] as const) {
    chain(b, H, [`w1${side}`, `w2${side}`], [`Wing ${side}`, `Wing tip ${side}`], ["wing", "wing"], side, "body", all<P2>([0.05, -0.6]), all([-160, -170]), [0.3, 0.3]);
    chain(b, H, [`lg${side}`, `ft${side}`], [`Leg ${side}`, `Foot ${side}`], ["shin", "foot"], side, "body", all<P2>([0, -0.4]), all([90, 0]), [0.35, 0.1]);
  }
  return b;
}
export function insectBones(H = 80): Bone[] {
  const b: Bone[] = [];
  chain(b, H, ["thorax", "head"], ["Thorax", "Head"], ["root", "head"], "C", null, all<P2>([0, -0.5]), all([0, 0]), [0.3, 0.2]);
  chain(b, H, ["abdomen"], ["Abdomen"], ["tail"], "C", "thorax", all<P2>([0, -0.5]), all([180]), [0.5]);
  for (const side of ["R", "L"] as const) {
    chain(b, H, [`an${side}`], [`Antenna ${side}`], ["antenna"], side, "head", all<P2>([0.45, -0.55]), all([-45]), [0.4]);
    chain(b, H, [`wg${side}`], [`Wing ${side}`], ["wing"], side, "thorax", all<P2>([0.1, -0.6]), all([-150]), [0.6]);
    [-0.1, 0.1, 0.25].forEach((x, i) => chain(b, H, [`l${i}${side}`, `k${i}${side}`], [`Leg ${i + 1} ${side}`, `Lower leg ${i + 1} ${side}`], ["thigh", "shin"], side, "thorax", all<P2>([x, -0.45]), all([60 + i * 30, 100]), [0.25, 0.3]));
  }
  return b;
}
export function chainBones(H = 300, n = 6): Bone[] {
  const b: Bone[] = [], ids = Array.from({ length: n }, (_, i) => "c" + i);
  chain(b, H, ids, ids.map((_, i) => "Segment " + (i + 1)), ids.map((_, i) => (i === 0 ? "root" : i === n - 1 ? "head" : "spine")), "C", null, all<P2>([-0.5, -0.1]), all(ids.map(() => 0)), ids.map(() => 1 / n));
  return b;
}
export const TEMPLATES: { id: string; label: string; bones: (H: number) => Bone[] }[] = [
  { id: "biped", label: "Person (biped)", bones: bipedBones }, { id: "quadruped", label: "Animal (4 legs)", bones: quadrupedBones },
  { id: "bird", label: "Bird", bones: birdBones }, { id: "insect", label: "Insect (6 legs)", bones: insectBones }, { id: "chain", label: "Fish / snake (chain)", bones: chainBones },
  { id: "custom", label: "Your own bones (draw them)", bones: (H: number) => { const b: Bone[] = []; chain(b, H, ["root"], ["Root"], ["root"], "C", null, all<P2>([0, 0]), all([-90]), [0.25]); return b; } },
];
// ---- your own bones (Add bones tool): a new bone from a point (character space as posed in view a) to another, child of `parent` ----
export function addBone(r: Rig, parent: string | null, x0: number, y0: number, x1: number, y1: number, a: number): Rig {
  // the drawn points are in the POSED picture: back to the rest layout through the parent (its rest frame x its posed frame inverse)
  let p0: [number, number] = [x0, y0], p1: [number, number] = [x1, y1];
  const P = parent ? r.bones.find((q) => q.id === parent) : undefined;
  if (P) { const M = poseBones(withPins(r, a), a).get(P.id)!, toRest = affMul(restWorld(restAt(P, a)), affInv(M)); const ap = (q: [number, number]): [number, number] => [toRest[0] * q[0] + toRest[2] * q[1] + toRest[4], toRest[1] * q[0] + toRest[3] * q[1] + toRest[5]]; p0 = ap(p0); p1 = ap(p1); }
  const rest = { x: p0[0], y: p0[1], ang: (Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) * 180) / Math.PI, len: Math.max(2, Math.hypot(p1[0] - p0[0], p1[1] - p0[1])) };
  let n = r.bones.length + 1, id = "b" + n; while (r.bones.some((q) => q.id === id)) id = "b" + ++n;
  const b: Bone = { id, name: "Bone " + n, parent, role: "extra", side: "C", rest: Object.fromEntries(SLOTS.map((q) => [q, { ...rest }])) as Bone["rest"] };
  return { ...r, bones: [...r.bones, b] };
}
// remove a bone: its children hang from its parent, its parts go to its parent (the art stays where it is)
export function removeBone(s: Scene, charId: Id, boneId: string): Scene {
  const r = rigOf(s.nodes[charId]); if (!r) return s; const b = r.bones.find((q) => q.id === boneId); if (!b || !b.parent) return s;
  const { a } = viewSide(r.view), M0 = poseBones(withPins(r, a), a);
  const r1: Rig = { ...r, bones: r.bones.filter((q) => q.id !== boneId).map((q) => (q.parent === boneId ? { ...q, parent: b.parent } : q)) };
  const M1 = poseBones(withPins(r1, a), a);
  const parts = r1.parts.map((p) => { const bone = p.bone === boneId ? b.parent! : p.bone, m0 = M0.get(p.bone)!, m1 = M1.get(bone)!; const { fit: _f, ...q } = p; return { ...q, bone, bind: affMul(affInv(m1), affMul(m0, partBind(r, p))) }; });      // a fit is baked in (its bone is gone)
  return setRig(s, charId, () => ({ ...r1, parts }));
}
// the biped's draw order per view (back to front); `ids` maps a part key (bone id) to the part node
// a biped with no order of its own (an imported / attached character - only the stick person had one): its parts in the biped order of
// their bones for this view (the neck with the chest); parts on the same bone keep their order, a part on no bone stays just above the part
// before it
export function autoOrder(rig: Rig, slot: Slot, kids: Id[]): Id[] | undefined {
  if (rig.template !== "biped") return undefined;
  // (owner 2026-12-13 "make the character look fit") from the back, arms hanging at the sides overlap the body's edges as from the front (the
  // front-drawn sleeves over the hoodie): behind it, the back covered their tops and they stuck out from under it, splayed
  const back = ["thR", "shR", "ftR", "thL", "shL", "ftL", "hips", "chest", "head", "face", "uaR", "faR", "haR", "uaL", "faL", "haL"];
  const keys = slot === 180 ? back : bipedOrder((k) => k)[slot] ?? [], bi = new Map(keys.map((k, i) => [k, i])), boneOf = new Map(rig.parts.map((p) => [p.node, p.bone]));
  const rankOf = (b: string | undefined) => (b === undefined ? undefined : bi.get(b === "neck" ? "chest" : b));
  if (!kids.some((k) => rankOf(boneOf.get(k)) !== undefined)) return undefined;
  let last = -1; const r = new Map<Id, number>();
  kids.forEach((k, i) => { const q = rankOf(boneOf.get(k)); const v = q !== undefined ? q : last + 0.5; r.set(k, v + i * 1e-4); if (q !== undefined) last = q; });
  return [...kids].sort((x, y) => r.get(x)! - r.get(y)!);
}
export function bipedOrder(part: (bone: string) => Id | undefined): Partial<Record<Slot, Id[]>> {
  const L = (s: Side) => [`th${s}`, `sh${s}`, `ft${s}`], A = (s: Side) => [`ua${s}`, `fa${s}`, `ha${s}`];
  const keys: Record<Slot, string[]> = {
    0: [...L("L"), ...L("R"), "hips", "chest", "head", "face", ...A("L"), ...A("R")],
    45: [...A("L"), ...L("L"), "hips", "chest", ...L("R"), "head", "face", ...A("R")],
    90: [...A("L"), ...L("L"), "hips", "chest", ...L("R"), "head", "face", ...A("R")],
    135: [...A("L"), ...L("L"), "face", ...L("R"), "hips", "chest", "head", ...A("R")],
    180: ["face", ...A("L"), ...A("R"), ...L("L"), ...L("R"), "hips", "chest", "head"],
  };
  return Object.fromEntries(SLOTS.map((q) => [q, keys[q].map(part).filter((x): x is Id => !!x)])) as never;
}
// ---- smooth binding (core/skin.ts) ----
// the bones a part bends with by default: its own, its parent, and its children (a limb: the next bone down the same side)
export function skinNeighbours(rig: Rig, boneId: string): string[] {
  const b = rig.bones.find((q) => q.id === boneId); if (!b) return [];
  const kids = rig.bones.filter((q) => q.parent === boneId && (b.side === "C" ? q.side === "C" : true)).map((q) => q.id);
  return [...new Set([...(b.parent ? [b.parent] : []), boneId, ...kids])];
}
// V3: change a bending part's bend settings (shape, zones, smoothness, keep thickness, mesh points - core/bend.ts)
export function setPartBend(s: Scene, charId: Id, partId: Id, patch: Partial<Skin>): Scene {
  return setRig(s, charId, (q) => ({ ...q, parts: q.parts.map((x) => (x.node === partId && x.skin ? { ...x, skin: { ...x.skin, ...patch } } : x)) }));
}
// switch a part's smooth binding on (with its neighbour bones, or the given ones) / off (its outline goes back to the drawn one)
export function setPartSkin(s: Scene, charId: Id, partId: Id, on: boolean, soft = 0.5, bones?: string[]): Scene {
  const r = rigOf(s.nodes[charId]); if (!r) return s; const p = r.parts.find((q) => q.node === partId); if (!p) return s;
  let out = s;
  if (!on) {
    const nodes = { ...s.nodes }; unskinPart((id) => nodes[id], (n) => { nodes[n.id] = n; }, partId); out = { ...s, nodes };
  }
  const bl = bones ?? skinNeighbours(r, p.bone), skin = on ? (p.skin ? { ...p.skin, bones: bl, soft } : { bones: bl, soft, ...bendPreset("round", [...new Set([p.bone, ...bl])]) }) : undefined;      // V3: a new bend starts Round; an existing one keeps its settings
  return setRig(out, charId, (q) => ({ ...q, parts: q.parts.map((x) => (x.node === partId ? (skin ? { ...x, skin } : (({ skin: _s, ...rest }) => rest)(x)) : x)) }));
}
