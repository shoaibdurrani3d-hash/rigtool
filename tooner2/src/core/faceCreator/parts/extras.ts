// @ts-nocheck
// Face Creator engine - extras (the approved mockup v3 engine, plain JS kept as is)
export function install(FCX: any): void {
// Tooner Face Creator v2 - marks, accessories (hats, glasses, jewellery), creature / haunted layers
(function (X) {
'use strict';
const { lerp, clamp, f, P2, adj, mix, curve, dense, poly, ribbon, stroke, mirrorX, rng, glowFilter } = X;
const NOT = (k, v) => P => P[k] !== v;
X.def('Marks & accessories', [
  { h: 'Face marks', k: 'freckles', l: 'Freckles', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'many' },
  { k: 'moles', l: 'Beauty marks', t: 'r', a: 0, b: 3, d: 0, step: 1, lo: '0', hi: '3', raw: 1 },
  { k: 'scar', l: 'Scar', t: 's', o: ['none', 'slash', 'cross', 'stitched', 'claw'], d: 'none' },
  { k: 'scarX', l: 'Scar left / right', t: 'r', a: -1, b: 1, d: 0.5, lo: 'left', hi: 'right', vis: NOT('scar', 'none'), raw: 1 },
  { k: 'scarY', l: 'Scar up / down', t: 'r', a: -1, b: 1, d: -0.2, lo: 'up', hi: 'down', vis: NOT('scar', 'none'), raw: 1 },
  { k: 'scarAng', l: 'Scar angle', t: 'r', a: -90, b: 90, d: 30, lo: '-90°', hi: '90°', vis: NOT('scar', 'none'), raw: 1 },
  { k: 'scarLen', l: 'Scar length', t: 'r', a: 0.2, b: 2, d: 1, lo: 'short', hi: 'long', vis: NOT('scar', 'none'), raw: 1 },
  { k: 'facePaint', l: 'Face paint / tattoo', t: 's', o: ['none', 'cheek stripes', 'nose stripe', 'forehead dots', 'war band', 'tear tattoo', 'tribal lines'], d: 'none' },
  { k: 'paintCol', l: 'Paint colour', t: 'c', d: '#f4f4f0', sw: ['#f4f4f0', '#141414', '#c02a2a', '#2a5ac0', '#e8c020', '#2a9a5a'], vis: NOT('facePaint', 'none') },
  { k: 'cheekMarks', l: 'Cheek marks', t: 's', o: ['none', 'blush lines', 'whiskers', 'hearts'], d: 'none' },
  { k: 'bandage', l: 'Bandage', t: 's', o: ['none', 'nose', 'cheek', 'forehead'], d: 'none' },
  { h: 'Headwear', k: 'hat', l: 'Hat', t: 's', o: ['none', 'cap', 'beanie', 'beret', 'fedora', 'top hat', 'witch hat', 'turban', 'headscarf', 'headband', 'crown'], d: 'none' },
  { k: 'hatCol', l: 'Hat colour', t: 'c', d: '#c0303a', sw: ['#c0303a', '#2a3a6a', '#2b2b30', '#e6e2d8', '#4f7a4a', '#d9a03a', '#7a4ab0', '#e8a020'], vis: NOT('hat', 'none') },
  { k: 'hatCol2', l: 'Hat band / brim', t: 'c', d: '#2b2b30', sw: ['#2b2b30', '#e6e2d8', '#c0303a', '#d9a03a'], vis: NOT('hat', 'none') },
  { k: 'hatSize', l: 'Hat size', t: 'r', a: 0.6, b: 1.5, d: 1, lo: 'small', hi: 'big', vis: NOT('hat', 'none') },
  { k: 'hatTilt', l: 'Hat tilt', t: 'r', a: -1, b: 1, d: 0, lo: 'left', hi: 'right', vis: NOT('hat', 'none'), raw: 1 },
  { k: 'hatY', l: 'Hat height', t: 'r', a: -1, b: 1, d: 0, lo: 'low', hi: 'high', vis: NOT('hat', 'none'), raw: 1 },
  { h: 'Glasses', k: 'glasses', l: 'Glasses', t: 's', o: ['none', 'round', 'square', 'cat eye', 'half rim', 'sun', 'monocle'], d: 'none' },
  { k: 'glassesCol', l: 'Frame colour', t: 'c', d: '#2a2422', sw: ['#2a2422', '#8a6a2a', '#c0303a', '#2a4a9a', '#7a4ab0', '#e8e6e0'], vis: NOT('glasses', 'none') },
  { k: 'glassesSize', l: 'Frame size', t: 'r', a: 0.7, b: 1.4, d: 1, lo: 'small', hi: 'big', vis: NOT('glasses', 'none') },
  { k: 'lensTint', l: 'Lens tint', t: 'r', a: 0, b: 1, d: 0.12, lo: 'clear', hi: 'dark', vis: NOT('glasses', 'none'), raw: 1 },
  { h: 'Jewellery', k: 'earring', l: 'Earrings', t: 's', o: ['none', 'stud', 'hoop', 'drop'], d: 'none' },
  { k: 'noseRing', l: 'Nose piercing', t: 's', o: ['none', 'stud', 'ring', 'septum'], d: 'none' },
  { k: 'necklace', l: 'Necklace', t: 's', o: ['none', 'chain', 'choker', 'pearls', 'pendant'], d: 'none' },
  { k: 'metalCol', l: 'Metal', t: 'c', d: '#e0b84a', sw: ['#e0b84a', '#c8ccd4', '#b87a4a', '#2a2a2a'] },
  { k: 'gemCol', l: 'Gem', t: 'c', d: '#3a8ad8', sw: ['#3a8ad8', '#d83a5a', '#3ad87a', '#f4f4f0'] },
]);
X.def('Creature FX', [
  { h: 'Skin layers', k: 'sockets', l: 'Dark eye sockets', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'hollow' },
  { k: 'socketCol', l: 'Socket colour', t: 'c', d: '#2a1a2a', sw: ['#2a1a2a', '#1a1a1a', '#3a0a0a', '#1a2a3a'] },
  { k: 'veinsFace', l: 'Veins on face', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'many' },
  { k: 'veinFaceCol', l: 'Vein colour', t: 'c', d: '#5a4ab0', sw: ['#5a4ab0', '#2a6a3a', '#8a1a2a', '#1a1a1a'] },
  { k: 'cracks', l: 'Cracks', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'broken' },
  { k: 'spots', l: 'Rot / spots', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'rotten' },
  { k: 'spotCol', l: 'Spot colour', t: 'c', d: '#6a7a3a', sw: ['#6a7a3a', '#5a3a2a', '#8a2a3a', '#3a3a5a'] },
  { k: 'stitches', l: 'Stitches', t: 's', o: ['none', 'forehead', 'cheek', 'mouth corners', 'all over'], d: 'none' },
  { h: 'Horror', k: 'blood', l: 'Blood drips', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'heavy' },
  { k: 'bloodFrom', l: 'Drips from', t: 's', o: ['eyes', 'mouth', 'nose', 'forehead'], d: 'eyes', vis: P => P.blood > 0.02 },
  { k: 'bloodCol', l: 'Blood colour', t: 'c', d: '#9a0a14', sw: ['#9a0a14', '#3a0a0a', '#2a8a1a', '#1a1a1a'], vis: P => P.blood > 0.02 },
  { k: 'horns', l: 'Horns', t: 's', o: ['none', 'small', 'devil', 'ram', 'long'], d: 'none' },
  { k: 'hornSize', l: 'Horn size', t: 'r', a: 0.5, b: 1.5, d: 1, lo: 'small', hi: 'big', vis: NOT('horns', 'none') },
  { k: 'hornCol', l: 'Horn colour', t: 'c', d: '#e8dcc0', sw: ['#e8dcc0', '#2a2a2a', '#8a1a1a', '#6a4a2a'], vis: NOT('horns', 'none') },
  { k: 'ghost', l: 'Ghostly (see-through)', t: 'r', a: 0, b: 1, d: 0, lo: 'solid', hi: 'ghost', max: 0.9 },
  { k: 'aura', l: 'Aura glow', t: 'r', a: 0, b: 1, d: 0, lo: 'none', hi: 'strong' },
  { k: 'auraCol', l: 'Aura colour', t: 'c', d: '#7af5c0', sw: ['#7af5c0', '#ff3a3a', '#a07aff', '#ffe08a', '#ffffff'] },
]);

// ---------- marks on the face ----------
X.accMarks = function (P, G, lc) {
  const o = [], r = rng(21);
  if (P.freckles > 0.02) { let s = ''; const n = Math.round(10 + 50 * P.freckles); for (let i = 0; i < n; i++) { const sd = r() < 0.5 ? -1 : 1, x = sd * (8 + r() * (G.ex + G.ew * 0.4)), y = G.ey + G.eh * 0.6 + 4 + r() * (G.ny - G.ey) * 0.8 - Math.abs(x) * 0.05; s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(0.6 + r() * 0.9)}"/>`; } o.push(`<g fill="${adj(P.skin, -0.25, -8, 0.1)}" opacity="${f(0.4 + 0.5 * P.freckles)}">${s}</g>`); }
  for (let i = 0; i < Math.round(P.moles); i++) { const pos = [[G.ex * 0.9, G.ny + 4], [-G.mw * 0.6, G.my - 6], [G.ex + 6, G.ey + G.eh + 6]][i]; o.push(`<circle cx="${f(pos[0])}" cy="${f(pos[1])}" r="1.6" fill="${adj(P.skin, -0.5)}"/>`); }
  const pc = P.paintCol, fp = P.facePaint;
  if (fp === 'cheek stripes') for (const s of [-1, 1]) for (let i = 0; i < 2; i++) o.push(stroke([[s * (G.ex - 8), G.ey + G.eh + 8 + i * 9], [s * (G.cx * 0.85), G.ey + G.eh + 4 + i * 9]], 2.6, 1.4, pc, 0.9, 0.15, 0.3));
  if (fp === 'nose stripe') o.push(stroke([[0, G.ty + 10], [0, G.ny - 12]], 3.5, 2, pc, 0.85, 0.2, 0.3));
  if (fp === 'forehead dots') for (let i = -2; i <= 2; i++) o.push(`<circle cx="${f(i * 9)}" cy="${f(G.ty + 18 - Math.abs(i) * 3)}" r="2.2" fill="${pc}"/>`);
  if (fp === 'war band') o.push(`<path d="${poly([[-G.cx * 1.02, G.ey - G.eh * 0.9], [G.cx * 1.02, G.ey - G.eh * 0.9], [G.cx * 1.02, G.ey + G.eh * 0.9], [-G.cx * 1.02, G.ey + G.eh * 0.9]])}" fill="${pc}" opacity="0.75" clip-path="url(#facec)"/>`);
  if (fp === 'tear tattoo') o.push(`<path d="M${f(G.ex - G.ew * 0.2)} ${f(G.ey + G.eh + 6)}c-3 4 -3 7 0 8c3 -1 3 -4 0 -8z" fill="${pc}"/>`);
  if (fp === 'tribal lines') for (const s of [-1, 1]) o.push(stroke([[s * 6, G.ty + 4], [s * 16, G.ty + 20], [s * (G.ex + 6), G.ey - G.eh - 8], [s * (G.cx * 0.9), G.ey + 6], [s * (G.cx * 0.75), G.ny + 10]], 1.8, 0.6, pc, 0.9, 0.1, 0.4));
  const cm = P.cheekMarks;
  if (cm === 'blush lines') for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const x = s * (G.ex + G.ew * 0.05 + i * 5); o.push(stroke([[x + 2, G.ey + G.eh * 0.5 + 11], [x - 2, G.ey + G.eh * 0.5 + 19]], 0.9, 0.5, adj(P.blushCol, -0.15), 0.8, 0.2, 0.3)); }
  if (cm === 'whiskers') for (const s of [-1, 1]) for (let i = -1; i <= 1; i++) o.push(stroke([[s * (G.mw * 0.6), G.ny + 10 + i * 5], [s * (G.cx * 1.25), G.ny + 6 + i * 9]], 0.8, 0.2, lc, 0.85, 0.1, 0.6));
  if (cm === 'hearts') for (const s of [-1, 1]) o.push(`<path d="${X.heart(s * (G.ex + G.ew * 0.2), G.ey + G.eh * 0.5 + 15, 4, 4)}" fill="#e8507a" opacity="0.85"/>`);
  if (P.scar !== 'none') {
    const cx = P.scarX * G.cx * 0.7, cy = G.ey + P.scarY * 60, L = 22 * P.scarLen, a = P.scarAng * Math.PI / 180, dx = Math.cos(a) * L, dy = Math.sin(a) * L, sc = adj(P.skin, -0.22, 0, 0.1);
    const slash = (ox, oy) => stroke([[cx - dx + ox, cy - dy + oy], [cx + ox + dy * 0.05, cy + oy - dx * 0.05], [cx + dx + ox, cy + dy + oy]], 0.4, 1.8, sc, 0.9, 0.2, 0.2) + stroke([[cx - dx * 0.9 + ox + 1, cy - dy * 0.9 + oy], [cx + dx * 0.9 + ox + 1, cy + dy * 0.9 + oy]], 0.2, 0.5, adj(P.skin, 0.12), 0.7, 0.3, 0.3);
    if (P.scar === 'slash' || P.scar === 'stitched') o.push(slash(0, 0));
    if (P.scar === 'cross') { o.push(slash(0, 0)); const a2 = a + 1.3, ex = Math.cos(a2) * L * 0.8, ey = Math.sin(a2) * L * 0.8; o.push(stroke([[cx - ex, cy - ey], [cx + ex, cy + ey]], 0.4, 1.6, sc, 0.9, 0.2, 0.2)); }
    if (P.scar === 'claw') for (let i = -1; i <= 1; i++) o.push(slash(i * 6 * Math.sin(a + 1.57), i * 6 * Math.cos(a + 1.57) * -1));
    if (P.scar === 'stitched') for (let i = -3; i <= 3; i++) { const px = cx + dx * i / 3.5, py = cy + dy * i / 3.5, nx = -Math.sin(a) * 4, ny = Math.cos(a) * 4; o.push(stroke([[px - nx, py - ny], [px + nx, py + ny]], 0.6, 0.6, '#2a1a1a', 0.85, 0.05, 0.05)); }
  }
  if (P.bandage !== 'none') { const at = P.bandage === 'nose' ? [0, G.ny - 16, 0] : P.bandage === 'cheek' ? [G.cx * 0.55, G.ny - 4, -20] : [-G.tx * 0.3, G.ty + 16, 15]; o.push(`<g transform="translate(${f(at[0])},${f(at[1])}) rotate(${at[2]})"><rect x="-14" y="-5" width="28" height="10" rx="3" fill="#f0d8b8" stroke="${lc}" stroke-width="0.8"/><rect x="-5" y="-4" width="10" height="8" fill="#e6c8a0"/><g fill="#c8a888">${[-9, 9].map(x => `<circle cx="${x}" cy="-1.5" r="0.7"/><circle cx="${x}" cy="1.5" r="0.7"/>`).join('')}</g></g>`); }
  return o.join('');
};

// ---------- headwear, glasses, jewellery ----------
X.hatCoversHair = P => P.hat === 'turban' || P.hat === 'headscarf';
X.accBack = function (P, G, lc) {
  if (P.hat !== 'headscarf') return '';
  const W = G.tx * 1.3 * P.hatSize, lw = 0.8 + P.outline * 1.8;
  const pts = [[0, G.top - 24], [W, G.top + 10], [W * 1.12, G.ty + 40], [W * 1.05, G.chinY + 20], [W * 1.5, G.chinY + 110], [-W * 1.5, G.chinY + 110], [-W * 1.05, G.chinY + 20], [-W * 1.12, G.ty + 40], [-W, G.top + 10]];
  return `<path d="${curve(pts, true)}" fill="${adj(P.hatCol, -0.08)}" stroke="${lc}" stroke-width="${f(lw)}"/>`;
};
X.accNeck = function (P, G, lc) {
  const o = [], nx = G.nx || 36, y0 = G.chinY + 36, mc = P.metalCol, nk = P.necklace;
  if (nk === 'choker') o.push(`<path d="M${f(-nx * 1.02)} ${f(G.chinY + 22)}Q0 ${f(G.chinY + 34)} ${f(nx * 1.02)} ${f(G.chinY + 22)}" stroke="#1a1a1a" stroke-width="5" fill="none"/>`);
  const U = [[-nx - 4, y0 - 6], [-nx * 0.6, y0 + 22], [0, y0 + 34], [nx * 0.6, y0 + 22], [nx + 4, y0 - 6]], d = dense(U, false, null, 8);
  if (nk === 'chain' || nk === 'pendant') { let s = ''; d.forEach((p, i) => { if (i % 2 === 0) s += `<ellipse cx="${f(p[0])}" cy="${f(p[1])}" rx="2.2" ry="1.4" fill="none" stroke="${mc}" stroke-width="1"/>`; }); o.push(s); }
  if (nk === 'pendant') o.push(`<path d="M0 ${f(y0 + 34)}l-6 7l6 11l6 -11z" fill="${P.gemCol}" stroke="${adj(mc, -0.3)}" stroke-width="1"/>`);
  if (nk === 'pearls') o.push(d.filter((_, i) => i % 2 === 0).map(p => `<circle cx="${f(p[0])}" cy="${f(p[1])}" r="2.6" fill="#f4f0e8" stroke="#b8b0a0" stroke-width="0.5"/>`).join(''));
  return o.join('');
};
X.accFront = function (P, G, lc) {
  const LN = X.ln(P, 'acc', lc, 0.8 + P.outline * 1.8); lc = LN.c;
  const o = [], lw = Math.max(0.001, LN.w), hc = P.hatCol, h2 = P.hatCol2, gl = [];
  // nose piercing
  const w = 15 * P.noseW;
  if (P.noseRing === 'stud') o.push(`<circle cx="${f(w * 0.8)}" cy="${f(G.ny - 3)}" r="1.8" fill="${P.metalCol}"/>`);
  if (P.noseRing === 'ring') o.push(`<circle cx="${f(w * 0.85)}" cy="${f(G.ny + 1)}" r="4" fill="none" stroke="${P.metalCol}" stroke-width="1.4"/>`);
  if (P.noseRing === 'septum') o.push(`<path d="M-4 ${f(G.ny + 2)}a4 4 0 0 0 8 0" fill="none" stroke="${P.metalCol}" stroke-width="1.6"/>`);
  // glasses
  const o0 = o.length;
  if (P.glasses !== 'none') {
    const gs = P.glassesSize, rw = (G.ew * 0.72 + 6) * gs, rh = (Math.max(G.eh * 0.9, G.ew * 0.42) + 6) * gs, col = P.glassesCol, sun = P.glasses === 'sun', tint = sun ? 0.92 : P.lensTint;
    const lens = sun ? '#1f2228' : '#cfe0ea';
    for (const s of [-1, 1]) {
      if (P.glasses === 'monocle' && s < 0) continue;
      const x = s * G.ex, y = G.ey + 1;
      if (P.glasses === 'round' || sun || P.glasses === 'monocle') o.push(`<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rw)}" ry="${f(Math.max(rh, rw * 0.9))}" fill="${lens}" fill-opacity="${f(tint)}" stroke="${col}" stroke-width="2.4"/>`);
      else if (P.glasses === 'cat eye') o.push(`<path d="${curve([[x - s * rw, y - rh * 0.4], [x, y - rh], [x + s * rw * 1.25, y - rh * 1.25], [x + s * rw, y + rh * 0.4], [x, y + rh * 0.9], [x - s * rw * 0.95, y + rh * 0.5]], true, [1, 1, 0, 1, 1, 1])}" fill="${lens}" fill-opacity="${f(tint)}" stroke="${col}" stroke-width="2.6"/>`);
      else if (P.glasses === 'half rim') o.push(`<rect x="${f(x - rw)}" y="${f(y - rh * 0.6)}" width="${f(rw * 2)}" height="${f(rh * 1.6)}" rx="6" fill="${lens}" fill-opacity="${f(tint)}" stroke="${col}" stroke-width="0.8"/><path d="M${f(x - rw)} ${f(y - rh * 0.4)}Q${f(x)} ${f(y - rh * 0.75)} ${f(x + rw)} ${f(y - rh * 0.4)}" stroke="${col}" stroke-width="3" fill="none"/>`);
      else o.push(`<rect x="${f(x - rw)}" y="${f(y - rh)}" width="${f(rw * 2)}" height="${f(rh * 2)}" rx="6" fill="${lens}" fill-opacity="${f(tint)}" stroke="${col}" stroke-width="2.6"/>`);
      if (P.glasses !== 'monocle') o.push(`<path d="M${f(x + s * rw)} ${f(y - 2)}L${f(s * (G.edgeX(y) + 2))} ${f(y - 4)}" stroke="${col}" stroke-width="2.2"/>`);
      else o.push(`<path d="M${f(x + rw * 0.7)} ${f(y + rh * 0.7)}q10 30 -4 60" stroke="${P.metalCol}" stroke-width="0.8" fill="none"/>`);
      o.push(`<ellipse cx="${f(x - rw * 0.35)}" cy="${f(y - rh * 0.4)}" rx="${f(rw * 0.3)}" ry="${f(rh * 0.15)}" fill="#fff" opacity="${sun ? 0.25 : 0.35}"/>`);
    }
    if (P.glasses !== 'monocle') o.push(`<path d="M${f(-G.ex + rw)} ${f(G.ey - 2)}Q0 ${f(G.ey - 8)} ${f(G.ex - rw)} ${f(G.ey - 2)}" fill="none" stroke="${col}" stroke-width="2.2"/>`);
  }
  { const gs = o.splice(o0); if (gs.length) o.push(X.place(P, 'glasses', gs.join(''), 0, G.ey)); }
  // hats
  const hat = P.hat; if (hat === 'none') return o.join('');
  const W = G.tx * (1.14 + P.hairVol * 0.12) * P.hatSize, base = G.ty - 10 - P.hatY * 18 - (P.hairVol * 6), top = G.top - 16 - P.hairVol * 14;
  const hs = [];
  const dome = (w, h, yb) => curve([[-w, yb], [-w * 0.95, lerp(yb, h, 0.55)], [-w * 0.6, h + 6], [0, h], [w * 0.6, h + 6], [w * 0.95, lerp(yb, h, 0.55)], [w, yb]], true, [0.2, 1, 1, 1, 1, 1, 0.2]);
  if (hat === 'cap') { hs.push(`<path d="${dome(W, top, base)}" fill="${hc}" stroke="${lc}" stroke-width="${f(lw)}"/>`, stroke([[0, top + 1], [0, base - 2]], 0.6, 0.6, adj(hc, -0.25), 0.7), stroke([[-W * 0.55, top + 10], [-W * 0.6, base - 4]], 0.5, 0.5, adj(hc, -0.25), 0.6), stroke([[W * 0.55, top + 10], [W * 0.6, base - 4]], 0.5, 0.5, adj(hc, -0.25), 0.6), `<circle cx="0" cy="${f(top + 1)}" r="4" fill="${hc}" stroke="${lc}" stroke-width="${f(lw * 0.7)}"/>`, `<path d="${curve([[-W * 0.95, base - 2], [0, base + 16], [W * 0.95, base - 2], [0, base + 4]], true)}" fill="${h2}" stroke="${lc}" stroke-width="${f(lw)}"/>`); }
  if (hat === 'beanie') { hs.push(`<path d="${dome(W, top - 8, base - 4)}" fill="${hc}" stroke="${lc}" stroke-width="${f(lw)}"/>`); let rib = ''; for (let i = -5; i <= 5; i++) rib += stroke([[i * W / 6, base - 2], [i * W / 6 * 0.9, top + 14]], 0.5, 0.3, adj(hc, -0.15), 0.6); hs.push(rib, `<rect x="${f(-W * 1.02)}" y="${f(base - 16)}" width="${f(W * 2.04)}" height="20" rx="8" fill="${adj(hc, -0.06)}" stroke="${lc}" stroke-width="${f(lw)}"/>`, `<circle cx="0" cy="${f(top - 12)}" r="11" fill="${h2}" stroke="${lc}" stroke-width="${f(lw)}"/>`); }
  if (hat === 'beret') hs.push(`<ellipse cx="${f(W * 0.15)}" cy="${f(top + 14)}" rx="${f(W * 1.15)}" ry="${f(26 * P.hatSize)}" fill="${hc}" stroke="${lc}" stroke-width="${f(lw)}" transform="rotate(-8 0 ${f(top)})"/><path d="M${f(W * 0.1)} ${f(top - 10)}l0 -8" stroke="${lc}" stroke-width="2.5"/>`);
  if (hat === 'fedora' || hat === 'top hat' || hat === 'witch hat') {
    const bw2 = W * (hat === 'witch hat' ? 1.9 : 1.6), cw = W * 0.82, ch = hat === 'top hat' ? 110 : 70;
    if (hat === 'witch hat') hs.push(`<path d="${curve([[-cw, base - 8], [-cw * 0.3, top - 40], [cw * 0.6, top - 120 * P.hatSize], [cw * 0.2, top - 30], [cw, base - 8]], true, [0, 1, 0, 1, 0])}" fill="${hc}" stroke="${lc}" stroke-width="${f(lw)}"/>`);
    else hs.push(`<path d="${hat === 'top hat' ? poly([[-cw, base - 6], [-cw * 0.95, base - ch * P.hatSize], [cw * 0.95, base - ch * P.hatSize], [cw, base - 6]]) : curve([[-cw, base - 6], [-cw * 0.85, base - ch], [-cw * 0.2, base - ch + 6], [0, base - ch + 14], [cw * 0.2, base - ch + 6], [cw * 0.85, base - ch], [cw, base - 6]], true, [0, 1, 1, 0.5, 1, 1, 0])}" fill="${hc}" stroke="${lc}" stroke-width="${f(lw)}"/>`);
    hs.push(`<rect x="${f(-cw * 0.98)}" y="${f(base - 22)}" width="${f(cw * 1.96)}" height="12" fill="${h2}"/>`, `<ellipse cx="0" cy="${f(base - 6)}" rx="${f(bw2)}" ry="${f(12 * P.hatSize)}" fill="${adj(hc, -0.05)}" stroke="${lc}" stroke-width="${f(lw)}"/>`);
  }
  if (hat === 'turban') { const tw = W * 1.08, th2 = top - 26; hs.push(`<path d="${dome(tw, th2, base + 8)}" fill="${hc}" stroke="${lc}" stroke-width="${f(lw)}"/>`); for (let i = 0; i < 5; i++) { const y = lerp(base, th2 + 20, i / 5); hs.push(stroke([[-tw * 0.95, y + 6], [0, y - 10 - i * 2], [tw * 0.95, y - 4]], 0.4, 1.4, adj(hc, -0.2), 0.75, 0.2, 0.2)); } hs.push(stroke([[-tw * 0.3, base + 4], [tw * 0.1, th2 + 14]], 0.5, 1.6, adj(hc, -0.25), 0.8)); }
  if (hat === 'headscarf') { const fw = G.tx * 1.1 * P.hatSize, pts = [[0, G.top - 18], [fw, G.top + 6], [fw * 1.04, G.ty + 20], [G.edgeX(G.ey) + 10, G.ey], [G.edgeX(G.jy) + 8, G.jy], [G.chx + 10, G.chinY + 14], [0, G.chinY + 22], [-G.chx - 10, G.chinY + 14], [-G.edgeX(G.jy) - 8, G.jy], [-G.edgeX(G.ey) - 10, G.ey], [-fw * 1.04, G.ty + 20], [-fw, G.top + 6]]; const inner = G.dense.filter(p => p[1] < G.chinY - 4).map(p => [p[0] * 1.03, p[1] < G.ty ? Math.max(p[1], G.ty - 22) : p[1]]); hs.push(`<path d="${curve(pts, true)}${poly(inner)}" fill="${hc}" fill-rule="evenodd" stroke="${lc}" stroke-width="${f(lw)}"/>`); hs.push(stroke([[-fw * 0.7, G.top + 20], [0, G.top + 4], [fw * 0.7, G.top + 20]], 0.4, 1.2, adj(hc, -0.2), 0.6)); }
  if (hat === 'headband') hs.push(`<path d="${ribbon(dense([[-G.tx * 1.05, G.ty - 4], [0, G.ty - 22], [G.tx * 1.05, G.ty - 4]], false, null, 10), () => 6)}" fill="${hc}" stroke="${lc}" stroke-width="${f(lw)}"/>`);
  if (hat === 'crown') { const cw = W * 0.72, yb = top + 16, pts = [[-cw, yb]]; for (let i = 0; i <= 8; i++) pts.push([lerp(-cw, cw, i / 8), i % 2 ? yb - 18 : yb - 42 * P.hatSize]); pts.push([cw, yb]); hs.push(`<path d="${poly(pts)}" fill="#e8c040" stroke="${lc}" stroke-width="${f(lw)}"/>`, `<rect x="${f(-cw)}" y="${f(yb - 10)}" width="${f(cw * 2)}" height="10" fill="#d0a020" stroke="${lc}" stroke-width="${f(lw * 0.6)}"/>`, [-0.5, 0, 0.5].map(k => `<circle cx="${f(cw * k)}" cy="${f(yb - 5)}" r="3" fill="${P.gemCol}"/>`).join('')); }
  o.push(X.place(P, 'hat', `<g transform="rotate(${f(P.hatTilt * 14)} 0 ${f(base)})">${hs.join('')}</g>`, 0, base));
  return o.join('');
};

// ---------- creature / haunted ----------
X.fxSkin = function (P, G, lc) {
  const o = [], r = rng(61);
  if (P.sockets > 0.02) for (const s of [-1, 1]) o.push(`<ellipse cx="${f(s * G.ex)}" cy="${f(G.ey)}" rx="${f(G.ew * 0.75 + 6)}" ry="${f(G.eh * 0.9 + 10)}" fill="${P.socketCol}" opacity="${f(P.sockets * 0.85)}" filter="url(#soft2)"/>`);
  if (P.spots > 0.02) { let s = ''; for (let i = 0; i < Math.round(4 + P.spots * 14); i++) { const x = (r() - 0.5) * G.cx * 1.8, y = lerp(G.top + 20, G.chinY - 10, r()), R = 4 + r() * 12 * P.spots; s += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(R)}" ry="${f(R * (0.6 + r() * 0.6))}" fill="${P.spotCol}" opacity="${f(0.3 + 0.4 * P.spots)}"/>`; } o.push(`<g filter="url(#soft)">${s}</g>`); }
  if (P.veinsFace > 0.02) { const branch = (x, y, a, L, w, d) => { if (d > 3 || L < 3) return ''; const x2 = x + Math.cos(a) * L, y2 = y + Math.sin(a) * L; let s = stroke([[x, y], [lerp(x, x2, 0.5) + (r() - 0.5) * 4, lerp(y, y2, 0.5) + (r() - 0.5) * 4], [x2, y2]], w, w * 0.6, P.veinFaceCol, 0.75, 0.05, 0.4); s += branch(x2, y2, a + 0.5 + r() * 0.3, L * 0.65, w * 0.6, d + 1) + branch(x2, y2, a - 0.5 - r() * 0.3, L * 0.6, w * 0.6, d + 1); return s; }; for (let i = 0; i < Math.round(2 + P.veinsFace * 6); i++) { const s = r() < 0.5 ? -1 : 1, y = lerp(G.ty, G.chinY - 20, r()), x = s * G.edgeX(y); o.push(branch(x, y, s > 0 ? Math.PI + (r() - 0.5) : (r() - 0.5), 16 + r() * 14, 1.4, 0)); } }
  if (P.cracks > 0.02) for (let i = 0; i < Math.round(1 + P.cracks * 5); i++) { const s = r() < 0.5 ? -1 : 1, y0 = lerp(G.top + 20, G.chinY - 20, r()), pts = [[s * G.edgeX(y0) * 1.02, y0]]; for (let k = 1; k < 6; k++) pts.push([pts[k - 1][0] - s * (6 + r() * 8), pts[k - 1][1] + (r() - 0.5) * 14]); o.push(`<path d="${poly(pts, false)}" fill="none" stroke="#1a1012" stroke-width="${f(0.8 + P.cracks)}" stroke-linejoin="bevel" opacity="0.85"/>`); }
  return o.join('');
};
X.fxFront = function (P, G, lc) {
  const o = [];
  // stitches
  const stitchLine = (pts) => { let s = `<path d="${curve(pts, false)}" fill="none" stroke="#2a1a1a" stroke-width="1.4"/>`; const d = dense(pts, false, null, 4); d.forEach((p, i) => { if (i % 2 || i === 0 || i === d.length - 1) return; const q = d[i + 1] || p, a = Math.atan2(q[1] - p[1], q[0] - p[0]) + Math.PI / 2; s += `<path d="M${f(p[0] - Math.cos(a) * 4)} ${f(p[1] - Math.sin(a) * 4)}L${f(p[0] + Math.cos(a) * 4)} ${f(p[1] + Math.sin(a) * 4)}" stroke="#2a1a1a" stroke-width="1.2"/>`; }); return s; };
  const sti = P.stitches;
  if (sti === 'forehead' || sti === 'all over') o.push(stitchLine([[-G.tx * 0.8, G.ty - 4], [0, G.ty - 14], [G.tx * 0.8, G.ty]]));
  if (sti === 'cheek' || sti === 'all over') o.push(stitchLine([[G.cx * 0.35, G.ey + G.eh + 8], [G.cx * 0.6, G.ny], [G.jx * 0.75, G.jy + 4]]));
  if (sti === 'mouth corners' || sti === 'all over') for (const s of [-1, 1]) o.push(stitchLine([[s * G.mw / 2, G.my], [s * (G.mw / 2 + 18), G.my - 8], [s * (G.mw / 2 + 30), G.my - 18]]));
  // blood drips
  if (P.blood > 0.02) {
    const src = P.bloodFrom, starts = src === 'eyes' ? [[-G.ex, G.ey + G.eh * 0.45], [G.ex, G.ey + G.eh * 0.45]] : src === 'mouth' ? [[-G.mw * 0.2, G.my + 8], [G.mw * 0.25, G.my + 6]] : src === 'nose' ? [[-6, G.ny + 4], [6, G.ny + 4]] : [[-14, G.ty - 6], [8, G.ty - 10], [26, G.ty - 4]];
    const r = rng(71);
    for (const [x, y] of starts) for (let i = 0; i < 1 + Math.round(P.blood * 2); i++) { const xx = x + (r() - 0.5) * 8, L = 14 + r() * 50 * P.blood, w = 1.6 + r() * 2.4; o.push(`<path d="M${f(xx - w)} ${f(y)}L${f(xx - w * 0.7)} ${f(y + L)}a${f(w * 1.3)} ${f(w * 1.3)} 0 1 0 ${f(w * 1.4)} 0L${f(xx + w)} ${f(y)}Z" fill="${P.bloodCol}" opacity="0.92"/><circle cx="${f(xx - w * 0.3)}" cy="${f(y + L)}" r="${f(w * 0.35)}" fill="#fff" opacity="0.35"/>`); }
  }
  // horns
  if (P.horns !== 'none') {
    const o1 = o.length, LN = X.ln(P, 'fx', lc, 0.8 + P.outline * 1.8); lc = LN.c;
    const hz = P.hornSize, hc = P.hornCol, lw = Math.max(0.001, LN.w);
    for (const s of [-1, 1]) {
      const bx = s * G.tx * 0.55, by = G.top + 26;
      let pts;
      if (P.horns === 'small') pts = [[bx - s * 8, by], [bx + s * 2, by - 22 * hz], [bx + s * 8, by]];
      else if (P.horns === 'devil') pts = [[bx - s * 9, by + 2], [bx + s * 6, by - 26 * hz], [bx + s * 22 * hz, by - 44 * hz], [bx + s * 12, by - 18 * hz], [bx + s * 9, by + 2]];
      else if (P.horns === 'ram') pts = [[bx - s * 4, by], [bx + s * 30 * hz, by - 26 * hz], [bx + s * 52 * hz, by + 4], [bx + s * 34 * hz, by + 36 * hz], [bx + s * 24 * hz, by + 14], [bx + s * 30 * hz, by - 4], [bx + s * 14, by + 8]];
      else pts = [[bx - s * 8, by], [bx + s * 10, by - 50 * hz], [bx + s * 36 * hz, by - 92 * hz], [bx + s * 16, by - 44 * hz], [bx + s * 9, by]];
      const tens = pts.map((_, i) => (i === Math.floor(pts.length / 2) ? 0 : 1));
      o.push(`<path d="${curve(pts, true, tens)}" fill="${hc}" stroke="${lc}" stroke-width="${f(lw)}" stroke-linejoin="round"/>`);
      for (let k = 1; k < 4; k++) o.push(stroke([[lerp(pts[0][0], pts[pts.length - 1][0], 0.1), by - k * 7 * hz], [lerp(pts[0][0], pts[pts.length - 1][0], 0.9), by - k * 7 * hz - 2]], 0.4, 0.4, adj(hc, -0.25), 0.6));
    }
    o.push(X.place(P, 'horns', o.splice(o1).join(''), 0, G.top + 26));
  }
  return o.join('');
};
X.fxWrap = function (P, G, body) {
  let s = body;
  if (P.aura > 0.02) s = `<defs>${glowFilter('aura', 0, P.aura * 2.2, P.auraCol, 8 + P.aura * 10)}</defs><g filter="url(#aura)">${s}</g>`;
  if (P.ghost > 0.02) s = `<g opacity="${f(1 - P.ghost * 0.7)}">${s}</g>`;
  return s;
};
})(FCX);

}
