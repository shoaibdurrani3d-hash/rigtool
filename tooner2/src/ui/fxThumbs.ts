// Pictures of the VFX library (F1): every card is the effect itself, drawn by the app's own renderer in one hidden canvas (what you see on
// the card is what you get), one after the other; plus the small drawings of the "Drawing" buttons.
import { emptyScene } from "../core/doc";
import { unpackFx, type FxPack } from "../core/fxScene";
import { addEmitter, presetOf } from "../core/particlePresets";
import { addSfx, setSfx, sfxPreset } from "../core/shaderFx";
import { ART, drawArtCell } from "../core/particleArt";
import type { Scene } from "../core/types";
import type { Renderer } from "../render/renderer";

// what part of the page the picture shows (centre x / y as a share of the frame) and at which frame
const SHOT: Record<string, [number, number, number]> = { fire: [0.5, 0.66, 40], blacksmoke: [0.5, 0.5, 60], fog: [0.5, 0.8, 60], thunder: [0.5, 0.42, 10], glowfire: [0.5, 0.6, 60], comet: [0.55, 0.5, 40], comet2: [0.55, 0.5, 40], puff: [0.5, 0.6, 8], debris: [0.5, 0.62, 12], crack: [0.5, 0.84, 40], ripple: [0.5, 0.78, 40], shockwave: [0.5, 0.6, 6], hit: [0.5, 0.55, 2], rain: [0.5, 0.82, 60], storm: [0.5, 0.82, 60], snow: [0.5, 0.45, 40], blizzard: [0.5, 0.45, 40], sparks: [0.5, 0.66, 40], embers: [0.5, 0.62, 60], smoke: [0.5, 0.45, 60], fireflies: [0.5, 0.7, 47], dust: [0.5, 0.78, 9], motes: [0.5, 0.55, 60], splash: [0.5, 0.64, 9], confetti: [0.5, 0.35, 16] };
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
  const q = presetOf(id)!, [fx, fy, f] = SHOT[id] ?? [0.5, 0.5, 40]; return [addEmitter(bg(mid(q.bg[0], q.bg[1])), id).scene, fx * 1920, fy * 1080, Math.max(q.view, 200), f];
}
async function draw(id: string, data?: FxPack): Promise<string> {
  const [s, cx, cy, w, f] = await sceneFor(id, data);
  if (!G) { const { Renderer } = await import("../render/renderer"), cv = document.createElement("canvas"); cv.width = PW; cv.height = PH; const rd = new Renderer(cv), g = { rd, cv, dirty: false }; rd.showFrame = false; rd.onDirty = () => { g.dirty = true; }; G = g; }
  const g = G, view = { cx, cy, zoom: PW / w }, t = f / 24, go = () => { g.dirty = false; return g.rd.render(s, view, PW, PH, 1, undefined, t); }; let st = go();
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
