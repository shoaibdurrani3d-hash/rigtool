// @ts-nocheck
// Face Creator engine - lib (the approved mockup v3 engine, plain JS kept as is)
export function install(FCX: any): void {
// Tooner Face Creator v2 - shared drawing helpers
(function (X) {
'use strict';
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const f = n => Math.round(n * 100) / 100;
const P2 = p => f(p[0]) + ' ' + f(p[1]);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------- colour ----------
function hex2rgb(h) { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function rgb2hex(r, g, b) { return '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join(''); }
function rgb2hsl(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h * 360, s, l]; }
function hsl2rgb(h, s, l) { h = ((h % 360) + 360) % 360 / 360; if (!s) return [l * 255, l * 255, l * 255]; const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; const t = x => { x < 0 && (x += 1); x > 1 && (x -= 1); return x < 1 / 6 ? p + (q - p) * 6 * x : x < 0.5 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p; }; return [t(h + 1 / 3) * 255, t(h) * 255, t(h - 1 / 3) * 255]; }
function adj(hex, dl, dh = 0, ds = 0) { const [h, s, l] = rgb2hsl(...hex2rgb(hex)); return rgb2hex(...hsl2rgb(h + dh, clamp(s + ds, 0, 1), clamp(l + dl, 0, 1))); }
function mix(a, b, t) { const A = hex2rgb(a), B = hex2rgb(b); return rgb2hex(lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)); }

// ---------- curves ----------
function crSegs(pts, closed, tens) {
  const n = pts.length, segs = [];
  const T = i => {
    const a = pts[closed ? (i - 1 + n) % n : Math.max(i - 1, 0)], b = pts[closed ? (i + 1) % n : Math.min(i + 1, n - 1)];
    const s = (tens && tens[i] != null ? tens[i] : 1) * 0.5; return [(b[0] - a[0]) * s, (b[1] - a[1]) * s];
  };
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const j = (i + 1) % n, p0 = pts[i], p1 = pts[j], m0 = T(i), m1 = T(j);
    segs.push([p0, [p0[0] + m0[0] / 3, p0[1] + m0[1] / 3], [p1[0] - m1[0] / 3, p1[1] - m1[1] / 3], p1]);
  }
  return segs;
}
function dSegs(segs, closed) { let d = 'M' + P2(segs[0][0]); for (const s of segs) d += 'C' + P2(s[1]) + ' ' + P2(s[2]) + ' ' + P2(s[3]); return d + (closed ? 'Z' : ''); }
function bz(s, t) { const u = 1 - t; return [u * u * u * s[0][0] + 3 * u * u * t * s[1][0] + 3 * u * t * t * s[2][0] + t * t * t * s[3][0], u * u * u * s[0][1] + 3 * u * u * t * s[1][1] + 3 * u * t * t * s[2][1] + t * t * t * s[3][1]]; }
function sample(segs, per) { const o = []; for (const s of segs) for (let k = 0; k < per; k++) o.push(bz(s, k / per)); o.push(segs[segs.length - 1][3]); return o; }
const curve = (pts, closed, tens) => dSegs(crSegs(pts, closed, tens), closed);
const dense = (pts, closed, tens, per = 10) => sample(crSegs(pts, closed, tens), per);
const poly = (pts, close = true) => 'M' + pts.map(P2).join('L') + (close ? 'Z' : '');
function ribbon(pts, wf) {
  const n = pts.length; if (n < 2) return '';
  const cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const tot = cum[n - 1] || 1, L = [], R = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, w = Math.max(0, wf(cum[i] / tot));
    L.push([pts[i][0] + nx * w, pts[i][1] + ny * w]); R.push([pts[i][0] - nx * w, pts[i][1] - ny * w]);
  }
  return poly(L.concat(R.reverse()));
}
// half-width profile: w0 -> w1, pointed ends
const tp = (w0, w1, e0 = 0.18, e1 = 0.18) => t => lerp(w0, w1, t) * Math.pow(Math.min(1, t / e0 + 0.05, (1 - t) / e1 + 0.05), 0.55);
function stroke(pts, w0, w1, col, op = 1, e0, e1, tens) {
  if (op <= 0.01 || (w0 <= 0 && w1 <= 0)) return '';
  return `<path d="${ribbon(dense(pts, false, tens, 12), tp(w0, w1, e0, e1))}" fill="${col}"${op < 1 ? ` opacity="${f(op)}"` : ''}/>`;
}
const scale = (pts, c, k) => pts.map(p => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]);
const mirrorX = pts => pts.map(p => [-p[0], p[1]]);
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const bzD = c => `M${P2(c[0])}C${P2(c[1])} ${P2(c[2])} ${P2(c[3])}`;
const bzPts = (c, n = 16) => { const o = []; for (let i = 0; i <= n; i++) o.push(bz(c, i / n)); return o; };
const gauss = r => (r() + r() + r() - 1.5) / 1.5;
// soft glow filter: inner + outer glow in one filter
function glowFilter(id, inI, outI, col, r) {
  let s = `<filter id="${id}" x="-80%" y="-80%" width="260%" height="260%">`;
  const parts = [];
  if (outI > 0.01) { s += `<feGaussianBlur in="SourceAlpha" stdDeviation="${f(r)}" result="ob"/><feFlood flood-color="${col}" flood-opacity="${f(Math.min(1, outI))}"/><feComposite in2="ob" operator="in" result="og"/>`; if (outI > 1) s += `<feMerge result="og"><feMergeNode in="og"/><feMergeNode in="og"/></feMerge>`; parts.push('og'); }
  parts.push('SourceGraphic');
  if (inI > 0.01) { s += `<feFlood flood-color="${col}" flood-opacity="${f(Math.min(1, inI))}" result="if"/><feComposite in="if" in2="SourceAlpha" operator="out" result="inv"/><feGaussianBlur in="inv" stdDeviation="${f(r * 0.7)}" result="ib"/><feComposite in="ib" in2="SourceAlpha" operator="in" result="ig"/>`; parts.push('ig'); }
  s += '<feMerge>' + parts.map(p => `<feMergeNode in="${p}"/>`).join('') + '</feMerge></filter>';
  return s;
}
Object.assign(X, { lerp, clamp, f, P2, sstep, hex2rgb, rgb2hex, rgb2hsl, hsl2rgb, adj, mix, crSegs, dSegs, bz, sample, curve, dense, poly, ribbon, tp, stroke, scale, mirrorX, rng, bzD, bzPts, gauss, glowFilter });
})(FCX);

}
