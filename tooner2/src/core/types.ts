// Tooner 2 scene graph (file format "tooner2", version 1). Plain JSON, no classes: easy to save, diff, migrate and send to workers.
// Draw order: scene.root (and a group's children) from back (first) to front (last).
export const FORMAT = "tooner2";
export const VERSION = 3;      // 2 (Stage 1): gradients / patterns, bezier paths, blend, glow, scene look + camera; 3 (Stage 2): generators, motion, wind

export type Id = string;

export interface Transform { x: number; y: number; rot: number; sx: number; sy: number; k?: number; z?: number }      // z (MP-2 fix round, Cartoon Animator's Z): depth toward the viewer - nearer (+) is drawn in front of its siblings and bigger (geom.ts Z_FOCAL)      // rot in degrees; geometry is centred on (x, y); k = shear (V4: a rigged part foreshortened at an angle to its drawing - the second axis leans along the first)

export interface Stop { at: number; color: string }      // at = 0..1
// paint coordinates are in the shape's own (local) units, so a gradient moves / turns / scales with its shape
export type Paint =
  | { type: "solid"; color: string }
  | { type: "linear"; x0: number; y0: number; x1: number; y1: number; stops: Stop[] }
  | { type: "radial"; cx: number; cy: number; r: number; stops: Stop[] }
  | { type: "freeform"; points: { x: number; y: number; color: string; rx?: number; ry?: number; rot?: number }[]; smooth?: number }      // colour points blended by distance (like Illustrator's freeform gradient); rx / ry = how far a colour reaches sideways / up and down (1 = as before), rot = its turn in degrees
  | { type: "pattern"; kind: "dots" | "stripes" | "hatch" | "grid" | "checker"; color: string; bg: string | null; scale: number; angle: number; size: number }      // drawn as vectors: sharp at any zoom
  | { type: "texture"; tex: string; scale: number; angle: number; ox: number; oy: number; bg: string | null; tint: string; tintAmount: number };      // a tiled texture (scene.textures): an uploaded image or a custom vector pattern; scale = tile width
// textures for "texture" fills (Stage 3): kept in the scene so a file stays self-contained. image = an uploaded picture (data URL, downscaled);
// vector = a custom pattern tile made from your own shapes (sharp at any zoom); w / h = the tile size in its own units
export interface TileShape { geom: Geom; fill: Paint | null; stroke: Stroke | null; t: Transform }
export type Texture = { id: string; name: string; kind: "image"; data: string; w: number; h: number } | { id: string; name: string; kind: "vector"; w: number; h: number; shapes: TileShape[] };
export type Blend = "normal" | "multiply" | "screen" | "overlay" | "add" | "color";
export interface Glow { color: string; size: number; strength: number }      // size in world units
// pen = the pen's own shape (a circle turned into this ellipse, [a b c d]): on a part drawn shorter or squeezed it makes the line equally thick all round on screen (core/evenLine.ts; made by the rig in every frame)
export interface Stroke { pen?: [number, number, number, number]; color: string; width: number; dash?: number; brush?: import("./brushEngine").BrushData }      // brush (BR1) = a brush stroke: the tip stamped along the path (core/brushEngine.ts), width = the brush size      // dash = dash length (gaps 0.8 x) for dashed lines (routes)

export type Geom =
  | { type: "rect"; w: number; h: number; r?: number }
  | { type: "ellipse"; rx: number; ry: number }
  | { type: "polygon"; sides: number; radius: number; star?: number }      // star = inner radius ratio (0..1) for stars
  | { type: "path"; d: string; evenodd?: boolean; flat?: 1 }                        // absolute SVG path data (M L H V C Q Z); evenodd = inner sub-paths are holes
  | { type: "bezier"; nodes: BNode[]; closed: boolean }                   // pen / curve pen / freehand paths (editable nodes)
  | { type: "multi"; parts: Geom[] }
  | { type: "text"; text: string; size: number; font?: string; bold?: boolean; align?: "left" | "center" | "right"; lead?: number; italic?: boolean; weight?: number; skew?: number };      // skew = slant (deg)      // a line or lines of text (captions, dialogue); fill = text colour, stroke = outline                                    // several outlines painted as ONE silhouette (union; cast shadows)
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
// motion modifiers (Stage 2): evaluated at draw time on the GPU / per frame, seeded per shape so no two move alike
export type Motion =
  | { type: "sway"; strength: number; stiffness: number; flutter: number; root?: number; h?: number; seedId?: string }      // bends root -> tip in the scene wind; root / h = local y of the base and the height (default: the shape's box)
  | { type: "drift"; speed: number }                                           // endless loop across the frame (clouds, fog), world units / s
  | { type: "twinkle"; amount: number; speed: number }                         // brightness breathing (stars, windows)
  | { type: "bob"; height: number; speed: number }                             // up / down float (boats, lanterns)
  | { type: "flicker"; amount: number; speed: number; root?: number; h?: number; phase?: number }      // fire: stretch / squash + licking sideways + brightness (Stage 3)
  | { type: "rise"; speed: number; height: number; phase?: number };           // embers / bubbles: rise, drift and fade, then start again
// water surface (Stage 3): the GPU mirrors what is drawn behind it around its top edge, with moving ripples; fades with depth
export interface WaterFx { reflect: number; ripple: number; speed: number; fade: number }      // reflect 0..1, ripple = wave size (units), speed, fade = depth (units) where the reflection is gone
export interface ShapeNode extends NodeBase { kind: "shape"; geom: Geom; fill: Paint | null; stroke: Stroke | null; blend?: Blend; glow?: Glow | null; motion?: Motion[]; gi?: number; blur?: number; water?: WaterFx; warp?: import("./warp").Warp }      // warp (A1) = bends on the GPU (core/warp.ts; rebuilt by the rig, dropped on load)      // blur = soft edge in local units (soft shadows)      // gi = index inside its generator (keeps locked items on regenerate)
// a generator (Stage 2): a group whose children are generated from these settings (deterministic from the seed)
export type BuiltinAssetId = "pine" | "roundtree" | "bush" | "cactus" | "rock" | "grass" | "flowers" | "cloud" | "mountains" | "hills" | "sky" | "stars" | "moon" | "water" | "fire" | "building" | "skyline" | "lamp" | "bench" | "fence" | "tent" | "road" | "dirtpath" | "bricks";
export type AssetId = BuiltinAssetId | `u:${string}`;      // u:... = the owner's own art (My library)
// My library (Stage 3): the owner's own art, imported from SVG or saved from a selection. Origin = the ground point, up = -y.
export interface UserPart { name: string; layer: string; d: string; fill: Paint | null; stroke: Stroke | null; opacity: number; obj?: string }      // obj (9d): which object of the drawing it belongs to ("-" = flat: backgrounds, see-through overlays)
export interface UserAsset {
  id: `u:${string}`; name: string;
  offLayers?: string[];                     // round 8f: layers that start switched off (saved hidden in a Tooner template)
  cat?: string;                             // library category (trees, plants, rocks, sky, mountains, water, fire, buildings, props, myart)
  kind: "plant" | "solid" | "sky";          // plant = sways in the wind, solid = still (rocks, houses, props), sky = drifts
  h: number; w: number;                     // size of the first drawing (units)
  flip: boolean;                            // mirror some copies for variety (off when the art has a light direction)
  sources: { name: string; parts: UserPart[] }[];      // 1+ drawings of the same kind: layers with the same name are mixed between them
  slots: string[];                          // the distinct colours (generator colour swatches / themes map onto them)
}
// cast shadow of generated items: the item's own silhouette laid on the ground, away from the light
export interface ShadowSpec { type: "off" | "sharp" | "soft"; angle: number; length: number; color: string; opacity: number; fade: boolean; multiply: boolean; fromLight: boolean; size?: number; onto?: string }      // size = shadow scale; onto = the object it falls on (clipped to it)      // angle in degrees on the ground: 0 = right, 90 = toward the viewer
// per-item edits from the symbol tools (shifter / sizer / spinner / screener / sprayer-erase), kept across regenerates
export interface ItemEdit { dx?: number; dy?: number; s?: number; rot?: number; op?: number; del?: boolean }
// 3/4 ground plane (Stage 3): items stand on a ground seen from above at an angle; their size follows the distance below the horizon
// (true perspective: scale ~ y - horizon), far items get depth haze. far = the smallest scale (at / above the horizon).
export interface Ground { on: boolean; horizon: number; far: number; grid: boolean }
// 3D world (Stage 3e): a real 3D layout drawn as flat vector art through a camera. Ground = the y = 0 plane (x right, z away), units like the
// scene (a person ~170 tall). Buildings / tents / benches / fences / roads are 3D shapes (seen from any side); plants, rocks, lamps, fires and
// your own art are cards that face the camera; lakes are any shape on the ground with depth and a true mirror reflection.
export interface Cam3 { x: number; z: number; h: number; yaw: number; pitch: number; fov: number }      // position on the ground + eye height, yaw (0 = looking toward +z), pitch (+ = looking down, - = up), vertical fov (deg)
export interface Obj3 { id: string; kind: string; x: number; z: number; rot: number; s: number; seed: number; opts?: Record<string, number | string | boolean>; colors?: string[]; pts?: [number, number][] }      // kind: building / tent / bench / fence / road / lake / an asset id (a card); pts = ground line / shape (x, z)
export interface World3 { on: boolean; cam: Cam3; objs: Obj3[]; theme: "day" | "golden" | "dusk" | "night"; backdrop: { asset: AssetId; colors?: string[] }[]; group?: Id }
export interface GenSpec {
  grad?: import("./gradients").GenGrad;      // gradient tint over the items (phase 3)
  ground?: { horizon: number; far: number; h: number };      // copied from scene.ground when it is on (generated items scale with it)
  asset: AssetId;
  mode: "single" | "area" | "brush" | "path";
  seed: number;
  size: number;                 // base size (world units)
  variation: number;            // 0..1 how different the instances are
  colors: string[];             // asset colours (dark -> light / accent), from the scene palette when made
  area?: { x0: number; y0: number; x1: number; y1: number };
  density?: number;             // area: instances per 100x100 units at the near edge
  cluster?: number;             // 0..1 groups with clearings
  depthFar?: number; depthNear?: number;      // area: depth at the top / bottom edge
  points?: { x: number; y: number; s: number; seed: number }[];      // single / brush instances
  motion?: Motion | null;
  opts?: Record<string, number | string | boolean>;      // asset-specific (snow, tiers, style...)
  shadow?: ShadowSpec;
  edges?: "smooth" | "rough" | "sharp";
  edgeAmt?: number;                                         // 0..1 how rough / how big the facets (default 0.5)
  edgeDetail?: number;                                      // 0..1 rough: few big bumps .. many small ones (default 0.5)
  edits?: Record<number, ItemEdit>;                         // by item index (gi)
  path?: [number, number][];                                // path mode: the drawn path (world units)
  pathAlign?: "up" | "follow" | "flip";                     // path "on": items stay upright, or turn with the path (stand on the curve: an arc spreads them like a fan), or hang below it
  pathMode?: "on" | "under" | "above" | "fill";             // items standing on it, in a band under / above it, or filling the closed shape (biggest in the middle)
  band?: number;                                            // under / above: band width
}
export interface GroupNode extends NodeBase { kind: "group"; children: Id[]; gen?: GenSpec }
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
  grade: { exposure: number; contrast: number; saturation: number; tint: string; tintAmount: number; tone?: "soft" | "filmic" | "off" };      // tone = HDR tone mapping
  kit: string;                                                                 // style kit for new shapes
}
export interface CamShot { id: string; name: string; x: number; y: number; zoom: number; dolly?: number; roll?: number; blur?: number; focus?: number }      // H3: a saved view of the scene camera (core/camera.ts)
export interface Camera { x: number; y: number; zoom: number; dolly?: number; roll?: number; blur?: number; focus?: number; corners?: boolean }      // roll = tilt in degrees (the camera leans right: the picture turns left), corners = the tilted picture's empty corners may show (off: it comes a little nearer); blur = how soft a thing one depth away from focus (default 1, the main plane) is, in frame units; dolly (H3) = how much bigger the background gets while the main plane keeps its size (the dolly zoom)
//       // 2D camera offset from rest; parallax by node depth (0 = fixed to the frame, 1 = main plane)
export interface Wind { strength: number; direction: number; gustSize: number; gustSpeed: number }      // direction: -1 (to the left) .. 1 (to the right)
// Lights 2.0 (Stage 3): light objects. sun = the key light (direction of the sharp rim light on every shape); point / spot light the objects
// near them (fall-off by radius); halo = the visible glow in the air. Light linking: "only" / "except" lists of node or generator ids.
export interface Light {
  id: Id; type: "sun" | "point" | "spot" | "area"; name: string; on: boolean;
  x: number; y: number;                 // point / spot: position in frame units; sun: unused
  angle: number;                        // sun: direction the light comes FROM (deg, 0 = from the right, -90 = from above); spot: aim direction
  color: string; intensity: number; radius: number; spread: number; rim: number; halo: number;      // spread = spot half angle (deg), rim = rim light strength (sun)
  link: "all" | "only" | "except"; ids: Id[];
  // 3ds Max / Blender style range (2D): falloff curve, near = full strength up to this part of the range, aspect + rotation = an oval /
  // turned light, inner = spot hotspot angle (deg, soft edge out to "spread"), w / h = area light size, kelvin = colour from temperature,
  // haloSize = glow size (x radius)
  falloff?: "smooth" | "linear" | "inverse" | "constant"; near?: number; aspect?: number; rot?: number; inner?: number; w?: number; h?: number; kelvin?: number | null; haloSize?: number;
  shadow?: import("./shading").LightShadow;      // round 8a: how the shadows / inner shade it causes look
  occ?: { on?: boolean; soft?: number; strength?: number };      // round 9f: real shadows - objects block this light (soft = light size: soft penumbra)
  surf?: LightSurf;      // round 9b: how it lights surfaces (normal maps): blend, rim only, rim group, normals on / off, rim strength
}
// blend: add = light, multiply = negative light (darkens: shadows), subtract; rimOnly = lights only the rims (a rim light);
// rimGroup = which surfaces' rims (all / characters / props); normals = use the surface maps (off = flat light); rim = rim strength
export interface LightSurf { blend?: "add" | "multiply" | "subtract"; rimOnly?: boolean; rimGroup?: "all" | "char" | "prop"; normals?: boolean; rim?: number; height?: number }      // height = above the art (object maps: low = side light, high = top light)
export interface Scene { frame: Frame; nodes: Record<Id, SceneNode>; root: Id[]; look: Look; camera: Camera; shots?: CamShot[]; pads?: unknown[]; palette: string[]; wind: Wind; lib?: Record<string, UserAsset>; lights?: Light[]; autoLights?: boolean; fxMatch?: Partial<import("./fxMatch").FxMatch>; depthSort?: boolean; textures?: Record<string, Texture>; ground?: Ground; world?: World3; anim?: import("./anim").Anim; mods?: import("./mods").Modifier[]; story?: import("./story").Story; sun?: import("./sun").SunTime; lookBase?: LookBase; fonts?: Record<string, { name: string; data: string }>; audio?: import("./audio").SceneAudio; assetTemplate?: { id: string; cat: string }; shadowView?: "side" | "top"; mapLight?: Partial<import("./objmaps").MapLight> }      // shadowView: how cast shadows fall (side / 3/4 = on the ground below; top = away from each light)      // fonts = the user's own font files (family -> name + data URL)
// the look before the first mood / light setup was applied (Look & Light "Back to before setups")
export interface LookBase { look: Look; bg: string; lights: Light[]; autoLights?: boolean; palette: string[]; gens: Record<Id, string[]> }      // anim = timeline + keyframes (A1)      // autoLights = lamps / fires light their surroundings; depthSort = generated items of neighbouring generators are drawn by distance      // lib = the user assets this scene uses (files stay self-contained)
export interface Doc { format: typeof FORMAT; version: number; meta: { name: string; app: string }; scene: Scene }

