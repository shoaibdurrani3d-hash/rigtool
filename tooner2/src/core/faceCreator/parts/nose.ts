// @ts-nocheck
// Face Creator engine - nose (the approved mockup v3 engine, plain JS kept as is)
export function install(FCX: any): void {
// Tooner Face Creator v2 - nose styles
(function (X) {
'use strict';
const { lerp, clamp, f, adj, curve, stroke } = X;
const NS = (...t) => P => t.includes(P.noseStyle);
X.def('Nose', [
  { h: 'Style', k: 'noseStyle', l: 'Nose style', t: 's', o: ['dot', 'line', 'simple', 'detailed', 'button', 'blob', 'triangle', 'flat shade'], d: 'detailed' },
  { h: 'Shape', k: 'noseL', l: 'Length', t: 'r', a: 0.55, b: 1.5, d: 1, lo: 'short', hi: 'long' },
  { k: 'noseW', l: 'Width', t: 'r', a: 0.45, b: 1.9, d: 1, lo: 'narrow', hi: 'wide' },
  { k: 'noseTip', l: 'Tip size', t: 'r', a: 0.4, b: 2.2, d: 1, lo: 'small', hi: 'bulbous' },
  { k: 'noseUp', l: 'Tip angle', t: 'r', a: -1, b: 1, d: 0, lo: 'hooked', hi: 'snub' },
  { k: 'noseSharp', l: 'Tip shape', t: 'r', a: 0, b: 1, d: 0.3, lo: 'round', hi: 'pointy', max: 1 },
  { k: 'nostril', l: 'Nostrils', t: 'r', a: 0, b: 1, d: 0.5, lo: 'hidden', hi: 'open' },
  { k: 'bridge', l: 'Bridge line', t: 'r', a: 0, b: 1, d: 0.3, lo: 'none', hi: 'strong', vis: NS('detailed', 'triangle') },
  { k: 'noseDetail', l: 'Planes & shading', t: 'r', a: 0, b: 1, d: 0.6, lo: 'light', hi: 'full planes', vis: NS('detailed'), max: 1 },
  { k: 'noseLine', l: 'Line weight', t: 'r', a: 0, b: 1, d: 0.5, lo: 'thin', hi: 'bold' },
  { k: 'noseSide', l: 'Line side', t: 's', o: ['light side', 'left', 'right'], d: 'light side', vis: NS('line', 'triangle') },
  { h: 'Colour', k: 'noseCol', l: 'Nose colour', t: 'c', d: '', auto: 1, sw: ['#f0a090', '#e07a6a', '#c86a5a', '#a06a5a', '#d0806a'] },
  { k: 'noseShine', l: 'Tip shine', t: 'r', a: 0, b: 1, d: 0.3, lo: 'none', hi: 'bright' },
  ...X.gradSchema('ns', 'Nose'),
]);

X.drawNose = function (P, G, lc, lightSide) {
  const fr = { cx: 0, cy: G.ny - 10, size: 60 };
  let o = `<ellipse cx="0" cy="${f(G.ny - 12)}" rx="${f(14 + 8 * P.noseW)}" ry="${f(18 + 10 * P.noseL)}" fill="transparent"/>` + X.artLayer(P, 'nose', 'pre', fr);
  if (X.artMode(P, 'nose') !== 'replace') o += nose(P, G, lc, lightSide);
  if (P.philtrum > 0.02) for (const s of [-1, 1]) o += stroke([[s * 3, G.ny + 7], [s * 5, G.my - 9 * P.lipUp - 1]], 0.2, 0.6, lc, P.philtrum * 0.5, 0.3, 0.3);
  return o + X.artLayer(P, 'nose', 'post', fr);
};

function nose(P, G, lc, lightSide) {
  const LN = X.ln(P, 'nose', lc, 1); lc = LN.c;
  const st = P.noseStyle, fl = P.faceL, ny = G.ny, w = 15 * P.noseW * Math.pow(P.faceW, 0.5), tw = 8 * P.noseTip, up = P.noseUp, o = [];
  const side = P.noseSide === 'left' ? -1 : P.noseSide === 'right' ? 1 : lightSide;
  const tipY = ny - up * 5 + Math.max(0, -up) * 3, wingY = ny - 4, L = 22 * P.noseL * fl;
  const nc = P.noseCol || adj(P.skin, -0.06, -6, 0.06), sh = X.shadeColour(P), shadeOn = P.shade !== 'none', soft = P.shade === 'soft' ? ' filter="url(#soft)"' : '';
  const lw = (0.5 + P.noseLine * 1.4) * (0.6 + P.outline * 0.8) * LN.k;
  const NG0 = X.grad(P, 'ns', 'nsg', P.noseCol || adj(P.skin, -0.06, -6, 0.06)); if (NG0.defs) o.push(`<defs>${NG0.defs}</defs>`);
  const shine = (x, y, rx, ry) => (P.noseShine > 0.02 ? `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="#fff" opacity="${f(0.55 * P.noseShine)}"/>` : '');
  const nostrils = (k = 1) => { let s = ''; if (P.nostril > 0.03) for (const q of [-1, 1]) s += `<ellipse cx="${f(q * w * 0.42)}" cy="${f(ny + 1)}" rx="${f(w * 0.17 * k)}" ry="${f(w * 0.09 * k * (0.6 + Math.max(0, up)))}" fill="${adj(P.skin, -0.45, -10)}" opacity="${f(clamp(P.nostril * (0.5 + 0.5 * Math.max(0, up + 0.4)), 0, 1))}"/>`; return s; };
  if (st === 'dot') return o.join('') + `<ellipse cx="0" cy="${f(tipY - 2)}" rx="${f(tw * 0.55)}" ry="${f(tw * 0.38)}" fill="${NG0.defs ? NG0.fill : adj(nc, -0.08)}"/>` + shine(-tw * 0.15, tipY - 3.5, tw * 0.18, tw * 0.1);
  if (st === 'line') return o.join('') + stroke([[side * 3, ny - L * 0.85], [side * (tw * 0.9), ny - 3], [side * tw * 0.3, tipY + 2], [-side * tw * 0.5, tipY + 1]], lw * 0.5, lw * 1.2, lc, 0.95, 0.2, 0.2);
  if (st === 'simple') {
    o.push(stroke([[-tw * 1.1, tipY - 4], [-tw * 0.5, tipY + 1.5], [0, tipY + 2.2], [tw * 0.5, tipY + 1.5], [tw * 1.1, tipY - 4]], 0.3, lw, lc, 0.9, 0.25, 0.25));
    for (const s of [-1, 1]) o.push(stroke([[s * w * 0.95, wingY - 3], [s * w * 1.05, wingY + 1], [s * w * 0.7, ny + 2]], 0.3, lw * 0.9, lc, 0.85, 0.3, 0.3));
    return o.join('') + shine(-side * tw * 0.3, tipY - 4, tw * 0.4, tw * 0.25);
  }
  if (st === 'button') {
    const r = tw * 1.1;
    o.push(`<ellipse cx="0" cy="${f(tipY - r * 0.4)}" rx="${f(r * 1.15)}" ry="${f(r * 0.9)}" fill="${NG0.fill}" stroke="${lc}" stroke-width="${f(lw)}"/>`);
    o.push(nostrils(0.8), shine(-r * 0.35, tipY - r * 0.8, r * 0.35, r * 0.22));
    return o.join('');
  }
  if (st === 'blob') {
    const bw = w * 1.15, bh = L * 0.75 * (0.6 + P.noseTip * 0.4);
    const pts = [[0, ny - L], [bw * 0.35, ny - L * 0.7], [bw * 0.55, ny - bh * 0.4], [bw * 1.05, ny - 6], [bw * 0.85, ny + 4], [bw * 0.35, ny + 3 + Math.max(0, -up) * 3], [0, tipY + 4 + tw * 0.3], [-bw * 0.35, ny + 3 + Math.max(0, -up) * 3], [-bw * 0.85, ny + 4], [-bw * 1.05, ny - 6], [-bw * 0.55, ny - bh * 0.4], [-bw * 0.35, ny - L * 0.7]];
    if (shadeOn) o.push(`<path d="${curve(pts, true)}" fill="${sh}" transform="translate(${f(lightSide * 3)},4)" opacity="0.7"${soft}/>`);
    o.push(`<path d="${curve(pts, true)}" fill="${NG0.fill}" stroke="${lc}" stroke-width="${f(lw * 1.2)}" stroke-linejoin="round"/>`);
    for (const s of [-1, 1]) o.push(stroke([[s * bw * 0.6, ny - 8], [s * bw * 0.75, ny - 1], [s * bw * 0.45, ny + 2]], 0.3, lw * 0.8, lc, 0.8, 0.3, 0.3));
    o.push(nostrils(0.7), shine(-lightSide * bw * 0.25, ny - bh * 0.45, bw * 0.3, bh * 0.2));
    return o.join('');
  }
  if (st === 'triangle') {
    const tip = [side * tw * 0.4, tipY + 3], pts = [[side * 2, ny - L * 1.05], tip, [-side * w * 0.6, ny + 1]];
    o.push(`<path d="M${f(pts[0][0])} ${f(pts[0][1])}L${f(tip[0] + side * w * 0.55)} ${f(ny - 1)}L${f(pts[2][0])} ${f(pts[2][1])}Z" fill="${shadeOn ? sh : adj(nc, -0.05)}" opacity="0.8"${soft}/>`);
    o.push(stroke([pts[0], [tip[0] + side * w * 0.6, ny - 2], [tip[0], tipY + 3], [-side * w * 0.5, ny + 1]], lw * 0.4, lw * 1.1, lc, 0.95, 0.15, 0.2, [1, 0.2, 0.6, 1]));
    o.push(nostrils(0.6));
    return o.join('');
  }
  if (st === 'flat shade') {
    o.push(`<path d="${curve([[side * 2, ny - L], [side * w * 0.6, ny - L * 0.3], [side * w * 0.9, ny - 2], [0, tipY + 3], [-side * w * 0.3, ny - 3], [side * 1, ny - L * 0.4]], true)}" fill="${NG0.defs ? NG0.fill : adj(nc, -0.06)}" opacity="0.85"/>`);
    o.push(`<ellipse cx="0" cy="${f(ny + 4)}" rx="${f(w * 0.6)}" ry="2.2" fill="${adj(P.skin, -0.1)}" opacity="0.7"/>`, nostrils(0.5));
    return o.join('');
  }
  // detailed (planes)
  const D = P.noseDetail, sh2 = sh;
  if (shadeOn && D > 0.15) {
    const top = [side * 4, G.ey - 4], sideP = [[side * 3, G.ey + 6], [side * (w * 0.55), ny - L], [side * (w * 0.95), wingY - 2], [side * (tw * 0.6), tipY + 3], [side * 2, tipY - 6]];
    o.push(`<path d="${curve([top, ...sideP], true)}" fill="${sh2}" opacity="${f(0.55 * D)}"${soft}/>`);
    o.push(`<path d="${curve([[-w * 0.7, ny + 2], [0, ny + 4 + tw * 0.2], [w * 0.8, ny + 2], [side * w * 0.3, ny + 9]], true)}" fill="${sh2}" opacity="${f(0.7 * D)}"${soft}/>`);
  }
  if (P.noseCol || NG0.defs) o.push(`<ellipse cx="0" cy="${f(tipY - 3)}" rx="${f(tw * 1.2)}" ry="${f(tw * 0.9)}" fill="${NG0.fill}" opacity="0.6" filter="url(#soft)"/>`);
  if (P.bridge > 0.02) o.push(stroke([[side * 6, G.ey - 4], [side * (w * 0.4), G.ey + 18], [side * (w * 0.55), ny - L]], 0.2, lw * 0.6, lc, P.bridge * 0.7, 0.4, 0.4));
  for (const s of [-1, 1]) {
    const wp = [[s * w * 0.45, wingY - 12], [s * w * 1.0, wingY - 5], [s * w * 1.02, wingY + 2], [s * w * 0.62, ny + 3]];
    o.push(stroke(wp, 0.2, lw * (s === side ? 1.1 : 0.8), lc, Math.min(1, 0.4 + D), 0.3, 0.15));
    if (P.nostril > 0.03) { const op = P.nostril * (0.5 + 0.5 * Math.max(0, up + 0.4)); o.push(`<path d="${curve([[s * w * 0.62, ny + 1], [s * w * 0.32, ny - 1 - up * 2], [s * w * 0.2, ny + 1.5], [s * w * 0.42, ny + 3]], true)}" fill="${adj(P.skin, -0.45, -10)}" opacity="${f(clamp(op, 0, 1))}"/>`); }
  }
  const sp = P.noseSharp;
  o.push(stroke([[-tw * 0.95, tipY - 3], [-tw * 0.4, tipY + 1.5 + sp * 1.2], [0, tipY + 2 + sp * 2], [tw * 0.4, tipY + 1.5 + sp * 1.2], [tw * 0.95, tipY - 3]], 0.2, 0.2 + lw * 0.5, lc, 0.4 + D * 0.4, 0.25, 0.25));
  o.push(shine(-side * tw * 0.25, tipY - 5, tw * 0.45, tw * 0.3));
  return o.join('');
}
})(FCX);

}
