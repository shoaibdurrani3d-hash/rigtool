// Stage 1 benchmark: a hand-built copy of the owner's "blue campfire forest" reference (gradients, depth haze, glow, blend, bloom, grain, vignette).
import { addNodes, makeShape } from "../core/doc";
import { lookFromMood, MOODS } from "../core/looks";
import type { Paint, Scene, ShapeNode } from "../core/types";

const rng = (seed: number) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const lin = (x0: number, y0: number, x1: number, y1: number, ...c: string[]): Paint => ({ type: "linear", x0, y0, x1, y1, stops: c.map((color, i) => ({ at: i / Math.max(1, c.length - 1), color })) });
const rad = (cx: number, cy: number, r: number, ...c: string[]): Paint => ({ type: "radial", cx, cy, r, stops: c.map((color, i) => ({ at: i / Math.max(1, c.length - 1), color })) });

export function campfireForest(scene: Scene): Scene {
  const r = rng(11), out: ShapeNode[] = [];
  const add = (n: ShapeNode, depth: number, name: string, extra: Partial<ShapeNode> = {}) => { Object.assign(n, extra); n.depth = depth; n.name = name; out.push(n); return n; };
  const path = (d: string, fill: Paint, depth: number, name: string, extra: Partial<ShapeNode> = {}) => { const n = makeShape({ type: "path", d }, 0, 0, "#000"); n.fill = fill; return add(n, depth, name, extra); };
  // sky / deep forest backdrop (depth 0: fixed, no haze)
  const sky = makeShape({ type: "rect", w: 1920, h: 1080 }, 960, 540, "#000"); sky.fill = lin(0, -540, 0, 540, "#081236", "#12286a", "#1d3f86"); add(sky, 0, "Backdrop");
  // far, mid trunks: haze makes the far ones lighter (depth)
  for (let i = 0; i < 22; i++) { const w = 10 + r() * 22, x = r() * 1920; add(makeShape({ type: "rect", w, h: 1200 }, x, 500, "#16306b"), 0.25, "Far trunk " + (i + 1)); }
  for (let i = 0; i < 14; i++) { const w = 26 + r() * 40, x = r() * 1920; add(makeShape({ type: "rect", w, h: 1250 }, x, 480, "#0f2253"), 0.55, "Mid trunk " + (i + 1)); }
  // the clearing, lit from the fire
  const ground = makeShape({ type: "ellipse", rx: 1250, ry: 300 }, 900, 960, "#000"); ground.fill = rad(-20, -60, 900, "#4a72c4", "#2a4c96", "#152c63"); add(ground, 0.9, "Clearing");
  const pool = makeShape({ type: "ellipse", rx: 420, ry: 130 }, 880, 880, "#000"); pool.fill = rad(0, 0, 420, "#ffb06a", "#ff9a5000"); add(pool, 0.95, "Fire light on the ground", { blend: "screen", opacity: 0.55 });
  // tent (lit side warm, shadow side mauve)
  path("M 1170 930 L 1415 590 L 1680 930 Z", lin(1200, 0, 1660, 0, "#ffd9bd", "#f0a98f", "#9a6488"), 1, "Tent");
  path("M 1360 930 L 1418 700 L 1478 930 Z", lin(0, 700, 0, 930, "#5a2f4f", "#3a1d36"), 1, "Tent door");
  // rocks to sit on
  for (const [x, y, rx] of [[650, 905, 70], [1060, 935, 80], [760, 975, 60]] as const) { const n = makeShape({ type: "ellipse", rx, ry: rx * 0.45 }, x, y, "#000"); n.fill = lin(0, -rx * 0.45, 0, rx * 0.45, "#2f4f94", "#12275a"); add(n, 1, "Rock"); }
  // three people around the fire
  const person = (x: number, y: number, body: string, flip: number) => {
    const b = makeShape({ type: "rect", w: 70, h: 92, r: 30 }, x, y - 40, "#000"); b.fill = lin(-35 * flip, 0, 35 * flip, 0, body, "#1a2a55"); add(b, 1, "Person body");
    const h = makeShape({ type: "ellipse", rx: 23, ry: 25 }, x + 6 * flip, y - 110, "#000"); h.fill = lin(-23 * flip, 0, 23 * flip, 0, "#ffcfa3", "#7a5a6a"); add(h, 1, "Person head");
    const hair = makeShape({ type: "ellipse", rx: 25, ry: 15 }, x + 2 * flip, y - 128, "#2a1a24"); add(hair, 1, "Hair");
  };
  person(650, 870, "#f08a4b", 1); person(1060, 900, "#3fa3a0", -1); person(760, 945, "#7c5cc4", 1);
  // smoke rising (translucent, drawn before the fire)
  path("M 880 830 C 840 700 940 620 900 520 C 870 440 790 400 820 300 C 860 360 900 420 930 480 C 980 580 900 660 940 760 C 950 790 930 820 905 835 Z", lin(0, 300, 0, 830, "#c9d6f2", "#8aa2d6"), 1, "Smoke", { opacity: 0.32 });
  // the fire: logs + flames with glow
  for (const [rot, c] of [[18, "#5a3220"], [-22, "#4a2a1a"]] as const) { const lg = makeShape({ type: "rect", w: 150, h: 22, r: 10 }, 885, 885, c); lg.t.rot = rot; add(lg, 1, "Log"); }
  const flame = (cx: number, h: number, w: number, name: string) => path(`M ${cx} ${880 - h} C ${cx + w * 0.2} ${880 - h * 0.6} ${cx + w} ${880 - h * 0.45} ${cx + w * 0.55} ${880} L ${cx - w * 0.55} ${880} C ${cx - w} ${880 - h * 0.45} ${cx - w * 0.15} ${880 - h * 0.65} ${cx} ${880 - h} Z`, lin(0, 880 - h, 0, 880, "#fff3b0", "#ffc04d", "#ff7a2f"), 1, name, { glow: { color: "#ff9a40", size: 46, strength: 1.1 } });
  flame(885, 120, 46, "Flame"); flame(860, 80, 28, "Flame small"); flame(910, 92, 30, "Flame small");
  // sparks
  for (let i = 0; i < 9; i++) add(makeShape({ type: "ellipse", rx: 3, ry: 3 }, 860 + r() * 70, 640 + r() * 150, "#ffd27a"), 1, "Spark", { glow: { color: "#ffb050", size: 10, strength: 1 } });
  // foreground: big dark trunks and bushes framing the picture
  for (const [x, w] of [[90, 120], [1830, 150], [300, 60]] as const) add(makeShape({ type: "rect", w, h: 1300 }, x, 480, "#060d24"), 1.25, "Near trunk");
  path("M -40 1100 C -40 980 60 930 160 960 C 230 900 330 930 360 1000 C 420 990 470 1040 470 1100 Z", lin(0, 930, 0, 1100, "#0a1736", "#040a1c"), 1.3, "Bush left");
  path("M 1500 1100 C 1520 1000 1640 980 1700 1010 C 1760 950 1880 960 1960 1030 L 1960 1100 Z", lin(0, 950, 0, 1100, "#0a1736", "#040a1c"), 1.3, "Bush right");
  const mood = MOODS.find((m) => m.id === "campfire-night")!;
  return { ...addNodes({ ...scene, frame: { ...scene.frame, bg: mood.bg }, look: lookFromMood(mood, "night-flat-grain"), palette: [...mood.palette] }, out) };
}
