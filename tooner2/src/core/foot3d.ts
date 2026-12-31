// 👟 A foot seen from the front or the back (owner 2026-12-31, video: boots drawn from the side in a run toward the camera, beside the leg and pointing
// the wrong way). Cartoon Animator: put front foot sprites in and switch Foot Rotation off. Here the foot is made from the character's OWN shoe: its
// side drawing gives length, height, shaft, sole and colours; it becomes a simple solid that is turned like the foot in the motion and drawn as it is
// seen. It always starts at the ankle and its shaft always runs along the shin. Pure functions; nothing is stored but the numbers of the turn.
import type { Geom, Id, Paint, SceneNode } from "./types";
import { affApply, affMul, affOf, type Aff } from "./geom";
import { geomToPaths } from "./paths";
import type { SpriteItem } from "./sprites";

type P2 = [number, number]; type P3 = [number, number, number];
interface Solid { fill: Paint; role: "foot" | "shoe" | "sole"; sl: { z: number; t: number; b: number }[]; shaft?: { z0: number; z1: number; top: number }; area: number }
/** what the side drawing says, measured from the ankle: x = to the toe, y = down */
export interface FootForm { solids: Solid[]; toe: number; heel: number; bottom: number; line: string; lw: number; mark?: Paint; kind: "bare" | "low" | "lace" | "boot" }
const solid = (f: Paint | null | undefined): f is Paint => !!f;
const poly = (g: Geom, M: Aff): P2[] => { const o: P2[] = []; for (const s of geomToPaths(g)) { const N = s.nodes, n = s.closed ? N.length : N.length - 1; for (let i = 0; i < n; i++) { const a = N[i], b = N[(i + 1) % N.length], cv = a.ox || a.oy || b.ix || b.iy, k = cv ? 8 : 4; for (let j = 0; j < k; j++) { const t = j / k, u = 1 - t; o.push(affApply(M, u * u * u * a.x + 3 * u * u * t * (a.x + a.ox) + 3 * u * t * t * (b.x + b.ix) + t * t * t * b.x, u * u * u * a.y + 3 * u * u * t * (a.y + a.oy) + 3 * u * t * t * (b.y + b.iy) + t * t * t * b.y)); } } } return o; };
const area = (L: P2[]) => { let a = 0; for (let i = 0; i < L.length; i++) { const p = L[i], q = L[(i + 1) % L.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; };
/** where the outline is crossed by the upright line at x: [top, bottom] */
const cut = (L: P2[], x: number, i: 0 | 1 = 0): P2 | null => { const j = i ? 0 : 1; let lo = Infinity, hi = -Infinity; for (let k = 0; k < L.length; k++) { const p = L[k], q = L[(k + 1) % L.length]; if ((p[i] - x) * (q[i] - x) > 0 || p[i] === q[i]) continue; const v = p[j] + ((q[j] - p[j]) * (x - p[i])) / (q[i] - p[i]); lo = Math.min(lo, v); hi = Math.max(hi, v); } return hi > lo ? [lo, hi] : null; };
/** the form of a foot part: L = its shapes as drawn from the side (their matrix to "from the ankle") */
export function footForm(L: { geom: Geom; M: Aff; fill: Paint | null; stroke?: { color: string; width: number } | null; name: string }[]): FootForm | null {
  const S: (Solid & { x0: number; x1: number; y0: number; y1: number; P: P2[]; name: string })[] = [], small: Paint[] = []; let line = "#33190f", lw = 0.5;
  for (const q of L) { const k = Math.sqrt(Math.abs(q.M[0] * q.M[3] - q.M[1] * q.M[2])); if (q.stroke && !q.fill) { line = q.stroke.color; lw = Math.max(lw * 0.8, q.stroke.width * k); } if (!solid(q.fill)) continue; const P = poly(q.geom, q.M); if (P.length < 3) continue; const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]); S.push({ fill: q.fill, role: "shoe", sl: [], area: area(P), x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), P, name: q.name }); }
  if (!S.length) return null; const len = Math.max(...S.map((q) => q.x1)) - Math.min(...S.map((q) => q.x0)), big = S.filter((q) => { if (q.x1 - q.x0 > 0.45 * len) return true; small.push(q.fill); return false; }); if (!big.length) return null;
  const toe = Math.max(...big.map((q) => q.x1)), heel = Math.min(...big.map((q) => q.x0)), bottom = Math.max(...big.map((q) => q.y1));
  for (const q of big) { const h = q.y1 - q.y0; if (big.length > 1 && h < 0.2 * len && q.y1 > bottom - 0.25 * h) q.role = "sole"; else if (big.length > 1 && q === big[0] && /foot/i.test(q.name)) q.role = "foot";
    const lift = q.y0 < -0.1 * len ? Math.max(0, q.y0) : q.y0, at = lift === q.y0 ? -Infinity : 0;      // what stands above the ankle is the shaft
    if (at === 0) { const c = cut(q.P, q.y0 + 0.12 * (0 - q.y0), 1); if (c) q.shaft = { z0: c[0], z1: c[1], top: q.y0 }; }
    for (let i = 0; i <= 8; i++) { const x = q.x0 + (q.x1 - q.x0) * (0.02 + 0.96 * (i / 8)), c = cut(q.P, x); if (c) q.sl.push({ z: x, t: Math.max(at, c[0]), b: c[1] }); } }
  const kind = big.some((q) => q.shaft) ? "boot" : big.every((q) => q.role !== "sole") ? (big.length === 1 && /foot/i.test(big[0].name) ? "bare" : "low") : "lace";
  return { solids: big.filter((q) => q.sl.length > 2).map(({ fill, role, sl, shaft, area: a }) => ({ fill, role, sl, area: a, ...(shaft ? { shaft } : {}) })), toe, heel, bottom, line, lw, ...(small.length ? { mark: small[0] } : {}), kind };
}
const hull = (Q: P2[]): P2[] => { const P = [...Q].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (L: P2[]) => { const h: P2[] = []; for (const p of L) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; }; return [...half(P), ...half([...P].reverse())]; };
const f2 = (v: number) => Math.round(v * 100) / 100;
/** a closed soft line through the outline */
const soft = (H: P2[], M: Aff, n = 26): string => { let L = 0; const d = [0]; for (let i = 0; i < H.length; i++) { const q = H[(i + 1) % H.length]; L += Math.hypot(q[0] - H[i][0], q[1] - H[i][1]); d.push(L); } if (!(L > 0)) return ""; const P: P2[] = []; let k = 0; for (let i = 0; i < n; i++) { const s = (L * i) / n; while (d[k + 1] < s) k++; const a = H[k], b = H[(k + 1) % H.length], u = (s - d[k]) / (d[k + 1] - d[k] || 1); P.push(affApply(M, a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u)); }
  let o = `M ${f2(P[0][0])} ${f2(P[0][1])}`; for (let i = 0; i < n; i++) { const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n], e = P[(i + 2) % n]; o += ` C ${f2(b[0] + (c[0] - a[0]) / 6)} ${f2(b[1] + (c[1] - a[1]) / 6)} ${f2(c[0] - (e[0] - b[0]) / 6)} ${f2(c[1] - (e[1] - b[1]) / 6)} ${f2(c[0])} ${f2(c[1])}`; } return o + " Z"; };
const open = (P: P2[], M: Aff): string => P.map((p, i) => { const q = affApply(M, p[0], p[1]); return `${i ? "L" : "M"} ${f2(q[0])} ${f2(q[1])}`; }).join(" ");
export interface FootPose { ankle: P2; knee: P2; shin: number; view: number; yaw: number; pitch: number; roll: number; k: number; out: number }
/** the foot as it is seen: ankle, knee on the picture; shin = its full length; view = the body's angle, yaw = the foot's own turn (+ = to screen right seen from
 *  the front), pitch = toes down, roll = turned on the picture; k = size; M = picture -> the part's own space */
export function drawFoot(F: FootForm, p: FootPose, M: Aff): SpriteItem[] {
  const D = Math.PI / 180, y = (p.yaw + p.out) * D, q = p.pitch * D, a = p.view * D, sy = Math.sin(y), cy = Math.cos(y), sq = Math.sin(q), cq = Math.cos(q), ca = Math.cos(a), sa = Math.sin(a), rl = p.roll * D, cr = Math.cos(rl), sr = Math.sin(rl), len = F.toe - F.heel, k = p.k;
  // the foot's own axes in the body: forward, up (out of the instep), across
  const fw: P3 = [sy * cq, sq, cy * cq], up: P3 = [sy * sq, -cq, cy * sq], ac: P3 = [cy, 0, -sy], see = (v: P3): P3 => [v[0] * ca + v[2] * sa, v[1], -v[0] * sa + v[2] * ca], F3 = see(fw), U3 = see(up), A3 = see(ac);
  const at = (z: number, d: number, s: number): P2 => { const u = -d, X = (F3[0] * z + U3[0] * u + A3[0] * s) * k, Y = (F3[1] * z + U3[1] * u + A3[1] * s) * k; return [p.ankle[0] + X * cr - Y * sr, p.ankle[1] + X * sr + Y * cr]; };
  const half = (z: number) => { const t = Math.max(0, Math.min(1, (z - F.heel) / len)), w = t < 0.3 ? 0.145 + 0.03 * (t / 0.3) : t < 0.72 ? 0.175 + 0.075 * Math.sin(((t - 0.3) / 0.42) * (Math.PI / 2)) : 0.25 * Math.sqrt(Math.max(0.08, 1 - ((t - 0.72) / 0.3) ** 2)); return w * len; };
  const sx = p.knee[0] - p.ankle[0], sY = p.knee[1] - p.ankle[1], sl = Math.max(1e-6, p.shin), S: P2 = [sx / sl, sY / sl], sn = Math.hypot(S[0], S[1]), N: P2 = sn > 0.05 ? [-S[1] / sn, S[0] / sn] : [1, 0], dep = Math.sqrt(Math.max(0, 1 - Math.min(1, sn) ** 2));      // the shin on the picture: its way, how long it looks, how much it points at us
  const items: SpriteItem[] = [], line = { color: F.line, width: 2 * F.lw } as SpriteItem["stroke"], thin = { color: F.line, width: F.lw * 1.1 } as SpriteItem["stroke"], lines: SpriteItem[] = [], fills: SpriteItem[] = [], face: SpriteItem[] = [], soleSeen = -U3[2] > 0.26;
  const add = (H: P2[], fill: Paint, tag: string, top = false) => { const d = soft(H, M); if (!d) return; if (top) { face.push({ d, fill: null, stroke: line, tag: tag + " line" } as SpriteItem, { d, fill, stroke: null, tag } as SpriteItem); return; } lines.push({ d, fill: null, stroke: line, tag: tag + " line" } as SpriteItem); fills.push({ d, fill, stroke: null, tag } as SpriteItem); };
  const order = [...F.solids].sort((x, z) => (x.role === "sole" ? 0 : x.role === "foot" ? 1 : 2) - (z.role === "sole" ? 0 : z.role === "foot" ? 1 : 2));
  for (const so of order) { const P: P2[] = [];
    if (so.role === "sole") { const t = Math.min(...so.sl.map((c) => c.t)), b = Math.max(...so.sl.map((c) => c.b)); for (let i = 0; i <= 12; i++) { const z = F.heel + (len * i) / 12, w = half(z) * 1.07; for (const d of [t, b]) P.push(at(z, d, -w), at(z, d, w)); } add(hull(P), so.fill, "Sole", soleSeen); if (soleSeen) { const R: P2[] = []; for (let i = 0; i <= 10; i++) { const z = F.heel + len * (0.08 + 0.84 * (i / 10)), w = half(z) * 0.68; R.push(at(z, b, -w)); } for (let i = 10; i >= 0; i--) { const z = F.heel + len * (0.08 + 0.84 * (i / 10)), w = half(z) * 0.68; R.push(at(z, b, w)); } face.push({ d: open(R, M) + " Z", fill: null, stroke: thin, tag: "Sole edge" } as SpriteItem); } continue; }
    const wk = so.role === "foot" ? 0.9 : 1; for (const c of so.sl) { const w = half(c.z) * wk, h = c.b - c.t; for (const [v, m] of [[0, 1], [0.35, 1], [0.7, 0.84], [0.93, 0.5], [1, 0.12]] as const) for (const g of [-1, 1]) P.push(at(c.z, c.b - h * v, g * w * m)); }
    if (so.shaft) { const w = ((so.shaft.z1 - so.shaft.z0) / 2) * 1.02, up2 = -so.shaft.top, Q: P2[] = [], ring = (h: number, r: number) => { for (let i = 0; i < 12; i++) { const t = (i / 12) * 2 * Math.PI, c = Math.cos(t) * r * k, d = Math.sin(t) * r * k * Math.min(0.42, dep); Q.push([p.ankle[0] + S[0] * h * k + N[0] * c + S[0] * d * (sn > 0.05 ? 1 / sn : 0), p.ankle[1] + S[1] * h * k + N[1] * c + (sn > 0.05 ? (S[1] / sn) * d : d)]); } };
      ring(up2, w); ring(0, w * 0.96); for (const z of [F.heel + 0.1 * len, F.heel + 0.34 * len]) for (const g of [-1, 1]) Q.push(at(z, 0.35 * Math.min(...so.sl.map((c) => c.b)), g * half(z))); add(hull(Q), so.fill, "Shaft"); }
    add(hull(P), so.fill, so.role === "foot" ? "Foot" : "Shoe"); }
  items.push(...lines, ...fills);
  // the marks: laces over the instep, the edge of the toe cap, toes of a bare foot - seen when the instep faces us
  const U = Math.max(U3[2], F3[2] * 0.9), main = order.filter((q) => q.role !== "sole").pop(); if (main && U > 0.25 && !soleSeen) { const top = (z: number) => { let b = main.sl[0]; for (const c of main.sl) if (Math.abs(c.z - z) < Math.abs(b.z - z)) b = c; return b; }, arc = (z: number, w: number, dr: number) => { const c = top(z), h = c.b - c.t, W = half(z) * w, L: P2[] = []; for (let i = 0; i <= 6; i++) { const g = -1 + i / 3; L.push(at(z - dr * len * g * g, c.b - h * (1 - 0.5 * g * g * w * w), g * W)); } return L; };
    const mk = (L: P2[], s: SpriteItem["stroke"], tag: string) => items.push({ d: open(L, M), fill: null, stroke: s, tag } as SpriteItem), mc = F.mark && F.mark.type === "solid" ? F.mark.color : F.line;
    if (F.kind === "lace" || F.kind === "boot") { mk(arc(F.heel + 0.76 * len, 0.95, 0.05), thin, "Toe cap"); if (F.kind === "lace") for (const z of [0.44, 0.53, 0.62]) mk(arc(F.heel + z * len, 0.42, 0.01), { color: mc, width: F.lw * 2.2 } as SpriteItem["stroke"], "Lace"); }
    if (F.kind === "bare") for (const g of [-0.55, -0.15, 0.22, 0.55]) mk([at(F.toe - 0.02 * len, 0.5 * (top(F.toe).t + F.bottom), g * half(F.heel + 0.85 * len)), at(F.toe - 0.12 * len, top(F.toe - 0.12 * len).t + 0.1, g * half(F.heel + 0.85 * len))], thin, "Toe");
    if (F.kind === "boot" && main.shaft && -main.shaft.top > 0.4 * len && sn > 0.35) { const w = ((main.shaft.z1 - main.shaft.z0) / 2) * 0.62; for (const h of [0.25, 0.5, 0.75]) { const c: P2 = [p.ankle[0] + S[0] * -main.shaft.top * h * k, p.ankle[1] + S[1] * -main.shaft.top * h * k], L: P2[] = []; for (let i = 0; i <= 4; i++) { const g = -1 + i / 2, dn = (1 - g * g) * 0.12 * w * k; L.push([c[0] + N[0] * g * w * k - (S[0] / sn) * dn, c[1] + N[1] * g * w * k - (S[1] / sn) * dn]); } mk(L, { color: mc, width: F.lw * 1.6 } as SpriteItem["stroke"], "Lace"); } } }
  items.push(...face); return items;
}
/** the shapes of a foot part as drawn from the side (view 90), for footForm */
export function sideShapes(get: (id: Id) => SceneNode | undefined, part: Id, base: Aff): Parameters<typeof footForm>[0] {
  const out: Parameters<typeof footForm>[0] = [], walk = (id: Id, M: Aff) => { const n = get(id); if (!n || (n.extra as { sprSlot?: number } | undefined)?.sprSlot !== undefined) return; if (n.kind === "group") { for (const c of n.children) { const q = get(c); if (q) walk(c, affMul(M, affOf(q.t))); } return; } if (n.kind !== "shape") return;
    const v = (n.extra as { views?: Record<string, Geom | null> } | undefined)?.views, g = v ? v["90"] ?? null : n.geom; if (g) out.push({ geom: g, M, fill: n.fill, stroke: n.stroke ? { color: n.stroke.color, width: n.stroke.width } : null, name: n.name }); };
  walk(part, base); return out;
}
