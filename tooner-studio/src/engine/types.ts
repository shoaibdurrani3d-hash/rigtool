// Project data model. Plain JSON so projects save/load as .tooner files.
import type { Pose } from "../core/sr";
import type { VPath } from "../vector/geom";
import type { Appearance, Paint, StrokeStyle } from "../vector/stroke";
import type { PaintKey } from "../vector/animate";
import type { PartItem, VecItem } from "../rig/svg";
import type { ShapeSet } from "./handshapes";

export type Ease = "linear" | "smooth" | "snappy" | "overshoot" | "bouncy" | "elastic" | "anticipate" | "hold";
export interface Key<T> { t: number; v: T; ease?: Ease; src?: string }   // src: the expression block a key belongs to (face rigs)

export interface Clip {
  id: string;
  kind: "anim" | "pose";
  ref: string;          // animation id or pose id (custom items carry their data in `data`)
  data?: unknown;       // inline Anim/Pose for custom items
  start: number;        // seconds
  dur: number;          // seconds on the timeline
  speed: number;        // 1 = authored speed
  blend: number;        // seconds of blend from the previous clip
  over?: boolean;       // overlay: plays on top of the base clips at the same time (walk + shiver)
  mix?: "add" | "mix";  // overlay: add its motion to the base (default), or cross-mix towards it
  weight?: number;      // overlay strength (1 = full)
  travel: boolean;      // move forward with the animation's stride
  mirror?: boolean;
  offset?: number;      // in-point: seconds of the source skipped (trimmed from the left)
  fv?: number;          // facing override: 0 = side view … 1 = front (set to match the pose before it)
}

export type PartName = "arms" | "legs" | "body" | "head";
export interface CharacterLook {
  lineWidth: number; lineColor: string; headFill: string;
  hose: number;          // 0 sharp joints ... 1 rubber hose
  headScale: number; shoulderWidth: number; hipWidth: number;
  face: boolean; autoBlink: boolean;
  // Phase 2: Illustrator-style strokes per body part (painted bottom -> top)
  parts?: Record<PartName, StrokeStyle[]>;
  handStyle?: number;    // 0 none, 1 dot, 2 cartoon glove, 3 solid
  footStyle?: number;    // 0 line, 1 oval shoe, 2 sneaker, 3 boot, 4 bare foot, 5 high heel, 6 none
  bodyStyle?: number;    // 0 stick ... 1 bean ... 2 box ... 3 muscular (morphs)
  bodyFill?: string; handFill?: string; shoeColor?: string;
  handPose?: [number, number];   // fixed gesture R/L (-1 = from the pose)
  handSet?: string; footSet?: string;   // custom shape sets imported from SVG
  headPaint?: Paint; headPaintKeys?: PaintKey[];   // gradient / animated head fill
  bodyPaint?: Paint; bodyPaintKeys?: PaintKey[];
}

// idle life (phase 9.5): the character never stands dead still. Breathing, a slow sway and weight shifts
// on top of whatever pose or action plays. 1 = natural, 0 = off.
export interface IdleLife { on: boolean; breath: number; sway: number; legs: number; arms: number; head: number; speed: number }
export interface CharacterLayer {
  id: string; kind: "character"; name: string; visible: boolean;
  turn3d?: boolean;   // 14O: the face turns with the character's facing; off (unset) = stuck to the head
  ambient?: import("./ambient").Ambient;   // 14B: looping motion with no keyframes
  life?: IdleLife;
  noCast?: string[]; noLight?: string[];   // lighting: body parts (armR armL legR legL body head) left out of the shadow / kept unlit
  charType: string;
  look: CharacterLook;
  x: Key<number>[]; z: Key<number>[]; yaw: Key<number>[];   // world placement (yaw 0 = facing right)
  gy?: Key<number>[];            // where the feet are (world y) when it is not the ground line: standing on a 3D set's terrain (11A)
  physics?: PhysicsSettings;     // a body in the physics bake (11B)
  show?: Key<number>[];          // in the scene (1) or not (0) over time: a story's shots bring characters in and out
  anim?: Partial<Record<"x" | "z" | "yaw", boolean>>;       // stopwatch on = keyframed, off = one static value
  tracks?: Record<string, Key<number>[]>;        // per-part animation (offsets on clips, or the pose in keyframe mode)
  trackAnim?: Record<string, boolean>;          // stopwatch per track
  keyMode?: boolean;                            // "Convert to keyframes": tracks are the whole pose
  smart?: boolean;                              // smart transitions (breakdown pose + overlapping timing), default on
  pins?: string[];                              // pinned limbs ("footR", "handL"...) for IK
  locks?: string[];                             // locked joint tracks (e.g. "l1" = right knee)
  limits?: boolean;                             // natural joint limits (default on)
  autoFlex?: boolean;                           // arms flex (bicep) automatically when the elbow bends

  scale: number;
  clips: Clip[];
  transition: { style: Ease; strength: number };
}

export interface ImageLayer {
  id: string; kind: "image"; name: string; visible: boolean;
  src: string;           // data URL (embedded, so projects are self-contained)
  w: number; h: number;  // natural size
  x: number; y: number; z: number; scale: number;
  fit: "cover" | "free";
  depth?: number;        // 14A parallax (fit "cover" only): 0 = fixed sky, 1 = follows the camera like the ground, >1 = foreground; unset = ignores the camera
  ambient?: import("./ambient").Ambient;   // 14B: looping motion with no keyframes (sway, pulse, flicker, twinkle, drift)
  overscan?: number;     // 14A: extra size (1 = none) so a parallax layer has room to move without showing its edge
  plane?: "wall" | "floor"; yaw?: number;   // in the scene: a wall standing on the grid (turned by yaw) or lying flat on the ground
  t0?: number; t1?: number;                 // shown only from t0 to t1 (a story set used by some shots)
}

export interface ShapeLayer {
  id: string; kind: "shape"; name: string; visible: boolean;
  ambient?: import("./ambient").Ambient;   // 14B: looping motion with no keyframes
  paths: VPath[];        // local coordinates around the layer origin
  appearance: Appearance;
  x: number; y: number; z: number; rotation: number; scale: number;
  feature?: import("./faceSwap").ShapeFeature;   // used as a face part (replaces eyes / brows / mouth / nose)
  guide?: boolean;       // a guide (camera path): shown while editing, never in renders
  // 14E vector layers (SVG import). All optional: a shape layer without them is drawn exactly as before.
  looks?: Appearance[];  // one appearance per imported SVG shape (fills / strokes / gradients / dashes)...
  pathLook?: number[];   // ...and which look each path uses (index into looks; paths keep the SVG drawing order)
  opacity?: number;      // 0..1 (default 1)
  depth?: number;        // parallax depth: 1 = like the ground, < 1 farther (sky ~0.1), > 1 foreground; same look at the camera's rest framing
  unlit?: boolean;       // not shaded / tinted by the scene's lights ("No light": emissive)
  litAs?: "auto" | "object" | "backdrop";   // 14F lighting: object = shaded + cast shadow, backdrop = tint only (auto: by size / depth)
  noCast?: boolean;      // 14F: no cast ground shadow
  pathGroup?: number[];  // 14F: which sub-group of the SVG layer each path came from (index into groupNames), for "Split into parts"
  groupNames?: string[];
  lightOne?: boolean;               // 14M: shade the whole shape as one object (a smooth form shade across it, default on) instead of a thin edge band
  bleed?: Record<number, number>;   // 14F overscan: path index -> sides (1 left, 2 top, 4 right, 8 bottom) of a frame-sized backdrop rectangle that grow outward to always cover the camera's view
  tracks?: Record<string, Key<number>[]>;   // keyframes: x y z rot scale opacity depth, and "shape.<key>" morph weights
  trackAnim?: Record<string, boolean>;
  shapeKeys?: { id: string; name: string; paths: VPath[] }[];   // morph targets (same path / point counts as the drawing)
}

// Phase 3: a custom character rigged from imported art (SVG / PSD / PNG).
// Art keeps its own coordinates; joints are pivots in art space; every part
// follows one bone (rigid) or a whole limb (bend).
export interface RigPart {
  id: string; name: string; visible: boolean;
  depth?: number;               // 2.5D: art units toward the viewer (eyes, nose > 0; back hair < 0)
  shapeKeys?: { id: string; name: string; items: PartItem[] }[];   // morph targets (weights: tracks "shape.<part>.<key>")
  bone: string;                 // see BONES in rig/bones.ts
  mode: "rigid" | "bend";
  chain?: string[];             // 14M: bend along these bones (custom skeleton: the torso bends through lower + upper); default = the single-child chain from `bone`
  facing?: "camera" | "flat" | "body";   // 14H: this part overrides the character's "Parts face" (camera = billboard, flat = stay in the character's plane, body = follow its 3D turn)
  noCast?: boolean; noLight?: boolean;   // lighting: leave this part out of the cast shadow / keep it unlit
  thick?: number;              // 14Q: "3D volume": how deep the part is, art units behind its plane (unset = automatic from its size)
  zside?: "front" | "back";     // 14N: limb depth override: always in front of / behind the body (unset = automatic: the far-side arm / leg goes behind the torso when the character is seen from the side)
  items: PartItem[];            // art space
}
// one drawing of the character from one direction (0 front, 45 ¾, 90 side facing
// right, 135 ¾ back, 180 back). Parts are matched to bones by name in every view.
export interface RigArt { width: number; height: number; view: "front" | "side"; angle?: number }
export interface RigView { art: RigArt; parts: RigPart[]; joints: Record<string, [number, number]> }
// a free skeleton for any creature (birds, animals, fish, tails...): bones in art space
export interface SkBone {
  id: string; name: string; parent: string | null;
  head: [number, number]; tail: [number, number];   // rest (art space)
  ik?: number;          // dragging this bone's tip solves IK over this many bones (0 = FK)
  elastic?: number;     // follow-through amount (0..1): lags and wobbles after the parent moves
  stiff?: number;       // wobble speed (Hz)
  wave?: { amp: number; speed: number; lag: number };   // procedural swimming / wagging motion
}
export interface RigLayer {
  ambient?: import("./ambient").Ambient;   // 14B: looping motion with no keyframes
  id: string; kind: "rig"; name: string; visible: boolean;
  turn3d?: boolean;   // 14O: "Turn with facing (3D turn)": the face / paper-doll body turn with the character's yaw. Off (unset) = the face is stuck to the head
  life?: IdleLife;
  volume3d?: boolean;  // 14Q: with cards3d: "3D volume" (volume3d.ts): every part is a slab (front + back surface + side walls) in one z-buffer. Not stored = plain 3D cards / Flat 2D
  cards3d?: boolean;   // 14P: "3D cards": every art part of a skeleton is a real flat card in the 3D scene (cards3d.ts). Not stored = "Flat 2D" (old projects), new rigs = true
  facing?: "camera" | "plane" | "body";   // 14H: "Parts face". Not stored = plane for every rig (14J; before it the human rig defaulted to camera)
  skeleton?: { bones: SkBone[]; library?: boolean; clipOwns?: boolean };   // library: false = a humanoid skeleton does not play the poses / animations   // custom skeleton (replaces the human rig + library poses). clipOwns (14N): while a clip / pose plays, the rig's own rot.<bone> tracks (a shot pack's) are ignored for the bones the library drives
  art: RigArt;                  // the view being edited ("primary"); more views below
  views?: RigView[];
  parts: RigPart[];             // drawn bottom -> top (limbs re-sort when the body turns)
  joints: Record<string, [number, number]>;   // art space pivots
  bend: number;                 // 0 straight limbs ... 1 rubber-hose curve (bend parts)
  depth: "flat" | "3d";
  handSet?: string; footSet?: string;   // swap hand / foot parts for a custom shape set
  spacing?: { arms: number; legs: number };   // extra shoulder / hip spacing (art units)
  handPose?: [number, number];         // flat: limbs move in the picture plane; 3d: the body turns with yaw
  x: Key<number>[]; z: Key<number>[]; yaw: Key<number>[];
  gy?: Key<number>[];            // where the feet are (world y) when not the ground line (11A)
  physics?: PhysicsSettings;
  show?: Key<number>[];          // in the scene (1) or not (0) over time
  anim?: Partial<Record<"x" | "z" | "yaw", boolean>>;
  tracks?: Record<string, Key<number>[]>;        // per-part animation (offsets on clips, or the pose in keyframe mode)
  trackAnim?: Record<string, boolean>;          // stopwatch per track
  keyMode?: boolean;                            // "Convert to keyframes": tracks are the whole pose
  smart?: boolean;                              // smart transitions (breakdown pose + overlapping timing), default on
  pins?: string[];                              // pinned limbs ("footR", "handL"...) for IK
  locks?: string[];                             // locked joint tracks (e.g. "l1" = right knee)
  limits?: boolean;                             // natural joint limits (default on)
  autoFlex?: boolean;                           // arms flex (bicep) automatically when the elbow bends
  scale: number;
  clips: Clip[];
  transition: { style: Ease; strength: number };
}
export type Animated = CharacterLayer | RigLayer;

// sound on the timeline (dialogue, music, effects); exported with the video
export interface AudioLayer {
  id: string; kind: "audio"; name: string; visible: boolean;   // visible = not muted
  src: string;           // data URL (embedded)
  start: number;         // timeline seconds where it begins
  offset: number;        // seconds of the file skipped (trimmed from the left)
  dur: number;           // seconds played
  srcDur: number;        // file length
  volume: number;        // 0..2
  peaks: number[];       // waveform: max level per 1/50 s of the file
}
// an object (PNG / SVG) with keyable position, rotation, scale and opacity; it can
// follow a character's joint (a cup in the hand, a hat on the head)
// ---- physics set up in the editor (11B), like Blender's physics / collision panels; baked into keys
// a zone limits where an effect works on an object: in its front view (u right, v down, 0..1 over its box)
export interface PhysZone {
  id: string; shape: "circle" | "rect" | "path" | "mask";
  x: number; y: number; w: number; h: number;      // circle / rect: centre and size (fractions of the object's box)
  points?: [number, number][];                     // path: a drawn outline (fractions)
  mask?: string;                                   // mask: a layer (shape or picture) whose filled / opaque area is the zone
  strength: number;                                // 0..1
  falloff: number;                                 // soft edge (fraction of the zone's size)
  invert?: boolean;
}
export type PhysModifier =
  | { kind: "breakable"; on: boolean; strength: number; pieces: number; keepSpeed: number; zone?: string }   // strength: m/s it takes; keepSpeed: how much of its speed the hitter keeps going through (0..1)
  | { kind: "bouncy"; on: boolean; rebound: number; squash: number; zone?: string }                         // rebound > 1 throws it back faster (a trampoline)
  | { kind: "soft"; on: boolean; give: number; wobble: number; zone?: string }                             // a little give and spring back, no break
  | { kind: "sticky"; on: boolean; zone?: string }                                                         // whatever hits it stops dead there
  | { kind: "softbody"; on: boolean; stiffness: number; damping: number; mass: number; res: number; zone?: string };   // 12B (Jolt): its top is a cloth sheet pinned at the rim (a trampoline's mat): it gives and throws back
// 12B scene objects placed like Blender's: a collider (an invisible solid) or a force field. Where: x / y / z (y = its
// middle, world px); turn: rx / ry / rot; size: scale. Fields point along their turned +X (wind) or turned up (vortex).
export type HelperSpec =
  | { kind: "collider"; shape: "box" | "sphere" | "plane" | "capsule"; size: [number, number, number]; bounce: number; friction: number; animated?: boolean }   // size in metres
  | { kind: "field"; field: "wind" | "turbulence" | "vortex" | "point" | "drag"; strength: number; radius: number; falloff: number; noise: number; seed: number; t0?: number; t1?: number };   // strength m/s² (drag: per s); radius m (0 = everywhere)
export interface PhysicsSettings {
  body: "off" | "dynamic" | "static" | "animated";   // animated: follows its keys and pushes things (kinematic)
  mass: number; bounce: number; friction: number; drag: number;
  start: "start" | "time" | "contact";              // dynamic: from the start, from a time (t0), or when it first touches something
  t0?: number;
  vel0?: [number, number, number];                  // a push when physics takes over (m/s: right, up, away)
  collider: { shape: "auto" | "box" | "sphere" | "capsule" | "mesh"; size?: [number, number, number]; offset?: [number, number, number]; show?: boolean };   // size in metres (0 = from the object)
  modifiers: PhysModifier[];
  zones?: PhysZone[];
  // characters
  breaks?: boolean;                                 // it breaks breakable things it hits (else it bounces off them)
  land?: "ragdoll" | "feet";                        // a hard landing: goes limp, or lands on its feet
}
export interface BakeOpts { t0: number; t1: number; every: number; tolerance: number; channels: { pos: boolean; rot: boolean; scale: boolean }; reframe?: boolean; solver?: "jolt" | "classic"; substeps?: number }   // reframe: shot cameras follow the baked motion; solver: Jolt (12B) or the built-in one; substeps: physics steps per second
export interface BakeRecord { opts: BakeOpts; at: number; backup: Record<string, unknown>; made: string[]; notes: string[] }
export interface PropLayer {
  id: string; kind: "prop"; name: string; visible: boolean;
  ambient?: import("./ambient").Ambient;   // 14B: looping motion with no keyframes
  items: PartItem[]; w: number; h: number;      // art (centred on w/2, h/2)
  z: number;
  tracks: Record<string, Key<number>[]>;        // free: x, y, z · attached: ox, oy, oz · both: rx, ry, rot (= Z), scale, opacity
  trackAnim?: Record<string, boolean>;
  physics?: PhysicsSettings;
  helper?: HelperSpec;                          // 12B: a scene object with no picture (a collider, a force field): shown only in the editor
  attach?: PropAttach | null;
  parents?: { t: number; to: PropAttach | null }[];   // parent switches (from t on), keyable hand-offs
  billboard?: boolean;                          // always face the camera (default for free objects)
  unlit?: boolean;                              // 14C: drawn exactly as the picture is, not shaded by the scene lights (cut-out pieces)
  sheet?: SheetDef;                             // the art is a sprite sheet: play its frames (animated VFX)
  fx?: import("./particles").ParticleDef;       // a particle effect instead of art
  cloth?: { t0: number; fps: number; frames: number[][]; width: number; color: string; outline: string; taper: number; kind: "strip" | "cape" };   // simulated cloth (10E): the chain's points (x, y, z…) per frame
  clip?: [number, number][];                   // only this polygon of the art is drawn (in art px): a shard of a broken picture
  fxMode?: "lock" | "trail";                   // lock: the particles move rigidly with the object (position, turn); trail: each particle keeps its own motion from where it was born (fire trailing behind a fireball)
  model?: { src: string; size: number; anchor?: { x: number; z: number; y?: number }; env?: boolean; clear?: number; occlude?: boolean; piece?: { n: number; seed: number; i: number } };   // clear: metres around the camera where the set steps aside (0 = never); occlude: parts nearer the camera than a character cover it (default on)   // a 3D model (glTF / GLB): drawn by three.js through the scene camera; size = its largest side in world px; free: x / y / z is its base (or the anchor: a point in the model's own units, y = the ground there when left out); env = a whole set, drawn behind everything
  blend?: "normal" | "add" | "screen" | "multiply";   // how it mixes with what is behind (add / screen for fire, flashes, black-background clips)
  start?: number;                               // when the effect starts playing (s)
}
export interface SheetDef { cols: number; rows: number; frames: number; fps: number; loop: boolean; hold?: boolean }   // hold: first frame before it starts, last frame after it ends (a wallet that opens and stays open)
// something kept in the library to drop into scenes: an object, an animated sprite sheet / clip, or a particle effect
export interface Asset { id: string; name: string; kind: "object" | "sheet" | "fx" | "audio" | "model"; src?: string; dur?: number; peaks?: number[]; ext?: string; tags?: string; thumb?: string; items?: PartItem[]; w?: number; h?: number; sheet?: SheetDef; blend?: PropLayer["blend"]; fx?: import("./particles").ParticleDef }
// a bone an object follows: where along it (0 = start, 1 = tip), draw order, and
// the hold-still compensation stored when it was attached / switched
export interface PropAttach {
  layer: string; joint: string; at?: number;
  order?: "auto" | "front" | "back" | "between";   // between: in front of the body, behind the arms (held in the hands)
  scaleWith?: boolean;
  keepSize?: boolean;     // held in both hands: keep its own size (do not stretch to the hands' width)
  // what it takes from the bone (11A), like parent constraints in 3D tools: rot "3d" = turns with the bone in 3D (older
  // files), "2d" = stays flat to the camera and turns only with the bone's angle on screen, "none" = position only
  follow?: { rot?: "3d" | "2d" | "none"; scale?: boolean };
  blend?: number;         // a hand-off to this parent eases over this many seconds (no pop)
  comp?: { ox?: number; oy?: number; oz?: number; rx?: number; ry?: number; rz?: number };
}
// ---- face module (port of FaceRigPanel + emotion panel + colour events)
export type FaceSlot = "eyeL" | "eyeR" | "browL" | "browR" | "mouth";
// a feature change: morph to variant v starting at t, over dur frames, with an
// animation style (0 snappy 1 bouncy 2 elastic 3 smooth 4 linear 5 instant 6 ease out
// 7 ease in 8 wobble 9 wave 10 ripple 11 wiggle), amount % and cycles
export interface FaceKey { t: number; v: string; style: number; dur: number; amt: number; cyc: number; ease?: Ease; src?: string }   // src: the expression block it belongs to
export interface FaceExtra {
  id: string; name: string; kind: "pack" | "mark";
  t0: number; t1: number;                  // visible from t0 to t1 (pops in / out)
  x: number; y: number; scale: number; rot: number;   // offset from its smart anchor (face units)
  style?: "line" | "flat" | "sticker"; color?: string; motion?: string; mirror?: boolean;
  src?: string;
}
export interface FaceColorEvent { id: string; kind: string; t: number; dur: number; hold: number; amount: number; src?: string }
// an applied expression / emotion: a block on the timeline that owns its keys, marks and colours
export interface FaceExpr { id: string; name: string; t: number }
export interface FaceLayer {
  id: string; kind: "face"; name: string; visible: boolean;
  char: string;                            // character pack (Man, Woman, Cat...)
  x: number; y: number; z: number; scale: number;
  attach?: { layer: string } | null;       // sits on a character's head (replaces its face)
  autoTurn?: boolean;                      // turn with the character and the camera (default on)
  feat: Record<FaceSlot, FaceKey[]>;
  exprs?: FaceExpr[];
  tracks: Record<string, Key<number>[]>;   // adjustments, pupils, turn, head motion (keyable)
  trackAnim?: Record<string, boolean>;
  keyMode?: boolean;
  idles: { id: string; name: string; t0: number; t1: number; speed: number; amount: number }[];
  actions: { id: string; name: string; t: number; speed: number }[];
  extras: FaceExtra[];
  skin?: Paint; skinKeys?: PaintKey[];     // face colour: solid or gradient, keyable
  colorEvents: FaceColorEvent[];
  colors: Record<string, string>;          // overrides "type:role:fill|stroke"
  opts: { nose: boolean; ears: boolean; mouthLines: boolean; browThick: boolean };
}
// ---- face rig 2.0: your own parts (SVG with a naming scheme) driven by controls
// a sub-part (eye "white", "pupil", "shine", "lid_top"; mouth "inner", "teeth_top"...)
export interface FRSub {
  name: string;
  items: VecItem[];
  keys: Record<string, VecItem[]>;          // shape keys (same order as items), driven by the control of that name
  visible?: boolean;
  fill?: string; stroke?: string; width?: number;   // colour / line overrides
  opacity?: number;
}
export type FRRole = "head" | "ear" | "eye" | "brow" | "nose" | "cheek" | "mouth" | "hair_front" | "hair_back" | "acc";
export interface FRPart {
  id: string; role: FRRole; side: "L" | "R" | ""; name: string; visible: boolean;
  sub: FRSub[];
  anchor: [number, number];                 // centre of the drawing (face units: head centre 0,0, radius 100)
  dx: number; dy: number; scale: number; rot: number;   // your adjustments
  depth: number;                            // how far it stands off the head surface (nose, ears)
  opacity?: number;
  mirrored?: boolean;                       // made from the other side's drawing
}
export interface FaceRigLayer {
  id: string; kind: "facerig"; name: string; visible: boolean;
  set: string;                              // starter set / file it came from
  x: number; y: number; z: number; scale: number;
  attach?: { layer: string } | null;
  parts: FRPart[];
  sphere: { on: boolean; flat: number };    // head turn on a sphere (flat 0 = card .. 1 = full sphere)
  autoTurn?: boolean;                       // follow the character's facing and the camera
  tracks: Record<string, Key<number>[]>;    // controls (mouth.open, eyeL.blink, head.turn...)
  trackAnim?: Record<string, boolean>;
  exprs?: FaceExpr[];
  extras: FaceExtra[];
  colorEvents: FaceColorEvent[];
  skin?: Paint; skinKeys?: PaintKey[];
}
// ---- face kit (phase 7): your few-point strokes and shapes, poses from an SVG sheet,
// lids clipped inside the eyeball, path keyframes like After Effects
export type FKPt = [number, number];
export interface FKBez { start: FKPt; segs: [FKPt, FKPt, FKPt][]; closed: boolean }
export interface FKStyle { fill: string | null; stroke: string | null; width: number; cap: "round" | "butt" | "square"; join: "round" | "miter" | "bevel"; opacity: number; profile?: "uniform" | "taper" | "start" | "end" | "pinch" | "brush" }   // profile = line weight along the stroke
export interface FKLayerDef {
  id: string; role: string; name: string; visible: boolean;
  clip?: string;                                  // clipped inside this layer of the same part (lids -> eyeball)
  style: FKStyle;
  poses: Record<string, FKBez>;                   // pose name -> drawn path
  quality: number;                                // (older files) 1 = your points ... 5 = resampled
  smooth?: number; rough?: number;                // path look: 0..1 rounder corners; hand-drawn wobble (face units)
  extra?: number;                                 // points added to your drawing (shape unchanged): 0, 1, 2...
  pivot?: FKPt;                                   // hinge for rotation (lids)
  pathKeys?: { t: number; d: number[]; ease?: Ease; pose?: string }[];   // path keyframes (point offsets), tied to the pose they were made on
}
export interface FKMark { on: boolean; curve: number; len: number; dir: "follow" | "fixed" | "flip"; angle: number }
export interface FKPart {
  id: string; kind: "eye" | "brow" | "mouth" | "nose" | "head" | "other"; side: "L" | "R" | ""; name: string; visible: boolean;
  layers: FKLayerDef[]; poses: string[]; rest: string;
  marks?: { L: FKMark; R: FKMark; B: FKMark; width: number };
  blink?: "auto" | "lids" | "eye" | "cornea" | "none";   // what closes when the eye blinks
  lips?: { style: "art" | "line"; width: number; color: string | null };   // mouth: your lips art, or a simple line
}
export interface FKPoseKey { t: number; v: string; ease: Ease; frames: number; src?: string }
export interface FaceKitLayer {
  id: string; kind: "facekit"; name: string; visible: boolean; set: string;
  x: number; y: number; z: number; scale: number; attach?: { layer: string } | null;
  radius: number;                                 // face units -> size on a character's head
  parts: FKPart[];
  poseKeys: Record<string, FKPoseKey[]>;          // part id -> pose keyframes
  tracks: Record<string, Key<number>[]>; trackAnim?: Record<string, boolean>;
  exprs?: FaceExpr[]; extras: FaceExtra[]; colorEvents: FaceColorEvent[];
  blink: { auto: boolean; every: number; random: number; frames: number; double: number; seed: number };
  mouthMap?: Record<string, string>;              // lip sync shape -> mouth pose name
  sphere?: { on: boolean; flat: number; auto: boolean };
  blinks?: { id: string; t: number; frames: number }[];   // keyed blinks: added on top of the lid animation (never rewrite it)   // features slide round the head when it turns (auto = with the character)
  lipTiming?: Record<string, number>;             // frames each mouth shape holds
  plate?: { shape: "round" | "flat"; extrude: number; corner: number; side?: string };
  wobble?: import("./wobble").FaceWobble;        // stretch + settle on every expression change (9.5); warp: tracks fk.face.warp / bulge / taper   // the face layer as a 3D form: sphere, or a flat plate with thickness; corner 1 = circle … 0 = square
}
// a light (phase 8): sun, point light or ambient level; keyable values in tracks (lighting.ts)
export interface LightLayer {
  id: string; kind: "light"; name: string; visible: boolean;
  type: "sun" | "point" | "ambient";
  t0?: number; t1?: number;                       // lit only from t0 until t1 (a shot's own lights)
  color: string; shadow: string;                  // light colour, shadow colour
  style: "cel" | "bands" | "soft";                // hard shadow edge, two steps, or soft
  cast: boolean;                                  // ground shadows (sun)
  tracks: Record<string, Key<number>[]>; trackAnim?: Record<string, boolean>;
}
// captions (Phase 9): cues with word timings, drawn on top of the frame
export interface CaptionLayer { id: string; kind: "caption"; name: string; visible: boolean; cues: import("./captions").CaptionCue[]; style: import("./captions").CaptionStyle }
// 14K: a group of layers. The members point at it with `parent` (the layers stay in the flat list); the group's own
// move / turn / size (about `pivot`, keyable: x y rot scale opacity) carries every vector layer inside it, nested groups included.
export interface GroupLayer {
  id: string; kind: "group"; name: string; visible: boolean;
  x: number; y: number; rotation: number; scale: number; opacity?: number;   // offset from where the group was made (x / y in the camera's rest framing, like a vector layer)
  pivot: [number, number];                                                  // centre of the turn / size, in the same framing
  collapsed?: boolean;                                                      // folded in the Outliner / Timeline
  lightOne?: boolean;                                                       // 14M: light the object layers inside as ONE object (default on): one shade across the whole group, one cast shadow
  tracks?: Record<string, Key<number>[]>; trackAnim?: Record<string, boolean>;
}
// 14K: every layer can sit in a group (parent) and be locked (not pickable in the viewport)
export interface LayerMeta { parent?: string; locked?: boolean }
export type Layer = (GroupLayer | CaptionLayer | CharacterLayer | ImageLayer | ShapeLayer | RigLayer | AudioLayer | PropLayer | FaceLayer | FaceRigLayer | FaceKitLayer | LightLayer) & LayerMeta;

export interface CameraState {
  tx: number; ty: number; tz: number; dist: number; yaw: number; pitch: number; roll: number; fov: number; shake: number; shakeSpeed: number;
  // phase 9.5 (optional in older files): position along the camera path 0..1, lens shift (frame fractions),
  // depth of field: f-stop (0 = off) and focus distance (0 = the target / look-at point)
  along?: number; shiftX?: number; shiftY?: number; fstop?: number; focus?: number;
}
// the camera follows a path drawn with the pen tool. target: it keeps looking at the target point (tx / ty / tz,
// or a character it follows); free: it looks straight ahead (yaw / pitch add a turn), so the path is where the
// frame centre travels. dist = how far in front of the path's plane the camera flies.
export interface CameraPath { layer: string; mode: "target" | "free"; follow?: string | null; bank?: number; t0?: number; t1?: number; blendIn?: number }   // blendIn: seconds to ease from where the camera was (no jump); t0..t1: when it is used (none = always)
export interface Camera { keys: { [K in keyof CameraState]?: Key<number>[] }; base: CameraState; shake: number; paths?: CameraPath[] }

export interface Project {
  app: "tooner-studio"; version: 1;
  name: string; width: number; height: number; fps: number; duration: number;
  background: string;    // canvas colour ("" = transparent on export)
  groundY: number;
  bake?: { opts?: BakeOpts; last?: BakeRecord };     // the physics bake (11B): its settings and what the last one changed
  units?: number;        // pixels per metre (stories: UNITS: 1m = 180px); the world map's grid
  storyEvents?: { t: number; label: string; x?: number; z?: number; kind: string }[];   // what the story's rules / hits did (shown on the world map)
  layers: Layer[];
  camera: Camera;
  customPoses: Pose[];
  shapeSets?: ShapeSet[];
  workArea?: { in: number; out: number };   // B / N: playback loop + export range
  storyGraph?: import("../story/nodes").Graph;   // Phase 10C: the story as nodes (the Story Nodes editor)
  shots?: import("./transitions").Shot[];   // Phase 9: shots (framing, move, transition) baked into the camera keys
  faceExprs?: { name: string; v: Record<string, number> }[];   // expressions you saved (any face rig)
  faceClips?: { name: string; len: number; feat: Record<string, FaceKey[]>; tracks: Record<string, { t: number; v: number; ease?: string }[]>; extras: FaceExtra[] }[];        // custom hand / foot shapes (SVG import)
}
