// @ts-nocheck
// Face Creator engine - lashes that follow the lid (round 2, approved mockup section 1)
// Lash LINE = a ribbon along the lid with a WIDTH PROFILE (like Illustrator's Width tool: points along the line, each with a width),
// a start - end range, end caps (sharp / round / bevel) and an outer wing. Lash HAIRS = tapered curved hairs along the line: area min - max,
// count, length (inner -> outer), follow-path lean, curl, random, wavy, frizz, clumps. Upper and Lower each have their own settings.
export function install(FCX: any): void {
(function (X) {
'use strict';
const lerp = (a, b, t) => a + (b - a) * t;
const f = n => Math.round(n * 100) / 100;
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function cr(p, closed, k = 1) {
  const n = p.length; if (n < 2) return '';
  const Q = i => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) { const p0 = Q(i - 1), p1 = Q(i), p2 = Q(i + 1), p3 = Q(i + 2); d += `C${f(p1[0] + ((p2[0] - p0[0]) / 6) * k)} ${f(p1[1] + ((p2[1] - p0[1]) / 6) * k)} ${f(p2[0] - ((p3[0] - p1[0]) / 6) * k)} ${f(p2[1] - ((p3[1] - p1[1]) / 6) * k)} ${f(p2[0])} ${f(p2[1])}`; }
  return d + (closed ? 'Z' : '');
}
/** n points evenly along the polyline, from a0 to a1 of its length. */
function along(g, n, a0 = 0, a1 = 1) {
  const L = [0]; for (let i = 1; i < g.length; i++) L.push(L[i - 1] + Math.hypot(g[i][0] - g[i - 1][0], g[i][1] - g[i - 1][1]));
  const T = L[L.length - 1] || 1, out = [];
  for (let k = 0; k < n; k++) { const s = lerp(a0, a1, k / (n - 1)) * T; let i = 1; while (i < L.length - 1 && L[i] < s) i++; const u = (s - L[i - 1]) / (L[i] - L[i - 1] || 1); out.push([lerp(g[i - 1][0], g[i][0], u), lerp(g[i - 1][1], g[i][1], u)]); }
  return out;
}
const normals = (c, side) => c.map((_, k) => { const a = c[Math.max(0, k - 1)], b = c[Math.min(c.length - 1, k + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [(dy / l) * side, (-dx / l) * side]; });
/** The width at t from the width points (smooth between them, like the Width tool). */
X.lashWidthAt = function (stops, t) {
  const s = [...stops].sort((a, b) => a.t - b.t); if (!s.length) return 1; if (t <= s[0].t) return s[0].w; if (t >= s[s.length - 1].t) return s[s.length - 1].w;
  for (let i = 1; i < s.length; i++) if (t <= s[i].t) { const u = (t - s[i - 1].t) / (s[i].t - s[i - 1].t || 1), e = u * u * (3 - 2 * u); return lerp(s[i - 1].w, s[i].w, e); }
  return s[0].w;
};
/** The lash line along the lid as a filled ribbon; side 1 = grows up (upper lid), -1 = down (lower lid). W = the width of 1 in the stops. */
X.lashLine = function (lid, L, side, W) {
  if (L.a1 - L.a0 < 0.02 || W <= 0.01) return '';
  const N = 48, c = along(lid, N, L.a0, L.a1), nr = normals(c, side);
  if (L.wing > 0.01) { const e = c[N - 1], p = c[N - 4], dx = e[0] - p[0], dy = e[1] - p[1], dl = Math.hypot(dx, dy) || 1, len = L.wing * L.ew * 0.3; for (let k = 1; k <= 6; k++) { const u = k / 6; c.push([e[0] + (dx / dl) * len * u, e[1] + (dy / dl) * len * u - L.wingUp * len * u * u * side]); nr.push(nr[N - 1]); } }
  const M = c.length, w = c.map((_, k) => { const t = k / (M - 1); let v = X.lashWidthAt(L.stops, t) * W; if (L.capIn === 'sharp') v *= Math.min(1, t / 0.08); if (L.capOut === 'sharp') v *= Math.min(1, (1 - t) / 0.1); return Math.max(0, v); });
  const up = c.map((p, k) => [p[0] + nr[k][0] * w[k], p[1] + nr[k][1] * w[k]]), lo = c.map((p, k) => [p[0] - nr[k][0] * w[k] * 0.15, p[1] - nr[k][1] * w[k] * 0.15]);
  const cap = (a, b, kind, out) => { const tx = out ? 1 : -1, len = Math.hypot(a[0] - b[0], a[1] - b[1]); return kind === 'round' ? [[lerp(a[0], b[0], 0.5) + tx * len * 0.45, lerp(a[1], b[1], 0.5)]] : kind === 'bevel' ? [[lerp(a[0], b[0], 0.3) + tx * len * 0.3, lerp(a[1], b[1], 0.3)], [lerp(a[0], b[0], 0.7) + tx * len * 0.3, lerp(a[1], b[1], 0.7)]] : []; };
  const pts = [...up, ...cap(up[M - 1], lo[M - 1], L.capOut, true), ...[...lo].reverse(), ...cap(lo[0], up[0], L.capIn, false)];
  return cr(pts, true, L.capIn === 'bevel' || L.capOut === 'bevel' ? 0.6 : 0.9);
};
/** Lash hairs along the lid: one tapered, curved filled shape each. */
X.lashHairs = function (lid, H, side) {
  if (H.n < 1 || H.len < 0.3) return '';
  const r = rng(H.seed || 3), N = 64, c = along(lid, N, 0, 1), nr = normals(c, side);
  // hairs grow OUT of the eye: away from the eye's middle (H.ec), or down when H.dir is 'in' for a lower lid drawn inward
  if (H.ec) { let sd = 0; for (let k = 0; k < N; k++) sd += nr[k][0] * (c[k][0] - H.ec[0]) + nr[k][1] * (c[k][1] - H.ec[1]); if ((sd < 0) !== (H.dir === 'in')) for (const n of nr) { n[0] = -n[0]; n[1] = -n[1]; } }
  const groups = Math.max(1, Math.round(H.n / 3)); let d = '';
  for (let i = 0; i < H.n; i++) {
    let t0 = lerp(H.a0, H.a1, H.n === 1 ? 0.5 : i / (H.n - 1)) + (r() - 0.5) * H.random * 0.04;
    if (H.clump > 0.01) { const g = (Math.floor((i / H.n) * groups) + 0.5) / groups, gc = lerp(H.a0, H.a1, g); t0 = lerp(t0, gc, H.clump * 0.8); }
    const k = Math.max(0, Math.min(N - 1, Math.round(t0 * (N - 1)))), p = c[k], n = nr[k], tg = [-n[1] * side, n[0] * side];
    const len = H.len * lerp(H.lenIn, 1, Math.max(0, Math.min(1, t0))) * (1 + (r() - 0.5) * H.random * 0.6);
    const lean = H.follow * (t0 - 0.25) * 1.4 + (r() - 0.5) * H.random * 0.4;
    const dir = [n[0] + tg[0] * lean, n[1] + tg[1] * lean], dl = Math.hypot(dir[0], dir[1]) || 1, D = [dir[0] / dl, dir[1] / dl], Pn = [D[1], -D[0]];
    const seg = 10, ctr = [], ph = r() * 6;
    for (let s = 0; s <= seg; s++) { const u = s / seg, cu = H.curl * u * u * len * 0.5 * (lean >= 0 ? 1 : -1), wv = Math.sin(u * Math.PI * 2 * (1 + H.wave * 2) + ph) * H.wave * len * 0.08 * u, fz = (r() - 0.5) * H.frizz * len * 0.08 * u;
      ctr.push([p[0] + D[0] * len * u + Pn[0] * (cu + wv + fz) * side, p[1] + D[1] * len * u + Pn[1] * (cu + wv + fz) * side]); }
    const Wd = H.width * (0.8 + r() * 0.4 * H.random), A = [], B = [];
    for (let s = 0; s <= seg; s++) { const a = ctr[Math.max(0, s - 1)], b = ctr[Math.min(seg, s + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, w = Wd * Math.pow(1 - s / seg, 0.9) * 0.5; A.push([ctr[s][0] - (dy / l) * w, ctr[s][1] + (dx / l) * w]); B.push([ctr[s][0] + (dy / l) * w, ctr[s][1] - (dx / l) * w]); }
    d += cr([...A, ...B.reverse()], true, 0.9);
  }
  return d;
};
X.lashAlong = along;
X.LU_STOPS = [{ t: 0, w: 0.3 }, { t: 0.5, w: 0.75 }, { t: 0.85, w: 1.25 }, { t: 1, w: 0.9 }];
X.LL_STOPS = [{ t: 0, w: 0.25 }, { t: 0.7, w: 0.8 }, { t: 1, w: 0.4 }];
const PATH = P => (P.eyeType || 'lid curves') === 'lid curves' && P.lashSys !== 'classic';
const CAPS = ['sharp', 'round', 'bevel'];
X.def('Eyes', [
  { h: '✏ Lashes (follow the lid)', k: 'lashSys', l: 'Lash system', t: 's', o: ['path', 'classic'], d: 'path', vis: P => (P.eyeType || 'lid curves') === 'lid curves' },
  { k: 'luStops', l: 'Lash pad: drag ◆ = width (up / down) and where (along); Alt+click the line = new point; double-click ◆ = remove', t: 'lashpad', d: null, vis: PATH },
  { k: 'luA0', l: 'Upper line starts', t: 'r', a: 0, b: 1, d: 0.02, lo: 'inner corner', hi: 'outer', vis: PATH, max: 1 },
  { k: 'luA1', l: 'Upper line ends', t: 'r', a: 0, b: 1, d: 1, lo: 'inner', hi: 'outer corner', vis: PATH, max: 1 },
  { k: 'luCapIn', l: 'Inner end', t: 's', o: CAPS, d: 'sharp', vis: PATH },
  { k: 'luCapOut', l: 'Outer end', t: 's', o: CAPS, d: 'sharp', vis: PATH },
  { k: 'luWing', l: 'Outer wing', t: 'r', a: 0, b: 1, d: 0.3, lo: 'none', hi: 'long', vis: PATH },
  { k: 'luWingUp', l: 'Wing lift', t: 'r', a: 0, b: 1, d: 0.6, lo: 'flat', hi: 'up', vis: P => PATH(P) && P.luWing > 0.01 },
  { k: 'luN', l: 'Upper hairs: number', t: 'r', a: 0, b: 24, d: 8, step: 1, lo: '0', hi: '24', vis: PATH, min: 0, max: 60 },
  { k: 'luH0', l: 'Hair area starts', t: 'r', a: 0, b: 1, d: 0.3, lo: 'inner', hi: 'outer', vis: P => PATH(P) && P.luN >= 1, max: 1 },
  { k: 'luH1', l: 'Hair area ends', t: 'r', a: 0, b: 1, d: 1, lo: 'inner', hi: 'outer', vis: P => PATH(P) && P.luN >= 1, max: 1 },
  { k: 'luLenIn', l: 'Short → long (inner → outer)', t: 'r', a: 0, b: 1, d: 0.45, lo: 'short inside', hi: 'even', vis: P => PATH(P) && P.luN >= 1 },
  { k: 'luFollow', l: 'Follow path direction', t: 'r', a: 0, b: 1.5, d: 0.7, lo: 'straight out', hi: 'along the lid', vis: P => PATH(P) && P.luN >= 1 },
  { k: 'luCurl', l: 'Curl', t: 'r', a: 0, b: 1.5, d: 0.5, lo: 'straight', hi: 'curled', vis: P => PATH(P) && P.luN >= 1 },
  { k: 'luRand', l: 'Random', t: 'r', a: 0, b: 1, d: 0.25, lo: 'even', hi: 'wild', vis: P => PATH(P) && P.luN >= 1 },
  { k: 'luWave', l: 'Wavy', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'wavy', vis: P => PATH(P) && P.luN >= 1 },
  { k: 'luFrizz', l: 'Frizz', t: 'r', a: 0, b: 1, d: 0, lo: 'smooth', hi: 'frizzy', vis: P => PATH(P) && P.luN >= 1 },
  { k: 'luClump', l: 'Clumps', t: 'r', a: 0, b: 1, d: 0, lo: 'apart', hi: 'clumped', vis: P => PATH(P) && P.luN >= 1 },
  { k: 'luHairW', l: 'Hair width', t: 'r', a: 0.2, b: 3, d: 1, lo: 'fine', hi: 'thick', vis: P => PATH(P) && P.luN >= 1, min: 0.05 },
  { k: 'llLink', l: 'Lower lashes shape', t: 's', o: ['own', 'same as upper'], d: 'own', vis: PATH },
  { k: 'llA0', l: 'Lower line starts', t: 'r', a: 0, b: 1, d: 0.12, lo: 'inner corner', hi: 'outer', vis: PATH, max: 1 },
  { k: 'llA1', l: 'Lower line ends', t: 'r', a: 0, b: 1, d: 0.85, lo: 'inner', hi: 'outer corner', vis: PATH, max: 1 },
  { k: 'llCapIn', l: 'Lower inner end', t: 's', o: CAPS, d: 'sharp', vis: PATH },
  { k: 'llCapOut', l: 'Lower outer end', t: 's', o: CAPS, d: 'sharp', vis: PATH },
  { k: 'llH0', l: 'Lower hair area starts', t: 'r', a: 0, b: 1, d: 0.3, lo: 'inner', hi: 'outer', vis: P => PATH(P) && P.lowLash > 0.01, max: 1 },
  { k: 'llH1', l: 'Lower hair area ends', t: 'r', a: 0, b: 1, d: 0.95, lo: 'inner', hi: 'outer', vis: P => PATH(P) && P.lowLash > 0.01, max: 1 },
  { k: 'llFollow', l: 'Lower: follow path', t: 'r', a: 0, b: 1.5, d: 0.5, lo: 'straight out', hi: 'along the lid', vis: P => PATH(P) && P.lowLash > 0.01 && P.llLink !== 'same as upper' },
  { k: 'llCurl', l: 'Lower: curl', t: 'r', a: 0, b: 1.5, d: 0.2, lo: 'straight', hi: 'curled', vis: P => PATH(P) && P.lowLash > 0.01 && P.llLink !== 'same as upper' },
  { k: 'llRand', l: 'Lower: random', t: 'r', a: 0, b: 1, d: 0.25, lo: 'even', hi: 'wild', vis: P => PATH(P) && P.lowLash > 0.01 && P.llLink !== 'same as upper' },
  { k: 'llWave', l: 'Lower: wavy', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'wavy', vis: P => PATH(P) && P.lowLash > 0.01 && P.llLink !== 'same as upper' },
  { k: 'llFrizz', l: 'Lower: frizz', t: 'r', a: 0, b: 1, d: 0, lo: 'smooth', hi: 'frizzy', vis: P => PATH(P) && P.lowLash > 0.01 && P.llLink !== 'same as upper' },
  { k: 'llHairW', l: 'Lower hair width', t: 'r', a: 0.2, b: 3, d: 0.8, lo: 'fine', hi: 'thick', vis: P => PATH(P) && P.lowLash > 0.01, min: 0.05 },  { k: 'llDir', l: 'Lower hairs grow', t: 's', o: ['down (out)', 'up (in)'], d: 'down (out)', vis: P => PATH(P) && P.lowLash > 0.01 },
  { k: 'llLenIn', l: 'Lower: short → long (inner → outer)', t: 'r', a: 0, b: 1, d: 0.6, lo: 'short inside', hi: 'even', vis: P => PATH(P) && P.lowLash > 0.01 },
  { k: 'llClump', l: 'Lower: clumps', t: 'r', a: 0, b: 1, d: 0, lo: 'apart', hi: 'clumped', vis: P => PATH(P) && P.lowLash > 0.01 && P.llLink !== 'same as upper' },
  { k: 'llWing', l: 'Lower outer wing', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'long', vis: PATH },
  { k: 'llWingUp', l: 'Lower wing drop', t: 'r', a: 0, b: 1, d: 0.4, lo: 'flat', hi: 'down', vis: P => PATH(P) && P.llWing > 0.01 },
]);
X.def('Eyes', [{ k: 'llStops', l: 'Lower lash width points (edited on the lash pad)', t: 'lashdata', d: null, vis: () => false }]);
/** The path lashes of one eye (eye-local coordinates, outer corner at +x). */
X.pathLashes = function (P, SH, ew, lw, lcol, EB) {
  const sc = Math.sqrt(ew / 44), out = [], all = [...SH.up, ...SH.lo], ec = [all.reduce((s, p) => s + p[0], 0) / all.length, all.reduce((s, p) => s + p[1], 0) / all.length];
  const W = (0.8 + P.lidLine * 3.2) * sc * EB;
  const Lu = { a0: P.luA0, a1: P.luA1, stops: Array.isArray(P.luStops) && P.luStops.length >= 2 ? P.luStops : X.LU_STOPS, capIn: P.luCapIn, capOut: P.luCapOut, wing: P.luWing, wingUp: P.luWingUp, ew };
  const up = X.lashLine(SH.up, Lu, 1, W); if (up) out.push(`<path d="${up}" fill="${lcol}"/>`);
  const len = ew * 0.3 * P.lashes;
  if (P.luN >= 1 && P.lashes > 0.02) { const h = X.lashHairs(SH.up, { n: Math.round(P.luN), a0: P.luH0, a1: P.luH1, len, lenIn: P.luLenIn, follow: P.luFollow, curl: P.luCurl, random: P.luRand, wave: P.luWave, frizz: P.luFrizz, clump: P.luClump, width: 1.6 * sc * P.luHairW, seed: 3, ec }, 1); if (h) out.push(`<path d="${h}" fill="${lcol}"/>`); }
  const same = P.llLink === 'same as upper', ll = P.lowerLine;
  if (ll > 0.02 && EB > 0.01) { const Ll = { a0: P.llA0, a1: P.llA1, stops: Array.isArray(P.llStops) && P.llStops.length >= 2 ? P.llStops : X.LL_STOPS, capIn: P.llCapIn, capOut: P.llCapOut, wing: P.llWing || 0, wingUp: P.llWingUp ?? 0.4, ew }; const lo = X.lashLine(SH.lo, Ll, -1, (0.5 + P.lidLine) * sc * EB * Math.min(1.6, ll * 2)); if (lo) out.push(`<path d="${lo}" fill="${lcol}"/>`); }
  if (P.lowLash > 0.01) { const h = X.lashHairs(SH.lo, { n: Math.round(P.lowLashN), a0: P.llH0, a1: P.llH1, len: ew * 0.16 * P.lowLash, lenIn: P.llLenIn ?? 0.6, follow: same ? P.luFollow * 0.7 : P.llFollow, curl: same ? P.luCurl * 0.5 : P.llCurl, random: same ? P.luRand : P.llRand, wave: same ? P.luWave : P.llWave, frizz: same ? P.luFrizz : P.llFrizz, clump: same ? P.luClump : (P.llClump || 0), width: 1.2 * sc * P.llHairW, seed: 9, ec, dir: P.llDir === 'up (in)' ? 'in' : 'out' }, -1); if (h) out.push(`<path d="${h}" fill="${lcol}"/>`); }
  return out.join('');
};
})(FCX);
}
