// @ts-nocheck
// Face Creator engine - ears (the approved mockup v3 engine, plain JS kept as is)
export function install(FCX: any): void {
// Tooner Face Creator v2 - ears: natural, simple C, round, elf, sharp creature
(function (X) {
'use strict';
const { lerp, clamp, f, adj, curve, poly, scale, stroke } = X;
X.def('Ears', [
  { h: 'Style', k: 'earStyle', l: 'Ear style', t: 's', o: ['natural', 'simple', 'round', 'elf', 'sharp'], d: 'natural' },
  { h: 'Shape', k: 'earSize', l: 'Size', t: 'r', a: 0.5, b: 1.7, d: 1, lo: 'tiny', hi: 'big' },
  { k: 'earY', l: 'Height', t: 'r', a: -0.5, b: 0.5, d: 0, lo: 'up', hi: 'down' },
  { k: 'earOut', l: 'Stick out', t: 'r', a: 0, b: 1, d: 0.3, lo: 'flat', hi: 'out' },
  { k: 'earPoint', l: 'Pointed top', t: 'r', a: 0, b: 1, d: 0, lo: 'round', hi: 'pointed', vis: P => P.earStyle === 'natural' || P.earStyle === 'elf' || P.earStyle === 'simple' },
  { k: 'earLobe', l: 'Lobe', t: 'r', a: 0, b: 1, d: 0.5, lo: 'attached', hi: 'big', vis: P => P.earStyle !== 'round' && P.earStyle !== 'sharp' },
  { k: 'earSharp', l: 'Sharp points', t: 'r', a: 0, b: 1, d: 0.6, lo: 'soft', hi: 'spiky', vis: P => P.earStyle === 'sharp' || P.earStyle === 'elf' },
  { k: 'earDetail', l: 'Inner detail', t: 'r', a: 0, b: 1, d: 0.6, lo: 'plain', hi: 'detailed' },
  { k: 'earCol', l: 'Ear colour', t: 'c', d: '', auto: 1, sw: ['#f7c0a8', '#e8a090', '#b9d9a5', '#a9c4e8', '#c87070'] },
  { k: 'earInCol', l: 'Inner colour', t: 'c', d: '', auto: 1, sw: ['#e89a8a', '#d07070', '#f0b0c0', '#8a5a5a'] },
]);

function earGeom(P, G) {
  const s = P.earSize, yt = G.ey - 10 + P.earY * 20 - 4 * s, yb = G.ny + 6 + P.earY * 20 + 4 * s;
  const x0 = G.edgeX((yt + yb) / 2) - 5, out = P.earOut, h = yb - yt;
  return { s, yt, yb, x0, out, h, cy: (yt + yb) / 2 };
}
X.earGeom = earGeom;
function shapeOf(P, E) {
  const { s, yt, yb, x0, out, h } = E, st = P.earStyle;
  let pt = P.earPoint;
  if (st === 'elf') pt = Math.max(pt, 0.85);
  if (st === 'round') { const r = h * 0.38 * (0.8 + out * 0.3), cx = x0 + r * 0.55, cy = (yt + yb) / 2; const pts = []; for (let i = 0; i < 20; i++) { const a = -Math.PI * 0.62 + i / 19 * Math.PI * 1.24; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * 1.05]); } return { pts: [[x0 - 3, cy - r * 0.9], ...pts, [x0 - 3, cy + r * 0.9]], tens: null, inner: scale(pts, [cx - r * 0.1, cy], 0.55) }; }
  if (st === 'sharp') { const k = P.earSharp, w = (22 + out * 14) * s; return { pts: [[x0 - 2, yt + h * 0.15], [x0 + w * 0.7, yt - h * (0.35 + k * 0.5)], [x0 + w * 0.55, yt + h * 0.2], [x0 + w * 1.05, yt + h * 0.32], [x0 + w * 0.6, yt + h * 0.5], [x0 + w * 0.85, yt + h * 0.72], [x0 + w * 0.3, yt + h * 0.8], [x0 + 3, yb], [x0 - 2, yb - 4]], tens: [1, 0.1 * (1 - k), 0.3, 0.1 * (1 - k), 0.3, 0.2, 0.6, 1, 1], inner: null }; }
  const W = st === 'simple' ? 0.9 : 1;
  return { pts: [[x0 - 2, yt + h * 0.08], [x0 + 8 + out * 5 + pt * 6, yt - h * 0.06 - pt * h * (st === 'elf' ? 0.75 : 0.55)], [x0 + (19 + out * 11) * s * W + pt * 8, yt + h * 0.1 - pt * h * 0.2], [x0 + (22 + out * 13) * s * W, yt + h * 0.4], [x0 + (16 + out * 9) * s * W, yt + h * 0.74], [x0 + 5 + P.earLobe * 3, yb + P.earLobe * 5], [x0 - 2, yb - 4]], tens: [1, 1 - pt * (st === 'elf' ? lerp(0.6, 1, P.earSharp) : 0.9), 1, 1, 1, 1, 1], inner: null };
}
function drawEar(P, G, lc, side) {
  const E = earGeom(P, G), S = shapeOf(P, E), o = [], st = P.earStyle;
  const ec = P.earCol || P.skin, ic = P.earInCol || X.shadeColour(P);
  const LN = X.ln(P, 'ears', lc, 0.7 + P.outline * 1.8); lc = LN.c;
  const lw = LN.w, fr = { cx: E.x0 + 12 * E.s, cy: E.cy, size: E.h * 1.3, mask: curve(S.pts, true, S.tens), side };
  o.push(X.artLayer(P, 'ears', 'pre', fr));
  if (X.artMode(P, 'ears') !== 'replace') {
    o.push(`<path d="${curve(S.pts, true, S.tens)}" fill="${ec}"/>`);
    if (st === 'round') { o.push(`<path d="${curve(S.inner, false)}" fill="none" stroke="${ic}" stroke-width="${f(E.h * 0.12)}" stroke-linecap="round" opacity="0.9"/>`); }
    else if (P.shade !== 'none' || P.earInCol) o.push(`<path d="${curve(scale(S.pts, [E.x0 + 7 * E.s, E.cy], 0.62), true, S.tens)}" fill="${ic}" opacity="0.8"/>`);
    o.push(stroke([...S.pts.slice(1), S.pts[S.pts.length - 1]], lw * 0.6, lw, lc, 1, 0.08, 0.15, S.tens ? S.tens.slice(1) : null));
    if (P.earDetail > 0.05 && st !== 'round') {
      const h = E.h, x = E.x0, s = E.s, ou = E.out;
      if (st === 'simple') o.push(stroke([[x + 4, E.yt + h * 0.2], [x + (13 + ou * 8) * s, E.yt + h * 0.25], [x + (12 + ou * 8) * s, E.yt + h * 0.6]], 0.4, lw * 0.7, lc, P.earDetail, 0.2, 0.3));
      else if (st === 'sharp') o.push(stroke([[x + 4, E.yt + h * 0.3], [x + 14 * s, E.yt + h * 0.2], [x + 10 * s, E.yt + h * 0.6]], 0.3, lw * 0.6, lc, P.earDetail * 0.8, 0.2, 0.3));
      else { o.push(stroke([[x + 4, E.yt + h * 0.15], [x + (14 + ou * 8) * s, E.yt + h * 0.12], [x + (16 + ou * 10) * s, E.yt + h * 0.45], [x + 9 * s, E.yt + h * 0.7]], 0.3, lw * 0.6, lc, P.earDetail * 0.8, 0.2, 0.3)); o.push(stroke([[x + 2, E.yt + h * 0.42], [x + 6 * s, E.yt + h * 0.48], [x + 4 * s, E.yt + h * 0.62]], 0.3, lw * 0.5, lc, P.earDetail * 0.6, 0.3, 0.3)); }
    }
  }
  if (P.earring === 'stud') o.push(`<circle cx="${f(E.x0 + 6)}" cy="${f(E.yb - 1)}" r="2.8" fill="${P.metalCol}" stroke="${adj(P.metalCol, -0.35)}" stroke-width="0.6"/>`);
  if (P.earring === 'hoop') o.push(`<circle cx="${f(E.x0 + 6)}" cy="${f(E.yb + 9)}" r="10" fill="none" stroke="${P.metalCol}" stroke-width="2.4"/><circle cx="${f(E.x0 + 6)}" cy="${f(E.yb + 9)}" r="10" fill="none" stroke="${adj(P.metalCol, -0.35)}" stroke-width="0.5"/>`);
  if (P.earring === 'drop') o.push(`<path d="M${f(E.x0 + 6)} ${f(E.yb)}l0 7" stroke="${P.metalCol}" stroke-width="1"/><path d="${X.heart ? `M${f(E.x0 + 6)} ${f(E.yb + 20)}c-5 -4 -5 -9 0 -12c5 3 5 8 0 12z` : ''}" fill="${P.gemCol}" stroke="${adj(P.metalCol, -0.35)}" stroke-width="0.6"/>`);
  o.push(X.artLayer(P, 'ears', 'post', fr));
  const pt = X.placeT(P, 'ears', E.x0 + 8, E.cy);
  return `<g data-part="ears" data-side="${side}"${side < 0 || pt ? ` transform="${side < 0 ? 'scale(-1,1) ' : ''}${pt}"` : ''}>${X.ffd(P, 'ears', o.join(''))}</g>`;
}
X.drawEars = (P, G, lc) => drawEar(P, G, lc, 1) + drawEar(P, G, lc, -1);
})(FCX);

}
