// @ts-nocheck
// Face Creator engine - beard (the approved mockup v3 engine, plain JS kept as is)
export function install(FCX: any): void {
// Tooner Face Creator v2 - beards and moustaches
(function (X) {
'use strict';
const { lerp, clamp, f, adj, mix, curve, dense, poly, ribbon, stroke, mirrorX, rng } = X;
const B = (...t) => P => t.includes(P.beardStyle);
X.def('Facial hair', [
  { h: 'Beard', k: 'beardStyle', l: 'Beard style', t: 's', o: ['none', 'full', 'short boxed', 'long wizard', 'goatee', 'circle', 'van dyke', 'chin strap', 'anchor', 'mutton chops', 'soul patch'], d: 'none' },
  { k: 'beardLen', l: 'Length', t: 'r', a: 0, b: 1, d: 0.3, lo: 'short', hi: 'long', vis: P => P.beardStyle !== 'none' },
  { k: 'beardW', l: 'Width', t: 'r', a: 0.5, b: 1.5, d: 1, lo: 'narrow', hi: 'wide', vis: P => P.beardStyle !== 'none' },
  { k: 'beardCover', l: 'Cheek cover', t: 'r', a: 0, b: 1, d: 0.85, lo: 'low', hi: 'high', vis: B('full', 'short boxed', 'long wizard', 'mutton chops'), max: 1 },
  { k: 'beardPoint', l: 'Bottom shape', t: 'r', a: 0, b: 1, d: 0.3, lo: 'round', hi: 'pointed', vis: P => P.beardStyle !== 'none' && P.beardStyle !== 'chin strap' },
  { k: 'beardDensity', l: 'Hair strokes', t: 'r', a: 0, b: 1, d: 0.5, lo: 'solid', hi: 'hairy', vis: P => P.beardStyle !== 'none' },
  { k: 'stubble', l: 'Stubble', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'dark' },
  { k: 'stubbleCov', l: 'Stubble area (up the cheeks)', t: 'r', a: 0, b: 1, d: 1, lo: 'chin only', hi: 'up the cheeks', max: 1, vis: P => P.stubble > 0.02 },
  { k: 'stubbleSoft', l: 'Stubble edge', t: 'r', a: 0, b: 1, d: 0.5, lo: 'crisp', hi: 'soft', max: 1, vis: P => P.stubble > 0.02 },
  { k: 'sideburns', l: 'Sideburns', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'long' },
  { h: 'Moustache', k: 'stache', l: 'Moustache style', t: 's', o: ['none', 'natural', 'chevron', 'pencil', 'toothbrush', 'handlebar', 'english', 'imperial', 'walrus', 'horseshoe', 'fu manchu'], d: 'none' },
  { k: 'stacheSize', l: 'Size', t: 'r', a: 0, b: 1, d: 0.5, lo: 'small', hi: 'big', vis: P => P.stache !== 'none' },
  { k: 'stacheCurl', l: 'Tip curl', t: 'r', a: 0, b: 1, d: 0.5, lo: 'straight', hi: 'curled', vis: P => P.stache !== 'none' },
  { k: 'stacheDroop', l: 'Droop', t: 'r', a: -1, b: 1, d: 0, lo: 'up', hi: 'down', vis: P => P.stache !== 'none' },
  { k: 'stacheGap', l: 'Middle gap', t: 'r', a: 0, b: 1, d: 0, lo: 'joined', hi: 'split', vis: P => P.stache !== 'none' },
  { h: 'Colour', k: 'beardCol', l: 'Facial hair colour', t: 'c', d: '', auto: 1, sw: ['#141110', '#4a3022', '#a8703c', '#b0302a', '#b9b6b0', '#e8e6e0'] },
]);

X.facialHair = function (P, G, lc, only) {      // only: 'beard' (everything but the moustache) / 'stache' (the moustache) / none = both
  const LN = X.ln(P, 'beard', lc, 0.7 + P.outline * 1.4); lc = LN.c;
  const o = [], col = P.beardCol || P.hairCol, my = G.my, hw = G.mw / 2, lw = Math.max(0.001, LN.w), st = P.beardStyle;
  const bl = P.beardLen, bw = P.beardW, lipBot = my + 11 * P.lipLow + 2 + P.mouthOpen * 10, dk = adj(col, -0.3);
  const right = G.dense.slice(0, Math.floor(G.dense.length / 2) + 1);
  const strokes = (bb, n, top) => { const r = rng(3); let s = ''; for (let i = 0; i < n; i++) { const x = (r() - 0.5) * bb.w * 2, y = lerp(top, bb.y1 - 5, r()); if (Math.abs(x) < hw * 0.9 && y < lipBot + 6 && y > my - 12) continue; s += stroke([[x, y], [x * 1.02, y + 5 + bl * 8]], 0.6, 0.2, dk, 0.6, 0.2, 0.6); } return s; };
  const fill = (d, bb, top) => { let s = `<path d="${d}" fill="${col}" stroke="${lc}" stroke-width="${f(lw)}" stroke-linejoin="round"/>`; if (P.shade !== 'none') s += `<path d="${d}" fill="${adj(col, -0.12)}" opacity="0.55" transform="translate(${f(-P.lightX * 4)},5)" clip-path="url(#facec)"/>`; if (P.beardDensity > 0.03) s += strokes(bb, Math.round((16 + bl * 20) * P.beardDensity * 2), top); return s; };
  const region = (cov, lenK) => {
    const yTop = lerp(G.chinY - 30, G.ey + 8, cov), xs = G.edgeX(yTop);
    const inner = [[xs - 3, yTop], [xs - 12 - 8 * cov, lerp(yTop, G.ny + 6, 0.5)], [hw + 9, my - 4], [hw * 0.7, lipBot + 4], [0, lipBot + 6]];
    const drop = bl * 110 * lenK + 6, edge = [];
    right.filter(p => p[1] > yTop).forEach((p, i) => { const k = clamp((p[1] - yTop) / (G.chinY - yTop + 1), 0, 1), cen = 1 - clamp(Math.abs(p[0]) / (G.jx + 1), 0, 1); const j = i % 3 === 1 && P.beardDensity > 0.2 ? 3 + 4 * bl : 0; edge.push([p[0] * bw + k * 6 * bl + j * 0.6, p[1] + k * k * drop * (1 + P.beardPoint * cen * 0.8) + j]); });
    return { d: curve([...inner, ...mirrorX(inner).reverse().slice(1)], false) + 'L' + mirrorX(edge).map(p => f(p[0]) + ' ' + f(p[1])).join('L') + 'L' + edge.slice().reverse().map(p => f(p[0]) + ' ' + f(p[1])).join('L') + 'Z', yTop, y1: edge.length ? edge[edge.length - 1][1] : G.chinY };
  };
  if (P.stubble > 0.02) {
    // multiply: the stubble only darkens what is under it (skin, own shades), so it never paints a light box over a shade
    const R = region(clamp(P.stubbleCov ?? 1, 0, 1), 0), want = mix(adj(P.skin, -0.1), col, 0.35), hx = (c) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
    const sk = hx(P.skin), wn = hx(want), m = '#' + wn.map((v, i) => Math.round(clamp(v / Math.max(1, sk[i]), 0, 1) * 255).toString(16).padStart(2, '0')).join('');
    const sf = clamp(P.stubbleSoft ?? 0.5, 0, 1);
    o.push(`<g clip-path="url(#facec)"><path d="${R.d}" fill="${m}" opacity="${f(P.stubble * 0.55)}" filter="url(#${sf > 0.6 ? 'soft2' : 'soft'})" style="mix-blend-mode:multiply"/></g>`);
  }
  const goatee = (startY, pointed) => { const gw = hw * 0.62 * bw, drop = bl * 70 + 4, yb = G.chinY + drop; const pts = [[-gw, startY], [gw, startY], [gw * 1.05, G.chinY - 12], [gw * 0.5 * (1 - pointed * 0.6), yb - 4], [0, yb + pointed * drop * 0.4], [-gw * 0.5 * (1 - pointed * 0.6), yb - 4], [-gw * 1.05, G.chinY - 12]]; return { d: curve(pts, true, [0.4, 0.4, 1, 1, 1 - pointed, 1, 1]), bb: { w: gw, y1: yb } }; };
  let autoStache = '';
  if (st === 'full' || st === 'short boxed' || st === 'long wizard') { const R = region(P.beardCover, st === 'short boxed' ? 0.25 : st === 'long wizard' ? 2.2 : 1); o.push(fill(R.d, { w: G.jx * 0.8, y1: R.y1 }, R.yTop + 10)); }
  else if (st === 'goatee' || st === 'circle' || st === 'van dyke') { const g = goatee(st === 'van dyke' ? lipBot + 5 : lipBot + 1, st === 'van dyke' ? Math.max(0.7, P.beardPoint) : P.beardPoint); o.push(fill(g.d, g.bb, lipBot)); if (st === 'circle') { for (const s of [-1, 1]) o.push(`<path d="${poly([[s * (hw + 2), my - 6], [s * (hw + 8), my - 4], [s * (hw * 0.62 * bw + 2), lipBot + 6], [s * (hw * 0.62 * bw - 4), lipBot + 2]])}" fill="${col}" stroke="${lc}" stroke-width="${f(lw * 0.7)}" stroke-linejoin="round"/>`); autoStache = 'chevron'; } if (st === 'van dyke') autoStache = 'english'; }
  else if (st === 'soul patch') o.push(`<path d="${curve([[-5 * bw, lipBot + 1], [5 * bw, lipBot + 1], [0, lipBot + 10 + bl * 14]], true, [0.3, 0.3, 1 - P.beardPoint])}" fill="${col}" stroke="${lc}" stroke-width="${f(lw * 0.7)}"/>`);
  else if (st === 'chin strap') { const pts = right.filter(p => p[1] > G.ey + 10).map(p => [p[0] - 3, p[1] - 2]); const all = [...mirrorX(pts), ...pts.slice().reverse()]; o.push(`<path d="${ribbon(dense(all, false, null, 2), t => (2.5 + bw * 3 + bl * 4) * Math.min(1, t * 8 + 0.3, (1 - t) * 8 + 0.3))}" fill="${col}" stroke="${lc}" stroke-width="${f(lw * 0.6)}" stroke-linejoin="round"/>`); }
  else if (st === 'anchor') { const w = hw * 0.75 * bw, yb = G.chinY + bl * 40; o.push(`<path d="${curve([[-3, lipBot + 1], [3, lipBot + 1], [4, G.chinY - 18], [w, G.chinY - 14], [w * 0.6, yb - 2], [0, yb + P.beardPoint * 10], [-w * 0.6, yb - 2], [-w, G.chinY - 14], [-4, G.chinY - 18]], true, [0.3, 0.3, 0.3, 0.3, 1, 1 - P.beardPoint, 1, 0.3, 0.3])}" fill="${col}" stroke="${lc}" stroke-width="${f(lw)}" stroke-linejoin="round"/>`); autoStache = 'english'; }
  else if (st === 'mutton chops') for (const s of [-1, 1]) { const yT = lerp(G.ty + 30, G.ey, 1 - P.beardCover), x0 = G.edgeX(yT), pts = [[s * (x0 - 2), yT], [s * (G.edgeX(G.jy) + 3 * bl), G.jy + bl * 20], [s * (hw + 10), my + 6], [s * (hw + 12), my - 8], [s * (x0 - 16 * bw), G.ny - 6]]; o.push(`<path d="${curve(pts, true, [0.4, 1, 0.5, 0.5, 1])}" fill="${col}" stroke="${lc}" stroke-width="${f(lw)}" stroke-linejoin="round"/>`); }
  // moustache
  const m0 = o.length;
  const k = P.stache !== 'none' ? P.stache : autoStache;
  if (k) {
    const z = 0.6 + P.stacheSize * 0.8, ty = G.ny + 7, cu = P.stacheCurl, dr = P.stacheDroop * 6, gap = P.stacheGap * 5;
    let R;
    if (k === 'pencil') R = [[gap, my - 6], [hw * 0.5, my - 6.5], [hw * 0.95, my - 4 + dr * 0.5], [hw * 0.5, my - 3.6], [gap, my - 3.6]];
    else if (k === 'toothbrush') R = [[gap, ty], [hw * 0.32 * z, ty], [hw * 0.32 * z, my - 2], [gap, my - 2]];
    else if (k === 'handlebar') R = [[gap, ty], [hw * 0.6, ty + 2], [hw * 1.15, my - 1 + dr], [hw * (1.2 + 0.3 * z), my - (4 + 8 * cu) * z], [hw * (1.05 + 0.25 * z), my - (6 + 8 * cu) * z], [hw * 1.15, my - 4 + dr], [hw * 0.5, my - 1], [gap, my - 3]];
    else if (k === 'english') R = [[gap, ty + 2], [hw * 0.6, ty + 3], [hw * (1.2 + 0.4 * z), my - 4 - cu * 6 + dr], [hw * 0.6, my - 3], [gap, my - 3]];
    else if (k === 'imperial') R = [[gap, ty], [hw * 0.7, ty], [hw * (1.25 + 0.3 * z), ty - 8 - cu * 12], [hw * (1.4 + 0.3 * z), ty - 4 - cu * 8], [hw * 1.1, my - 2 + dr], [hw * 0.5, my - 1], [gap, my - 2]];
    else if (k === 'walrus') R = [[gap, ty - 1], [hw * 0.7, ty + 1], [hw * 1.2 * z, my + 4 + dr], [hw * 1.1 * z, my + 10 * z + dr], [hw * 0.6, my + 4], [gap, my + 2]];
    else if (k === 'horseshoe') R = [[gap, ty], [hw * 0.6, ty + 1], [hw * 1.05, my - 1], [hw * 1.12, G.chinY - 4 + dr], [hw * 0.92, G.chinY - 4 + dr], [hw * 0.85, my + 2], [hw * 0.5, my - 0.5], [gap, my - 1.5]];
    else if (k === 'fu manchu') R = [[gap, ty + 1], [hw * 0.6, ty + 3], [hw * 0.95, my], [hw * 1.0, G.chinY + 20 * z + dr * 3], [hw * 0.92, G.chinY + 20 * z + dr * 3], [hw * 0.82, my + 2], [hw * 0.4, my - 2], [gap, my - 3]];
    else if (k === 'natural') R = [[gap, ty + 1], [hw * 0.55, ty + 2], [hw * 0.95 * z, my - 1 + dr], [hw * 0.55, my - 1], [gap, my - 2]];
    else R = [[gap, ty], [hw * 0.6, ty + 1], [hw * 1.05 * z, my - 1 + dr], [hw * 0.95 * z, my + 2 + dr], [hw * 0.5, my - 0.5], [gap, my - 1.5]];
    const sides = gap > 0.5 ? [R, mirrorX(R)] : [[...R, ...mirrorX(R).reverse().slice(1, -1)]];
    for (const pts of sides) o.push(`<path d="${curve(pts, true, k === 'toothbrush' ? pts.map(() => 0.2) : null)}" fill="${col}" stroke="${lc}" stroke-width="${f(lw)}" stroke-linejoin="round"/>`);
    if (k !== 'pencil' && P.beardDensity > 0.03) { let s = ''; for (let i = 1; i < 8; i++) { const x = lerp(-hw, hw, i / 8); s += stroke([[x * 0.8, ty + 3], [x * 1.05, my - 3]], 0.2, 0.6, dk, 0.6); } o.push(s); }
  }
  const m1 = o.length;
  if (P.sideburns > 0.03 && P.hairStyle !== 'bald') for (const s of [-1, 1]) { const y0 = G.ty + 20, y1 = lerp(G.ty + 34, G.ny + 14, P.sideburns), pts = []; for (let q = 0; q <= 6; q++) { const y = lerp(y0, y1, q / 6); pts.push([s * (G.edgeX(y) - 4), y]); } o.push(`<path d="${ribbon(dense(pts, false, null, 6), t => 5.5 * (1 - t * 0.5) * Math.min(1, (1 - t) * 6 + 0.3))}" fill="${P.hairCol}" stroke="${lc}" stroke-width="${f(lw * 0.6)}" stroke-linejoin="round"/>`); }
  if (only === 'stache') return o.slice(m0, m1).join('');
  if (only === 'beard') return o.slice(0, m0).concat(o.slice(m1)).join('');
  return o.join('');
};
})(FCX);

}
