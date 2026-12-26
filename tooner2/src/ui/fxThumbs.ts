// Pictures of the VFX library (F1): every card is the effect itself, drawn by the app's own renderer in one hidden canvas (what you see on
// the card is what you get), one after the other; plus the small drawings of the "Drawing" buttons.
import { emptyScene } from "../core/doc";
import { unpackFx, type FxPack } from "../core/fxScene";
import { addEmitter, presetOf } from "../core/particlePresets";
import { addSfx, setSfx, sfxPreset } from "../core/shaderFx";
import { ART, drawArtCell } from "../core/particleArt";
import { CRACK, SOLID, WATER } from "../core/particles";
import { SH_BY } from "../core/shaderKinds";
import type { Scene } from "../core/types";
import type { Renderer } from "../render/renderer";

// what part of the page the picture shows (centre x / y as a share of the frame) and at which frame
const SHOT: Record<string, [number, number, number]> = { fire: [0.5, 0.66, 40], blacksmoke: [0.5, 0.5, 60], fog: [0.5, 0.8, 60], thunder: [0.5, 0.42, 10], glowfire: [0.5, 0.6, 60], comet: [0.55, 0.5, 40], comet2: [0.55, 0.5, 40], puff: [0.5, 0.6, 8], debris: [0.5, 0.62, 12], crack: [0.5, 0.84, 40], ripple: [0.5, 0.78, 40], shockwave: [0.5, 0.6, 6], hit: [0.5, 0.55, 2], rain: [0.5, 0.82, 60], storm: [0.5, 0.82, 60], snow: [0.5, 0.45, 40], blizzard: [0.5, 0.45, 40], sparks: [0.5, 0.66, 40], embers: [0.5, 0.62, 60], smoke: [0.5, 0.45, 60], fireflies: [0.5, 0.7, 47], dust: [0.5, 0.78, 9], motes: [0.5, 0.5, 60], splash: [0.5, 0.64, 9], confetti: [0.5, 0.35, 16] };
// the best moment of a burst, where it is not frame 8
const FRAME: Record<string, number> = { "boom-fuel": 13, "boom-huge": 20, "boom-chain": 20, "boom-smoke": 26, "boom-dirt": 16, "dust-collapse": 34, "dust-slam": 14, "smoke-poof": 12, "fog-breath": 14, "spark-fireworks": 14, "spark-firework2": 14, "spark-firework3": 14, "spark-burst": 4, "spark-wire": 4, "hit-spark": 3, "hit-dust": 5, "hit-fire": 5, "hit-magic": 5, "hit-ice": 6, "magic-appear": 7, "wa-drop": 20, "wa-splash": 9, "wa-dive": 15, "wa-huge": 18, "wa-burst": 8, "wa-hit": 7, "wa-puddle": 7, "wa-drip": 21, "wa-rocks": 15, "li-slime": 9, "li-paint": 9, "li-paint3": 9, "li-blood": 7, "li-mud": 9, "li-milk": 13, "zap-strike": 4, "zap-fork": 10, "zap-storm": 4, "zap-hit": 3, "zap-ground": 7, "zap-violet": 4, "zap-red": 4, "zap-green": 4, "cr-ground": 30, "cr-slam": 16, "cr-split": 44, "cr-lava": 40, "cr-hell": 60, "cr-magic": 44, "cr-dry": 70, "cr-ice": 30, "cr-glass": 8, "cr-bullet": 8, "cr-wall": 40, "cr-quake": 54, "de-stone": 12, "de-wall": 12, "de-wood": 9, "de-glass": 10, "de-metal": 9, "de-rubble": 40, "de-shot": 7, "sh-ground": 9, "sh-air": 5, "sh-blast": 9, "sh-nuke": 14, "sh-land": 9, "sh-sonic": 7, "sh-force": 12, "sh-energy": 7, "sh-magic": 7, "sh-fire": 7, "sh-lying": 9, "sh-implode": 6 };
const KIND_COL: Record<string, string[]> = { "Smoke & fire": ["#fff3b0", "#ffb52e", "#f2591d", "#8a5a62", "#382a33"], "Hits & energy": ["#ffffff", "#c4e4ff", "#5aa8ff", "#3458e8", "#1c2a80"], Liquid: ["#ffffff", "#7fd2f7", "#3a9be4", "#1f63b4", "#16407c"], Magic: ["#ffffff", "#e0b0ff", "#9a55ff", "#4a1fb0", "#1a0d3a"], "Ground & solids": ["#e4d8c8", "#b3a698", "#8c8078", "#5e5452", "#2e282c"], "Air & sky": ["#ffffff", "#e6ecf4", "#b4c1d4", "#8494ad", "#4a566e"] };
const PW = 184, PH = 138, cache = new Map<string, Promise<string>>();
const artCache = new Map<string, string>();
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
let G: { rd: Renderer; cv: HTMLCanvasElement; dirty: boolean } | null = null, Q: Promise<unknown> = Promise.resolve(), waiting = 0;
const mid = (a: string, b: string) => { const p = (c: string) => parseInt(c.slice(1), 16), x = p(a), y = p(b); return "#" + [16, 8, 0].map((k) => Math.round(((x >> k & 255) + (y >> k & 255)) / 2).toString(16).padStart(2, "0")).join(""); };
// the little scene of a card: [scene, centre x, centre y, width shown, frame]
async function sceneFor(id: string, data?: FxPack): Promise<[Scene, number, number, number, number]> {
  const E = emptyScene(), base: Scene = { ...E, wind: { strength: 0.25, direction: 1, gustSize: 600, gustSpeed: 120 }, frame: { w: 1920, h: 1080, bg: "#ffffff" } }, bg = (c: string): Scene => ({ ...base, frame: { ...base.frame, bg: c } });
  if (data) return [unpackFx(bg("#23263a"), data, [960, 620]).scene, 960, 540, 900, 40];
  const x = sfxPreset(id);
  if (x?.aura) { const { addBaseChar, loadBaseChar } = await import("../modes/baseChars"), r = addBaseChar(bg("#33405c"), await loadBaseChar("max"), 960, 760); return [setSfx(r.scene, r.id, id), 960, 560, 760, 30]; }
  if (x) return [addSfx(bg("#1f2238"), id, [960, 760]).scene, 960, 590, id === "sx-smoke" ? 900 : 560, 40];
  if (id.startsWith("kind:real-") && (SOLID.has(id.slice(10)) || id === "kind:real-wave")) { const m = id.slice(10), z = m === "wave", C: Record<string, string> = { rock: "#8d867b", brick: "#a9553c", wood: "#a67945", shard: "#e8f8ff", metal: "#8d96a2", wave: "#ffffff" }, p: Record<string, number | string | boolean> = { zone: "area", mode: "burst", count: z ? 1 : m === "wood" ? 7 : 4, life: 2, lifeVar: 0, size: z ? 300 : m === "wood" ? 190 : 125, sizeVar: z ? 0 : 0.5, fin: 0, fout: 0, lit: false, speed: z ? 0 : 60, spread: 360, spin: 300, wind: 0, real: m, heat: 0, c0: C[m], c1: C[m], c2: C[m], cVar: 0.3, s0: z ? 0.05 : 1, s1: 1, s2: 1, wair: 1, bend: 1, chip: 0.6, shine: 1.2, blur: 0, seed: 3 }; return [addEmitter(bg("#46566c"), "sparks", [960, 540], { emit: { v: 1, art: "smoke", p }, geom: { type: "rect", w: z ? 1 : 330, h: z ? 1 : 190 }, forces: [], name: m }).scene, 960, 540, 640, z ? 26 : 12]; }
  if (id === "kind:real-bolt" || (id.startsWith("kind:real-") && CRACK.has(id.slice(10)))) { const m = id.slice(10), z = m === "bolt", c = m === "glass" ? "#ffffff" : "#8a8074", p: Record<string, number | string | boolean> = { zone: "point", mode: "burst", count: 1, life: 1, lifeVar: 0, size: z ? 7 : 270, sizeVar: 0, fin: 0, fout: 0, lit: false, speed: z ? 1 : 0, dir: 62, spread: 0, wind: 0, real: m, heat: z ? 1 : 0, fc0: "#ffffff", fc1: "#8fc0ff", fc2: "#4a55ff", blen: 470, bfork: 0.9, bflick: 0, cgrow: 0, cwide: m === "glass" ? 0.8 : 1.6, cplate: 1, c0: c, c1: c, c2: c, glow: 1, seed: z ? 5 : 3 }; return [addEmitter(bg(z ? "#1b2036" : m === "glass" ? "#4a6a80" : "#8a8074"), "sparks", z ? [850, 330] : [960, 540], { emit: { v: 1, art: "smoke", p }, forces: [], name: m }).scene, 960, 540, 600, 12]; }
  if (id.startsWith("kind:real-")) { const m = id.slice(10), wat = WATER.has(m), wc = "#33819f", hot = m === "flame" || m === "boom" || m === "dot", p: Record<string, number | string | boolean> = { zone: "point", mode: "burst", count: m === "dot" || m === "drop" ? 9 : 1, life: 1, lifeVar: 0, size: m === "dot" ? 24 : m === "drop" ? 34 : wat ? 300 : 250, sizeVar: 0, fin: 0, fout: 0, lit: false, speed: m === "dot" || m === "drop" ? 500 : 0, spread: 360, wind: 0, real: m, heat: m === "flame" ? 0.56 : m === "boom" ? 1.5 : m === "dot" ? 1 : 0, add: hot && m !== "boom" ? 0.9 : 0.1, asp: m === "flame" ? 1.3 : 1, c0: wat ? wc : hot ? "#2a2422" : "#d4d7dc", c1: wat ? wc : hot ? "#2a2422" : "#d4d7dc", c2: wat ? wc : hot ? "#2a2422" : "#d4d7dc", flat: m === "ring" ? 0.6 : 0, ero: 0, glow: 1, seed: 3 }; return [addEmitter(bg("#2b3350"), "sparks", [960, 540], { emit: { v: 1, art: "smoke", p }, forces: [], name: m }).scene, 960, 540, 640, m === "boom" ? 6 : m === "crown" || m === "column" ? 8 : 12]; }
  if (id.startsWith("kind:")) { const k = SH_BY.get(id.slice(5))!, c = KIND_COL[k.g], p: Record<string, number | string | boolean> = { zone: "point", mode: "burst", count: 1, life: 1, lifeVar: 0, size: 400, sizeVar: 0, c0: c[0], c1: c[1], c2: c[2], c3: c[3], rc4: c[4], fin: 0, fout: 0, lit: false, speed: 0, spread: 0, wind: 0, sh: k.id, halo: 0.5, seed: 3 }; k.k.forEach((q, i) => { p["k" + (i + 1)] = q[1]; }); return [addEmitter(bg("#2b3350"), "sparks", [960, 540], { emit: { v: 1, art: "smoke", p }, forces: [], name: k.label }).scene, 960, 540, 560, k.id === "gust" ? 9 : 8]; }
  const q = presetOf(id)!, W = bg(mid(q.bg[0], q.bg[1]));
  if (q.layers) { let T: { scene: Scene; id: string } | null = null; if (q.on) { const { addBaseChar, loadBaseChar } = await import("../modes/baseChars"); T = addBaseChar(W, await loadBaseChar("max"), 960, 760); } const sc = addEmitter(T?.scene ?? W, id, undefined, undefined, T?.id).scene, still = q.layers.every((l) => l.p.mode !== "burst"), wide = false;
    return [sc, T ? 960 : q.c![0], T ? 520 : q.c![1], T ? 760 : wide ? Math.min(1100, q.view) : q.view * (q.cat === "weather" ? 0.6 : 0.92), FRAME[id] ?? (still ? 60 : 9)]; }
  const [fx, fy, f] = SHOT[id] ?? [0.5, 0.5, 40]; return [addEmitter(W, id).scene, fx * 1920, fy * 1080, Math.max(q.view, id === "motes" ? 700 : 200), f];
}
async function draw(id: string, data?: FxPack): Promise<string> {
  const [s, cx, cy, w, f] = await sceneFor(id, data);
  if (!G) { const { Renderer } = await import("../render/renderer"), cv = document.createElement("canvas"); cv.width = PW; cv.height = PH; const rd = new Renderer(cv), g = { rd, cv, dirty: false }; rd.showFrame = false; rd.onDirty = () => { g.dirty = true; }; G = g; }
  G.rd.background = s.frame.bg; const g = G, view = { cx, cy, zoom: PW / w }, t = f / 24, go = () => { g.dirty = false; return g.rd.render(s, view, PW, PH, 1, undefined, t); }; let st = go();
  for (let k = 0; k < 40 && (st.queued > 0 || g.dirty); k++) { await g.rd.idle(); if (!st.queued) await new Promise((r) => setTimeout(r, 16)); st = go(); }
  const out = document.createElement("canvas"); out.width = PW; out.height = PH; out.getContext("2d")!.drawImage(g.cv, 0, 0); return out.toDataURL();      // copied in the same task (the WebGL picture is cleared after it)
}
function release() { const g = G; G = null; if (g) { g.rd.dispose(); (g.cv.getContext("webgl2") as WebGL2RenderingContext | null)?.getExtension("WEBGL_lose_context")?.loseContext(); } }
// key = the preset id, or a saved effect's own id + its data
export function fxPic(key: string, data?: FxPack): Promise<string> {
  let p = cache.get(key); if (p) return p; waiting++;
  p = Q.then(() => draw(key, data)).catch((e) => { console.error("effect picture:", key, e); return ""; }).finally(() => { if (!--waiting) setTimeout(() => { if (!waiting) release(); }, 1500); });
  Q = p; cache.set(key, p); return p;
}
// one drawing of an art (the "Looks like" buttons)
export function artThumb(id: string, col = [255, 200, 90], R = 64): string {
  const ck = "art:" + id; let v = artCache.get(ck); if (v) return v; const A = ART[id], cv = document.createElement("canvas"); cv.width = cv.height = R; const c = cv.getContext("2d")!; if (id === "rain" || id === "spark" || id === "drop") { c.translate(R / 2, R / 2); c.rotate(id === "spark" ? -0.7 : 1.35); c.translate(-R / 2, -R / 2); }
  drawArtCell(c, A, id === "confetti" ? 3 : 0, A.loop ? 0 : Math.min(2, A.frames - 1), 0, 0, R); const im = c.getImageData(0, 0, R, R), p = im.data; for (let j = 0; j < p.length; j += 4) for (let h = 0, a = p[j] / 255, b = p[j + 1] / 255, z = p[j + 2] / 255; h < 3; h++) p[j + h] = Math.min(255, mix(col[h], 255, 0.5) * a + col[h] * b + col[h] * 0.62 * z); c.setTransform(1, 0, 0, 1, 0, 0); c.putImageData(im, 0, 0); v = cv.toDataURL(); artCache.set(ck, v); return v;
}
