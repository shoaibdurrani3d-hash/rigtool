// @ts-nocheck
// Face Creator engine - hair (the approved mockup v3 engine, plain JS kept as is)
export function install(FCX: any): void {
// Tooner Face Creator v2 - hair library: female / male, simple / complex
(function (X) {
'use strict';
const { lerp, clamp, f, P2, adj, mix, crSegs, dSegs, curve, dense, poly, ribbon, stroke, mirrorX, rng, sstep } = X;
// sex: f / m / u, lvl: simple / complex
const STY = {
  bald: { m: 'm', l: 's', cap: 0 },
  buzz: { m: 'm', l: 's', cap: 1, vol: 0.01, buzz: 1 },
  short: { m: 'm', l: 's', cap: 1, vol: 0.06, top: 0.08, fr: 'locks' },
  'side part': { m: 'm', l: 's', cap: 1, vol: 0.07, top: 0.06, fr: 'swept' },
  'crew cut': { m: 'm', l: 's', cap: 1, vol: 0.05, top: 0.05, fr: 'none', flat: 1 },
  quiff: { m: 'm', l: 'c', cap: 1, vol: 0.05, top: 0.22, fr: 'up' },
  pompadour: { m: 'm', l: 'c', cap: 1, vol: 0.06, top: 0.3, fr: 'pomp' },
  spiky: { m: 'm', l: 'c', cap: 1, vol: 0.1, top: 0.1, fr: 'spiky', spikes: 1 },
  'slick back': { m: 'm', l: 'c', cap: 1, vol: 0.04, top: 0.08, fr: 'slick' },
  undercut: { m: 'm', l: 'c', cap: 1, vol: 0.06, top: 0.14, fr: 'swept', under: 1 },
  'man bun': { m: 'm', l: 'c', cap: 1, vol: 0.02, fr: 'slick', bun: 0.7 },
  afro: { m: 'u', l: 'c', cap: 1, vol: 0.42, top: 0.05, fr: 'curls', back: 0.62, curly: 1, wide: 1 },
  'long male': { m: 'm', l: 'c', cap: 1, vol: 0.06, fr: 'none', back: 1.1, side: 1, partMid: 1 },
  'emo fringe': { m: 'u', l: 'c', cap: 1, vol: 0.08, top: 0.04, fr: 'emo', back: 0.5, side: 1 },
  bob: { m: 'f', l: 's', cap: 1, vol: 0.12, top: 0.04, fr: 'locks', back: 0.55, side: 1, curlIn: 1 },
  long: { m: 'f', l: 's', cap: 1, vol: 0.1, top: 0.03, fr: 'locks', back: 1.35, side: 1 },
  bun: { m: 'f', l: 's', cap: 1, vol: 0.02, fr: 'none', bun: 1, tend: 1 },
  'blunt bangs': { m: 'f', l: 's', cap: 1, vol: 0.08, top: 0.02, fr: 'blunt', back: 1.1, side: 1, straight: 1 },
  pigtails: { m: 'f', l: 's', cap: 1, vol: 0.05, fr: 'locks', tails: 1, partMid: 1 },
  ponytail: { m: 'f', l: 's', cap: 1, vol: 0.04, top: 0.03, fr: 'none', pony: 1 },
  'wavy long': { m: 'f', l: 'c', cap: 1, vol: 0.14, top: 0.04, fr: 'swept', back: 1.45, side: 1, wavy: 1 },
  curly: { m: 'f', l: 'c', cap: 1, vol: 0.26, top: 0.06, fr: 'curls', back: 0.9, curly: 1 },
  'double buns': { m: 'f', l: 'c', cap: 1, vol: 0.03, fr: 'locks', buns2: 1, partMid: 1 },
  'side braid': { m: 'f', l: 'c', cap: 1, vol: 0.05, top: 0.02, fr: 'swept', braid: 1 },
  'puff bob': { m: 'f', l: 'c', cap: 1, vol: 0.12, top: 0.04, fr: 'locks', back: 0.45, side: 1, curlIn: 1, puffs: 1 },
  'side swept': { m: 'f', l: 'c', cap: 1, vol: 0.1, top: 0.04, fr: 'emo', back: 1.2, side: 1 },
};
X.HAIR_STY = STY;      // (the side view reads it: parts/side.ts)
X.HAIR = Object.entries(STY).map(([n, s]) => ({ n, sex: s.m, lvl: s.l }));
X.def('Hair', [
  { h: 'Hair style', k: 'hairStyle', l: 'Style', t: 'hair', o: Object.keys(STY), d: 'short' },
  { h: 'Settings', k: 'hairDetail', l: 'Complexity', t: 'r', a: 0, b: 1, d: 0.5, lo: 'simple flat', hi: 'complex strands', noCar: 1 },
  { k: 'hairVol', l: 'Volume', t: 'r', a: 0, b: 1, d: 0.4, lo: 'flat', hi: 'big' },
  { k: 'hairLen', l: 'Length', t: 'r', a: 0, b: 1, d: 0.5, lo: 'short', hi: 'long' },
  { k: 'hairPart', l: 'Parting', t: 'r', a: -1, b: 1, d: 0.3, lo: 'left', hi: 'right' },
  { k: 'bangs', l: 'Fringe length', t: 'r', a: 0, b: 1, d: 0.35, lo: 'none', hi: 'over eyes' },
  { k: 'hairline', l: 'Hairline', t: 'r', a: 0, b: 1, d: 0.3, lo: 'low', hi: 'receding' },
  { k: 'wave', l: 'Wave', t: 'r', a: 0, b: 1, d: 0.2, lo: 'straight', hi: 'curly' },
  { k: 'flyaways', l: 'Flyaway hairs', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'messy' },
  { h: 'Hair colours', k: 'hairCol', l: 'Hair', t: 'c', d: '#4a3022', sw: ['#141110', '#2e211b', '#4a3022', '#7a4b2a', '#a8703c', '#d9b06a', '#efd9a8', '#b9b6b0', '#e8e6e0', '#b0302a', '#e8582a', '#3d6fd8', '#2a9a8a', '#e66fae', '#8a4fc8'] },
  { k: 'hairHi', l: 'Highlight', t: 'c', d: '', auto: 1, sw: ['#ffffff', '#ffe0a0', '#a0e0ff', '#ffb0d0'] },
  { k: 'tieCol', l: 'Hair tie / band', t: 'c', d: '#e0b040', sw: ['#e0b040', '#e04050', '#3060d0', '#202020', '#40a060'], vis: P => ['pigtails', 'ponytail', 'side braid', 'bun', 'double buns', 'man bun'].includes(P.hairStyle) },
]);

X.hairParts = function (P, G, lc) {
  const st = STY[P.hairStyle] || STY.short; if (!st.cap) return { back: '', front: '' };
  const col = P.hairCol, dk = adj(col, -0.08, 0, 0.02), lt = P.hairHi || adj(col, 0.15, 0, -0.02), hl = adj(col, -0.32), LN = X.ln(P, 'hair', lc, 0.8 + P.outline * 1.8), lw = Math.max(0.001, LN.w), cx2 = P.hairDetail; lc = LN.c;
  const vol = (st.vol + P.hairVol * 0.14 * (st.wide ? 2 : 1)) * (st.buzz ? 0.15 : 1), topB = (st.top || 0) * (0.6 + P.hairVol), wave = st.wavy ? Math.max(P.wave, 0.65) : P.wave, curly = st.curly || 0, r = rng(5);
  const c = [0, G.ty + 20], yS = G.ty + 30, part = st.partMid ? 0 : P.hairPart * G.tx * 0.42, partS = st.partMid ? 1 : Math.sign(P.hairPart) || 1;
  const n = G.dense.length, ordered = [];
  for (let i = Math.floor(n / 2); i < n; i++) if (G.dense[i][1] < yS) ordered.push(G.dense[i]);
  for (let i = 0; i <= n / 2; i++) if (G.dense[i][1] < yS) ordered.push(G.dense[i]);
  const expand = (p, k0, taper) => { const dx = p[0] - c[0], dy = p[1] - c[1], w = taper ? sstep(yS, G.ty - 24, p[1]) : 1, up = clamp(-dy / 150, 0, 1); const k = 1 + k0 * w + topB * up * up * (1 + (p[0] * -partS > 0 ? 0.4 : 0)); return [c[0] + dx * k, c[1] + dy * k - topB * 24 * up * up]; };
  const bump = (pts, amp, fr) => pts.map((p, i) => { const dx = p[0] - c[0], dy = p[1] - c[1], l = Math.hypot(dx, dy) || 1, b = Math.abs(Math.sin(i * fr)) * amp; return [p[0] + dx / l * b, p[1] + dy / l * b]; });
  let outer = ordered.map(p => expand(p, vol, !st.wide));
  if (curly || wave > 0.5) outer = bump(outer, (curly ? 6 + vol * 10 : 2.5) * (0.4 + wave), curly ? 0.45 : 0.22);
  if (st.flat) { const fy = Math.min(...outer.map(p => p[1])) + 14 + P.hairVol * 4; outer = outer.map(p => [p[0], Math.max(p[1], fy)]); }
  if (st.spikes) { const ns = outer.length; outer = outer.map((p, i) => { const t = i / (ns - 1); if (t < 0.12 || t > 0.88) return p; const k = Math.abs(((i * 0.33) % 2) - 1), dx = p[0] - c[0], dy = p[1] - c[1], l = Math.hypot(dx, dy) || 1, a = (1 - k) * (10 + P.hairVol * 14); return [p[0] + dx / l * a, p[1] + dy / l * a]; }); }
  const rec = clamp(P.hairline, 0, 1), hy = G.top + (G.ty - G.top) * lerp(0.4, 0.92, rec) - (st.fr === 'slick' ? 6 : 0);
  const sideX = G.edgeX(yS), tX = G.edgeX(G.ty);
  const hlp = [[sideX, yS], [tX * 0.97, G.ty - rec * 8], [tX * 0.68, hy - rec * 20], [part, hy + 2], [-tX * 0.68, hy - rec * 20], [-tX * 0.97, G.ty - rec * 8], [-sideX, yS]];
  const capPath = 'M' + outer.map(P2).join('L') + 'L' + curve(hlp, false, [0.3, 1, 1, 1, 1, 1, 0.3]).slice(1) + 'Z';
  const back = [], front = [], shOn = P.shade !== 'none', skinSh = adj(P.skin, -0.14, -10, 0.06);
  const lock = (pts, w, fill = col) => `<path d="${ribbon(dense(pts, false, null, 12), t => w * Math.pow(1 - t, 0.75) * Math.min(1, t * 5 + 0.45))}" fill="${fill}" stroke="${lc}" stroke-width="${f(lw * 0.8)}" stroke-linejoin="round"/>`;
  const tie = (x, y, r0) => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(r0)}" ry="${f(r0 * 0.6)}" fill="${P.tieCol}" stroke="${lc}" stroke-width="${f(lw * 0.6)}"/>`;
  let BW = 0;
  // ---------- back ----------
  if (st.back) {
    const len = lerp(G.ny, G.chinY + 250, clamp(st.back * 0.35 + P.hairLen * 0.5 - 0.15, 0, 1));
    const ob = ordered.map(p => expand(p, vol + 0.07, false));
    const oR = ob[ob.length - 1], bw = Math.max(oR[0], G.cx) + 8 + P.hairVol * 16 + (curly ? 26 : 0) + vol * 40 + (st.wide ? 30 : 0);
    BW = bw; const midY = lerp(oR[1], len, 0.45), botW = st.curlIn ? bw * 0.9 : bw * (st.straight ? 1 : 0.94 + 0.18 * wave);
    const sideR = [[bw, lerp(oR[1], midY, 0.35)], [bw * 1.01 + wave * 6, midY], [botW, len - 16], [botW * 0.8, len]];
    const bottom = [], nb = st.straight ? 1 : 5;
    for (let i = 1; i < nb; i++) bottom.push([lerp(botW * 0.8, -botW * 0.8, i / nb), len + (i % 2 ? 9 : -5) * (0.5 + wave)]);
    const half = Math.floor(ob.length / 2);
    const pts = [...ob.slice(half).filter((_, i) => i % 3 === 0), ...sideR, ...bottom, ...mirrorX(sideR).reverse(), ...ob.slice(0, half).filter((_, i) => i % 3 === 0)];
    let d;
    if (st.wide) { const cy0 = (G.top - vol * 60 + len) / 2, ry = (len - (G.top - vol * 70)) / 2, rx = bw * 1.05, N = 40; pts.length = 0; for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2; pts.push([Math.cos(a) * rx, cy0 + Math.sin(a) * ry]); } }
    if (curly) { const dd = dense(pts, true, null, 5), amp = 9 + wave * 7; d = poly(dd.map((p, i) => { const q = dd[(i + 1) % dd.length], tx = q[0] - p[0], ty = q[1] - p[1], l = Math.hypot(tx, ty) || 1, b = Math.abs(Math.sin(i * 0.38)) * amp; return [p[0] - ty / l * b, p[1] + tx / l * b]; })); }
    else d = curve(pts, true);
    back.push(`<path d="${d}" fill="${dk}" stroke="${lc}" stroke-width="${f(lw)}" stroke-linejoin="round"/>`);
    if (cx2 > 0.05) { let s = ''; for (let i = 0; i < 8 + Math.round(cx2 * 8); i++) { const u = (i + 0.5) / (8 + Math.round(cx2 * 8)), x = lerp(-bw * 0.85, bw * 0.85, u); s += stroke([[x * 0.9, oR[1] + 30], [x * (1.04 + wave * 0.1) + Math.sin(u * 9) * wave * 6, midY], [x * 0.95, len - 16]], 0.3, 0.9, hl, cx2 * 0.45, 0.3, 0.3); } back.push(s); }
    if (st.puffs) for (const s of [-1, 1]) { const R = 22 + P.hairVol * 14, x = s * (bw * 0.9), y = len - 6; back.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(R)}" fill="${col}" stroke="${lc}" stroke-width="${f(lw)}"/>` + stroke([[x - s * R * 0.5, y - R * 0.3], [x, y - R * 0.6], [x + s * R * 0.5, y - R * 0.2]], 0.3, 1, hl, 0.6, 0.2, 0.2)); }
  }
  const bunAt = (x, y, br) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(br)}" fill="${col}" stroke="${lc}" stroke-width="${f(lw)}"/>` + stroke([[x - br * 0.6, y + br * 0.35], [x - br * 0.55, y - br * 0.3], [x + br * 0.1, y - br * 0.6], [x + br * 0.6, y - br * 0.1], [x + br * 0.3, y + br * 0.45]], 0.4, 1.4, hl, 0.6, 0.2, 0.2) + stroke([[x - br * 0.3, y + br * 0.1], [x - br * 0.05, y - br * 0.3], [x + br * 0.3, y - br * 0.05]], 0.3, 1, hl, 0.5);
  if (st.bun) { const br = (28 + P.hairVol * 20) * st.bun, by = G.top - br * 0.5 - vol * 30; back.push(bunAt(0, by, br)); if (st.bun < 1) back.push(tie(0, by + br * 0.85, br * 0.55)); }
  if (st.buns2) for (const s of [-1, 1]) { const br = 22 + P.hairVol * 14; back.push(bunAt(s * G.tx * 0.72, G.top + 8, br)); }
  if (st.pony) { const s = Math.sign(P.hairPart) || 1, len = lerp(G.chinY - 20, G.chinY + 160, P.hairLen), w = 26 + P.hairVol * 18; const pts = [[s * 10, G.top + 18], [s * (G.cx + 22), G.ty + 10], [s * (G.cx + 34 + wave * 10), lerp(G.ty, len, 0.55)], [s * (G.cx + 14), len]]; back.push(lock(pts, w, dk)); if (cx2 > 0.05) back.push(stroke(pts.map(p => [p[0] + s * 4, p[1]]), 0.3, 1, hl, cx2 * 0.6, 0.3, 0.3)); }
  if (st.tails) for (const s of [-1, 1]) { const x0 = s * (G.edgeX(G.ny - 14) + 12), y0 = G.ny - 14, len = lerp(G.chinY, G.chinY + 170, P.hairLen), w = 18 + P.hairVol * 14; const pts = [[x0, y0], [x0 + s * (16 + wave * 10), lerp(y0, len, 0.45)], [x0 + s * 6, len]]; back.push(lock(pts, w)); if (cx2 > 0.05) back.push(stroke(pts.map(p => [p[0] + s * 3, p[1] + 6]), 0.3, 1, hl, cx2 * 0.6, 0.3, 0.3)); front.push(tie(x0, y0 + 2, 7)); }
  // ---------- cap ----------
  front.push(`<clipPath id="capc"><path d="${capPath}"/></clipPath>`);
  if (shOn && !st.buzz) front.push(`<g clip-path="url(#facec)"><path d="${capPath}" fill="${skinSh}" opacity="0.7" transform="translate(${f(-P.lightX * 4)},6)"/></g>`);
  const buzzCol = mix(P.skin, col, 0.5);
  front.push(`<path d="${capPath}" fill="${st.buzz || st.under ? buzzCol : col}"/>`);
  if (st.buzz || st.under) { let s = ''; for (let i = 0; i < 180; i++) s += `<circle cx="${f(lerp(-G.tx * 1.1, G.tx * 1.1, r()))}" cy="${f(lerp(G.top - 10, yS, r()))}" r="0.7"/>`; front.push(`<g clip-path="url(#capc)" fill="${dk}" opacity="0.7">${s}</g>`); }
  if (st.under) { // longer top over shaved sides
    const topCap = outer.filter(p => p[1] < G.ty - 8).map(p => [p[0] * 0.98, p[1] - 4]); const yb = G.ty - 6;
    const d = curve([...topCap.filter((_, i) => i % 3 === 0), [topCap[topCap.length - 1][0] * 0.9, yb], [0, yb + 4], [topCap[0][0] * 0.9, yb]], true);
    front.push(`<path d="${d}" fill="${col}" stroke="${lc}" stroke-width="${f(lw)}" stroke-linejoin="round"/>`);
  }
  if (shOn && !st.buzz && !st.under) front.push(`<g clip-path="url(#capc)"><path d="${capPath}" fill="${dk}" transform="translate(${f(-P.lightX * 12)},${f(-P.lightY * 10 + 6)})"/><path d="${capPath}" fill="${col}" transform="translate(${f(P.lightX * 6)},${f(P.lightY * 6 - 8)})"/></g>`);
  if (cx2 > 0.05 && !st.buzz) {
    let s = ''; const pr = [part, G.top - vol * 50 - topB * 26 + 10], N = 8 + Math.round(cx2 * 8);
    if (st.fr === 'slick' || st.pony || st.bun) for (let i = 0; i < N; i++) { const u = (i + 0.5) / N, b = [lerp(-tX * 0.95, tX * 0.95, u), lerp(hy, yS, Math.pow(Math.abs(u - 0.5) * 2, 2)) - 2]; s += stroke([b, [b[0] * 0.75, lerp(b[1], G.top, 0.6)], [b[0] * 0.3, G.top - vol * 40 + 6]], 0.9, 0.2, hl, cx2 * 0.55, 0.2, 0.4); }
    else for (let i = 0; i < N; i++) { const u = (i + 0.5) / N, tip = [lerp(-tX * 1.1, tX * 1.1, u), lerp(hy, yS, Math.pow(Math.abs(u - 0.5) * 2, 2)) - 2], s0 = [lerp(pr[0], tip[0], 0.45), lerp(pr[1], tip[1], 0.45)]; s += stroke([s0, [lerp(s0[0], tip[0], 0.5) + (tip[0] - pr[0]) * 0.08, lerp(s0[1], tip[1], 0.5)], tip], 0.2, 0.9, hl, cx2 * 0.5, 0.4, 0.2); }
    front.push(`<g clip-path="url(#capc)">${s}</g>`);
  }
  if ((P.detail > 0.3 || cx2 > 0.6) && !st.buzz && shOn) { const hb = outer.filter((_, i) => i > outer.length * 0.22 && i < outer.length * 0.62).map(p => [p[0] * 0.82, lerp(p[1], c[1], 0.2)]); if (hb.length > 3) front.push(`<g clip-path="url(#capc)">${stroke(hb, 0.5, 2 + cx2 * 2, lt, 0.4 + 0.4 * cx2, 0.3, 0.3)}</g>`); }
  front.push(`<path d="${'M' + outer.map(P2).join('L')}" fill="none" stroke="${lc}" stroke-width="${f(lw)}" stroke-linejoin="round" stroke-linecap="round"/>`);
  if (!st.buzz) front.push(stroke(dense(hlp, false, [0.3, 1, 1, 1, 1, 1, 0.3], 10), lw * 0.35, lw * 0.35, lc, 0.85, 0.04, 0.04));
  // ---------- fringe ----------
  const bl = clamp(P.bangs, 0, 1);
  let bY = lerp(hy + 8, G.ey + 4, bl);
  const fringe = (nC, bias, longSide, deep) => {
    const xL = -tX * 1.0, xR = tX * 1.0, cw = (xR - xL) / nC, pts = [[xL - 3, G.ty - 14]], tens = [1];
    let vPrev = [xL, lerp(hy, bY, 0.5)];
    for (let i = 0; i < nC; i++) {
      const um = (i + 0.5) / nC, xm = lerp(xL, xR, um), dir = bias || (xm < part ? -1 : 1);
      const prof = longSide ? lerp(0.45, 1, longSide > 0 ? um : 1 - um) : 1 - Math.pow(Math.abs(um - 0.5) * 2, 2) * 0.45;
      const tip = [xm + dir * (cw * 0.25 + wave * 8 + (bias ? 14 : 0)), lerp(hy + 6, deep || bY, prof * (0.8 + 0.35 * r()))];
      const vNext = i < nC - 1 ? [lerp(xL, xR, (i + 1) / nC) + dir * 3, lerp(hy, bY, 0.12 + 0.2 * r())] : [xR, lerp(hy, bY, 0.5)];
      pts.push([lerp(vPrev[0], tip[0], 0.45) - cw * 0.1, lerp(vPrev[1], tip[1], 0.6)]); tens.push(1);
      pts.push(tip); tens.push(0);
      pts.push([lerp(vNext[0], tip[0], 0.45) + cw * 0.1, lerp(vNext[1], tip[1], 0.6)]); tens.push(1);
      if (i < nC - 1) { pts.push(vNext); tens.push(0.25); }
      vPrev = vNext;
    }
    pts.push([xR + 3, G.ty - 14], [tX * 0.5, G.top + 18], [-tX * 0.5, G.top + 18]); tens.push(1, 1, 1);
    const d = curve(pts, true, tens);
    let s = '';
    if (shOn) s += `<g clip-path="url(#facec)"><path d="${d}" fill="${skinSh}" opacity="0.75" transform="translate(${f(-P.lightX * 3)},6)"/></g>`;
    s += `<path d="${d}" fill="${col}"/><path d="${dSegs(crSegs(pts, true, tens).slice(0, pts.length - 3), false)}" fill="none" stroke="${lc}" stroke-width="${f(lw)}" stroke-linejoin="round"/>`;
    if (cx2 > 0.05) pts.forEach((p, i) => { if (tens[i] === 0) { const root = [lerp(part, p[0], 0.25), hy - 22]; s += stroke([root, [lerp(root[0], p[0], 0.6) + (p[0] - part) * 0.06, lerp(root[1], p[1], 0.55)], [p[0], p[1] - 6]], 0.2, 0.8, hl, cx2 * 0.6, 0.3, 0.3); } });
    return s;
  };
  if (st.fr === 'locks' && bl > 0.04) front.push(fringe(4 + Math.round(P.hairVol * 2), 0, 0));
  if (st.fr === 'swept' && bl > 0.04) front.push(fringe(3, -partS, -partS));
  if (st.fr === 'emo') front.push(fringe(3, -partS, -partS, G.ey + 16 + bl * 20));
  if (st.fr === 'up') { let s = ''; for (let i = 0; i < 6; i++) { const u = (i + 0.5) / 6, x = lerp(-tX * 0.65, tX * 0.65, u); s += stroke([[x, hy + 2], [x - 4, hy - 16 - topB * 20], [x - 10 - topB * 12, hy - 26 - topB * 50 * (1 - Math.abs(u - 0.5))]], 0.4, 1.2, hl, 0.7, 0.2, 0.3); } front.push(`<g clip-path="url(#capc)">${s}</g>`); }
  if (st.fr === 'pomp') { const s = -partS, rw = tX * 0.9, ry = 22 + P.hairVol * 18, y0 = hy - 6; const roll = [[-rw, y0 + 4], [-rw * 0.7, y0 - ry * 1.4], [rw * 0.1 * s, y0 - ry * 1.9], [rw * 0.85, y0 - ry * 1.2], [rw, y0 + 2], [0, y0 + 10]]; front.push(`<path d="${curve(roll, true)}" fill="${col}" stroke="${lc}" stroke-width="${f(lw)}" stroke-linejoin="round"/>` + stroke([[-rw * 0.6, y0], [-rw * 0.2, y0 - ry * 1.4], [rw * 0.5, y0 - ry * 1.1]], 0.4, 1.6, hl, 0.7, 0.2, 0.3) + stroke([[-rw * 0.2, y0 + 2], [rw * 0.2, y0 - ry * 0.9], [rw * 0.7, y0 - ry * 0.4]], 0.3, 1.2, lt, 0.5 + cx2 * 0.3, 0.2, 0.3)); }
  if (st.fr === 'spiky' && bl > 0.04) { for (let i = 0; i < 5; i++) { const u = (i + 0.5) / 5, x = lerp(-tX * 0.85, tX * 0.85, u); front.push(lock([[x * 0.6, hy - 18], [x * 0.95, hy + 2], [x * 1.1 + (x > 0 ? 6 : -6), lerp(hy + 6, bY, 0.8)]], 14 + P.hairVol * 6)); } }
  if (st.fr === 'blunt') { const yb = lerp(hy + 14, G.ey - 2, Math.max(bl, 0.3)), xw = tX * 1.02; const pts = [[-xw - 4, G.ty - 14], [-xw * 0.95, yb], [xw * 0.95, yb], [xw + 4, G.ty - 14], [0, G.top + 14]]; const d = curve(pts, true, [1, 0.1, 0.1, 1, 1]); if (shOn) front.push(`<g clip-path="url(#facec)"><path d="${d}" fill="${skinSh}" opacity="0.75" transform="translate(0,6)"/></g>`); front.push(`<path d="${d}" fill="${col}"/><path d="${dSegs(crSegs(pts, true, [1, 0.1, 0.1, 1, 1]).slice(0, 3), false)}" fill="none" stroke="${lc}" stroke-width="${f(lw)}"/>`); let s = ''; for (let i = 1; i < 8; i++) { const x = lerp(-xw * 0.9, xw * 0.9, i / 8); s += stroke([[x * 0.9, hy - 10], [x, yb - 1]], 0.2, 0.7, hl, 0.6, 0.4, 0.1); } front.push(s); }
  if (st.fr === 'curls') { const band = dense(hlp.slice(1, 6), false, null, 8), edge = band.map((p, i) => [p[0], p[1] + 4 + Math.abs(Math.sin(i * 0.42)) * (9 + P.hairVol * 6)]); const top = band.map(p => [p[0], p[1] - 24]).reverse(); front.push(`<path d="${poly([...edge, ...top])}" fill="${col}"/><path d="${poly(edge, false)}" fill="none" stroke="${lc}" stroke-width="${f(lw)}" stroke-linejoin="round"/>`); }
  if (curly) { let s = ''; const rc = rng(9); for (let i = 0; i < 26; i++) { const x = lerp(-G.tx * 1.1, G.tx * 1.1, rc()), y = lerp(G.top - vol * 50, hy + 8, rc()), R = 4 + rc() * 4, a0 = rc() * 6, ring = []; for (let k = 0; k <= 8; k++) { const a = a0 + k / 8 * Math.PI * 1.4; ring.push([x + Math.cos(a) * R, y + Math.sin(a) * R]); } s += stroke(ring, 0.3, 1.1, hl, 0.55 * (0.4 + cx2), 0.3, 0.3); } front.push(`<g clip-path="url(#capc)">${s}</g>`); }
  // ---------- side locks ----------
  if (st.side) {
    const len = st.back ? lerp(G.my, G.chinY + 130, clamp(P.hairLen * 0.75 + (st.back > 1 ? 0.25 : 0) - (st.curlIn ? 0.25 : 0), 0, 1)) : G.ny;
    for (const s of [-1, 1]) {
      if (st.curlIn && s === partS && Math.abs(P.hairPart) > 0.6) continue;
      if (st.fr === 'emo' && s === -partS) continue;
      const w = 14 + P.hairVol * 12 + (curly ? 10 : 0), O = [], I = [], N = 12;
      for (let k = 0; k <= N; k++) { const t = k / N, y = lerp(G.ty - 16, len, t), ex = y < G.jy ? G.edgeX(y) : Math.max(G.edgeX(Math.min(y, G.chinY - 6)), G.jx * 0.92 + (y - G.jy) * 0.32), wv = Math.sin(t * Math.PI * 2.5) * wave * 5;
        const ox = ex + w * (1 - 0.55 * t), ob = BW && !st.curlIn ? lerp(ox, Math.max(ox, BW - 4), sstep(0.25, 0.85, t)) : ox; O.push([s * (ob + wv), y]); I.push([s * (ex - 3 - 9 * Math.sin(Math.PI * Math.min(1, t * 1.4)) + wv), y]); }
      const tex = len < G.jy ? G.edgeX(len) : Math.max(G.edgeX(Math.min(len, G.chinY - 6)), G.jx * 0.92 + (len - G.jy) * 0.32), tip = [s * (tex + (st.curlIn ? -8 : 6)), len + 8];
      const d = curve([...O, tip, ...I.reverse()], true, [...O.map(() => 1), 0, ...I.map(() => 1)]);
      if (shOn) front.push(`<g clip-path="url(#facec)"><path d="${d}" fill="${skinSh}" opacity="0.7" transform="translate(${-s * 5},3)"/></g>`);
      front.push(`<path d="${d}" fill="${col}" stroke="${lc}" stroke-width="${f(lw)}" stroke-linejoin="round"/>`);
      if (cx2 > 0.05) for (let j = 0; j < 1 + Math.round(cx2 * 2); j++) front.push(stroke([[s * (tX - 2 + j * 4), G.ty - 6], [s * (G.edgeX(lerp(G.ty, len, 0.5)) + 4 + j * 4), lerp(G.ty, len, 0.5)], [tip[0] + s * (2 + j * 3), len - 8]], 0.2, 0.8, hl, cx2 * 0.6, 0.3, 0.3));
    }
  }
  if (st.braid) { const s = Math.sign(P.hairPart) || 1, x0 = s * (G.edgeX(G.ty + 20) + 4), y0 = G.ty + 16, len = lerp(G.chinY + 20, G.chinY + 180, P.hairLen), n2 = 7, w = 13 + P.hairVol * 6; let sb = ''; for (let i = 0; i < n2; i++) { const t = i / (n2 - 1), x = x0 + s * (lerp(0, 18, t) + Math.sin(t * 3) * 6), y = lerp(y0, len, t), ww = w * (1 - t * 0.35); sb += `<ellipse cx="${f(x + (i % 2 ? -2 : 2))}" cy="${f(y)}" rx="${f(ww)}" ry="${f((len - y0) / n2 * 0.75)}" fill="${col}" stroke="${lc}" stroke-width="${f(lw * 0.8)}" transform="rotate(${i % 2 ? 18 : -18} ${f(x)} ${f(y)})"/>`; } const xe = x0 + s * 18; sb += tie(xe, len + 10, 6) + lock([[xe, len + 12], [xe + s * 4, len + 26], [xe, len + 38]], 9); front.push(sb); }
  if (st.tend) for (const s of [-1, 1]) { const x = s * (G.edgeX(G.ty + 14) + 1), pts = [[x - s * 4, G.ty + 2], [x + s * 6, G.ty + 26], [x - s * 2, G.ey + 18], [x + s * 10, G.ny + 4], [x + s * 2, G.ny + 22], [x - s * 6, G.ny + 16]]; front.push(`<path d="${ribbon(dense(pts, false, null, 10), t => (2.8 + P.hairVol * 2) * Math.min(1, (1 - t) * 4 + 0.25))}" fill="${col}" stroke="${lc}" stroke-width="${f(lw * 0.6)}" stroke-linejoin="round"/>`); }
  // flyaways (complex look)
  const fa = P.flyaways + Math.max(0, cx2 - 0.75) * 1.2;
  if (fa > 0.03 && !st.buzz) { const rf = rng(19); let s = ''; for (let i = 0; i < Math.round(4 + fa * 14); i++) { const p = outer[Math.floor(rf() * outer.length)], dx = p[0] - c[0], dy = p[1] - c[1], l = Math.hypot(dx, dy) || 1, L = 8 + rf() * 14 * fa; s += stroke([[p[0] - dx / l * 3, p[1] - dy / l * 3], [p[0] + dx / l * L * 0.5 + (rf() - 0.5) * 6, p[1] + dy / l * L * 0.5], [p[0] + dx / l * L + (rf() - 0.5) * 10, p[1] + dy / l * L]], 0.6, 0.1, col, 0.9, 0.1, 0.7); } front.push(s); }
  return { back: back.join(''), front: front.join(''), capPath };
};
})(FCX);

}
