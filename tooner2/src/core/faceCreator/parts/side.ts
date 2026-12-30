// @ts-nocheck
// Face Creator engine - the head seen from the SIDE and from 3/4 BACK (owner 2026-12-30: "I need animation with 3d motion": a head with a front
// only looks at the camera while the body turns). The same face, from the same settings: the profile line (forehead, nose, lips, chin, jaw),
// the skull behind it, the hair style's cap, fringe, side lock and length, the beard / moustache / marks / glasses laid round the head from
// the front drawing, hats and horns. It looks to the RIGHT (the body mirrors it for the left). The eye, brow, mouth and ear are the front's
// own layers, put in place by core/composer.ts (sideSpots), so blinks, looks, expressions and lip-sync go on in every view.
import { warpFragFn } from "../ffdWarp";
export function install(FCX: any): void {
(function (X) {
'use strict';
const { lerp, clamp, f, P2, adj, mix, curve, dense, poly, ribbon, stroke, sstep } = X;
const NOSE = { dot: 0.05, line: 0.14, simple: 0.13, button: 0.03, blob: 0.04, triangle: 0.24, detailed: 0.21, 'flat shade': 0.17 };

/** the profile's points: `a` = half the face's width; the face looks right (x +) */
X.sideGeom = function (P, G) {
  const a = Math.max(G.cx, G.tx), S = { a }, top = G.top, H = G.chinY - top;
  const soft = clamp((P.eyeSize - 0.95) / 0.55, 0, 1);      // round cartoon heads: a flat, soft profile; natural ones: a deeper brow and chin
  S.fx = a * lerp(0.9, 0.84, soft); S.bx = -a * lerp(1.14, 1.08, soft);
  S.nose = a * (NOSE[P.noseStyle] ?? 0.15) * lerp(0.75, 1.15, clamp((P.noseL - 0.6) / 0.8, 0, 1)) * (0.7 + 0.3 * P.noseTip);
  const browY = G.ey - G.eh * 0.5 - 8, up = P.noseUp * 5, lipU = a * (0.015 + 0.03 * P.lipUp), lipL = a * (0.01 + 0.03 * P.lipLow), chin = a * (0.02 + 0.07 * clamp(P.jawSharp + P.chinL - 0.9, 0, 1));
  const fx = S.fx, ny = G.ny, my = G.my, cy = G.chinY;
  const front = [[a * 0.5, lerp(top, G.ty, 0.17)], [fx * 0.93, lerp(top, G.ty, 0.72)], [fx, lerp(G.ty, browY, 0.75)], [fx - a * lerp(0.075, 0.03, soft), G.ey + 1]];
  if (S.nose > a * 0.02) front.push([fx + S.nose * 0.55, lerp(G.ey, ny, 0.62)], [fx + S.nose, ny - 3 - up], [fx + S.nose * 0.72, ny + 3 - up * 0.3]);
  front.push([fx - a * 0.045, ny + 6], [fx - a * 0.035 + lipU, my - 5], [fx - a * 0.075, my], [fx - a * 0.05 + lipL, my + 6], [fx - a * 0.12, lerp(my, cy, 0.42)], [fx - a * 0.11 + chin, lerp(my, cy, 0.74)], [fx - a * 0.27, cy - 1]);
  const ft = front.map(() => 1), n = front.length; ft[n - 5] = 0.35; if (S.nose > a * 0.02) { const k = clamp(P.noseSharp + (P.noseStyle === 'triangle' ? 0.6 : 0), 0, 1); ft[5] = 1 - 0.75 * k; ft[6] = 0.7; }
  const jaw = [[a * 0.22, lerp(G.jy, cy, 0.8)], [-a * 0.16, lerp(G.jy, cy, 0.12)]], nape = [[-a * 0.4, lerp(ny, G.jy, 0.8)], [-a * 0.7, lerp(ny, G.jy, 0.35)]];
  const back = [[S.bx * 0.96, ny - H * 0.08], [S.bx, lerp(G.ty, G.ey, 0.1)], [-a * 0.78, lerp(top, G.ty, 0.3)]], crown = [-a * 0.12, top];
  S.pts = [crown, ...front, ...jaw, ...nape, ...back]; S.tens = [1, ...ft, 1, 1 - 0.6 * P.jawSharp, 0.6, 1, 1, 1, 1];
  S.path = curve(S.pts, true, S.tens); S.dense = dense(S.pts, true, S.tens, 10); S.crown = crown; S.back = back; S.nape = nape;
  const iJaw = 1 + front.length + 1, iNape = iJaw + 2; S.line = [...S.dense.slice(iNape * 10), ...S.dense.slice(0, iJaw * 10 + 4)];      // the outline: from the nape over the head and the face to the jaw's corner (the neck comes out between)
  // the front line at a height (below the chin: the chin's own)
  const fr = dense([crown, ...front], false, [1, ...ft], 12);
  S.frontX = y => { if (y >= cy - 6) return fx - a * 0.16; for (let i = 1; i < fr.length; i++) { const p = fr[i - 1], q = fr[i]; if ((p[1] - y) * (q[1] - y) <= 0 && p[1] !== q[1]) return lerp(p[0], q[0], (y - p[1]) / (q[1] - p[1])); } return 0; };
  S.flatX = y => Math.min(S.frontX(y), fx);      // the same without the nose
  S.earX = -a * 0.16;
  // a place on the front drawing (its LEFT half: the side we see) laid round the head
  S.wrap = (x, y) => { const F = S.flatX(y), e = Math.max(20, G.edgeX(clamp(y, G.ty, G.jy)) || a), u = -x / e; if (u < 0) return [F + Math.min(1.5, -u * 4), y]; return [F - (F - S.earX - a * 0.14) * Math.pow(u, 1.3), y]; };
  return S;
};
/** where the front's own layers go in the side view: centre x, width, turned a little; `clip` = cut by the face's edge */
X.sideSpots = function (P0) {
  const P = X.derive(P0), G = X.geom(P), S = X.sideGeom(P, G), a = S.a, ex = S.flatX(G.ey);
  const eyeX = ex - a * 0.13 - G.ew * 0.27, cover = X.HAIR_STY[P.hairStyle]?.side;
  return { a, G, S, eye: { x: eyeX, sx: 0.58 }, brow: { x: S.flatX(G.ey - G.eh) - a * 0.08 - G.ew * 0.33, sx: 0.66 }, mouth: { x: S.flatX(G.my) - a * 0.01, sx: 0.62 }, ear: { x: S.earX, sx: 1.25, hide: !!cover } };
};
// the neck under it, down into the body's own neck (`n` = [half its width, its top], in the face's units): from the nape and from under the jaw
const neckOf = (n, xb, yb, xf, yf, skin, w, c) => { if (!n) return ''; const [h, y1] = n, y = y1 + 10, d = `M${f(xb)} ${f(yb)}C${f(lerp(xb, -h, 0.7))} ${f(lerp(yb, y, 0.3))} ${f(-h)} ${f(lerp(yb, y, 0.55))} ${f(-h)} ${f(y)}`, e = `M${f(h)} ${f(y)}C${f(h)} ${f(lerp(yf, y, 0.6))} ${f(lerp(xf, h, 0.8))} ${f(lerp(yf, y, 0.4))} ${f(xf)} ${f(yf)}`;
  return `<path d="${d}L${e.slice(1)}L${f(xf)} ${f(yf - 40)}L${f(xb + 12)} ${f(yb - 40)}Z" fill="${skin}"/><path d="${d}${e}" fill="none" stroke="${c}" stroke-width="${f(w)}" stroke-linecap="butt"/>`; };
const outline = (pts, w, c, vary = 0) => `<path d="${ribbon(pts, t => w * 0.5 * (1 + vary * 0.4 * Math.sin(t * 5)) * Math.min(1, t * 14 + 0.25, (1 - t) * 14 + 0.25))}" fill="${c}"/>`;

/** the hair of the side (`b3` = seen from 3/4 back: the same shapes turned further) */
function sideHair(P, G, S, lc) {
  const st = X.HAIR_STY[P.hairStyle] || X.HAIR_STY.short, out = { behind: '', back: '', front: '', curtain: '' }; if (!st.cap || (X.hatCoversHair && X.hatCoversHair(P))) return out;
  const a = S.a, col = P.hairCol, dk = adj(col, -0.08, 0, 0.02), hl = adj(col, -0.32), lt = P.hairHi || adj(col, 0.15, 0, -0.02), LN = X.ln(P, 'hair', lc, 0.8 + P.outline * 1.8), lw = Math.max(0.001, LN.w), c = LN.c, cx2 = P.hairDetail;
  const vol = (st.vol + P.hairVol * 0.14 * (st.wide ? 2 : 1)) * (st.buzz ? 0.15 : 1), topB = (st.top || 0) * (0.6 + P.hairVol), wave = st.wavy ? Math.max(P.wave, 0.65) : P.wave, curly = st.curly || 0;
  const rec = clamp(P.hairline, 0, 1), hy = G.top + (G.ty - G.top) * lerp(0.4, 0.92, rec) - (st.fr === 'slick' ? 6 : 0), hx = S.flatX(hy), C = [-a * 0.1, G.ty + 20];
  const sh = (d, fill, w = lw) => `<path d="${d}" fill="${fill}" stroke="${c}" stroke-width="${f(w)}" stroke-linejoin="round"/>`;
  // the cap: over the head from the hairline to the nape
  let arc = dense([[hx + 1, hy], [a * 0.5, lerp(G.top, G.ty, 0.17)], S.crown, S.back[2], S.back[1], S.back[0], [-a * 0.84, lerp(G.ny, G.jy, 0.08)], [-a * 0.66, lerp(G.ny, G.jy, 0.34)]], false, null, 9).map(([x, y], i) => { const dx = x - C[0], dy = y - C[1], u = clamp(-dy / 150, 0, 1), k = 1 + (st.fr === 'up' || st.fr === 'pomp' ? 1 : lerp(0.3, 1, sstep(0, 11, i))) * (vol + 0.02) * (st.wide ? 1.15 : sstep(G.jy, G.ty, y) * 0.75 + 0.25) + topB * u * u * lerp(0.75, 1.15, clamp(0.5 + dx / a, 0, 1)) * lerp(0.2, 1, sstep(0, 11, i)); return [C[0] + dx * k, C[1] + dy * k - topB * 24 * u * u * lerp(0.2, 1, sstep(0, 11, i))]; });
  if (st.flat) { const fy = Math.min(...arc.map(p => p[1])) + 12; arc = arc.map(p => [p[0], Math.max(p[1], fy)]); }
  if (curly || wave > 0.5) arc = arc.map((p, i) => { const dx = p[0] - C[0], dy = p[1] - C[1], l = Math.hypot(dx, dy) || 1, b = Math.abs(Math.sin(i * (curly ? 0.55 : 0.3))) * (curly ? 6 + vol * 10 : 2.5) * (0.4 + wave); return [p[0] + dx / l * b, p[1] + dy / l * b]; });
  if (st.spikes) arc = arc.map((p, i) => { const t = i / (arc.length - 1); if (t < 0.08) return p; const k = Math.abs(((i * 0.26) % 2) - 1), dx = p[0] - C[0], dy = p[1] - C[1], l = Math.hypot(dx, dy) || 1, q = (1 - k) * (12 + P.hairVol * 16); return [p[0] + dx / l * q - q * 0.35, p[1] + dy / l * q]; });
  const eY = G.ey - 8, earF = S.earX + a * 0.16, inner = [[S.earX - a * 0.2, lerp(G.ny, G.jy, 0.1)], [S.earX - a * 0.17, eY + 4], [S.earX + a * 0.02, eY - 6], [earF + a * 0.02, eY + 8], [earF + a * 0.04, lerp(eY, G.ny, 0.7)], [earF + a * 0.13, lerp(eY, G.ny, 0.6)], [earF + a * 0.17, eY - 8], [a * 0.36, G.ty + 4], [lerp(a * 0.4, hx, 0.45), lerp(G.ty, hy, 0.6)]];
  const it = [1, 1, 1, 0.6, 0.3, 0.3, 0.6, 0.6, 1], capD = 'M' + arc.map(P2).join('L') + 'L' + curve(inner, false, it).slice(1) + 'Z', buzz = mix(P.skin, col, 0.5), shOn = P.shade !== 'none';
  const front = [`<clipPath id="scap"><path d="${capD}"/></clipPath>`, `<path d="${capD}" fill="${st.buzz || st.under ? buzz : col}"/>`];
  if (shOn && !st.buzz && !st.under) front.push(`<g clip-path="url(#scap)"><path d="${capD}" fill="${dk}" transform="translate(0,${f(-P.lightY * 10 + 6)})"/><path d="${capD}" fill="${col}" transform="translate(${f(P.lightX * 6)},${f(P.lightY * 6 - 8)})"/></g>`);
  if (st.under) { const t = arc.filter(p => p[1] < G.ty + 2), yb = G.ty + 4; front.push(sh(curve([...t.filter((_, i) => i % 3 === 0), [t[t.length - 1][0] * 0.86, yb + 4], [-a * 0.2, yb - 2], [hx * 0.6, yb - 8]], true), col)); }
  if (cx2 > 0.05 && !st.buzz) { let s = ''; const N = 7 + Math.round(cx2 * 7), kn = st.pony || st.bun ? [S.bx * 0.86, lerp(G.top, G.ty, 0.5)] : null; for (let i = 0; i < N; i++) { const u = (i + 0.5) / N; if (kn) { const r0 = [lerp(hx, -a * 0.5, u), lerp(hy + 6, G.ny - 4, Math.pow(u, 1.5))]; s += stroke([r0, [lerp(r0[0], kn[0], 0.5), lerp(r0[1], kn[1], 0.5) - 6], kn], 0.9, 0.3, hl, cx2 * 0.55, 0.2, 0.3); } else { const p0 = [S.crown[0] - a * 0.1, G.top + 6], e = [lerp(hx - 6, S.bx * 0.9, u), lerp(hy + 6, G.ny - 10, Math.pow(Math.sin(Math.min(1, u * 1.15) * Math.PI / 2), 1.6))]; s += stroke([[lerp(p0[0], e[0], 0.35), lerp(p0[1], e[1], 0.2)], [lerp(p0[0], e[0], 0.85), lerp(p0[1], e[1], 0.55)], e], 0.2, 0.9, hl, cx2 * 0.55, 0.3, 0.3); } } front.push(`<g clip-path="url(#scap)">${s}</g>`); }
  front.push(`<path d="${'M' + [...arc, inner[0]].map(P2).join('L')}" fill="none" stroke="${c}" stroke-width="${f(lw)}" stroke-linejoin="round" stroke-linecap="round"/>`);
  if (!st.buzz) front.push(stroke(dense(inner, false, it, 8), lw * 0.4, lw * 0.4, c, 0.85, 0.04, 0.04));
  // fringe: locks from the parting down over the forehead (the side we see)
  const bl = clamp(P.bangs, 0, 1), bY = lerp(hy + 8, G.ey + 4, bl), lk = (pts, w, fill = col) => sh(ribbon(dense(pts, false, null, 12), t => w * Math.pow(1 - t, 0.75) * Math.min(1, t * 5 + 0.45)), fill, lw * 0.8);
  const drape = (deep, n, lean) => { const x0 = a * 0.3, x1 = arc[1][0], P0 = [[x0 - a * 0.1, G.ty - 16]], T = [1]; for (let i = 0; i < n; i++) { const u0 = i / n, u1 = (i + 1) / n, um = (u0 + u1) / 2, tipY = lerp(hy, deep, 0.75 + 0.25 * um), tx = Math.min(lerp(x0, x1, um + lean), S.flatX(tipY) + 5); P0.push([lerp(x0, x1, u0 + 0.05), lerp(hy, tipY, 0.8)], [tx, tipY]); T.push(1, 0); P0.push([lerp(x0, x1, u1 - 0.02), lerp(hy, tipY, i === n - 1 ? 0.35 : 0.72)]); T.push(i === n - 1 ? 1 : 0.3); } P0.push([x1 - a * 0.04, hy - 6], [a * 0.52, lerp(G.top, hy, 0.5) - topB * 30], [a * 0.16, lerp(G.top, hy, 0.5)]); T.push(1, 1, 1);
    const d = curve(P0, true, T), m = P0.length - 3; let s = `<path d="${d}" fill="${col}"/><path d="${X.dSegs(X.crSegs(P0, true, T).slice(0, m), false)}" fill="none" stroke="${c}" stroke-width="${f(lw)}" stroke-linejoin="round"/>`; if (shOn) s = `<g clip-path="url(#facec)"><path d="${d}" fill="${adj(P.skin, -0.14, -10, 0.06)}" opacity="0.7" transform="translate(0,6)"/></g>` + s; return s; };
  if ((st.fr === 'locks' || st.fr === 'swept') && bl > 0.04) front.push(drape(bY, st.fr === 'swept' ? 2 : 3, st.fr === 'swept' ? -0.1 : 0.1));
  if (st.fr === 'emo') front.push(drape(G.ey + 10 + bl * 16, 2, 0.12));
  if (st.fr === 'blunt') { const yb = lerp(hy + 14, G.ey - 2, Math.max(bl, 0.3)), x1 = S.flatX(yb) + 4, pts = [[a * 0.2, G.ty - 16], [a * 0.3, yb], [x1, yb], [hx + 4, hy - 4], [a * 0.4, lerp(G.top, hy, 0.5)]], T = [1, 0.1, 0.1, 1, 1]; front.push(`<path d="${curve(pts, true, T)}" fill="${col}"/><path d="${X.dSegs(X.crSegs(pts, true, T).slice(0, 3), false)}" fill="none" stroke="${c}" stroke-width="${f(lw)}"/>`); }
  if (st.fr === 'spiky' && bl > 0.04) for (let i = 0; i < 3; i++) { const x = lerp(a * 0.42, hx - 4, i / 2), ty = lerp(hy + 6, bY, 0.8); front.push(lk([[x - a * 0.1, hy - 16], [x + 2, hy + 2], [Math.min(x + a * 0.14, S.flatX(ty) + 7), ty]], 13 + P.hairVol * 6)); }
  if (st.fr === 'up' || st.fr === 'pomp') { const h = (st.fr === 'pomp' ? 34 : 26) + topB * 70, d = curve([[a * 0.34, hy - 4], [a * 0.3, G.top - h * 0.45], [a * 0.72, G.top - h * 0.55 + 6], [hx + a * (st.fr === 'pomp' ? 0.2 : 0.1), hy - h * 0.62], [hx + 3, hy + 3]], true, [0.6, 1, 1, 1, 0.5]); front.push(sh(d, col), stroke([[a * 0.4, hy - 8], [a * 0.5, G.top - h * 0.2], [hx, hy - h * 0.5]], 0.4, 1.4, hl, 0.6, 0.2, 0.3)); }
  if (st.fr === 'curls') { const s = []; for (let i = 0; i < 4; i++) { const u = i / 3, x = lerp(a * 0.34, hx, u), y = lerp(G.ty - 2, hy + 3, u); s.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(10 + P.hairVol * 6)}" fill="${col}" stroke="${c}" stroke-width="${f(lw)}"/>`); } front.push(`<g>${s.join('')}</g>`, `<path d="${curve([[a * 0.24, G.ty - 20], [a * 0.34, G.ty - 8], [hx - 5, hy - 2], [a * 0.5, lerp(G.top, hy, 0.4)]], true)}" fill="${col}"/>`); }
  // length behind: over the nape and the back
  const len = lerp(G.ny, G.chinY + 250, clamp((st.back || 0) * 0.35 + P.hairLen * 0.5 - 0.15, 0, 1)), k = 1 + vol * 0.8, bx = S.bx * k - (curly ? 10 : 0);
  if (st.back) {
    let pts, d; if (st.wide) { const cy0 = (G.top - vol * 60 + len) / 2, ry = (len - (G.top - vol * 70)) / 2, rx = a * (1.12 + vol * 0.9); pts = []; for (let i = 0; i < 40; i++) { const t = i / 40 * Math.PI * 2; pts.push([-a * 0.22 + Math.cos(t) * rx, cy0 + Math.sin(t) * ry]); } }
    else { const my = lerp(G.ey, len, 0.5), xe = st.curlIn ? bx * 0.62 : bx * (st.straight ? 0.98 : 0.92 + 0.12 * wave); pts = [[a * 0.1, G.ty - 10], [-a * 0.3, G.top + 10], [bx * 0.86, lerp(G.top, G.ty, 0.5)], [bx * 1.03, G.ey], [bx * 1.03 - wave * 6, my], [xe, len - 14], [lerp(xe, -a * 0.2, 0.35), len + 4], [lerp(xe, -a * 0.2, 0.75), len - 4], [-a * 0.06, len - (st.curlIn ? 6 : 22)], [-a * 0.02, my], [a * 0.06, G.ey]]; }
    if (curly) { const dd = dense(pts, true, null, 6), amp = 9 + wave * 7; d = poly(dd.map((p, i) => { const q = dd[(i + 1) % dd.length], tx = q[0] - p[0], ty = q[1] - p[1], l = Math.hypot(tx, ty) || 1, b = Math.abs(Math.sin(i * 0.42)) * amp * (st.wide ? 1 : -1); return [p[0] + ty / l * b, p[1] - tx / l * b]; })); } else d = curve(pts, true);
    out.back = sh(d, dk) + (cx2 > 0.05 && !st.wide ? [0.25, 0.5, 0.75].map(u => stroke([[lerp(-a * 0.2, bx, u), G.ny - 20], [lerp(-a * 0.15, bx * 1.02, u), lerp(G.ny, len, 0.5)], [lerp(-a * 0.18, bx * 0.9, u), len - 14]], 0.3, 1, hl, cx2 * 0.5, 0.3, 0.3)).join('') : '');
    if (st.wide) { out.behind = out.back; out.back = ''; }      // (a round mass all about: behind the face)
    if (st.puffs) { const R = 22 + P.hairVol * 14; out.back += `<circle cx="${f(bx * 0.75)}" cy="${f(len - 6)}" r="${f(R)}" fill="${col}" stroke="${c}" stroke-width="${f(lw)}"/>`; }
  }
  if (st.side && !st.wide) {      // the hair beside the face: over the ear, from the temple down
    const e = Math.min(len, st.curlIn ? len : len - 12), w = wave * 5, x1 = a * 0.34, my = lerp(G.ty, e, 0.55), pts = [[a * 0.36, G.ty - 14], [x1 + 2, G.ey - 6], [x1 - 4 + w, my], [st.curlIn ? a * 0.36 : a * 0.1, e], [-a * 0.2, e - (st.curlIn ? -2 : 16)], [-a * 0.34 - w, my], [-a * 0.42, G.ey - 10], [-a * 0.2, G.ty - 24]], T = [1, 1, 1, st.straight ? 0.2 : 0.5, 0.6, 1, 1, 1];
    const d = curve(pts, true, T); out.curtain = `<path d="${d}" fill="${col}"/><path d="${X.dSegs(X.crSegs(pts, true, T).slice(0, 5), false)}" fill="none" stroke="${c}" stroke-width="${f(lw)}" stroke-linejoin="round"/>` + (cx2 > 0.05 ? [0.3, 0.6].map(u => stroke([[lerp(a * 0.24, -a * 0.3, u), G.ty - 6], [lerp(a * 0.24, -a * 0.3, u) + w, my], [lerp(a * 0.12, -a * 0.2, u), e - 16]], 0.3, 1, hl, cx2 * 0.5, 0.3, 0.3)).join('') : '');
  }
  const ball = (x, y, r) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${col}" stroke="${c}" stroke-width="${f(lw)}"/>` + stroke([[x - r * 0.6, y + r * 0.3], [x - r * 0.5, y - r * 0.4], [x + r * 0.2, y - r * 0.6], [x + r * 0.6, y]], 0.4, 1.4, hl, 0.6, 0.2, 0.2), tie = (x, y, r) => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(r)}" ry="${f(r * 0.6)}" fill="${P.tieCol}" stroke="${c}" stroke-width="${f(lw * 0.6)}"/>`;
  if (st.bun) { const r = (28 + P.hairVol * 20) * st.bun; out.behind += ball(S.bx * 0.8, G.top + (st.bun < 1 ? 20 : 4) - r * 0.2, r); }
  if (st.buns2) { const r = 22 + P.hairVol * 14; front.push(ball(-a * 0.42, G.top + 6, r)); }
  if (st.pony) { const e = lerp(G.chinY - 20, G.chinY + 160, P.hairLen), w = 24 + P.hairVol * 18, x = S.bx * 0.98, y = lerp(G.top, G.ty, 0.62); out.behind += lk([[x + 14, y], [x - 34, y + 20], [x - 40 - wave * 10, lerp(y, e, 0.5)], [x - 14, e]], w, dk) + tie(x - 4, y + 4, 10); }
  if (st.tails) { const x = -a * 0.36, y = G.ny - 10, e = lerp(G.chinY, G.chinY + 170, P.hairLen), w = 18 + P.hairVol * 14; out.curtain += lk([[x, y], [x - 16 - wave * 8, lerp(y, e, 0.45)], [x - 4, e]], w) + tie(x, y + 2, 9); }
  if (st.braid) { const x = -a * 0.28, y = G.ny - 6, e = lerp(G.chinY + 20, G.chinY + 180, P.hairLen), w = 13 + P.hairVol * 6; let s = ''; for (let i = 0; i < 7; i++) { const t = i / 6, yy = lerp(y, e, t); s += `<ellipse cx="${f(x + t * 14 + (i % 2 ? -2 : 2))}" cy="${f(yy)}" rx="${f(w * (1 - t * 0.35))}" ry="${f((e - y) / 7 * 0.75)}" fill="${col}" stroke="${c}" stroke-width="${f(lw * 0.8)}" transform="rotate(${i % 2 ? 18 : -18} ${f(x + t * 14)} ${f(yy)})"/>`; } out.curtain += s + tie(x + 14, e, 7); }
  out.front = front.join(''); return out;
}

/** the head from the side: the same layer names as the front (without the eye, brow, mouth, ear: core/composer.ts puts the front's own there) */
X.renderSide = function (P0, opt = {}) {
  const P = X.derive(P0), G = X.geom(P), S = X.sideGeom(P, G), lc = X.lineColour(P), o = [], LY = (n, s) => { if (s) o.push(`<g data-layer="${n}">${s}</g>`); };
  const shOn = P.shade !== 'none', sh = X.shadeColour(P), soft = P.shade === 'soft', lw = 0.4 + P.outline * 2.6, FL = X.ln(P, 'face', lc, lw); X.FFD_FIX = {}; X.FFD_BOX = {};
  Object.assign(G, { lc, sh, side: 1, lw }); const wrap = s => (s ? warpFragFn(s, S.wrap) : ''), H = sideHair(P, G, S, lc), fold = { ...P, ffd: undefined };
  o.push(`<defs><filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3.2"/></filter><filter id="soft2" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6"/></filter><clipPath id="facec"><path d="${S.path}"/></clipPath></defs>`);
  // the skin
  let s = neckOf(opt.neck, -S.a * 0.52, lerp(G.ny, G.jy, 0.35), S.a * 0.1, lerp(G.jy, G.chinY, 0.6), P.skin, opt.neckW ?? lw, opt.neckCol ?? lc) + `<path d="${S.path}" fill="${shOn ? sh : P.skin}"/>`;
  if (shOn) { const d = 5 + 10 * P.shadeStr; s += `<g clip-path="url(#facec)"><path d="${S.path}" fill="${P.skin}" transform="translate(${f(d * 0.7)},${f(-d * 0.8)})"${soft ? ' filter="url(#soft)"' : ''}/></g>`; }
  if (P.blush > 0.02) s += `<g clip-path="url(#facec)"><ellipse cx="${f(S.fx - S.a * 0.42)}" cy="${f(G.ey + G.eh * 0.5 + 16)}" rx="${f(G.ew * 0.36 + 3)}" ry="${f(8 + G.ew * 0.08)}" fill="${P.blushCol}" opacity="${f(P.blush * 0.45)}" filter="url(#soft2)"/></g>`;
  if (P.skG === 'linear' || P.skG === 'radial') s += X.skinFill(P, { ...G, facePath: S.path });
  s += X.fxSkin ? `<g clip-path="url(#facec)">${wrap(X.fxSkin(fold, G, lc))}</g>` : '';
  if (P.outline > 0.01 && FL.k > 0.01) s += outline(S.line, FL.w, FL.c, P.lineVar);
  if (P.jawSharp > 0.3 || P.detail > 0.5) s += stroke([[-S.a * 0.2, lerp(G.ny, G.jy, 0.4)], [-S.a * 0.1, G.jy], [S.a * 0.1, lerp(G.jy, G.chinY, 0.45)]], 0.3, 0.9, lc, 0.45, 0.3, 0.4);
  LY('Hair back', H.behind); LY('Face', s); LY('Hair fall', H.back);
  LY('Marks', X.accMarks ? wrap(X.accMarks(fold, G, lc)) : '');
  // the nose: its wing and nostril; a round nose keeps its own shape and colour
  { const nw = Math.max(6, S.nose), nl = (0.5 + P.noseLine * 1.4) * (0.6 + P.outline * 0.8), nx = S.fx, ny = G.ny, nc = P.noseCol || adj(P.skin, -0.06, -6, 0.06), st = P.noseStyle, tw = 8 * P.noseTip; let q = '';
    if (st === 'button' || st === 'blob') { const r = st === 'blob' ? Math.max(tw * 1.25, 15 * P.noseW * 0.8) : tw * 1.15; q = `<ellipse cx="${f(nx + r * 0.45)}" cy="${f(ny - r * 0.35 - P.noseUp * 5)}" rx="${f(r * 1.05)}" ry="${f(r * 0.9)}" fill="${nc}" stroke="${lc}" stroke-width="${f(nl)}"/>` + (P.noseShine > 0.02 ? `<ellipse cx="${f(nx + r * 0.6)}" cy="${f(ny - r * 0.8 - P.noseUp * 5)}" rx="${f(r * 0.3)}" ry="${f(r * 0.2)}" fill="#fff" opacity="${f(0.55 * P.noseShine)}"/>` : ''); }
    else if (st === 'dot') q = '';
    else { const w = S.a * 0.07 * P.noseW; q = stroke([[nx + nw * 0.1 - w * 0.4, ny - 11], [nx - w * 0.9, ny - 4], [nx - w * 0.6, ny + 3], [nx + nw * 0.15, ny + 2]], 0.2, nl * 0.9, lc, st === 'line' ? 0.55 : 0.9, 0.3, 0.2); if (P.nostril > 0.03 && (st === 'detailed' || st === 'flat shade')) q += `<ellipse cx="${f(nx + nw * 0.32)}" cy="${f(ny + 1)}" rx="${f(nw * 0.18)}" ry="1.7" fill="${adj(P.skin, -0.45, -10)}" opacity="${f(clamp(P.nostril, 0, 1))}" transform="rotate(-12 ${f(nx + nw * 0.32)} ${f(ny + 1)})"/>`; }
    LY('Nose', q); }
  const art = X.artMode(P, 'fhair') === 'replace'; if (!art && X.facialHair) { LY('Beard', wrap(X.facialHair(fold, G, lc, 'beard'))); LY('Moustache', wrap(X.facialHair(fold, G, lc, 'stache'))); }
  LY('Hair front', H.front); LY('Hair strands', H.curtain);
  // glasses: the lens we see and its arm to the ear; hats and horns: the front's, a little deeper
  if (P.glasses && P.glasses !== 'none') { const gy = G.ey, r = Math.max(G.ew * 0.62, 20) * (P.glassesSize || 1), x = S.flatX(gy) - S.a * 0.02 - r * 0.4, sun = P.glasses === 'sun', c = P.glassesCol; const lens = P.glasses === 'square' ? `<rect x="${f(x - r * 0.48)}" y="${f(gy - r * 0.72)}" width="${f(r * 0.96)}" height="${f(r * 1.44)}" rx="4"` : `<ellipse cx="${f(x)}" cy="${f(gy)}" rx="${f(r * 0.5)}" ry="${f(r * 0.88)}"`;
    LY('Glasses', `${lens} fill="${sun ? '#141418' : '#bfe0f0'}" fill-opacity="${f(sun ? 0.85 : 0.12 + P.lensTint * 0.6)}" stroke="${c}" stroke-width="2.4"/><path d="M${f(x - r * 0.48)} ${f(gy - 4)}L${f(S.earX + S.a * 0.06)} ${f(gy - 6)}" stroke="${c}" stroke-width="2.4" fill="none"/>`); }
  if (P.hat && P.hat !== 'none' && X.accFront) { let hs = X.accFront({ ...fold, glasses: 'none' }, G, lc); if (P.hat === 'headscarf') hs = wrap(hs); if (P.hat === 'cap') { const W = G.tx * (1.14 + P.hairVol * 0.12) * P.hatSize, base = G.ty - 10 - P.hatY * 18 - P.hairVol * 6, top = G.top - 16 - P.hairVol * 14, hc = P.hatCol; hs = `<path d="${curve([[-W * 1.1, base + 6], [-W * 1.08, lerp(top, base, 0.5)], [-W * 0.2, top], [W * 0.62, lerp(top, base, 0.34)], [W * 0.84, base - 2]], true, [0.2, 1, 1, 1, 0.2])}" fill="${hc}" stroke="${lc}" stroke-width="${f(lw)}"/><path d="${curve([[W * 0.5, base - 10], [W * 0.95, base - 12], [W * 1.55, base + 6], [W * 1.5, base + 12], [W * 0.9, base + 1], [W * 0.5, base + 1]], true, [0.3, 1, 0.6, 0.6, 1, 0.3])}" fill="${P.hatCol2}" stroke="${lc}" stroke-width="${f(lw)}"/>`; } o.push(`<g data-layer="Hat" transform="translate(${f(-S.a * (P.hat === 'cap' ? 0.02 : 0.12))},0) scale(${P.hat === 'cap' || P.hat === 'headscarf' ? 1 : 1.04},1)">${hs}</g>`); }
  if (P.horns && P.horns !== 'none' && X.fxFront) o.push(`<g data-layer="Horns" transform="translate(${f(S.a * 0.12)},0) scale(0.55,1)">${X.fxFront({ ...X.defaults(), horns: P.horns, hornSize: P.hornSize, hornCol: P.hornCol, kind: 'creature', lineCol: P.lineCol }, G, lc)}</g>`);
  return wrapSVG(o.join(''), opt, G, P);
};

/** the head from 3/4 back (looking away to the right): the back of the skull, the edge of the cheek, the ear's back, the hair over it */
X.renderBack34 = function (P0, opt = {}) {
  const P = X.derive(P0), G = X.geom(P), S = X.sideGeom(P, G), a = S.a, lc = X.lineColour(P), o = [], LY = (n, s) => { if (s) o.push(`<g data-layer="${n}">${s}</g>`); }, shOn = P.shade !== 'none', sh = X.shadeColour(P), lw = 0.4 + P.outline * 2.6, FL = X.ln(P, 'face', lc, lw); X.FFD_FIX = {}; X.FFD_BOX = {};
  const st = X.HAIR_STY[P.hairStyle] || X.HAIR_STY.short, hatOn = X.hatCoversHair && X.hatCoversHair(P), H = G.chinY - G.top, top = G.top, fold = { ...P, ffd: undefined };
  const pts = [[-a * 0.02, top], [a * 0.62, lerp(top, G.ty, 0.28)], [a * 0.9, G.ty + 6], [a * 0.86, G.ey], [a * 0.94, lerp(G.ey, G.ny, 0.7)], [a * 0.86, G.my], [a * 0.6, G.chinY - H * 0.05], [a * 0.3, lerp(G.jy, G.chinY, 0.3)], [-a * 0.42, lerp(G.ny, G.jy, 0.8)], [-a * 0.8, G.ny], [-a * 1.08, lerp(G.ty, G.ey, 0.2)], [-a * 0.78, lerp(top, G.ty, 0.28)]], T = pts.map(() => 1), skull = curve(pts, true, T), D = dense(pts, true, T, 10);
  o.push(`<defs><filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3.2"/></filter><clipPath id="facec"><path d="${skull}"/></clipPath></defs>`);
  let s = neckOf(opt.neck, -a * 0.52, lerp(G.ny, G.jy, 0.4), a * 0.4, lerp(G.jy, G.chinY, 0.45), P.skin, opt.neckW ?? lw, opt.neckCol ?? lc) + `<path d="${skull}" fill="${shOn ? sh : P.skin}"/>`; if (shOn) s += `<g clip-path="url(#facec)"><path d="${skull}" fill="${P.skin}" transform="translate(${f(P.lightX * 7)},-8)"/></g>`;
  if (P.outline > 0.01 && FL.k > 0.01) s += outline([...D.slice(85), ...D.slice(0, 74)], FL.w, FL.c, P.lineVar); LY('Face', s);
  if (st.cap && !hatOn) {
    const col = P.hairCol, dk = adj(col, -0.08, 0, 0.02), hl = adj(col, -0.32), LN = X.ln(P, 'hair', lc, 0.8 + P.outline * 1.8), w = Math.max(0.001, LN.w), c = LN.c, vol = (st.vol + P.hairVol * 0.14 * (st.wide ? 2 : 1)) * (st.buzz ? 0.15 : 1), topB = (st.top || 0) * (0.6 + P.hairVol), wave = st.wavy ? Math.max(P.wave, 0.65) : P.wave, curly = st.curly || 0, C = [0, G.ty + 20];
    const len = st.back ? lerp(G.ny, G.chinY + 250, clamp(st.back * 0.35 + P.hairLen * 0.5 - 0.15, 0, 1)) : 0, nape = lerp(G.ny, G.jy, 0.55), k = 1 + vol + 0.02;
    let arc = dense([[a * 0.84, G.ty + 4], [a * 0.62, lerp(top, G.ty, 0.28)], [-a * 0.02, top], [-a * 0.78, lerp(top, G.ty, 0.28)], [-a * 1.08, lerp(G.ty, G.ey, 0.2)], [-a * 0.96, G.ny - 6], [-a * 0.72, nape]], false, null, 9).map(([x, y]) => { const dx = x - C[0], dy = y - C[1], u = clamp(-dy / 150, 0, 1), q = 1 + (k - 1) * (st.wide ? 1.15 : sstep(G.jy, G.ty, y) * 0.75 + 0.25) + topB * u * u; return [C[0] + dx * q, C[1] + dy * q - topB * 24 * u * u]; });
    if (st.flat) { const fy = Math.min(...arc.map(p => p[1])) + 12; arc = arc.map(p => [p[0], Math.max(p[1], fy)]); }
    if (curly || wave > 0.5) arc = arc.map((p, i) => { const dx = p[0] - C[0], dy = p[1] - C[1], l = Math.hypot(dx, dy) || 1, b = Math.abs(Math.sin(i * (curly ? 0.55 : 0.3))) * (curly ? 6 + vol * 10 : 2.5) * (0.4 + wave); return [p[0] + dx / l * b, p[1] + dy / l * b]; });
    if (st.spikes) arc = arc.map((p, i) => { const t = Math.abs(((i * 0.26) % 2) - 1), dx = p[0] - C[0], dy = p[1] - C[1], l = Math.hypot(dx, dy) || 1, q = (1 - t) * (12 + P.hairVol * 16); return [p[0] + dx / l * q, p[1] + dy / l * q]; });
    const under = st.side ? [[-a * 0.3, nape + 6], [a * 0.3, nape], [a * 0.62, G.ny], [a * 0.74, G.ey - 6]] : [[-a * 0.3, nape + 8], [a * 0.12, nape - 2], [a * 0.3, G.ny - 8], [a * 0.36, G.ey - 8], [a * 0.52, G.ey - 18], [a * 0.66, G.ey - 4], [a * 0.72, G.ey - 16]];
    const d = 'M' + arc.map(P2).join('L') + 'L' + curve(under, false).slice(1) + 'Z', fill = st.buzz || st.under ? mix(P.skin, col, 0.5) : col, edge = st.back ? `<path d="${'M' + arc.map(P2).join('L')}" fill="none" stroke="${c}" stroke-width="${f(w)}" stroke-linejoin="round" stroke-linecap="round"/>` : `<path d="${d}" fill="none" stroke="${c}" stroke-width="${f(w)}" stroke-linejoin="round"/>`;
    let h = `<clipPath id="bcap"><path d="${d}"/></clipPath><path d="${d}" fill="${fill}"/>`;
    if (shOn && !st.buzz && !st.back) h += `<g clip-path="url(#bcap)"><path d="${d}" fill="${dk}" transform="translate(${f(-P.lightX * 10)},10)" opacity="0.8"/><path d="${d}" fill="${fill}" transform="translate(${f(P.lightX * 6)},-9)"/></g>`; h += edge;
    if (!st.buzz && !st.back) h += `<g clip-path="url(#bcap)">${[-0.75, -0.4, -0.05, 0.3].map(u => stroke([[u * a * 0.35 - a * 0.1, top + 18], [u * a, lerp(top, G.ny, 0.45)], [u * a * 0.9, nape - 6]], 0.4, 1.3, hl, 0.25 + P.hairDetail * 0.4, 0.3, 0.3)).join('')}</g>`;
    if (st.under) { const t = arc.filter(p => p[1] < G.ty + 2), yb = G.ty + 6; h += `<path d="${curve([...t.filter((_, i) => i % 3 === 0), [t[t.length - 1][0] * 0.9, yb], [-a * 0.1, yb + 6], [a * 0.7, yb - 4]], true)}" fill="${col}" stroke="${c}" stroke-width="${f(w)}" stroke-linejoin="round"/>`; }
    LY('Hair front', h);
    if (st.back) { const bx = a * (1.06 + vol * 0.9), my = lerp(G.ey, len, 0.5), xe = st.curlIn ? 0.72 : st.straight ? 0.98 : 0.92 + 0.12 * wave; let q; if (st.wide) { q = []; const cy0 = (top - vol * 60 + len) / 2, ry = (len - (top - vol * 70)) / 2; for (let i = 0; i < 40; i++) { const t = i / 40 * Math.PI * 2; q.push([-a * 0.05 + Math.cos(t) * bx * 1.08, cy0 + Math.sin(t) * ry]); } } else q = [[a * 0.1, top + 14], [-bx * 0.8, lerp(top, G.ty, 0.6)], [-bx * 1.02, G.ey], [-bx * 1.02 - wave * 6, my], [-bx * xe, len - 14], [-bx * 0.4, len + 5], [0, len - 5], [a * 0.4, len + 3], [a * 0.68 * xe, len - 14], [a * 0.72, my], [a * 0.72, G.ey], [a * 0.6, G.ty - 10]];
      let bd; if (curly) { const dd = dense(q, true, null, 6), amp = 9 + wave * 7; bd = poly(dd.map((p, i) => { const n = dd[(i + 1) % dd.length], tx = n[0] - p[0], ty = n[1] - p[1], l = Math.hypot(tx, ty) || 1, b = Math.abs(Math.sin(i * 0.42)) * amp * (st.wide ? 1 : -1); return [p[0] + ty / l * b, p[1] - tx / l * b]; })); } else bd = curve(q, true);
      LY('Hair strands', `<path d="${bd}" fill="${col}" stroke="${c}" stroke-width="${f(w)}" stroke-linejoin="round"/>` + [-0.7, -0.35, 0, 0.35].map(u => stroke([[u * a * 0.5 - a * 0.08, top + 26], [u * a, lerp(top, len, 0.45)], [u * a * 0.92 - a * 0.05, len - 16]], 0.4, 1.4, hl, 0.25 + P.hairDetail * 0.4, 0.3, 0.3)).join('')); }
    const ball = (x, y, r) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${col}" stroke="${c}" stroke-width="${f(w)}"/>` + stroke([[x - r * 0.6, y + r * 0.3], [x - r * 0.5, y - r * 0.4], [x + r * 0.2, y - r * 0.6], [x + r * 0.6, y]], 0.4, 1.4, hl, 0.6, 0.2, 0.2), lk = (p, q) => `<path d="${ribbon(dense(p, false, null, 12), t => q * Math.pow(1 - t, 0.75) * Math.min(1, t * 5 + 0.45))}" fill="${col}" stroke="${c}" stroke-width="${f(w * 0.8)}" stroke-linejoin="round"/>`, tie = (x, y, r) => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(r)}" ry="${f(r * 0.6)}" fill="${P.tieCol}" stroke="${c}" stroke-width="${f(w * 0.6)}"/>`; let e = '';
    if (st.bun) { const r = (28 + P.hairVol * 20) * st.bun; e += ball(-a * 0.5, top + (st.bun < 1 ? 26 : 10), r); }
    if (st.buns2) { const r = 22 + P.hairVol * 14; e += ball(-a * 0.62, top + 10, r) + ball(a * 0.42, top + 8, r); }
    if (st.pony) { const y = lerp(top, G.ty, 0.62), x = -a * 0.5, en = lerp(G.chinY - 20, G.chinY + 160, P.hairLen); e += lk([[x, y], [x - 14, y + 26], [x - 18 - wave * 10, lerp(y, en, 0.5)], [x - 4, en]], 26 + P.hairVol * 18) + tie(x, y + 2, 12); }
    if (st.tails || st.braid) { const y = G.ny - 8, en = lerp(G.chinY, G.chinY + 170, P.hairLen); for (const x of st.braid ? [a * 0.3] : [-a * 0.86, a * 0.34]) e += lk([[x, y], [x + (x < 0 ? -12 : 8), lerp(y, en, 0.45)], [x, en]], 18 + P.hairVol * 14) + tie(x, y + 2, 9); }
    LY('Hair tail', e);
  }
  if (P.hat && P.hat !== 'none' && X.accFront) { let hs = X.accFront({ ...fold, glasses: 'none' }, G, lc); if (P.hat === 'cap') { const W = G.tx * (1.14 + P.hairVol * 0.12) * P.hatSize, base = G.ty - 10 - P.hatY * 18 - P.hairVol * 6, t0 = top - 16 - P.hairVol * 14; hs = `<path d="${curve([[-W * 1.06, base + 8], [-W * 1.02, lerp(t0, base, 0.5)], [0, t0], [W * 0.9, lerp(t0, base, 0.5)], [W * 0.94, base]], true, [0.2, 1, 1, 1, 0.2])}" fill="${P.hatCol}" stroke="${lc}" stroke-width="${f(lw)}"/>`; } o.push(`<g data-layer="Hat" transform="translate(${f(-a * 0.06)},0) scale(1.03,1)">${hs}</g>`); }
  return wrapSVG(o.join(''), opt, G, P);
};
/** where the front's own ear goes in the 3/4 back view */
X.back34Spots = P0 => { const S = X.sideSpots(P0); return { ...S, ear: { x: S.a * 0.42, sx: 1.05, hide: S.ear.hide } }; };
function wrapSVG(body, opt, G, P) { const pre = 'v' + (opt.id ?? 's') + '_', vb = opt.vb || '-200 -250 400 470'; body = body.replace(/id="([^"]+)"/g, 'id="' + pre + '$1"').replace(/url\(#([^)]+)\)/g, 'url(#' + pre + '$1)'); return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${opt.w || 400}" height="${opt.h || 470}">${body}</svg>`, G, P }; }
})(FCX);
}
