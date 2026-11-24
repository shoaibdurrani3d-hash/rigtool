// Quick scenes: a whole environment from generators in one click (sky, sun / moon / stars, clouds, mountains, hills, trees, plants, rocks).
// Everything stays a generator, so any layer can be rerolled, re-coloured or locked afterwards.
import { emptyScene } from "../core/doc";
import type { AssetId, GenSpec, Scene } from "../core/types";
import { addGenerator, defaultSpec } from "./generate";
import { THEMES, themeColors, themeLook, type ThemeId } from "./themes";

export type QuickId = "forest" | "meadow" | "mountains";
export const QUICK: { id: QuickId; label: string }[] = [{ id: "forest", label: "Forest" }, { id: "meadow", label: "Meadow" }, { id: "mountains", label: "Mountains" }];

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
  if (kind === "forest") {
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
