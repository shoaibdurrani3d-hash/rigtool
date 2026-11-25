// Scene templates (Stage 3 part 4): finished starting points that combine generators, a light setup and (for the 3/4 ones) the ground plane.
// Everything stays editable: generators, lights, ground. Built fresh each time (new seeds), so the same template gives a new variation.
import { addNodes, emptyScene, makeShape } from "../core/doc";
import type { AssetId, GenSpec, Scene } from "../core/types";
import { addGenerator, defaultSpec, setGround } from "./generate";
import { kindById, kindColors, riverPolygon } from "./categories";
import { LIGHT_SETUPS, applySetup } from "./lightsets";
import { quickScene, type QuickId } from "./quick";
import { themeColors, type ThemeId } from "./themes";

export interface Template { id: string; label: string; note: string; build: (base: Scene) => Scene }
const seed = () => Math.floor(Math.random() * 1e9);
const setup = (s: Scene, id: string, recolour = true) => applySetup(s, LIGHT_SETUPS.find((q) => q.id === id)!, recolour);

// a small helper to add generators by kind (kind colours / options) in a template
function adder(theme: ThemeId) {
  // after = draw it just in front of the last generator of these assets (behind the rest), else on top
  return (s: Scene, kindOrAsset: string, mode: GenSpec["mode"], extra: Partial<GenSpec> = {}, after?: AssetId[]): Scene => {
    const k = kindById(kindOrAsset), asset = (k?.asset ?? kindOrAsset) as AssetId;
    const sp = defaultSpec(asset, mode, (k && kindColors(k, theme)) ?? themeColors(asset, theme), extra);
    if (k?.opts) sp.opts = { ...(sp.opts ?? {}), ...k.opts, ...(extra.opts ?? {}) };
    if (k?.size && !extra.size) sp.size = k.size;
    let at: number | undefined;
    if (after) { for (let i = s.root.length - 1; i >= 0; i--) { const n = s.nodes[s.root[i]]; if (n?.kind === "group" && n.gen && after.includes(n.gen.asset)) { at = i + 1; break; } } }
    return addGenerator(s, sp, undefined, at).scene;
  };
}
const pts = (list: [number, number, number?][]) => list.map(([x, y, sc]) => ({ x, y, s: sc ?? 1, seed: seed() }));

// a campsite seen from above at an angle: grass all around the fire, tents behind and in front, a pond to one side, pines around the clearing
function campsite(base: Scene): Scene {
  const theme: ThemeId = "night", add = adder(theme), W = base.frame.w, H = base.frame.h, hz = Math.round(H * 0.34);
  let s: Scene = { ...emptyScene(), frame: { ...base.frame }, camera: base.camera, look: { ...base.look } };
  s = setGround(s, { on: true, horizon: hz, far: 0.14, grid: true });
  s = add(s, "sky", "area", { area: { x0: 0, y0: 0, x1: W, y1: hz + 20 } });
  s = add(s, "stars", "area", { area: { x0: 0, y0: 0, x1: W, y1: hz - 40 }, density: 1.5 });
  s = add(s, "alps", "area", { area: { x0: -40, y0: hz - 170, x1: W + 40, y1: hz + 4 }, size: 170, opts: { layers: 2 } });
  const ground = makeShape({ type: "rect", w: W + 80, h: H - hz + 40 }, W / 2, hz + (H - hz) / 2 + 10, "#1d3a2a", "Ground");      // the ground plane itself
  ground.fill = { type: "linear", x0: 0, y0: -(H - hz) / 2, x1: 0, y1: (H - hz) / 2, stops: [{ at: 0, color: "#22324a" }, { at: 0.35, color: "#1f3b33" }, { at: 1, color: "#163022" }] };
  s = addNodes(s, [ground]);
  s = add(s, "dark-pine", "area", { area: { x0: -60, y0: hz + 4, x1: W + 60, y1: hz + 60 }, density: 0.5, size: 420 });      // the far tree line
  s = add(s, "pond", "single", { points: pts([[W * 0.17, H * 0.66, 1.7]]) });
  s = add(s, "grass", "area", { area: { x0: -40, y0: hz + 30, x1: W + 40, y1: H + 30 }, density: 0.9, cluster: 0.3, size: 70 });
  s = add(s, "flowers", "area", { area: { x0: -40, y0: hz + 80, x1: W + 40, y1: H + 30 }, density: 0.12, cluster: 0.6, size: 80 });
  s = add(s, "rock", "single", { points: pts([[W * 0.45, H * 0.8, 0.5], [W * 0.56, H * 0.81, 0.45], [W * 0.78, H * 0.93, 1.1], [W * 0.27, H * 0.55, 0.9]]) });
  s = add(s, "tent", "single", { points: pts([[W * 0.36, H * 0.63, 1.9], [W * 0.66, H * 0.64, 1.8], [W * 0.84, H * 0.99, 1.7]]) });
  s = add(s, "bench", "single", { points: pts([[W * 0.4, H * 0.88, 2.2], [W * 0.61, H * 0.87, 2.2]]) });
  s = add(s, "campfire", "single", { points: pts([[W * 0.505, H * 0.78, 1.9]]) });
  s = add(s, "torch", "single", { points: pts([[W * 0.27, H * 0.71, 2.2], [W * 0.74, H * 0.72, 2.2]]) });
  s = add(s, "pine", "single", { points: pts([[W * 0.04, H * 1.05, 1.5], [W * 0.96, H * 1.03, 1.6], [W * 0.1, H * 0.56, 1.3], [W * 0.92, H * 0.58, 1.3], [W * 0.5, H * 0.47, 1.1], [W * 0.62, H * 0.46, 1]]) });
  s = add(s, "roundtree", "single", { points: pts([[W * 0.2, H * 0.48, 1.1], [W * 0.8, H * 0.47, 1.2]]) });
  return setup(s, "campfire-night", false);
}
// the area of the first generator of an asset (where a quick scene put its mountains / ground)
const bandOf = (s: Scene, asset: AssetId) => { for (const id of s.root) { const n = s.nodes[id]; if (n?.kind === "group" && n.gen?.asset === asset && n.gen.area) return n.gen.area; } return { x0: 0, y0: s.frame.h * 0.6, x1: s.frame.w, y1: s.frame.h * 0.7 }; };
// a quick scene + a light setup + extra kinds on top
function fromQuick(kind: QuickId, theme: ThemeId, setupId: string, extra?: (s: Scene, add: ReturnType<typeof adder>) => Scene) {
  return (base: Scene) => { let s = quickScene(kind, theme, base); if (extra) s = extra(s, adder(theme)); return setup(s, setupId); };
}
export const TEMPLATES: Template[] = [
  { id: "campsite", label: "Campsite (3/4 view)", note: "Ground plane on: grass all around the fire, tents in front and behind, pond, pines, torches; campfire night lighting", build: campsite },
  { id: "lake-volcano", label: "Volcano lake twilight", note: "Fuji-style volcano over a mirror lake, ultraviolet sky", build: fromQuick("mountains", "dusk", "lake-twilight", (s, add) => add(s, "volcano", "area", { area: { x0: 260, y0: bandOf(s, "mountains").y1 - 470, x1: 1660, y1: bandOf(s, "mountains").y1 }, size: 470 }, ["mountains"])) },
  { id: "sunrise-valley", label: "Sunrise valley river", note: "Purple ranges, a river winding toward you, sunrise glow", build: fromQuick("meadow", "golden", "golden-sunrise", (s, add) => {
    const ground = bandOf(s, "hills"), y0 = ground.y0 + 60;
    s = add(s, "purple-ranges", "area", { area: { x0: -40, y0: y0 - 380, x1: 1960, y1: y0 + 10 }, size: 380 }, ["mountains", "sky", "cloud", "moon"]);
    return add(s, "river", "path", { path: riverPolygon([[960, y0], [900, y0 + 70], [1020, y0 + 150], [920, y0 + 240], [1010, 1100]], 300) }, ["hills", "grass", "flowers"]);
  }) },
  { id: "neon-city", label: "Neon city night", note: "Black towers against a magenta glow, amber windows, street glow", build: fromQuick("city", "night", "neon-backlight") },
  { id: "night-park", label: "Night park lamps", note: "Blue night, warm lamp pools, glowing skyline", build: fromQuick("park", "night", "blue-night-lamps") },
  { id: "teal-hills", label: "Teal moonlit hills", note: "Misty teal layers under the moon", build: fromQuick("meadow", "night", "teal-moonlit", (s, add) => add(s, "misty-hills", "area", { area: { x0: -40, y0: bandOf(s, "hills").y0 - 260, x1: 1960, y1: bandOf(s, "hills").y0 + 40 }, size: 300 }, ["sky", "stars", "moon", "cloud", "mountains"])) },
];
