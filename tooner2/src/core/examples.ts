// Example scenes for modifiers (owner round 6): one small demo per modifier type, opened in a new tab and played, showing what it needs
// (Drag slows a falling leaf, Spring follows keys, Buoyancy floats a boat dropped into water, Wind bends plain shapes, ...).
import { emptyScene, makeShape } from "./doc";
import { newMod, PHYS, type ModType, type Modifier } from "./mods";
import type { Geom, Scene, ShapeNode } from "./types";
import type { Key } from "./anim";

const sh = (g: Geom, x: number, y: number, c: string, name: string, extra: Partial<ShapeNode> = {}): ShapeNode => ({ ...makeShape(g, x, y, c, name), ...extra } as ShapeNode);
const box = (x: number, y: number, w: number, h: number, c: string, name: string) => sh({ type: "rect", w, h, r: Math.min(w, h) * 0.12 }, x, y, c, name);
const ball = (x: number, y: number, r: number, c: string, name: string) => sh({ type: "ellipse", rx: r, ry: r }, x, y, c, name);
const lin = (pairs: [number, number][]): Key[] => pairs.map(([f, v]) => ({ f, v, i: "ease", o: "ease" }));
function scene(nodes: ShapeNode[], mods: Modifier[], frames = 120, tracks: Record<string, Record<string, Key[]>> = {}, bg = "#1b2a4a"): Scene {
  const s = emptyScene();
  return { ...s, frame: { ...s.frame, bg }, nodes: Object.fromEntries(nodes.map((n) => [n.id, n])), root: nodes.map((n) => n.id), mods, anim: { fps: 24, frames, tracks } };
}
const mod = (type: ModType, targets: string[], p: Modifier["p"] = {}): Modifier => { const m = newMod(type, targets); return { ...m, p: { ...m.p, ...p } }; };
const ground = () => box(960, 1040, 1920, 80, "#2c3b2a", "Ground");

export function exampleScene(type: ModType): { scene: Scene; text: string } {
  switch (type) {
    case "drag": {      // two leaves fall: the left one without drag drops like a stone, the right one with drag floats down
      const a = sh({ type: "ellipse", rx: 40, ry: 18 }, 600, 120, "#e0a030", "Leaf (no drag)"), b = sh({ type: "ellipse", rx: 40, ry: 18 }, 1300, 120, "#e05a30", "Leaf (with drag)"), g = ground();
      return { scene: scene([g, a, b], [mod("gravity", [a.id, b.id]), mod("drag", [b.id], { linear: 4, angular: 3 }), mod("air", [b.id], { speed: 120, gust: 0.8, turb: 0.8, push: 1 }), mod("collide", [a.id, b.id], { floor: 1000, bounce: 0.1, walls: true })], 144), text: "Gravity pulls both leaves; only the right one has Drag (+ a little Air flow), so it falls slowly and drifts. Drag on its own does nothing: it only slows motion that something else causes." };
    }
    case "spring": {      // a keyed ball: the second copy has Spring and overshoots / wobbles
      const a = ball(300, 400, 50, "#8a93a6", "Keys only"), b = ball(300, 700, 50, "#e03030", "Keys + Spring");
      const tr = { [a.id]: { "t.x": lin([[0, 300], [18, 1500], [60, 1500], [78, 300]]) }, [b.id]: { "t.x": lin([[0, 300], [18, 1500], [60, 1500], [78, 300]]) } };
      return { scene: scene([a, b], [mod("spring", [b.id], { stiffness: 90, damping: 3.5, rot: 0.8 })], 120, tr), text: "Both balls have the same keyframes. The red one has Spring / jiggle: it overshoots, wobbles and settles. Spring needs keyframes to follow." };
    }
    case "buoyancy": {
      const water = box(960, 900, 1920, 360, "#2a6fb0", "Water"), boat = sh({ type: "polygon", sides: 3, radius: 90 }, 700, 150, "#c0602a", "Boat", { t: { x: 700, y: 150, rot: 180, sx: 1.6, sy: 0.6 } }), crate = box(1250, 80, 110, 110, "#8a6a3a", "Crate");
      return { scene: scene([water, boat, crate], [mod("gravity", [boat.id, crate.id]), mod("buoyancy", [boat.id, crate.id], { surface: 720, density: 1.8, resist: 3, wave: 14, waveSpeed: 0.5 })], 168), text: "Gravity drops the boat and the crate; below the Water line Y (the dashed blue line) Buoyancy lifts them, so they splash in, bob and float on the waves. Lift above 1 floats, below 1 sinks slowly." };
    }
    case "wind": {
      const g = ground(), stems = Array.from({ length: 9 }, (_, i) => box(300 + i * 160, 1000 - (60 + (i % 3) * 90), 22, 120 + (i % 3) * 180, i % 2 ? "#4f9a4a" : "#3f8a3a", "Stem " + (i + 1))), flag = box(1650, 640, 260, 150, "#e04040", "Flag");
      return { scene: scene([g, ...stems, flag], [mod("wind", [...stems.map((q) => q.id), flag.id], { strength: 1, objBend: 1.4, objStiff: 0.4, gust: 500, gustSpeed: 220 })], 168), text: "Wind now bends any object in its list from the bottom of its box: tall stems sway slower and further than short ones. Generated plants (Generators) keep their own built-in sway." };
    }
    case "gravity": case "collide": {      // exact shapes: boxes land flat, a tilted one tips over, a plank on a crate stays; the ball rolls down the slope
      const balls = [ball(420, 120, 50, "#e03030", "Ball"), { ...box(760, 80, 150, 150, "#30a0e0", "Box (tilted)"), t: { x: 760, y: 80, rot: 35, sx: 1, sy: 1 } }, box(1150, 300, 220, 120, "#e0c030", "Crate"), box(1150, 60, 320, 40, "#8a6a3a", "Plank")];
      return { scene: scene(balls as ShapeNode[], [mod("gravity", balls.map((q) => q.id)), mod("collide", balls.map((q) => q.id), { floor: 820, angle: 8, px: 960, bounce: 0.35, friction: 0.5, exact: true })], 168), text: "Exact shapes: the tilted box tips over onto a side, the plank lands on the crate and stays, the ball rolls down the slope (Collision & bounce, floor angle 8°). Drag the floor and its angle handle with the Modifier handles tool." };
    }
    case "air": {
      const items = Array.from({ length: 6 }, (_, i) => ball(200, 200 + i * 120, 18 + i * 8, "#e0d0a0", "Leaf " + (i + 1)));
      return { scene: scene(items, [mod("air", items.map((q) => q.id), { speed: 500, angle: 0, gust: 0.6, turb: 0.5, push: 1.5 }), mod("drag", items.map((q) => q.id), { linear: 0.5 })], 144), text: "Air flow pushes to the right; small (light) things move more than big ones." };
    }
    case "attract": case "vortex": {
      const items = Array.from({ length: 10 }, (_, i) => ball(300 + (i % 5) * 330, 250 + Math.floor(i / 5) * 580, 26, i % 2 ? "#7dff9a" : "#c08aff", "Spark " + (i + 1)));
      return { scene: scene(items, [mod(type, items.map((q) => q.id), { cx: 960, cy: 540 }), mod("drag", items.map((q) => q.id), { linear: 0.6 })], 168), text: type === "attract" ? "The Attractor pulls everything inside its radius to the centre (Mode: Repel pushes away). Move the centre with the Modifier handles tool." : "The Vortex spins things around its centre and pulls them in. Move its centre / radius with the Modifier handles tool." };
    }
    case "shatter": {
      const glass = box(960, 420, 420, 300, "#7fc4ff", "Glass pane"), wall = box(500, 700, 260, 260, "#b07a50", "Crate"), g = ground();
      return { scene: scene([g, glass, wall], [mod("shatter", [glass.id], { at: 20, style: "shards", pieces: 26, mix: 0.25, mixStyle: "dust", power: 900, floor: 1000, life: 70 }), mod("shatter", [wall.id], { at: 40, style: "chunks", pieces: 14, power: 500, floor: 1000, u: 0.8, v: 0.3, life: 90 })], 132), text: "The glass pane breaks into shards (some split into dust) at frame 20, the crate into chunks at frame 40; pieces fly from the impact point, spin, land on the floor and fade." };
    }
    case "jiggle": {
      const jelly = sh({ type: "ellipse", rx: 120, ry: 150 }, 300, 760, "#ff6aa0", "Jelly"), g = ground();
      return { scene: scene([g, jelly], [mod("jiggle", [jelly.id], { amount: 1.6, stiffness: 70, damping: 4, pin: "bottom", lag: 4 })], 120, { [jelly.id]: { "t.x": lin([[0, 300], [20, 1500], [60, 1500], [80, 300]]) } }), text: "The jelly slides on keyframes; Point jiggle makes its top lag behind and wobble when it starts and stops (the bottom is pinned)." };
    }
    case "freeze": {
      const a = ball(200, 540, 60, "#e03030", "Ball");
      return { scene: scene([a], [mod("freeze", [a.id], { at: 36, length: 30, ramp: 10 })], 120, { [a.id]: { "t.x": lin([[0, 200], [96, 1700]]) } }), text: "The ball slows down into a freeze at frame 36, holds for 30 frames, then carries on from where it stopped." };
    }
    case "path": {
      const road = sh({ type: "bezier", closed: false, nodes: [{ x: -700, y: 200, ix: 0, iy: 0, ox: 300, oy: -400 }, { x: 0, y: 0, ix: -250, iy: 250, ox: 250, oy: -250 }, { x: 700, y: -150, ix: -300, iy: -300, ox: 0, oy: 0 }] }, 960, 600, "#000000", "Path", { fill: null, stroke: { color: "#8a93a6", width: 6 } });
      const car = box(260, 800, 120, 60, "#e03030", "Car");
      return { scene: scene([road, car], [mod("path", [car.id], { path: road.id, speed: 0.2 })], 144), text: "Path follow moves the car along the grey path and turns it along the curve. Pick any shape or pen path as the Path." };
    }
    default: break;
  }
  // generic: three shapes in a row with the modifier; keyed motion when the modifier needs some
  const items = [box(560, 540, 200, 260, "#e03030", "Red"), ball(960, 540, 120, "#30a0e0", "Blue"), box(1360, 540, 160, 160, "#e0c030", "Yellow")];
  const needsMotion = ["squash", "echo", "stagger", "posterize", "spring"].includes(type);
  const tracks = needsMotion ? Object.fromEntries(items.map((q, i) => [q.id, { "t.y": lin([[0, 540], [20, 300 - i * 30], [40, 540], [60, 540]]) }])) : {};
  const m = mod(type, items.map((q) => q.id));
  if (PHYS.includes(type)) return { scene: scene(items, [mod("gravity", items.map((q) => q.id)), m], 120, tracks), text: "" };
  return { scene: scene(items, [m], 120, tracks), text: "" };
}
