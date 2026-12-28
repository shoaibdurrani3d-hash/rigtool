// Match scene, steps 5 and 6 (VFX): what an effect does to the ground it stands on (soft shadow, glow, burn mark, wet patch, stain), and
// where it stands between the things of the scene (part behind them, part in front, haze when it is far away). Pure: the renderer asks.
import { affApply, affInv, camAff, geomBox, worldAff } from "./geom";
import { areaOf } from "./fxArea";
import { type FxOwn, type V3 } from "./fxMatch";
import { emVal, emitOf, inLoops, REAL, zoneOf, type RealFx } from "./particles";
import type { Aff } from "./geom";
import type { Id, Scene, SceneNode, ShapeNode } from "./types";

// what each effect of the library leaves on the ground: shadow, glow, burn, wet, stain (0..1); not in the list = it does not touch it
export interface Touch { shadow?: number; glow?: number; burn?: number; wet?: number; stain?: number }
const T: [RegExp, Touch][] = [
  [/^fire-(camp|small|blaze|blue|green|violet|wall|ground|wreck|flare|candle)$/, { glow: 1, burn: 0.8, shadow: 0.35 }],
  [/^boom-air$/, {}], [/^boom-/, { shadow: 1, glow: 1, burn: 1 }],
  [/^smoke-(black|poof|vent|red|blue|yellow|pink|toxic)$/, { shadow: 0.9 }], [/^dust-(land|slam|run|skid|collapse|stones?|up)/, { shadow: 0.8 }], [/^de-(rubble|wall|wood|stone|glass|metal|gravel|rockfall|volcano)$/, { shadow: 0.6 }], [/^de-volcano$/, { shadow: 0.8, glow: 1, burn: 1 }],
  [/^sh-(blast|nuke)$/, { shadow: 0.9, glow: 1, burn: 1 }], [/^sh-(ground|land)$/, { shadow: 0.6 }], [/^zap-(strike|ground)$/, { glow: 0.9, burn: 0.8 }], [/^zap-(tesla|storm)$/, { glow: 0.6 }],
  [/^magic-(circle|portal|dark|soul|appear|heal|charge)$/, { glow: 0.8 }], [/^wa-(splash|huge|burst|hit|puddle|pipe|fountain|drip|jet)$/, { wet: 1 }], [/^li-/, { stain: 1 }],
  [/^ic-(crystal|spikes|wall|magic|burst)$/, { shadow: 0.7 }], [/^na-(flowers|tree|sakuratree|vines|thorns|grass)$/, { shadow: 0.5 }], [/^cr-(slam|quake|ground|hell|lava)$/, { shadow: 0.4 }] ];
export const touchOf = (preset: string | undefined): Touch | null => { if (!preset) return null; let hit: Touch | null = null; for (const [r, t] of T) if (r.test(preset)) { hit = { ...t }; if (preset !== "de-volcano") break; } return hit && Object.keys(hit).length ? hit : null; };

// ---- where the things of the scene stand ----
export interface Stand { key: string; from: number; to: number; feet: number; x0: number; x1: number; y0: number; y1: number; depth: number; one: boolean }      // one = drawn in one run, so it can be moved
const BACK = new Set(["sky", "stars", "moon", "cloud", "mountains", "hills", "skyline", "water", "sea", "river", "road", "path", "ground", "street", "field", "floor", "wall", "rain", "snow", "fog"]);
type Drawn1 = { nd: ShapeNode; m: Aff; em?: number; sx?: unknown };
// the tree, bench, lamp or character a drawn shape belongs to (null = scenery behind, or something you drew yourself: its place in Layers counts)
export function standKey(s: Scene, n: ShapeNode): string | null {
  const g = n.parent ? s.nodes[n.parent] : undefined; if (g?.kind === "group" && g.gen) return BACK.has(String(g.gen.asset)) ? null : n.parent + ":" + n.gi;
  let q: SceneNode | undefined = g, top: Id | null = null; while (q) { if ((q.extra as { rig?: unknown } | undefined)?.rig) top = q.id; q = q.parent ? s.nodes[q.parent] : undefined; } return top;
}
const SHADE = /(cast shadow|light (cone|pool))$/;      // these lie on the ground and stay there when the thing itself moves in the order
export function standsOf(s: Scene, L: Drawn1[]): Map<string, Stand> {
  const M = new Map<string, Stand>(); L.forEach((v, i) => { if (v.em !== undefined || v.sx) return; const k = standKey(s, v.nd); if (!k) return; if (SHADE.test(v.nd.name)) return; let q = M.get(k); if (!q) M.set(k, (q = { key: k, from: i, to: i, feet: NaN, x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, depth: v.nd.depth, one: true })); else { if (i !== q.to + 1) q.one = false; q.to = i; }
    const gen = k.includes(":"); if (gen && Number.isNaN(q.feet)) q.feet = v.m[5]; const b = geomBox(v.nd.geom); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const p = affApply(v.m, x, y); q.x0 = Math.min(q.x0, p[0]); q.x1 = Math.max(q.x1, p[0]); q.y0 = Math.min(q.y0, p[1]); q.y1 = Math.max(q.y1, p[1]); } });
  for (const q of M.values()) if (Number.isNaN(q.feet)) q.feet = q.y1; return M;
}
// how far away the ground is at a height of the picture: like the thing that stands nearest to it
export function depthAt(M: Map<string, Stand>, y: number): number { let d = 1, b = 90; for (const q of M.values()) { const a = Math.abs(q.feet - y); if (a < b) { b = a; d = q.depth; } } return Math.max(0, Math.min(1, d)); }

export interface Base { x: number; y: number; k: number; touch: Touch | null }      // on the picture; k = its scale
// the spot an effect stands on (null = it flies, follows a body, fills an area or comes through depth: the ground does not know it)
export function baseOf(s: Scene, n: ShapeNode, own: FxOwn, M: Map<string, Stand>): Base | null {
  const e = emitOf(n); if (!e || own.stand === "no") return null; const t0 = touchOf(e.preset), sure = own.stand === "yes"; if (!t0 && !sure) return null;
  if (!sure && (e.src || emVal(e, "zone") === "cursor" || emVal(e, "dz") || areaOf(n)?.areas.length)) return null;
  const p = n.parent ? s.nodes[n.parent] : undefined, g: SceneNode = p?.kind === "group" ? p : n; if (!sure && [n.id, g.id].some((id) => (s.anim?.tracks[id]?.["t.y"]?.length ?? 0) > 1)) return null;
  const m = worldAff(s, g, false), C = camAff(s.camera, s.frame.w, s.frame.h, n.depth), fl = s.mods?.find((q) => q.on && q.type === "collide" && q.targets.includes(n.id)), wy = fl ? Number(fl.p.floor ?? m[5]) : m[5], [x, y] = affApply(C, m[4], wy);
  let top = Infinity; for (const q of M.values()) top = Math.min(top, q.feet); if (!sure && y < (Number.isFinite(top) ? top - 40 : s.frame.h * C[3] * 0.45)) return null;      // up in the sky
  return { x, y, k: Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) * C[0], touch: t0 ?? { shadow: 0.6 } };
}

// does it stand on water? The last piece of scenery drawn under its foot says so (a splash wets no lake, a fire burns none)
const AIR = new Set(["sky", "stars", "moon", "cloud", "rain", "snow", "fog"]);
export function onWater(s: Scene, L: Drawn1[], i0: number, B: Base): boolean {
  for (let i = i0 - 1; i >= 0; i--) { const v = L[i], g = v.nd.parent ? s.nodes[v.nd.parent] : undefined; if (v.em !== undefined || v.sx || SHADE.test(v.nd.name) || g?.kind !== "group" || !g.gen) continue; const a = String(g.gen.asset); if (!BACK.has(a) || AIR.has(a)) continue; const [x, y] = affApply(affInv(v.m), B.x, B.y), b = geomBox(v.nd.geom); if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1 || !inLoops(zoneOf(v.nd.geom).loops, x, y)) continue; return a === "water" || a === "sea" || a === "river"; } return false;
}

// ---- the marks on the ground ----
export interface Mark { kind: 0 | 1 | 2 | 3 | 4; x: number; y: number; rx: number; ry: number; a: number; seed: number; hot: number; col: V3 }      // 0 shadow 1 glow 2 burn 3 wet 4 stain; hot = how much it still glows
const sm = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, COVER = new Set(["smoke", "wisp", "boom", "spike", "iceb", "ice", "rock", "brick", "wood", "metal", "plant"]);
const hexv = (c: unknown): V3 => { const v = parseInt(String(c ?? "#888888").replace("#", "").slice(0, 6), 16) || 0; return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };
export function marksOf(s: Scene, B: Base, ems: ShapeNode[], L: RealFx[], f: number, k: number, day: number, light: { I: number; col: V3 } | null, water = false): Mark[] {
  const out: Mark[] = [], t = B.touch!, fps = s.anim?.fps ?? 24, seed = (B.x * 0.37 + B.y * 0.11) % 97, put = (kind: Mark["kind"], rx: number, a: number, col: V3, hot = 0, x = B.x, flat = 0.2) => { if (a > 0.012 && rx > 4) out.push({ kind, x, y: B.y, rx, ry: rx * flat, a: Math.min(1, a), seed, hot, col }); };
  if (t.shadow) {      // what hangs low over the ground darkens it
    let w = 0, sx = 0, sxx = 0, sz = 0; for (const q of L) { if (!COVER.has(q.kind)) continue; for (let i = 0; i < q.n; i++) { const o = i * REAL, solid = !!q.solid, plant = q.kind === "plant", hw = plant ? 30 * B.k : q.data[o + 2]; if (solid && q.data[o + 3] > 0.5) continue; const x = q.data[o], y = q.data[o + 1], h = Math.max(0, B.y - y - hw * 0.4), al = plant ? 0.12 : solid ? 1 : q.data[o + 11] * (1 - q.data[o + 15] * 0.8) * Math.max(0, 1 - q.data[o + 18] * 1.2), W = al * hw * hw * Math.exp(-h / (110 * B.k + hw * 0.7)); if (!(W > 0)) continue; w += W; sx += x * W; sxx += x * x * W; sz += hw * W; } }
    if (w > 0) { const x = sx / w, sd = Math.sqrt(Math.max(0, sxx / w - x * x)), z = sz / w, rx = sd * 1.5 + z * 0.85; put(0, rx, t.shadow * k * (water ? 0.6 : 1) * (0.2 + 0.32 * day) * Math.min(1, w / (rx * z * 1.4)), [0.06, 0.08, 0.14], 0, x, 0.17); } }
  if (t.glow && light) put(1, 190 * B.k * (0.6 + light.I), t.glow * k * light.I * (0.62 - 0.4 * day), light.col, 0, B.x, 0.24);
  if (water) return out;
  // marks that stay: worked out from when it burnt or splashed, never from the frame before
  const stay = (kind: 2 | 3 | 4, amount: number) => {
    let a = 0, rx = 0, hot = 0, col: V3 = kind === 2 ? [0.085, 0.065, 0.055] : [0.10, 0.14, 0.2];
    for (const n of ems) { const e = emitOf(n)!, P = (q: string) => Number(emVal(e, q)), real = String(emVal(e, "real")), heat = P("heat"), wet = ["crown", "column", "splat", "gush", "drop"].includes(real); if (kind === 2 ? !((heat > 0.4 && (real === "flame" || real === "boom")) || (real === "bolt" && heat > 0)) : !wet) continue; if (kind === 4) col = hexv(emVal(e, "c1"));
      const box = geomBox(n.geom), start = P("start"), burst = e.p.mode === "burst", every = Math.round(P("every")), size = real === "bolt" ? 70 * B.k : P("size") * B.k, wide = ((box.x1 - box.x0) / 2) * B.k; let now = 0, h1 = 0;
      if (burst) { const last = every > 0 ? start + Math.floor((f - start) / every) * every : start; for (const b of every > 0 ? [last, last - every] : [last]) { if (b < start || b > f) continue; const g = (f - b) / fps, stays = kind === 2 ? 9 : 7; now = Math.max(now, sm(0, 0.22, g) * (1 - sm(stays * 0.45, stays, g))); h1 = Math.max(h1, 1 - sm(0.1, 2.6, g)); } }
      else { const stop = P("stop"), pre = start > 0 ? 0 : P("pre"), on = (Math.min(f, stop > 0 ? stop : f) - start) / fps + pre, off = stop > 0 && f > stop ? (f - stop) / fps : 0; if (on > 0) { now = Math.max(1 - Math.exp(-on / 1.4), e.p.mode === "hold" ? 1 : 0) * (1 - sm(4, 9, off)); h1 = 1 - sm(0, 2, off); } }
      if (now <= 0) continue; const r = burst ? wide + size * (kind === 2 ? 1.25 : 1.05) : wide + size * (kind === 2 ? 0.55 : 0.8); a = Math.max(a, now); hot = Math.max(hot, kind === 2 ? h1 : 0); rx = Math.max(rx, r * (0.72 + 0.28 * now)); }
    if (a > 0) put(kind, Math.min(rx, 900 * B.k), a * amount * k * (kind === 2 ? 0.82 : kind === 3 ? 0.46 : 0.85), col, hot, B.x, kind === 2 ? 0.19 : 0.17); };
  if (t.burn) stay(2, t.burn); if (t.wet) stay(3, t.wet); if (t.stain) stay(4, t.stain); return out.sort((p, q) => (p.kind === 1 ? 1 : 0) - (q.kind === 1 ? 1 : 0));      // the glow comes last
}

// ---- its place between things ----
const NOCUT = new Set(["crack", "split", "glass", "dry", "ring", "wave", "slash", "plant", "bolt", "frost", "spike", "iceb", "crown", "column"]);
// one layer as two: the far half and the near half of its particles (rk = how near each row is)
export function halves(r: RealFx, rk: ArrayLike<number> | undefined): [RealFx | null, RealFx | null] {
  if (NOCUT.has(r.kind) || !rk || r.n < 2) return [null, r]; const at = (i: number) => (r.kind === "dot" || r.kind === "drop" ? (rk[i] * 0.61803) % 1 : rk[i]), I: number[][] = [[], []]; for (let i = 0; i < r.n; i++) I[at(i) < 0.5 ? 0 : 1].push(i);
  const cut = (l: number[]): RealFx | null => { if (!l.length) return null; const data = new Float32Array(l.length * REAL), heat = new Float32Array(l.length); l.forEach((i, j) => { data.set(r.data.subarray(i * REAL, i * REAL + REAL), j * REAL); heat[j] = r.heat[i]; }); return { ...r, n: l.length, data, heat }; }; return [cut(I[0]), cut(I[1])];
}
// the last layer that covers (smoke, fire): only this one and the small bits over it are parted, or a low layer would come out over a high one
const SHEETS = new Set(["smoke", "wisp", "boom", "flame"]);
export const topSheet = (L: (RealFx | undefined)[]): number => { for (let i = L.length - 1; i >= 0; i--) if (L[i] && SHEETS.has(L[i]!.kind)) return i; return 0; };
// the things that stand in the middle of an effect (drawn between its halves) and those in front of it (drawn after it). A thing that lies
// under something you drew yourself, or under a hill, keeps its place. Low things (grass) never part an effect: that costs a second pass.
export interface Place { mid: Stand[]; near: Stand[] }
type Box = [number, number, number, number];
const boxAt = (v: Drawn1): Box => { const b = geomBox(v.nd.geom), P = [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([x, y]) => affApply(v.m, x, y)); return [Math.min(...P.map((q) => q[0])), Math.min(...P.map((q) => q[1])), Math.max(...P.map((q) => q[0])), Math.max(...P.map((q) => q[1]))]; };
const meets = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
export function placeOf(s: Scene, L: Drawn1[], M: Map<string, Stand>, i0: number, B: Base, box: Box, band: number): Place {
  const mid: Stand[] = [], near: Stand[] = [], bx = (q: Stand): Box => [q.x0, q.y0, q.x1, q.y1], can = [...M.values()].filter((q) => q.one && q.to < i0 && q.feet >= B.y - band), C = can.filter((q) => meets(bx(q), box)); if (!C.length) return { mid, near };
  for (let k = 0; k < C.length; k++) for (const p of can) if (p.to > C[k].to && !C.includes(p) && meets(bx(p), bx(C[k]))) C.push(p);      // the grass before a bench comes along with the bench
  const from = Math.min(...C.map((q) => q.to)) + 1, own: [number, Box][] = []; for (let i = from; i < i0; i++) { const v = L[i]; if (v.em !== undefined || v.sx || standKey(s, v.nd)) continue; own.push([i, boxAt(v)]); }
  let go = C.filter((q) => !own.some(([i, b]) => i > q.to && meets(b, bx(q))));
  // things keep their order among themselves: nothing jumps over a thing that has to stay
  for (let k = 0; k < 12; k++) { const S = new Set(go), next = go.filter((q) => { for (const p of M.values()) if (!S.has(p) && p.to > q.to && p.from < i0 && meets(bx(p), bx(q))) return false; return true; }); if (next.length === go.length) break; go = next; }
  for (const q of go.sort((a, b) => a.from - b.from)) (q.feet > B.y + band || q.y1 - q.y0 < 70 * B.k || near.some((p) => meets(bx(p), bx(q))) ? near : mid).push(q);
  return { mid, near };
}
// where its marks go: on the ground, so under everything that stands on that spot or nearer
export function markAt(s: Scene, L: Drawn1[], M: Map<string, Stand>, i0: number, B: Base, marks: Mark[], band: number): number {
  const P: Box = [Math.min(...marks.map((q) => q.x - q.rx)), Math.min(...marks.map((q) => q.y - q.ry)), Math.max(...marks.map((q) => q.x + q.rx)), Math.max(...marks.map((q) => q.y + q.ry))];
  let at = i0; for (const q of M.values()) if (q.from < at && q.feet >= B.y - band && meets([q.x0, q.y0, q.x1, q.y1], P)) at = q.from;
  for (let i = i0 - 1; i >= at; i--) { const v = L[i]; if (v.em !== undefined || v.sx || SHADE.test(v.nd.name) || standKey(s, v.nd)) continue; if (meets(boxAt(v), P)) return i + 1; } return at;
}
// what an effect covers on the picture
export function boxOfFx(L: RealFx[]): Box { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const q of L) { if (q.kind === "bolt") continue; const plant = q.kind === "plant"; for (let i = 0; i < q.n; i++) { const o = i * REAL, x = q.data[o], y = q.data[o + 1], r = plant ? 24 : q.data[o + 2] * 0.7; if (x - r < a) a = x - r; if (x + r > c) c = x + r; if (y - r < b) b = y - r; if (y + r > d) d = y + r; } } return [a, b, c, d]; }
