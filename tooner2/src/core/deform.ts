// Deformers + stroke modifiers (A5): reshape the outlines of the shapes in (or under) a modifier's affect list, in the TARGET's own space
// (a whole tree bends as one piece, not each leaf on its own): Bend, Twist, Squash & stretch (from its motion), Lattice (Bezier cage),
// Liquify (animated spot), Mirror / kaleidoscope, Trim paths, Taper, Line boil, Smooth / simplify. Pure functions of the frame.
import type { Geom, Id, Paint, Scene, SceneNode, ShapeNode, Stroke } from "./types";
import { geomToPaths, mapPaths, toD, type SubPath } from "./paths";
import { affApply, affInv, affMul, geomBox, worldAff, type Aff } from "./geom";
import { fitPath, ribbon, simplify } from "./fit";
import { noise1, seedOf } from "./motion";
import { poseNode } from "./anim";
import { physicsAt } from "./physics";
import type { Modifier } from "./mods";
import { fieldOf, ffdPoint, layerOf, layerPts, type FfdPart } from "./ffd";
import { fbDef, fbSkin, ffdSpringPts, layerSkin, modPAt, poseFb, skinPoint, springAt, wfOf } from "./freeBones";

import { liveBox, swayPts } from "./partSpring";

export interface DefCtx { m: Modifier; target: Id; i: number }
export interface DefOut { geom: Geom; fill?: Paint | null; stroke?: Stroke | null }
type Box = { x0: number; y0: number; x1: number; y1: number };
const num = (v: unknown, d = 0) => (typeof v === "number" ? v : typeof v === "string" && v !== "" && !Number.isNaN(+v) ? +v : d);
type BN = SubPath["nodes"][number];
const node = (x: number, y: number): BN => ({ x, y, ix: 0, iy: 0, ox: 0, oy: 0 });

// the target's box in its own space (from every shape under it)
const boxCache = new WeakMap<Scene, Map<Id, Box>>();
export function targetBox(s: Scene, id: Id): Box {
  let m = boxCache.get(s); if (!m) boxCache.set(s, (m = new Map()));
  const hit = m.get(id); if (hit) return hit;
  const t = s.nodes[id]; let b: Box = { x0: -50, y0: -50, x1: 50, y1: 50 };
  if (t) {
    const Ti = affInv(worldAff(s, t, false)); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const eat = (q: SceneNode) => { if (q.kind === "group") { q.children.forEach((c) => s.nodes[c] && eat(s.nodes[c])); return; } const g = geomBox(q.geom), M = affMul(Ti, worldAff(s, q, false)); for (const [x, y] of [[g.x0, g.y0], [g.x1, g.y0], [g.x0, g.y1], [g.x1, g.y1]]) { const p = affApply(M, x, y); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } };
    eat(t); if (x1 > x0) b = { x0, y0, x1, y1 };
  }
  m.set(id, b); return b;
}
const reverse = (s: SubPath): SubPath => ({ closed: s.closed, nodes: [...s.nodes].reverse().map((q) => ({ x: q.x, y: q.y, ix: q.ox, iy: q.oy, ox: q.ix, oy: q.iy })) });
const dense = (sp: SubPath[], n: number) => mapPaths(sp, (x, y) => [x, y], n);
// a sub-path as a polyline (curves sampled) + cumulative lengths
function poly(s: SubPath, per = 10): { pts: [number, number][]; cum: number[] } {
  const N = s.nodes, pts: [number, number][] = [], seg = s.closed ? N.length : N.length - 1;
  if (N.length === 1) return { pts: [[N[0].x, N[0].y]], cum: [0] };
  for (let i = 0; i < seg; i++) { const a = N[i], b = N[(i + 1) % N.length], curved = a.ox || a.oy || b.ix || b.iy, k = curved ? per : 1; for (let j = 0; j < k; j++) { const t = j / k, u = 1 - t; pts.push(curved ? [u * u * u * a.x + 3 * u * u * t * (a.x + a.ox) + 3 * u * t * t * (b.x + b.ix) + t * t * t * b.x, u * u * u * a.y + 3 * u * u * t * (a.y + a.oy) + 3 * u * t * t * (b.y + b.iy) + t * t * t * b.y] : [a.x, a.y]); } }
  const L = N[s.closed ? 0 : N.length - 1]; pts.push([L.x, L.y]);
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum };
}
const at = (P: { pts: [number, number][]; cum: number[] }, d: number): [number, number] => { const L = P.cum[P.cum.length - 1]; d = Math.max(0, Math.min(L, d)); let i = 1; while (i < P.pts.length - 1 && P.cum[i] < d) i++; const a = P.pts[i - 1], b = P.pts[i], sg = P.cum[i] - P.cum[i - 1] || 1, t = (d - P.cum[i - 1]) / sg; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
const bern = (n: number, i: number, t: number) => { let c = 1; for (let k = 0; k < i; k++) c = (c * (n - k)) / (k + 1); return c * t ** i * (1 - t) ** (n - i); };
// the target's velocity / acceleration (page units per frame) from its keyframes + physics, for Squash & stretch
function motionOf(s: Scene, id: Id, f: number): { vx: number; vy: number; ax: number; ay: number } {
  const n = s.nodes[id]; if (!n) return { vx: 0, vy: 0, ax: 0, ay: 0 };
  const P = (k: number) => { const q = poseNode(s, n, k), ph = physicsAt(s, Math.max(0, k))?.get(id); return [q.t.x + (ph?.dx ?? 0), q.t.y + (ph?.dy ?? 0)]; };
  const a = P(f - 1), b = P(f), c = P(f + 1);
  return { vx: (c[0] - a[0]) / 2, vy: (c[1] - a[1]) / 2, ax: c[0] - 2 * b[0] + a[0], ay: c[1] - 2 * b[1] + a[1] };
}

// the jiggle spring's offset per frame 0..f (target units), driven by the target's acceleration (keyframes + physics); cached per settings
const jigCache = new Map<string, Float32Array>();
function jiggleOffsets(s: Scene, c: DefCtx, f: number, fps: number): Float32Array {
  const key = c.m.id + ":" + c.target + ":" + JSON.stringify([c.m.p, s.anim?.tracks[c.target] ?? null, fps]);
  let arr = jigCache.get(key);
  if (!arr || arr.length < (f + 1) * 2) {
    if (jigCache.size > 60) jigCache.clear();
    const k = num(c.m.p.stiffness, 90), d = num(c.m.p.damping, 5), out = new Float32Array((f + 1) * 2), dt = 1 / fps / 4;
    let ox = 0, oy = 0, vx = 0, vy = 0;
    const T = s.nodes[c.target], sc = T ? Math.max(1e-6, Math.sqrt(Math.abs(worldAff(s, T, false)[0] * worldAff(s, T, false)[3] - worldAff(s, T, false)[1] * worldAff(s, T, false)[2]))) : 1;
    for (let fr = 0; fr <= f; fr++) {
      const mo = motionOf(s, c.target, fr), ax = (mo.ax * fps * fps) / sc, ay = (mo.ay * fps * fps) / sc;      // page units / frame^2 -> target units / s^2
      for (let i = 0; i < 4; i++) { const fx = -k * ox - d * vx - ax, fy = -k * oy - d * vy - ay; vx += fx * dt; vy += fy * dt; ox += vx * dt; oy += vy * dt; }
      out[fr * 2] = ox; out[fr * 2 + 1] = oy;
    }
    arr = out; jigCache.set(key, arr);
  }
  return arr;
}
// one warp style: (X, Y) in -1..1 (Y down), b = bend -1..1
export function warpPt(st: string, b: number, X: number, Y: number): [number, number] {
  const q = 1 - X * X;
  switch (st) {
    case "arc": { if (Math.abs(b) < 1e-4) return [X, Y]; const th = b * Math.PI * 0.5, R = 1 / th, r = R - Y; return [r * Math.sin(X * th), R - r * Math.cos(X * th)]; }      // bent on a circle (lines turn with it)
    case "arch": return [X, Y - b * q];      // every row lifted, verticals stay vertical
    case "arcLower": return [X, Y - b * q * (Y + 1) / 2];
    case "arcUpper": return [X, Y - b * q * (1 - Y) / 2];
    case "bulge": return [X, Y * (1 + b * q)];
    case "shellLower": return [X, Y + b * q * Math.max(0, Y) ** 2];
    case "shellUpper": return [X, Y - b * q * Math.max(0, -Y) ** 2];
    case "flag": return [X, Y + b * 0.5 * Math.sin(Math.PI * X)];
    case "wave": return [X + b * 0.12 * Math.sin(Math.PI * Y), Y + b * 0.5 * Math.sin(Math.PI * X) * (1 - 0.35 * Y)];
    case "fish": return [X, Y * (1 + b * Math.sin((X + 1) * 0.75 * Math.PI))];
    case "rise": return [X, Y - b * ((X + 1) / 2) ** 2 + b * 0.5];
    case "fisheye": { const r2 = X * X + Y * Y, k = r2 < 1 ? 1 + b * (1 - r2) : 1; return [X * k, Y * k]; }
    case "inflate": return [X * (1 + b * 0.45 * (1 - Y * Y)), Y * (1 + b * 0.45 * q)];
    case "squeeze": return [X * (1 - b * 0.5 * (1 - Y * Y)), Y * (1 + b * 0.25 * q)];
    case "twist": { const r = Math.min(1, Math.hypot(X, Y)), a = b * Math.PI * (1 - r), co = Math.cos(a), si = Math.sin(a); return [X * co - Y * si, X * si + Y * co]; }
  }
  return [X, Y];
}
// V6 FFD: the FFD layers on a target (on, solo respected) and the lattice box - the box saved when the first layer was made (a
// character's REST box: the lattice moves / turns with the character, not with each pose), else the target's box now
export function ffdLayersOf(s: Scene, target: Id): Modifier[] {
  const all = (s.mods ?? []).filter((m) => m.type === "ffd" && m.on && m.targets[0] === target), solo = all.filter((m) => m.p.solo === true);
  return solo.length ? solo : all;
}
export function ffdBox(s: Scene, target: Id, list = ffdLayersOf(s, target)): Box {
  for (const m of list) if (/^(live|body:)/.test(String(m.p.box ?? ""))) { const b = liveBox(s, target, m.p); if (b) return b; }      // on what shows of a character's part now
  for (const m of list) { const b = String(m.p.box ?? "").split(",").map(Number); if (b.length === 4 && b.every(Number.isFinite) && b[2] > b[0] && b[3] > b[1]) return { x0: b[0], y0: b[1], x1: b[2], y1: b[3] }; }
  return targetBox(s, target);
}
// FFD part sets (owner 2026-12-09): an FFD layer on one part (the part it RIDES on: its bone moves the lattice) that also bends the other
// parts listed in p.parts (comma list) - one lattice over e.g. upper arm + forearm + hand, nothing regrouped (bones / Attach keep working)
export const ffdSetParts = (m: Modifier): Id[] => String(m.p.parts ?? "").split(",").filter(Boolean);
// part id -> the FFD layers whose set lists it (on); built once per scene
const setCache = new WeakMap<Scene, Map<Id, Modifier[]>>();
export function ffdSetIndex(s: Scene): Map<Id, Modifier[]> {
  let m = setCache.get(s); if (m) return m; m = new Map();
  for (const q of s.mods ?? []) if (q.type === "ffd" && q.on && q.p.parts) for (const id of ffdSetParts(q)) { if (id === q.targets[0] || !s.nodes[id]) continue; const l = m.get(id) ?? []; l.push(q); m.set(id, l); }
  setCache.set(s, m); return m;
}
// V6b: the free-bones modifiers on a target (on)
export const bonesOf = (s: Scene, target: Id): Modifier[] => (s.mods ?? []).filter((m) => m.type === "bones" && m.on && m.targets[0] === target);
// the layers' point moves at frame f (intensity applied, the resting ones left out; Spring on FFD added) + the box + the free bones (V6b):
// what the cage warp / the CPU path need
export type TargetWarp = { B: Box; ls: FfdPart[]; fb?: { b: number[]; k: number; eps: number; q?: number; ids?: string[]; pars?: string[]; lay?: string[] } };      // q = Bone Editor Subdivision density (mesh detail 1..3)
export function ffdParts(s: Scene, target: Id, f: number): TargetWarp | null {
  const list = ffdLayersOf(s, target), bl = bonesOf(s, target); if (!list.length && !bl.length) return null;
  const ls: FfdPart[] = [], B = list.length ? ffdBox(s, target, list) : targetBox(s, target), asp = (B.x1 - B.x0) / (B.y1 - B.y0 || 1) || 1, fps = s.anim?.fps ?? 24;      // asp: arc in-betweens turn in the real shape
  for (const m of list) {
    const L = layerOf(m.p), pts = layerPts(L, f, num(m.p.intensity, 1), asp); if (pts.some((v) => Math.abs(v) > 1e-9)) ls.push({ nx: L.nx, ny: L.ny, m: L.mode, pts, ...(L.soft ? { s: L.soft } : {}), ...(L.detail > 1 ? { q: L.detail } : {}) });
    if (m.p.sprHold) { const sw = swayPts(s, m, B, f, fps); if (sw) ls.push(sw); continue; }      // 🌀 hair and clothes: held where they are fixed
    const sp = ffdSpringPts(s, m, L.nx, L.ny, B, f, fps, (k) => { const q = modPAt(s, m, k); return layerPts(layerOf(q), k, num(q.intensity, 1), asp); });
    if (sp && sp.some((v) => Math.abs(v) > 1e-7)) ls.push({ nx: L.nx, ny: L.ny, m: "smooth", pts: sp, ...(L.detail > 1 ? { q: L.detail } : {}) });
  }
  let fb: TargetWarp["fb"];
  for (const m of bl) {      // one free-bones rig per target (the first); posed by its keys + springs
    const def = fbDef(m.p); if (!def.bones.length) continue;
    const sk = fbSkin(def, poseFb(def, m.p, springAt(s, m, f, fps)), Math.hypot(B.x1 - B.x0, B.y1 - B.y0)); if (sk) { fb = { ...sk, q: wfOf(m.p).d }; break; }
  }
  return ls.length || fb ? { B, ls, ...(fb ? { fb } : {}) } : null;
}
// one deformer in target space
function apply(s: Scene, sp: SubPath[], c: DefCtx, B: Box, t: number, f: number, fps: number, out: { fill?: Paint | null; stroke?: Stroke | null }, shape: ShapeNode): SubPath[] {
  const p = c.m.p, w = B.x1 - B.x0 || 1, h = B.y1 - B.y0 || 1, cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2;
  switch (c.m.type) {
    case "bend": {
      const th = ((num(p.angle, 30) + num(p.swing) * Math.sin(t * num(p.speed, 0.5) * 6.283 + c.i)) * Math.PI) / 180; if (Math.abs(th) < 1e-4) return sp;
      const vert = p.axis !== "h", L = vert ? h : w, from = String(p.from ?? "bottom");
      const base = vert ? (from === "top" ? B.y0 : from === "center" ? cy : B.y1) : (from === "top" ? B.x1 : from === "center" ? cx : B.x0), mid = vert ? cx : cy, R = L / th;
      return mapPaths(dense(sp, 8), (x, y) => {      // along-axis U and across W, bent on a circle of radius R (arc length kept)
        const U = vert ? base - y : x - base, Wd = vert ? x - mid : mid - y, phi = U / R, W2 = R - (R - Wd) * Math.cos(phi), U2 = (R - Wd) * Math.sin(phi);
        return vert ? [mid + W2, base - U2] : [base + U2, mid - W2];
      });
    }
    case "jiggle": {      // soft body: points lag behind the object's motion on a spring, more the farther from the pinned side (a wave of lag)
      const amt = num(p.amount, 1); if (!amt) return sp;
      const off = jiggleOffsets(s, c, f, fps), pin = String(p.pin ?? "bottom"), lag = num(p.lag, 3);
      const wgt = (x: number, y: number) => { const u = pin === "bottom" ? (B.y1 - y) / h : pin === "top" ? (y - B.y0) / h : pin === "left" ? (x - B.x0) / w : pin === "right" ? (B.x1 - x) / w : Math.hypot((x - cx) / (w / 2), (y - cy) / (h / 2)) / Math.SQRT2; return Math.max(0, Math.min(1, u)); };
      const at = (fr: number): [number, number] => { const i = Math.max(0, Math.min(off.length / 2 - 1, fr)), i0 = Math.floor(i), t2 = i - i0, i1 = Math.min(off.length / 2 - 1, i0 + 1); return [off[i0 * 2] * (1 - t2) + off[i1 * 2] * t2, off[i0 * 2 + 1] * (1 - t2) + off[i1 * 2 + 1] * t2]; };
      return mapPaths(dense(sp, 6), (x, y) => { const k = wgt(x, y), o = at(f - k * lag), e = k * k * amt; return [x + o[0] * e, y + o[1] * e]; });
    }
    case "warp": {      // Illustrator warps in the box's -1..1 space; vertical orientation = the same with the axes swapped
      const b = num(p.bend, 50) / 100, dh = num(p.dh) / 100, dv = num(p.dv) / 100, vert = p.orient === "v", st = String(p.style ?? "arc");
      if (!b && !dh && !dv) return sp;
      return mapPaths(dense(sp, 8), (x, y) => {
        let X = (x - cx) / (w / 2), Y = (y - cy) / (h / 2);
        if (vert) [X, Y] = [Y, -X];
        [X, Y] = warpPt(st, b, X, Y);
        if (dh) Y *= 1 + dh * X; if (dv) X *= 1 + dv * Y;      // perspective-like taper
        if (vert) [X, Y] = [-Y, X];
        return [cx + (X * w) / 2, cy + (Y * h) / 2];
      });
    }
    case "twist": {
      const A = ((num(p.angle, 90) + num(p.spin) * t) * Math.PI) / 180, Rm = (num(p.radius, 1) * Math.max(w, h)) / 2;
      return mapPaths(dense(sp, 6), (x, y) => { const d = Math.hypot(x - cx, y - cy), k = Math.max(0, 1 - d / Rm), a = A * k * k, co = Math.cos(a), si = Math.sin(a); return [cx + (x - cx) * co - (y - cy) * si, cy + (x - cx) * si + (y - cy) * co]; });
    }
    case "squash": {
      const mo = motionOf(s, c.target, f), sp1 = Math.hypot(mo.vx, mo.vy) * fps, ac = Math.hypot(mo.ax, mo.ay) * fps, sens = num(p.sens, 1), amt = num(p.amount, 0.6), mx = num(p.max, 0.6);
      let st = amt * sens * (sp1 / 1500), dir = Math.atan2(mo.vy, mo.vx); const sq = amt * sens * (ac / 900);
      if (sq > st) { st = -Math.min(mx * 0.7, sq); dir = Math.atan2(mo.ay, mo.ax); } else st = Math.min(mx, st);
      if (Math.abs(st) < 1e-3) return sp;
      const k = 1 + st, co = Math.cos(dir), si = Math.sin(dir), ox = cx, oy = st < 0 ? B.y1 : cy;      // squash sits on its base
      return mapPaths(sp, (x, y) => { const dx = x - ox, dy = y - oy, a = dx * co + dy * si, b = -dx * si + dy * co, A2 = a * k, B2 = b / k; return [ox + A2 * co - B2 * si, oy + A2 * si + B2 * co]; });
    }
    case "bones":
    case "ffd": {      // V6: every FFD layer of the target at once (they add) after its free bones, applied by the first one; the others pass
      if ([...bonesOf(s, c.target), ...ffdLayersOf(s, c.target)][0]?.id !== c.m.id) return sp;
      const P = ffdParts(s, c.target, f); if (!P) return sp; const F = fieldOf(P.ls), K = P.fb ? layerSkin(s, c.target, shape.id, shape.extra, P.fb) ?? undefined : undefined;      // a bone character's layer: only its own bones (P2); a Character Mask part: only its bone
      return mapPaths(dense(sp, 8), (x, y) => { let q: [number, number] = [x, y]; if (K) q = skinPoint(K, q[0], q[1]); return F ? ffdPoint(F, P.B, q[0], q[1]) : q; });
    }
    case "lattice": {
      const nx = Math.max(2, Math.round(num(p.nx, 3))), ny = Math.max(2, Math.round(num(p.ny, 3))), amt = num(p.amount, 1);
      let pts: [number, number][] = []; try { pts = JSON.parse(String(p.pts || "[]")); } catch { pts = []; }
      if (!pts.some((q) => q && (q[0] || q[1]))) return sp;
      return mapPaths(dense(sp, 8), (x, y) => { const u = (x - B.x0) / w, v = (y - B.y0) / h; let dx = 0, dy = 0; for (let j = 0; j < ny; j++) { const bv = bern(ny - 1, j, Math.max(0, Math.min(1, v))); for (let i = 0; i < nx; i++) { const q = pts[j * nx + i]; if (!q) continue; const bb = bern(nx - 1, i, Math.max(0, Math.min(1, u))) * bv; dx += q[0] * bb; dy += q[1] * bb; } } return [x + dx * w * amt, y + dy * h * amt]; });
    }
    case "liquify": {
      const X = B.x0 + num(p.u, 0.5) * w, Y = B.y0 + num(p.v, 0.5) * h, R = (num(p.radius, 0.4) * Math.max(w, h)) / 2, k = num(p.amount, 0.5) * (1 + num(p.pulse) * Math.sin(t * num(p.speed, 1) * 6.283)), mode = String(p.mode ?? "bloat");
      return mapPaths(dense(sp, 6), (x, y) => { const dx = x - X, dy = y - Y, d2 = dx * dx + dy * dy; if (d2 >= R * R) return [x, y]; const fl = (1 - d2 / (R * R)) ** 2;
        if (mode === "bloat") return [x + dx * fl * k * 0.6, y + dy * fl * k * 0.6]; if (mode === "pinch") return [x - dx * fl * k * 0.6, y - dy * fl * k * 0.6];
        if (mode === "twirl") { const a = fl * k * 1.6, co = Math.cos(a), si = Math.sin(a); return [X + dx * co - dy * si, Y + dx * si + dy * co]; }
        return [x, y - fl * k * R * 0.5]; });
    }
    case "mirror": {
      const mode = String(p.mode ?? "x"), off = num(p.offset);
      if (mode === "x") return [...sp, ...sp.map((q) => reverse(mapPaths([q], (x, y) => [2 * (B.x1 + off) - x, y])[0]))];
      if (mode === "y") return [...sp, ...sp.map((q) => reverse(mapPaths([q], (x, y) => [x, 2 * (B.y1 + off) - y])[0]))];
      const N = Math.max(2, Math.round(num(p.segments, 6))), ox = cx + off, a0 = (num(p.spin) * t * Math.PI) / 180, outp: SubPath[] = [];
      for (let k2 = 0; k2 < N; k2++) { const a = a0 + (k2 / N) * Math.PI * 2, co = Math.cos(a), si = Math.sin(a); outp.push(...mapPaths(sp, (x, y) => [ox + (x - ox) * co - (y - cy) * si, cy + (x - ox) * si + (y - cy) * co])); }
      return outp;
    }
    case "trim": {
      let a = num(p.start) / 100, b = num(p.end, 100) / 100; const o = num(p.offset) / 100; if (a > b) [a, b] = [b, a];
      if (a <= 0 && b >= 1 && !o) return sp;
      const res: SubPath[] = [];
      for (const q of sp) {
        const P = poly(q), L = P.cum[P.cum.length - 1]; if (L <= 0) continue;
        const take = (s0: number, s1: number) => { const nodes: BN[] = [node(...at(P, s0 * L))]; for (let i = 0; i < P.pts.length; i++) if (P.cum[i] > s0 * L && P.cum[i] < s1 * L) nodes.push(node(P.pts[i][0], P.pts[i][1])); nodes.push(node(...at(P, s1 * L))); if (s1 > s0) res.push({ closed: false, nodes }); };
        let s0 = a + o, s1 = b + o;
        if (q.closed) { s0 = ((s0 % 1) + 1) % 1; s1 = s0 + (b - a); if (s1 > 1) { take(s0, 1); take(0, s1 - 1); } else take(s0, s1); }
        else take(Math.max(0, Math.min(1, s0)), Math.max(0, Math.min(1, s1)));
      }
      if (shape.fill && !shape.stroke) out.stroke = { color: shape.fill.type === "solid" ? shape.fill.color : "#ffffff", width: 4 };
      out.fill = null;
      return res;
    }
    case "taper": {
      const base = (shape.stroke?.width ?? 6), w0 = num(p.w0, 0.2), wm = num(p.mid, 1.2), w1 = num(p.w1, 1), res: SubPath[] = [];
      for (const q of sp) {
        const P = poly(q, 12), L = P.cum[P.cum.length - 1]; if (L <= 0) continue;
        const n2 = Math.max(8, Math.min(200, Math.round(L / 4))), cen: [number, number][] = [], ws: number[] = [];
        for (let k2 = 0; k2 <= n2; k2++) { const u = k2 / n2; cen.push(at(P, u * L)); ws.push(base * (u < 0.5 ? w0 + (wm - w0) * (u / 0.5) : wm + (w1 - wm) * ((u - 0.5) / 0.5))); }
        const rb = ribbon(cen, p.round === false ? ws : ws); res.push({ closed: true, nodes: rb.map(([x, y]) => node(x, y)) });
      }
      const col = shape.stroke?.color ?? (shape.fill?.type === "solid" ? shape.fill.color : "#ffffff");
      out.fill = { type: "solid", color: col }; out.stroke = null;
      return res;
    }
    case "boil": {
      const tq = Math.floor(t * num(p.fps, 8)), amt = num(p.amount, 3), sd = seedOf(shape.id) * 1000;
      return dense(sp, 1 + Math.round(num(p.detail, 0.5) * 6)).map((q, si) => ({ closed: q.closed, nodes: q.nodes.map((v, i) => ({ ...v, x: v.x + (noise1(sd + si * 31 + i * 7.3 + tq * 13.1) * 2 - 1) * amt, y: v.y + (noise1(sd + si * 57 + i * 5.1 + tq * 17.7 + 99) * 2 - 1) * amt })) }));
    }
    case "simplify": {
      const tol = num(p.tolerance, 4), sm = num(p.smooth, 0.5);
      return sp.map((q) => { const P = poly(q, 8), pts = simplify(P.pts.slice(0, q.closed ? -1 : undefined), Math.max(0.01, tol)); if (pts.length < 2) return q; return sm > 0.01 ? { closed: q.closed, nodes: fitPath(pts, 0.5 + tol * sm, q.closed) } : { closed: q.closed, nodes: pts.map(([x, y]) => node(x, y)) }; });
    }
  }
  return sp;
}
// deformers as a point map (Blender export, round 10d): points in the TARGET's space through one deformer, as the outlines move; the
// stroke modifiers (trim / taper / boil / simplify) and mirror do not map points and are left out
export const POINT_DEFORM = new Set<string>(["bend", "jiggle", "warp", "twist", "squash", "lattice", "liquify", "ffd"]);
export function deformPts(s: Scene, pts: [number, number][], c: DefCtx, time: number): [number, number][] {
  const fps = s.anim?.fps ?? 24, f = Math.round(time * fps), t = f / fps, T = s.nodes[c.target];
  if (!T || !POINT_DEFORM.has(c.m.type)) return pts;
  const r = apply(s, pts.map(([x, y]) => ({ closed: false, nodes: [node(x, y)] })), c, targetBox(s, c.target), t, f, fps, {}, T as ShapeNode);
  return r.length === pts.length ? r.map((q, i) => (q.nodes.length ? [q.nodes[0].x, q.nodes[0].y] : pts[i])) : pts;
}
// the shape's deformed outline (and paint changes from taper / trim); null = unchanged
export function deformShape(s: Scene, n: ShapeNode, list: DefCtx[], time: number): DefOut | null {
  if (!list.length) return null;
  const fps = s.anim?.fps ?? 24, f = Math.round(time * fps), t = f / fps, W = worldAff(s, n, false);
  let sp = geomToPaths(n.geom); const out: { fill?: Paint | null; stroke?: Stroke | null } = {};
  for (const c of list) {
    const T = s.nodes[c.target]; if (!T) continue;
    const M: Aff = c.target === n.id ? [1, 0, 0, 1, 0, 0] : affMul(affInv(worldAff(s, T, false)), W), Mi = affInv(M);
    const inT = mapPaths(sp, (x, y) => affApply(M, x, y));
    sp = mapPaths(apply(s, inT, c, targetBox(s, c.target), t, f, fps, out, n), (x, y) => affApply(Mi, x, y));
  }
  const ev = n.geom.type === "path" && n.geom.evenodd;
  return { geom: { type: "path", d: toD(sp) || "M 0 0 Z", ...(ev ? { evenodd: true } : {}) }, ...out };
}
