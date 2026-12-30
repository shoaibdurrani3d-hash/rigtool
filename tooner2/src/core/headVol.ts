// The head as a VOLUME (owner 2026-12-31: "the face is turning like a instant pose why you didn't use proper face turn"). A Face Creator head
// is one drawing with depth: for every height the skull (and the hair over it) has its half width, how far it comes to the front and how far
// it goes to the back. Any turn is worked out from that: what is drawn on the front slides round to the side and disappears behind the edge,
// the back of the hair comes round from the other side, the outline is the edge of the turned skull, the nose grows out of it. No drawing is
// switched at any angle, so the turn is as smooth as the motion is. Built by core/headVolMake.ts; used by core/head360.ts.
export interface VolTab { y0: number; y1: number; l: number[]; r: number[]; f: number[]; b: number[]; c: number[] }      // by height (y0..y1, closer steps at both ends: volRows): half width left / right, front, back, the depth of the widest place
export type VolKind = "f" | "m" | "n" | "h" | "b" | "e" | "o" | "s" | "i";      // f = on the skin, m = the mouth, n = the nose, h = front hair, b = back hair, e = a flat piece that stands off the side (ear, horn), o = a round piece (bun, tail, ball nose), s = drawn from the side (nose wing), i = a mass behind the head
export interface VolEl { k: VolKind; x?: number; z?: number; q?: number; hat?: 1; ln?: 1; mid?: { y0: number; y1: number; x: number[] } }      // x, z: the place a piece turns with; q: how much depth its width has (hair: how far to the front it goes at most); ln: a line inside the hair, only from the front (a round nose: not from behind); mid: the middle of a hanging tail at each height
export interface HeadVol {
  skin: VolTab; ridge: number[]; hair?: VolTab; hairB?: VolTab; hat?: VolTab;      // the hair as wide as its front / its back is drawn
  el: Record<string, VolEl>;      // shape -> how it lies on the head
  own: Record<string, "skin" | "line" | "neck" | "neckline" | "arm">;      // shapes that are made new at every angle: the skull, its line, the neck under it, the arm of the glasses
  w: number; nape: [number, number]; neck?: { w: number; top: number; bot: number }; glass?: [number, number, number, number];      // line width; [y, y] between which the neck joins the skull; the glasses: x and y of the lens' outer edge, y at the ear, 0
  burn?: [number, number];      // the sideburn: from the temple to the middle of the ear (long and round hair: all the way down)
  under?: Record<string, number>;      // the hair's outlines (their width)
  near?: [string[], string[]]; tails?: [string[], string[], string[]]; cover?: boolean; back?: string[];      // ears left / right; tails left / right / in the middle (behind the head, or over it when they are on our side); ears stay under the hair
}
const D2 = Math.PI / 180; export const sst = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export interface VolAt { v: HeadVol; s: number; c: number; sp: number; cp: number; a: number }
export const volAt = (v: HeadVol, yaw: number, pitch: number): VolAt => { const w = ((yaw + 540) % 360) - 180, a = w * D2, p = pitch * D2; return { v, s: Math.sin(a), c: Math.cos(a), sp: Math.sin(p), cp: Math.cos(p), a: w }; };
const at = (t: VolTab, y: number): [number, number, number] => { const n = t.f.length - 1, u = (Math.acos(1 - 2 * Math.max(0, Math.min(1, (y - t.y0) / (t.y1 - t.y0)))) / Math.PI) * n, i = Math.min(n - 1, Math.floor(u)); return [i, u - i, n]; };
/** the heights of a table's rows */
export const volRows = (y0: number, y1: number, n: number) => Array.from({ length: n + 1 }, (_, i) => y0 + (y1 - y0) * (0.5 - 0.5 * Math.cos((Math.PI * i) / n)));
const pick = (q: number[], i: number, k: number) => q[i] + (q[i + 1] - q[i]) * k;
/** the visible range of a front (or back) half: the angle at the edge the turn hides it behind */
const edge = (A: number, D: number, s: number, c: number) => Math.atan2(A * c, Math.max(1e-6, D * Math.abs(s)));
// looking up / down: what faces us slides up or down over the dome of the head (its edge stays), from the side the whole head nods round the neck
const put = (q: VolAt, X: number, y: number): [number, number] => {
  if (!q.sp) return [X, y]; const t = q.v.skin, n = t.f.length >> 1, yc = (t.y0 + t.y1) / 2, H = (t.y1 - t.y0) / 2, W = Math.hypot(t.r[n] * q.c, ((t.f[n] - t.b[n]) / 2) * q.s), xc = ((t.f[n] + t.b[n]) / 2) * q.s, u = (X - xc) / (W * 1.08), w = (y - yc) / (H * 1.12), dome = Math.sqrt(Math.max(0, 1 - Math.min(1, u * u + w * w))), Y = y - q.c * q.sp * t.f[n] * 0.9 * dome;
  const r = -Math.asin(q.sp) * q.s, py = t.y1 - H * 0.3, cr = Math.cos(r), sr = Math.sin(r), dy = Y - py; return [X * cr - dy * sr, py + X * sr + dy * cr];
};
/** a point of the front (or back) drawing, turned; the third value: 1 = it is behind the edge */
export function volPoint(q: VolAt, e: VolEl, x: number, y: number): [number, number, number] {
  const { v, s, c } = q, tab = e.hat && v.hat ? v.hat : e.k === "b" && v.hairB ? v.hairB : (e.k === "h" || e.k === "b") && v.hair ? v.hair : v.skin;
  const out = (px: number, pz: number, hid = 0): [number, number, number] => { const p = put(q, px * c + pz * s, y); return [p[0], p[1], hid]; };
  if (e.k === "e") return out(x, (e.z ?? 0) + (x - (e.x ?? 0)) * (e.q ?? 0) * (c < 0 ? 1 + c : 1));      // (from behind an ear stands off the head)
  if (e.k === "o" && e.mid) { const m = e.mid, n = m.x.length - 1, u = Math.max(0, Math.min(n, ((y - m.y0) / (m.y1 - m.y0)) * n)), i = Math.min(n - 1, Math.floor(u)), x0 = m.x[i] + (m.x[i + 1] - m.x[i]) * (u - i), z0 = (e.z ?? 0) - Math.abs(x0 - (e.x ?? 0)) * (e.q ?? 0), p = put(q, x0 * c + z0 * s + (x - x0), y); return [p[0], p[1], 0]; }
  if (e.k === "o") { const X = (e.x ?? 0) * c + (e.z ?? 0) * s + (x - (e.x ?? 0)) * ((e.q ?? 1) + (1 - (e.q ?? 1)) * Math.abs(c)), p = put(q, X, y); return [p[0], p[1], 0]; }
  if (e.k === "i") { const w = sst(v.skin.y0 - 2, v.skin.y0 + (v.skin.y1 - v.skin.y0) * 0.35, y), z = (v.skin.c[Math.floor(v.skin.c.length / 2)]) * (1 - w) + (e.z ?? 0) * w; const X = z * s + x * Math.hypot(c, (e.q ?? 1) * s), p = put(q, X, y); return [p[0], p[1], 0]; }
  if (e.k === "s") return out((s >= 0 ? -1 : 1) * (e.x ?? 0), x);
  const [i, k] = at(tab, y), A = Math.max(0.01, pick(x < 0 ? tab.l : tab.r, i, k)), zc = pick(tab.c, i, k);
  const u = Math.max(-1, Math.min(1, x / A));
  if (e.k === "b") {      // round the back: phi from the middle of the back
    const D = Math.max(0.01, zc - pick(tab.b, i, k)), L = edge(A, D, s, c); let phi = Math.asin(u), hid = 0; phi += (phi / (Math.PI / 2)) * (0.06 + (e.hat ? 0.05 : v.burn ? 0.4 * (1 - sst(v.burn[0], v.burn[1], y)) : 0)); if (s >= 0) { if (phi > -L) { phi = -L; hid = 1; } else if (phi < -L - Math.PI) phi = -L - Math.PI; } else if (phi < L) { phi = L; hid = 1; } else if (phi > L + Math.PI) phi = L + Math.PI; return out(A * Math.sin(phi), zc - D * Math.cos(phi), hid);
  }
  let F = pick(tab.f, i, k); if (tab === v.skin && (e.k === "f" || e.k === "n" || e.k === "m")) F += (e.k === "n" ? pick(v.ridge, i, k) * Math.max(0, 1 - Math.abs(x) / (A * 0.3)) : 0);
  const D = Math.max(0.01, e.k === "h" && e.q && x < 0 === s >= 0 ? Math.min(F - zc, e.q) : F - zc), L = edge(A, D, s, c); let phi = Math.asin(u), hid = 0; if (s >= 0) { if (phi > L) { phi = L; hid = 1; } } else if (phi < -L) { phi = -L; hid = 1; }
  let z = zc + D * Math.cos(phi); const px = A * Math.sin(phi);
  if (e.k === "m") z -= Math.abs(px) * 0.75 * sst(0.55, 1, Math.abs(s));      // lips go round the teeth: the half we see of a mouth stays wide enough from the side
  if (e.k === "f") z -= Math.min(Math.abs(px), A * 0.6) * 0.36 * sst(0.5, 1, Math.abs(s));      // (eyes and brows lie a little further back than a plain ball has them)
  return out(px, z, hid);
}
/** An outline of the hair, turned: what has gone round the edge is cut off there (the edge itself closes the shape). `polys` = points in the
 *  head's space, closed or not. Returns the pieces that are left. */
export function volCut(q: VolAt, e: VolEl, polys: { pts: [number, number][]; closed: boolean }[]): { pts: [number, number][]; closed: boolean }[] {
  const out: { pts: [number, number][]; closed: boolean }[] = [], far = q.s >= 0 ? 1e4 : -1e4;
  for (const { pts, closed } of polys) {
    const M = pts.map(([x, y]) => volPoint(q, e, x, y)), n = M.length, st = M.findIndex((p) => !p[2]); if (st < 0) continue; if (M.every((p) => !p[2])) { out.push({ pts: M.map((p) => [p[0], p[1]]), closed }); continue; }
    if (!closed) { let run: [number, number][] = []; for (const p of M) { if (p[2]) { if (run.length > 1) out.push({ pts: run, closed: false }); run = []; } else run.push([p[0], p[1]]); } if (run.length > 1) out.push({ pts: run, closed: false }); continue; }
    const r: [number, number][] = []; for (let i = 0; i < n; ) { const k = (st + i) % n; if (!M[k][2]) { r.push([M[k][0], M[k][1]]); i++; continue; } let m = i; while (m < n && M[(st + m) % n][2]) m++; const a = pts[k][1], b = pts[(st + m - 1) % n][1], N1 = Math.max(1, Math.ceil(Math.abs(b - a) / 1.5)); for (let t = 0; t <= N1; t++) { const w = volPoint(q, e, far, a + ((b - a) * t) / N1); r.push([w[0], w[1]]); } i = m; }
    if (r.length > 2) out.push({ pts: r, closed: true });
  }
  return out;
}
/** the edge of the turned skull at a height: left and right */
function slice(q: VolAt, y: number, ridge = true): [[number, number], [number, number]] {
  const { v, s, c } = q, t = v.skin, [i, k] = at(t, y), zc = pick(t.c, i, k), Df = pick(t.f, i, k) - zc, Db = zc - pick(t.b, i, k), l = pick(t.l, i, k), r = pick(t.r, i, k), z0 = zc * s, rg = pick(v.ridge, i, k);
  const R = z0 + Math.hypot((c >= 0 ? r : l) * c, (s >= 0 ? Df : Db) * s), L = z0 - Math.hypot((c >= 0 ? l : r) * c, (s >= 0 ? Db : Df) * s), n = ridge && rg > 0.05 ? (zc + Df + rg) * s : NaN;
  return [put(q, n < L ? n : L, y), put(q, n > R ? n : R, y)];
}
const N = 60, rows = (v: HeadVol) => volRows(v.skin.y0, v.skin.y1, N), f2 = (n: number) => +n.toFixed(2), P = (p: [number, number]) => `${f2(p[0])} ${f2(p[1])}`;
/** a shape that is made new at this angle: its outline (null = not shown) */
export function volOwn(q: VolAt, kind: HeadVol["own"][string]): string | null {
  const { v, s, c } = q;
  if (kind === "neck" || kind === "neckline") {
    const n = v.neck; if (!n) return null; const y0 = v.nape[0], y1 = v.nape[1], a = v.skin.r[Math.floor(v.skin.r.length * 0.55)], h = n.w, cc = Math.abs(c), as = Math.abs(s), lo = -(h * cc + a * 0.52 * as), hi = h * cc + a * 0.1 * as, tl = s >= 0 ? lo : -hi, tr = s >= 0 ? hi : -lo, yl = s >= 0 ? y0 : y1, yr = s >= 0 ? y1 : y0, b = n.bot;
    // the back of the neck curves into the nape, its front goes straight up under the jaw
    const nape = (X: number, y: number, sd: number) => `C ${f2(X * 0.35 + sd * h * 0.65)} ${f2(y + (b - y) * 0.35)} ${f2(sd * h)} ${f2(y + (b - y) * 0.6)} ${f2(sd * h)} ${f2(b)}`, up = (X: number, y: number, sd: number) => `C ${f2(sd * h)} ${f2(y + (b - y) * 0.6)} ${f2(X * 0.35 + sd * h * 0.65)} ${f2(y + (b - y) * 0.35)} ${f2(X)} ${f2(y)}`, st = as > 0.15;
    const A = st && s < 0 ? `M ${f2(-h)} ${f2(yl)} L ${f2(-h)} ${f2(b)}` : `M ${f2(tl)} ${f2(yl)} ${nape(tl, yl, -1)}`, B = st && s > 0 ? `${f2(h)} ${f2(b)} L ${f2(h)} ${f2(yr)}` : `${f2(h)} ${f2(b)} ${up(tr, yr, 1)}`;
    return kind === "neck" ? `${A} L ${B} L ${f2(tr * 0.8)} ${f2(yr - a * 0.7)} L ${f2(tl * 0.8)} ${f2(yl - a * 0.7)} Z` : `${A} M ${B}`;
  }
  if (kind === "arm") { const g = v.glass; if (!g || Math.abs(s) < 0.15) return null; const sd = s > 0 ? -1 : 1, p = volPoint(q, { k: "f" }, sd * g[0], g[1]), e = volPoint(q, { k: "e", x: 0, z: v.skin.c[Math.floor(v.skin.c.length / 2)] + v.skin.r[Math.floor(v.skin.r.length / 2)] * 0.1 }, sd * v.skin.r[Math.floor(v.skin.r.length / 2)], g[2]); return p[2] ? null : `M ${P([p[0], p[1]])} L ${P([e[0], e[1]])}`; }
  const Y = rows(v), S = Y.map((y) => slice(q, y)), R = S.map((p) => p[1]), L = S.map((p) => p[0]).reverse();
  if (kind === "skin") return `M ${[...R, ...L].map(P).join(" L ")} Z`;
  // the line round it: a thin ribbon (it stops where the neck goes into the head)
  const pts = [...R, ...L], ys = [...Y, ...[...Y].reverse()], n = pts.length, open = sst(0.25, 0.75, Math.abs(s)), O: string[] = [], I: string[] = [], back = (i: number) => (s >= 0 ? i > N : i <= N), nk = v.neck, cc = Math.abs(c), as = Math.abs(s), ka = v.skin.r[Math.floor(v.skin.r.length * 0.55)], lo = nk ? nk.w * cc + ka * 0.52 * as : 0, neckAt = (y: number) => (nk ? lo + (nk.w - lo) * Math.max(0, Math.min(1, (y - v.nape[0]) / ((nk.bot - v.nape[0]) * 0.6))) : 0);
  for (let i = 0; i <= n; i++) { const p = pts[i % n], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1, y = ys[i % n], cut = nk && back(i % n) ? sst(v.nape[0] - 0.5, v.nape[0] + 0.5, y) * (1 - sst(-0.5, 0.5, Math.abs(p[0]) - neckAt(y))) * ((p[0] < 0) === (s >= 0) ? 1 : 0) : 0, w = (v.w / 2) * (1 - cut * open); O.push(P([p[0] + (ty / l) * w, p[1] - (tx / l) * w])); I.push(P([p[0] - (ty / l) * w, p[1] + (tx / l) * w])); }
  return `M ${O.join(" L ")} Z M ${I.reverse().join(" L ")} Z`;
}
/** the layers of the head in their order at this angle (`list` = as they are kept: seen from the front) */
export function volOrder(q: VolAt, list: string[]): string[] {
  const { v, a } = q, m = Math.abs(a); let out = list; const lift = (ids: string[], top: boolean) => { const set = new Set(ids); const mv = out.filter((x) => set.has(x)); if (!mv.length) return; const rest = out.filter((x) => !set.has(x)); if (!top) { out = [...mv, ...rest]; return; } const hair = rest.reduce((k, x, i) => ((v.back ?? []).includes(x) ? i : k), -1), i = hair < 0 ? rest.length : hair + 1; out = [...rest.slice(0, i), ...mv, ...rest.slice(i)]; };
  if (v.near && !v.cover && m > 14 && m < 112) lift(v.near[a > 0 ? 0 : 1], true); if (v.tails) { const [L, R, C] = v.tails, N1 = a > 0 ? L : R, F1 = a > 0 ? R : L; if (m > 14) lift(N1, true); if (m > 120) lift(F1, true); if (m > 95) lift(C, true); } return out;
}
/** how much of a thing that only one side of the turn shows is there: the wing of the nose, the outline of the back hair */
export const volFade = (q: VolAt, k: "wing" | "back" | "front" | "line"): number => k === "line" ? 1 - sst(12, 40, Math.abs(q.a)) : k === "front" ? 1 - sst(164, 176, Math.abs(q.a)) : (k === "wing" ? sst(50, 72, Math.abs(q.a)) * (1 - sst(105, 125, Math.abs(q.a))) : sst(4, 20, Math.abs(q.a)));
