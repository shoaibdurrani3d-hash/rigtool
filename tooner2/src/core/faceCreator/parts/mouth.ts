// @ts-nocheck
// Face Creator engine - mouth (the approved mockup v3 engine, plain JS kept as is)
export function install(FCX: any): void {
// Tooner Face Creator v2 - lips + inner mouth (flat / simple / detailed / monster teeth)
(function (X) {
'use strict';
const { lerp, clamp, f, P2, adj, mix, crSegs, dSegs, curve, dense, poly, ribbon, stroke, rng } = X;
const OPEN = P => P.mouthOpen > 0.02;
const TEETH = P => OPEN(P) && P.mouthIn !== 'flat';
X.def('Mouth', [
  { h: '✏ Lip shape', k: 'lipShape', l: 'Lip shape', t: 's', o: ['style', 'drawn'], d: 'style' },
  { k: 'lipSym', l: 'Symmetry', t: 's', o: ['on', 'off'], d: 'on', vis: P => P.lipShape === 'drawn' },
  { k: 'lipU', l: 'Lip pad: drag a point; Alt+click a line = new point; double-click a point = remove. Upper and lower outline; the left half mirrors (Symmetry on).', t: 'lippad', d: null, vis: P => P.lipShape === 'drawn' },
  { k: 'lipL', l: 'lower lip points', t: 'lashdata', d: null, vis: () => false },
  { k: 'lipUL', l: 'upper lip points (left)', t: 'lashdata', d: null, vis: () => false },
  { k: 'lipLL', l: 'lower lip points (left)', t: 'lashdata', d: null, vis: () => false },
  { h: 'Lips', k: 'mouthW', l: 'Width', t: 'r', a: 0.45, b: 1.8, d: 1, lo: 'narrow', hi: 'wide' },
  { k: 'mouthY', l: 'Height', t: 'r', a: -0.6, b: 0.6, d: 0, lo: 'up', hi: 'down' },
  { k: 'lipUp', l: 'Upper lip', t: 'r', a: 0, b: 1.6, d: 0.6, lo: 'thin', hi: 'full' },
  { k: 'lipLow', l: 'Lower lip', t: 'r', a: 0, b: 1.6, d: 0.75, lo: 'thin', hi: 'full' },
  { k: 'bow', l: "Cupid's bow", t: 'r', a: 0, b: 1, d: 0.5, lo: 'flat', hi: 'deep' },
  { k: 'corners', l: 'Corners', t: 'r', a: -1, b: 1, d: 0.05, lo: 'down', hi: 'up (smile)' },
  { k: 'lipFill', l: 'Lip colour fill', t: 'r', a: 0, b: 1, d: 0.6, lo: 'line only', hi: 'full colour', noCar: 1, max: 1 },
  { k: 'lipLine', l: 'Lip outline', t: 'r', a: 0, b: 1, d: 0.5, lo: 'none', hi: 'strong', noCar: 1 },
  { k: 'philtrum', l: 'Philtrum', t: 'r', a: 0, b: 1, d: 0.3, lo: 'none', hi: 'strong' },
  { h: 'Open mouth', k: 'mouthOpen', l: 'Open', t: 'r', a: 0, b: 1, d: 0, lo: 'closed', hi: 'open', max: 2 },
  { k: 'openRound', l: 'Open shape', t: 'r', a: 0, b: 1, d: 0.3, lo: 'wide', hi: 'round O', vis: OPEN, max: 1 },
  { k: 'mouthIn', l: 'Inside style', t: 's', o: ['flat', 'simple', 'detailed', 'monster'], d: 'simple', vis: OPEN },
  { h: 'Teeth', k: 'teethH', l: 'Teeth height', t: 'r', a: 0, b: 1, d: 0.45, lo: 'short', hi: 'long', vis: TEETH },
  { k: 'teethN', l: 'Teeth count', t: 'r', a: 4, b: 16, d: 8, step: 1, lo: 'few / wide', hi: 'many / thin', vis: P => TEETH(P) && P.mouthIn !== 'simple', min: 2, max: 28 },
  { k: 'teethSharp', l: 'Teeth sharpness', t: 'r', a: 0, b: 1, d: 0, lo: 'flat', hi: 'pointed', vis: P => TEETH(P) && P.mouthIn !== 'simple', max: 1 },
  { k: 'fangs', l: 'Fangs', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'long', vis: TEETH },
  { k: 'lowerTeeth', l: 'Lower teeth', t: 'r', a: 0, b: 1, d: 0.4, lo: 'hidden', hi: 'full', vis: TEETH },
  { k: 'teethRand', l: 'Random sizes', t: 'r', a: 0, b: 1, d: 0, lo: 'even', hi: 'random', vis: P => TEETH(P) && P.mouthIn !== 'simple' },
  { k: 'teethCrooked', l: 'Not aligned', t: 'r', a: 0, b: 1, d: 0, lo: 'straight', hi: 'crooked', vis: P => TEETH(P) && P.mouthIn !== 'simple' },
  { k: 'teethMissing', l: 'Missing / broken teeth', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'many', vis: P => TEETH(P) && P.mouthIn !== 'simple' },
  { k: 'teethDirt', l: 'Dirty teeth', t: 'r', a: 0, b: 1, d: 0, lo: 'clean', hi: 'filthy', vis: TEETH },
  { k: 'gums', l: 'Gums showing', t: 'r', a: 0, b: 1, d: 0.2, lo: 'none', hi: 'gummy', vis: P => TEETH(P) && P.mouthIn !== 'simple' },
  { k: 'teethFollow', l: 'Teeth follow the mouth arc', t: 'r', a: 0, b: 1, d: 1, lo: 'upright', hi: 'on the arc', vis: P => TEETH(P) && P.mouthIn !== 'simple', max: 1.5 },
  { k: 'gumScallop', l: 'Gum shape (arch over each tooth)', t: 'r', a: 0, b: 1, d: 0.5, lo: 'straight', hi: 'arched', vis: P => TEETH(P) && P.mouthIn === 'detailed' && P.gums > 0.02 },
  { h: 'Tongue', k: 'tongueSize', l: 'Tongue size', t: 'r', a: 0, b: 1, d: 0.5, lo: 'small', hi: 'big', vis: OPEN },
  { k: 'tongueOut', l: 'Tongue out', t: 'r', a: 0, b: 1, d: 0, lo: 'in', hi: 'sticking out', vis: OPEN },
  { h: 'Mouth colours', k: 'lipCol', l: 'Lips', t: 'c', d: '#c9776b', sw: ['#e8a597', '#d98b7f', '#c9776b', '#b05a52', '#c0304a', '#8a3a3a', '#7a4a3c', '#e07a9a', '#5a2a6a', '#2a2a2a'] },
  { k: 'insideCol', l: 'Inside', t: 'c', d: '#5a1e22', sw: ['#5a1e22', '#3a0e12', '#2a1a2a', '#1a3a1a'] },
  { k: 'teethCol', l: 'Teeth', t: 'c', d: '#f6f2ea', sw: ['#f6f2ea', '#fffdf6', '#e8dcb0', '#c8b880', '#dfe8e8'] },
  { k: 'tongueCol', l: 'Tongue', t: 'c', d: '#c4545a', sw: ['#c4545a', '#e07a8a', '#8a3a5a', '#6aa06a', '#5a5aa8'] },
  { k: 'gumCol', l: 'Gums', t: 'c', d: '#d8707a', sw: ['#d8707a', '#b0505a', '#8a6a7a'] },
  ...X.gradSchema('lp', 'Lips'),
]);

function rowTeeth(P, line, dirDown, hMax, isLower, seed) {
  const r = rng(seed), n = Math.max(2, Math.round(isLower ? P.teethN * 0.85 : P.teethN)), x0 = line[0][0] * 0.88, x1 = line[line.length - 1][0] * 0.88;
  const yAt = x => { for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i]; if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0])); } return line[0][1]; };
  const dirt = P.teethDirt, tc = mix(P.teethCol, '#c8a850', dirt * 0.55), lc2 = adj(tc, -0.25);
  let s = '';
  for (let i = 0; i < n; i++) {
    const rv = r(), rv2 = r(), rv3 = r(), rv4 = r();
    if (rv < P.teethMissing * 0.45) { if (rv2 < 0.5 && P.teethMissing > 0.2) { /* broken stub */ const xa = lerp(x0, x1, i / n), xb = lerp(x0, x1, (i + 1) / n), y = yAt((xa + xb) / 2), h = hMax * 0.3; s += `<path d="${poly([[xa + 0.6, y], [xb - 0.6, y], [xb - 1, y + dirDown * h * 0.7], [(xa + xb) / 2, y + dirDown * h], [xa + 1, y + dirDown * h * 0.5]])}" fill="${tc}" stroke="${lc2}" stroke-width="0.4"/>`; } continue; }
    const xa = lerp(x0, x1, i / n) + 0.5, xb = lerp(x0, x1, (i + 1) / n) - 0.5, xm = (xa + xb) / 2, y = yAt(xm);
    const isFang = P.fangs > 0.03 && (i === Math.round(n * 0.2) || i === Math.round(n * 0.8) - 1);
    let h = hMax * (1 + (rv3 - 0.5) * P.teethRand * 1.2) * (isFang ? 1 + P.fangs * 1.8 : 1);
    if (isLower) h *= 0.85;
    const sharp = P.mouthIn === 'monster' ? Math.max(P.teethSharp, 0.8) : isFang ? Math.max(P.teethSharp, 0.85) : P.teethSharp;
    const k = dirDown, slope = (yAt(xm + 1) - yAt(xm - 1)) / 2, rot = (rv4 - 0.5) * P.teethCrooked * 30 + (Math.atan(slope) * 180 / Math.PI) * (P.teethFollow ?? 1), oy = (rv2 - 0.5) * P.teethCrooked * hMax * 0.4, re = hMax * 0.45;      // re: the root goes up under the gum / lip
    const pts = sharp > 0.5 ? [[xa, y - k * re], [xb, y - k * re], [xb, y], [xm + (xb - xa) * 0.1, y + k * h], [xa, y]] : [[xa, y - k * re], [xb, y - k * re], [xb, y + k * h * (1 - sharp * 0.6) - k * 1], [xm, y + k * h], [xa, y + k * h * (1 - sharp * 0.6) - k * 1]];
    const d = sharp > 0.5 ? poly(pts) : curve(pts, true, [0, 0, 1, 1, 1]);
    s += `<path d="${d}" fill="${tc}" stroke="${lc2}" stroke-width="0.5" transform="rotate(${f(rot)} ${f(xm)} ${f(y)}) translate(0 ${f(oy)})"/>`;
    if (dirt > 0.25 && rv2 < dirt) s += `<circle cx="${f(xm + (rv - 0.5) * 2)}" cy="${f(y + k * h * 0.25)}" r="${f(0.6 + dirt)}" fill="#7a5a2a" opacity="${f(dirt * 0.7)}"/>`;
  }
  return s;
}

function lipsAndMouth(P, G, lc) {
  const LN = X.ln(P, 'lips', lc, 1); lc = LN.c;
  const my = G.my, mw = G.mw, hw = mw / 2, o = [];
  const cu = P.corners * 9, up = 9 * P.lipUp + 0.5, lo = 11 * P.lipLow + 0.5, bow = P.bow;
  const op = P.mouthOpen * (8 + mw * 0.12), rnd = P.openRound;
  const sk = P.mouthAsym * 3;
  const L = [-hw * (1 - rnd * 0.25 * Math.min(1, P.mouthOpen * 2)), my - cu - sk], R = [hw * (1 - rnd * 0.25 * Math.min(1, P.mouthOpen * 2)), my - cu + sk];
  const lipU = adj(P.lipCol, -0.08), lipL = adj(P.lipCol, 0.04);
  const upPts = [L, [-hw * 0.55, my - up * 0.75], [-hw * 0.2, my - up - 0.5], [0, my - up + bow * 3.2], [hw * 0.2, my - up - 0.5], [hw * 0.55, my - up * 0.75], R];
  const lineU = [L, [-hw * 0.5, my + 0.5 - cu * 0.3 - op * 0.3 * rnd], [0, my + 1.2 - cu * 0.1 - op * 0.45 * rnd], [hw * 0.5, my + 0.5 - cu * 0.3 - op * 0.3 * rnd], R];
  const lineL = lineU.map((p, i) => (i === 0 || i === 4 ? p : [p[0], p[1] + op * (i === 2 ? 1 : 0.8) * (1 + rnd * 0.4) + op * 0.45 * rnd * (i === 2 ? 1 : 0.7)]));
  const loPts = [R, [hw * 0.6, lineL[3][1] + lo * 0.75], [0, lineL[2][1] + lo], [-hw * 0.6, lineL[1][1] + lo * 0.75], L];
  let tensU = [1, 1, 1, 1 - 0.8 * bow, 1, 1, 1], loC = loPts[2];
  // ✏ drawn lips (round 2): the right half's outline points from the lip pad, the left mirrored (Symmetry) or its own; (u, v) in half-mouth widths
  const oo = lineL[2][1] - my, dU = [[0, (-up + bow * 3.2) / hw], [0.2, (-up - 0.5) / hw], [0.55, (-up * 0.75) / hw]], dL = [[0.6, (lineL[3][1] - lineL[2][1] + lo * 0.75) / hw], [0, lo / hw]];
  G.lipInfo = { hw, my, oo, dU, dL, L, R, lineU, lineL };
  if (P.lipShape === 'drawn') {
    const ok = a => Array.isArray(a) && a.length >= 2, RU = ok(P.lipU) ? P.lipU : dU, RL = ok(P.lipL) ? P.lipL : dL, sym = P.lipSym !== 'off';
    const LUh = sym ? RU : ok(P.lipUL) ? P.lipUL : RU, LLh = sym ? RL : ok(P.lipLL) ? P.lipLL : RL;
    const pu = (q, s) => [s * q[0] * hw, my + q[1] * hw], pl = (q, s) => [s * q[0] * hw, my + oo + q[1] * hw];
    upPts.length = 0; upPts.push(L, ...LUh.slice(1).reverse().map(q => pu(q, -1)), pu(RU[0], 1), ...RU.slice(1).map(q => pu(q, 1)), R);
    loPts.length = 0; loPts.push(R, ...RL.map(q => pl(q, 1)), ...LLh.slice(0, -1).reverse().map(q => pl(q, -1)), L);
    tensU = null; loC = pl(RL[RL.length - 1], 1);
  }
  const lw = (0.8 + P.outline * 1.4) * LN.k, LG = X.grad(P, 'lp', 'lpg', P.lipCol);
  if (LG.defs) o.push(`<defs>${LG.defs}</defs>`);
  // inside
  if (op > 0.5) {
    const inside = curve([...lineU, ...lineL.slice(1, 4).reverse()], true);
    const mi = P.mouthIn, ins = mi === 'monster' ? adj(P.insideCol, -0.08) : P.insideCol;
    o.push(`<clipPath id="mo"><path d="${inside}"/></clipPath><path d="${inside}" fill="${ins}"/>`);
    const g = [`<g clip-path="url(#mo)">`];
    if (mi === 'detailed' || mi === 'monster') g.push(`<ellipse cx="0" cy="${f(lineU[2][1] + op * 0.55)}" rx="${f(hw * 0.5)}" ry="${f(op * 0.45)}" fill="#000" opacity="0.35" filter="url(#soft)"/>`);
    const tsz = 0.4 + P.tongueSize * 0.8;
    g.push(`<ellipse cx="0" cy="${f(lineL[2][1] + 2 - op * 0.05)}" rx="${f(hw * 0.6 * tsz)}" ry="${f(op * 0.45 * tsz + 2)}" fill="${P.tongueCol}"/>`);
    if (mi === 'detailed') g.push(stroke([[0, lineL[2][1] - op * 0.25 * tsz], [0, lineL[2][1] + 2]], 0.6, 0.2, adj(P.tongueCol, -0.2), 0.8));
    if (mi === 'simple') {
      const th = Math.max(2, op * (0.25 + P.teethH * 0.5));
      g.push(`<path d="${poly([...dense(lineU, false, null, 6), ...dense(lineU, false, null, 6).reverse().map(p => [p[0], p[1] + th])])}" fill="${mix(P.teethCol, '#c8a850', P.teethDirt * 0.55)}"/>`);
      if (P.lowerTeeth > 0.05) g.push(`<path d="${poly([...dense(lineL, false, null, 6), ...dense(lineL, false, null, 6).reverse().map(p => [p[0], p[1] - th * 0.8 * P.lowerTeeth])])}" fill="${mix(P.teethCol, '#c8a850', P.teethDirt * 0.55)}"/>`);
      if (P.fangs > 0.03) for (const s of [-1, 1]) { const x = s * hw * 0.42, y = lineU[1][1] + th * 0.6; g.push(`<path d="${poly([[x - 2.5, y - th], [x + 2.5, y - th], [x, y + op * 0.4 * P.fangs]])}" fill="${P.teethCol}"/>`); }
    } else if (mi === 'detailed' || mi === 'monster') {
      const uL = dense(lineU, false, null, 8), lL = dense(lineL, false, null, 8), hMax = op * (0.2 + P.teethH * 0.5);
      const gumOn = P.gums > 0.02 && mi === 'detailed', gOff = gumOn ? hMax * 0.38 * P.gums : 0;
      g.push(rowTeeth(P, uL.map(p => [p[0], p[1] + gOff]), 1, hMax, false, 41));
      const loOn = P.lowerTeeth > 0.05 || mi === 'monster', lOff = gumOn && loOn ? hMax * 0.22 * P.gums : 0;
      if (loOn) g.push(rowTeeth(P, lL.map(p => [p[0], p[1] - lOff]), -1, hMax * Math.max(P.lowerTeeth, mi === 'monster' ? 0.8 : 0), true, 77));
      // the gums go OVER the teeth (round 2): the teeth's tops are behind them; the edge arches over each tooth
      if (gumOn) {
        const nT = Math.max(2, Math.round(P.teethN)), x0 = uL[0][0] * 0.88, x1 = uL[uL.length - 1][0] * 0.88, sc = P.gumScallop ?? 0.5;
        const edge = (line, off, dir, n, a, b) => line.map(p => { const u = clamp((p[0] - a) / (b - a || 1), 0, 1), arch = Math.abs(Math.sin(Math.PI * n * u)); return [p[0], p[1] + dir * (off + hMax * 0.2 * (1 - sc * 0.8 * arch))]; });
        g.push(`<path d="${curve([...uL, ...edge(uL, gOff, 1, nT, x0, x1).reverse()], true)}" fill="${P.gumCol}"/>`);
        if (loOn) { const n2 = Math.max(2, Math.round(nT * 0.85)), a = lL[0][0] * 0.88, b = lL[lL.length - 1][0] * 0.88; g.push(`<path d="${curve([...lL, ...edge(lL, lOff, -1, n2, a, b).reverse()], true)}" fill="${P.gumCol}"/>`); }
      }
    }
    g.push('</g>');
    o.push(g.join(''));
  }
  // lips
  if (P.lipFill > 0.02) {
    o.push(`<path d="${curve([...upPts, ...lineU.slice(1, 4).reverse()], true, tensU ? [...tensU, 1, 1, 1] : null)}" fill="${LG.defs ? LG.fill : lipU}" opacity="${f(P.lipFill)}"/>`);
    o.push(`<path d="${curve([...lineL, ...loPts.slice(1, -1)], true)}" fill="${LG.defs ? LG.fill : lipL}" opacity="${f(P.lipFill)}"/>`);
    if (P.detail > 0.3) o.push(`<ellipse cx="${f(hw * 0.12)}" cy="${f(lineL[2][1] + lo * 0.45)}" rx="${f(hw * 0.32)}" ry="${f(lo * 0.18)}" fill="#fff" opacity="${f(0.22 * P.lipFill * P.detail)}"/>`);
  }
  if (lw > 0.02) o.push(stroke(lineU, lw * 0.5, lw * 0.5, lc, 1, 0.12, 0.12));
  o.push(stroke(lineU.slice(1, 4), lw * 0.9, lw * 0.9, lc, 0.9, 0.35, 0.35));
  if (op > 0.5) o.push(stroke(lineL, lw * 0.6, lw * 0.6, lc, 0.9, 0.15, 0.15));
  if (P.lipLine > 0.02) { o.push(stroke(upPts, 0.25, 0.25 + lw * 0.35, lc, P.lipLine * 0.55, 0.2, 0.2, tensU)); o.push(stroke(loPts.slice(1, -1), 0.2, lw * 0.5, lc, P.lipLine * 0.45, 0.3, 0.3)); }
  if (P.detail > 0.3) for (const s of [-1, 1]) { const c = s < 0 ? L : R; o.push(stroke([[c[0] - s * 1, c[1] - 1], [c[0] + s * 2.5, c[1] - 1.5 - P.corners * 2]], 0.6, 0.2, lc, 0.6 * P.detail, 0.2, 0.6)); }
  // tongue out (over the lower lip)
  if (op > 0.5 && P.tongueOut > 0.03) { const tl = lineL[2][1] + lo + 18 * P.tongueOut, tw = hw * 0.42 * (0.6 + P.tongueSize * 0.6); const d = curve([[-tw, lineL[2][1] - 2], [-tw * 1.05, lerp(lineL[2][1], tl, 0.6)], [0, tl], [tw * 1.05, lerp(lineL[2][1], tl, 0.6)], [tw, lineL[2][1] - 2]], true); o.push(`<path d="${d}" fill="${P.tongueCol}" stroke="${lc}" stroke-width="${f(lw * 0.6)}"/>` + stroke([[0, lineL[2][1] + 2], [0, tl - 5]], 0.7, 0.2, adj(P.tongueCol, -0.2), 0.8)); }
  if (P.shade !== 'none') o.push(`<path d="${curve([[-hw * 0.45, loC[1] + 3], [0, loC[1] + 6.5], [hw * 0.45, loC[1] + 3], [0, loC[1] + 2.5]], true)}" fill="${X.shadeColour(P)}" opacity="0.6"${P.shade === 'soft' ? ' filter="url(#soft)"' : ''}/>`);
  G.lipShape = curve([...upPts, ...loPts.slice(1, -1)], true);
  return o.join('');
}

/** The lip pad's numbers (the mouth's half width, the default outline points...) for this face. */
X.lipInfo = function (P0) { const P = X.derive(P0), G2 = Object.assign({}, X.geom(P)); lipsAndMouth(P, G2, '#000'); return G2.lipInfo; };
X.drawMouth = function (P, G, lc) {
  const fr = { cx: 0, cy: G.my + 2, size: G.mw * 1.5 };
  const G2 = Object.assign({}, G), prov = lipsAndMouth(P, G2, lc);
  fr.mask = G2.lipShape; G.lipShape = G2.lipShape;      // the lips' outline (a shade can be clipped by it)
  let o = `<ellipse cx="0" cy="${f(G.my + 2)}" rx="${f(G.mw * 0.6)}" ry="${f(10 + 8 * P.lipLow + P.mouthOpen * 10)}" fill="transparent"/>` + X.artLayer(P, 'mouth', 'pre', fr);
  if (X.artMode(P, 'mouth') !== 'replace') o += prov;
  return o + X.artLayer(P, 'mouth', 'post', fr);
};
})(FCX);

}
