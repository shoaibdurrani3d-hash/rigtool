// Generators: a group node holding a GenSpec; its children are made from the spec (same spec + seed = same result, always).
// Area mode places items with blue noise (far = smaller, denser, hazier via depth), brush / single modes use a point list.
// Each generator builds a small set of VARIANTS and reuses them (flip / scale per item): few unique bitmaps = fast, small GPU memory.
// Regenerate keeps locked items; reroll = a new seed; bake = turn the items into ordinary shapes.
import { addNodes, uid } from "../core/doc";
import { along, stopAt, tintPaint } from "../core/gradients";
import type { AssetId, GenSpec, GroupNode, Id, Motion, Scene, SceneNode, ShadowSpec, ShapeNode } from "../core/types";
import { ASSETS, type Item, type Part } from "./assets";
import { edgeD, mapD } from "./field";
import { geomBox } from "../core/geom";
import { kitOf, outlineWorld } from "../core/looks";
import { ensureLib, withAsset } from "./library";
import type { Stroke } from "../core/types";
import { clamp, fbm2, lerp, poisson, range, rng } from "./rand";

export interface Inst { x: number; y: number; s: number; flip: number; variant: number; depth: number; gi: number; layer: number; persp: number; rot: number; op: number }
export const MAX_ITEMS = 2500;

// a layer used as items (Place / Brush / path on-under-above / symbol tools): each item is one piece of it (a peak, a mound, a pond, a block of towers)
export const isFollow = (spec: GenSpec) => spec.mode === "path" && (spec.pathMode ?? "on") === "on" && (spec.pathAlign ?? "up") !== "up";      // items turned along their path: kept in path order
export const isChunk = (spec: GenSpec) => ASSETS[spec.asset].kind === "layer" && !ASSETS[spec.asset].band && spec.mode !== "area" && !(spec.mode === "path" && spec.asset === "water");
export const chunkW = (spec: GenSpec) => spec.size * (ASSETS[spec.asset].chunk?.w ?? 1.6);
export const variantCount = (spec: GenSpec) => (ASSETS[spec.asset].kind === "layer" && !isChunk(spec) ? 1 : Math.round(3 + clamp(spec.variation) * 13));
const cache = new Map<string, Item>();
export function buildVariant(spec: GenSpec, v: number, w = 0, h = 0, layer = 0, layers = 1, poly?: [number, number][]): Item {
  const key = JSON.stringify([spec.asset, spec.seed, v, spec.size, spec.colors, spec.opts, w, h, layer, layers, spec.edges, spec.edgeAmt, spec.edgeDetail, spec.asset.startsWith("u:") ? [spec.variation, ASSETS[spec.asset]?.label, ASSETS[spec.asset]?.flip] : 0, poly]);
  let it = cache.get(key);
  if (!it) {
    if (cache.size > 600) cache.clear();
    it = ASSETS[spec.asset].build(rng(spec.seed * 7919 + v * 104729 + layer * 31), { size: spec.size, w, h, colors: spec.colors, opts: spec.opts ?? {}, layer, layers, variation: spec.variation, poly });
    const ed = spec.edges ?? "smooth";
    if (ed !== "smooth" && spec.asset !== "sky") {      // edge style: every outline re-cut (rough = wobble, sharp = straight facets)
      const amt = spec.edgeAmt ?? 0.5, det = spec.edgeDetail ?? 0.5;
      const amp = (ASSETS[spec.asset].kind === "layer" ? h : it.h || spec.size) * (ed === "rough" ? 0.012 : 0.016) * (0.2 + 1.6 * amt);
      it = { ...it, parts: it.parts.map((p, k) => (p.d ? { ...p, d: edgeD(p.d, ed, amp, spec.seed + v * 17 + k, 1.5 + 9 * (1 - det)) } : p)) };
    }
    cache.set(key, it);
  }
  return it;
}

// the cast shadow of an item: its silhouette parts laid on the ground (a shear away from the light), one shape for the whole item
export const DEFAULT_SHADOW: ShadowSpec = { type: "soft", angle: 30, length: 0.8, color: "#0a1420", opacity: 0.45, fade: true, multiply: false, fromLight: false };
const shCache = new WeakMap<Item, Map<string, Part | null>>();
export function shadowPart(item: Item, sh0: ShadowSpec, flip: number): Part | null {
  const sh = sh0.size && sh0.size !== 1 ? { ...sh0, length: sh0.length * sh0.size } : sh0, wk = sh0.size ?? 1;      // shadow size: longer + wider
  if (sh.type === "off") return null;
  const key = JSON.stringify(sh) + flip;
  let m = shCache.get(item); if (!m) { m = new Map(); shCache.set(item, m); }
  if (m.has(key)) return m.get(key)!;
  const sil = item.parts.filter((p) => p.sil && p.d);
  let part: Part | null = null;
  if (sil.length) {
    const a = (sh.angle * Math.PI) / 180, cx = Math.cos(a) * sh.length, sy = Math.sin(a) * 0.5, ky = sh.length * (Math.abs(sy) < 0.08 ? (sy < 0 ? -0.08 : 0.08) : sy);
    const map = (x: number, y: number): [number, number] => [flip * x * wk - y * cx, -y * ky];      // the shadow node is never mirrored: mirror the silhouette here instead      // a point h above the ground lands h * length away along the ground direction
    const tip = map(0, -item.h), soft = sh.type === "soft";
    part = { name: "cast shadow", geom: { type: "multi", parts: sil.map((p) => ({ type: "path" as const, d: mapD(p.d!, map) })) },
      fill: sh.fade ? { type: "linear", x0: 0, y0: 0, x1: tip[0], y1: tip[1], stops: [{ at: 0, color: sh.color }, { at: 1, color: sh.color + "00" }] } : { type: "solid", color: sh.color },
      opacity: sh.opacity, move: false, ...(sh.multiply ? { blend: "multiply" as const } : {}), ...(soft ? { blur: item.h * 0.03 } : {}) };
  }
  m.set(key, part);
  return part;
}
// shadow with "from scene light": the direction / length follow the scene light (Look & Light: light rays position) seen from the generator
export function resolveShadow(spec: GenSpec, scene: Scene): ShadowSpec | null {
  const sh = spec.shadow;
  if (!sh || sh.type === "off" || ASSETS[spec.asset].kind === "layer") return null;
  if (spec.mode === "path" && (spec.pathAlign ?? "up") !== "up") return null;      // items turned along a path have no ground to cast on
  if (!sh.fromLight) return sh;
  const L = scene.look.rays, fw = scene.frame.w;
  const pts = spec.mode === "area" && spec.area ? [[(spec.area.x0 + spec.area.x1) / 2, spec.area.y1]] : (spec.points ?? []).map((p) => [p.x, p.y]).concat(spec.path ?? []);
  const cx = pts.length ? pts.reduce((a, p) => a + p[0], 0) / pts.length : fw / 2;
  const dx = (cx - L.x * fw) / fw;
  return { ...sh, angle: (Math.atan2(0.55, dx * 2) * 180) / Math.PI, length: Math.min(1.8, Math.max(0.3, 0.3 + L.y * 1.5)) };
}

// where the items go (sorted back to front). The raw placement (before symbol edits) is memoised: brushing regenerates many times a second
const rawMemo = new Map<string, Inst[]>();
export function instances(spec: GenSpec, skip: Set<number> = new Set(), avoid: [number, number][] = []): Inst[] {
  if (!skip.size && !avoid.length) {
    const key = JSON.stringify({ ...spec, edits: undefined, colors: undefined, shadow: undefined, edges: undefined, motion: undefined, grad: undefined, opts: [spec.opts?.persp, spec.opts?.layers, spec.opts?.farNear, spec.opts?.nearSize] });
    let raw = rawMemo.get(key);
    if (!raw) { if (rawMemo.size > 50) rawMemo.clear(); raw = placeAll(spec, skip, avoid); rawMemo.set(key, raw); }
    return applyEdits(spec, raw.map((it) => ({ ...it })), skip);
  }
  return applyEdits(spec, placeAll(spec, skip, avoid), skip);
}
// ground plane: the scale at a ground point (1 at the frame bottom, ~0 at the horizon, never below far)
export const groundScale = (g: NonNullable<GenSpec["ground"]>, y: number) => Math.min(1.6, Math.max(g.far, (y - g.horizon) / Math.max(1, g.h - g.horizon)));
const onGround = (spec: GenSpec) => !!spec.ground && !ASSETS[spec.asset].flat && (ASSETS[spec.asset].kind === "item" || isChunk(spec));
function placeAll(spec: GenSpec, skip: Set<number>, avoid: [number, number][]): Inst[] {
  const out = placeAll0(spec, skip, avoid);
  if (onGround(spec) && spec.mode !== "area") for (const it of out) { const f = groundScale(spec.ground!, it.y); it.s *= f; it.persp = f; it.depth = Math.min(it.depth, 0.72 + 0.28 * Math.min(1, f)); }      // far items: smaller + a little haze
  else if (spec.mode !== "area" && spec.opts?.farNear && out.length > 1 && !ASSETS[spec.asset].flat) {      // phase 5: far / near for brush, single and path items too (by height on screen)
    const ys = out.map((q) => q.y), y0 = Math.min(...ys), y1 = Math.max(...ys), fs = Number(spec.opts?.persp ?? 0.5), ns = Number(spec.opts?.nearSize ?? 1), dF = spec.depthFar ?? 0.75, dN = spec.depthNear ?? 1;
    for (const it of out) { const t = y1 > y0 ? (it.y - y0) / (y1 - y0) : 1, f = lerp(fs, ns, t); it.s *= f; it.persp = f; it.depth = lerp(dF, dN, t); }
  }
  if (spec.mode === "area" && spec.opts?.nearSize !== undefined && Number(spec.opts.nearSize) !== 1) { const ns = Number(spec.opts.nearSize); for (const it of out) { const k = 1 + (ns - 1) * Math.max(0, Math.min(1, (it.persp - Number(spec.opts?.persp ?? 0.5)) / Math.max(1e-6, 1 - Number(spec.opts?.persp ?? 0.5)))); it.s *= k; } }
  if (spec.mode === "path" && (spec.cluster ?? 0) > 0) {      // clusters along a path: clearings between groups
    const cl = clamp(spec.cluster ?? 0), clS = Math.sqrt(7000 / Math.max(0.002, spec.density ?? ASSETS[spec.asset].density)) * 3.5;
    return out.filter((it) => fbm2(it.x / clS, it.y / clS, spec.seed) >= 0.3 + cl * 0.32);
  }
  return out;
}
function placeAll0(spec: GenSpec, skip: Set<number>, avoid: [number, number][]): Inst[] {
  const meta = ASSETS[spec.asset], V = variantCount(spec), out: Inst[] = [], vr = clamp(spec.variation);
  if (meta.band) return spec.path && spec.path.length > 1 ? [{ x: 0, y: 0, s: 1, flip: 1, variant: 0, depth: spec.depthNear ?? 1, gi: 0, layer: 0, persp: 1, rot: 0, op: 1 }] : [];      // a road / path: one band along the whole line
  const dF = spec.depthFar ?? meta.depth ?? 1, dN = spec.depthNear ?? meta.depth ?? 1;
  let next = 0;
  const giNext = () => { while (skip.has(next)) next++; return next++; };
  if (meta.kind === "layer" && !isChunk(spec) && spec.mode === "path" && spec.path && spec.path.length > 2) {      // a layer drawn into a shape (a lake with your own shore line)
    const xs = spec.path.map((q) => q[0]), ys = spec.path.map((q) => q[1]);
    return [{ x: Math.min(...xs), y: Math.max(...ys), s: 1, flip: 1, variant: 0, depth: dN, gi: 0, layer: 0, persp: 1, rot: 0, op: 1 }];
  }
  if (meta.kind === "layer" && !isChunk(spec)) {
    const a = spec.area ?? { x0: 0, y0: 0, x1: 1920, y1: 1080 }, n = Math.max(1, Math.min(4, Number(spec.opts?.layers ?? 1)));
    for (let k = 0; k < n; k++) { const t = n > 1 ? k / (n - 1) : 1; out.push({ x: a.x0, y: a.y1, s: 1, flip: 1, variant: 0, depth: lerp(dF, dN, t), gi: k, layer: k, persp: 1, rot: 0, op: 1 }); }
    return out;
  }
  if (spec.mode === "area" && spec.area) {
    const a = spec.area, x0 = Math.min(a.x0, a.x1), x1 = Math.max(a.x0, a.x1), y0 = Math.min(a.y0, a.y1), y1 = Math.max(a.y0, a.y1);
    const r = rng(spec.seed * 31 + 7), persp = meta.flat ? 1 : Number(spec.opts?.persp ?? 0.5), dens = Math.max(0.002, spec.density ?? meta.density);
    const G = onGround(spec) ? spec.ground! : null;
    const rNear = Math.sqrt(7000 / dens), ty = (y: number) => (y1 > y0 ? (y - y0) / (y1 - y0) : 1), sAt = (y: number) => (G ? groundScale(G, y) : lerp(persp, 1, ty(y)));
    const cl = clamp(spec.cluster ?? 0), clS = rNear * 3.5;
    const pts = poisson(r, x0, y0, x1, y1, (_x, y) => rNear * sAt(y), MAX_ITEMS * 2);
    for (const [x, y] of pts) {
      if (cl > 0 && fbm2(x / clS, y / clS, spec.seed) < 0.3 + cl * 0.32) continue;      // clearings
      if (avoid.some(([ax, ay]) => Math.hypot(ax - x, ay - y) < rNear * sAt(y) * 0.7)) continue;
      const pr = rng(Math.floor(x * 13 + y * 7) ^ spec.seed);
      out.push({ x, y, s: sAt(y) * (1 + (pr() * 2 - 1) * 0.3 * vr), flip: meta.flip === true && pr() < 0.5 ? -1 : 1, variant: Math.floor(pr() * V), depth: lerp(dF, dN, ty(y)), gi: 0, layer: 0, persp: sAt(y), rot: 0, op: 1 });
      if (out.length >= MAX_ITEMS) break;
    }
  } else if (spec.mode === "path" && spec.path && spec.path.length > 1) {
    pathInstances(spec, V, vr, dF, dN, out);
  } else {
    for (const [pi, p] of (spec.points ?? []).entries()) {
      const pr = rng(p.seed ^ (spec.seed * 2654435761));
      out.push({ x: p.x, y: p.y, s: p.s * (1 + (pr() * 2 - 1) * 0.25 * vr), flip: meta.flip === true && pr() < 0.5 ? -1 : 1, variant: Math.floor(pr() * V), depth: dN, gi: pi, layer: 0, persp: 1, rot: 0, op: 1 });
    }
  }
  if (!isFollow(spec)) out.sort((p, q) => p.y - q.y);      // following a path: drawn in path order (a fan of trees overlaps evenly)
  if (spec.mode === "area" || spec.mode === "path") for (const it of out) it.gi = giNext();
  return out;
}
function applyEdits(spec: GenSpec, out: Inst[], skip: Set<number>): Inst[] {
  // symbol-tool edits (moved / resized / turned / faded / erased items), then back to front again
  const E = spec.edits;
  const res = out.filter((it) => (!skip.has(it.gi) || spec.mode === "area" || spec.mode === "path") && !E?.[it.gi]?.del);
  if (E) { for (const it of res) { const e = E[it.gi]; if (!e) continue; it.x += e.dx ?? 0; it.y += e.dy ?? 0; it.s *= e.s ?? 1; it.rot += e.rot ?? 0; it.op *= e.op ?? 1; } if (!isFollow(spec)) res.sort((p, q) => p.y - q.y); }
  return res;
}

// path mode: items standing ON the path (spaced along it), in a band UNDER / ABOVE it, or FILLING the closed shape (biggest in the middle)
const nearestOn = (P: [number, number][], x: number, y: number, closed: boolean) => {
  let best = Infinity, qx = 0, qy = 0;
  for (let i = 0; i < (closed ? P.length : P.length - 1); i++) {
    const a = P[i], b = P[(i + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    const px = a[0] + dx * t, py = a[1] + dy * t, d = Math.hypot(x - px, y - py);
    if (d < best) { best = d; qx = px; qy = py; }
  }
  return { d: best, x: qx, y: qy };
};
const insidePoly = (P: [number, number][], x: number, y: number) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
function pathInstances(spec: GenSpec, V: number, vr: number, dF: number, dN: number, out: Inst[]) {
  const meta = ASSETS[spec.asset], P = spec.path!, pm = spec.pathMode ?? "on", r = rng(spec.seed * 31 + 11);
  const dens = Math.max(0.002, spec.density ?? meta.density), rNear = Math.sqrt(7000 / dens), flipOK = meta.flip === true;
  const push = (x: number, y: number, s: number, depth: number) => { const pr = rng(Math.floor(x * 13 + y * 7) ^ spec.seed); out.push({ x, y, s: s * (1 + (pr() * 2 - 1) * 0.3 * vr), flip: flipOK && pr() < 0.5 ? -1 : 1, variant: Math.floor(pr() * V), depth, gi: 0, layer: 0, persp: s, rot: 0, op: 1 }); };
  if (pm === "on" && meta.even) {      // fences: panels end to end along the path, turned to follow it
    const step = spec.size * 1.2 * 0.98;
    for (let i = 0; i < P.length - 1 && out.length < MAX_ITEMS; i++) {
      const a = P[i], b = P[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
      for (let d = step / 2; d < L + step * 0.3; d += step) { const t = Math.min(1, d / L); out.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, s: 1, flip: 1, variant: 0, depth: dN, gi: 0, layer: 0, persp: 1, rot: Math.abs(ang) < 60 ? ang : 0, op: 1 }); }
    }
    return;
  }
  if (pm === "on" && (spec.pathAlign ?? "up") !== "up") {      // follow the path: even spacing by arc length, direction from the smoothed tangent (no jumps at corners)
    const step = rNear * 0.55, seg: number[] = [0];
    for (let i = 1; i < P.length; i++) seg.push(seg[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const total = seg[seg.length - 1], at = (d: number): [number, number] => { d = Math.max(0, Math.min(total, d)); let i = 1; while (i < seg.length - 1 && seg[i] < d) i++; const t = (d - seg[i - 1]) / Math.max(1e-6, seg[i] - seg[i - 1]); return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t]; };
    const n = Math.max(1, Math.floor(total / step)), gap = total / n, h = Math.max(gap * 0.8, 10);
    for (let k = 0; k <= n && out.length < MAX_ITEMS; k++) {
      const d = k * gap, [x, y] = at(d), a = at(d - h), b = at(d + h), ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
      push(x, y, 1, dN); out[out.length - 1].rot = spec.pathAlign === "flip" ? ang + 180 : ang;
    }
    return;
  }
  if (pm === "on") {      // upright: spacing measured along the whole path (short segments of a smooth curve no longer stop it), a little jitter
    const step = rNear * 0.55, seg: number[] = [0];
    for (let i = 1; i < P.length; i++) seg.push(seg[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const total = seg[seg.length - 1];
    let i = 1;
    for (let d = r() * step; d < total && out.length < MAX_ITEMS; d += step * (0.75 + r() * 0.5)) {
      while (i < seg.length - 1 && seg[i] < d) i++;
      const t = (d - seg[i - 1]) / Math.max(1e-6, seg[i] - seg[i - 1]), j = (r() - 0.5) * step * 0.25;
      push(P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t + j, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t, 1, dN);
    }
    return;
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of P) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const band = spec.band ?? rNear * 3;
  if (pm === "under") y1 += band; else if (pm === "above") y0 -= band;
  const persp = meta.flat ? 1 : Number(spec.opts?.persp ?? 0.5), ty = (y: number) => (y1 > y0 ? (y - y0) / (y1 - y0) : 1), sAt = (y: number) => lerp(persp, 1, ty(y));
  const pts = poisson(r, x0, y0, x1, y1, (_x, y) => rNear * (pm === "fill" ? 0.8 : sAt(y)), MAX_ITEMS * 2);
  if (pm === "fill") {
    const keep = pts.filter(([x, y]) => insidePoly(P, x, y)).map(([x, y]) => ({ x, y, e: nearestOn(P, x, y, true).d }));
    const eMax = Math.max(1, ...keep.map((q) => q.e));
    for (const q of keep) { if (out.length >= MAX_ITEMS) break; const k = Math.min(1, q.e / eMax); push(q.x, q.y, lerp(0.5, 1.1, Math.sqrt(k)), lerp(dF, dN, ty(q.y))); }
    return;
  }
  for (const [x, y] of pts) {
    if (out.length >= MAX_ITEMS) break;
    const q = nearestOn(P, x, y, false);
    if (q.d > band || (pm === "under" ? y < q.y : y > q.y)) continue;
    push(x, y, sAt(y), lerp(dF, dN, ty(y)));
  }
}

// one instance -> its part shapes (children of the generator group gid)
function motionFor(m: Motion | null | undefined, part: Part, item: Item, inst: Inst, gi: number, seed: number): Motion[] | undefined {
  if (!m || part.move === false) return undefined;
  const ps = part.s ?? 1;
  if (m.type === "sway") return [{ ...m, root: -(part.y ?? 0) / ps, h: item.h / ps }];
  if (m.type === "drift") return [{ type: "drift", speed: m.speed * (0.35 + 0.65 * inst.persp) * (0.8 + 0.4 * rng(gi * 977 + seed)()) }];
  if (m.type === "twinkle") { const r = rng(gi * 131 + seed); return [{ type: "twinkle", amount: m.amount * range(r, 0.4, 1), speed: m.speed * range(r, 0.5, 1.6) }]; }
  return [m];
}
const partH = (p: Part) => { const b = geomBox(p.geom ?? { type: "path", d: p.d! }); return b.y1 - b.y0; };
// ids = (item index : part index) -> id of the previous build: kept so the selection survives a reroll and the renderer shows the old bitmap until the new one is ready
// a part's place: its offset turns with the item (spinner / path direction), around the item's ground point
const turned = (inst: Inst, rot: number, px: number, py: number) => { const a = (rot * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a); return { x: inst.x + inst.s * (c * px - sn * py), y: inst.y + inst.s * (sn * px + c * py) }; };
export function nodesFor(spec: GenSpec, gid: Id, inst: Inst, ids?: Map<string, Id>, shadow?: ShadowSpec | null, outline?: Stroke | null): ShapeNode[] {
  const meta = ASSETS[spec.asset], a = spec.area ?? { x0: 0, y0: 0, x1: 1920, y1: 1080 };
  const chunk = isChunk(spec), ox = chunk ? -chunkW(spec) / 2 : 0;
  const item = meta.band ? buildVariant({ ...spec, opts: { ...spec.opts, ...(spec.ground ? { gh: spec.ground.horizon, gf: spec.ground.far, gH: spec.ground.h } : {}) } }, 0, 0, 0, 0, 1, spec.path ?? []) : chunk ? buildVariant({ ...spec, opts: { ...spec.opts, chunk: true } }, inst.variant, chunkW(spec), spec.size) : meta.kind === "layer" ? (spec.mode === "path" && spec.path ? buildVariant(spec, 0, 0, 0, inst.layer, 1, spec.path.map(([x, y]) => [x - inst.x, y - inst.y] as [number, number])) : buildVariant(spec, 0, Math.abs(a.x1 - a.x0), Math.abs(a.y1 - a.y0), inst.layer, Math.max(1, Number(spec.opts?.layers ?? 1)))) : buildVariant(spec, inst.variant);
  const sh = shadow ? shadowPart(item, shadow, inst.flip) : null, parts = sh ? [sh, ...item.parts] : item.parts;
  return parts.map((p, k) => {
    const ps = p.s ?? 1, fx = inst.flip, isSh = p === sh;
    return { id: ids?.get(inst.gi + ":" + p.name + ":" + parts.slice(0, k).filter((q) => q.name === p.name).length) ?? uid("s"), kind: "shape", name: `${meta.label} ${inst.gi + 1} · ${p.name}`, parent: gid, visible: true, locked: false, opacity: (p.opacity ?? 1) * inst.op, depth: inst.depth,
      t: { ...turned(inst, isSh ? 0 : inst.rot, fx * ((p.x ?? 0) + ox), p.y ?? 0), rot: isSh ? 0 : inst.rot, sx: inst.s * (isSh ? 1 : fx) * ps, sy: inst.s * ps * (p.sy ?? 1) },      // sy: a squashed part (a round light pool lying on the ground)
      geom: p.geom ?? { type: "path", d: p.d || "M 0 0 Z" }, fill: p.fill, gi: inst.gi,
      stroke: p.stroke ? { ...p.stroke } : outline && !isSh && !p.blend && !meta.band && !["sky", "stars", "moon"].includes(spec.asset) ? { color: outline.color, width: outlineWorld(outline.width, (p.geom || p.d ? partH(p) : item.h) * inst.s * ps) / Math.max(1e-6, inst.s * ps) } : null,      // the style kit's outline, same width on screen
      ...(isSh && shadow ? { extra: { sh: [shadow.angle, shadow.length * (shadow.size ?? 1), inst.flip], ...(shadow.onto ? { mask: { id: shadow.onto, mode: "alpha", invert: false } } : {}) } } : {}),      // onto = the shadow only falls on that object      // how it was cast: Sun & time re-aims it (core/sun.ts)
      ...(p.obj && !isSh ? { extra: { obj: p.obj } } : {}),      // object maps (9d): which object of an imported drawing
      ...(p.blend ? { blend: p.blend } : {}), ...(p.glow ? { glow: p.glow } : {}), ...(p.blur ? { blur: p.blur } : {}), ...(p.water ? { water: p.water } : {}), ...(() => { const mo = p.motion ?? motionFor(spec.motion, p, item, inst, inst.gi, spec.seed); return mo ? { motion: mo } : {}; })() } as ShapeNode;
  });
}

export function defaultSpec(asset: AssetId, mode: GenSpec["mode"], colors?: string[], extra: Partial<GenSpec> = {}): GenSpec {
  const m = ASSETS[asset];
  const shadowed = ["pine", "roundtree", "bush", "rock", "cactus", "bench", "tent", "fence"].includes(asset) || (asset.startsWith("u:") && !m.flat);
  return { asset, mode, seed: Math.floor(Math.random() * 1e6), size: m.size, variation: 0.6, colors: colors ?? [...m.colors], motion: m.motion ? { ...m.motion } : null, density: m.density, cluster: 0,
    edges: "smooth", ...(m.kind === "item" && !m.flat ? { shadow: { ...DEFAULT_SHADOW, type: shadowed ? "soft" : "off" } as ShadowSpec } : {}), ...extra };
}
const genName = (spec: GenSpec) => `${ASSETS[spec.asset].label}${spec.mode === "area" ? " (area)" : spec.mode === "brush" ? " (brush)" : spec.mode === "path" ? ` (path: ${spec.pathMode ?? "on"})` : ""}`;

// the children of a generator, rebuilt (keeps locked items, and the order back to front)
function rebuild(scene: Scene, g: GroupNode, spec: GenSpec): Scene {
  ensureLib(scene);
  if (!ASSETS[spec.asset]) return { ...scene, nodes: { ...scene.nodes, [g.id]: { ...g, gen: spec } } };      // a user asset that is missing: keep the items as they are
  const old = g.children.map((id) => scene.nodes[id]).filter(Boolean) as SceneNode[];
  const lockedGi = new Set(old.filter((n) => n.locked && n.kind === "shape" && n.gi !== undefined).map((n) => (n as ShapeNode).gi!));
  const kept = old.filter((n) => n.kind === "shape" && n.gi !== undefined && lockedGi.has(n.gi));
  const avoid: [number, number][] = [];
  for (const gi of lockedGi) { const p = kept.find((n) => (n as ShapeNode).gi === gi); if (p) avoid.push([p.t.x, p.t.y]); }
  const ids = new Map<string, Id>(), sh = resolveShadow(spec, scene), ol = kitOf(scene.look?.kit ?? "").outline;
  const seenName = new Map<string, number>();
  for (const n of old) if (n.kind === "shape" && n.gi !== undefined && !lockedGi.has(n.gi)) { const nm = n.gi + ":" + n.name.slice(n.name.indexOf(" · ") + 3), k = seenName.get(nm) ?? 0; seenName.set(nm, k + 1); ids.set(nm + ":" + k, n.id); }
  const made: { x: number; y: number; s: number; nodes: SceneNode[] }[] = instances(spec, lockedGi, spec.mode === "area" ? avoid : []).filter((it) => !lockedGi.has(it.gi)).map((it) => ({ x: it.x, y: it.y, s: it.s, nodes: nodesFor(spec, g.id, it, ids, sh, ol) }));
  for (const gi of lockedGi) { const ns = kept.filter((n) => (n as ShapeNode).gi === gi); if (ns.length) made.push({ x: ns[0].t.x, y: ns[0].t.y, s: 1, nodes: ns }); }
  if (spec.grad?.on && spec.grad.amount > 0) gradTint(spec, made);
  if ((ASSETS[spec.asset].kind !== "layer" || isChunk(spec)) && !isFollow(spec)) made.sort((a, b) => a.y - b.y);
  const nodes: Record<Id, SceneNode> = {};
  for (const [id, n] of Object.entries(scene.nodes)) if (n.parent !== g.id || lockedGi.has((n as ShapeNode).gi ?? -1)) nodes[id] = n;
  const children: Id[] = [];
  for (const m of made) for (const n of m.nodes) { nodes[n.id] = n; children.push(n.id); }
  nodes[g.id] = { ...g, gen: spec, children };
  return { ...scene, nodes };
}

// gradient tint (phase 3): every item's colours mixed toward a gradient across the whole generator ("all") or within each item ("each")
function gradTint(spec: GenSpec, made: { x: number; y: number; s: number; nodes: SceneNode[] }[]) {
  const G = spec.grad!; if (!made.length) return;
  const B = { x0: Math.min(...made.map((m) => m.x)), y0: Math.min(...made.map((m) => m.y)), x1: Math.max(...made.map((m) => m.x)), y1: Math.max(...made.map((m) => m.y)) };
  if (B.x1 - B.x0 < 1) { B.x0 -= 1; B.x1 += 1; } if (B.y1 - B.y0 < 1) { B.y0 -= 1; B.y1 += 1; }
  for (const m of made) {
    const H = spec.size * (m.s || 1), ib = { x0: m.x - H / 2, y0: m.y - H, x1: m.x + H / 2, y1: m.y };
    for (let k = 0; k < m.nodes.length; k++) {
      const n = m.nodes[k]; if (n.kind !== "shape" || n.name.endsWith("cast shadow")) continue;
      const u = G.mode === "all" ? along(B, G.angle, m.x, m.y) : along(ib, G.angle, n.t.x, n.t.y - H * 0.3), c = stopAt(G.stops, u);
      m.nodes[k] = { ...n, fill: tintPaint(n.fill, c, G.amount) };
    }
  }
}
// the ground plane of the scene, as generators carry it (undefined when off)
export const groundSpec = (scene: Scene): GenSpec["ground"] => (scene.ground?.on ? { horizon: scene.ground.horizon, far: scene.ground.far, h: scene.frame.h } : undefined);
// turn the ground plane on / off / move it: every generator follows
export function setGround(scene: Scene, ground: NonNullable<Scene["ground"]>): Scene {
  let s: Scene = { ...scene, ground }; const gs = groundSpec(s);
  for (const g of generators(s)) if (JSON.stringify(g.gen!.ground) !== JSON.stringify(gs)) s = regenerate(s, g.id, { ground: gs });
  return s;
}
export function addGenerator(scene: Scene, spec0: GenSpec, name?: string, index?: number): { scene: Scene; id: Id } {
  const spec: GenSpec = scene.ground?.on && !spec0.ground ? { ...spec0, ground: groundSpec(scene) } : spec0;
  const id = uid("g"), g: GroupNode = { id, kind: "group", name: name ?? genName(spec), parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: [], gen: spec };
  const root = [...scene.root]; root.splice(index ?? root.length, 0, id);
  return { scene: rebuild(withAsset({ ...scene, nodes: { ...scene.nodes, [id]: g }, root }, spec.asset), g, spec), id };
}
export function regenerate(scene: Scene, gid: Id, patch: Partial<GenSpec> = {}): Scene {
  const g = scene.nodes[gid];
  if (!g || g.kind !== "group" || !g.gen) return scene;
  return rebuild(scene, g, { ...g.gen, ...patch });
}
// generated items -> plain shapes you can edit (one group per item, right above the generator); the generator stops making them
export function detachItems(scene: Scene, gid: Id, gis: Iterable<number>): { scene: Scene; groups: Id[]; shapes: Id[]; from: Record<Id, Id> } {
  const g = scene.nodes[gid]; if (!g || g.kind !== "group" || !g.gen) return { scene, groups: [], shapes: [], from: {} };
  const edits = { ...(g.gen.edits ?? {}) }, groups: GroupNode[] = [], kids: Record<Id, SceneNode> = {}, shapes: Id[] = [], from: Record<Id, Id> = {};
  for (const gi of new Set(gis)) {
    const parts = g.children.map((c) => scene.nodes[c]).filter((q): q is ShapeNode => q?.kind === "shape" && q.gi === gi); if (!parts.length) continue;
    const grp: GroupNode = { id: uid("g"), kind: "group", name: `${g.name.replace(/ \(.*\)$/, "")} ${gi + 1}`, parent: g.parent, visible: true, locked: false, opacity: g.opacity, depth: g.depth, t: { ...g.t }, children: [] };
    for (const q of parts) { const c: ShapeNode = { ...q, id: uid("s"), parent: grp.id }; delete c.gi; kids[c.id] = c; grp.children.push(c.id); shapes.push(c.id); from[q.id] = c.id; }
    groups.push(grp); edits[gi] = { ...(edits[gi] ?? {}), del: true };
  }
  if (!groups.length) return { scene, groups: [], shapes: [], from };
  let s = regenerate(scene, gid, { edits });
  const list = g.parent ? (s.nodes[g.parent] as GroupNode).children : s.root;
  s = addNodes(s, groups, g.parent, list.indexOf(gid) + 1);
  return { scene: { ...s, nodes: { ...s.nodes, ...kids } }, groups: groups.map((q) => q.id), shapes, from };
}
export const reroll = (scene: Scene, gid: Id) => regenerate(scene, gid, { seed: Math.floor(Math.random() * 1e6) });
export const generators = (scene: Scene) => Object.values(scene.nodes).filter((n): n is GroupNode => n.kind === "group" && !!n.gen);
export function rerollAll(scene: Scene) { let s = scene; for (const g of generators(scene)) s = reroll(s, g.id); return s; }
// the generator a node belongs to (the group itself or its parent)
export function genOf(scene: Scene, id: Id): GroupNode | null {
  const n = scene.nodes[id];
  if (!n) return null;
  if (n.kind === "group" && n.gen) return n;
  const p = n.parent ? scene.nodes[n.parent] : null;
  return p && p.kind === "group" && p.gen ? p : null;
}
// lock / unlock whole items (every part of each touched item)
export function lockItems(scene: Scene, ids: Id[], lock: boolean): Scene {
  const want = new Set<string>();
  for (const id of ids) { const n = scene.nodes[id]; if (n?.kind === "shape" && n.gi !== undefined && n.parent) want.add(n.parent + ":" + n.gi); }
  const nodes = { ...scene.nodes };
  let changed = false;
  for (const n of Object.values(scene.nodes)) if (n.kind === "shape" && n.gi !== undefined && want.has(n.parent + ":" + n.gi) && n.locked !== lock) { nodes[n.id] = { ...n, locked: lock }; changed = true; }
  return changed ? { ...scene, nodes } : scene;
}
export function unlockAll(scene: Scene, gid: Id): Scene {
  const g = scene.nodes[gid]; if (!g || g.kind !== "group") return scene;
  return lockItems(scene, g.children, false);
}
// bake: the items become ordinary shapes in an ordinary group (no more regenerate)
export function bake(scene: Scene, gid: Id): Scene {
  const g = scene.nodes[gid]; if (!g || g.kind !== "group" || !g.gen) return scene;
  const { gen: _g, ...rest } = g;
  return { ...scene, nodes: { ...scene.nodes, [gid]: { ...rest, name: g.name + " (baked)" } } };
}
// add points to a single / brush generator (stable: old items keep their look)
export function addPoints(scene: Scene, gid: Id, pts: { x: number; y: number; s: number }[]): Scene {
  const g = scene.nodes[gid]; if (!g || g.kind !== "group" || !g.gen) return scene;
  return regenerate(scene, gid, { points: [...(g.gen.points ?? []), ...pts.map((p) => ({ ...p, seed: Math.floor(Math.random() * 1e9) }))] });
}
export function newPoints(pts: { x: number; y: number; s: number }[]) { return pts.map((p) => ({ ...p, seed: Math.floor(Math.random() * 1e9) })); }
