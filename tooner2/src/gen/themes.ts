// Time-of-day themes: one colour family for every asset + the scene look, so a generated scene always hangs together.
// Plants / rocks are the day colours pulled toward the theme tint; skies, clouds and mountains have their own hand-picked colours.
import type { AssetId, Look, Wind } from "../core/types";
import { defaultLook } from "../core/doc";
import { ASSETS } from "./assets";

export type ThemeId = "day" | "golden" | "dusk" | "night";
interface Theme {
  label: string; tint: string; mix: number; dark: number; bg: string;
  sky: string[]; cloud: string[]; mountains: string[]; hills?: string[]; moon: string[]; sun: boolean; stars: boolean;
  look: (L: Look) => Look; wind: Partial<Wind>;
}
export const mix = (a: string, b: string, t: number) => { const pa = parseInt(a.slice(1, 7), 16), pb = parseInt(b.slice(1, 7), 16); const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t); return "#" + [16, 8, 0].map((s) => ch(s).toString(16).padStart(2, "0")).join(""); };
const darken = (c: string, k: number) => mix(c, "#000000", k);

export const THEMES: Record<ThemeId, Theme> = {
  day: { label: "Day", tint: "#ffffff", mix: 0, dark: 0, bg: "#cfe6f6", sky: ["#2f6fd0", "#78b0ea", "#d4ebf8", "#fff1c9"], cloud: ["#b8c7e4", "#e6eef9", "#ffffff"],
    mountains: ["#4f6190", "#7d8fbf", "#c6d3ec", "#f6f9ff", "#b4c3e6"], moon: ["#fffbea", "#ffe7a0", "#fff2c0"], sun: true, stars: false,
    look: (L) => ({ ...L, haze: { color: "#c6dcf2", strength: 0.55 } }), wind: { strength: 0.45 } },
  golden: { label: "Golden hour", tint: "#ff9d4a", mix: 0.2, dark: 0.04, bg: "#ffd9a0", sky: ["#3d5fae", "#e98f6c", "#ffcf8c", "#fff0b0"], cloud: ["#c48488", "#f3b996", "#fff0d2"],
    mountains: ["#7a5a86", "#b98a9c", "#f4c9a4", "#fff3e2", "#e0b4b4"], moon: ["#fff4cc", "#ffc867", "#ffd890"], sun: true, stars: false,
    look: (L) => ({ ...L, haze: { color: "#ffcf9e", strength: 0.6 }, bloom: { strength: 0.35, threshold: 0.75, radius: 30 }, rays: { ...L.rays, x: 0.72, y: 0.42, color: "#ffe2a8", strength: 0.35, length: 0.7 }, grade: { ...L.grade, saturation: 0.08 } }), wind: { strength: 0.4 } },
  dusk: { label: "Dusk", tint: "#5b3f8f", mix: 0.42, dark: 0.12, bg: "#e59aa6", sky: ["#1e295f", "#6a4c9c", "#e58aa0", "#ffc49a"], cloud: ["#4f4380", "#9772ae", "#e8a2b8"],
    mountains: ["#3b3466", "#5f4f88", "#b28ab4", "#efe0f2", "#a594c8"], moon: ["#fff4dc", "#f0c6a8", "#ffd6b0"], sun: false, stars: true,
    look: (L) => ({ ...L, haze: { color: "#a884bc", strength: 0.6 }, bloom: { strength: 0.3, threshold: 0.7, radius: 26 }, vignette: 0.25 }), wind: { strength: 0.35 } },
  night: { label: "Night", tint: "#1d3a78", mix: 0.5, dark: 0.3, bg: "#1c3166", sky: ["#050b24", "#0f1f4f", "#23407e", "#3b5ea2"], cloud: ["#18264c", "#2a3f6e", "#435c9a"],
    mountains: ["#14204a", "#22346a", "#3c5690", "#c9d8f4", "#7f97c8"], moon: ["#fbfdff", "#c9d6ea", "#bcd2ff"], sun: false, stars: true,
    look: (L) => ({ ...L, haze: { color: "#3a5c9e", strength: 0.38 }, bloom: { strength: 0.45, threshold: 0.6, radius: 26 }, vignette: 0.35, grain: { amount: 0.04, size: 1.5 } }), wind: { strength: 0.3 } },
};
export const THEME_IDS = Object.keys(THEMES) as ThemeId[];

export type Palette = Pick<Theme, "tint" | "mix" | "dark" | "sky" | "cloud" | "mountains" | "moon"> & { haze: string };      // what recolours a scene (themes, light setups)
export const themeColors = (asset: AssetId, id: ThemeId) => paletteColors(asset, { ...THEMES[id], haze: THEMES[id].look(defaultLook()).haze.color });
export function paletteColors(asset: AssetId, T: Palette): string[] {
  const base = ASSETS[asset].colors;
  if (asset === "sky") return [...T.sky];
  if (asset === "cloud") return [...T.cloud];
  if (asset === "mountains") return [...T.mountains];
  if (asset === "moon") return [...T.moon];
  if (asset === "stars" || asset === "fire") return [...base];      // light sources keep their own colours
  const keep = asset === "building" ? [6] : asset === "skyline" ? [3] : asset === "lamp" ? [2, 3] : asset === "tent" ? [3] : [];      // lit windows / lamp light stay bright at night
  if (asset === "water") return [mix(T.sky[2], T.sky[3], 0.4), mix(T.sky[1], "#0a1a33", 0.45), mix(T.sky[3], "#ffffff", 0.5), mix(T.sky[2], "#ffffff", 0.6)];      // the water takes the sky's colours
  const out = base.map((c) => darken(mix(c, T.tint, T.mix), T.dark));
  if (asset === "hills") out[3] = T.haze;
  if (asset === "flowers") for (let i = 3; i < out.length; i++) out[i] = darken(mix(base[i], T.tint, T.mix * 0.5), T.dark * 0.6);      // petals stay brighter
  for (const i of keep) out[i] = base[i];
  if (asset === "skyline") out[2] = T.haze;
  return out;
}
export const themeLook = (id: ThemeId, kit: string) => THEMES[id].look({ ...defaultLook(), kit });
