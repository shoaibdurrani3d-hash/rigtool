// Tooner 2 scene graph (file format "tooner2", version 1). Plain JSON, no classes: easy to save, diff, migrate and send to workers.
// Draw order: scene.root (and a group's children) from back (first) to front (last).
export const FORMAT = "tooner2";
export const VERSION = 1;

export type Id = string;

export interface Transform { x: number; y: number; rot: number; sx: number; sy: number }      // rot in degrees; geometry is centred on (x, y)

export type Paint = { type: "solid"; color: string };      // gradients / patterns arrive in Stage 1 (new "type" values; old files stay valid)
export interface Stroke { color: string; width: number }

export type Geom =
  | { type: "rect"; w: number; h: number; r?: number }
  | { type: "ellipse"; rx: number; ry: number }
  | { type: "polygon"; sides: number; radius: number; star?: number }      // star = inner radius ratio (0..1) for stars
  | { type: "path"; d: string };                                          // absolute SVG path data (M L H V C Q Z)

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
export interface ShapeNode extends NodeBase { kind: "shape"; geom: Geom; fill: Paint | null; stroke: Stroke | null }
export interface GroupNode extends NodeBase { kind: "group"; children: Id[] }
export type SceneNode = ShapeNode | GroupNode;

export interface Frame { w: number; h: number; bg: string }
export interface Scene { frame: Frame; nodes: Record<Id, SceneNode>; root: Id[] }
export interface Doc { format: typeof FORMAT; version: number; meta: { name: string; app: string }; scene: Scene }

export const IDENTITY: Transform = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };
