// Match scene (F1): the effects take their light and colours from the environment, are drawn in its simple style, and light it themselves.
// Read once per frame from the scene AS IT IS DRAWN (after Sun & time), so everything follows when the hour, a light or the sky changes.
import { emitOf, REAL, type RealFx } from "./particles";
import type { Aff } from "./geom";
import type { Id, Scene, SceneNode } from "./types";

export type V3 = [number, number, number];
// (steps 5 to 7) ground = marks on the ground it stands on, depth = its place between things and haze, finish = light over its edges and no pure black or white, twos = frames a picture of it holds
export interface FxMatch { on: boolean; paint: number; light: number; cast: number; color: number; ground: number; depth: number; finish: number; twos: number }
export const MATCH_DEF: FxMatch = { on: true, paint: 0.8, light: 1, cast: 1, color: 0.8, ground: 1, depth: 1, finish: 0.6, twos: 1 };
export const matchOf = (s: Scene): FxMatch => ({ ...MATCH_DEF, ...(s.fxMatch ?? {}) });
// one effect on its own: off = it keeps its own look; paint / cast = its own amount instead of the scene's; stand = it stands on the ground or not (else worked out); flat = it stays in one piece, in its place in Layers
export interface FxOwn { off?: boolean; paint?: number; cast?: number; stand?: "yes" | "no"; flat?: boolean }
export const ownOf = (n: SceneNode | undefined): FxOwn => (n?.extra as { fxq?: FxOwn } | undefined)?.fxq ?? {};
export const setOwn = (n: SceneNode, o: FxOwn): SceneNode => { const q = { ...ownOf(n), ...o }; for (const k of Object.keys(q) as (keyof FxOwn)[]) if (q[k] === undefined || q[k] === false) delete q[k]; const x = { ...(n.extra ?? {}) } as Record<string, unknown>; if (Object.keys(q).length) x.fxq = q; else delete x.fxq; return { ...n, extra: x } as SceneNode; };

const rgb = (c: string): V3 => { const h = c.replace("#", ""), v = parseInt(h.length === 3 ? h.split("").map((q) => q + q).join("") : h.slice(0, 6), 16) || 0; return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };
const lum = (c: V3) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, mixV = (a: V3, b: V3, k: number): V3 => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * k) as V3, sm = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hue = (c: V3): V3 => { const m = Math.max(...c, 0.02); return [c[0] / m, c[1] / m, c[2] / m]; };      // the colour alone, without how bright it is

// what lights the scene: the sun or moon (where it stands or its direction, colour, strength), the sky, the ground. day = 0 night .. 1 bright day
export interface SceneLight { at: [number, number] | null; dir: V3 | null; key: V3; keyK: number; sky: V3; skyK: number; gnd: V3; day: number }
const genOf = (n: SceneNode | undefined) => (n?.kind === "group" ? (n as unknown as { gen?: { asset: string; colors?: string[]; opts?: Record<string, unknown> } }).gen : undefined);
// low = the sky is warm: the sun stands low (sunset, sunrise)
export function sceneLight(s: Scene, sun: { x: number; y: number; color: string; moon: boolean; up: boolean } | null): SceneLight {
  let moon: { id: Id; c: string[]; sun: boolean } | null = null, sky: string[] | null = null, gnd: string | null = null;
  for (const id of s.root) { const n = s.nodes[id], g = genOf(n); if (!g || !n.visible || !g.colors?.length) continue; if (g.asset === "moon") moon ??= { id, c: g.colors, sun: !!g.opts?.sun }; else if (g.asset === "sky") sky ??= g.colors; else if (["hills", "grass", "ground"].includes(g.asset)) gnd = g.colors[1] ?? g.colors[0]; }
  // (with Sun & time the sky colour of the hour rules, and how dark it is comes from the exposure)
  const S0 = sun ? rgb(s.frame.bg) : sky ? mixV(mixV(rgb(sky[0]), rgb(sky[1] ?? sky[0]), 0.5), rgb(sky[2] ?? sky[0]), 0.35) : rgb(s.frame.bg), L = lum(S0), low = !sun && sky ? sm(0, 0.35, rgb(sky[1] ?? sky[0])[0] - rgb(sky[1] ?? sky[0])[2]) : 0, day = sun ? (sun.up ? 1 : 0.25) : sm(0.12, 0.5, L) * (1 - 0.25 * low) * (moon && !(moon as { sun: boolean }).sun ? 0.6 : 1), kl = s.lights?.find((q) => q.on && q.type === "sun");
  let at: [number, number] | null = null, dir: V3 | null = null, key: V3 = [1, 0.985, 0.95], keyK = 0.62 + 0.62 * day;
  if (sun) { at = [sun.x, sun.y]; key = hue(rgb(sun.color)); keyK = sun.moon ? 0.75 : 1.05; }
  else if (kl) { const a = (kl.angle * Math.PI) / 180; dir = [Math.cos(a), Math.sin(a), 0]; key = hue(rgb(kl.color)); keyK = Math.min(1.6, 0.35 + 0.75 * Math.max(0, kl.intensity)); }
  else if (moon) { const g = s.nodes[moon.id], q = g.kind === "group" ? s.nodes[g.children[0]] : undefined; at = [g.t.x + (q?.t.x ?? 0), g.t.y + (q?.t.y ?? 0)]; key = moon.sun ? hue(mixV(rgb(moon.c[0]), rgb(moon.c[2] ?? moon.c[0]), 0.15 + 0.75 * low).map((v) => v + (1 - v) * 0.6 * (1 - low)) as V3) : mixV(hue(rgb(moon.c[0])), [0.68, 0.80, 1], 0.7); if (!moon.sun) keyK *= 0.85; }
  return { at, dir, key, keyK, sky: hue(mixV(S0, [L, L, L], 0.15)), skyK: sun ? 1.15 : 0.6 + 0.85 * day, gnd: gnd ? hue(rgb(gnd)) : hue(S0), day };
}
// toward the light, from a place on the picture (null = the scene has no light of its own: the effect keeps its direction)
export const keyDir = (L: SceneLight, x: number, y: number): [number, number] | null => { if (L.dir) return [L.dir[0], L.dir[1]]; if (!L.at) return null; const dx = L.at[0] - x, dy = L.at[1] - y, d = Math.hypot(dx, dy); return d > 1 ? [dx / d, dy / d] : [0, -1]; };

// ---- the light an effect gives: how much of it burns, where, how far spread, which colour ----
export interface FxLight { x: number; y: number; r: number; I: number; asp: number; col: V3; pow: number }
const n1 = (x: number) => { const i = Math.floor(x), f = x - i, h = (q: number) => { const v = Math.sin(q * 127.1) * 43758.5453; return v - Math.floor(v); }; return h(i) + (h(i + 1) - h(i)) * f * f * (3 - 2 * f); };
export function effectLight(L: RealFx[], t: number, seed: number): FxLight | null {
  let p = 0, sx = 0, sy = 0, sxx = 0, syy = 0; const c: V3 = [0, 0, 0];
  for (const q of L) { const D = q.data, dot = q.kind === "dot", bolt = q.kind === "bolt", wide = q.kind === "slash" || q.kind === "wave", solid = !!q.solid; let lp = 0; if (q.glow <= 0 && !dot) continue;
    for (let i = 0; i < q.n; i++) { const o = i * REAL; let h = 0, x = D[o], y = D[o + 1];
      if (bolt) { x = (D[o] + D[o + 2]) / 2; y = (D[o + 1] + D[o + 3]) / 2; h = q.heat[i] * 7; } else if (solid) h = D[o + 3] > 0.5 ? 0 : D[o + 19] * D[o + 15] * D[o + 2] * D[o + 2] * 0.6; else if (dot || wide) h = D[o + 12] * D[o + 11] * D[o + 2] * D[o + 2] * D[o + 4] * (dot ? 2.2 : 0.10 * (1 - 0.8 * (wide ? D[o + 16] : 0))); else h = q.heat[i];
      if (!(h > 0)) continue; lp += h; sx += x * h; sy += y * h; sxx += x * x * h; syy += y * y * h; }
    p += lp; for (let j = 0; j < 3; j++) c[j] += lp * (q.fire[1][j] * 0.75 + q.fire[0][j] * 0.25); }
  if (p < 60) return null; const x = sx / p, y = sy / p, dx = Math.sqrt(Math.max(0, sxx / p - x * x)), dy = Math.sqrt(Math.max(0, syy / p - y * y)), R = Math.sqrt(p / Math.PI), far = Math.hypot(dx, dy) / (R * 2.2); if (far > 5) return null;
  const fl = 1 - 0.16 * n1(t * 7 + seed) - 0.10 * n1(t * 17 + seed * 3), rx = 3.2 * R + 1.5 * dx, ry = 3.2 * R + 1.5 * dy, r = Math.min(2200, Math.max(rx, ry) + 30);
  return { x, y: y + R * 0.35, r, I: Math.min(1, 0.25 + R / 90) * fl / Math.max(1, far * 0.8), asp: Math.max(0.4, Math.min(2.5, (rx + 30) / (ry + 30))), col: hue([c[0] / p, c[1] / p, c[2] / p]), pow: p };
}
// the effect a layer belongs to (an aura: its part behind and its part in front are one)
export const fxKey = (s: Scene, n: SceneNode): Id => { const g = n.parent ? s.nodes[n.parent] : undefined; if (!g || !emitOf(n)) return n.id; return (g.extra as { fxp?: string } | undefined)?.fxp ?? g.id; };

// ---- what the shaders get for one effect ----
export interface FxEnv { key: V3; sky: V3; gnd: V3; L: { x: number; y: number; r: number; I: number; col: V3 }[]; paint: number; wrap: number; lo: V3 }
export const PLAIN: FxEnv = { wrap: 0, lo: [0, 0, 0], key: [1, 1, 1], sky: [1, 1, 1], gnd: [1, 1, 1], L: [], paint: 0 };
// how far each kind is painted: what is drawn with few details already needs less
const SOFT: Record<string, number> = { dot: 0, bolt: 0.5, frost: 0.15, flake: 0.3, plant: 0.45, wave: 0.6, wisp: 0.2 };
// thin fog and haze stay soft: only what is dense gets clean edges
const dense = (q: RealFx) => (q.kind === "smoke" || q.kind === "wisp" ? 0.15 + 0.85 * sm(0.45, 0.8, q.op ?? 1) : 1);
export function envFor(m: FxMatch, own: FxOwn, S: SceneLight, L: RealFx[], M: Aff, lamps: FxEnv["L"]): FxEnv {
  if (!m.on || own.off) return PLAIN; let x = 0, y = 0, n = 0; for (const q of L) for (let i = 0; i < q.n; i++) { x += q.data[i * REAL]; y += q.data[i * REAL + 1]; n++; } x /= n || 1; y /= n || 1;
  const paint = Math.max(0, Math.min(1, own.paint ?? m.paint)), T: SceneLight = S.at ? { ...S, at: [M[0] * S.at[0] + M[4], M[3] * S.at[1] + M[5]] } : S, d = keyDir(T, x, y), k = Math.max(0, Math.min(1, m.light)), W: V3 = [1, 1, 1];
  for (const q of L) {
    q.toon = Math.max(q.toon, paint * (SOFT[q.kind] ?? 1) * dense(q)); if (!d) continue; const a = (q.ldir * Math.PI) / 180, vx = Math.cos(a) * (1 - k) + d[0] * k, vy = Math.sin(a) * (1 - k) + d[1] * k; if (Math.hypot(vx, vy) > 0.05) q.ldir = (Math.atan2(vy, vx) * 180) / Math.PI;
  }
  const tint = (c: V3, K: number, f = 1): V3 => mixV(W, mixV(W, c, m.color * f).map((v) => Math.pow(v, 2.2) * K) as V3, k);      // (the shaders count in linear light)
  return { key: tint(S.key, S.keyK), sky: tint(S.sky, S.skyK, 0.65), gnd: tint(S.gnd, S.skyK, 0.5), L: k > 0 ? lamps.map((q) => ({ ...q, I: q.I * k })) : [], paint, wrap: Math.max(0, Math.min(1, m.finish)), lo: mixV([0, 0, 0], S.sky, (0.007 + 0.009 * S.day) * Math.max(0, Math.min(1, m.finish))) };
}
