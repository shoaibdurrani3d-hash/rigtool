// @ts-nocheck
// Face Creator engine - brows (the approved mockup v3 engine, plain JS kept as is)
export function install(FCX: any): void {
// Tooner Face Creator v2 - brows: styles + a brush pad to draw your own brow
(function (X) {
'use strict';
const { lerp, clamp, f, adj, dense, ribbon, stroke, rng, sstep } = X;
const ST = (...t) => P => t.includes(P.browStyle);
X.BROW_DEFAULT = [[[0.04, 0.66], [0.28, 0.42], [0.62, 0.34], [0.96, 0.52]]];
X.def('Brows', [
  { h: 'Style', k: 'browStyle', l: 'Brow style', t: 's', o: ['tapered', 'block', 'wavy', 'line', 'bushy', 'drawn'], d: 'tapered' },
  { h: '✏ Brush pad (draw your brow)', k: 'browStrokes', l: 'Draw here — the other side mirrors', t: 'pad', d: X.BROW_DEFAULT, vis: ST('drawn') },
  { k: 'browBrush', l: 'Brush size', t: 'r', a: 0.5, b: 8, d: 3, lo: 'fine', hi: 'thick', vis: ST('drawn'), raw: 1 },
  { k: 'browTip', l: 'Brush tip', t: 's', o: ['round', 'flat', 'hairy'], d: 'round', vis: ST('drawn') },
  { k: 'browAngle', l: 'Flat tip angle', t: 'r', a: -90, b: 90, d: 30, lo: '-90°', hi: '90°', vis: P => P.browStyle === 'drawn' && P.browTip === 'flat', raw: 1 },
  { k: 'browTaperIn', l: 'Taper start', t: 'r', a: 0, b: 1, d: 0.3, lo: 'blunt', hi: 'pointed', vis: ST('drawn'), raw: 1 },
  { k: 'browTaperOut', l: 'Taper end', t: 'r', a: 0, b: 1, d: 0.6, lo: 'blunt', hi: 'pointed', vis: ST('drawn'), raw: 1 },
  { h: 'Shape & place', k: 'browThick', l: 'Thickness', t: 'r', a: 0.2, b: 2.6, d: 1, lo: 'thin', hi: 'thick' },
  { k: 'browLen', l: 'Length', t: 'r', a: 0.5, b: 1.4, d: 1, lo: 'short', hi: 'long' },
  { k: 'browArch', l: 'Arch', t: 'r', a: 0, b: 1, d: 0.35, lo: 'straight', hi: 'high arch', vis: P => P.browStyle !== 'drawn' },
  { k: 'browArchPos', l: 'Arch position', t: 'r', a: 0, b: 1, d: 0.6, lo: 'inner', hi: 'outer', vis: P => P.browStyle !== 'drawn', min: 0, max: 1 },
  { k: 'browShape', l: 'Arch shape', t: 'r', a: 0, b: 1, d: 0.3, lo: 'curved', hi: 'angular', vis: P => P.browStyle !== 'drawn', max: 1 },
  { k: 'browTilt', l: 'Tilt', t: 'r', a: -1, b: 1, d: 0, lo: 'worried', hi: 'stern' },
  { k: 'browY', l: 'Height', t: 'r', a: -0.6, b: 1, d: 0, lo: 'low', hi: 'high' },
  { k: 'browGap', l: 'Gap', t: 'r', a: -0.6, b: 0.6, d: 0, lo: 'unibrow', hi: 'wide' },
  { k: 'browTaper', l: 'Tail taper', t: 'r', a: 0, b: 1, d: 0.6, lo: 'blunt', hi: 'thin tail', vis: ST('tapered', 'wavy', 'bushy'), max: 1 },
  { k: 'browWave', l: 'Wave', t: 'r', a: 0, b: 1, d: 0.6, lo: 'gentle', hi: 'strong', vis: ST('wavy') },
  { k: 'browRound', l: 'End shape', t: 'r', a: 0, b: 1, d: 0.7, lo: 'square', hi: 'round', vis: ST('block'), max: 1 },
  { k: 'browHair', l: 'Hair strokes', t: 'r', a: 0, b: 1, d: 0.6, lo: 'few', hi: 'many', vis: ST('bushy') },
  { k: 'browCol', l: 'Brow colour', t: 'c', d: '#3a2518', sw: ['#141110', '#3a2518', '#6a4428', '#a8703c', '#c9b48a', '#9a9690', '#8a2a2a', '#2a4a3a', '#1a2a5a'] },
]);

function frame(P, G) {
  const ew = Math.min(G.ew, 44 * P.eyeW + (G.ew - 44 * P.eyeW) * 0.35), eh = G.eh, len = P.browLen;
  const by = -eh * 0.5 - 10 - P.browY * 14 - ew * 0.12;
  const t = P.browTilt * 6;
  const inner = [-ew * 0.62 + P.browGap * 18, by + t + 3];
  const outer = [ew * (0.42 + 0.3 * len) + 6, by + 5 - t * 0.4 - P.eyeTilt * 4];
  return { ew, by, t, inner, outer };
}
function hairs(d, th, n, col, len, r) {
  let s = '';
  for (let i = 0; i < n; i++) { const u = r(), k = Math.floor(u * (d.length - 2)), p = d[k], q = d[k + 1], ang = Math.atan2(q[1] - p[1], q[0] - p[0]) - 0.35 - r() * 0.3; const w = th * 1.1 * (1 - u * 0.5), off = (r() - 0.5) * w * 1.4, L = len + r() * 3; const sx = p[0] + Math.sin(ang) * off, sy = p[1] + Math.cos(ang) * off; s += stroke([[sx, sy], [sx + Math.cos(ang) * L * 0.5, sy + Math.sin(ang) * L * 0.5 - 0.5], [sx + Math.cos(ang) * L, sy + Math.sin(ang) * L]], 0.6, 0.2, col, 0.9, 0.1, 0.6); }
  return s;
}
function drawBrow(P, G) {
  const F = frame(P, G), col = P.browCol, th = 2.2 * P.browThick + 0.6, st = P.browStyle;
  if (st === 'drawn') {
    const strokes = Array.isArray(P.browStrokes) && P.browStrokes.length ? P.browStrokes : X.BROW_DEFAULT;
    const H = 34 * Math.sqrt(P.browThick), cxp = (F.inner[0] + F.outer[0]) / 2, cyp = F.by;
    let s = '';
    for (const sk of strokes) {
      if (sk.length < 2) continue;
      const pts = sk.map(([u, v]) => [lerp(F.inner[0], F.outer[0], u), F.by + (v - 0.5) * H + F.t * (1 - u) * 0.6]);
      const d = dense(pts, false, null, 6), ti = P.browTaperIn, to = P.browTaperOut, B = P.browBrush * Math.sqrt(P.browThick) * 0.7;
      const prof = (u) => Math.pow(Math.min(1, (u + 0.02) / Math.max(0.02, ti * 0.5), (1.02 - u) / Math.max(0.02, to * 0.5)), 0.6);
      if (P.browTip === 'flat') {
        const ang = P.browAngle * Math.PI / 180;
        const n = d.length; s += `<path d="${ribbon(d, (u) => { const i = Math.min(n - 2, Math.floor(u * (n - 1))), a = Math.atan2(d[i + 1][1] - d[i][1], d[i + 1][0] - d[i][0]); return B * (0.2 + 0.8 * Math.abs(Math.sin(a - ang))) * prof(u); })}" fill="${col}"/>`;
      } else if (P.browTip === 'hairy') {
        const r = rng(17); for (let j = 0; j < 5; j++) { const off = (j - 2) * B * 0.35; const dd = d.map(p => [p[0] + (r() - 0.5) * 0.6, p[1] + off * (0.8 + r() * 0.4)]); s += `<path d="${ribbon(dd, u => B * 0.28 * prof(u))}" fill="${col}" opacity="0.85"/>`; }
      } else s += `<path d="${ribbon(d, u => B * prof(u))}" fill="${col}"/>`;
    }
    void cxp; void cyp;
    return s;
  }
  const ax = lerp(F.inner[0], F.outer[0], 0.25 + 0.55 * P.browArchPos), arch = [ax, F.by - P.browArch * 13 - 1];
  let pts = [F.inner, [lerp(F.inner[0], ax, 0.5), lerp(F.inner[1], arch[1], 0.6) - 1], arch, F.outer];
  const tens = [1, 1, 1 - 0.9 * P.browShape, 1];
  let d = dense(pts, false, tens, 12);
  if (st === 'wavy') { const n = d.length; d = d.map((p, i) => [p[0], p[1] - Math.sin(i / (n - 1) * Math.PI * 2 - 0.6) * P.browWave * 6]); }
  if (st === 'line') return `<path d="${ribbon(d, u => (0.7 + P.browThick * 0.6) * Math.min(1, u / 0.05 + 0.3, (1 - u) / 0.05 + 0.3))}" fill="${col}"/>`;
  if (st === 'block') { const cap = P.browRound > 0.5 ? 'round' : 'butt'; return `<path d="M${d.map(p => f(p[0]) + ' ' + f(p[1])).join('L')}" fill="none" stroke="${col}" stroke-width="${f(th * 2.2)}" stroke-linecap="${cap}" stroke-linejoin="round"/>`; }
  const wf = st === 'wavy' ? (x => th * 1.3 * Math.pow(Math.sin(Math.PI * Math.min(1, x * 1.05 + 0.03)), 0.5) * lerp(1, 0.5, P.browTaper * x)) : (x => th * lerp(1, lerp(1, 0.18, P.browTaper), sstep(0.25, 1, x)) * Math.min(1, x / 0.06 + 0.35, (1 - x) / 0.05 + 0.1));
  let out = `<path d="${ribbon(d, wf)}" fill="${col}"${st === 'bushy' ? ' opacity="0.55"' : ''}/>`;
  if (st === 'bushy') out += hairs(d, th, Math.round(14 + 30 * P.browHair), col, 4 + 5 * P.browHair, rng(11));
  return out;
}
X.drawBrows = function (P, G) {
  const basym = P.browAsym * 4, eyAsym = P.eyeAsym * 3, o = [];
  for (const s of [-1, 1]) {
    const fr = { cx: 0, cy: -G.eh * 0.5 - 14, size: G.ew * 1.5, side: s };
    const y = G.ey + (s > 0 ? -eyAsym - basym : eyAsym + basym);
    let g = X.artLayer(P, 'brows', 'pre', fr);
    const BL = X.ln(P, 'brows', P.browCol === '#141110' ? '#000' : X.lineColour(P), 1.2);
    if (X.artMode(P, 'brows') !== 'replace') g += BL.k > 0.01 ? `<g stroke="${BL.c}" stroke-width="${f(BL.w)}" stroke-linejoin="round">${drawBrow(P, G)}</g>` : drawBrow(P, G);
    g += X.artLayer(P, 'brows', 'post', fr);
    const pt = X.placeT(P, 'brows', 0, -G.eh * 0.5 - 14);
    o.push(`<g data-part="brows" data-side="${s}" transform="translate(${f(s * G.ex)},${f(y)}) scale(${s},1)${pt ? ' ' + pt : ''}">${X.ffd(P, 'brows', g)}</g>`);
  }
  return o.join('');
};
})(FCX);

}
