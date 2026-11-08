// Project data model. Plain JSON so projects save/load as .tooner files.
import type { Pose } from "../core/sr";
import type { VPath } from "../vector/geom";
import type { Appearance, Paint, StrokeStyle } from "../vector/stroke";
import type { PaintKey } from "../vector/animate";
import type { PartItem } from "../rig/svg";
import type { ShapeSet } from "./handshapes";

export type Ease = "linear" | "smooth" | "snappy" | "overshoot" | "bouncy" | "elastic" | "anticipate" | "hold";
export interface Key<T> { t: number; v: T; ease?: Ease }

export interface Clip {
  id: string;
  kind: "anim" | "pose";
  ref: string;          // animation id or pose id (custom items carry their data in `data`)
  data?: unknown;       // inline Anim/Pose for custom items
  start: number;        // seconds
  dur: number;          // seconds on the timeline
  speed: number;        // 1 = authored speed
  blend: number;        // seconds of blend from the previous clip
  travel: boolean;      // move forward with the animation's stride
  mirror?: boolean;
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

export interface CharacterLayer {
  id: string; kind: "character"; name: string; visible: boolean;
  charType: string;
  look: CharacterLook;
  x: Key<number>[]; z: Key<number>[]; yaw: Key<number>[];   // world placement (yaw 0 = facing right)
  anim?: Partial<Record<"x" | "z" | "yaw", boolean>>;       // stopwatch on = keyframed, off = one static value
  tracks?: Record<string, Key<number>[]>;        // per-part animation (offsets on clips, or the pose in keyframe mode)
  trackAnim?: Record<string, boolean>;          // stopwatch per track
  keyMode?: boolean;                            // "Convert to keyframes": tracks are the whole pose
  smart?: boolean;                              // smart transitions (breakdown pose + overlapping timing), default on
  pins?: string[];                              // pinned limbs ("footR", "handL"...) for IK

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
}

export interface ShapeLayer {
  id: string; kind: "shape"; name: string; visible: boolean;
  paths: VPath[];        // local coordinates around the layer origin
  appearance: Appearance;
  x: number; y: number; z: number; rotation: number; scale: number;
}

// Phase 3: a custom character rigged from imported art (SVG / PSD / PNG).
// Art keeps its own coordinates; joints are pivots in art space; every part
// follows one bone (rigid) or a whole limb (bend).
export interface RigPart {
  id: string; name: string; visible: boolean;
  depth?: number;               // 2.5D: art units toward the viewer (eyes, nose > 0; back hair < 0)
  bone: string;                 // see BONES in rig/bones.ts
  mode: "rigid" | "bend";
  items: PartItem[];            // art space
}
// one drawing of the character from one direction (0 front, 45 ¾, 90 side facing
// right, 135 ¾ back, 180 back). Parts are matched to bones by name in every view.
export interface RigArt { width: number; height: number; view: "front" | "side"; angle?: number }
export interface RigView { art: RigArt; parts: RigPart[]; joints: Record<string, [number, number]> }
export interface RigLayer {
  id: string; kind: "rig"; name: string; visible: boolean;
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
  anim?: Partial<Record<"x" | "z" | "yaw", boolean>>;
  tracks?: Record<string, Key<number>[]>;        // per-part animation (offsets on clips, or the pose in keyframe mode)
  trackAnim?: Record<string, boolean>;          // stopwatch per track
  keyMode?: boolean;                            // "Convert to keyframes": tracks are the whole pose
  smart?: boolean;                              // smart transitions (breakdown pose + overlapping timing), default on
  pins?: string[];                              // pinned limbs ("footR", "handL"...) for IK
  scale: number;
  clips: Clip[];
  transition: { style: Ease; strength: number };
}
export type Animated = CharacterLayer | RigLayer;

export type Layer = CharacterLayer | ImageLayer | ShapeLayer | RigLayer;

export interface CameraState { tx: number; ty: number; tz: number; dist: number; yaw: number; pitch: number; roll: number; fov: number }
export interface Camera { keys: { [K in keyof CameraState]?: Key<number>[] }; base: CameraState; shake: number }

export interface Project {
  app: "tooner-studio"; version: 1;
  name: string; width: number; height: number; fps: number; duration: number;
  background: string;    // canvas colour ("" = transparent on export)
  groundY: number;
  layers: Layer[];
  camera: Camera;
  customPoses: Pose[];
  shapeSets?: ShapeSet[];        // custom hand / foot shapes (SVG import)
}
