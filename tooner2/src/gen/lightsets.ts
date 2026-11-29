// Light setups (Stage 3): premade lighting moods read from the reference images. Each one is a whole look:
// a sky / mountain / tint colour family (recolours the generators), the key light (sun / moon: direction + sharp rim colour),
// point lights with halos (the glowing horizon, the moon, a street glow), lamps / fires lighting their surroundings, and the
// camera finish (haze, bloom, light rays, grade, vignette). The user can save the current lights + look as their own setup.
import type { Light, Scene } from "../core/types";
import { applyPatch, type LookPatch } from "../core/looks";
import { defaultLook, emptyScene, uid } from "../core/doc";
import { ASSETS } from "./assets";
import { generators, regenerate } from "./generate";
import { paletteColors, type Palette } from "./themes";

export type SetupLight = Omit<Light, "id" | "link" | "ids" | "on"> & { on?: boolean };      // x / y as fractions of the frame
export interface LightSetup {
  id: string; label: string; note: string; bg: string;
  pal?: Palette;                        // recolours sky / mountains / clouds / plants / buildings (no pal = keep the scene's colours)
  look: LookPatch; lights: SetupLight[]; autoLights: boolean;
  custom?: boolean;
}
const sun = (angle: number, color: string, rim: number, intensity = 1): SetupLight => ({ type: "sun", name: "Key light", x: 0.5, y: 0.1, angle, color, intensity, radius: 0, spread: 30, rim, halo: 0 });
const point = (name: string, x: number, y: number, color: string, radius: number, intensity: number, halo: number): SetupLight => ({ type: "point", name, x, y, angle: 90, color, intensity, radius, spread: 30, rim: 0, halo });
const spot = (name: string, x: number, y: number, angle: number, spread: number, color: string, radius: number, intensity: number, halo: number): SetupLight => ({ type: "spot", name, x, y, angle, color, intensity, radius, spread, rim: 0, halo });

export const LIGHT_SETUPS: LightSetup[] = [
  { id: "neon-backlight", label: "Neon city backlight", note: "City at night: magenta glow behind black towers, amber windows, pink rim on every edge, hot street glow. High contrast.", bg: "#2a0c26",
    pal: { tint: "#9a2a6a", mix: 0.5, dark: 0.32, haze: "#c0306a", sky: ["#14061e", "#4a1440", "#b52c64", "#ff7066"], cloud: ["#3a1030", "#7a2050", "#d05070"], mountains: ["#1a0820", "#3a1238", "#8a2a5a", "#ffb0b0", "#6a2050"], moon: ["#fff0e8", "#ffb0a0", "#ffd0c0"] },
    look: { haze: { color: "#c0306a", strength: 0.5 }, bloom: { strength: 0.85, threshold: 0.52, radius: 40 }, rays: { x: 0.5, y: 0.8, color: "#ff4f8a", strength: 0.45, length: 0.6 }, grade: { exposure: 0, contrast: 0.16, saturation: 0.28, tint: "#ff3f7f", tintAmount: 0.1 }, vignette: 0.45, fog: { color: "#ff4f8a", density: 0.18, top: 0.75, bottom: 1 } },
    lights: [sun(-70, "#ff6aa8", 0.9), point("Street glow", 0.5, 0.97, "#ff3f8a", 520, 1.2, 0.55), point("Sky glow", 0.5, 0.35, "#ff6070", 700, 0.4, 0.35)], autoLights: true },
  { id: "violet-town", label: "Violet town sunset", note: "Pink to violet sky, low sun on the left: soft peach light on the facades, rim light on the left edges, warm windows.", bg: "#7a1aa0",
    pal: { tint: "#7a1aa0", mix: 0.42, dark: 0.1, haze: "#b050c0", sky: ["#5a0a90", "#8a2aa8", "#d0609a", "#ffa0a0"], cloud: ["#8a3aa8", "#c060b0", "#ffb0c0"], mountains: ["#4a1080", "#7a30a8", "#c070c0", "#ffe0f0", "#a050b8"], moon: ["#fff4e0", "#ffc0a0", "#ffe0c0"] },
    look: { haze: { color: "#b050c0", strength: 0.5 }, bloom: { strength: 0.45, threshold: 0.68, radius: 32 }, rays: { x: 0.08, y: 0.42, color: "#ffc0b0", strength: 0.35, length: 0.7 }, grade: { exposure: 0.05, contrast: 0.08, saturation: 0.22, tint: "#c040c0", tintAmount: 0.08 }, vignette: 0.25 },
    lights: [sun(200, "#ffb8c8", 0.75), point("Low sun", 0.08, 0.42, "#ffc0a0", 700, 0.35, 0.5)], autoLights: true },
  { id: "blue-night-lamps", label: "Blue night, warm lamps", note: "Deep blue night park: cool moonlight rim on the trees, warm yellow pools under every lamp, glowing city behind.", bg: "#141c50",
    pal: { tint: "#1d3a90", mix: 0.52, dark: 0.3, haze: "#3a5cae", sky: ["#0a0c30", "#1a2060", "#2a4a9a", "#4a6ac0"], cloud: ["#18265a", "#2a4080", "#4560a8"], mountains: ["#101848", "#1e2e6a", "#3a5498", "#c0d4ff", "#6a88c8"], moon: ["#f4f8ff", "#c0d4ff", "#b0ccff"] },
    look: { haze: { color: "#3a5cae", strength: 0.45 }, bloom: { strength: 0.75, threshold: 0.5, radius: 34 }, rays: { x: 0.62, y: 0.42, color: "#a8c8ff", strength: 0.2, length: 0.4 }, grade: { exposure: 0, contrast: 0.1, saturation: 0.18, tint: "#3050c0", tintAmount: 0.06 }, vignette: 0.42 },
    lights: [sun(-65, "#a8c8ff", 0.6, 0.9), point("Moon", 0.62, 0.42, "#9fc0ff", 380, 0.45, 0.7)], autoLights: true },
  { id: "purple-mountain-dusk", label: "Purple mountain dusk", note: "Magenta sky over violet ranges: the glow sits on the horizon, ridges get a pink rim, pines are dark silhouettes.", bg: "#4a1a80",
    pal: { tint: "#4a2090", mix: 0.52, dark: 0.26, haze: "#b060d0", sky: ["#1a0a50", "#6a20a0", "#d050b0", "#ff9ad0"], cloud: ["#4a1a80", "#9a40b0", "#ff90c8"], mountains: ["#20104a", "#4a2490", "#9a5ad0", "#ffd0f0", "#7a4ab8"], moon: ["#fff0fa", "#ffc0e0", "#ffd0f0"] },
    look: { haze: { color: "#b060d0", strength: 0.65 }, bloom: { strength: 0.5, threshold: 0.65, radius: 36 }, rays: { x: 0.55, y: 0.4, color: "#ff9ad8", strength: 0.4, length: 0.7 }, grade: { exposure: 0, contrast: 0.12, saturation: 0.26, tint: "#c040d0", tintAmount: 0.06 }, vignette: 0.3 },
    lights: [sun(-90, "#ff9ae0", 0.8), point("Horizon glow", 0.55, 0.42, "#ff70c0", 900, 0.5, 0.8)], autoLights: true },
  { id: "golden-sunrise", label: "Sunrise valley", note: "Sun right on the horizon: pink-gold glow, long light rays, bright rims on every ridge and tree top, the river shines.", bg: "#a050b0",
    pal: { tint: "#ff7a6a", mix: 0.25, dark: 0.08, haze: "#e090b8", sky: ["#3a2a90", "#a050b0", "#ff8aa8", "#ffd0a0"], cloud: ["#8a50a0", "#e080a8", "#ffd0b8"], mountains: ["#2a1a60", "#5a3a99", "#c080c0", "#fff0e0", "#9a70b0"], moon: ["#fff8e0", "#ffd0a0", "#ffe8c0"] },
    look: { haze: { color: "#e090b8", strength: 0.6 }, bloom: { strength: 0.6, threshold: 0.62, radius: 40 }, rays: { x: 0.5, y: 0.4, color: "#ffd0a0", strength: 0.6, length: 0.8 }, grade: { exposure: 0.05, contrast: 0.06, saturation: 0.2, tint: "#ff8a8a", tintAmount: 0.06 }, vignette: 0.22 },
    lights: [sun(-90, "#ffc890", 0.9), point("Sun", 0.5, 0.4, "#ffb080", 900, 0.45, 0.8)], autoLights: true },
  { id: "teal-moonlit", label: "Teal moonlit hills", note: "One-colour teal night: soft moonlight from the top right, pale rim on the hill tops, very calm.", bg: "#08506a",
    pal: { tint: "#0a6070", mix: 0.58, dark: 0.25, haze: "#1f7994", sky: ["#04303e", "#08506a", "#147088", "#1f7a94"], cloud: ["#0a4a5a", "#1a6a7a", "#3a8a9a"], mountains: ["#04303a", "#0a4a58", "#1a7088", "#d0fff0", "#2a8098"], moon: ["#fffbe0", "#f0f0c0", "#e0fff0"] },
    look: { haze: { color: "#1f7994", strength: 0.55 }, bloom: { strength: 0.4, threshold: 0.65, radius: 30 }, rays: { x: 0.75, y: 0.15, color: "#e0fff0", strength: 0, length: 0.4 }, grade: { exposure: 0, contrast: 0.05, saturation: 0.1, tint: "#10a0a0", tintAmount: 0.1 }, vignette: 0.35, grain: { amount: 0.06, size: 1.5 } },
    lights: [sun(-125, "#c8fff0", 0.5, 0.9), point("Moon", 0.75, 0.15, "#e0fff0", 300, 0.4, 0.8)], autoLights: true },
  { id: "campfire-night", label: "Campfire night", note: "Dark night, all light from the fire: orange pool on the ground and the tents, flickering, everything else cool blue.", bg: "#0c1030",
    pal: { tint: "#1d2a60", mix: 0.5, dark: 0.38, haze: "#2a3060", sky: ["#060818", "#141a40", "#2a2a5a", "#4a3a5a"], cloud: ["#141a3a", "#22284e", "#3a3a60"], mountains: ["#0c1030", "#182050", "#2a3a70", "#a0b0e0", "#4a5a90"], moon: ["#f8fbff", "#c9d6ea", "#bcd2ff"] },
    look: { haze: { color: "#2a3060", strength: 0.4 }, bloom: { strength: 0.85, threshold: 0.48, radius: 36 }, rays: { x: 0.5, y: 0.8, color: "#ff8a3a", strength: 0, length: 0.4 }, grade: { exposure: 0, contrast: 0.12, saturation: 0.12, tint: "#ff8a3a", tintAmount: 0.04 }, vignette: 0.5, grain: { amount: 0.05, size: 1.5 } },
    lights: [sun(-60, "#8aa0e0", 0.35, 0.8)], autoLights: true },
  { id: "lake-twilight", label: "Lake twilight", note: "Ultraviolet sky mirrored in still water, the mountain's snow cap catches the last pink light, tiny warm lights on the shore.", bg: "#4a30d0",
    pal: { tint: "#4a30d0", mix: 0.5, dark: 0.2, haze: "#7a5ae0", sky: ["#2a1a90", "#5a3ae0", "#9a70f5", "#c0a0ff"], cloud: ["#4a30b0", "#7a5ae0", "#b8a0ff"], mountains: ["#1a1050", "#3a2a90", "#7a5ad0", "#ffc0e0", "#6a4ab8"], moon: ["#fff4ff", "#e0c8ff", "#f0e0ff"] },
    look: { haze: { color: "#7a5ae0", strength: 0.55 }, bloom: { strength: 0.45, threshold: 0.66, radius: 32 }, rays: { x: 0.5, y: 0.3, color: "#ffc0e0", strength: 0, length: 0.4 }, grade: { exposure: 0, contrast: 0.08, saturation: 0.22, tint: "#7040ff", tintAmount: 0.06 }, vignette: 0.3 },
    lights: [sun(-100, "#ffb0e0", 0.8), point("Afterglow", 0.5, 0.22, "#ff90d0", 700, 0.35, 0.3)], autoLights: true },
  { id: "stage-spot", label: "Spotlight drama", note: "No colour change: one hard spot from the top left plus a cool rim, for a single hero object.", bg: "#101018",
    look: { bloom: { strength: 0.5, threshold: 0.6, radius: 30 }, vignette: 0.55, grade: { exposure: -0.1, contrast: 0.2, saturation: 0.05, tint: "#ffffff", tintAmount: 0 } },
    lights: [sun(-30, "#a0c0ff", 0.7), spot("Spot", 0.3, 0.05, 55, 24, "#fff0d0", 1100, 0.8, 0.3)], autoLights: false },
];

const MY_KEY = "t2.mysetups";
export function mySetups(): LightSetup[] { try { const v = JSON.parse(localStorage.getItem(MY_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } }
export function saveMySetup(scene: Scene, label: string): LightSetup[] {
  const W = scene.frame.w, H = scene.frame.h, L = scene.look;
  const set: LightSetup = { id: "my-" + Date.now().toString(36), label, note: "Saved from a scene", bg: scene.frame.bg, custom: true, autoLights: scene.autoLights !== false,
    look: { haze: L.haze, fog: L.fog, bloom: L.bloom, rays: L.rays, vignette: L.vignette, grade: L.grade },
    lights: (scene.lights ?? []).map(({ id: _i, link: _l, ids: _d, ...q }) => ({ ...q, x: q.x / W, y: q.y / H })) };
  const all = [...mySetups(), set];
  try { localStorage.setItem(MY_KEY, JSON.stringify(all)); } catch { /* storage full / blocked */ }
  return all;
}
export function deleteMySetup(id: string): LightSetup[] { const all = mySetups().filter((q) => q.id !== id); try { localStorage.setItem(MY_KEY, JSON.stringify(all)); } catch { /* */ } return all; }

export const lightFrom = (q: SetupLight, W: number, H: number): Light => ({ ...q, on: q.on ?? true, id: uid("L"), x: q.x * W, y: q.y * H, link: "all", ids: [] });
export function newLight(type: Light["type"], W: number, H: number, x = 0.5, y = 0.4): Light {
  if (type === "area") return { ...lightFrom(point("Area light", x, y, "#cfe4ff", 260, 0.9, 0.3), W, H), type: "area", w: Math.round(W * 0.25), h: Math.round(H * 0.12), falloff: "smooth" };
  const q = type === "sun" ? sun(-60, "#fff0d8", 0.7) : type === "spot" ? spot("Spot", x, y, 90, 25, "#fff0d0", 700, 1, 0.4) : point("Point light", x, y, "#ffd27a", 420, 1, 0.5);
  return lightFrom(q, W, H);
}

// apply a setup: lights replace the scene's lights, look patched, generators recoloured to the setup's colour family
// the scene's look before the first mood / setup (kept until "Back to before setups"), so you can always get back to it
export function withBase(scene: Scene): Scene {
  if (scene.lookBase) return scene;
  const gens: Record<string, string[]> = {}; for (const g of generators(scene)) gens[g.id] = [...g.gen!.colors];
  return { ...scene, lookBase: { look: scene.look, bg: scene.frame.bg, lights: scene.lights ?? [], autoLights: scene.autoLights, palette: [...scene.palette], gens } };
}
export function restoreBase(scene: Scene): Scene {
  const b = scene.lookBase; if (!b) return scene;
  let s: Scene = { ...scene, look: b.look, frame: { ...scene.frame, bg: b.bg }, lights: b.lights, autoLights: b.autoLights, palette: [...b.palette] };
  for (const [gid, colors] of Object.entries(b.gens)) if (s.nodes[gid]) s = regenerate(s, gid, { colors });
  const { lookBase: _b, ...rest } = s; void _b; return rest as Scene;
}
// resets (Look & Light): lights only / look effects only (the style kit stays) / background / everything plain
export const resetLights = (s: Scene): Scene => ({ ...s, lights: [], autoLights: false });
export const resetLook = (s: Scene): Scene => ({ ...s, look: { ...defaultLook(), kit: s.look.kit } });
export const resetBg = (s: Scene): Scene => ({ ...s, frame: { ...s.frame, bg: s.lookBase?.bg ?? emptyScene().frame.bg } });
export function resetAll(s: Scene): Scene { const r = resetBg(resetLook(resetLights(s))); const { lookBase: _b, ...rest } = r; void _b; return { ...(rest as Scene), sun: s.sun ? { ...s.sun, on: false } : s.sun }; }
export function applySetup(scene0: Scene, set: LightSetup, recolour = true): Scene {
  const scene = withBase(scene0);
  let s: Scene = { ...scene, frame: { ...scene.frame, bg: set.bg }, look: applyPatch(scene.look, set.look), autoLights: set.autoLights, lights: set.lights.map((q) => lightFrom(q, scene.frame.w, scene.frame.h)) };
  if (recolour && set.pal) for (const g of generators(s)) { const a = g.gen!.asset; if (ASSETS[a as keyof typeof ASSETS]) s = regenerate(s, g.id, { colors: paletteColors(a, set.pal) }); }
  return s;
}
