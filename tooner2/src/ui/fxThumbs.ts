// Thumbnails of the VFX library (F1): the preset itself, simulated by the real engine and drawn small on a canvas over its own little sky.
import { emptyScene } from "../core/doc";
import { addEmitter, presetOf } from "../core/particlePresets";
import { INST, drawnAt, type Emitter } from "../core/particles";
import { ART, drawArtCell, drawSplash } from "../core/particleArt";
import type { Scene, ShapeNode } from "../core/types";

// what part of the page the picture shows (centre x / y as a share of the frame) and at which frame
const SHOT: Record<string, [number, number, number]> = { fire: [0.5, 0.66, 40], blacksmoke: [0.5, 0.5, 60], fog: [0.5, 0.8, 60], thunder: [0.5, 0.42, 10], glowfire: [0.5, 0.6, 60], comet: [0.55, 0.5, 40], comet2: [0.55, 0.5, 40], puff: [0.5, 0.6, 8], debris: [0.5, 0.62, 12], crack: [0.5, 0.84, 40], ripple: [0.5, 0.78, 40], shockwave: [0.5, 0.6, 6], hit: [0.5, 0.55, 2], rain: [0.5, 0.82, 60], storm: [0.5, 0.82, 60], snow: [0.5, 0.45, 40], blizzard: [0.5, 0.45, 40], sparks: [0.5, 0.66, 40], embers: [0.5, 0.62, 60], smoke: [0.5, 0.45, 60], fireflies: [0.5, 0.7, 47], dust: [0.5, 0.78, 9], motes: [0.5, 0.55, 60], splash: [0.5, 0.64, 9], confetti: [0.5, 0.35, 16] };
const cache = new Map<string, string>(), RES = 96;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
function draw(id: string, data: Parameters<typeof addEmitter>[3], W: number, H: number): string {
  const q = presetOf(id)!, base: Scene = { ...emptyScene(), wind: { strength: 0.25, direction: 1, gustSize: 600, gustSpeed: 120 }, frame: { w: 1920, h: 1080, bg: "#ffffff" } };
  const { scene, id: nid } = addEmitter(base, id, undefined, data), n = scene.nodes[nid] as ShapeNode, [fx, fy, f] = SHOT[id] ?? [0.5, 0.5, 40];
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const c = cv.getContext("2d")!, g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, q.bg[0]); g.addColorStop(1, q.bg[1]); c.fillStyle = g; c.fillRect(0, 0, W, H);
  const d = drawnAt(scene, n, f / 24, scene.camera); if (!d) return cv.toDataURL();
  let cx = fx * 1920, cy = fy * 1080;
  if (q.view < 200) { let best = 0; for (let i = 0; i < d.n; i++) { const o = i * INST, w = d.data[o + 7] * Math.hypot(d.data[o + 2], d.data[o + 3]); if (w > best) { best = w; cx = d.data[o]; cy = d.data[o + 1]; } } }      // tiny things: a close look at one of them
  const k = W / q.view, ox = W / 2 - cx * k, oy = H / 2 - cy * k, A = ART[d.art] ?? ART.flake, nl = A.variants * A.frames, cells = new Map<string, HTMLCanvasElement>();
  if (d.blob) {      // merged blobs: the shaded shape, the body on top, the hot core, the holes cut out
    const b = d.blob, L2 = document.createElement("canvas"); L2.width = W; L2.height = H; const x = L2.getContext("2d")!, hex = (v: number[]) => `rgb(${v.map((q) => Math.round(q * 255))})`;
    const disc = (col: string, dx: number, dy: number, kr: number, only: (o: number) => boolean) => { x.fillStyle = col; x.beginPath(); for (let i = 0; i < d.n; i++) { const o = i * INST, D = d.data; if (!only(o)) continue; const r = Math.hypot(D[o + 2], D[o + 3]) * k * 0.3 * kr * Math.sqrt(Math.min(1, D[o + 7])), px = D[o] * k + ox + dx * r, py = D[o + 1] * k + oy + dy * r; x.moveTo(px + r, py); x.arc(px, py, r, 0, 6.2832); } x.fill(); };
    const body = (o: number) => d.data[o + 6] < 0.5;
    disc(hex(b.c2), 0, 0, 1, body); x.globalCompositeOperation = "source-atop"; disc(hex(b.c1), -0.22, -0.3, 0.95, body); if (b.core > 0) disc(hex(b.c0), 0, 0, 0.75, (o) => body(o) && d.data[o + 8] > 1 - b.core);
    x.globalCompositeOperation = "destination-out"; disc("#000", 0, 0, 1.15, (o) => !body(o));
    if (b.soft > 0.5) c.filter = `blur(${Math.round(W / 22)}px)`; c.globalAlpha = b.op; c.drawImage(L2, 0, 0); c.filter = "none"; c.globalAlpha = 1; return cv.toDataURL();
  }
  for (const pass of d.glow > 0 ? [0, 1] : [1]) for (let i = 0; i < d.n; i++) {
    const o = i * INST, D = d.data, x = D[o] * k + ox, y = D[o + 1] * k + oy, s = Math.hypot(D[o + 2], D[o + 3]) * k; if (x < -s * 3 || y < -s * 3 || x > W + s * 3 || y > H + s * 3) continue;
    const col = [D[o + 8], D[o + 9], D[o + 10]].map((v) => Math.round(Math.min(1, v) * 15) * 17);
    if (!pass) { const R = (s * d.glowSize) / 2, r = c.createRadialGradient(x, y, 0, x, y, R); r.addColorStop(0, `rgba(${col},${Math.min(1, 0.6 * d.glow * D[o + 7])})`); r.addColorStop(1, `rgba(${col},0)`); c.globalCompositeOperation = "lighter"; c.fillStyle = r; c.fillRect(x - R, y - R, R * 2, R * 2); c.globalCompositeOperation = "source-over"; continue; }
    const ck = D[o + 6] + "|" + col; let cell = cells.get(ck);
    if (!cell) {
      cell = document.createElement("canvas"); cell.width = cell.height = RES; const x2 = cell.getContext("2d")!, L = D[o + 6];
      if (L >= nl) { x2.translate(RES / 2, RES / 2); x2.scale(RES / 2 - 1, RES / 2 - 1); drawSplash(x2, L - nl); } else drawArtCell(x2, A, Math.floor(L / A.frames), L % A.frames, 0, 0, RES);
      const im = x2.getImageData(0, 0, RES, RES), p = im.data, sh = [0.6, 0.62, 0.8]; for (let j = 0; j < p.length; j += 4) { const a = p[j] / 255, b = p[j + 1] / 255, z = p[j + 2] / 255; for (let h = 0; h < 3; h++) p[j + h] = Math.min(255, mix(col[h], 255, 0.5 * d.shade) * a + col[h] * b + col[h] * mix(1, sh[h], d.shade) * z); }
      x2.putImageData(im, 0, 0); cells.set(ck, cell);
    }
    c.save(); c.globalAlpha = Math.min(1, D[o + 7]); c.transform(D[o + 2] * k, D[o + 3] * k, D[o + 4] * k, D[o + 5] * k, x, y); c.drawImage(cell, -0.5, -0.5, 1, 1); c.restore();
  }
  return cv.toDataURL();
}
export function fxThumb(id: string, W = 176, H = 132): string { const k = id + W; let v = cache.get(k); if (!v) cache.set(k, (v = draw(id, undefined, W, H))); return v; }
// a saved effect of the owner's: drawn like the preset it came from, with its own settings (own pictures are not drawn)
export function fxThumbOf(key: string, e: Emitter, W = 176, H = 132): string { let v = cache.get(key); if (!v) cache.set(key, (v = draw(presetOf(e.preset)?.id ?? "sparks", { emit: { ...e, pics: undefined, src: undefined, p: { ...e.p, zone: ["shape", "cursor"].includes(String(e.p.zone)) ? "point" : e.p.zone } } }, W, H))); return v; }
// one drawing of an art (the "Looks like" buttons)
export function artThumb(id: string, col = [255, 200, 90], R = 64): string {
  const ck = "art:" + id; let v = cache.get(ck); if (v) return v; const A = ART[id], cv = document.createElement("canvas"); cv.width = cv.height = R; const c = cv.getContext("2d")!; if (id === "rain" || id === "spark" || id === "drop") { c.translate(R / 2, R / 2); c.rotate(id === "spark" ? -0.7 : 1.35); c.translate(-R / 2, -R / 2); }
  drawArtCell(c, A, id === "confetti" ? 3 : 0, A.loop ? 0 : Math.min(2, A.frames - 1), 0, 0, R); const im = c.getImageData(0, 0, R, R), p = im.data; for (let j = 0; j < p.length; j += 4) for (let h = 0, a = p[j] / 255, b = p[j + 1] / 255, z = p[j + 2] / 255; h < 3; h++) p[j + h] = Math.min(255, mix(col[h], 255, 0.5) * a + col[h] * b + col[h] * 0.62 * z); c.setTransform(1, 0, 0, 1, 0, 0); c.putImageData(im, 0, 0); v = cv.toDataURL(); cache.set(ck, v); return v;
}
