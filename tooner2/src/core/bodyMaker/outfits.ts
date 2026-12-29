// 👗 The clothes library of the Body Creator: outfits as lists of settings (no drawings), so each one is drawn new for every body, style and
// proportion. An outfit is only a start: every piece of it can be changed, taken off or mixed with another one.
import { styleOf, type Bit, type BodyCols, type BodySpec, type Bottom, type Shoe, type Top, type Wear } from "./styles";

export interface Outfit { id: string; n: string; g: string; top: Top; bottom: Bottom; shoe: Shoe; tuck?: boolean; sl?: Record<string, number>; col: Partial<BodyCols>; wear?: Wear; own?: boolean }
export const GROUPS = ["Everyday", "Countries", "Work", "Party and formal", "Sport and home"] as const;
const o = (g: string, id: string, n: string, t: [Top, Bottom, Shoe, boolean?], c: [string, string, string, Partial<BodyCols>?], wear?: Wear, sl?: Record<string, number>): Outfit => ({ id, n, g, top: t[0], bottom: t[1], shoe: t[2], ...(t[3] ? { tuck: true } : {}), col: { top: c[0], bottom: c[1], shoe: c[2], ...c[3] }, ...(wear ? { wear } : {}), ...(sl ? { sl } : {}) });
const [E, C, W, P, S] = GROUPS;
export const OUTFITS: Outfit[] = [
  o(E, "tee", "T-shirt and jeans", ["tee", "trousers", "sneaker"], ["#d9553f", "#3f5f8a", "#f1efe9"]),
  o(E, "hoodie", "Hoodie", ["long", "trousers", "sneaker"], ["#5a7a4a", "#33363f", "#e8e4da"], { hood: true, bits: ["pouch"] }),
  o(E, "stripes", "Striped top", ["long", "trousers", "flat"], ["#f3f1ea", "#2d3556", "#8a3a2c"], { sleeve: 0.72, legLen: 0.82, cut: "slim", pat: { top: { k: "stripes", c: "#2d3556" } } }),
  o(E, "denim", "Denim jacket", ["tee", "trousers", "boot"], ["#f1efe9", "#2f3a4f", "#5a3a26", { over: "#5f86b0", acc2: "#4d7199", acc: "#e8d9a8" }], { over: { len: 0, sleeve: 0.96, front: "open", collar: "lapel", buttons: true } }),
  o(E, "cardigan", "Cardigan and skirt", ["tee", "skirt", "flat", true], ["#f7efe0", "#a5483c", "#6b3a2a", { over: "#d9a53a", acc: "#7a4a2c", acc2: "#d9a53a" }], { over: { len: 0, sleeve: 0.96, front: "open", collar: "none", buttons: true } }),
  o(E, "crop", "Crop top, wide trousers", ["tee", "trousers", "sneaker"], ["#e07fae", "#4a5a76", "#f1efe9"], { crop: 0.45, sleeve: 0.24, cut: "wide" }),
  o(E, "summer", "Summer dress", ["tank", "skirt", "sandal", true], ["#f0b8a0", "#f0b8a0", "#8a5a3a", { trim: "#f7e6c8" }], { neck: "square", pat: { top: { k: "dots", c: "#ffffff", s: 0.9 }, bottom: { k: "dots", c: "#ffffff", s: 0.9 } } }, { skL: 62, skF: 68 }),
  o(E, "flannel", "Checked shirt", ["shirt", "trousers", "boot"], ["#b8323f", "#3b4a63", "#4a342c"], { pat: { top: { k: "grid", c: "#5a1620", s: 1.1 } } }),
  o(E, "winter", "Winter coat and scarf", ["long", "trousers", "boot"], ["#c9c2b2", "#33363f", "#3a2a22", { over: "#7a4a35", acc: "#e2b44a", acc2: "#64392a" }], { over: { len: 0.3, sleeve: 0.97, front: "closed", collar: "none", buttons: true }, bits: ["scarf"] }),
  o(E, "puffer", "Winter jacket with hood", ["long", "trousers", "boot"], ["#30343f", "#4a5a76", "#6b4a2c", { over: "#e2703a", acc: "#f3e6d0" }], { over: { len: 0, sleeve: 0.97, front: "closed", collar: "fur" }, bits: ["zip"] }),
  o(E, "shortskid", "Shorts and socks", ["tee", "shorts", "sneaker"], ["#3f8f8a", "#c9a86a", "#b8323f", { sock: "#f1efe9", acc: "#f4c542" }], { bits: ["socks", "number"] }),
  o(E, "overalls", "Dungarees", ["tee", "trousers", "boot"], ["#e8b43a", "#4a6f9a", "#7a4a2c"], { cut: "wide", bits: ["bib"] }),

  o(C, "kameez-m", "Pakistan: shalwar kameez", ["long", "trousers", "sandal"], ["#8fae9a", "#f3efe4", "#6b3f26", { over: "#3d4f49", acc: "#d8c48a", acc2: "#3d4f49" }], { neck: "high", cut: "balloon", tail: { len: 0.46, flare: 1.04, slit: true }, over: { len: 0, sleeve: 0, front: "open", collar: "none", buttons: true } }),
  o(C, "kameez-w", "Pakistan: kameez and dupatta", ["long", "trousers", "flat"], ["#c2456f", "#f0d9a0", "#c9963a", { acc: "#f0c65a" }], { neck: "round", sleeve: 0.76, cut: "balloon", tail: { len: 0.5, flare: 1.18, slit: true }, bits: ["shawl", "border"] }),
  o(C, "kurta", "India: kurta", ["long", "trousers", "sandal"], ["#e58a2c", "#f6f1e4", "#7a4a2c", { acc: "#8a2f1f" }], { neck: "high", cut: "slim", tail: { len: 0.42, flare: 1.05, slit: true }, bits: ["border"] }),
  o(C, "sari", "India: sari", ["tee", "skirt", "sandal", false], ["#7a1f4a", "#d8412f", "#c9963a", { acc: "#e2563f", trim: "#f0c65a" }], { crop: 0.5, sleeve: 0.24, bits: ["shawl", "necklace"] }, { skL: 100, skF: 28 }),
  o(C, "thobe", "Arabia: thobe", ["long", "trousers", "sandal"], ["#f7f5ef", "#f7f5ef", "#7a4a2c"], { neck: "high", tail: { len: 0.93, flare: 1.12 } }),
  o(C, "abaya", "Arabia: abaya", ["long", "trousers", "flat"], ["#26242c", "#26242c", "#1c1a20", { acc: "#c9a04a" }], { sleeveW: 2.2, tail: { len: 0.95, flare: 1.4 }, bits: ["border"] }),
  o(C, "djellaba", "Morocco: djellaba", ["long", "trousers", "flat"], ["#b98a4e", "#b98a4e", "#e2b44a", { acc: "#7a4a24" }], { sleeveW: 2, hood: true, tail: { len: 0.88, flare: 1.18 }, bits: ["zip"], pat: { top: { k: "vstripes", c: "#a5763d", s: 0.8 } } }),
  o(C, "kimono", "Japan: kimono", ["tee", "shorts", "sandal"], ["#f3efe6", "#4a5fa8", "#8a5a3a", { over: "#4a5fa8", acc: "#d8412f" }], { over: { len: 0.86, sleeve: 0.84, wide: 4.4, front: "cross", collar: "band" }, bits: ["sash"], pat: { over: { k: "dots", c: "#e9c0cf", s: 1.6 } } }),
  o(C, "hanbok", "Korea: hanbok", ["long", "skirt", "flat", false], ["#f4e3b0", "#c8405f", "#f1efe9", { over: "#f4e3b0", acc: "#8a3fa0" }], { crop: 0.02, sleeveW: 2.4, bits: ["bow"] }, { skL: 100, skF: 100 }),
  o(C, "qipao", "China: qipao", ["tee", "shorts", "flat"], ["#b8202f", "#b8202f", "#2a1a1a", { acc: "#e8c25a" }], { neck: "high", sleeve: 0.2, tail: { len: 0.72, flare: 0.96, slit: true }, bits: ["border"] }),
  o(C, "aodai", "Vietnam: áo dài", ["long", "trousers", "flat"], ["#6fb8c4", "#f7f5ef", "#f1efe9"], { neck: "high", cut: "wide", tail: { len: 0.82, flare: 1.02, slit: true } }),
  o(C, "kilt", "Scotland: kilt", ["shirt", "skirt", "flat", true], ["#f7f5ef", "#9a2430", "#1e1c20", { over: "#22242c", sock: "#f1efe9", acc: "#d8c48a", acc2: "#22242c" }], { over: { len: 0, sleeve: 0.95, front: "open", collar: "lapel" }, bits: ["socks", "tie"], pat: { bottom: { k: "grid", c: "#1f4a3a", s: 1.1 } } }, { skL: 46 }),
  o(C, "dirndl", "Germany: dirndl", ["tee", "skirt", "flat", true], ["#f7f5ef", "#2f6a4a", "#2a1a1a", { over: "#8a2432", acc: "#e9dfc8", acc2: "#8a2432" }], { neck: "square", sleeve: 0.22, sleeveW: 1.5, over: { len: 0, sleeve: 0, front: "open", collar: "none", buttons: true }, bits: ["apron"] }, { skL: 62, skF: 80 }),
  o(C, "lederhosen", "Germany: lederhosen", ["shirt", "shorts", "boot", true], ["#f7f5ef", "#7a4f2c", "#4a2f1c", { sock: "#e9e2cf", acc: "#5a3a1e" }], { bits: ["braces", "socks"], pat: { top: { k: "grid", c: "#d8737a", s: 0.7 } } }),
  o(C, "sarafan", "Russia: sarafan", ["long", "skirt", "boot", false], ["#f7f1e6", "#b8202f", "#7a2a1c", { over: "#b8202f", acc: "#e8c25a" }], { sleeveW: 1.7, bits: ["border"], over: { len: 0.7, sleeve: 0, front: "closed", collar: "band" } }, { skL: 100, skF: 60 }),
  o(C, "vyshyvanka", "Ukraine: vyshyvanka", ["long", "trousers", "boot"], ["#f7f5ef", "#3a4a6a", "#5a2a1c", { acc: "#c8303a" }], { neck: "v", sleeveW: 1.6, cut: "balloon", bits: ["sash", "yoke"] }),
  o(C, "dashiki", "West Africa: dashiki", ["tee", "trousers", "sandal"], ["#e2912c", "#2a2630", "#6b3f26", { acc: "#1f6a5a" }], { neck: "v", sleeve: 0.46, sleeveW: 2.6, tail: { len: 0.2, flare: 1.1 }, bits: ["yoke", "border"], pat: { top: { k: "checker", c: "#d87a1c", s: 0.8 } } }),
  o(C, "agbada", "Nigeria: agbada", ["long", "trousers", "flat"], ["#e9e2cf", "#4a6fb0", "#3a2a22", { over: "#4a6fb0", acc: "#f0d9a0" }], { over: { len: 0.52, sleeve: 0.86, wide: 5, front: "closed", collar: "none" }, bits: ["necklace"] }),
  o(C, "poncho", "Mexico: striped vest", ["shirt", "trousers", "boot", true], ["#f7f1e6", "#4a3a2c", "#7a4a2c", { over: "#c8402f", acc: "#2f8f7a", acc2: "#c8402f" }], { over: { len: 0, sleeve: 0, front: "open", collar: "none" }, bits: ["sash"], pat: { over: { k: "stripes", c: "#f0b83a", s: 1.1 } } }),

  o(W, "suit", "Office suit", ["shirt", "trousers", "flat", true], ["#f7f5ef", "#2d3344", "#2a1f1c", { over: "#2d3344", acc: "#a5303a", acc2: "#3a4156" }], { over: { len: 0, sleeve: 0.95, front: "open", collar: "lapel" }, bits: ["tie"] }),
  o(W, "secretary", "Office skirt", ["shirt", "skirt", "flat", true], ["#dfe6ee", "#3a3f4c", "#2a1f1c"], { sleeve: 0.72 }, { skF: 12, skL: 56 }),
  o(W, "doctor", "Doctor", ["shirt", "trousers", "flat"], ["#9fc4d8", "#4a5668", "#f1efe9", { over: "#f7f7f5", acc: "#a9b2ba", acc2: "#e6e9ea" }], { over: { len: 0.32, sleeve: 0.96, front: "open", collar: "lapel", buttons: true } }),
  o(W, "nurse", "Hospital scrubs", ["tee", "trousers", "sneaker"], ["#4fa3a0", "#4fa3a0", "#f1efe9"], { neck: "v", sleeve: 0.36, cut: "wide", bits: ["pocket"] }),
  o(W, "chef", "Chef", ["long", "trousers", "flat"], ["#f7f5ef", "#4a4e58", "#26242a", { over: "#f7f5ef", acc: "#3a3f4c" }], { over: { len: 0, sleeve: 0.96, front: "closed", collar: "stand", buttons: true }, pat: { bottom: { k: "checker", c: "#6a6e78", s: 0.5 } } }),
  o(W, "waiter", "Waiter", ["shirt", "trousers", "flat", true], ["#f7f5ef", "#26242a", "#1c1a1e", { over: "#26242a", acc: "#26242a", acc2: "#3a3840" }], { over: { len: 0, sleeve: 0, front: "open", collar: "lapel", buttons: true }, bits: ["bow"] }),
  o(W, "barista", "Shop apron", ["long", "trousers", "sneaker", true], ["#8a9a7a", "#33363f", "#6b4a35", { acc: "#4a342c" }], { sleeve: 0.62, bits: ["apron"] }),
  o(W, "builder", "Builder", ["long", "trousers", "boot"], ["#4a6f9a", "#6b5a45", "#c99a4a", { over: "#f28c1f", acc: "#f5f29a" }], { over: { len: 0, sleeve: 0, front: "open", collar: "none", bands: true }, bits: ["gloves"] }),
  o(W, "fire", "Firefighter", ["long", "trousers", "boot"], ["#c9a24a", "#c9a24a", "#26242a", { over: "#c9a24a", acc: "#eef08a", glove: "#3a3840" }], { cut: "wide", over: { len: 0.06, sleeve: 0.96, front: "closed", collar: "stand", bands: true }, bits: ["gloves"] }),
  o(W, "police", "Police", ["shirt", "trousers", "boot", true], ["#6f93c0", "#26304a", "#1c1a1e", { acc: "#1f2638", trim: "#d8b84a" }], { sleeve: 0.34, bits: ["tie", "pocket"] }),
  o(W, "farmer", "Farmer", ["shirt", "trousers", "boot"], ["#b8483a", "#4a6a8f", "#5a3a22"], { sleeve: 0.62, cut: "wide", bits: ["bib"], pat: { top: { k: "grid", c: "#7a2a22" } } }),
  o(W, "school", "School uniform", ["shirt", "skirt", "flat", true], ["#f7f5ef", "#2f4a6a", "#26242a", { over: "#2f4a6a", acc: "#b8323f", sock: "#f1efe9", acc2: "#2f4a6a" }], { over: { len: 0, sleeve: 0.95, front: "open", collar: "lapel" }, bits: ["tie", "socks"], pat: { bottom: { k: "grid", c: "#8aa0b8", s: 0.9 } } }),
  o(W, "schoolboy", "School, shorts", ["shirt", "shorts", "flat", true], ["#f7f5ef", "#5a5f6a", "#26242a", { over: "#8a2f3a", acc: "#26304a", acc2: "#8a2f3a", sock: "#5a5f6a" }], { sleeve: 0.95, over: { len: 0, sleeve: 0, front: "closed", collar: "lapel" }, bits: ["tie", "socks"] }),
  o(W, "judge", "Judge / graduate", ["shirt", "trousers", "flat"], ["#f7f5ef", "#26242a", "#1c1a1e", { over: "#22202a", acc: "#f7f5ef" }], { over: { len: 0.8, sleeve: 0.9, wide: 3.4, front: "closed", collar: "none" } }),

  o(P, "tux", "Tuxedo", ["shirt", "trousers", "flat", true], ["#fbfaf6", "#1f1e24", "#141318", { over: "#1f1e24", acc: "#1f1e24", acc2: "#3a3842" }], { over: { len: 0, sleeve: 0.95, front: "open", collar: "lapel" }, bits: ["bow"] }),
  o(P, "gown", "Evening gown", ["tank", "skirt", "flat", true], ["#7a1f3a", "#7a1f3a", "#c9a04a", { trim: "#e8c25a", acc: "#f3efe4" }], { neck: "v", bits: ["necklace"] }, { skL: 100, skF: 72 }),
  o(P, "cocktail", "Party dress", ["tank", "skirt", "flat", true], ["#26304a", "#26304a", "#b8323f", { trim: "#e8c25a", acc: "#e8c25a" }], { neck: "square", bits: ["sash"] }, { skL: 40, skF: 88 }),
  o(P, "prince", "Prince", ["long", "trousers", "boot"], ["#f7f5ef", "#f1ead8", "#4a2f1c", { over: "#2f4a9a", acc: "#e8c25a" }], { cut: "slim", over: { len: 0.04, sleeve: 0.96, front: "closed", collar: "stand", buttons: true }, bits: ["shawl", "sash"] }),
  o(P, "king", "King", ["long", "trousers", "boot"], ["#7a1f2c", "#3a2a4a", "#4a2f1c", { over: "#a5202f", acc: "#fbf6ea" }], { over: { len: 0.86, sleeve: 0.92, wide: 2.4, front: "open", collar: "fur" }, bits: ["necklace"] }),
  o(P, "groom", "Sherwani", ["long", "trousers", "flat"], ["#f3e6c8", "#a5303a", "#c9963a", { over: "#f3e6c8", acc: "#a5303a" }], { cut: "slim", over: { len: 0.44, sleeve: 0.97, front: "closed", collar: "stand", buttons: true }, bits: ["shawl"] }),

  o(S, "track", "Tracksuit", ["long", "trousers", "sneaker"], ["#f1efe9", "#2a5fa8", "#f1efe9", { over: "#2a5fa8", acc: "#f1efe9" }], { over: { len: 0, sleeve: 0.96, front: "closed", collar: "stand" }, bits: ["zip"] }),
  o(S, "football", "Football kit", ["tee", "shorts", "sneaker"], ["#d8303a", "#f7f5ef", "#26242a", { acc: "#f7f5ef", sock: "#d8303a" }], { bits: ["number", "socks"], pat: { top: { k: "vstripes", c: "#b01f2a", s: 1.3 } } }),
  o(S, "basket", "Basketball", ["tank", "shorts", "sneaker"], ["#7a3fa0", "#7a3fa0", "#f1efe9", { acc: "#f4c542", sock: "#f1efe9" }], { bits: ["number", "socks"] }),
  o(S, "karate", "Karate", ["long", "trousers", "bare"], ["#f7f5ef", "#f7f5ef", "#c98d63", { over: "#f7f5ef", acc: "#26242a" }], { legLen: 0.86, cut: "wide", over: { len: 0.1, sleeve: 0.8, wide: 1.8, front: "cross", collar: "none" }, bits: ["sash"] }),
  o(S, "yoga", "Yoga", ["tank", "trousers", "bare"], ["#3f8f8a", "#30343f", "#c98d63"], { crop: 0.4, neck: "square", cut: "slim", legLen: 0.86 }),
  o(S, "pyjama", "Pyjamas", ["shirt", "trousers", "bare"], ["#9fb8dc", "#9fb8dc", "#c98d63"], { cut: "wide", bits: ["pocket"], pat: { top: { k: "vstripes", c: "#ffffff", s: 0.8 }, bottom: { k: "vstripes", c: "#ffffff", s: 0.8 } } }),
  o(S, "robe", "Bathrobe", ["tee", "shorts", "sandal"], ["#f1efe9", "#8fa8c8", "#6a86aa", { over: "#8fa8c8", acc: "#b9cbe2" }], { over: { len: 0.4, sleeve: 0.92, wide: 1.8, front: "cross", collar: "band" }, bits: ["sash"] }),
  o(S, "summerkid", "Beach", ["shirt", "shorts", "sandal"], ["#2f9fb8", "#e8d9a8", "#8a5a3a"], { sleeve: 0.36, pat: { top: { k: "dots", c: "#f7e6a8", s: 1.7 } } }),
];
/** which pieces of an outfit to put on */
export type Take = "all" | "top" | "bottom" | "shoe" | "over" | "bits";
export const TAKES: [Take, string][] = [["all", "Whole outfit"], ["top", "Top"], ["bottom", "Bottom"], ["shoe", "Shoes"], ["over", "Jacket"], ["bits", "Extras"]];
/** where an extra belongs (the rest are plain extras) */
const TOP_BITS: Bit[] = ["yoke", "border", "number", "pouch", "pocket"], BOT_BITS: Bit[] = ["bib", "apron"], SHOE_BITS: Bit[] = ["socks"], OVER_BITS: Bit[] = ["zip"];
const PIECE: Record<Exclude<Take, "all">, { w: (keyof Wear)[]; pat?: "top" | "bottom" | "over"; col: (keyof BodyCols)[]; bits: (b: Bit) => boolean; sl?: string[] }> = {
  top: { w: ["sleeve", "sleeveW", "neck", "hood", "crop", "tail"], pat: "top", col: ["top"], bits: (b) => TOP_BITS.includes(b) },
  bottom: { w: ["legLen", "cut"], pat: "bottom", col: ["bottom"], bits: (b) => BOT_BITS.includes(b), sl: ["skL", "skF"] },
  shoe: { w: [], col: ["shoe", "sock"], bits: (b) => SHOE_BITS.includes(b) },
  over: { w: ["over"], pat: "over", col: ["over", "acc2"], bits: (b) => OVER_BITS.includes(b) },
  bits: { w: [], col: ["acc", "glove", "trim"], bits: (b) => ![...TOP_BITS, ...BOT_BITS, ...SHOE_BITS, ...OVER_BITS].includes(b) },
};
/** empty lists and empty groups away */
function tidy(w: Wear): Wear | undefined { const o = { ...w } as Record<string, unknown>; if (w.pat) { const p = Object.fromEntries(Object.entries(w.pat).filter(([, v]) => v)); if (Object.keys(p).length) o.pat = p; else delete o.pat; } if (!w.bits?.length) delete o.bits; for (const k in o) if (o[k] === undefined) delete o[k]; return Object.keys(o).length ? (o as Wear) : undefined; }
/** a body wearing an outfit, or only one piece of it: its shape, style, line, skin and your own changes stay */
export function dressIn(s: BodySpec, q: Outfit, take: Take = "all"): BodySpec {
  if (!styleOf(s.style).clothes) return s; const ok = new Set(styleOf(s.style).sliders), out: BodySpec = { ...s, sl: { ...s.sl }, col: { ...s.col } }, w: Wear = { ...structuredClone(s.wear ?? {}) }, from = structuredClone(q.wear ?? {}); w.pat = { ...w.pat }; let bits = [...(w.bits ?? [])];
  for (const t of take === "all" ? (["top", "bottom", "shoe", "over", "bits"] as const) : [take]) { const P = PIECE[t];
    for (const k of P.w) { delete w[k]; if (from[k] !== undefined) (w as Record<string, unknown>)[k] = from[k]; }
    if (P.pat) { delete w.pat[P.pat]; const p = from.pat?.[P.pat]; if (p) w.pat[P.pat] = p; }
    for (const k of P.col) { const c = q.col[k]; if (c) out.col[k] = c; else if (k === "trim") out.col.trim = "#e8c25a"; else if (k !== "top" && k !== "bottom" && k !== "shoe") delete out.col[k]; }
    for (const k of P.sl ?? []) { delete out.sl[k]; if (q.sl?.[k] !== undefined && ok.has(k)) out.sl[k] = q.sl[k]; }
    const nb = (from.bits ?? []).filter(P.bits); bits = [...bits.filter((b) => !P.bits(b)), ...nb]; if (nb.length && q.col.acc) out.col.acc = q.col.acc;      // (a border, a zip, buttons need their own colour)
    if (t === "over" && from.over && q.col.acc) out.col.acc = q.col.acc;
    if (t === "top") out.top = q.top; if (t === "bottom") out.bottom = q.bottom; if (t === "shoe") out.shoe = q.shoe; if (t === "bottom" || take === "all") { if (q.tuck) out.tuck = true; else delete out.tuck; } }
  if (take === "top" && !q.tuck && (from.tail || from.crop)) delete out.tuck;
  w.bits = bits; if (bits.includes("gloves") && !out.col.glove) out.col.glove = "#c9963a"; const n = tidy(w); if (n) out.wear = n; else delete out.wear; return out;
}
/** the clothes a body wears now, as an outfit to keep */
export function outfitOf(s: BodySpec, n: string, id: string): Outfit { const { skin, ink, ...col } = s.col; void skin; void ink; return { id, n, g: "Mine", own: true, top: s.top, bottom: s.bottom, shoe: s.shoe, ...(s.tuck ? { tuck: true } : {}), col, ...(s.wear ? { wear: structuredClone(s.wear) } : {}), sl: Object.fromEntries(["skL", "skF"].filter((k) => s.sl[k] !== undefined).map((k) => [k, s.sl[k]])) }; }
/** two bodies wear the same clothes */
export function sameClothes(a: BodySpec, b: BodySpec): boolean { const k = (s: BodySpec) => { const { sl, col, wear, ...r } = outfitOf(s, "", ""), so = (o?: object) => Object.entries(o ?? {}).sort((x, y) => (x[0] < y[0] ? -1 : 1)); return JSON.stringify([r.top, r.bottom, r.shoe, r.tuck, so(sl), so(col), so(wear)]); }; return k(a) === k(b); }
/** 🎲 pieces of different outfits together */
export function mixOutfit(s: BodySpec, rnd: () => number = Math.random): BodySpec {
  const any = (f: (q: Outfit) => boolean = () => true) => { const L = OUTFITS.filter(f); return L[Math.floor(rnd() * L.length)]; }; let q = dressIn(s, any()); q = dressIn(q, any((z) => !z.wear?.over), "top"); q = dressIn(q, any((z) => z.bottom !== "skirt" || !q.wear?.tail), "bottom"); q = dressIn(q, any(), "shoe"); q = dressIn(q, rnd() < 0.4 ? any((z) => !!z.wear?.over && z.wear.over.len < 0.5) : OUTFITS[0], "over"); return dressIn(q, rnd() < 0.5 ? any((z) => !!z.wear?.bits) : OUTFITS[0], "bits");
}
// ---- your own outfits: kept on this computer, for every project
const KEY = "tooner2.outfits";
export function myOutfits(): Outfit[] { try { const L = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(L) ? L.filter((q) => q && q.id && q.col && q.top) : []; } catch { return []; } }
export function keepOutfits(L: Outfit[]): void { localStorage.setItem(KEY, JSON.stringify(L)); }
