// Emotion marks (comic / anime / kawaii / western): vector symbols drawn in three
// styles (line, flat, sticker) at a smart anchor around the head, plus kaomoji and
// anime eyes / mouths that join the face library as morphable variants.
import type { P2 } from "../vector/geom";

type Anch = Record<string, P2>;
export interface Mark { label: string; cat: string; color: string; anchor: (a: Anch) => P2; els: { d: string; fill?: boolean; w?: number; color?: string }[]; motion?: string }
// anchors are offsets from the face centre (200, 205); features give eyes / mouth positions
const eyeMid = (a: Anch): P2 => [((a.eyeL?.[0] ?? 166) + (a.eyeR?.[0] ?? 234)) / 2 - 200, ((a.eyeL?.[1] ?? 198) + (a.eyeR?.[1] ?? 198)) / 2 - 205];
const fixed = (p: P2) => () => p;
const heart = (x: number, y: number, s: number) => `M${x} ${y + s * 0.35}C${x - s * 1.1} ${y - s * 0.5} ${x - s * 0.5} ${y - s * 1.2} ${x} ${y - s * 0.55}C${x + s * 0.5} ${y - s * 1.2} ${x + s * 1.1} ${y - s * 0.5} ${x} ${y + s * 0.35}Z`;
const star4 = (x: number, y: number, s: number) => `M${x} ${y - s}Q${x + s * 0.18} ${y - s * 0.18} ${x + s} ${y}Q${x + s * 0.18} ${y + s * 0.18} ${x} ${y + s}Q${x - s * 0.18} ${y + s * 0.18} ${x - s} ${y}Q${x - s * 0.18} ${y - s * 0.18} ${x} ${y - s}Z`;
const burst = (n: number, r0: number, r1: number) => { let d = ""; for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? r0 : r1; d += (i ? "L" : "M") + (Math.cos(a) * r).toFixed(1) + " " + (Math.sin(a) * r).toFixed(1); } return d + "Z"; };

export const MARKS: Record<string, Mark> = {
  anger_vein: { label: "Anger vein 💢", cat: "Anime", color: "#e8343a", anchor: fixed([72, -72]), motion: "throb", els: [
    { d: "M-4 -4C-6 -14 -14 -18 -20 -14M4 -4C14 -6 18 -14 14 -20M4 4C6 14 14 18 20 14M-4 4C-14 6 -18 14 -14 20", w: 6 }] },
  sweat_drop: { label: "Sweat drop 💧", cat: "Anime", color: "#6ec6ff", anchor: fixed([88, -38]), motion: "drip", els: [{ d: "M0 -22C8 -8 14 0 14 8A14 14 0 0 1 -14 8C-14 0 -8 -8 0 -22Z", fill: true }, { d: "M-5 6C-6 10 -3 13 0 13", w: 2.5, color: "#ffffff" }] },
  big_sweat: { label: "Giant sweat drop", cat: "Anime", color: "#8fd3ff", anchor: fixed([92, -60]), els: [{ d: "M0 -40C14 -14 24 0 24 14A24 24 0 0 1 -24 14C-24 0 -14 -14 0 -40Z", fill: true }] },
  gloom_lines: { label: "Gloom lines", cat: "Anime", color: "#4b3d7a", anchor: fixed([0, -50]), els: [{ d: "M-40 -20V25M-20 -26V30M0 -28V32M20 -26V30M40 -20V25", w: 4 }] },
  sparkles: { label: "Sparkles ✨", cat: "Kawaii", color: "#ffcf33", anchor: fixed([-88, -70]), motion: "pulse", els: [{ d: star4(0, 0, 16), fill: true }, { d: star4(20, 20, 9), fill: true }, { d: star4(-14, 24, 6), fill: true }] },
  lightning: { label: "Lightning ⚡", cat: "Comic", color: "#ffd400", anchor: fixed([0, -118]), motion: "flicker", els: [{ d: "M6 -30L-12 2H2L-6 30L14 -4H0Z", fill: true }] },
  scribble: { label: "Angry scribble", cat: "Comic", color: "#2a2a2a", anchor: fixed([0, -118]), motion: "shake", els: [{ d: "M-34 0C-30 -16 -12 -18 -10 -4C-8 10 8 10 10 -4C12 -18 30 -16 34 0C36 12 22 16 14 8C6 0 -6 0 -14 8C-22 16 -36 12 -34 0Z", w: 3.5 }] },
  steam: { label: "Steam puffs 💨", cat: "Comic", color: "#ffffff", anchor: fixed([0, -70]), motion: "float", els: [
    { d: "M-96 0A10 10 0 1 1 -86 -14A12 12 0 1 1 -66 -10A9 9 0 1 1 -70 6Z", fill: true }, { d: "M96 0A10 10 0 1 0 86 -14A12 12 0 1 0 66 -10A9 9 0 1 0 70 6Z", fill: true }] },
  spiral: { label: "Dizzy spiral 😵", cat: "Comic", color: "#2a2a2a", anchor: fixed([0, -112]), motion: "spin", els: [{ d: "M0 0C0 -4 6 -4 6 0C6 8 -8 8 -8 0C-8 -12 12 -12 12 0C12 16 -16 16 -16 0C-16 -20 20 -20 20 0", w: 3.5 }] },
  zzz: { label: "Zzz 💤", cat: "Western", color: "#4a6cff", anchor: fixed([78, -88]), motion: "float", els: [{ d: "M-14 8H-2L-14 20H-2M2 -8H12L2 2H12M14 -24H22L14 -16H22", w: 3.5 }] },
  notes: { label: "Music notes 🎵", cat: "Western", color: "#2a2a2a", anchor: fixed([82, -80]), motion: "bounce", els: [
    { d: "M-10 10A6 5 0 1 1 -10 9.9M-4 10V-14L14 -18V4M14 4A6 5 0 1 1 14 3.9", w: 3 }, { d: "M-10 10A6 5 0 1 1 -10 9.9M14 4A6 5 0 1 1 14 3.9", fill: true }] },
  hearts: { label: "Hearts 💕", cat: "Kawaii", color: "#ff4d7d", anchor: fixed([72, -88]), motion: "float", els: [{ d: heart(0, 0, 16), fill: true }, { d: heart(-24, 16, 9), fill: true }, { d: heart(18, -24, 7), fill: true }] },
  check: { label: "Check ✓", cat: "Western", color: "#2ecc71", anchor: fixed([74, -108]), els: [{ d: "M-16 0L-4 12L18 -14", w: 8 }] },
  cross: { label: "Cross ✗", cat: "Western", color: "#e74c3c", anchor: fixed([74, -108]), els: [{ d: "M-14 -14L14 14M14 -14L-14 14", w: 8 }] },
  exclaim: { label: "Exclamation !", cat: "Comic", color: "#e74c3c", anchor: fixed([64, -112]), motion: "bounce", els: [{ d: "M-5 -28H5L3 6H-3Z", fill: true }, { d: "M0 12A5 5 0 1 1 0 22A5 5 0 1 1 0 12Z", fill: true }] },
  question: { label: "Question ?", cat: "Comic", color: "#3d9bff", anchor: fixed([64, -112]), motion: "wobble", els: [{ d: "M-12 -14C-12 -30 14 -30 14 -14C14 -4 2 -2 2 8", w: 7 }, { d: "M2 14A5 5 0 1 1 2 24A5 5 0 1 1 2 14Z", fill: true }] },
  bulb: { label: "Idea bulb 💡", cat: "Western", color: "#ffe066", anchor: fixed([0, -126]), motion: "pulse", els: [
    { d: "M0 -22A16 16 0 0 1 9 7V14H-9V7A16 16 0 0 1 0 -22Z", fill: true }, { d: "M-8 18H8M-6 23H6", w: 3, color: "#2a2a2a" }, { d: "M-30 -14L-22 -10M30 -14L22 -10M0 -38V-30M-22 -32L-16 -25M22 -32L16 -25", w: 3 }] },
  fire: { label: "Fire 🔥", cat: "Comic", color: "#ff6a2b", anchor: fixed([0, -116]), motion: "flicker", els: [
    { d: "M0 -30C10 -14 20 -8 18 6C16 20 6 24 0 24C-6 24 -16 20 -18 6C-20 -6 -10 -10 -6 -22C-4 -12 4 -8 0 -30Z", fill: true }, { d: "M0 -6C6 2 8 8 6 14C4 20 -4 20 -6 14C-8 8 -2 4 0 -6Z", fill: true, color: "#ffd34d" }] },
  arrows: { label: "Impact arrows", cat: "Comic", color: "#2a2a2a", anchor: fixed([96, -46]), motion: "shake", els: [{ d: "M24 -18L4 -6M4 -6L12 -6M4 -6L8 -13M28 2H6M6 2L12 -3M6 2L12 7M24 22L4 10M4 10L8 17M4 10L12 10", w: 3.5 }] },
  burst: { label: "Comic burst 💥", cat: "Comic", color: "#ffd400", anchor: fixed([82, -84]), motion: "throb", els: [{ d: burst(10, 14, 28), fill: true }] },
  emanata: { label: "Surprise lines", cat: "Comic", color: "#2a2a2a", anchor: fixed([0, -10]), els: [{ d: "M-104 -60L-92 -52M-112 -20L-98 -18M104 -60L92 -52M112 -20L98 -18M-70 -112L-62 -98M70 -112L62 -98M0 -126V-110", w: 4 }] },
  dizzy_stars: { label: "Dizzy stars ⭐", cat: "Western", color: "#ffcf33", anchor: fixed([0, -104]), motion: "spin", els: [{ d: burst(5, 5, 11).replace(/(-?\d+\.?\d*) (-?\d+\.?\d*)/g, (_, x, y) => (Number(x) - 34).toFixed(1) + " " + y), fill: true }, { d: burst(5, 5, 11).replace(/(-?\d+\.?\d*) (-?\d+\.?\d*)/g, (_, x, y) => (Number(x) + 34).toFixed(1) + " " + y), fill: true }, { d: burst(5, 4, 8).replace(/(-?\d+\.?\d*) (-?\d+\.?\d*)/g, (_, x, y) => x + " " + (Number(y) - 14).toFixed(1)), fill: true }] },
  blush_lines: { label: "Blush lines ///", cat: "Anime", color: "#ff5c84", anchor: (a) => [0, (a.mouth?.[1] ?? 246) - 205 - 18], els: [{ d: "M-74 -6L-80 6M-64 -6L-70 6M-54 -6L-60 6M54 -6L48 6M64 -6L58 6M74 -6L68 6", w: 3.5 }] },
  blush_ovals: { label: "Blush ovals", cat: "Kawaii", color: "#ff8fab", anchor: (a) => [0, (a.mouth?.[1] ?? 246) - 205 - 16], els: [{ d: "M-80 0A14 8 0 1 1 -52 0A14 8 0 1 1 -80 0ZM52 0A14 8 0 1 1 80 0A14 8 0 1 1 52 0Z", fill: true }] },
  shine_eyes: { label: "Starry shine", cat: "Kawaii", color: "#ffffff", anchor: (a) => eyeMid(a), els: [{ d: star4(-40, -8, 6) + star4(26, -8, 6), fill: true }] },
  shade_top: { label: "Shadow over eyes", cat: "Anime", color: "#3b2f5c", anchor: (a) => [0, eyeMid(a)[1] - 18], els: [{ d: "M-70 -20H70V6C40 14 -40 14 -70 6Z", fill: true }] },
  tear_stream: { label: "Tear streams", cat: "Anime", color: "#6ec6ff", anchor: (a) => [0, eyeMid(a)[1] + 14], motion: "drip", els: [{ d: "M-40 0C-44 20 -36 40 -40 60M40 0C44 20 36 40 40 60", w: 8 }] },
  sweat_drops: { label: "Nervous drops", cat: "Western", color: "#6ec6ff", anchor: fixed([0, -60]), motion: "drip", els: [{ d: "M-96 0C-92 8 -90 12 -90 15A6 6 0 0 1 -102 15C-102 12 -100 8 -96 0Z", fill: true }, { d: "M96 -10C100 -2 102 2 102 5A6 6 0 0 1 90 5C90 2 92 -2 96 -10Z", fill: true }] },
  cloud_dark: { label: "Rain cloud", cat: "Western", color: "#7a7f8c", anchor: fixed([0, -132]), motion: "float", els: [{ d: "M-30 8A12 12 0 0 1 -26 -12A16 16 0 0 1 4 -18A14 14 0 0 1 30 -6A10 10 0 0 1 28 8Z", fill: true }, { d: "M-18 14L-22 24M0 14L-4 24M18 14L14 24", w: 3, color: "#6ec6ff" }] }
};
export const MARK_STYLES = ["line", "flat", "sticker"] as const;

// draws a mark in its style: line (outlines in the mark colour), flat (filled +
// dark outline), sticker (thick white border + soft shadow, like a die-cut sticker)
export function drawMark(ctx: CanvasRenderingContext2D, name: string, style: string, color?: string) {
  const M = MARKS[name];
  if (!M || typeof Path2D === "undefined") return;
  const col = color || M.color, ink = "#1a1a1a";
  const paths = M.els.map((e) => ({ ...e, p: new Path2D(e.d) }));
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  if (style === "sticker") {
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.28)"; ctx.shadowBlur = 6; ctx.shadowOffsetX = 2; ctx.shadowOffsetY = 3;
    ctx.strokeStyle = "#ffffff"; ctx.fillStyle = "#ffffff";
    for (const e of paths) { ctx.lineWidth = (e.w || 3) + 12; ctx.stroke(e.p); if (e.fill) ctx.fill(e.p); }
    ctx.restore();
  }
  for (const e of paths) {
    const c = e.color || col;
    if (style === "line") { ctx.strokeStyle = e.fill ? c : c; ctx.lineWidth = e.fill ? 3 : (e.w || 3); ctx.stroke(e.p); continue; }
    if (e.fill) { ctx.fillStyle = c; ctx.fill(e.p); ctx.strokeStyle = c === "#ffffff" ? "#9aa0a8" : ink; ctx.lineWidth = 2.5; ctx.stroke(e.p); }
    else {
      if (style === "flat" || style === "sticker") { ctx.strokeStyle = ink; ctx.lineWidth = (e.w || 3) + 3; ctx.stroke(e.p); }
      ctx.strokeStyle = c; ctx.lineWidth = e.w || 3; ctx.stroke(e.p);
    }
  }
  ctx.restore();
}

// ------------------------------------------------------------ kaomoji / anime features
// drawn like the pack: the LEFT eye around (0,0), mouths around (0,0); roles match
// the pack so they morph with every other shape
const g = (id: string, body: string) => `<g id="${id}">${body}<circle id="pivot" cx="0" cy="0" r="1"/></g>`;
const ln = (d: string, w = 5) => `<path id="line" d="${d}" fill="none" stroke="#1a1a1a" stroke-width="${w}"/>`;
export const KAOMOJI_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-60 -60 120 120">${[
  g("eye_kao_happy", ln("M-16 6Q0 -14 16 6")),
  g("eye_kao_squeeze", ln("M-14 -10L10 0L-14 10")),
  g("eye_kao_cry", ln("M-16 -8H16M0 -8V14")),
  g("eye_kao_dot", `<ellipse id="pupil" cx="0" cy="0" rx="6" ry="7" fill="#1a1a1a"/>`),
  g("eye_kao_flat", ln("M-16 0H16")),
  g("eye_kao_x", ln("M-12 -12L12 12M12 -12L-12 12")),
  g("eye_kao_u", ln("M-14 -8Q0 16 14 -8")),
  g("eye_kao_caret", ln("M-14 8L0 -10L14 8")),
  g("eye_anime_sparkle", `<ellipse id="white" cx="0" cy="0" rx="20" ry="26" fill="#ffffff" stroke="#1a1a1a" stroke-width="4"/><ellipse id="pupil" cx="0" cy="3" rx="14" ry="20" fill="#3a2a6a"/><ellipse id="shine" cx="-6" cy="-8" rx="6" ry="7" fill="#ffffff"/><ellipse id="shine" cx="6" cy="10" rx="3" ry="3" fill="#ffffff"/>`),
  g("eye_anime_tear", `<ellipse id="white" cx="0" cy="0" rx="20" ry="24" fill="#ffffff" stroke="#1a1a1a" stroke-width="4"/><ellipse id="pupil" cx="0" cy="4" rx="13" ry="17" fill="#2a4a7a"/><ellipse id="shine" cx="-6" cy="-6" rx="7" ry="8" fill="#ffffff"/><ellipse id="shine" cx="7" cy="12" rx="5" ry="4" fill="#cfe8ff"/>`),
  g("eye_kao_heart", `<path id="pupil" d="${heart(0, 6, 16)}" fill="#ff4d7d"/>`),
  g("mouth_kao_cat", ln("M-18 -4Q-9 8 0 -2Q9 8 18 -4", 4.5)),
  g("mouth_kao_w", ln("M-20 -4L-10 6L0 -4L10 6L20 -4", 4.5)),
  g("mouth_kao_kiss", ln("M-4 -10Q8 -6 0 0Q8 6 -4 10", 4.5)),
  g("mouth_kao_tri", `<path id="inner" d="M-16 -6H16L0 14Z" fill="#7a2230" stroke="#1a1a1a" stroke-width="4"/><path id="tongue" d="M-8 6Q0 0 8 6L0 14Z" fill="#ff7a8a"/>`),
  g("mouth_kao_D", `<path id="inner" d="M-24 -8H24Q24 22 0 22Q-24 22 -24 -8Z" fill="#7a2230" stroke="#1a1a1a" stroke-width="4"/><path id="tongue" d="M-12 12Q0 4 12 12Q8 20 0 20Q-8 20 -12 12Z" fill="#ff7a8a"/><path id="teeth" d="M-22 -6H22V0H-22Z" fill="#ffffff"/>`),
  g("mouth_kao_wave", ln("M-20 0Q-14 -8 -7 0Q0 8 7 0Q14 -8 20 0", 4.5)),
  g("mouth_kao_o", `<ellipse id="inner" cx="0" cy="0" rx="7" ry="9" fill="#7a2230" stroke="#1a1a1a" stroke-width="4"/>`),
  g("mouth_kao_fang", ln("M-18 -2Q0 8 18 -2", 4.5) + `<path id="teeth" d="M6 1L10 9L13 0Z" fill="#ffffff" stroke="#1a1a1a" stroke-width="2"/>`)
].join("")}</svg>`;
export const KAO_LABEL: Record<string, string> = {
  kao_happy: "^ ^ happy", kao_squeeze: "> < squeeze", kao_cry: "T T cry", kao_dot: "• • dots", kao_flat: "- - flat", kao_x: "x x dizzy", kao_u: "u u content", kao_caret: "^ caret",
  anime_sparkle: "anime sparkle", anime_tear: "anime teary", kao_heart: "♥ heart",
  kao_cat: "ω cat", kao_w: "w mouth", kao_kiss: "3 kiss", kao_tri: "▽ open", kao_D: "D laugh", kao_wave: "~ wavy", kao_o: "o small", kao_fang: "fang smile"
};

// ------------------------------------------------------------ emotion presets
export interface EmoPreset { n: string; cat: "Anime" | "Comic" | "Kawaii" | "Western"; r: Record<string, string>; marks: string[]; color?: string }
export const EMO_PRESETS: EmoPreset[] = [
  { n: "Anime rage", cat: "Anime", r: { e: "angry", b: "angry", m: "shout" }, marks: ["anger_vein", "shade_top"], color: "rage" },
  { n: "Anime embarrassed", cat: "Anime", r: { e: "kao_squeeze", b: "worried", m: "kao_wave" }, marks: ["blush_lines", "sweat_drop"], color: "flush" },
  { n: "Anime sweatdrop", cat: "Anime", r: { e: "kao_flat", b: "neutral", m: "flat" }, marks: ["big_sweat"] },
  { n: "Anime crying", cat: "Anime", r: { e: "kao_cry", b: "sad", m: "wail" }, marks: ["tear_stream"], color: "gloom" },
  { n: "Anime sparkle eyes", cat: "Anime", r: { e: "anime_sparkle", b: "raised", m: "kao_D" }, marks: ["sparkles", "shine_eyes"], color: "blush" },
  { n: "Anime dread", cat: "Anime", r: { e: "kao_dot", b: "worried", m: "kao_wave" }, marks: ["gloom_lines", "shade_top"], color: "horror" },
  { n: "Anime smug", cat: "Anime", r: { e: "half", b: "skeptic", m: "kao_cat" }, marks: [] },
  { n: "Anime shock", cat: "Anime", r: { e: "kao_dot", b: "surprised", m: "kao_o" }, marks: ["emanata"], color: "shocked" },
  { n: "Comic furious", cat: "Comic", r: { e: "angry", b: "angry", m: "grimace" }, marks: ["scribble", "steam"], color: "rage" },
  { n: "Comic idea", cat: "Comic", r: { e: "wide", b: "raised", m: "grin" }, marks: ["bulb"] },
  { n: "Comic surprise", cat: "Comic", r: { e: "wide", b: "surprised", m: "gasp" }, marks: ["exclaim", "emanata"], color: "shocked" },
  { n: "Comic confused", cat: "Comic", r: { e: "neutral", bL: "curious", bR: "raised", m: "wavy" }, marks: ["question"] },
  { n: "Comic dizzy", cat: "Comic", r: { e: "spiral", b: "worried", m: "wavy" }, marks: ["spiral", "dizzy_stars"], color: "sick" },
  { n: "Comic zapped", cat: "Comic", r: { e: "wide", b: "surprised", m: "shout" }, marks: ["lightning", "burst"] },
  { n: "Comic hothead", cat: "Comic", r: { e: "angry", b: "angry", m: "shout" }, marks: ["fire", "steam"], color: "fever" },
  { n: "Comic hit", cat: "Comic", r: { e: "kao_x", b: "worried", m: "wail" }, marks: ["arrows", "dizzy_stars"] },
  { n: "Kawaii love", cat: "Kawaii", r: { e: "kao_heart", b: "raised", m: "kao_cat" }, marks: ["hearts", "blush_ovals"], color: "love" },
  { n: "Kawaii happy", cat: "Kawaii", r: { e: "kao_happy", b: "raised", m: "kao_w" }, marks: ["blush_ovals", "sparkles"], color: "blush" },
  { n: "Kawaii shy", cat: "Kawaii", r: { e: "kao_u", b: "worried", m: "kao_o" }, marks: ["blush_ovals"], color: "flush" },
  { n: "Kawaii pout", cat: "Kawaii", r: { e: "kao_squeeze", b: "angry", m: "kao_kiss" }, marks: ["anger_vein", "blush_ovals"] },
  { n: "Kawaii sleepy", cat: "Kawaii", r: { e: "kao_flat", b: "neutral", m: "kao_o" }, marks: ["zzz"] },
  { n: "Kawaii excited", cat: "Kawaii", r: { e: "anime_sparkle", b: "raised", m: "kao_tri" }, marks: ["sparkles", "hearts"], color: "blush" },
  { n: "Kawaii teary", cat: "Kawaii", r: { e: "anime_tear", b: "sad", m: "kao_wave" }, marks: ["blush_ovals"] },
  { n: "Kawaii cheeky", cat: "Kawaii", r: { e: "kao_caret", b: "raised", m: "kao_fang" }, marks: ["sparkles"] },
  { n: "Western correct!", cat: "Western", r: { e: "happy", b: "raised", m: "grin" }, marks: ["check"] },
  { n: "Western wrong", cat: "Western", r: { e: "sad", b: "worried", m: "frown" }, marks: ["cross", "sweat_drops"] },
  { n: "Western singing", cat: "Western", r: { e: "closed", b: "raised", m: "gasp" }, marks: ["notes"] },
  { n: "Western asleep", cat: "Western", r: { e: "closed", b: "neutral", m: "flat" }, marks: ["zzz"] },
  { n: "Western nervous", cat: "Western", r: { e: "neutral", b: "worried", m: "wavy" }, marks: ["sweat_drops"], color: "flush" },
  { n: "Western gloomy", cat: "Western", r: { e: "half", b: "sad", m: "frown" }, marks: ["cloud_dark"], color: "gloom" },
  { n: "Western dazed", cat: "Western", r: { e: "kao_x", b: "worried", m: "wavy" }, marks: ["dizzy_stars"] },
  { n: "Western freezing", cat: "Western", r: { e: "squint", b: "worried", m: "grimace" }, marks: ["steam"], color: "cold" }
];
