// Quick scenes: a whole environment from generators in one click (sky, sun / moon / stars, clouds, mountains, hills, trees, plants, rocks).
// Everything stays a generator, so any layer can be rerolled, re-coloured or locked afterwards.
import { emptyScene } from "../core/doc";
import type { AssetId, GenSpec, Scene } from "../core/types";
import { addGenerator, defaultSpec } from "./generate";
import { mix, THEMES, themeColors, themeLook, type ThemeId } from "./themes";

export type QuickId = "forest" | "meadow" | "mountains" | "city" | "town" | "park";
export const QUICK: { id: QuickId; label: string }[] = [{ id: "forest", label: "Forest" }, { id: "meadow", label: "Meadow" }, { id: "mountains", label: "Mountains" }, { id: "city", label: "City" }, { id: "town", label: "Town" }, { id: "park", label: "Park" }];

export function quickScene(kind: QuickId, theme: ThemeId, base: Scene): Scene {
  const fw = base.frame.w, fh = base.frame.h, X = (v: number) => (v / 1920) * fw, Y = (v: number) => (v / 1080) * fh, T = THEMES[theme];
  let s: Scene = { ...emptyScene(), frame: { ...base.frame, bg: T.bg }, camera: base.camera, look: themeLook(theme, base.look.kit), wind: { ...base.wind, ...T.wind } };
  const add = (asset: AssetId, mode: GenSpec["mode"], extra: Partial<GenSpec>) => { s = addGenerator(s, defaultSpec(asset, mode, themeColors(asset, theme), extra)).scene; };
  const area = (x0: number, y0: number, x1: number, y1: number) => ({ x0: X(x0), y0: Y(y0), x1: X(x1), y1: Y(y1) });
  const one = (x: number, y: number, s0 = 1) => ({ points: [{ x: X(x), y: Y(y), s: s0, seed: Math.floor(Math.random() * 1e9) }] });
  const night = T.stars, skyH = kind === "mountains" ? 760 : 820;
  add("sky", "area", { area: area(0, 0, 1920, skyH) });
  if (night) { add("stars", "area", { area: area(0, 0, 1920, skyH - 260), density: theme === "night" ? 2.5 : 0.8 }); add("moon", "single", { ...one(1300 + Math.random() * 400, 170 + Math.random() * 90), size: 110, depthNear: 0.04 }); }
  else if (T.sun) add("moon", "single", { ...one(theme === "golden" ? 1400 + Math.random() * 250 : 1500 + Math.random() * 250, theme === "golden" ? 470 : 200), size: theme === "golden" ? 150 : 120, depthNear: 0.04, opts: { sun: true } });
  if (!night || Math.random() < 0.4) add("cloud", "area", { area: area(-100, 60, 2020, kind === "mountains" ? 330 : 400), density: night ? 0.02 : 0.045, depthFar: 0.06, depthNear: 0.12, size: 95 });
  const lit = theme === "night" ? 0.55 : theme === "dusk" ? 0.5 : theme === "golden" ? 0.25 : 0.06;
  // city walls: deep silhouettes at dusk / night (the neon-city reference), soft pastels by day
  const bc = themeColors("building", theme), dark = theme === "night" || theme === "dusk";
  const cityCols = dark ? bc.map((c0, i) => (i === 0 || i === 1 || i >= 8 ? mix(mix(c0, "#2a1d4f", 0.6), "#000000", 0.35) : i === 3 ? mix(c0, "#2a1d4f", 0.5) : c0)) : bc;
  if (kind === "city") {
    s = { ...s, look: { ...s.look, haze: { ...s.look.haze, strength: s.look.haze.strength * 0.55 } } };
    add("skyline", "area", { area: area(-40, 260, 1960, 820), depthFar: 0.12, depthNear: 0.35, opts: { layers: 3, lit: lit * 0.6 } });
    add("building", "area", { area: area(0, 620, 1920, 860), size: 380, density: 0.11, depthFar: 0.5, depthNear: 0.65, opts: { style: "city", lit, persp: 0.8 }, colors: cityCols });
    add("hills", "area", { area: area(-40, 840, 1960, 1100), depthFar: 0.9, depthNear: 0.9, opts: { amp: 0.02 }, colors: dark ? ["#120f22", "#1c1830", "#2a2540", "#1c1830"] : ["#5a5870", "#77758f", "#9896ad", "#77758f"] });
    add("building", "area", { area: area(0, 846, 1920, 880), size: 420, density: 0.05, depthFar: 0.85, depthNear: 1, opts: { style: "city", lit }, colors: cityCols });
    add("lamp", "path", { path: [[X(-20), Y(1060)], [X(1940), Y(1060)]], pathMode: "on", density: 0.012, size: 190, opts: { style: "modern", cone: theme === "day" ? 0 : 0.55 } });
  } else if (kind === "town") {
    add("skyline", "area", { area: area(-40, 480, 1960, 800), depthFar: 0.25, depthNear: 0.25, opts: { layers: 1, lit: lit * 0.5 } });
    add("hills", "area", { area: area(-40, 600, 1960, 820), depthFar: 0.35, depthNear: 0.45, opts: { layers: 2, amp: 0.3 } });
    add("hills", "area", { area: area(-40, 790, 1960, 1100), depthFar: 0.7, depthNear: 0.7, opts: { amp: 0.04 } });      // the grass the houses stand on
    add("roundtree", "area", { area: area(0, 790, 1920, 850), size: 160, density: 0.05, cluster: 0.4, depthFar: 0.6, depthNear: 0.65 });
    add("building", "area", { area: area(-60, 870, 1980, 900), size: 400, density: 0.12, depthFar: 0.55, depthNear: 0.6, opts: { style: "apartment", lit, persp: 0.9 } });      // back row
    add("building", "area", { area: area(-60, 950, 1980, 980), size: 640, density: 0.16, depthFar: 0.85, depthNear: 0.9, opts: { style: "town", lit, persp: 0.95 } });      // a packed street front
    add("hills", "area", { area: area(-40, 990, 1960, 1100), depthFar: 1, depthNear: 1, opts: { amp: 0.02 }, colors: dark ? ["#24203a", "#322d4a", "#4a4466", "#322d4a"] : ["#6c6a7c", "#86849a", "#a6a4b8", "#86849a"] });      // the street
    add("roundtree", "area", { area: area(0, 990, 1920, 1010), size: 240, density: 0.03, cluster: 0.5 });
    add("lamp", "path", { path: [[X(60), Y(1050)], [X(1900), Y(1050)]], pathMode: "on", density: 0.008, size: 300, opts: { style: "classic", cone: theme === "day" ? 0 : 0.5 } });
  } else if (kind === "park") {
    add("skyline", "area", { area: area(-40, 280, 1960, 800), depthFar: 0.12, depthNear: 0.3, opts: { layers: 2, lit } });
    add("roundtree", "area", { area: area(0, 640, 1920, 800), size: 200, density: 0.06, cluster: 0.3, depthFar: 0.5, depthNear: 0.65 });
    add("bush", "area", { area: area(0, 760, 1920, 840), density: 0.25, depthFar: 0.7, depthNear: 0.75 });
    add("fence", "path", { path: [[X(-30), Y(860)], [X(1950), Y(860)]], pathMode: "on", size: 80, opts: { style: "iron" } });
    add("hills", "area", { area: area(-40, 860, 1960, 1100), depthFar: 0.95, depthNear: 0.95, opts: { amp: 0.04 } });
    add("roundtree", "single", { ...one(Math.random() < 0.5 ? 1700 : 220, 960), size: 640 });
    add("lamp", "path", { path: [[X(380), Y(1050)], [X(1540), Y(1050)]], pathMode: "on", density: 0.004, size: 560, opts: { style: "double", cone: theme === "day" ? 0 : 0.55 } });      // big lamps in the foreground
    add("bench", "single", { ...one(960 + (Math.random() - 0.5) * 240, 1060), size: 170 });
    add("grass", "area", { area: area(0, 900, 1920, 1080), density: 1 });
  } else if (kind === "forest") {
    add("mountains", "area", { area: area(-40, 360, 1960, 760), depthFar: 0.12, depthNear: 0.22, opts: { layers: 2 } });
    add("hills", "area", { area: area(-40, 560, 1960, 840), depthFar: 0.3, depthNear: 0.45, opts: { layers: 2 } });
    add("pine", "area", { area: area(0, 690, 1920, 800), size: 150, density: 0.75, cluster: 0.25, depthFar: 0.5, depthNear: 0.62, opts: { persp: 0.7 } });
    add("hills", "area", { area: area(-40, 770, 1960, 1100), depthFar: 0.85, depthNear: 0.85, opts: { amp: 0.18 } });
    add("pine", "area", { area: area(0, 820, 1920, 1070), size: 330, density: 0.14, cluster: 0.4, depthFar: 0.8, depthNear: 1.05 });
    add("roundtree", "area", { area: area(0, 840, 1920, 1060), size: 300, density: 0.06, cluster: 0.4, depthFar: 0.85, depthNear: 1.05, seed: Math.floor(Math.random() * 1e6) });
    add("bush", "area", { area: area(0, 900, 1920, 1080), density: 0.25, cluster: 0.3, depthFar: 0.95, depthNear: 1.05 });
    add("rock", "area", { area: area(0, 900, 1920, 1080), density: 0.06, depthFar: 0.95, depthNear: 1.05 });
    add("grass", "area", { area: area(0, 860, 1920, 1080), density: 2.2, depthFar: 0.9, depthNear: 1.05 });
    if (!night) add("flowers", "area", { area: area(0, 900, 1920, 1080), density: 0.35, cluster: 0.4 });
    else add("fire", "single", { ...one(700 + Math.random() * 520, 1000), size: 80 });      // night / dusk: a campfire
  } else if (kind === "meadow") {
    add("hills", "area", { area: area(-40, 470, 1960, 820), depthFar: 0.18, depthNear: 0.45, opts: { layers: 3 } });
    add("roundtree", "area", { area: area(0, 690, 1920, 760), size: 110, density: 0.07, cluster: 0.5, depthFar: 0.5, depthNear: 0.55, opts: { persp: 0.9 } });
    add("hills", "area", { area: area(-40, 720, 1960, 1100), depthFar: 0.8, depthNear: 0.8, opts: { amp: 0.15 } });
    add("roundtree", "single", { ...one(Math.random() < 0.5 ? 260 : 1660, 960), size: 420 });
    add("bush", "area", { area: area(0, 780, 1920, 900), density: 0.12, cluster: 0.4, depthFar: 0.85, depthNear: 0.95 });
    add("rock", "area", { area: area(0, 820, 1920, 1080), density: 0.04 });
    add("grass", "area", { area: area(0, 760, 1920, 1080), density: 3.2, depthFar: 0.85, depthNear: 1.05, opts: { persp: 0.45 } });
    add("flowers", "area", { area: area(0, 800, 1920, 1080), density: night ? 0.3 : 1.2, cluster: 0.35, depthFar: 0.9, depthNear: 1.05 });
  } else {
    add("mountains", "area", { area: area(-40, 120, 1960, 690), depthFar: 0.08, depthNear: 0.3, opts: { layers: 3 } });
    add("hills", "area", { area: area(-40, 600, 1960, 790), depthFar: 0.4, depthNear: 0.55, opts: { layers: 2, amp: 0.4 } });
    add("pine", "area", { area: area(0, 690, 1920, 790), size: 110, density: 1, cluster: 0.5, depthFar: 0.55, depthNear: 0.65, opts: { persp: 0.75, snow: theme === "night" } });
    add("water", "area", { area: area(-40, 790, 1960, 930), depthFar: 0.7, depthNear: 0.7, opts: { reflect: 0.65, ripple: 5 } });      // the lake mirrors the mountains
    add("hills", "area", { area: area(-40, 900, 1960, 1100), depthFar: 0.9, depthNear: 0.9, opts: { amp: 0.15 } });
    add("pine", "area", { area: area(0, 930, 1920, 1080), size: 330, density: 0.09, cluster: 0.55, depthFar: 0.95, depthNear: 1.05, opts: { snow: theme === "night" } });
    add("rock", "area", { area: area(0, 940, 1920, 1080), density: 0.1, opts: { style: "faceted" } });
    add("grass", "area", { area: area(0, 930, 1920, 1080), density: 1.2 });
  }
  return { ...s, palette: [...new Set([...T.sky, ...themeColors("pine", theme).slice(0, 3), ...themeColors("hills", theme).slice(0, 3), ...T.mountains.slice(0, 3)])].slice(0, 14) };
}
