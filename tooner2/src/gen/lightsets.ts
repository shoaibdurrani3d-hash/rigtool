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
  group?: "scene" | "film" | "mood" | "time";      // round 8c: setup sheets (no group = the first scene setups)
}
export const SETUP_GROUPS: { id: NonNullable<LightSetup["group"]>; label: string }[] = [{ id: "scene", label: "Scenes" }, { id: "film", label: "Film looks" }, { id: "mood", label: "Moods" }, { id: "time", label: "Time & weather" }];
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
  // ---- round 8c: from the owner's reference sheets (colours sampled from each picture: sky top -> horizon, darkest / mid / brightest
  // tones for the land, the brightest spot = the light's colour and where it sits) - 15 film stills, 12 moods, 8 times of day / weather
  { id: "prairie-afternoon", group: "film", label: "Prairie afternoon", note: "Warm late afternoon: pale cream sky, low sun on the right, orange-red fields, soft long light.", bg: "#f6dbb2",
    pal: {"tint": "#d8a587", "mix": 0.62, "dark": 0.07, "haze": "#e9ba91", "sky": ["#f2e8cc", "#f5e2bc", "#f8d4a8", "#f2b88a"], "cloud": ["#f0d3aa", "#f4d7b0", "#f6c99a"], "mountains": ["#84393a", "#d1745e", "#e3b081", "#fef6c5", "#ecdfc3"], "moon": ["#fff9e6", "#fff0c0", "#fff4d3"]},
    look: {"haze": {"color": "#e9ba91", "strength": 0.35}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.92, "y": 0.35, "color": "#fff0c0", "strength": 0.35, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.06, "saturation": 0.18, "tint": "#d8a587", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-25, "#fff0c0", 0.75, 1)], autoLights: true },
  { id: "misty-valley-burst", group: "film", label: "Misty valley sunburst", note: "Green-olive valley in mist, the sun bursts from the far end of the valley and is mirrored in the lake.", bg: "#77745b",
    pal: {"tint": "#665a3d", "mix": 0.62, "dark": 0.24, "haze": "#9f906e", "sky": ["#4e5040", "#646450", "#8a8466", "#c8b890"], "cloud": ["#646148", "#857b5a", "#c9b895"], "mountains": ["#332f24", "#504933", "#655a36", "#c6b39a", "#78663f"], "moon": ["#eae3da", "#cab8a2", "#dacdbe"]},
    look: {"haze": {"color": "#9f906e", "strength": 0.6}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.5, "y": 0.42, "color": "#cab8a2", "strength": 0.65, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.1, "saturation": 0.05, "tint": "#665a3d", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-90, "#cab8a2", 0.75, 1), point("Glow", 0.5, 0.42, "#cab8a2", 800, 0.4, 0.7)], autoLights: true },
  { id: "fog-bank", group: "film", label: "Fog bank", note: "White rolling fog over green hills, bright overcast light from the top right, everything soft.", bg: "#e4dcce",
    pal: {"tint": "#979085", "mix": 0.62, "dark": 0.14, "haze": "#c7bcab", "sky": ["#d6d8cc", "#e0dcd0", "#e8dccc", "#eee2d2"], "cloud": ["#d2ccc0", "#e5d9c9", "#f3eadc"], "mountains": ["#19140e", "#524c42", "#b3a89a", "#fefdf4", "#dfd3c3"], "moon": ["#fffefa", "#fffdf2", "#fffef6"]},
    look: {"haze": {"color": "#c7bcab", "strength": 0.75}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.85, "y": 0.15, "color": "#fffdf2", "strength": 0.1, "length": 0.7}, "grade": {"exposure": 0, "contrast": -0.05, "saturation": -0.05, "tint": "#979085", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"color": "#ece8e0", "density": 0.45, "top": 0.6, "bottom": 1}},
    lights: [sun(-49, "#fffdf2", 0.75, 1)], autoLights: true },
  { id: "golden-backlight", group: "film", label: "Golden backlight", note: "A huge dark shape against hot golden light: deep rusty shadows, bright gold sand and rims.", bg: "#624528",
    pal: {"tint": "#61452c", "mix": 0.62, "dark": 0.27, "haze": "#c29853", "sky": ["#241e1c", "#3a2a20", "#8a6030", "#f0c068"], "cloud": ["#3c2a22", "#8b5e32", "#f4cd76"], "mountains": ["#0b070c", "#241617", "#402927", "#fce98f", "#8d5b35"], "moon": ["#fef7d6", "#fcec98", "#fdf2b7"]},
    look: {"haze": {"color": "#c29853", "strength": 0.3}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.4, "y": 0.15, "color": "#fcec98", "strength": 0.4, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.22, "saturation": 0.2, "tint": "#61452c", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-104, "#fcec98", 1, 1)], autoLights: true },
  { id: "underwater-cave", group: "film", label: "Underwater cave", note: "Deep teal water, a bright opening above: cyan god rays falling straight down into the dark.", bg: "#168295",
    pal: {"tint": "#165f71", "mix": 0.62, "dark": 0.27, "haze": "#0a4962", "sky": ["#45d8e0", "#1e9aa8", "#0f6a82", "#053c58"], "cloud": ["#168293", "#127289", "#367689"], "mountains": ["#010e1a", "#012c48", "#024963", "#a7fefc", "#188698"], "moon": ["#dcfffe", "#a8fffc", "#c2fffd"]},
    look: {"haze": {"color": "#0a4962", "strength": 0.55}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.55, "y": 0.08, "color": "#a8fffc", "strength": 0.75, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.12, "saturation": 0.15, "tint": "#165f71", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-90, "#a8fffc", 0.75, 1), point("Glow", 0.55, 0.08, "#a8fffc", 800, 0.4, 0.7)], autoLights: true },
  { id: "snowstorm", group: "film", label: "Snowstorm", note: "Pale blue-white blizzard: flat light, almost no shadows, distant shapes fade into snow.", bg: "#afccdd",
    pal: {"tint": "#88abbf", "mix": 0.62, "dark": 0.1, "haze": "#b8cfdc", "sky": ["#8cb4ca", "#a2c4d8", "#bcd4e2", "#d4e4ee"], "cloud": ["#9ec2d7", "#b4d2e1", "#dceaf3"], "mountains": ["#171b22", "#7aa0ba", "#95bed4", "#c8e9f4", "#a3cde0"], "moon": ["#f8fcff", "#eef8ff", "#f3faff"]},
    look: {"haze": {"color": "#b8cfdc", "strength": 0.8}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.3, "y": 0.1, "color": "#eef8ff", "strength": 0, "length": 0.7}, "grade": {"exposure": 0, "contrast": -0.1, "saturation": -0.15, "tint": "#88abbf", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"color": "#dfeaf2", "density": 0.5, "top": 0.6, "bottom": 1}},
    lights: [sun(-114, "#eef8ff", 0.3, 1)], autoLights: true },
  { id: "valley-lakes", group: "film", label: "Valley of lakes", note: "Soft green highlands and silver lakes under a cloud ceiling, sunbeams breaking through in the middle.", bg: "#939176",
    pal: {"tint": "#696b5a", "mix": 0.62, "dark": 0.21, "haze": "#aeb192", "sky": ["#5e604e", "#7e7c64", "#a8a688", "#d8d6b0"], "cloud": ["#757662", "#a09c81", "#dfddb7"], "mountains": ["#171e13", "#3b493d", "#61685e", "#ebeabf", "#8f8572"], "moon": ["#f9f8e8", "#f0eec6", "#f4f3d7"]},
    look: {"haze": {"color": "#aeb192", "strength": 0.55}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.4, "y": 0.2, "color": "#f0eec6", "strength": 0.5, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.04, "saturation": 0.0, "tint": "#696b5a", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-106, "#f0eec6", 0.75, 1)], autoLights: true },
  { id: "redwood-colour", group: "film", label: "Redwood colour beams", note: "Storybook redwoods: red trunks, lime grass, yellow / blue / purple light shafts from the canopy.", bg: "#f8b150",
    pal: {"tint": "#6a6346", "mix": 0.62, "dark": 0.22, "haze": "#b2633e", "sky": ["#2a3a80", "#f0c860", "#ff9a40", "#d84e30"], "cloud": ["#caa659", "#db9948", "#e47f52"], "mountains": ["#0d0f1b", "#44313a", "#705848", "#eedb67", "#86965a"], "moon": ["#fff9d9", "#fff0a0", "#fff4bc"]},
    look: {"haze": {"color": "#b2633e", "strength": 0.35}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.5, "y": 0.05, "color": "#fff0a0", "strength": 0.6, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.12, "saturation": 0.4, "tint": "#6a6346", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-90, "#fff0a0", 0.75, 1), point("Blue shaft", 0.85, 0.3, "#5a70ff", 600, 0.4, 0.4)], autoLights: true },
  { id: "slot-canyon", group: "film", label: "Slot canyon glow", note: "Orange sandstone walls glowing from bounced sunlight, bright gold opening, warm reflections on wet sand.", bg: "#b55929",
    pal: {"tint": "#7d452d", "mix": 0.62, "dark": 0.26, "haze": "#cf9b5e", "sky": ["#3a1410", "#8a3218", "#e0803a", "#ffd080"], "cloud": ["#87301c", "#dd7839", "#ffd78c"], "mountains": ["#13080b", "#251013", "#802c24", "#fcefa1", "#d76536"], "moon": ["#fff6dc", "#ffe8a8", "#ffefc2"]},
    look: {"haze": {"color": "#cf9b5e", "strength": 0.4}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.62, "y": 0.4, "color": "#ffe8a8", "strength": 0.45, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.15, "saturation": 0.28, "tint": "#7d452d", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-51, "#ffe8a8", 0.75, 1), point("Glow", 0.62, 0.4, "#ffe8a8", 800, 0.4, 0.7)], autoLights: true },
  { id: "desert-sunset", group: "film", label: "Desert sunset", note: "Hot pink-red sky, the sun sits on the horizon, purple mesas and long dark shadows toward you.", bg: "#f35e53",
    pal: {"tint": "#9f3b44", "mix": 0.62, "dark": 0.24, "haze": "#ea8d60", "sky": ["#d83a62", "#ee4c58", "#f8704e", "#ffb070"], "cloud": ["#ec485a", "#f56650", "#ffbc6b"], "mountains": ["#0b0205", "#3e1121", "#e73d60", "#f1b597", "#ed4e55"], "moon": ["#ffefbf", "#ffd860", "#ffe490"]},
    look: {"haze": {"color": "#ea8d60", "strength": 0.45}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.66, "y": 0.72, "color": "#ffd860", "strength": 0.5, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.14, "saturation": 0.3, "tint": "#9f3b44", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(47, "#ffd860", 0.75, 1), point("Glow", 0.66, 0.72, "#ffd860", 800, 0.4, 0.7)], autoLights: true },
  { id: "violet-wisp-night", group: "film", label: "Violet wisp night", note: "Purple night slope with a magenta glow behind the ridge, floating cyan wisps lighting the dark.", bg: "#6d226d",
    pal: {"tint": "#411f42", "mix": 0.68, "dark": 0.33, "haze": "#b74279", "sky": ["#140a30", "#3a1a5a", "#a02a80", "#ff5aa0"], "cloud": ["#351a51", "#892976", "#ff68ae"], "mountains": ["#06020c", "#170f25", "#281a3d", "#f07693", "#53275f"], "moon": ["#ffd0ec", "#ff8ad0", "#ffadde"]},
    look: {"haze": {"color": "#b74279", "strength": 0.5}, "bloom": {"strength": 0.75, "threshold": 0.5, "radius": 36}, "rays": {"x": 0.85, "y": 0.55, "color": "#ff8ad0", "strength": 0.3, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.15, "saturation": 0.3, "tint": "#411f42", "tintAmount": 0.06}, "vignette": 0.45, "fog": {"density": 0}},
    lights: [sun(0, "#ff8ad0", 0.75, 0.8), point("Wisp", 0.15, 0.72, "#40e0f0", 420, 0.8, 0.9)], autoLights: true },
  { id: "lighthouse-night", group: "film", label: "Lighthouse night", note: "Deep blue night: a pale lighthouse beam sweeps the cliffs, a small orange campfire at the water.", bg: "#143b71",
    pal: {"tint": "#1a4468", "mix": 0.68, "dark": 0.3, "haze": "#32689e", "sky": ["#081838", "#0f2c5a", "#1a4a88", "#3478b8"], "cloud": ["#0f2f5e", "#194d87", "#5e9ccd"], "mountains": ["#020b17", "#0a1d48", "#103566", "#b7f1f5", "#165584"], "moon": ["#e6f9ff", "#c0f0ff", "#d3f4ff"]},
    look: {"haze": {"color": "#32689e", "strength": 0.45}, "bloom": {"strength": 0.75, "threshold": 0.5, "radius": 36}, "rays": {"x": 0.4, "y": 0.25, "color": "#c0f0ff", "strength": 0.35, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.14, "saturation": 0.2, "tint": "#1a4468", "tintAmount": 0.06}, "vignette": 0.45, "fog": {"density": 0}},
    lights: [sun(-108, "#c0f0ff", 0.75, 0.8), spot("Beam", 0.3, 0.25, 20, 14, "#d0f4ff", 1800, 0.8, 0.5), point("Campfire", 0.45, 0.86, "#ff8a30", 300, 1.1, 0.6)], autoLights: true },
  { id: "golden-haze-cliff", group: "film", label: "Golden haze", note: "Thick warm haze: a mossy cliff in front, a ruined city melting into gold air behind.", bg: "#eac283",
    pal: {"tint": "#a7865d", "mix": 0.62, "dark": 0.14, "haze": "#cbb48d", "sky": ["#d0a060", "#e4b874", "#f0cc92", "#f8e2b8"], "cloud": ["#ddab6c", "#eecc93", "#fae6be"], "mountains": ["#29200c", "#60482a", "#ce8d58", "#fcebc3", "#eacb95"], "moon": ["#fff9eb", "#fff0cc", "#fff4db"]},
    look: {"haze": {"color": "#cbb48d", "strength": 0.85}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.95, "y": 0.5, "color": "#fff0cc", "strength": 0.3, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.0, "saturation": 0.1, "tint": "#a7865d", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-6, "#fff0cc", 0.75, 1)], autoLights: true },
  { id: "autumn-reflection", group: "film", label: "Autumn reflection", note: "Autumn slopes mirrored in still water, a pale waterfall, a soft burst of light at the far end.", bg: "#916440",
    pal: {"tint": "#714e37", "mix": 0.62, "dark": 0.25, "haze": "#b28b5f", "sky": ["#5a4030", "#7a5038", "#a87848", "#d8b078"], "cloud": ["#784e37", "#9f7044", "#e4be84"], "mountains": ["#352420", "#563a2f", "#734b34", "#dbb170", "#895c3a"], "moon": ["#fff3d9", "#ffe0a0", "#ffe9bc"]},
    look: {"haze": {"color": "#b28b5f", "strength": 0.45}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.5, "y": 0.45, "color": "#ffe0a0", "strength": 0.45, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.08, "saturation": 0.15, "tint": "#714e37", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-90, "#ffe0a0", 0.75, 1), point("Glow", 0.5, 0.45, "#ffe0a0", 800, 0.4, 0.7)], autoLights: true },
  { id: "porch-sunset", group: "film", label: "Porch sunset", note: "Calm golden-hour sunset seen from a porch: peach sky, purple distant hills, warm rim on the faces.", bg: "#e2ccc6",
    pal: {"tint": "#9b7d75", "mix": 0.62, "dark": 0.16, "haze": "#e8c8ae", "sky": ["#b8c4d2", "#d4c4c8", "#f0d4c4", "#fcdcc0"], "cloud": ["#d0b4b2", "#eed5c6", "#fde2be"], "mountains": ["#14070b", "#48202a", "#c68f7e", "#fef1c0", "#e9d7cb"], "moon": ["#fff9e3", "#fff0b8", "#fff4cd"]},
    look: {"haze": {"color": "#e8c8ae", "strength": 0.45}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.5, "y": 0.6, "color": "#fff0b8", "strength": 0.3, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.06, "saturation": 0.15, "tint": "#9b7d75", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(90, "#fff0b8", 0.75, 1), point("Glow", 0.5, 0.6, "#fff0b8", 800, 0.4, 0.7)], autoLights: true },
  { id: "despair", group: "mood", label: "Despair", note: "Black-blue storm night, lightning flashes on the stones, cold violet glow on the horizon.", bg: "#161f42",
    pal: {"tint": "#162140", "mix": 0.68, "dark": 0.35, "haze": "#1f2a50", "sky": ["#0a0f26", "#121a3c", "#1a2448", "#26305a"], "cloud": ["#131b3c", "#192449", "#44548c"], "mountains": ["#0a0f22", "#11172a", "#151c3c", "#5780b9", "#17244a"], "moon": ["#d0dcff", "#8aa8ff", "#adc2ff"]},
    look: {"haze": {"color": "#1f2a50", "strength": 0.4}, "bloom": {"strength": 0.75, "threshold": 0.5, "radius": 36}, "rays": {"x": 0.2, "y": 0.1, "color": "#8aa8ff", "strength": 0.0, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.2, "saturation": -0.1, "tint": "#162140", "tintAmount": 0.06}, "vignette": 0.45, "fog": {"density": 0}},
    lights: [sun(-124, "#8aa8ff", 0.75, 0.8), point("Lightning", 0.18, 0.15, "#c8d8ff", 800, 0.6, 0.6)], autoLights: true },
  { id: "hope", group: "mood", label: "Hope", note: "Sun breaking low through grey-blue clouds on the right: one warm golden side, cool soft shadows.", bg: "#7a7d78",
    pal: {"tint": "#585953", "mix": 0.62, "dark": 0.24, "haze": "#b8a779", "sky": ["#3a4c5c", "#4c6070", "#a89a80", "#f2d890"], "cloud": ["#475b69", "#938d7c", "#f6da90"], "mountains": ["#252423", "#343732", "#3c4e5a", "#f0d890", "#637072"], "moon": ["#fff3d3", "#ffe090", "#ffe9b1"]},
    look: {"haze": {"color": "#b8a779", "strength": 0.4}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.75, "y": 0.3, "color": "#ffe090", "strength": 0.5, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.08, "saturation": 0.1, "tint": "#585953", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-45, "#ffe090", 0.75, 1), point("Glow", 0.75, 0.3, "#ffe090", 800, 0.4, 0.7)], autoLights: true },
  { id: "solitude", group: "mood", label: "Solitude", note: "Grey-green overcast, a pale shaft of light far away, dusty flat ground, quiet and empty.", bg: "#434f54",
    pal: {"tint": "#4c5353", "mix": 0.62, "dark": 0.26, "haze": "#5d655f", "sky": ["#344048", "#3c4850", "#4a5658", "#6a7268"], "cloud": ["#3f4b52", "#4f5a5a", "#868e82"], "mountains": ["#262e32", "#374248", "#475255", "#92877b", "#5c6460"], "moon": ["#e9ece6", "#c8d0c0", "#d8ded3"]},
    look: {"haze": {"color": "#5d655f", "strength": 0.6}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.35, "y": 0.1, "color": "#c8d0c0", "strength": 0.25, "length": 0.7}, "grade": {"exposure": 0, "contrast": -0.05, "saturation": -0.2, "tint": "#4c5353", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-108, "#c8d0c0", 0.75, 1)], autoLights: true },
  { id: "sadness", group: "mood", label: "Sadness", note: "Dark indigo dusk with low mist: muted blue-violet everywhere, faint light, no warmth.", bg: "#22284a",
    pal: {"tint": "#24294a", "mix": 0.68, "dark": 0.33, "haze": "#2f3558", "sky": ["#181c38", "#1e2444", "#262c50", "#363c62"], "cloud": ["#202545", "#282e52", "#4f5581"], "mountains": ["#0e1022", "#1a1e3a", "#232846", "#49558e", "#2c3257"], "moon": ["#cfd3e9", "#8890c8", "#acb1d8"]},
    look: {"haze": {"color": "#2f3558", "strength": 0.6}, "bloom": {"strength": 0.75, "threshold": 0.5, "radius": 36}, "rays": {"x": 0.5, "y": 0.2, "color": "#8890c8", "strength": 0, "length": 0.7}, "grade": {"exposure": 0, "contrast": -0.02, "saturation": -0.15, "tint": "#24294a", "tintAmount": 0.06}, "vignette": 0.45, "fog": {"color": "#3a4070", "density": 0.35, "top": 0.6, "bottom": 1}},
    lights: [sun(-90, "#8890c8", 0.75, 0.8)], autoLights: true },
  { id: "cheerful", group: "mood", label: "Cheerful", note: "Bright saturated blue sky with white clouds, crisp sun from the upper left, vivid green grass.", bg: "#42a8ee",
    pal: {"tint": "#3b7491", "mix": 0.62, "dark": 0.22, "haze": "#7baed0", "sky": ["#1e8ee8", "#2c9cec", "#58b4f0", "#a8d8f8"], "cloud": ["#2f96e2", "#4face6", "#c2e2f3"], "mountains": ["#142133", "#344649", "#3689cc", "#99cdf2", "#3b9acd"], "moon": ["#fffdf6", "#fffbe8", "#fffcef"]},
    look: {"haze": {"color": "#7baed0", "strength": 0.2}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.3, "y": 0.15, "color": "#fffbe8", "strength": 0.1, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.1, "saturation": 0.3, "tint": "#3b7491", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-117, "#fffbe8", 0.75, 1)], autoLights: true },
  { id: "jolly", group: "mood", label: "Jolly", note: "Warm cream-gold sky, sun behind the stone, flowers in the grass, everything glowing and soft.", bg: "#f9d2a3",
    pal: {"tint": "#bd966c", "mix": 0.62, "dark": 0.11, "haze": "#e2c4a4", "sky": ["#f0bc80", "#f8cc98", "#fad8ae", "#fbe4c4"], "cloud": ["#f0c28c", "#f9d5ac", "#fce9cb"], "mountains": ["#552f1f", "#8b602e", "#dcab70", "#fdf1e0", "#f7cfa6"], "moon": ["#fffbf1", "#fff4dc", "#fff7e6"]},
    look: {"haze": {"color": "#e2c4a4", "strength": 0.4}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.55, "y": 0.35, "color": "#fff4dc", "strength": 0.4, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.04, "saturation": 0.2, "tint": "#bd966c", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-76, "#fff4dc", 0.75, 1), point("Glow", 0.55, 0.35, "#fff4dc", 800, 0.4, 0.7)], autoLights: true },
  { id: "tranquility", group: "mood", label: "Tranquility", note: "Soft pastel day, a faint rainbow, light pink-grey clouds, gentle green: calm and airy.", bg: "#cec4be",
    pal: {"tint": "#b3a98e", "mix": 0.62, "dark": 0.09, "haze": "#d2c8b2", "sky": ["#b8b0b0", "#c8bcb8", "#d4ccc4", "#e4dccc"], "cloud": ["#c6bbaa", "#d2cabe", "#ece3d3"], "mountains": ["#615748", "#9d9680", "#c2b988", "#fcdfc3", "#cdc5af"], "moon": ["#fffbf4", "#fff4e4", "#fff7ec"]},
    look: {"haze": {"color": "#d2c8b2", "strength": 0.5}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.5, "y": 0.3, "color": "#fff4e4", "strength": 0.15, "length": 0.7}, "grade": {"exposure": 0, "contrast": -0.06, "saturation": 0.05, "tint": "#b3a98e", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-90, "#fff4e4", 0.75, 1)], autoLights: true },
  { id: "epicness", group: "mood", label: "Epicness", note: "Blazing red-orange sunset under a purple sky: the sun on the horizon, long light along the road.", bg: "#852738",
    pal: {"tint": "#45233b", "mix": 0.62, "dark": 0.32, "haze": "#b76c44", "sky": ["#22123a", "#4a1440", "#c03a30", "#ffa048"], "cloud": ["#411541", "#9f3236", "#ffaa54"], "mountains": ["#0f0e24", "#201339", "#2c1843", "#f8bc76", "#511e43"], "moon": ["#ffe6c6", "#ffc070", "#ffd39b"]},
    look: {"haze": {"color": "#b76c44", "strength": 0.4}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.25, "y": 0.8, "color": "#ffc070", "strength": 0.65, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.2, "saturation": 0.3, "tint": "#45233b", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(135, "#ffc070", 0.75, 1), point("Glow", 0.25, 0.8, "#ffc070", 800, 0.4, 0.7)], autoLights: true },
  { id: "fury", group: "mood", label: "Fury", note: "Everything blood red: burning sky, red haze, black-red stones, harsh light from low left.", bg: "#951416",
    pal: {"tint": "#781915", "mix": 0.62, "dark": 0.32, "haze": "#bf321d", "sky": ["#5a0a10", "#7a1014", "#b01818", "#e04020"], "cloud": ["#761215", "#ab1918", "#e94525"], "mountains": ["#310909", "#4a1112", "#6d1616", "#f34e2f", "#9e1a18"], "moon": ["#ffb9ac", "#ff5030", "#ff846e"]},
    look: {"haze": {"color": "#bf321d", "strength": 0.6}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.25, "y": 0.8, "color": "#ff5030", "strength": 0.3, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.25, "saturation": 0.25, "tint": "#781915", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(135, "#ff5030", 0.75, 1), point("Glow", 0.25, 0.8, "#ff5030", 800, 0.4, 0.7)], autoLights: true },
  { id: "fear", group: "mood", label: "Fear", note: "Cold blue moonlit night: a small full moon, frosty pale ground, one tiny warm light far away.", bg: "#1c304a",
    pal: {"tint": "#24364f", "mix": 0.68, "dark": 0.32, "haze": "#263c57", "sky": ["#141f34", "#1a2c44", "#1e3450", "#2c4460"], "cloud": ["#1b2d46", "#203652", "#607590"], "mountains": ["#131f31", "#172941", "#1c304b", "#9c999c", "#263b57"], "moon": ["#eff6ff", "#d8e8ff", "#e4efff"]},
    look: {"haze": {"color": "#263c57", "strength": 0.4}, "bloom": {"strength": 0.75, "threshold": 0.5, "radius": 36}, "rays": {"x": 0.4, "y": 0.12, "color": "#d8e8ff", "strength": 0.1, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.15, "saturation": -0.05, "tint": "#24364f", "tintAmount": 0.06}, "vignette": 0.45, "fog": {"density": 0}},
    lights: [sun(-103, "#d8e8ff", 0.75, 0.8), point("Moon", 0.4, 0.12, "#e8f0ff", 300, 0.5, 0.9), point("Lantern", 0.37, 0.62, "#ff9a4a", 140, 1.0, 0.6)], autoLights: true },
  { id: "mysterious", group: "mood", label: "Mysterious", note: "Deep blue night with green-cyan aurora glowing behind the stones, violet shadows.", bg: "#1e327f",
    pal: {"tint": "#213165", "mix": 0.68, "dark": 0.32, "haze": "#208da5", "sky": ["#141a5a", "#1e2a74", "#1f3a8a", "#20c0c8"], "cloud": ["#20286f", "#1f3d8d", "#25caca"], "mountains": ["#130c24", "#261639", "#242363", "#21bfcd", "#1f4495"], "moon": ["#acf3ec", "#30e0d0", "#6ee9de"]},
    look: {"haze": {"color": "#208da5", "strength": 0.45}, "bloom": {"strength": 0.75, "threshold": 0.5, "radius": 36}, "rays": {"x": 0.2, "y": 0.35, "color": "#30e0d0", "strength": 0.2, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.12, "saturation": 0.25, "tint": "#213165", "tintAmount": 0.06}, "vignette": 0.45, "fog": {"density": 0}},
    lights: [sun(-146, "#30e0d0", 0.75, 0.8), point("Glow", 0.2, 0.35, "#30e0d0", 800, 0.4, 0.7)], autoLights: true },
  { id: "barren", group: "mood", label: "Barren / lifeless", note: "Flat grey overcast, no colour left, dusty ground, soft directionless light.", bg: "#7e8587",
    pal: {"tint": "#797d7d", "mix": 0.62, "dark": 0.17, "haze": "#919697", "sky": ["#6e7676", "#788082", "#848a8c", "#9aa0a0"], "cloud": ["#788082", "#858c8d", "#aab0b0"], "mountains": ["#464646", "#676561", "#798182", "#bbbfbf", "#888f90"], "moon": ["#eceeee", "#d0d4d4", "#dee1e1"]},
    look: {"haze": {"color": "#919697", "strength": 0.65}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.5, "y": 0.1, "color": "#d0d4d4", "strength": 0, "length": 0.7}, "grade": {"exposure": 0, "contrast": -0.08, "saturation": -0.6, "tint": "#797d7d", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-90, "#d0d4d4", 0.2, 1)], autoLights: true },
  { id: "day-clear", group: "time", label: "Clear day", note: "Blue sky, white clouds, bright noon sun: fresh greens and crisp shadows.", bg: "#77aee4",
    pal: {"tint": "#5b7258", "mix": 0.62, "dark": 0.21, "haze": "#9ab6b0", "sky": ["#4a8ed8", "#62a0e0", "#8cbce8", "#bcdcf0"], "cloud": ["#5e90b0", "#83afc5", "#d0e5ee"], "mountains": ["#1f2617", "#414e29", "#566b3f", "#dbf5f7", "#6d9072"], "moon": ["#fffdf6", "#fffbe8", "#fffcef"]},
    look: {"haze": {"color": "#9ab6b0", "strength": 0.25}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.45, "y": 0.05, "color": "#fffbe8", "strength": 0.05, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.08, "saturation": 0.2, "tint": "#5b7258", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-90, "#fffbe8", 0.75, 1)], autoLights: true },
  { id: "deep-night", group: "time", label: "Deep night", note: "Almost black night: shapes barely readable, a few faint blue glints.", bg: "#0a0f1a",
    pal: {"tint": "#0a111b", "mix": 0.68, "dark": 0.39, "haze": "#0f1722", "sky": ["#04070e", "#080c16", "#0c121e", "#121a26"], "cloud": ["#090e18", "#0d131f", "#253143"], "mountains": ["#000609", "#060d14", "#0b111b", "#182531", "#0e1622"], "moon": ["#b9c3cf", "#506888", "#8495ac"]},
    look: {"haze": {"color": "#0f1722", "strength": 0.3}, "bloom": {"strength": 0.75, "threshold": 0.5, "radius": 36}, "rays": {"x": 0.5, "y": 0.1, "color": "#506888", "strength": 0, "length": 0.7}, "grade": {"exposure": -0.15, "contrast": 0.1, "saturation": -0.1, "tint": "#0a111b", "tintAmount": 0.06}, "vignette": 0.45, "fog": {"density": 0}},
    lights: [sun(-90, "#506888", 0.75, 0.8)], autoLights: true },
  { id: "blue-night", group: "time", label: "Blue night", note: "Moonlit blue night: navy sky with stars, blue reflections in the water, cool soft rims.", bg: "#112a50",
    pal: {"tint": "#0b253b", "mix": 0.68, "dark": 0.35, "haze": "#163a63", "sky": ["#0a1a2c", "#0e2440", "#143060", "#1e4478"], "cloud": ["#0d243e", "#132f5a", "#3a6297"], "mountains": ["#04131b", "#071d29", "#0b2539", "#19538d", "#102c4d"], "moon": ["#cadcf3", "#7aa8e0", "#a2c2e9"]},
    look: {"haze": {"color": "#163a63", "strength": 0.4}, "bloom": {"strength": 0.75, "threshold": 0.5, "radius": 36}, "rays": {"x": 0.6, "y": 0.1, "color": "#7aa8e0", "strength": 0, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.08, "saturation": 0.1, "tint": "#0b253b", "tintAmount": 0.06}, "vignette": 0.45, "fog": {"density": 0}},
    lights: [sun(-77, "#7aa8e0", 0.75, 0.8)], autoLights: true },
  { id: "autumn-day", group: "time", label: "Autumn day", note: "Yellow-gold leaves under a pale mint sky, warm sun from the left, soft olive shadows.", bg: "#bcdec4",
    pal: {"tint": "#7a7544", "mix": 0.62, "dark": 0.2, "haze": "#b6ba84", "sky": ["#a8d4c8", "#b4dcc8", "#c4e0c0", "#d8e8b8"], "cloud": ["#a4bc99", "#bccc9c", "#e4ebb6"], "mountains": ["#2b2711", "#5a4820", "#80702b", "#c1d3ad", "#a89f49"], "moon": ["#fffadf", "#fff2b0", "#fff6c8"]},
    look: {"haze": {"color": "#b6ba84", "strength": 0.3}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.2, "y": 0.2, "color": "#fff2b0", "strength": 0.15, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.06, "saturation": 0.25, "tint": "#7a7544", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-131, "#fff2b0", 0.75, 1)], autoLights: true },
  { id: "overcast", group: "time", label: "Overcast", note: "Grey-blue cloud cover: soft even light, muted greens, very weak shadows.", bg: "#90aabc",
    pal: {"tint": "#466375", "mix": 0.62, "dark": 0.24, "haze": "#88a1ae", "sky": ["#6c88a0", "#84a0b4", "#9cb4c4", "#b4c8d2"], "cloud": ["#6d8a9e", "#86a2b4", "#c0d2db"], "mountains": ["#142731", "#2a4052", "#37586c", "#b1d9e4", "#52788e"], "moon": ["#f1f6f9", "#dce8f0", "#e6eff4"]},
    look: {"haze": {"color": "#88a1ae", "strength": 0.5}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.5, "y": 0.1, "color": "#dce8f0", "strength": 0, "length": 0.7}, "grade": {"exposure": 0, "contrast": -0.04, "saturation": -0.12, "tint": "#466375", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-90, "#dce8f0", 0.25, 1)], autoLights: true },
  { id: "rain", group: "time", label: "Rain", note: "Dark teal-grey rain: wet cool light, low contrast, mist over the water.", bg: "#63787a",
    pal: {"tint": "#425b60", "mix": 0.62, "dark": 0.26, "haze": "#6a7e83", "sky": ["#4a5e64", "#5a6e72", "#6c8282", "#82969a"], "cloud": ["#50666b", "#647d7f", "#92a7aa"], "mountains": ["#0c2325", "#2a3d43", "#39545b", "#9fbbba", "#537179"], "moon": ["#e3ecec", "#b8d0d0", "#cddede"]},
    look: {"haze": {"color": "#6a7e83", "strength": 0.6}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.5, "y": 0.1, "color": "#b8d0d0", "strength": 0, "length": 0.7}, "grade": {"exposure": 0, "contrast": -0.03, "saturation": -0.15, "tint": "#425b60", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"color": "#90a8aa", "density": 0.35, "top": 0.6, "bottom": 1}},
    lights: [sun(-90, "#b8d0d0", 0.2, 1)], autoLights: true },
  { id: "sunset-glow", group: "time", label: "Sunset glow", note: "The sun behind the tree: orange-gold everything, a hot glow through the leaves, warm haze.", bg: "#f4b860",
    pal: {"tint": "#b17637", "mix": 0.62, "dark": 0.16, "haze": "#e2b97d", "sky": ["#e08a30", "#f0a848", "#f8c878", "#fce4b0"], "cloud": ["#e2973c", "#f1ba6a", "#fde8b5"], "mountains": ["#3b2608", "#924c15", "#c26f20", "#fbebbe", "#e29b49"], "moon": ["#fff9e6", "#fff0c0", "#fff4d3"]},
    look: {"haze": {"color": "#e2b97d", "strength": 0.55}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.6, "y": 0.4, "color": "#fff0c0", "strength": 0.6, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.1, "saturation": 0.25, "tint": "#b17637", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-56, "#fff0c0", 0.75, 1), point("Glow", 0.6, 0.4, "#fff0c0", 800, 0.4, 0.7)], autoLights: true },
  { id: "gloomy", group: "time", label: "Gloomy", note: "Dark green-grey stormy day, a pale white sky, heavy dark foliage, little colour.", bg: "#bfcfcf",
    pal: {"tint": "#494e47", "mix": 0.62, "dark": 0.27, "haze": "#a1a8a4", "sky": ["#9cb0b0", "#b4c6c6", "#cad8d8", "#dce6e4"], "cloud": ["#8b9894", "#a7b2b0", "#e0e9e7"], "mountains": ["#10120a", "#1d1f15", "#2b2c21", "#f2f9f9", "#545a52"], "moon": ["#f6f9f8", "#e8f0ee", "#eff4f3"]},
    look: {"haze": {"color": "#a1a8a4", "strength": 0.4}, "bloom": {"strength": 0.45, "threshold": 0.65, "radius": 36}, "rays": {"x": 0.5, "y": 0.1, "color": "#e8f0ee", "strength": 0, "length": 0.7}, "grade": {"exposure": 0, "contrast": 0.12, "saturation": -0.25, "tint": "#494e47", "tintAmount": 0.06}, "vignette": 0.28, "fog": {"density": 0}},
    lights: [sun(-90, "#e8f0ee", 0.3, 1)], autoLights: true },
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
  let s: Scene = { ...scene, frame: { ...scene.frame, bg: set.bg }, look: applyPatch(scene.look, set.look), autoLights: set.autoLights, lights: set.lights.map((q) => lightFrom(q, scene.frame.w, scene.frame.h)), mapLight: { ...(scene.mapLight ?? {}), tint: set.pal?.tint ?? set.bg } };      // object maps: the shadow side takes the setup's colour
  if (recolour && set.pal) for (const g of generators(s)) { const a = g.gen!.asset; if (ASSETS[a as keyof typeof ASSETS]) s = regenerate(s, g.id, { colors: paletteColors(a, set.pal) }); }
  return s;
}
