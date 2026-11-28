// Library categories (Stage 3): parent categories (Trees, Plants, Rocks, Sky, Mountains, Water, Fire, Buildings, Props, My art) with child
// kinds. A kind = a built-in asset + options + its own colours (from the reference images), or one of your SVG assets tagged with that category.
// Kinds with piece = true are placed as one piece by the Place tool (a single peak, a pond) instead of a full-width layer.
import type { AssetId, UserAsset } from "../core/types";
import { THEMES, mix, type ThemeId } from "./themes";

export interface Kind { id: string; label: string; asset: AssetId; opts?: Record<string, number | string | boolean>; colors?: string[]; size?: number; piece?: boolean; river?: boolean; note?: string }
export interface Category { id: string; label: string; kinds: Kind[] }
const K = (id: string, label: string, asset: AssetId, more: Partial<Kind> = {}): Kind => ({ id, label, asset, ...more });

export const CATEGORIES: Category[] = [
  { id: "trees", label: "Trees", kinds: [
    K("pine", "Pine", "pine"), K("roundtree", "Round tree", "roundtree"),
    K("autumn-tree", "Autumn tree", "roundtree", { colors: ["#8a3b1c", "#c8642a", "#f2a641", "#5a3a26", "#8a6040"] }),
    K("blossom-tree", "Blossom tree", "roundtree", { colors: ["#b9577e", "#e48aae", "#ffd0e2", "#5a3a26", "#8a6040"] }),
    K("dark-pine", "Silhouette pine", "pine", { colors: ["#140c2e", "#1e1440", "#2e2058", "#120a24", "#1a1030"], note: "dark pines in front of a glowing sky (purple mountains reference)" }),
    K("snowy-pine", "Snowy pine", "pine", { opts: { snow: true } }) ] },
  { id: "plants", label: "Plants", kinds: [K("bush", "Bush", "bush"), K("grass", "Grass", "grass"), K("flowers", "Flowers", "flowers"), K("cactus", "Cactus", "cactus")] },
  { id: "rocks", label: "Rocks", kinds: [K("rock", "Rocks", "rock"), K("round-rock", "Round boulder", "rock", { opts: { style: "round" } }), K("faceted-rock", "Faceted rock", "rock", { opts: { style: "faceted" } }), K("mossy-rock", "Mossy rock", "rock", { opts: { moss: true, style: "round" } })] },
  { id: "sky", label: "Sky", kinds: [K("sky", "Sky", "sky"), K("cloud", "Clouds", "cloud"), K("stars", "Stars", "stars"), K("moon", "Moon / sun", "moon"),
    K("dusk-sky", "Magenta dusk sky", "sky", { colors: ["#1a0a50", "#6a20a0", "#d050b0", "#ff9ad0"] }), K("teal-night-sky", "Teal night sky", "sky", { colors: ["#04303e", "#08506a", "#147088", "#1f7a94"] }),
    K("sky-glow", "Sky glow (piece)", "sky", { piece: true, colors: ["#ff6aa8", "#ff9ac0", "#ffd0e0", "#fff0c0"], note: "a soft patch of light: behind a city, on the horizon" })] },
  { id: "mountains", label: "Mountains", kinds: [
    K("alps", "Snowy peaks", "mountains"),
    K("purple-ranges", "Purple ranges", "mountains", { opts: { snow: false, layers: 3 }, colors: ["#20104a", "#4a2490", "#9a5ad0", "#ffd0f0", "#7a4ab8"], note: "layered violet ridges fading into a pink haze (18bd)" }),
    K("volcano", "Volcano (Fuji)", "mountains", { opts: { style: "fuji", layers: 1 }, colors: ["#2a1a60", "#4a3a90", "#8a70c8", "#fff0f8", "#c8b0e8"], note: "one wide cone with a dripping snow cap (c14d)" }),
    K("crags", "Rocky crags", "mountains", { opts: { style: "crags", snow: false }, colors: ["#3a3448", "#5c556e", "#9890a8", "#e8e4f0", "#7a7290"] }),
    K("one-peak", "Single peak (piece)", "mountains", { piece: true }),
    K("hills", "Rolling hills", "hills"),
    K("misty-hills", "Misty teal hills", "hills", { opts: { layers: 3, amp: 0.4 }, colors: ["#0a4a58", "#147088", "#3a9aa8", "#1f7994"], note: "soft teal layers (162077)" }),
    K("hill-mound", "Hill mound (piece)", "hills", { piece: true }) ] },
  { id: "water", label: "Water", kinds: [
    K("lake", "Lake", "water"),
    K("mirror-lake", "Mirror lake", "water", { opts: { reflect: 0.95, ripple: 2, glints: 0.5 }, note: "still water, a clear mirror (Fuji lake reference)" }),
    K("night-lake", "Glinting night lake", "water", { opts: { reflect: 0.7, ripple: 8, glints: 2.2 }, colors: ["#3a4a9a", "#0e1640", "#c8d4ff", "#e0e8ff"] }),
    K("pond", "Pond (piece)", "water", { piece: true, opts: { reflect: 0.75, ripple: 4 } }),
    K("river", "River (draw it)", "water", { river: true, opts: { reflect: 0.6, ripple: 5, flow: "path" }, note: "Path scatter (M): draw the river from far to near, it widens toward you (4c98 valley)" }) ] },
  { id: "roads", label: "Roads & paths", kinds: [
    K("road", "Road", "road"), K("city-road", "City road + sidewalks", "road", { opts: { sidewalk: true } }), K("country-road", "Country road", "road", { opts: { lines: false }, colors: ["#6a6458", "#e8e0d0", "#e8e0d0", "#8a8270", "#4a4438", "#b8b098"] }),
    K("dirtpath", "Dirt path", "dirtpath"), K("sand-path", "Sand path", "dirtpath", { opts: { ruts: false }, colors: ["#e2c890", "#c8a870", "#b89060", "#f0e0c0", "#a08050", "#8ab060"] }),
    K("forest-trail", "Forest trail", "dirtpath", { opts: { detail: 1.8 }, colors: ["#7a5a3a", "#5a4028", "#4a3220", "#8a8a80", "#3a2a1a", "#3f7a33"] }),
    K("bricks", "Brick path", "bricks"), K("cobble", "Cobblestones", "bricks", { opts: { style: "cobble" }, colors: ["#8a8a90", "#a4a4aa", "#6e6e76", "#4a4a50", "#7a7a80"] }),
    K("river-band", "River", "water", { river: true, opts: { reflect: 0.6, ripple: 5, flow: "path" } }) ] },
  { id: "fire", label: "Fire", kinds: [K("campfire", "Campfire", "fire"), K("bonfire", "Bonfire", "fire", { opts: { style: "bonfire", embers: 14 }, size: 150 }), K("torch", "Torch", "fire", { opts: { style: "torch", embers: 3 }, size: 50 }),
    K("candle", "Candle", "fire", { opts: { style: "candle", embers: 0, flicker: 0.35 }, size: 26 }), K("magic-fire", "Magic fire", "fire", { colors: ["#1c4fe8", "#3ea0ff", "#9ae0ff", "#f0fbff", "#4a3a5a", "#2a2238", "#7a8090", "#4b505a"] }), K("flame", "Flame only", "fire", { opts: { style: "flame" } })] },
  { id: "buildings", label: "Buildings", kinds: [K("building", "Mixed", "building"), K("houses", "Houses", "building", { opts: { style: "house" } }), K("apartments", "Apartments", "building", { opts: { style: "apartment" } }),
    K("towers", "Towers", "building", { opts: { style: "tower" } }), K("skyline", "Skyline", "skyline"), K("tower-block", "Tower block (piece)", "skyline", { piece: true })] },
  { id: "props", label: "Props", kinds: [K("lamp", "Street lamp", "lamp"), K("double-lamp", "Double lamp", "lamp", { opts: { style: "double" } }), K("modern-lamp", "Modern lamp", "lamp", { opts: { style: "modern" } }),
    K("bench", "Bench", "bench"), K("fence", "Iron fence", "fence"), K("picket", "Picket fence", "fence", { opts: { style: "picket" } }), K("tent", "Tent", "tent")] },
];
export const MYART = "myart";
export const CAT_LABEL: Record<string, string> = { ...Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label])), [MYART]: "My art" };
export const kindById = (id: string | null) => (id ? CATEGORIES.flatMap((c) => c.kinds).find((k) => k.id === id) ?? null : null);
// a user asset's category: what the user picked, else from what it is (plants -> trees, sky -> sky, solid -> my art)
export const userCat = (a: UserAsset) => a.cat ?? MYART;
export function catOf(asset: AssetId, user?: UserAsset): string {
  if (user) return userCat(user);
  return CATEGORIES.find((c) => c.kinds.some((k) => k.asset === asset && !k.opts && !k.colors && !k.piece && !k.river))?.id ?? CATEGORIES.find((c) => c.kinds.some((k) => k.asset === asset))?.id ?? MYART;
}
// a kind's colours at a time of day: as drawn by day, pulled toward the theme tint otherwise
export function kindColors(k: Kind, theme: ThemeId): string[] | null {
  if (!k.colors) return null;
  if (theme === "day") return [...k.colors];
  const T = THEMES[theme], dk = (c: string) => mix(mix(c, T.tint, T.mix * 0.6), "#000000", T.dark * 0.8);
  return k.colors.map(dk);
}
// a drawn river line (far -> near) as a shore polygon: narrow far away, wide near the viewer
export function riverPolygon(path0: [number, number][], near: number): [number, number][] {
  if (path0.length < 2) return path0;
  const path: [number, number][] = [];      // smooth the drawn line first (Catmull-Rom), so the banks curve
  for (let i = 0; i < path0.length - 1; i++) {
    const p0 = path0[Math.max(0, i - 1)], p1 = path0[i], p2 = path0[i + 1], p3 = path0[Math.min(path0.length - 1, i + 2)];
    for (let k = 0; k < 8; k++) { const t = k / 8, t2 = t * t, t3 = t2 * t; path.push([0, 1].map((d) => 0.5 * (2 * p1[d] + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3)) as [number, number]); }
  }
  path.push(path0[path0.length - 1]);
  const ys = path.map((q) => q[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), L: [number, number][] = [], R: [number, number][] = [];
  for (let i = 0; i < path.length; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const t = y1 > y0 ? (path[i][1] - y0) / (y1 - y0) : 1, w = (near * (0.08 + 0.92 * t * t)) / 2, nx = -dy / l, ny = dx / l;
    L.push([path[i][0] + nx * w, path[i][1] + ny * w]); R.push([path[i][0] - nx * w, path[i][1] - ny * w]);
  }
  return [...L, ...R.reverse()];
}
