// Tooner 2 scene graph (file format "tooner2", version 1). Plain JSON, no classes: easy to save, diff, migrate and send to workers.
// Draw order: scene.root (and a group's children) from back (first) to front (last).
export const FORMAT = "tooner2";
export const VERSION = 2;      // 2 (Stage 1): gradients / patterns, bezier paths, blend, glow, scene look + camera

export type Id = string;

export interface Transform { x: number; y: number; rot: number; sx: number; sy: number }      // rot in degrees; geometry is centred on (x, y)

export interface Stop { at: number; color: string }      // at = 0..1
// paint coordinates are in the shape's own (local) units, so a gradient moves / turns / scales with its shape
export type Paint =
  | { type: "solid"; color: string }
  | { type: "linear"; x0: number; y0: number; x1: number; y1: number; stops: Stop[] }
  | { type: "radial"; cx: number; cy: number; r: number; stops: Stop[] }
  | { type: "freeform"; points: { x: number; y: number; color: string }[]; smooth?: number }      // colour points blended by distance (like Illustrator's freeform gradient)
  | { type: "pattern"; kind: "dots" | "stripes" | "hatch" | "grid" | "checker"; color: string; bg: string | null; scale: number; angle: number; size: number };      // drawn as vectors: sharp at any zoom
export type Blend = "normal" | "multiply" | "screen" | "overlay" | "add" | "color";
export interface Glow { color: string; size: number; strength: number }      // size in world units
export interface Stroke { color: string; width: number }

export type Geom =
  | { type: "rect"; w: number; h: number; r?: number }
  | { type: "ellipse"; rx: number; ry: number }
  | { type: "polygon"; sides: number; radius: number; star?: number }      // star = inner radius ratio (0..1) for stars
  | { type: "path"; d: string }                                           // absolute SVG path data (M L H V C Q Z)
  | { type: "bezier"; nodes: BNode[]; closed: boolean };                  // pen / curve pen / freehand paths (editable nodes)
// a bezier node: point + in / out handles (offsets from the point)
export interface BNode { x: number; y: number; ix: number; iy: number; ox: number; oy: number }

interface NodeBase {
  id: Id;
  name: string;
  parent: Id | null;
  visible: boolean;
  locked: boolean;
  opacity: number;        // 0..1
  depth: number;          // parallax / haze depth (Stage 1 uses it; 1 = main plane)
  t: Transform;
  extra?: Record<string, unknown>;      // unknown fields from newer versions are kept here, never dropped
}
export interface ShapeNode extends NodeBase { kind: "shape"; geom: Geom; fill: Paint | null; stroke: Stroke | null; blend?: Blend; glow?: Glow | null }
export interface GroupNode extends NodeBase { kind: "group"; children: Id[] }
export type SceneNode = ShapeNode | GroupNode;

export interface Frame { w: number; h: number; bg: string }
// scene look (Stage 1): all effects off by default = the plain flat picture
export interface Look {
  haze: { color: string; strength: number };                                   // depth haze: layers with depth < 1 move toward this colour (depth 0 = backdrop: none)
  fog: { color: string; density: number; top: number; bottom: number };       // ground mist: a band in frame coordinates (0 = top, 1 = bottom)
  bloom: { strength: number; threshold: number; radius: number };
  rays: { x: number; y: number; color: string; strength: number; length: number };      // volume light from a point (frame coordinates 0..1)
  grain: { amount: number; size: number };                                     // size in world units: the grain sticks to the picture at any zoom
  vignette: number;
  grade: { exposure: number; contrast: number; saturation: number; tint: string; tintAmount: number };
  kit: string;                                                                 // style kit for new shapes
}
export interface Camera { x: number; y: number; zoom: number }      // 2D camera offset from rest; parallax by node depth (0 = fixed to the frame, 1 = main plane)
export interface Scene { frame: Frame; nodes: Record<Id, SceneNode>; root: Id[]; look: Look; camera: Camera; palette: string[] }
export interface Doc { format: typeof FORMAT; version: number; meta: { name: string; app: string }; scene: Scene }

export const IDENTITY: Transform = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };
