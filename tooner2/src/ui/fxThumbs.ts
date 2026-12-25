// Pictures of the VFX library (F1): every card is the effect itself, drawn by the app's own renderer in one hidden canvas (what you see on
// the card is what you get), one after the other; plus the small drawings of the "Drawing" buttons.
import { emptyScene } from "../core/doc";
import { unpackFx, type FxPack } from "../core/fxScene";
import { addEmitter, presetOf } from "../core/particlePresets";
import { addSfx, setSfx, sfxPreset } from "../core/shaderFx";
import { ART, drawArtCell } from "../core/particleArt";
import { SH_BY } from "../core/shaderKinds";
import type { Scene } from "../core/types";
import type { Renderer } from "../render/renderer";

// what part of the page the picture shows (centre x / y as a share of the frame) and at which frame
const SHOT: Record<string, [number, number, number]> = { fire: [0.5, 0.66, 40], blacksmoke: [0.5, 0.5, 60], fog: [0.5, 0.8, 60], thunder: [0.5, 0.42, 10], glowfire: [0.5, 0.6, 60], comet: [0.55, 0.5, 40], comet2: [0.55, 0.5, 40], puff: [0.5, 0.6, 8], debris: [0.5, 0.62, 12], crack: [0.5, 0.84, 40], ripple: [0.5, 0.78, 40], shockwave: [0.5, 0.6, 6], hit: [0.5, 0.55, 2], rain: [0.5, 0.82, 60], storm: [0.5, 0.82, 60], snow: [0.5, 0.45, 40], blizzard: [0.5, 0.45, 40], sparks: [0.5, 0.66, 40], embers: [0.5, 0.62, 60], smoke: [0.5, 0.45, 60], fireflies: [0.5, 0.7, 47], dust: [0.5, 0.78, 9], motes: [0.5, 0.5, 60], splash: [0.5, 0.64, 9], confetti: [0.5, 0.35, 16] };
// the best moment of a burst, where it is not frame 8
const FRAME: Record<string, number> = { "hit-magic": 5, "hit-poison": 5, "hit-electric": 4, "hit-ice": 5, "hit-fire": 5, "hit-dark": 5, "li-camera": 43, "fun-shock": 5, "zap-arcs": 41, "goo-drip": 44, "boom-mushroom": 44, "boom-chain": 17, "boom-implode": 15, "boom-firework": 11, "boom-smoke": 22, "deb-erupt": 14, "deb-paper": 22, "fun-party": 20, "fun-coins": 14, "hit-dizzy": 20, "ice-spikes": 20, "ice-ring": 9, "water-plop": 14, "water-splash": 10, "water-big": 12, "water-crash": 11, "water-bomb": 5, "rip-one": 20, "rip-stone": 20, "rip-steps": 30, "goo-pool": 50, "goo-slash": 4, "goo-hit": 4, "goo-burst": 5, "mag-level": 9, "mag-teleport": 9, "cloud-storm": 3, "fire-flare": 10, "sl-white": 4, "sl-fire": 5, "sl-ice": 4, "sl-dark": 5, "sl-gold": 5, "sl-spin": 8, "sl-cross": 7, "sl-claw": 5, "sl-thrust": 3, "sl-dash": 4, "hit-punch": 3, "hit-heavy": 4, "hit-crit": 4, "hit-kick": 3, "hit-clash": 3, "hit-block": 4, "hit-comic": 8, "zap-strike": 5, "zap-double": 5, "zap-red": 5, "zap-sky": 6, "zap-storm": 12, "shock-spiky": 5, "shock-air": 5, "shock-zap": 5, "li-idea": 9, "na-grass": 14, "crack-shield": 9, "dust-land": 9 };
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
  if (id.startsWith("kind:")) { const k = SH_BY.get(id.slice(5))!, c = KIND_COL[k.g], p: Record<string, number | string | boolean> = { zone: "point", mode: "burst", count: 1, life: 1, lifeVar: 0, size: 400, sizeVar: 0, c0: c[0], c1: c[1], c2: c[2], c3: c[3], rc4: c[4], fin: 0, fout: 0, lit: false, speed: 0, spread: 0, wind: 0, sh: k.id, halo: 0.5, seed: 3 }; k.k.forEach((q, i) => { p["k" + (i + 1)] = q[1]; }); return [addEmitter(bg("#2b3350"), "sparks", [960, 540], { emit: { v: 1, art: "smoke", p }, forces: [], name: k.label }).scene, 960, 540, 560, k.id === "gust" ? 9 : 8]; }
  const q = presetOf(id)!, W = bg(mid(q.bg[0], q.bg[1]));
  if (q.layers) { let T: { scene: Scene; id: string } | null = null; if (q.on) { const { addBaseChar, loadBaseChar } = await import("../modes/baseChars"); T = addBaseChar(W, await loadBaseChar("max"), 960, 760); } const sc = addEmitter(T?.scene ?? W, id, undefined, undefined, T?.id).scene, still = q.layers.every((l) => l.p.mode !== "burst"), wide = q.cat === "weather" || q.cat === "nature";
    return [sc, T ? 960 : q.c![0] + (/^(sl-(white|fire|ice|dark|gold)|goo-slash)$/.test(id) ? 130 : 0), T ? 520 : q.c![1], T ? 760 : wide ? Math.min(1100, q.view) : q.view * (id === "sl-focus" ? 1 : q.view > 1700 ? 0.6 : 0.82), FRAME[id] ?? (still ? 40 : q.cat === "crack" || q.cat === "goo" ? 20 : 8)]; }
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
