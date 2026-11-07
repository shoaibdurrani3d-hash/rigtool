// Project data model. Plain JSON so projects save/load as .tooner files.
import type { Pose } from "../core/sr";

export type Ease = "linear" | "smooth" | "snappy" | "overshoot" | "bouncy" | "elastic" | "anticipate";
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

export interface CharacterLook {
  lineWidth: number; lineColor: string; headFill: string;
  hose: number;          // 0 sharp joints ... 1 rubber hose
  headScale: number; shoulderWidth: number; hipWidth: number;
  face: boolean; autoBlink: boolean;
}

export interface CharacterLayer {
  id: string; kind: "character"; name: string; visible: boolean;
  charType: string;
  look: CharacterLook;
  x: Key<number>[]; z: Key<number>[]; yaw: Key<number>[];   // world placement (yaw 0 = facing right)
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

export type Layer = CharacterLayer | ImageLayer;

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
}
