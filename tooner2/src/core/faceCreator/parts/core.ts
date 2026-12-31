// @ts-nocheck
// Face Creator engine - core (the approved mockup v3 engine, plain JS kept as is)
export function install(FCX: any): void {
// Tooner Face Creator v2 - schema, global sliders, head geometry, render order, custom art
(function (X) {
'use strict';
const { lerp, clamp, f, P2, adj, mix, curve, dense, poly, stroke, mirrorX, rng, ribbon, tp } = X;

// ---------- schema registry ----------
const S = []; X.S = S;
X.GROUPS = ['Global', 'Head', 'Eyes', 'Brows', 'Nose', 'Mouth', 'Ears', 'Hair', 'Facial hair', 'Marks & accessories', 'Creature FX', 'Colour & shading'];
X.ICON = { Global: '🌐', Head: '🙂', Eyes: '👁', Brows: '〰', Nose: '👃', Mouth: '👄', Ears: '👂', Hair: '💇', 'Facial hair': '🧔', 'Marks & accessories': '🎩', 'Creature FX': '🧟', 'Colour & shading': '🎨' };
X.def = (grp, list) => list.forEach(x => S.push(Object.assign({ grp }, x)));
// custom art block for a part: slug used in keys, frame comes from the part
X.ART = { Head: 'head', Eyes: 'eyes', Brows: 'brows', Nose: 'nose', Mouth: 'mouth', Ears: 'ears', Hair: 'hair', 'Facial hair': 'fhair', 'Marks & accessories': 'acc', 'Creature FX': 'fx' };
const PAIRED = { eyes: 1, brows: 1, ears: 1 };

X.def('Global', [
  { k: 'age', l: 'Age', t: 'r', a: 0, b: 1, d: 0.35, lo: 'child', hi: 'old', macro: 1, keep: 1 },
  { k: 'gender', l: 'Gender', t: 'r', a: -1, b: 1, d: 0, lo: 'feminine', hi: 'masculine', macro: 1 },
  { k: 'weight', l: 'Weight', t: 'r', a: -1, b: 1, d: 0, lo: 'thin', hi: 'heavy', macro: 1 },
  { k: 'detail', l: 'Detail level', t: 'r', a: 0, b: 1, d: 0.5, lo: 'simple', hi: 'detailed', macro: 1, keep: 1 },
  { k: 'caricature', l: 'Caricature', t: 'r', a: 0, b: 2, d: 1, lo: 'average', hi: 'extreme', macro: 1 },
]);
X.def('Head', [
  { h: 'Shape', k: 'faceW', l: 'Face width', t: 'r', a: 0.7, b: 1.35, d: 1, lo: 'narrow', hi: 'wide' },
  { k: 'faceL', l: 'Face length', t: 'r', a: 0.8, b: 1.25, d: 1, lo: 'short', hi: 'long' },
  { k: 'foreheadW', l: 'Forehead width', t: 'r', a: 0.6, b: 1.2, d: 0.92, lo: 'narrow', hi: 'wide' },
  { k: 'cheekW', l: 'Cheekbones', t: 'r', a: 0.75, b: 1.3, d: 1, lo: 'narrow', hi: 'wide' },
  { k: 'cheekY', l: 'Cheekbone height', t: 'r', a: -0.4, b: 0.6, d: 0.1, lo: 'high', hi: 'low' },
  { k: 'cheekFull', l: 'Cheeks', t: 'r', a: -0.3, b: 1, d: 0.3, lo: 'hollow', hi: 'full' },
  { k: 'jawW', l: 'Jaw width', t: 'r', a: 0.4, b: 1.2, d: 0.76, lo: 'narrow', hi: 'wide' },
  { k: 'jawY', l: 'Jaw corner height', t: 'r', a: 0.3, b: 0.95, d: 0.62, lo: 'high', hi: 'low', min: 0.05, max: 1 },
  { k: 'jawSharp', l: 'Jaw shape', t: 'r', a: 0, b: 1, d: 0.3, lo: 'round', hi: 'square', max: 1 },
  { k: 'chinW', l: 'Chin width', t: 'r', a: 0, b: 0.6, d: 0.3, lo: 'pointed', hi: 'broad' },
  { k: 'chinL', l: 'Chin length', t: 'r', a: 0.6, b: 1.4, d: 1, lo: 'short', hi: 'long' },
  { k: 'chinShape', l: 'Chin tip', t: 'r', a: 0, b: 1, d: 0.5, lo: 'sharp', hi: 'flat', max: 1 },
  { k: 'cleft', l: 'Chin cleft', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'deep' },
  { k: 'doubleChin', l: 'Double chin', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'strong' },
  { k: 'neckW', l: 'Neck width', t: 'r', a: 0.35, b: 1.3, d: 0.62, lo: 'thin', hi: 'thick' },
  { h: 'Age lines', k: 'wrinkles', l: 'Wrinkles', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'deep' },
  { k: 'smileLines', l: 'Smile lines', t: 'r', a: 0, b: 1, d: 0.1, lo: 'none', hi: 'deep' },
  { h: 'Asymmetry (Symmetry off)', k: 'eyeAsym', l: 'Eye height L/R', t: 'r', a: -1, b: 1, d: 0, lo: 'left up', hi: 'right up' },
  { k: 'browAsym', l: 'Brow raise L/R', t: 'r', a: -1, b: 1, d: 0, lo: 'left up', hi: 'right up' },
  { k: 'mouthAsym', l: 'Mouth skew', t: 'r', a: -1, b: 1, d: 0, lo: 'left', hi: 'right' },
  { h: 'Colour', k: 'skin', l: 'Skin', t: 'c', d: '#f2c4a2', sw: ['#fde3d0', '#f7d0b2', '#f2c4a2', '#e2a57e', '#c98a5f', '#a96b43', '#7f4c2c', '#5a3420', '#b9d9a5', '#a9c4e8', '#d8d8dc', '#9a7ab8'] },
  { k: 'shirt', l: 'Shirt', t: 'c', d: '#3a4a64', sw: ['#3a4a64', '#2b2b30', '#8a2f3a', '#e6e2d8', '#4f7a4a', '#d9a03a'] },
]);
X.def('Colour & shading', [
  { h: 'Shading', k: 'shade', l: 'Shading', t: 's', o: ['none', 'cel', 'cel 2 tones', 'soft'], d: 'cel' },
  { k: 'shadeStr', l: 'Shade strength', t: 'r', a: 0, b: 1, d: 0.5, lo: 'light', hi: 'dark' },
  { k: 'shadeCol', l: 'Shade colour', t: 'c', d: '', auto: 1, sw: ['#c98a7a', '#9a6a8a', '#7a7aa8', '#6a8a7a'] },
  { k: 'lightX', l: 'Light from', t: 'r', a: -1, b: 1, d: -0.6, lo: 'left', hi: 'right', keep: 1 },
  { k: 'lightY', l: 'Light height', t: 'r', a: -1, b: 1, d: -0.5, lo: 'above', hi: 'below', keep: 1 },
  { k: 'blush', l: 'Blush', t: 'r', a: 0, b: 1, d: 0.25, lo: 'none', hi: 'strong' },
  { k: 'blushCol', l: 'Blush colour', t: 'c', d: '#ef6f6a', sw: ['#ef6f6a', '#f59ab0', '#e0805a', '#c45a8a'] },
  { h: 'Lines', k: 'outline', l: 'Outline width', t: 'r', a: 0, b: 1, d: 0.45, lo: 'none', hi: 'bold' },
  { k: 'lineCol', l: 'Outline colour', t: 's', o: ['from skin', 'dark brown', 'black', 'custom'], d: 'from skin' },
  { k: 'lineCustom', l: 'Custom outline', t: 'c', d: '#2a3a6a', sw: ['#2a3a6a', '#6a2a3a', '#2a5a3a', '#ffffff'], vis: P => P.lineCol === 'custom' },
  { k: 'lineVar', l: 'Line weight change', t: 'r', a: 0, b: 1, d: 0.5, lo: 'even', hi: 'inked' },
]);

const LINE_PARTS = { Head: ['face', 1], Eyes: null, Brows: ['brows', 0], Nose: ['nose', 1], Mouth: ['lips', 1], Ears: ['ears', 1], Hair: ['hair', 1], 'Facial hair': ['beard', 1], 'Marks & accessories': ['acc', 1], 'Creature FX': ['fx', 1] };
X.POS = { Eyes: ['eyes', 'iris'], Brows: ['brows'], Nose: ['nose'], Mouth: ['mouth'], Ears: ['ears'], Hair: ['hair'], 'Facial hair': ['fhair', 'moust'], 'Marks & accessories': ['hat', 'glasses', 'marks'], 'Creature FX': ['horns'] };
X.POS_NAME = { eyes: 'Eyes', brows: 'Brows', nose: 'Nose', mouth: 'Mouth', ears: 'Ears', hair: 'Hair', fhair: 'Beard', moust: 'Moustache', iris: 'Iris', hat: 'Hat', glasses: 'Glasses', marks: 'Face marks', horns: 'Horns' };
X.POS_GROUP = {}; Object.entries(X.POS).forEach(([g, l]) => l.forEach(p => (X.POS_GROUP[p] = g)));
X.finalize = function () {
  // editable lines for every part
  Object.entries(LINE_PARTS).forEach(([g, v]) => { if (!v) return; const [p, d] = v; X.def(g, [
    { h: '✎ Lines', k: `${p}LnK`, l: 'Line width', t: 'r', a: 0, b: 3, d, lo: 'none', hi: 'thick', raw: 1 },
    { k: `${p}LnC`, l: 'Line colour', t: 'c', d: '', auto: 1, sw: ['#141012', '#3a2318', '#6a2a3a', '#2a3a6a', '#ffffff', '#c0303a'] },
  ]); });
  X.def('Head', [{ k: 'bodyLnK', l: 'Neck & shirt line', t: 'r', a: 0, b: 3, d: 1, lo: 'none', hi: 'thick', raw: 1 }]);
  // move / scale / rotate every part (also by dragging it on the canvas)
  Object.entries(X.POS).forEach(([g, l]) => l.forEach((p, i) => X.def(g, [
    { h: i === 0 ? '✥ Position (or drag it on the face)' : undefined, k: `${p}_mx`, l: `${X.POS_NAME[p]} move X`, t: 'r', a: -60, b: 60, d: 0, lo: 'left', hi: 'right', raw: 1 },
    { k: `${p}_my`, l: `${X.POS_NAME[p]} move Y`, t: 'r', a: -60, b: 60, d: 0, lo: 'up', hi: 'down', raw: 1 },
    { k: `${p}_ms`, l: `${X.POS_NAME[p]} scale`, t: 'r', a: 0.3, b: 2.5, d: 1, lo: 'small', hi: 'big', raw: 1, min: 0.05 },
    { k: `${p}_mr`, l: `${X.POS_NAME[p]} rotate`, t: 'r', a: -45, b: 45, d: 0, lo: '-45°', hi: '45°', raw: 1 },
  ])));
  // custom art controls at the end of every part
  Object.entries(X.ART).forEach(([g, s]) => {
    const vis = P => !!P[`art_${s}`], mk = P => P[`art_${s}_mode`] === 'masked';
    X.def(g, [
      { h: '🖼 Custom art (SVG / PNG)', k: `art_${s}`, l: 'Your picture', t: 'art', d: '' },
      { k: `art_${s}_mode`, l: 'Place', t: 's', o: ['over', 'under', 'masked', 'replace'], d: 'over', vis },
      { k: `art_${s}_x`, l: 'Move X', t: 'r', a: -1, b: 1, d: 0, lo: 'left', hi: 'right', vis, raw: 1 },
      { k: `art_${s}_y`, l: 'Move Y', t: 'r', a: -1, b: 1, d: 0, lo: 'up', hi: 'down', vis, raw: 1 },
      { k: `art_${s}_s`, l: 'Size', t: 'r', a: 0.1, b: 4, d: 1, lo: 'small', hi: 'big', vis, raw: 1 },
      { k: `art_${s}_r`, l: 'Rotate', t: 'r', a: -180, b: 180, d: 0, lo: '-180°', hi: '180°', vis, raw: 1 },
      { k: `art_${s}_op`, l: 'Opacity', t: 'r', a: 0, b: 1, d: 1, lo: '0', hi: '1', vis, raw: 1 },
      { k: `art_${s}_grow`, l: 'Mask grow', t: 'r', a: 0, b: 60, d: 10, lo: 'tight', hi: 'wide', vis: mk, raw: 1 },
      { k: `art_${s}_feather`, l: 'Mask feather', t: 'r', a: 0, b: 20, d: 4, lo: 'hard', hi: 'soft', vis: mk, raw: 1 },
      ...(PAIRED[s] ? [{ k: `art_${s}_both`, l: 'Sides', t: 's', o: ['both (mirror)', 'right only', 'left only'], d: 'both (mirror)', vis }] : []),
    ]);
  });
  // double every slider range (owner request), with safe hard limits
  for (const s of S) {
    if (s.t !== 'r' || s.raw) continue;
    s.a0 = s.a; s.b0 = s.b;
    if (s.k === 'age') { s.a = 0; s.b = 1.3; continue; }
    let a = s.d - 2 * (s.d - s.a), b = s.d + 2 * (s.b - s.d);
    if (s.a0 >= 0) a = Math.max(a, s.a0 === 0 ? 0 : s.a0 * 0.25);
    if (s.min != null) a = Math.max(a, s.min); if (s.max != null) b = Math.min(b, s.max);
    if (s.step === 1) { a = Math.round(a); b = Math.round(b); }
    s.a = Math.round(a * 100) / 100; s.b = Math.round(b * 100) / 100;
  }
  X.BY = {}; S.forEach(s => (X.BY[s.k] = s));
  X.CREATURE_KEYS = S.filter(s => s.grp === 'Creature FX' || /^(irisGlow|pupilGlow|eyeGlow)/.test(s.k) || ['teethSharp', 'fangs'].includes(s.k)).map(s => s.k);
};
X.defaults = () => { const o = { kind: 'human' }; S.forEach(s => (o[s.k] = s.d)); return o; };
// the v1 sliders: the 🎲 Random face and Caricature use only these (realistic faces, as before the v2 / v3 extra options)
X.CLASSIC = new Set('age gender weight detail faceW faceL foreheadW cheekW cheekY cheekFull jawW jawY jawSharp chinW chinL chinShape cleft doubleChin neckW eyeSize eyeW eyeOpen eyeSpace eyeY eyeTilt lidTop lidLow hooded irisS pupil irisStyle shine shineSize lidLine lashes lowerLine crease bags browThick browLen browArch browArchPos browShape browTilt browY browGap browTaper browHair noseL noseW noseTip noseUp noseSharp nostril bridge noseDetail mouthW mouthY lipUp lipLow bow corners mouthOpen lipFill lipLine philtrum earSize earY earOut earPoint earLobe earDetail earring hairStyle hairVol hairLen hairPart bangs hairline wave hairDetail beardStyle beardLen stache stacheSize stubble sideburns skin hairCol eyeCol lipCol browCol shirt shade shadeStr lightX lightY blush outline lineCol lineVar freckles wrinkles smileLines moles glasses eyeAsym browAsym mouthAsym'.split(' '));
// creature-only settings (Creature mode); the human face keeps their defaults
X.CREATURE_OPTS = { pupilShape: ['slit', 'cross', 'star'], mouthIn: ['monster'], earStyle: ['sharp'] };
X.CREATURE_KEYS = [];

// ---------- global sliders ----------
X.derive = function (P0) {
  const P = Object.assign(X.defaults(), P0);
  // Human / Creature (owner 2026-12-21): the human face never shows creature settings - they only work in Creature mode
  if (P.kind !== 'creature') { for (const k of X.CREATURE_KEYS) P[k] = X.BY[k] ? X.BY[k].d : P[k]; for (const [k, l] of Object.entries(X.CREATURE_OPTS)) if (l.includes(P[k]) && !(k === 'pupilShape' && P.fxPupil)) P[k] = X.BY[k].d; }      // (fxPupil: an expression's star or cross eyes, core/faceDraw.ts)
  const U = Object.assign({}, P);
  const c = P.caricature;
  // caricature works as in v1: only the classic shape sliders, kept inside their own range (+50%) unless you typed a bigger value
  for (const s of S) if (s.t === 'r' && X.CLASSIC.has(s.k) && !s.macro && !s.raw && !s.noCar && ['Head', 'Eyes', 'Brows', 'Nose', 'Mouth', 'Ears'].includes(s.grp) && !/Col|Asym|wrinkles|smileLines/.test(s.k)) P[s.k] = s.d + (P[s.k] - s.d) * c;
  const A = P.age, Gd = P.gender, W = P.weight;
  if (A < 0.35) { const k = (0.35 - A) / 0.35;
    P.eyeSize *= 1 + 0.45 * k; P.eyeY += 0.3 * k; P.faceL *= 1 - 0.1 * k; P.cheekW += 0.1 * k; P.cheekFull += 0.3 * k; P.chinL *= 1 - 0.2 * k;
    P.noseL *= 1 - 0.35 * k; P.noseW *= 1 - 0.2 * k; P.irisS += 0.1 * k; P.browThick *= 1 - 0.3 * k; P.neckW *= 1 - 0.25 * k; P.jawSharp *= 1 - 0.6 * k; P.eyeOpen *= 1 + 0.15 * k; P.lipUp *= 1 - 0.2 * k; }
  else { const k = (A - 0.35) / 0.65;
    P.wrinkles += k; P.smileLines += 0.8 * k; P.bags += 0.6 * k; P.noseL *= 1 + 0.12 * k; P.noseTip *= 1 + 0.2 * k; P.earSize *= 1 + 0.15 * k; P.earLobe += 0.3 * k;
    P.lipUp *= 1 - 0.45 * k; P.lipLow *= 1 - 0.25 * k; P.hooded += 0.45 * k; P.eyeOpen *= 1 - 0.15 * k; P.cheekFull -= 0.25 * k; P.doubleChin += 0.25 * k; P.corners -= 0.3 * k; P.hairline += 0.25 * k; P.browThick *= 1 + 0.15 * k; }
  if (Gd > 0) { const k = Gd;
    P.jawW += 0.16 * k; P.jawSharp += 0.35 * k; P.chinW += 0.12 * k; P.browThick *= 1 + 0.45 * k; P.browY -= 0.25 * k; P.browArch -= 0.2 * k; P.lashes -= 0.3 * k;
    P.lipUp *= 1 - 0.3 * k; P.noseW *= 1 + 0.12 * k; P.noseL *= 1 + 0.08 * k; P.neckW += 0.25 * k; P.eyeOpen *= 1 - 0.12 * k; P.foreheadW += 0.04 * k; P.lipFill *= 1 - 0.5 * k; }
  else { const k = -Gd;
    P.lashes += 0.35 * k; P.lipUp *= 1 + 0.2 * k; P.lipLow *= 1 + 0.15 * k; P.jawW -= 0.08 * k; P.chinW -= 0.08 * k; P.browThick *= 1 - 0.3 * k; P.browArch += 0.15 * k;
    P.eyeOpen *= 1 + 0.08 * k; P.noseW *= 1 - 0.12 * k; P.neckW -= 0.12 * k; P.lipFill = Math.min(1, P.lipFill + 0.25 * k); P.noseDetail *= 1 - 0.3 * k; }
  P.cheekW += 0.1 * W; P.jawW += 0.16 * W; P.cheekFull += 0.45 * W; P.doubleChin += 0.65 * Math.max(W, 0); P.neckW += 0.3 * W; P.chinW += 0.1 * W; P.faceW *= 1 + 0.07 * W;
  const D = P.detail; P.crease *= 0.3 + D * 1.4; P.lowerLine *= 0.4 + D * 1.2; P.bridge *= D * 2; P.philtrum *= D * 2; P.earDetail *= 0.4 + D * 1.2;
  P.noseDetail = clamp(P.noseDetail * (0.5 + D), 0, 1);
  for (const s of S) if (s.t === 'r' && !s.raw && !s.macro && s.a0 != null) { const span = s.b0 - s.a0, lo = Math.min(s.a0, s.d) - span * 0.5, hi = Math.max(s.b0, s.d) + span * 0.5; P[s.k] = clamp(P[s.k], Math.min(lo, U[s.k]), Math.max(hi, U[s.k])); }
  for (const s of S) if (s.t === 'r' && !s.raw) { if (s.min != null) P[s.k] = Math.max(P[s.k], s.min); if (s.max != null) P[s.k] = Math.min(P[s.k], s.max); }
  ['crease', 'lowerLine', 'bridge', 'philtrum', 'earDetail', 'wrinkles', 'smileLines', 'bags', 'lashes', 'hooded', 'doubleChin', 'earLobe', 'jawSharp', 'chinShape'].forEach(k => (P[k] = clamp(P[k], 0, 1)));
  ['faceW', 'faceL', 'foreheadW', 'cheekW', 'jawW', 'chinL', 'neckW', 'eyeSize', 'eyeW', 'noseL', 'noseW', 'noseTip', 'mouthW', 'earSize', 'browThick', 'browLen'].forEach(k => (P[k] = Math.max(0.08, P[k])));
  P.chinW = Math.max(0, P.chinW); P.eyeOpen = Math.max(0.05, P.eyeOpen); P.lipUp = Math.max(0, P.lipUp); P.lipLow = Math.max(0, P.lipLow); P.jawY = clamp(P.jawY, 0.05, 0.98);
  return P;
};

// ---------- part lines, placing, gradients ----------
X.ln = (P, p, lc, lw) => ({ c: P[p + 'LnC'] || lc, w: lw * (P[p + 'LnK'] ?? 1), k: P[p + 'LnK'] ?? 1 });
X.placeT = (P, p, ax, ay) => { const mx = P[p + '_mx'] || 0, my = P[p + '_my'] || 0, ms = P[p + '_ms'] ?? 1, mr = P[p + '_mr'] || 0; if (!mx && !my && ms === 1 && !mr) return ''; return `translate(${f(mx + ax)},${f(my + ay)}) rotate(${f(mr)}) scale(${f(ms)}) translate(${f(-ax)},${f(-ay)})`; };
X.ffd = (P, p, body) => body;      // FFD lattice hook (set by faceCreator/index.ts)
X.place = (P, p, body, ax, ay, side) => { body = X.ffd(P, p, body); const t = X.placeT(P, p, ax, ay); return `<g data-part="${p}"${side ? ` data-side="${side}"` : ''}${t ? ` transform="${t}"` : ''}>${body}</g>`; };
X.gradSchema = (pre, name, vis) => [
  { h: `🌈 ${name} gradient`, k: `${pre}G`, l: 'Gradient', t: 's', o: ['none', 'linear', 'radial'], d: 'none', vis },
  { k: `${pre}G2`, l: 'Second colour', t: 'c', d: '#ffffff', sw: ['#ffffff', '#141012', '#ff8a8a', '#8ad0ff', '#ffe08a', '#c08aff'], vis: P => (!vis || vis(P)) && P[`${pre}G`] !== 'none' },
  { k: `${pre}GA`, l: 'Direction', t: 'r', a: 0, b: 360, d: 90, lo: '0°', hi: '360°', raw: 1, vis: P => (!vis || vis(P)) && P[`${pre}G`] === 'linear' },
  { k: `${pre}GM`, l: 'Amount', t: 'r', a: 0, b: 1, d: 0.6, lo: 'none', hi: 'full', raw: 1, vis: P => (!vis || vis(P)) && P[`${pre}G`] !== 'none' },
  { k: `${pre}GO`, l: 'Position', t: 'r', a: -1, b: 1, d: 0, lo: 'start', hi: 'end', raw: 1, vis: P => (!vis || vis(P)) && P[`${pre}G`] !== 'none' },
  { k: `${pre}GS`, l: 'Softness', t: 'r', a: 0.05, b: 1, d: 0.7, lo: 'hard', hi: 'soft', raw: 1, vis: P => (!vis || vis(P)) && P[`${pre}G`] !== 'none' },
  { k: `${pre}GX`, l: 'Centre X', t: 'r', a: 0, b: 1, d: 0.4, lo: 'left', hi: 'right', raw: 1, vis: P => (!vis || vis(P)) && P[`${pre}G`] === 'radial' },
  { k: `${pre}GY`, l: 'Centre Y', t: 'r', a: 0, b: 1, d: 0.35, lo: 'top', hi: 'bottom', raw: 1, vis: P => (!vis || vis(P)) && P[`${pre}G`] === 'radial' },
];
// returns { defs, fill } - fill is the base colour when the gradient is off
X.grad = (P, pre, id, base) => {
  const t = P[`${pre}G`]; if (!t || t === 'none') return { defs: '', fill: base };
  const c2 = mix(base, P[`${pre}G2`], P[`${pre}GM`]), o = P[`${pre}GO`], sft = P[`${pre}GS`];
  const a = 0.5 + o * 0.4, s0 = clamp(a - sft * 0.5, 0, 1), s1 = clamp(a + sft * 0.5, 0, 1);
  const stops = `<stop offset="${f(s0)}" stop-color="${base}"/><stop offset="${f(Math.max(s1, s0 + 0.01))}" stop-color="${c2}"/>`;
  if (t === 'radial') return { defs: `<radialGradient id="${id}" cx="${f(P[`${pre}GX`])}" cy="${f(P[`${pre}GY`])}" r="0.75">${stops}</radialGradient>`, fill: `url(#${id})` };
  const r = (P[`${pre}GA`] - 90) * Math.PI / 180, x1 = 0.5 - Math.cos(r) * 0.5, y1 = 0.5 - Math.sin(r) * 0.5;
  return { defs: `<linearGradient id="${id}" x1="${f(x1)}" y1="${f(y1)}" x2="${f(1 - x1)}" y2="${f(1 - y1)}">${stops}</linearGradient>`, fill: `url(#${id})` };
};
// ---------- skin fill (round 2): Flat / Linear / Radial / Free gradient points ----------
// free points: x in half face widths (0 = middle), y from the top of the head (0) to the chin (1), r = spread in half face widths; col '' = a shade of the skin
X.SKIN_PTS = [{ x: 0, y: 0.15, r: 0.75, col: '#fff4e6', op: 0.55 }, { x: -0.62, y: 0.6, r: 0.4, col: '#f07a7a', op: 0.45 }, { x: 0.62, y: 0.6, r: 0.4, col: '#f07a7a', op: 0.45 }, { x: 0.95, y: 0.8, r: 0.5, col: '', op: 0.45 }, { x: -0.95, y: 0.8, r: 0.5, col: '', op: 0.45 }, { x: 0, y: 0.95, r: 0.26, col: '#ffe0c8', op: 0.4 }];
X.skinPts = P => (Array.isArray(P.skPts) && P.skPts.length ? P.skPts : X.SKIN_PTS);
X.skinPtXY = (G, q) => [q.x * G.cx, lerp(G.top, G.chinY, q.y), q.r * G.cx];
X.def('Colour & shading', [
  { h: '🎨 Skin fill', k: 'skG', l: 'Skin fill', t: 's', o: ['flat', 'linear', 'radial', 'free'], d: 'flat' },
  { k: 'skG2', l: 'Gradient colour', t: 'c', d: '#f2b090', sw: ['#f2b090', '#fff2e0', '#e07070', '#8a5a4a', '#c0a0ff', '#80c0ff'], vis: P => P.skG === 'linear' || P.skG === 'radial' },
  { k: 'skGA', l: 'Direction', t: 'r', a: 0, b: 360, d: 90, lo: '0°', hi: '360°', raw: 1, vis: P => P.skG === 'linear' },
  { k: 'skGM', l: 'Amount', t: 'r', a: 0, b: 1, d: 0.55, lo: 'none', hi: 'full', raw: 1, vis: P => P.skG === 'linear' || P.skG === 'radial' },
  { k: 'skGO', l: 'Position', t: 'r', a: -1, b: 1, d: 0, lo: 'start', hi: 'end', raw: 1, vis: P => P.skG === 'linear' || P.skG === 'radial' },
  { k: 'skGS', l: 'Softness', t: 'r', a: 0.05, b: 1, d: 0.8, lo: 'hard', hi: 'soft', raw: 1, vis: P => P.skG === 'linear' || P.skG === 'radial' },
  { k: 'skGX', l: 'Centre X', t: 'r', a: 0, b: 1, d: 0.5, lo: 'left', hi: 'right', raw: 1, vis: P => P.skG === 'radial' },
  { k: 'skGY', l: 'Centre Y', t: 'r', a: 0, b: 1, d: 0.35, lo: 'top', hi: 'bottom', raw: 1, vis: P => P.skG === 'radial' },
  { k: 'skPts', l: 'Free gradient points', t: 'skinpts', d: null, vis: P => P.skG === 'free' },
]);
X.skinFill = function (P, G) {
  const t = P.skG; if (!t || t === 'flat') return '';
  if (t === 'free') {
    const pts = X.skinPts(P); let defs = '', body = '';
    pts.forEach((q, i) => { const [x, y, r] = X.skinPtXY(G, q), c = q.col || adj(P.skin, -0.3), op = clamp(q.op ?? 0.5, 0, 1);
      const rx = Math.max(1, r * (q.w ?? 1)), ry = Math.max(1, r * (q.h ?? 1)), ang = q.a || 0;      // width / height / turn of the point (an oval)
      defs += `<radialGradient id="skp${i}" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${c}" stop-opacity="${f(op)}"/><stop offset="0.55" stop-color="${c}" stop-opacity="${f(op * 0.45)}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
      body += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}"${ang ? ` transform="rotate(${f(ang)} ${f(x)} ${f(y)})"` : ''} fill="url(#skp${i})"/>`; });
    return `<defs>${defs}</defs><g clip-path="url(#facec)">${body}</g>`;
  }
  const o = P.skGO, sft = P.skGS, a = 0.5 + o * 0.4, s0 = clamp(a - sft * 0.5, 0, 1), s1 = Math.max(clamp(a + sft * 0.5, 0, 1), s0 + 0.01), c2 = P.skG2;
  const stops = `<stop offset="${f(s0)}" stop-color="${c2}" stop-opacity="0"/><stop offset="${f(s1)}" stop-color="${c2}" stop-opacity="${f(P.skGM)}"/>`;
  let g;
  if (t === 'radial') g = `<radialGradient id="skg" cx="${f(P.skGX)}" cy="${f(P.skGY)}" r="0.75">${stops}</radialGradient>`;
  else { const r = (P.skGA - 90) * Math.PI / 180, x1 = 0.5 - Math.cos(r) * 0.5, y1 = 0.5 - Math.sin(r) * 0.5; g = `<linearGradient id="skg" x1="${f(x1)}" y1="${f(y1)}" x2="${f(1 - x1)}" y2="${f(1 - y1)}">${stops}</linearGradient>`; }
  return `<defs>${g}</defs><path d="${G.facePath}" fill="url(#skg)"/>`;
};
// ---------- colours ----------
X.lineColour = P => P.lineCol === 'black' ? '#141012' : P.lineCol === 'dark brown' ? '#3a2318' : P.lineCol === 'custom' ? P.lineCustom : adj(P.skin, -0.5, -12, 0.05);
X.shadeColour = (P, k = 1) => P.shadeCol ? mix(P.skin, P.shadeCol, 0.25 + 0.35 * k * (0.6 + P.shadeStr)) : adj(P.skin, -0.09 * k * (0.6 + P.shadeStr), -7, 0.02);
X.col = (P, k, fb) => P[k] || fb;

// ---------- head geometry ----------
X.geom = function (P) {
  const fw = P.faceW, fl = P.faceL, G = { P };
  const top = -152 * fl, chinY = (96 + 36 * P.chinL) * fl;
  const tx = P.foreheadW * 98 * fw, ty = -56 * fl;
  const cx = P.cheekW * 100 * fw, cy = (8 + P.cheekY * 40) * fl;
  const jy = lerp(cy, chinY, P.jawY), jx = Math.min(P.jawW * 100 * fw, cx * 1.06);
  const chx = Math.max(3, Math.min(P.chinW * 100 * fw, jx * 0.85)), chy = chinY - Math.min(lerp(22, 5, P.chinShape) * fl, 2.5 + chx * 0.42);      // (a narrow chin comes to a soft point, never a spike)
  const dx = jx - cx, dy = jy - cy, nl = Math.hypot(dx, dy) || 1, bul = (P.cheekFull - 0.3) * 15;
  const mid = [(cx + jx) / 2 + dy / nl * bul, (cy + jy) / 2 - dx / nl * bul];
  const jr = (1 - P.jawSharp) * 7 + 2, jdx = chx - jx, jdy = chy - jy, jl = Math.hypot(jdx, jdy) || 1;
  const jmid = [(jx + chx) / 2 + jdy / jl * jr, (jy + chy) / 2 - jdx / jl * jr];
  const R = [[tx * 0.78, top * 0.86], [tx, ty], [cx, cy], mid, [jx, jy], jmid, [chx, chy]];
  const tR = [1, 1, 1, 1, 1 - 0.85 * P.jawSharp, 1, 1];
  const pts = [[0, top], ...R, [0, chinY], ...mirrorX(R).reverse()];
  const tens = [1, ...tR, lerp(0.35, 1, P.chinShape), ...tR.slice().reverse()];
  G.face = pts; G.faceT = tens; G.facePath = curve(pts, true, tens);
  G.dense = dense(pts, true, tens, 14);
  const half = G.dense.slice(0, Math.floor(G.dense.length / 2) + 1);
  G.edgeX = y => { for (let i = 1; i < half.length; i++) { const a = half[i - 1], b = half[i]; if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) return lerp(a[0], b[0], (y - a[1]) / (b[1] - a[1])); } return y > 0 ? chx : 0; };
  Object.assign(G, { top, chinY, tx, ty, cx, cy, jx, jy, chx, chy });
  const ew = 44 * P.eyeSize * P.eyeW * Math.pow(fw, 0.3), eh = ew * P.eyeOpen * 0.72;
  let ex = 44 * P.eyeSpace * fw; ex = Math.max(ex, ew * 0.5 + 4);
  const ey = P.eyeY * 40 * fl;
  const ny = Math.max(ey + eh * 0.5 + 12, (40 + 22 * P.noseL) * fl);
  let my = ny + (22 + P.mouthY * 20) * fl + 4 * P.lipUp;
  my = Math.min(my, chinY - 14 - 8 * P.lipLow);
  Object.assign(G, { ew, eh, ex, ey, ny, my, mw: 58 * P.mouthW * Math.pow(fw, 0.5) });
  return G;
};

// ---------- custom art ----------
let ART_N = 0;
X.artMode = (P, s) => (P[`art_${s}`] ? P[`art_${s}_mode`] : '');
X.artLayer = function (P, s, phase, fr) {
  const src = P[`art_${s}`]; if (!src) return '';
  const mode = P[`art_${s}_mode`];
  if (phase === 'pre' && !(mode === 'under' || mode === 'masked')) return '';
  if (phase === 'post' && !(mode === 'over' || mode === 'replace')) return '';
  if (fr.side && PAIRED[s]) { const b = P[`art_${s}_both`]; if (b === 'right only' && fr.side < 0) return ''; if (b === 'left only' && fr.side > 0) return ''; }
  const ar = (P[`art_${s}_w`] || 1) / (P[`art_${s}_h`] || 1), size = fr.size * P[`art_${s}_s`];
  const w = ar >= 1 ? size : size * ar, h = ar >= 1 ? size / ar : size;
  const cx = fr.cx + P[`art_${s}_x`] * fr.size * 0.6, cy = fr.cy + P[`art_${s}_y`] * fr.size * 0.6;
  let img = `<image href="${src}" x="${f(cx - w / 2)}" y="${f(cy - h / 2)}" width="${f(w)}" height="${f(h)}" preserveAspectRatio="xMidYMid meet" opacity="${f(P[`art_${s}_op`])}"${P[`art_${s}_r`] ? ` transform="rotate(${f(P[`art_${s}_r`])} ${f(cx)} ${f(cy)})"` : ''}/>`;
  if (mode === 'masked') {
    const id = `am${s}${++ART_N}`, g = P[`art_${s}_grow`], fe = P[`art_${s}_feather`];
    const md = fr.mask || `M${f(fr.cx - fr.size / 2)} ${f(fr.cy)}a${f(fr.size / 2)} ${f(fr.size / 3)} 0 1 0 ${f(fr.size)} 0a${f(fr.size / 2)} ${f(fr.size / 3)} 0 1 0 ${f(-fr.size)} 0Z`;
    img = `<defs><filter id="${id}f" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${f(fe)}"/></filter><mask id="${id}" maskUnits="userSpaceOnUse" x="-400" y="-400" width="800" height="800"><path d="${md}" fill="#fff" stroke="#fff" stroke-width="${f(g * 2)}" stroke-linejoin="round" filter="url(#${id}f)"/></mask></defs><g mask="url(#${id})">${img}</g>`;
  }
  return img;
};

// ---------- full face ----------
let UID = 0;
X.render = function (P0, opt = {}) {
  ART_N = 0;
  const P = X.derive(P0), G = X.geom(P), lc = X.lineColour(P), o = [];
  // Apply to character: each layer of the face in its own <g data-layer> (opt.layers)
  const LY = n => { if (opt.layers) o.push(`<!--LAYER:${n}-->`); };
  const shOn = P.shade !== 'none', sh = X.shadeColour(P), sh2 = P.shadeCol ? mix(P.skin, P.shadeCol, 0.55 + 0.3 * P.shadeStr) : adj(P.skin, -0.17 * (0.6 + P.shadeStr), -9, 0.03), soft = P.shade === 'soft';
  const lw = 0.4 + P.outline * 2.6, side = P.lightX <= 0 ? 1 : -1, FL = X.ln(P, 'face', lc, lw), BL = X.ln(P, 'body', lc, lw);
  Object.assign(G, { lc, sh, side, lw });
  o.push(`<defs><filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3.2"/></filter><filter id="soft2" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6"/></filter><clipPath id="facec"><path d="${G.facePath}"/></clipPath></defs>`);
  const covered = X.hatCoversHair ? X.hatCoversHair(P) : false;
  const hairRep = X.artMode(P, 'hair') === 'replace';
  const hair = covered || hairRep ? { back: '', front: '' } : P.hairSys === 'locks' && X.hairLocks ? X.hairLocks(P, G, lc) : X.hairParts(P, G, lc);      // round 2: hair from locks in 3 layers
  const hairFr = { cx: 0, cy: G.top + 30, size: 260, mask: hair.capPath };
  X.FFD_FIX = {}; X.FFD_BOX = {}; if (X.ffdFix) X.ffdFix(P, 'hair', [hair.back, hair.front, hair.strands || '']);
  LY('Hat back'); o.push(X.accBack ? X.accBack(P, G, lc) : '');
  LY('Aura'); o.push(X.fxBack ? X.fxBack(P, G, lc) : '');
  LY('Hair back'); o.push(X.artLayer(P, 'hair', 'pre', hairFr));
  o.push(X.place(P, 'hair', hair.back, 0, G.top));
  // neck + shoulders
  LY('Neck');
  const nx = P.neckW * 58 * Math.pow(P.faceW, 0.5), nTop = G.jy - 10;
  const neck = [[-nx, nTop], [-nx * 1.02, G.chinY + 30], [-nx - 16, G.chinY + 62], [-nx - 120, G.chinY + 92], [-250, G.chinY + 170], [250, G.chinY + 170], [nx + 120, G.chinY + 92], [nx + 16, G.chinY + 62], [nx * 1.02, G.chinY + 30], [nx, nTop]];
  G.nx = nx; G.neckPath = curve(neck, true);
  o.push(`<path d="${curve(neck, true, [1, 1, 1, 1, 0, 0, 1, 1, 1, 1])}" fill="${P.skin}" stroke="${BL.c}" stroke-width="${f(BL.w)}"/>`);
  if (shOn) o.push(`<clipPath id="neckc"><path d="${curve(neck, true)}"/></clipPath><g clip-path="url(#neckc)"><path d="${G.facePath}" fill="${sh}" transform="translate(${f(-P.lightX * 6)},18)"${soft ? ' filter="url(#soft)"' : ''}/></g>`);
  o.push(X.drawShades ? X.drawShades(P, G, 'Neck') : '');
  LY('Shirt');
  const shirt = [[-252, G.chinY + 175], [-250, G.chinY + 112], [-nx - 104, G.chinY + 84], [-nx - 6, G.chinY + 70], [0, G.chinY + 98], [nx + 6, G.chinY + 70], [nx + 104, G.chinY + 84], [250, G.chinY + 112], [252, G.chinY + 175]];
  o.push(`<path d="${curve(shirt, true, [0, 1, 1, 0.4, 1, 0.4, 1, 1, 0])}" fill="${P.shirt}" stroke="${BL.c}" stroke-width="${f(BL.w)}"/>`);
  if (shOn) o.push(`<path d="${curve(shirt, true, [0, 1, 1, 0.4, 1, 0.4, 1, 1, 0])}" fill="#000" opacity="0.12" transform="translate(${f(-P.lightX * 30)},12)"/>`);
  o.push(X.accNeck ? X.accNeck(P, G, lc) : '');
  // ears
  LY('Ears'); o.push(X.drawEars(P, G, lc));
  // face
  LY('Face'); const headFr = { cx: 0, cy: 0, size: 230, mask: G.facePath };
  o.push(X.artLayer(P, 'head', 'pre', headFr));
  if (X.artMode(P, 'head') !== 'replace') {
    const two = P.shade === 'cel 2 tones';
    o.push(`<path d="${G.facePath}" fill="${shOn ? (two ? sh2 : sh) : P.skin}"/>`);
    if (shOn) {
      const d = 5 + 10 * P.shadeStr;
      o.push(`<g clip-path="url(#facec)">`);
      if (two) o.push(`<path d="${G.facePath}" fill="${sh}" transform="translate(${f(P.lightX * 4)},${f(P.lightY * 3)})"/>`);
      o.push(`<path d="${G.facePath}" fill="${P.skin}" transform="translate(${f(P.lightX * d * (two ? 1.6 : 1))},${f(P.lightY * d * 0.8 * (two ? 1.6 : 1))})"${soft ? ' filter="url(#soft)"' : ''}/>`);
      const so = 0.25 + 0.45 * P.detail;
      for (const s of [-1, 1]) o.push(`<ellipse cx="${f(s * (G.ex - G.ew * 0.25))}" cy="${f(G.ey - G.eh * 0.55 - 4)}" rx="${f(G.ew * 0.45)}" ry="${f(G.eh * 0.4 + 3)}" fill="${sh}" opacity="${f(so * 0.7)}" filter="url(#soft)"/>`);
      if (P.detail > 0.4) o.push(`<path d="${curve([[side * G.cx * 0.98, G.cy - 6], [side * G.cx * 0.7, G.cy + 22], [side * G.jx * 0.85, G.jy - 4], [side * G.cx * 1.02, G.cy + 30]], true)}" fill="${sh}" opacity="${f((P.detail - 0.4) * 1.2)}" filter="url(#soft2)"/>`);
      o.push('</g>');
    }
    if (P.blush > 0.02) for (const s of [-1, 1]) o.push(`<ellipse cx="${f(s * (G.ex + G.ew * 0.15))}" cy="${f(G.ey + G.eh * 0.5 + 16)}" rx="${f(G.ew * 0.5 + 4)}" ry="${f(8 + G.ew * 0.08)}" fill="${P.blushCol}" opacity="${f(P.blush * 0.45)}" filter="url(#soft2)"/>`);
    o.push(X.skinFill(P, G));
    o.push(X.drawShades ? X.drawShades(P, G, 'Face') : '');      // your own shades (round 2)
    o.push(X.fxSkin ? `<g clip-path="url(#facec)">${X.fxSkin(P, G, lc)}</g>` : '');
    if (P.outline > 0.01 && FL.k > 0.01) {
      const D = G.dense, n = D.length, ws = D.map(p => FL.w * (1 + P.lineVar * (0.55 * clamp(p[0] * side / 90, -1, 1) + 0.5 * clamp((p[1] - G.cy) / 120, 0, 1))));
      const L = [], R = [];
      for (let i = 0; i < n; i++) { const a = D[(i - 1 + n) % n], b = D[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, w = Math.max(0.2, ws[i]) / 2; L.push([D[i][0] - dy / l * w, D[i][1] + dx / l * w]); R.push([D[i][0] + dy / l * w, D[i][1] - dx / l * w]); }
      o.push(`<path d="${poly(L)}${poly(R.reverse())}" fill="${FL.c}" fill-rule="evenodd"/>`);
    }
    o.push(X.headLines(P, G, lc));
  }
  o.push(X.artLayer(P, 'head', 'post', headFr));
  LY('Marks'); o.push(X.accMarks ? X.place(P, 'marks', X.accMarks(P, G, lc), 0, G.ny) : '');
  // nose, mouth
  LY('Nose'); o.push(X.place(P, 'nose', X.drawNose(P, G, lc, side) + (X.drawShades ? X.drawShades(P, G, 'Nose') : ''), 0, G.ny));
  LY('Mouth'); o.push(X.place(P, 'mouth', X.drawMouth(P, G, lc) + (X.drawShades ? X.drawShades(P, G, 'Lips') : ''), 0, G.my));
  // eyes + brows
  LY('Eyes'); o.push(X.drawEyes(P, G, lc));
  LY('Brows'); o.push(X.drawBrows(P, G, lc));
  // facial hair, hair, accessories, creature overlays
  LY('Beard'); const fhFr = { cx: 0, cy: G.my + 10, size: 160 };
  o.push(X.artLayer(P, 'fhair', 'pre', fhFr));
  if (X.artMode(P, 'fhair') !== 'replace') o.push(X.place(P, 'fhair', X.facialHair(P, G, lc, 'beard'), 0, G.my + 10));
  o.push(X.artLayer(P, 'fhair', 'post', fhFr));
  LY('Moustache'); if (X.artMode(P, 'fhair') !== 'replace') o.push(X.place(P, 'moust', X.facialHair(P, G, lc, 'stache'), 0, G.ny + 8));      // its own part / layer: bending one no longer moves the other
  if (hair.strands) { LY('Hair strands'); o.push(X.place(P, 'hair', hair.strands, 0, G.top)); }
  LY('Hair front'); o.push(X.place(P, 'hair', hair.front, 0, G.top));
  o.push(X.artLayer(P, 'hair', 'post', hairFr));
  LY('Accessories'); o.push(X.accFront ? X.accFront(P, G, lc) : '');
  LY('Creature FX'); o.push(X.fxFront ? X.fxFront(P, G, lc) : '');
  const accFr = { cx: 0, cy: G.top + 20, size: 240 };
  o.push(X.artLayer(P, 'acc', 'post', accFr), X.artLayer(P, 'fx', 'post', { cx: 0, cy: 0, size: 240, mask: G.facePath }));
  let body = o.join('');
  if (opt.layers) { let first = true; body = body.replace(/<!--LAYER:([^>]*?)-->/g, (_m, n) => { const s = (first ? '' : '</g>') + `<g data-layer="${n}">`; first = false; return s; }) + (first ? '' : '</g>'); }
  if (X.fxWrap) body = X.fxWrap(P, G, body);
  const vb = opt.vb || '-200 -250 400 470';
  const pre = 'f' + (opt.id != null ? opt.id : (++UID)) + '_';
  body = body.replace(/id="([^"]+)"/g, 'id="' + pre + '$1"').replace(/url\(#([^)]+)\)/g, 'url(#' + pre + '$1)');
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${opt.w || 400}" height="${opt.h || 470}">${body}</svg>`, G, P };
};

X.headLines = function (P, G, lc) {
  const o = [];
  const w = P.wrinkles;
  if (w > 0.03) {
    const fy = lerp(G.top, G.ty, 0.72);
    for (let i = 0; i < 3; i++) o.push(stroke([[-G.tx * 0.5, fy + i * 7 + 2], [0, fy + i * 7 - 1], [G.tx * 0.5, fy + i * 7 + 2]], 0.2, 0.7, lc, w * 0.45 * (1 - i * 0.2), 0.3, 0.3));
    for (const s of [-1, 1]) { const x = s * (G.ex + G.ew * 0.55), y = G.ey; for (let i = -1; i <= 1; i++) o.push(stroke([[x, y + i * 2], [x + s * 7, y + i * 5]], 0.5, 0.15, lc, w * 0.5, 0.1, 0.5)); o.push(stroke([[s * 6, G.ey - G.eh * 0.6 - 4], [s * 5, G.ey - G.eh * 0.6 - 14]], 0.2, 0.6, lc, w * 0.4)); }
  }
  if (P.smileLines > 0.03) for (const s of [-1, 1]) { const st = [s * (13 * P.noseW + 6), G.ny - 8], en = [s * (G.mw / 2 + 6), G.my + 6]; o.push(stroke([st, [s * (Math.abs(en[0]) + 5), lerp(st[1], en[1], 0.45)], en], 0.3, 0.9, lc, P.smileLines * 0.55, 0.2, 0.4)); }
  if (P.doubleChin > 0.03) o.push(stroke([[-G.chx - 22, G.chinY + 2], [0, G.chinY + 10 + 10 * P.doubleChin], [G.chx + 22, G.chinY + 2]], 0.2, 0.9, lc, P.doubleChin * 0.7, 0.3, 0.3));
  if (P.cleft > 0.03) o.push(stroke([[0, G.chinY - 12], [0.4, G.chinY - 3]], 0.7, 0.2, lc, P.cleft * 0.7, 0.2, 0.5));
  if (P.cheekFull < 0.12 && P.detail > 0.3) for (const s of [-1, 1]) o.push(stroke([[s * G.cx * 0.82, G.cy + 6], [s * G.cx * 0.74, G.cy + 26], [s * G.cx * 0.7, G.cy + 42]], 0.2, 0.8, lc, Math.min(1, (0.12 - P.cheekFull) * 3) * P.detail, 0.3, 0.3));
  return o.join('');
};

// drag handles on the canvas (MetaHuman style)
X.handles = function (P0) {
  const P = X.derive(P0), G = X.geom(P);
  return [
    { id: 'eye', at: [G.ex, G.ey], x: ['eyeSpace', 1 / 41], y: ['eyeY', 1 / 40], tip: 'Eye: spacing / height' },
    { id: 'eyeC', at: [G.ex + G.ew / 2, G.ey - P.eyeTilt * G.eh * 0.42], x: ['eyeW', 1 / 18], y: ['eyeTilt', -1 / 8], tip: 'Eye corner: width / tilt' },
    { id: 'lid', at: [G.ex, G.ey - G.eh * 0.55], x: ['upSide', 1 / 12], y: ['upH', -1 / 14], tip: 'Upper lid: side / height' },
    { id: 'lidL', at: [G.ex, G.ey + G.eh * 0.45], x: ['loSide', 1 / 12], y: ['loH', 1 / 12], tip: 'Lower lid: side / height' },
    { id: 'brow', at: [G.ex + G.ew * 0.1, G.ey - G.eh * 0.5 - 14 - P.browY * 14 - P.browArch * 10], x: ['browArchPos', 1 / 25], y: ['browY', -1 / 14], tip: 'Brow: arch position / height' },
    { id: 'nose', at: [0, G.ny], x: ['noseW', 1 / 10], y: ['noseL', 1 / 22], tip: 'Nose: width / length' },
    { id: 'mouth', at: [G.mw / 2, G.my], x: ['mouthW', 1 / 25], y: ['corners', -1 / 6], tip: 'Mouth corner: width / smile' },
    { id: 'lip', at: [0, G.my + 11 * P.lipLow], x: null, y: ['lipLow', 1 / 11], tip: 'Lower lip: fullness' },
    { id: 'cheek', at: [G.cx, G.cy], x: ['cheekW', 1 / 100], y: ['cheekY', 1 / 40], tip: 'Cheekbone: width / height' },
    { id: 'jaw', at: [G.jx, G.jy], x: ['jawW', 1 / 100], y: ['jawY', 1 / (G.chinY - G.cy)], tip: 'Jaw corner: width / height' },
    { id: 'chin', at: [G.chx, G.chinY], x: ['chinW', 1 / 100], y: ['chinL', 1 / 40], tip: 'Chin: width / length' },
    { id: 'temple', at: [G.tx, G.ty], x: ['foreheadW', 1 / 96], y: null, tip: 'Forehead width' },
  ];
};
})(FCX);

}
