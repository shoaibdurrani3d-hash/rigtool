// @ts-nocheck
// Face Creator engine - eyes (the approved mockup v3 engine, plain JS kept as is)
export function install(FCX: any): void {
// Tooner Face Creator v2 - eyes: lid-curve eyes (4/6/8 points), circle, round-corner, Ghibli, kawaii
(function (X) {
'use strict';
const { lerp, clamp, f, P2, adj, mix, crSegs, dSegs, sample, curve, dense, poly, ribbon, tp, stroke, rng, glowFilter } = X;
const T = (...t) => P => t.includes(P.eyeType);
const LIDS = T('lid curves', 'Ghibli', 'kawaii');
X.def('Eyes', [
  { h: 'Eye type', k: 'eyeType', l: 'Type', t: 's', o: ['lid curves', 'circle', 'round corners', 'black dot', 'Ghibli', 'kawaii'], d: 'lid curves' },
  { h: 'Black dot eye', k: 'dotW', l: 'Dot width', t: 'r', a: 0.3, b: 2, d: 1, lo: 'thin', hi: 'wide', vis: T('black dot') },
  { k: 'dotH', l: 'Dot height', t: 'r', a: 0.3, b: 2, d: 1.15, lo: 'flat', hi: 'tall', vis: T('black dot') },
  { k: 'dotCol', l: 'Dot colour', t: 'c', d: '#141012', sw: ['#141012', '#3a2318', '#2a3a6a', '#6a2a3a'], vis: T('black dot') },
  { h: 'Size & place', k: 'eyeSize', l: 'Eye size', t: 'r', a: 0.5, b: 2.6, d: 1, lo: 'small', hi: 'huge (chibi)' },
  { k: 'eyeW', l: 'Eye width', t: 'r', a: 0.6, b: 1.6, d: 1, lo: 'narrow', hi: 'wide' },
  { k: 'eyeOpen', l: 'Eye opening', t: 'r', a: 0.12, b: 1.5, d: 0.56, lo: 'slit', hi: 'circle' },
  { k: 'eyeSpace', l: 'Eye spacing', t: 'r', a: 0.6, b: 1.5, d: 1, lo: 'close', hi: 'far' },
  { k: 'eyeY', l: 'Eye height', t: 'r', a: -0.5, b: 0.8, d: 0, lo: 'up', hi: 'down' },
  { k: 'eyeTilt', l: 'Corner tilt', t: 'r', a: -1, b: 1, d: 0.12, lo: 'sad (down)', hi: 'cat (up)' },
  { k: 'eyeRot', l: 'Spin (both eyes)', t: 'r', a: -30, b: 30, d: 0, lo: 'in', hi: 'out' },
  { h: 'Upper lid', k: 'upMode', l: 'Upper curve', t: 's', o: ['arch', 'curve + side', 'curve + side + sharp'], d: 'arch', vis: LIDS },
  { k: 'upH', l: 'Top curve height', t: 'r', a: 0, b: 1.6, d: 1, lo: 'flat', hi: 'high', vis: LIDS },
  { k: 'upSide', l: 'Top curve side', t: 'r', a: -1, b: 1, d: 0.1, lo: 'inner', hi: 'outer', vis: P => LIDS(P) && P.upMode !== 'arch' },
  { k: 'upSharp', l: 'Top sharp point', t: 'r', a: 0, b: 1, d: 0.6, lo: 'smooth', hi: 'sharp', vis: P => LIDS(P) && P.upMode === 'curve + side + sharp', max: 1 },
  { k: 'lidTop', l: 'Top fullness', t: 'r', a: 0, b: 1, d: 0.55, lo: 'thin', hi: 'full', vis: LIDS },
  { h: 'Lower lid', k: 'loMode', l: 'Lower curve', t: 's', o: ['arch', 'curve + side', 'curve + side + sharp'], d: 'arch', vis: LIDS },
  { k: 'loH', l: 'Bottom curve depth', t: 'r', a: 0, b: 1.6, d: 1, lo: 'flat', hi: 'deep', vis: LIDS },
  { k: 'loSide', l: 'Bottom curve side', t: 'r', a: -1, b: 1, d: 0, lo: 'inner', hi: 'outer', vis: P => LIDS(P) && P.loMode !== 'arch' },
  { k: 'loSharp', l: 'Bottom sharp point', t: 'r', a: 0, b: 1, d: 0.6, lo: 'smooth', hi: 'sharp', vis: P => LIDS(P) && P.loMode === 'curve + side + sharp', max: 1 },
  { k: 'lidLow', l: 'Bottom fullness', t: 'r', a: 0, b: 1, d: 0.42, lo: 'thin', hi: 'full', vis: LIDS },
  { h: 'Corners & extra points', k: 'eyePts', l: 'Points', t: 's', o: ['4 points', '6 points', '8 points'], d: '4 points', vis: T('lid curves') },
  { k: 'innerRound', l: 'Inner corner', t: 'r', a: 0, b: 1, d: 0.25, lo: 'pointed', hi: 'round', vis: LIDS, max: 1.2 },
  { k: 'outerRound', l: 'Outer corner', t: 'r', a: 0, b: 1, d: 0.12, lo: 'pointed', hi: 'round', vis: LIDS, max: 1.2 },
  { k: 'lidSmT', l: 'Upper lid smoothness', t: 'r', a: 0, b: 1, d: 0, lo: 'as drawn', hi: 'smooth', max: 1, vis: P => P.eyeType !== 'circle' && P.eyeType !== 'round corners' },
  { k: 'lidSmB', l: 'Lower lid smoothness', t: 'r', a: 0, b: 1, d: 0, lo: 'as drawn', hi: 'smooth', max: 1, vis: P => P.eyeType !== 'circle' && P.eyeType !== 'round corners' },
  { k: 'innerY', l: 'Inner corner height', t: 'r', a: -1, b: 1, d: 0.15, lo: 'up', hi: 'down', vis: LIDS },
  { k: 'up1', l: 'Top point 1', t: 'r', a: -1, b: 1, d: 0, lo: 'down', hi: 'up', vis: P => P.eyeType === 'lid curves' && P.eyePts !== '4 points' },
  { k: 'up2', l: 'Top point 2', t: 'r', a: -1, b: 1, d: 0, lo: 'down', hi: 'up', vis: P => P.eyeType === 'lid curves' && P.eyePts !== '4 points' },
  { k: 'up3', l: 'Top point 3', t: 'r', a: -1, b: 1, d: 0, lo: 'down', hi: 'up', vis: P => P.eyeType === 'lid curves' && P.eyePts === '8 points' },
  { k: 'lo1', l: 'Bottom point 1', t: 'r', a: -1, b: 1, d: 0, lo: 'up', hi: 'down', vis: P => P.eyeType === 'lid curves' && P.eyePts !== '4 points' },
  { k: 'lo2', l: 'Bottom point 2', t: 'r', a: -1, b: 1, d: 0, lo: 'up', hi: 'down', vis: P => P.eyeType === 'lid curves' && P.eyePts !== '4 points' },
  { k: 'lo3', l: 'Bottom point 3', t: 'r', a: -1, b: 1, d: 0, lo: 'up', hi: 'down', vis: P => P.eyeType === 'lid curves' && P.eyePts === '8 points' },
  { k: 'ptSharp', l: 'Point corners', t: 'r', a: 0, b: 1, d: 0, lo: 'smooth', hi: 'sharp', vis: P => P.eyeType === 'lid curves' && P.eyePts !== '4 points', max: 1 },
  { h: 'Circle eye', k: 'circW', l: 'Circle width', t: 'r', a: 0.5, b: 1.5, d: 1, lo: 'narrow', hi: 'wide', vis: T('circle') },
  { k: 'circH', l: 'Circle height', t: 'r', a: 0.5, b: 1.5, d: 1.05, lo: 'flat', hi: 'tall', vis: T('circle') },
  { h: 'Lid covers (top + bottom)', k: 'lidCovT', l: 'Top lid cover', t: 'r', a: 0, b: 1, d: 0, lo: 'open', hi: 'closed', min: 0, max: 1 },
  { k: 'lidCurT', l: 'Top lid curve', t: 'r', a: -1, b: 1, d: 0.3, lo: 'dips down', hi: 'arches up', vis: P => P.lidCovT > 0.01 },
  { k: 'lidAngT', l: 'Top lid angle', t: 'r', a: -1, b: 1, d: 0, lo: 'inner down (angry)', hi: 'outer down (sad)', vis: P => P.lidCovT > 0.01 },
  { k: 'lidCovB', l: 'Bottom lid cover', t: 'r', a: 0, b: 1, d: 0, lo: 'open', hi: 'closed', min: 0, max: 1 },
  { k: 'lidCurB', l: 'Bottom lid curve', t: 'r', a: -1, b: 1, d: 0.3, lo: 'sags down', hi: 'pushes up (smile)', vis: P => P.lidCovB > 0.01 },
  { k: 'lidAngB', l: 'Bottom lid angle', t: 'r', a: -1, b: 1, d: 0, lo: 'inner up', hi: 'outer up', vis: P => P.lidCovB > 0.01 },
  { k: 'coverLine', l: 'Lid cover line', t: 'r', a: 0, b: 3, d: 1, lo: 'none', hi: 'thick', raw: 1, vis: P => P.lidCovT > 0.01 || P.lidCovB > 0.01 },
  { k: 'lidCol', l: 'Lid colour', t: 'c', d: '', auto: 1, sw: ['#e8b8a0', '#c890c0', '#8ab0d8', '#5a3a5a', '#2a2a2a'], vis: P => P.lidCovT > 0.01 || P.lidCovB > 0.01 },
  { h: 'Round-corner eye', k: 'rrW', l: 'Box width', t: 'r', a: 0.5, b: 1.5, d: 1, lo: 'narrow', hi: 'wide', vis: T('round corners') },
  { k: 'rrH', l: 'Box height', t: 'r', a: 0.3, b: 1.5, d: 0.8, lo: 'flat', hi: 'tall', vis: T('round corners') },
  { k: 'rrR', l: 'Corner radius', t: 'r', a: 0, b: 1, d: 0.45, lo: 'square', hi: 'round', vis: T('round corners'), max: 1 },
  { k: 'rrSkew', l: 'Slant', t: 'r', a: -1, b: 1, d: 0, lo: 'in', hi: 'out', vis: T('round corners') },
  { h: 'Ghibli eye', k: 'gbPupilW', l: 'Pupil width', t: 'r', a: 0.3, b: 1.5, d: 0.85, lo: 'thin', hi: 'wide', vis: T('Ghibli') },
  { k: 'gbPupilH', l: 'Pupil height', t: 'r', a: 0.4, b: 1.6, d: 1.2, lo: 'short', hi: 'tall', vis: T('Ghibli') },
  { k: 'gbShine', l: 'Shine size', t: 'r', a: 0, b: 1, d: 0.55, lo: 'none', hi: 'big', vis: T('Ghibli') },
  { k: 'gbLash', l: 'Lash line weight', t: 'r', a: 0, b: 1, d: 0.7, lo: 'thin', hi: 'bold', vis: T('Ghibli') },
  { k: 'gbFlick', l: 'Outer flick', t: 'r', a: 0, b: 1, d: 0.5, lo: 'none', hi: 'long', vis: T('Ghibli') },
  { k: 'gbLower', l: 'Lower line', t: 'r', a: 0, b: 1, d: 0.4, lo: 'none', hi: 'long', vis: T('Ghibli') },
  { k: 'gbWhite', l: 'White of eye', t: 'r', a: 0, b: 1, d: 1, lo: 'hidden', hi: 'white', vis: T('Ghibli'), max: 1 },
  { h: 'Kawaii eye', k: 'kwSparkles', l: 'Sparkles', t: 'r', a: 0, b: 6, d: 3, step: 1, lo: '0', hi: '6', vis: T('kawaii') },
  { k: 'kwShape', l: 'Sparkle shape', t: 's', o: ['circle', 'star', 'heart'], d: 'star', vis: T('kawaii') },
  { k: 'kwGrad', l: 'Iris gradient', t: 'r', a: 0, b: 1, d: 0.8, lo: 'flat', hi: 'strong', vis: T('kawaii') },
  { k: 'kwBigShine', l: 'Big shine', t: 'r', a: 0, b: 1, d: 0.7, lo: 'small', hi: 'big', vis: T('kawaii') },
  { k: 'kwWing', l: 'Top lash wing', t: 'r', a: 0, b: 1, d: 0.6, lo: 'none', hi: 'long', vis: T('kawaii') },
  { k: 'kwLowLash', l: 'Lower lashes', t: 'r', a: 0, b: 6, d: 3, step: 1, lo: '0', hi: '6', vis: T('kawaii') },
  { h: 'Iris & pupil', k: 'irisS', l: 'Iris size', t: 'r', a: 0.25, b: 1, d: 0.44, lo: 'small (human)', hi: 'fills eye' },
  { k: 'irisSX', l: 'Iris width', t: 'r', a: 0.5, b: 1.5, d: 1, lo: 'narrow', hi: 'wide' },
  { k: 'irisSY', l: 'Iris height', t: 'r', a: 0.5, b: 1.5, d: 1, lo: 'short', hi: 'tall' },
  { k: 'irisX', l: 'Look left / right', t: 'r', a: -1, b: 1, d: 0, lo: 'in', hi: 'out', keep: 1 },
  { k: 'irisY', l: 'Look up / down', t: 'r', a: -1, b: 1, d: 0, lo: 'up', hi: 'down', keep: 1 },
  { k: 'irisStyle', l: 'Iris drawing', t: 's', o: ['flat', 'ring', 'manga', 'realistic'], d: 'ring' },
  { k: 'pupil', l: 'Pupil size', t: 'r', a: 0, b: 0.9, d: 0.42, lo: 'none', hi: 'big', max: 1.6 },
  { k: 'pupilSX', l: 'Pupil width', t: 'r', a: 0.3, b: 1.5, d: 1, lo: 'narrow', hi: 'wide' },
  { k: 'pupilSY', l: 'Pupil height', t: 'r', a: 0.3, b: 1.5, d: 1, lo: 'short', hi: 'tall' },
  { k: 'pupilShape', l: 'Pupil shape', t: 's', o: ['round', 'slit', 'cross', 'star', 'heart', 'ring'], d: 'round' },
  { k: 'shine', l: 'Shine dots', t: 'r', a: 0, b: 3, d: 1, step: 1, lo: '0', hi: '3' },
  { k: 'shineSize', l: 'Shine size', t: 'r', a: 0, b: 1, d: 0.4, lo: 'small', hi: 'big' },
  { h: 'Glow', k: 'irisGlowIn', l: 'Iris inner glow', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'strong' },
  { k: 'irisGlowOut', l: 'Iris outer glow', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'strong' },
  { k: 'irisGlowR', l: 'Iris glow radius', t: 'r', a: 0.5, b: 8, d: 2.5, lo: 'tight', hi: 'wide', raw: 1 },
  { k: 'irisGlowCol', l: 'Iris glow colour', t: 'c', d: '#ffe08a', sw: ['#ffe08a', '#7af5ff', '#ff5a5a', '#9aff7a', '#d08aff', '#ffffff'] },
  { k: 'pupilGlowIn', l: 'Pupil inner glow', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'strong' },
  { k: 'pupilGlowOut', l: 'Pupil outer glow', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'strong' },
  { k: 'pupilGlowR', l: 'Pupil glow radius', t: 'r', a: 0.5, b: 8, d: 2, lo: 'tight', hi: 'wide', raw: 1 },
  { k: 'pupilGlowCol', l: 'Pupil glow colour', t: 'c', d: '#ff3a3a', sw: ['#ff3a3a', '#ffe08a', '#7af5ff', '#9aff7a', '#d08aff', '#ffffff'] },
  { k: 'eyeGlow', l: 'Whole-eye glow (outside)', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'strong' },
  { k: 'eyeGlowCol', l: 'Whole-eye glow colour', t: 'c', d: '#ff3a3a', sw: ['#ff3a3a', '#ffe08a', '#7af5ff', '#9aff7a', '#d08aff'] },
  { h: 'Eye lines', k: 'eyeBorder', l: 'Eye border (all eye lines)', t: 'r', a: 0, b: 3, d: 1, lo: 'none', hi: 'thick', raw: 1 },
  { k: 'lowLash', l: 'Lower lashes', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'long' },
  { k: 'lowLashN', l: 'Lower lash count', t: 'r', a: 1, b: 8, d: 4, step: 1, lo: '1', hi: '8', vis: P => P.lowLash > 0.01, min: 1, max: 16 },
  { h: 'Lids & lashes', k: 'hooded', l: 'Hooded lid', t: 'r', a: 0, b: 1, d: 0.12, lo: 'open', hi: 'sleepy' },
  { k: 'lidLine', l: 'Lash line weight', t: 'r', a: 0, b: 1, d: 0.5, lo: 'thin', hi: 'bold' },
  { k: 'lashes', l: 'Lashes', t: 'r', a: 0, b: 1, d: 0.3, lo: 'none', hi: 'long' },
  { k: 'lowerLine', l: 'Lower lid line', t: 'r', a: 0, b: 1, d: 0.4, lo: 'none', hi: 'strong' },
  { k: 'crease', l: 'Lid crease', t: 'r', a: 0, b: 1, d: 0.4, lo: 'none', hi: 'strong' },
  { k: 'bags', l: 'Under-eye bags', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'strong' },
  { h: 'Eye colours', k: 'eyeCol', l: 'Iris', t: 'c', d: '#5a3a24', sw: ['#3b2416', '#5a3a24', '#8a6a3a', '#5f7f3a', '#3f7fa0', '#6aa6d8', '#7a7f88', '#b0302a', '#8a4fc8', '#e8c020'] },
  { k: 'pupilCol', l: 'Pupil', t: 'c', d: '#120c0a', sw: ['#120c0a', '#ffffff', '#b0302a', '#1a2a6a'] },
  { k: 'sclera', l: 'Eye white', t: 'c', d: '#fbf8f4', sw: ['#fbf8f4', '#fff3d6', '#f0e6e6', '#e8f0f4', '#141012', '#c8e868', '#ffd84a', '#b0302a'] },
  { k: 'veins', l: 'Blood veins', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'many' },
  { k: 'veinCol', l: 'Vein colour', t: 'c', d: '#d23a3a', sw: ['#d23a3a', '#8a1a2a', '#6a3ad2', '#2a8a3a'] },
  { k: 'lashCol', l: 'Lash line', t: 'c', d: '', auto: 1, sw: ['#141012', '#3a2318', '#6a2a5a', '#2a3a6a'] },
  ...X.gradSchema('sc', 'Eye white'),
  ...X.gradSchema('ir', 'Iris'),
]);

// ---- lid-curve shape (4, 6 or 8 points) ----
function lidShape(P, G, hoodK) {
  const ew = G.ew, eh = G.eh, hw = ew / 2, tilt = P.eyeTilt;
  const inner = [-hw, eh * 0.06 + P.innerY * eh * 0.12 + tilt * eh * 0.12], outer = [hw, -tilt * eh * 0.42];
  const n = P.eyeType === 'lid curves' ? ({ '6 points': 2, '8 points': 3 }[P.eyePts] || 1) : 1;
  const uh = eh * lerp(0.62, 0.5, P.lidLow) * P.upH, lh = eh * lerp(0.38, 0.5, P.lidLow) * P.loH;
  const side = (mode, s) => (mode === 'arch' ? 0 : s), sharp = (mode, s) => (mode === 'curve + side + sharp' ? s : 0);
  const us = side(P.upMode, P.upSide), ls = side(P.loMode, P.loSide), ush = sharp(P.upMode, P.upSharp), lsh = sharp(P.loMode, P.loSharp);
  const hood = clamp(P.hooded, 0, 1) * hoodK;
  const lidPts = (H, s, up, offs) => {
    const o = [];
    for (let i = 1; i <= n; i++) {
      let t = n === 1 ? 0.5 + s * 0.34 : i / (n + 1) + s * 0.16 * Math.sin(Math.PI * i / (n + 1));
      t = clamp(t, 0.08, 0.92);
      const x = lerp(inner[0], outer[0], t), by = lerp(inner[1], outer[1], t);
      const prof = n === 1 ? 1 : Math.pow(Math.sin(Math.PI * t), lerp(1.3, 0.35, up ? P.lidTop : P.lidLow));
      const off = (offs[i - 1] || 0) * eh * 0.3;
      o.push(up ? [x, by - H * prof * (1 - hood * 0.55) - off + hood * eh * 0.05] : [x, by + H * prof + off]);
    }
    return o;
  };
  const U = lidPts(uh, us, 1, [P.up1, P.up2, P.up3]), L = lidPts(lh, ls, 0, [P.lo1, P.lo2, P.lo3]);
  const pts = [inner, ...U, outer, ...L.slice().reverse()];
  const pk = (full, sh) => (n === 1 ? lerp(0.55, 1.7, full) * (1 - sh) : lerp(0.6, 1.25, full) * (1 - P.ptSharp));
  const tens = [lerp(0, 1.1, P.innerRound), ...U.map(() => pk(P.lidTop, ush)), lerp(0, 1.1, P.outerRound), ...L.map(() => pk(P.lidLow, lsh))];
  const segs = crSegs(pts, true, tens);
  const smT = clamp(P.lidSmT || 0, 0, 1), smB = clamp(P.lidSmB || 0, 0, 1);
  if (smT < 0.01 && smB < 0.01) return { pts, tens, segs, path: dSegs(segs, true), up: sample(segs.slice(0, n + 1), 10), lo: sample(segs.slice(n + 1), 10), inner, outer, n };
  // Lid smoothness: the lid outline is resampled and relaxed (Taubin smoothing keeps its size): bumps and pointed corners round off.
  const upS = sample(segs.slice(0, n + 1), Math.ceil(16 / (n + 1))), loS = sample(segs.slice(n + 1), Math.ceil(16 / (n + 1))), nu = upS.length;
  let loop = [...upS, ...loS.slice(1, -1)].map(q => [q[0], q[1]]); const m = loop.length;
  const w = loop.map((_, i) => (i === 0 || i === nu - 1 ? (smT + smB) / 2 : i < nu ? smT : smB));
  for (let it = 0, nit = Math.round(4 + 36 * Math.max(smT, smB)); it < nit; it++) for (const k of [0.6, -0.63]) loop = loop.map((q, i) => { const a = loop[(i - 1 + m) % m], b = loop[(i + 1) % m], wk = w[i] * k; return [q[0] + ((a[0] + b[0]) / 2 - q[0]) * wk, q[1] + ((a[1] + b[1]) / 2 - q[1]) * wk]; });
  const sg = crSegs(loop, true, loop.map(() => 1));
  return { pts, tens, segs, path: dSegs(sg, true), up: loop.slice(0, nu), lo: [...loop.slice(nu - 1), loop[0]], inner, outer, n };
}
// circle / round-corner shapes
function boxShape(P, G) {
  const hw = G.ew / 2;
  if (P.eyeType === 'circle') {
    const rx = hw * P.circW, ry = hw * P.circH * clamp(P.eyeOpen / 0.56, 0.3, 2);
    const N = 48, pts = []; for (let i = 0; i < N; i++) { const a = Math.PI + i / N * Math.PI * 2; pts.push([Math.cos(a) * rx, Math.sin(a) * ry]); }
    return { rx, ry, path: poly(pts), up: pts.slice(0, N / 2 + 1), lo: pts.slice(N / 2).concat([pts[0]]) };
  }
  const w = hw * P.rrW, h = hw * P.rrH * clamp(P.eyeOpen / 0.56, 0.3, 2), r = Math.min(w, h) * P.rrR, sk = P.rrSkew * w * 0.25;
  const p = [[-w + sk, -h], [w + sk, -h], [w - sk, h], [-w - sk, h]];
  const d = `M${f(p[0][0] + r)} ${f(p[0][1])}L${f(p[1][0] - r)} ${f(p[1][1])}Q${P2(p[1])} ${f(p[1][0] - sk * r / h)} ${f(p[1][1] + r)}L${f(p[2][0] + sk * r / h)} ${f(p[2][1] - r)}Q${P2(p[2])} ${f(p[2][0] - r)} ${f(p[2][1])}L${f(p[3][0] + r)} ${f(p[3][1])}Q${P2(p[3])} ${f(p[3][0] + sk * r / h)} ${f(p[3][1] - r)}L${f(p[0][0] - sk * r / h)} ${f(p[0][1] + r)}Q${P2(p[0])} ${f(p[0][0] + r)} ${f(p[0][1])}Z`;
  return { rx: w, ry: h, path: d, up: [[-w - sk, 0], [-w + sk, -h], [w + sk, -h], [w - sk, 0]], lo: [[w - sk, 0], [w - sk, h], [-w - sk, h], [-w - sk, 0]] };
}

function pupilPath(shape, cx, cy, rx, ry) {
  if (shape === 'slit') return `M${f(cx)} ${f(cy - ry)}C${f(cx + rx * 0.5)} ${f(cy - ry * 0.4)} ${f(cx + rx * 0.5)} ${f(cy + ry * 0.4)} ${f(cx)} ${f(cy + ry)}C${f(cx - rx * 0.5)} ${f(cy + ry * 0.4)} ${f(cx - rx * 0.5)} ${f(cy - ry * 0.4)} ${f(cx)} ${f(cy - ry)}Z`;
  if (shape === 'cross') { const a = rx * 0.32, b = ry * 0.32; return poly([[cx - a, cy - ry], [cx + a, cy - ry], [cx + a, cy - b], [cx + rx, cy - b], [cx + rx, cy + b], [cx + a, cy + b], [cx + a, cy + ry], [cx - a, cy + ry], [cx - a, cy + b], [cx - rx, cy + b], [cx - rx, cy - b], [cx - a, cy - b]]); }
  if (shape === 'star') return star(cx, cy, rx, ry, 5, 0.45);
  if (shape === 'heart') return heart(cx, cy, rx, ry);
  return `M${f(cx - rx)} ${f(cy)}a${f(rx)} ${f(ry)} 0 1 0 ${f(rx * 2)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-rx * 2)} 0Z`;
}
function star(cx, cy, rx, ry, n, k) { const p = []; for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + i * Math.PI / n, r = i % 2 ? k : 1; p.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]); } return poly(p); }
function heart(cx, cy, rx, ry) { return `M${f(cx)} ${f(cy + ry)}C${f(cx - rx * 1.6)} ${f(cy - ry * 0.1)} ${f(cx - rx * 0.6)} ${f(cy - ry * 1.3)} ${f(cx)} ${f(cy - ry * 0.45)}C${f(cx + rx * 0.6)} ${f(cy - ry * 1.3)} ${f(cx + rx * 1.6)} ${f(cy - ry * 0.1)} ${f(cx)} ${f(cy + ry)}Z`; }
X.star = star; X.heart = heart;

function drawEye(P, G, id, lc, side) {
  const ew = G.ew, eh = G.eh, o = [], ty = P.eyeType, isBox = ty === 'circle' || ty === 'round corners';
  if (ty === 'black dot') return dotEye(P, G, id, lc, side);
  const lcol = P.lashCol || lc, EB = P.eyeBorder ?? 1;
  const S0 = isBox ? boxShape(P, G) : lidShape(P, G, 0), SH = isBox ? S0 : lidShape(P, G, 1);
  const shape = SH.path;
  const fr = { cx: 0, cy: 0, size: ew * 1.6, mask: shape, side };
  o.push(X.artLayer(P, 'eyes', 'pre', fr));
  if (X.artMode(P, 'eyes') === 'replace') return o.join('') + X.artLayer(P, 'eyes', 'post', fr);
  // glow filters
  const defs = [];
  if (P.irisGlowIn > 0.01 || P.irisGlowOut > 0.01) defs.push(glowFilter(`ig${id}`, P.irisGlowIn * 1.2, P.irisGlowOut * 1.6, P.irisGlowCol, P.irisGlowR));
  if (P.pupilGlowIn > 0.01 || P.pupilGlowOut > 0.01) defs.push(glowFilter(`pg${id}`, P.pupilGlowIn * 1.2, P.pupilGlowOut * 1.6, P.pupilGlowCol, P.pupilGlowR));
  if (P.eyeGlow > 0.01) defs.push(glowFilter(`eg${id}`, 0, P.eyeGlow * 2, P.eyeGlowCol, 3 + P.eyeGlow * 6));
  const ec = P.eyeCol, ecD = adj(ec, -0.22), ecL = adj(ec, 0.18, 0, 0.05);
  defs.push(`<clipPath id="ec${id}"><path d="${shape}"/></clipPath><radialGradient id="ir${id}" cx="0.5" cy="0.45" r="0.55"><stop offset="0.35" stop-color="${ecL}"/><stop offset="0.8" stop-color="${ec}"/><stop offset="1" stop-color="${ecD}"/></radialGradient><linearGradient id="im${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${adj(ec, -0.3 * (ty === 'kawaii' ? 0.5 + P.kwGrad : 1))}"/><stop offset="0.45" stop-color="${ec}"/><stop offset="1" stop-color="${adj(ec, 0.28 * (ty === 'kawaii' ? 0.5 + P.kwGrad : 1), 0, 0.1)}"/></linearGradient>`);
  o.push(`<defs>${defs.join('')}</defs>`);
  o.push(`<g${P.eyeGlow > 0.01 ? ` filter="url(#eg${id})"` : ''}>`);
  const whiteOp = ty === 'Ghibli' ? P.gbWhite : 1;
  const scG = X.grad(P, 'sc', `scg${id}`, P.sclera), irGr = X.grad(P, 'ir', `irg${id}`, P.eyeCol);
  if (scG.defs || irGr.defs) o.push(`<defs>${scG.defs}${irGr.defs}</defs>`);
  o.push(`<path d="${shape}" fill="${scG.fill}"${whiteOp < 1 ? ` opacity="${f(whiteOp)}"` : ''}/>`);
  const gi = [`<g clip-path="url(#ec${id})">`];
  gi.push(`<path d="${shape}" fill="${adj(P.skin, -0.05)}" opacity="0.15"/>`);
  if (P.veins > 0.02) { const r = rng(31), n = Math.round(4 + P.veins * 14); let s = ''; for (let i = 0; i < n; i++) { const sx = (r() < 0.5 ? -1 : 1) * ew * 0.5, sy = (r() - 0.5) * eh * 0.6, ex2 = sx * (0.35 + r() * 0.3), ey2 = sy + (r() - 0.5) * eh * 0.4; s += stroke([[sx, sy], [lerp(sx, ex2, 0.5) + (r() - 0.5) * 4, lerp(sy, ey2, 0.5) + (r() - 0.5) * 4], [ex2, ey2]], 0.25 + P.veins * 0.5, 0.05, P.veinCol, 0.45 + 0.5 * P.veins, 0.05, 0.6); } gi.push(s); }
  // iris + pupil
  const yTop = Math.min(...SH.up.map(p => p[1])), yBot = Math.max(...SH.lo.map(p => p[1])), Hh = Math.max(2, yBot - yTop), ycen = (yTop + yBot) / 2;
  let ir = clamp(P.irisS, 0.15, 1.3) * ew * 0.5, icx = P.irisX * ew * 0.28, icy = ycen + P.irisY * Hh * 0.3 + P.hooded * eh * 0.04;
  let irx = ir * P.irisSX, iry = ir * P.irisSY, st = P.irisStyle;
  if (ty === 'kawaii') { st = 'manga'; const k = 0.6 + P.irisS; iry = Hh * 0.5 * k * P.irisSY; irx = Math.min(ew * 0.42, iry * 0.86) * P.irisSX; ir = Math.max(irx, iry); icy = ycen + Hh * 0.04 + P.irisY * Hh * 0.3; }
  if (ty === 'Ghibli') { irx = ew * 0.16 * P.gbPupilW; iry = Hh * 0.46 * P.gbPupilH; st = 'ghibli'; ir = Math.max(irx, iry); }
  const irG = [];
  if (irGr.defs) irG.push(`<ellipse cx="${f(icx)}" cy="${f(icy)}" rx="${f(irx)}" ry="${f(iry)}" fill="${irGr.fill}"/><ellipse cx="${f(icx)}" cy="${f(icy)}" rx="${f(irx * 0.97)}" ry="${f(iry * 0.97)}" fill="none" stroke="${ecD}" stroke-width="${f(ir * 0.08)}"/>`);
  else if (st === 'flat') irG.push(`<ellipse cx="${f(icx)}" cy="${f(icy)}" rx="${f(irx)}" ry="${f(iry)}" fill="${ec}"/>`);
  else if (st === 'ring') irG.push(`<ellipse cx="${f(icx)}" cy="${f(icy)}" rx="${f(irx)}" ry="${f(iry)}" fill="url(#ir${id})"/><ellipse cx="${f(icx)}" cy="${f(icy)}" rx="${f(irx * 0.96)}" ry="${f(iry * 0.96)}" fill="none" stroke="${ecD}" stroke-width="${f(ir * 0.1)}"/>`);
  else if (st === 'manga') irG.push(`<ellipse cx="${f(icx)}" cy="${f(icy)}" rx="${f(irx * 0.86)}" ry="${f(iry * 1.04)}" fill="url(#im${id})"/><ellipse cx="${f(icx)}" cy="${f(icy)}" rx="${f(irx * 0.84)}" ry="${f(iry * 1.02)}" fill="none" stroke="${adj(ec, -0.35)}" stroke-width="${f(ir * 0.08)}"/>`);
  else if (st === 'ghibli') irG.push(`<ellipse cx="${f(icx)}" cy="${f(icy)}" rx="${f(irx)}" ry="${f(iry)}" fill="${adj(ec, -0.32)}"/>`);
  else { irG.push(`<ellipse cx="${f(icx)}" cy="${f(icy)}" rx="${f(irx)}" ry="${f(iry)}" fill="url(#ir${id})"/>`); const r = rng(7); let fib = ''; for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2 + r() * 0.1, r0 = 0.45, r1 = 0.85 + r() * 0.1; fib += `M${f(icx + Math.cos(a) * irx * r0)} ${f(icy + Math.sin(a) * iry * r0)}L${f(icx + Math.cos(a) * irx * r1)} ${f(icy + Math.sin(a) * iry * r1)}`; } irG.push(`<path d="${fib}" stroke="${ecL}" stroke-width="${f(ir * 0.05)}" opacity="0.55"/><ellipse cx="${f(icx)}" cy="${f(icy)}" rx="${f(irx * 0.97)}" ry="${f(iry * 0.97)}" fill="none" stroke="${adj(ec, -0.32)}" stroke-width="${f(ir * 0.08)}"/>`); }
  const k0 = gi.length;      // the iris layer starts here (iris + pupil + shine): its own drag / FFD part, inside the eye white
  gi.push(`<g${defs.some(d => d.includes(`ig${id}`)) ? ` filter="url(#ig${id})"` : ''}>${irG.join('')}</g>`);
  if (P.pupil > 0.02 && st !== 'ghibli') { const pr = ir * P.pupil * 0.8; gi.push(`<path d="${pupilPath(P.pupilShape, icx, icy, pr * P.pupilSX * (st === 'manga' ? 0.75 : 1), pr * P.pupilSY)}" fill="${P.pupilShape === 'ring' ? 'none' : P.pupilCol}"${P.pupilShape === 'ring' ? ` stroke="${P.pupilCol}" stroke-width="${f(pr * 0.35)}"` : ''}${defs.some(d => d.includes(`pg${id}`)) ? ` filter="url(#pg${id})"` : ''}/>`); }
  // lid shadow
  const kL = gi.length; gi.push(`<path d="${poly(SH.up, false)}" stroke="${adj(P.skin, -0.35)}" stroke-width="${f(eh * 0.28)}" fill="none" opacity="${f(0.18 + 0.25 * (st === 'manga' ? 1 : P.detail))}"/>`);
  // shine
  if (ty === 'Ghibli') { const s1 = irx * 0.9 * P.gbShine; if (s1 > 0.3) gi.push(`<circle cx="${f(icx + irx * 0.3)}" cy="${f(icy - iry * 0.4)}" r="${f(s1)}" fill="#fff"/><circle cx="${f(icx - irx * 0.35)}" cy="${f(icy + iry * 0.45)}" r="${f(s1 * 0.35)}" fill="#fff"/>`); }
  else if (ty === 'kawaii') {
    const big = (0.14 + P.kwBigShine * 0.22) * ir; gi.push(`<ellipse cx="${f(icx + irx * 0.34)}" cy="${f(icy - iry * 0.4)}" rx="${f(big * 0.8)}" ry="${f(big)}" fill="#fff"/><ellipse cx="${f(icx - irx * 0.3)}" cy="${f(icy + iry * 0.45)}" rx="${f(big * 0.45)}" ry="${f(big * 0.3)}" fill="#fff" opacity="0.85"/>`);
    const n = Math.round(P.kwSparkles), r = rng(13);
    for (let i = 0; i < n; i++) { const a = 0.4 + i * 0.9, rr = 0.55 + r() * 0.15, x = icx + Math.cos(a) * irx * rr, y = icy + Math.sin(a) * iry * rr, s = ir * (0.05 + r() * 0.05); gi.push(P.kwShape === 'circle' ? `<circle cx="${f(x)}" cy="${f(y)}" r="${f(s)}" fill="#fff"/>` : `<path d="${P.kwShape === 'star' ? star(x, y, s * 1.6, s * 1.6, 4, 0.3) : heart(x, y, s * 1.2, s * 1.2)}" fill="#fff"/>`); }
  } else {
    const nS = Math.round(P.shine), ss = (0.12 + P.shineSize * 0.3) * ir;
    if (nS >= 1) gi.push(`<ellipse cx="${f(icx + irx * 0.38)}" cy="${f(icy - iry * 0.36)}" rx="${f(ss)}" ry="${f(ss * (st === 'manga' ? 1.3 : 1))}" fill="#fff"/>`);
    if (nS >= 2) gi.push(`<circle cx="${f(icx - irx * 0.36)}" cy="${f(icy + iry * 0.4)}" r="${f(ss * 0.5)}" fill="#fff"/>`);
    if (nS >= 3) gi.push(`<circle cx="${f(icx + irx * 0.05)}" cy="${f(icy - iry * 0.55)}" r="${f(ss * 0.35)}" fill="#fff" opacity="0.9"/>`);
  }
  { const lidSh = gi.splice(kL, 1)[0], body = gi.splice(k0).join(''), it = X.placeT(P, 'iris', icx, icy); gi.push(`<g data-part="iris"${it ? ` transform="${it}"` : ''}>${X.ffd(P, 'iris', body)}</g>`, lidSh); }
  gi.push('</g>');
  o.push(gi.join(''));
  // lid covers (all eye types): top / bottom, each with curve + angle
  o.push(lidCovers(P, G, id, S0.path === shape ? SH : SH, lcol, yTop, yBot, ew));
  if (isBox) {
    if (EB > 0.01) o.push(`<path d="${shape}" fill="none" stroke="${lcol}" stroke-width="${f((1 + P.lidLine * 3.4) * EB)}"/>`);
  } else {
    // crease
    if (P.crease > 0.02) { const c = S0.up.map(p => [p[0] * 0.86, p[1] - eh * 0.22]); o.push(stroke(c.slice(2, -1), 0.4, 0.9, lc, P.crease * 0.75, 0.2, 0.3)); }
    if (P.hooded > 0.3) o.push(stroke(S0.up.slice(1, -1), 0.3, 0.7, lc, 0.35, 0.3, 0.3));
    // lash line
    let lw = (0.8 + P.lidLine * 3.2) * Math.sqrt(ew / 44);
    if (ty === 'Ghibli') lw = (1 + P.gbLash * 4) * Math.sqrt(ew / 44);
    if (ty === 'kawaii') lw = Math.max(lw, 2.5 * Math.sqrt(ew / 44));
    lw *= EB;
    const PL = ty === 'lid curves' && P.lashSys !== 'classic';      // round 2: path lashes (width profile line + hairs, upper / lower)
    if (PL) o.push(X.pathLashes(P, SH, ew, lw, lcol, EB));
    else if (lw > 0.05) o.push(`<path d="${ribbon(SH.up, tp(lw * 0.35, lw, 0.12, 0.04))}" fill="${lcol}"/>`);
    const oc = SH.up[SH.up.length - 1], pv = SH.up[SH.up.length - 4] || SH.up[0], dirx = oc[0] - pv[0], diry = oc[1] - pv[1], dl = Math.hypot(dirx, diry) || 1;
    const wing = (len, w) => stroke([oc, [oc[0] + dirx / dl * len * 0.6, oc[1] + diry / dl * len * 0.6 - len * 0.25], [oc[0] + dirx / dl * len, oc[1] + diry / dl * len - len * 0.7]], w, 0.2, lcol, 1, 0.05, 0.9);
    if (ty === 'Ghibli' && P.gbFlick > 0.03) o.push(wing(ew * 0.3 * P.gbFlick, lw * 0.8));
    else if (ty === 'kawaii' && P.kwWing > 0.03) o.push(wing(ew * 0.35 * P.kwWing, lw));
    if (!PL && P.lashes > 0.05 && ty === 'lid curves') {
      const len = ew * 0.25 * P.lashes; o.push(wing(len, lw));
      if (P.lashes > 0.45) for (let i = Math.floor(SH.up.length * 0.5); i < SH.up.length - 1; i += 2) { const p = SH.up[i], L = len * 0.55 * (0.6 + i / SH.up.length); o.push(stroke([p, [p[0] + L * 0.3, p[1] - L * 0.6], [p[0] + L * 0.8, p[1] - L]], lw * 0.4, 0.05, lcol, 1, 0.05, 0.9)); }
    }
    // lower line
    const ll = ty === 'Ghibli' ? P.gbLower : P.lowerLine;
    if (!PL && ll > 0.02) { const pts = ty === 'Ghibli' ? SH.lo.slice(0, Math.max(3, Math.round(SH.lo.length * (0.3 + ll * 0.4)))) : SH.lo.slice(0, Math.round(SH.lo.length * 0.8)); if (EB > 0.01) o.push(`<path d="${ribbon(pts, tp((0.9 + P.lidLine) * EB, 0.3 * EB, 0.1, 0.4))}" fill="${lcol}" opacity="${f(ty === 'Ghibli' ? 1 : ll * 0.85)}"/>`); }
    if (ty === 'kawaii' && P.kwLowLash >= 1) { const n = Math.round(P.kwLowLash); for (let i = 0; i < n; i++) { const p = SH.lo[Math.round((i + 1) / (n + 1) * (SH.lo.length - 1))]; const L = ew * 0.08; o.push(stroke([p, [p[0] + L * 0.3, p[1] + L]], 0.8, 0.15, lcol, 1, 0.05, 0.8)); } }
    if (P.bags > 0.02) { const b = S0.lo.map(p => [p[0] * 0.85, p[1] + eh * 0.32]); o.push(stroke(b.slice(2, -2), 0.3, 0.8, lc, P.bags * 0.5, 0.3, 0.3)); }
    if (P.innerRound < 0.5 && P.detail > 0.3) { const I = S0.inner; o.push(`<path d="M${P2(I)}l${f(ew * 0.06)} ${f(-eh * 0.06)}l0 ${f(eh * 0.14)}Z" fill="${adj(P.lipCol || '#c9776b', 0.1)}" opacity="0.6"/>`); }
  }
  if (P.lowLash > 0.01 && !(ty === 'lid curves' && P.lashSys !== 'classic' && !isBox)) { const n = Math.round(P.lowLashN), lo = SH.lo; for (let i = 0; i < n; i++) { const t = (i + 0.7) / (n + 0.4), p = lo[Math.min(lo.length - 1, Math.round(t * (lo.length - 1)))], q = lo[Math.min(lo.length - 1, Math.round(t * (lo.length - 1)) + 1)] || p, L = ew * 0.14 * P.lowLash * (0.6 + 0.6 * (1 - t)); const nx = -(q[1] - p[1]), ny = q[0] - p[0], nl = Math.hypot(nx, ny) || 1, dx = nx / nl, dy = Math.abs(ny / nl) > 0.1 ? ny / nl : 1; o.push(stroke([p, [p[0] + dx * L * 0.4 + L * 0.25, p[1] + Math.abs(dy) * L * 0.6], [p[0] + dx * L * 0.6 + L * 0.5, p[1] + Math.abs(dy) * L]], 0.9 + P.lidLine * 0.8, 0.1, lcol, 1, 0.05, 0.85)); } }
  o.push('</g>');
  o.push(X.artLayer(P, 'eyes', 'post', fr));
  return o.join('');
}
function lidCovers(P, G, id, SH, lcol, yTop, yBot, ew) {
  if (P.lidCovT < 0.01 && P.lidCovB < 0.01) return '';
  const H = Math.max(2, yBot - yTop), B = ew * 0.8, lc2 = P.lidCol || P.skin, lw = (1 + P.lidLine * 3) * Math.sqrt(ew / 44) * P.coverLine;
  // the lid passes through (0, yc); angle tilts it, curve bends the ends (+ = arch up)
  const lidPath = (yc, ang, cur, top) => {
    const q = ew / B, b = cur * H * 0.75 / (q * q), yIn = yc - ang / q + b, yOut = yc + ang / q + b, ctl = 2 * yc - (yIn + yOut) / 2, edge = top ? Math.min(yTop - 3, yIn - 1, yOut - 1) : Math.max(yBot + 3, yIn + 1, yOut + 1);      // (the same curve, cut a little outside the eye: a lid as wide as the head bent wrongly when the head turned)
    return { fill: `M${f(-B)} ${f(edge)}L${f(B)} ${f(edge)}L${f(B)} ${f(yOut)}Q0 ${f(ctl)} ${f(-B)} ${f(yIn)}Z`, line: `M${f(-B)} ${f(yIn)}Q0 ${f(ctl)} ${f(B)} ${f(yOut)}` };
  };
  let s = '';
  if (P.lidCovT > 0.01) { const L = lidPath(lerp(yTop, yBot, P.lidCovT), P.lidAngT * H * 0.45, P.lidCurT, true); s += `<path d="${L.fill}" fill="${lc2}"/>` + (lw > 0.05 ? `<path d="${L.line}" fill="none" stroke="${lcol}" stroke-width="${f(lw)}" stroke-linecap="round"/>` : ''); }
  if (P.lidCovB > 0.01) { const L = lidPath(lerp(yBot, yTop, P.lidCovB), -P.lidAngB * H * 0.45, P.lidCurB, false); s += `<path d="${L.fill}" fill="${lc2}"/>` + (lw > 0.05 ? `<path d="${L.line}" fill="none" stroke="${lcol}" stroke-width="${f(lw * 0.8)}" stroke-linecap="round"/>` : ''); }
  return `<g clip-path="url(#ec${id})">${s}</g>`;
}
function dotEye(P, G, id, lc, side) {
  const hw = G.ew / 2, rx = hw * 0.34 * P.dotW, ry = hw * 0.4 * P.dotH * Math.sqrt(clamp(P.eyeOpen / 0.56, 0.2, 3)), o = [];
  const cx = P.irisX * hw * 0.5, cy = P.irisY * hw * 0.4, fr = { cx: 0, cy: 0, size: G.ew * 1.4, side };
  const shape = `M${f(cx - rx)} ${f(cy)}a${f(rx)} ${f(ry)} 0 1 0 ${f(rx * 2)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-rx * 2)} 0Z`; fr.mask = shape;
  o.push(X.artLayer(P, 'eyes', 'pre', fr));
  if (X.artMode(P, 'eyes') === 'replace') return o.join('') + X.artLayer(P, 'eyes', 'post', fr);
  const g = X.grad(P, 'ir', `irg${id}`, P.dotCol), defs = [`<clipPath id="ec${id}"><path d="${shape}"/></clipPath>`, g.defs];
  if (P.eyeGlow > 0.01) defs.push(glowFilter(`eg${id}`, 0, P.eyeGlow * 2, P.eyeGlowCol, 3 + P.eyeGlow * 6));
  o.push(`<defs>${defs.join('')}</defs><g${P.eyeGlow > 0.01 ? ` filter="url(#eg${id})"` : ''}><path d="${shape}" fill="${g.fill}"/>`);
  const nS = Math.round(P.shine), ss = (0.18 + P.shineSize * 0.3) * Math.min(rx, ry);
  if (nS >= 1) o.push(`<circle cx="${f(cx + rx * 0.35)}" cy="${f(cy - ry * 0.4)}" r="${f(ss)}" fill="#fff"/>`);
  if (nS >= 2) o.push(`<circle cx="${f(cx - rx * 0.3)}" cy="${f(cy + ry * 0.4)}" r="${f(ss * 0.5)}" fill="#fff"/>`);
  o.push(lidCovers(P, G, id, null, P.lashCol || lc, cy - ry, cy + ry, G.ew));
  o.push('</g>', X.artLayer(P, 'eyes', 'post', fr));
  return o.join('');
}

X.eyeOutline = (P, G) => (P.eyeType === 'circle' || P.eyeType === 'round corners' ? boxShape(P, G) : lidShape(P, G, 1));
X.drawEyes = function (P, G, lc) {
  const asym = P.eyeAsym * 3, o = [];
  for (const s of [-1, 1]) {
    const id = s > 0 ? 'R' : 'L', y = G.ey + (s > 0 ? -asym : asym);
    const pt = X.placeT(P, 'eyes', 0, 0);
    o.push(`<g data-part="eyes" data-side="${s}" transform="translate(${f(s * G.ex)},${f(y)}) scale(${s},1)${pt ? ' ' + pt : ''}${P.eyeRot ? ` rotate(${f(P.eyeRot)})` : ''}">${X.ffd(P, 'eyes', drawEye(P, G, id, lc, s))}</g>`);
  }
  return o.join('');
};
})(FCX);

}
