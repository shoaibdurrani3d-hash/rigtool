// Face rig v2: trace the owner's chibi expression sheets (assets/face-sheets/expressions-1.jpg / -2.jpg, 5 x 4 heads each) into vector
// parts. For every head: the face skin is found, then
//   hair   = the head minus the face and ears (with their outline),
//   eyes / brows / mouth = the drawings inside the face (brows above the eyes, the mouth below them, near the middle).
// Each part is traced to filled paths (imagetracerjs) in FACE UNITS (centre of the face = 0,0; half the face width = 1), so any part fits
// any face. Writes assets/face-sheets/traced/: heads-1.svg / heads-2.svg (whole heads, traced), hair.svg, eyes.svg, brows.svg,
// mouths.svg (one cell per drawing = the slider sheets) and sets.json (read by scripts/import-face-sets.cjs).
// Tracing a JPEG is close to the picture, not identical (soft edges become curves; tiny specks are dropped).
// Run: npm i --no-save imagetracerjs jpeg-js (or NODE_PATH to a folder that has them), then node scripts/trace-face-sheets.cjs
const fs = require("fs"), path = require("path");
const jpeg = require("jpeg-js"), IT = require("imagetracerjs");
const ROOT = path.join(__dirname, ".."), SHEETS = path.join(ROOT, "assets", "face-sheets"), OUT = path.join(SHEETS, "traced");
const NAMES = [
  ["Neutral", "Content", "Joyful", "Laughing", "Smug", "Infatuated", "Proud", "Relieved", "Melancholy", "Disappointed", "Teary-eyed", "Sobbing", "Heartbroken", "Guilty", "Pleading", "Annoyed", "Grumpy", "Furious", "Screaming", "Contempt"],
  ["Vengeful", "Frustrated", "Mildly surprised", "Startled", "Jaw-dropped", "Nervous", "Terrified", "Horrified", "Confused", "Skeptical", "Disgusted", "Cringing", "Embarrassed", "Bored", "Exhausted", "Dazed", "In pain", "Nauseous", "Fainting", "Focused"],
];
const LABEL = [[184, 212], [358, 386], [532, 558], [706, 732]], ROW_TOP = [42, 212, 386, 558];      // label bands + where each row starts
const r2 = (v) => Math.round(v * 1000) / 1000;

function load(f) { const im = jpeg.decode(fs.readFileSync(f), { useTArray: true }); return { W: im.width, H: im.height, d: im.data }; }
const px = (I, x, y) => { const i = (y * I.W + x) * 4; return [I.d[i], I.d[i + 1], I.d[i + 2]]; };
const isBg = ([r, g, b]) => Math.min(r, g, b) > 236 && Math.max(r, g, b) - Math.min(r, g, b) < 14;
const isSkin = ([r, g, b]) => r > 225 && g > 195 && g < 245 && b > 178 && b < 236 && r - b > 12 && r - b < 62 && r - g < 40;
const isBlush = ([r, g, b]) => r > 215 && g > 140 && g < 205 && b > 140 && b < 210 && r - g > 30;
// connected components of a mask (8-neighbour) inside a box
function comps(mask, W, x0, y0, x1, y1) {
  const lab = new Int32Array(mask.length).fill(-1), out = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = y * W + x; if (!mask[i] || lab[i] >= 0) continue;
    const c = { id: out.length, px: [], x0: x, y0: y, x1: x, y1: y, sx: 0, sy: 0 }, st = [i]; lab[i] = c.id;
    while (st.length) { const j = st.pop(), jx = j % W, jy = (j - jx) / W; c.px.push(j); c.sx += jx; c.sy += jy; if (jx < c.x0) c.x0 = jx; if (jx > c.x1) c.x1 = jx; if (jy < c.y0) c.y0 = jy; if (jy > c.y1) c.y1 = jy;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = jx + dx, ny = jy + dy; if (nx < x0 || ny < y0 || nx >= x1 || ny >= y1) continue; const k = ny * W + nx; if (mask[k] && lab[k] < 0) { lab[k] = c.id; st.push(k); } } }
    c.cx = c.sx / c.px.length; c.cy = c.sy / c.px.length; c.n = c.px.length; out.push(c);
  }
  return out;
}
// fill the holes of a set of pixels (inside its box): what the outside can't reach
function filled(pxs, W, x0, y0, x1, y1) {
  const w = x1 - x0 + 3, h = y1 - y0 + 3, m = new Uint8Array(w * h); for (const j of pxs) { const x = j % W, y = (j - x) / W; m[(y - y0 + 1) * w + (x - x0 + 1)] = 1; }
  const out = new Uint8Array(w * h), st = [0]; out[0] = 1;
  while (st.length) { const k = st.pop(), x = k % w, y = (k - x) / w; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const q = ny * w + nx; if (!out[q] && !m[q]) { out[q] = 1; st.push(q); } } }
  const res = new Set(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!out[y * w + x]) res.add((y + y0 - 1) * W + (x + x0 - 1)); return res;
}
const dilate = (set, W, r) => { const o = new Set(set); for (const j of set) { const x = j % W, y = (j - x) / W; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r) o.add((y + dy) * W + (x + dx)); } return o; };
// trace the pixels of `set` (their own colours; everything else transparent) -> paths in face units. The colours are first reduced to
// the drawing's own K main colours (k-means) and soft JPEG edges are cleaned (3 x 3 majority), so the trace gives clean shapes, not slivers
function palette(I, set, K) {
  const pts = []; for (const j of set) { const x = j % I.W, y = (j - x) / I.W; pts.push(px(I, x, y)); }
  const step = Math.max(1, Math.floor(pts.length / 4000)), sample = pts.filter((_, i) => i % step === 0);
  let cen = []; const far = (c) => Math.min(...cen.map((q) => (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 + (q[2] - c[2]) ** 2));
  cen.push([20, 20, 20]); while (cen.length < K) { let best = null, bd = -1; for (const c of sample) { const d = far(c); if (d > bd) { bd = d; best = c; } } if (bd < 400) break; cen.push([...best]); }
  for (let it = 0; it < 8; it++) { const acc = cen.map(() => [0, 0, 0, 0]); for (const c of sample) { let bi = 0, bd = Infinity; cen.forEach((q, i) => { const d = (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 + (q[2] - c[2]) ** 2; if (d < bd) { bd = d; bi = i; } }); const a = acc[bi]; a[0] += c[0]; a[1] += c[1]; a[2] += c[2]; a[3]++; } cen = cen.map((q, i) => (acc[i][3] ? [acc[i][0] / acc[i][3], acc[i][1] / acc[i][3], acc[i][2] / acc[i][3]] : q)); }
  // the darkest stays ink-dark (outlines read crisp)
  return cen.map((q) => q.map((v) => Math.round(v)));
}
function trace(I, set, F, colors = 8, omit = 10) {
  if (!set.size) return [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const j of set) { const x = j % I.W, y = (j - x) / I.W; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  x0 -= 2; y0 -= 2; x1 += 2; y1 += 2; const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const pal = palette(I, set, colors), idx = new Int16Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = (y + y0) * I.W + (x + x0); if (!set.has(j)) continue; const c = px(I, x + x0, y + y0); let bi = 0, bd = Infinity; pal.forEach((q, i) => { const d = (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 + (q[2] - c[2]) ** 2; if (d < bd) { bd = d; bi = i; } }); idx[y * w + x] = bi; }
  for (let pass = 0; pass < 2; pass++) { const src = idx.slice(); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const k = y * w + x; if (src[k] < 0) continue; const cnt = new Map(); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const v = src[k + dy * w + dx]; if (v >= 0) cnt.set(v, (cnt.get(v) ?? 0) + 1); } let bv = src[k], bc = 0; for (const [v, c] of cnt) if (c > bc) { bc = c; bv = v; } if (bc >= 5) idx[k] = bv; } }
  const data = new Uint8ClampedArray(w * h * 4);
  for (let k = 0; k < w * h; k++) { const v = idx[k]; if (v < 0) continue; const o = k * 4; data[o] = pal[v][0]; data[o + 1] = pal[v][1]; data[o + 2] = pal[v][2]; data[o + 3] = 255; }
  const td = IT.imagedataToTracedata({ width: w, height: h, data }, { pal: [...pal.map((q) => ({ r: q[0], g: q[1], b: q[2], a: 255 })), { r: 0, g: 0, b: 0, a: 0 }], colorquantcycles: 1, pathomit: omit, ltres: 1, qtres: 1, blurradius: 0, mincolorratio: 0, rightangleenhance: false, roundcoords: 1, linefilter: true });
  const U = (x, y) => r2((x + x0 - F.cx) / F.R) + " " + r2((y + y0 - F.cy) / F.R);
  const ring = (segs) => "M " + U(segs[0].x1, segs[0].y1) + " " + segs.map((s) => (s.type === "L" ? "L " + U(s.x2, s.y2) : "Q " + U(s.x2, s.y2) + " " + U(s.x3, s.y3))).join(" ") + " Z";
  const out = [];
  td.layers.forEach((layer, li) => {
    const c = td.palette[li]; if (c.a < 128) return;
    const fill = "#" + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
    for (const p of layer) { if (p.isholepath || !p.segments.length) continue; let d = ring(p.segments); for (const hc of p.holechildren) d += " " + ring(layer[hc].segments); out.push({ d, fill }); }
  });
  return out;
}
const sheetSVG = (title, items, cols = 8, cell = 170, scale = 55) => {
  const rows = Math.ceil(items.length / cols);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${cols * cell}" height="${rows * (cell + 24) + 40}" viewBox="0 0 ${cols * cell} ${rows * (cell + 24) + 40}"><rect width="100%" height="100%" fill="#ffffff"/><text x="10" y="26" font-family="sans-serif" font-size="20">${title}</text>` +
    items.map((it, i) => { const x = (i % cols) * cell + cell / 2, y = 40 + Math.floor(i / cols) * (cell + 24) + cell / 2;
      return `<g transform="translate(${x} ${y}) scale(${scale})">` + it.paths.map((q) => `<path d="${q.d}" fill="${q.fill}" stroke="${q.fill}" stroke-width="${(0.9 / scale).toFixed(4)}" stroke-linejoin="round" fill-rule="evenodd"/>`).join("") + `</g><text x="${x}" y="${y + cell / 2 + 14}" font-family="sans-serif" font-size="12" text-anchor="middle">${it.name}</text>`; }).join("") + "</svg>";
};

fs.mkdirSync(OUT, { recursive: true });
const parts = { hair: [], eyes: [], brows: [], mouth: [] }, report = [];
const isFeat = ([r, g, b]) => { const lum = 0.3 * r + 0.59 * g + 0.11 * b, sat = Math.max(r, g, b) - Math.min(r, g, b); return lum < 125 || (lum > 236 && sat < 18) || sat > 70; };      // ink, whites, strong colours (not soft shading)
const EXPECT_R = 55;      // the sheets' usual face half-width (px): a face whose skin can't be found (dark / shaded) is placed by it
[1, 2].forEach((sn) => {
  const I = load(path.join(SHEETS, `expressions-${sn}.jpg`)), W = I.W, strong = new Uint8Array(W * I.H);
  for (let y = 0; y < I.H; y++) for (let x = 0; x < W; x++) { const c = px(I, x, y); strong[y * W + x] = Math.min(...c) < 205 || isSkin(c) ? 1 : 0; }      // faint JPEG halos don't join a label to a head
  const all = comps(strong, W, 0, 0, W, I.H), heads = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) {
    const cx0 = (c * W) / 5, cx1 = ((c + 1) * W) / 5, yt = sn === 1 ? ROW_TOP[r] : r === 0 ? 0 : ROW_TOP[r], yl = LABEL[r][0];
    const inCell = all.filter((q) => q.cx >= cx0 && q.cx < cx1 && q.cy >= yt && q.cy < yl);
    const main = inCell.sort((a, b) => b.n - a.n)[0]; if (!main) continue;
    const bx = [main.x0 - 30, main.y0 - 30, main.x1 + 30, main.y1 + 30];
    const extra = all.filter((q) => q !== main && q.n >= 20 && q.cx > bx[0] && q.cx < bx[2] && q.cy > Math.max(bx[1], yt) && q.cy < yl - 2);      // sparkles, sweat, fire, steam
    const headPx = new Set(main.px); for (const q of extra) q.px.forEach((j) => headPx.add(j));
    const hb = [main.x0, main.y0, main.x1, main.y1];
    const head0 = filled([...headPx], W, Math.max(0, hb[0] - 40), Math.max(0, hb[1] - 40), Math.min(W - 1, hb[2] + 40), Math.min(I.H - 1, hb[3] + 40));
    const head = new Set(head0); for (const j of dilate(head0, W, 2)) { const x = j % W, y = (j - x) / W; if (!head.has(j) && y < yl - 1 && !isBg(px(I, x, y))) head.add(j); }      // its soft edge back
    // the face: the biggest skin patch (or, dark / shaded faces: the usual face size at the bottom of the head); ears: other big skin patches
    const skin = new Uint8Array(W * I.H); for (const j of head) { const x = j % W, y = (j - x) / W; if (isSkin(px(I, x, y)) || isBlush(px(I, x, y))) skin[j] = 1; }
    const sk = comps(skin, W, hb[0] - 40, hb[1] - 40, hb[2] + 40, hb[3] + 40).sort((a, b) => b.n - a.n);
    let face0 = sk[0], face, F, fallback = false;
    // gloom shading (grey / blue-grey over the top of the face): count it in the face's ellipse above the middle
    const isShade = ([r, g, b]) => { const lum = 0.3 * r + 0.59 * g + 0.11 * b, sat = Math.max(r, g, b) - Math.min(r, g, b); return lum > 120 && lum < 215 && sat < 45 && b >= r - 6; };
    let shadedTop = false;
    if (face0) { const R = (face0.x1 - face0.x0) / 2, cx = (face0.x0 + face0.x1) / 2, cy = face0.y1 - R * 0.92; let n = 0, all2 = 0;
      for (let y = Math.round(cy - R * 0.8); y < cy; y++) for (let x = Math.round(cx - R * 0.8); x <= cx + R * 0.8; x++) if (((x - cx) / R) ** 2 + ((y - cy) / R) ** 2 < 0.64) { all2++; if (isShade(px(I, x, y))) n++; }
      shadedTop = n > all2 * 0.12; }
    if (face0 && (face0.x1 - face0.x0) / 2 > EXPECT_R * 0.75 && !shadedTop) { face = filled(face0.px, W, face0.x0, face0.y0, face0.x1, face0.y1); F = { cx: (face0.x0 + face0.x1) / 2, cy: (face0.y0 + face0.y1) / 2, R: (face0.x1 - face0.x0) / 2, H: face0.y1 - face0.y0 }; }
    else if (face0 && (face0.x1 - face0.x0) / 2 > EXPECT_R * 0.75) {      // shaded: the face is the ellipse up from the skin's bottom
      fallback = true; const R = (face0.x1 - face0.x0) / 2, cx = (face0.x0 + face0.x1) / 2, cy = face0.y1 - R * 0.92;
      F = { cx, cy, R, H: R * 1.85 }; face = new Set(); for (let y = Math.round(cy - R); y <= cy + R; y++) for (let x = Math.round(cx - R); x <= cx + R; x++) if (((x - cx) / R) ** 2 + ((y - cy) / (R * 0.93)) ** 2 <= 0.97) face.add(y * W + x);
      face0 = { x0: Math.round(cx - R), y0: Math.round(cy - R), x1: Math.round(cx + R), y1: Math.round(cy + R), cy };
    }
    else {
      fallback = true; const R = EXPECT_R, low = [...head].filter((j) => Math.floor(j / W) > hb[3] - R * 0.6).map((j) => j % W), cx = low.length ? (Math.min(...low) + Math.max(...low)) / 2 : (hb[0] + hb[2]) / 2, cy = hb[3] - R * 0.95;
      F = { cx, cy, R, H: R * 1.9 }; face = new Set(); for (let y = Math.round(cy - R); y <= cy + R; y++) for (let x = Math.round(cx - R); x <= cx + R; x++) if (((x - cx) / R) ** 2 + ((y - cy) / (R * 0.95)) ** 2 <= 1) face.add(y * W + x);
      face0 = { x0: Math.round(cx - R), y0: Math.round(cy - R), x1: Math.round(cx + R), y1: Math.round(cy + R), cy };
    }
    const ears = fallback && !sk[0] ? [] : sk.slice(1).filter((q) => q.n > 120 && Math.abs(q.cy - face0.cy) < (face0.y1 - face0.y0) * 0.5 && (q.cx < face0.x0 + 12 || q.cx > face0.x1 - 12));
    // hair = head minus the face and the ears (and their outline)
    const earSet = new Set(); for (const e of ears) filled(e.px, W, e.x0, e.y0, e.x1, e.y1).forEach((j) => earSet.add(j));
    const cut = dilate(new Set([...face, ...earSet]), W, 5), hair = new Set([...head].filter((j) => !cut.has(j)));
    // features: inside the face, not skin / soft shading (ink, whites, strong colours); on a shaded face only below the fringe
    const fm = new Uint8Array(W * I.H); for (const j of face) { const x = j % W, y = (j - x) / W, cc = px(I, x, y); if (!isSkin(cc) && !isBlush(cc) && isFeat(cc) && (!fallback || y > F.cy - F.R * 0.35)) fm[j] = 1; }
    const feats = comps(fm, W, face0.x0, face0.y0, face0.x1 + 1, face0.y1 + 1).filter((q) => q.n >= 8 && !(q.x0 <= face0.x0 + 1 || q.x1 >= face0.x1 - 1 || q.y1 >= face0.y1 - 1));      // not the outline
    const eyesC = feats.filter((q) => q.cy > F.cy - F.H * 0.25 && q.cy < F.cy + F.H * 0.3 && Math.abs(q.cx - F.cx) > F.R * 0.12 && q.x1 - q.x0 < F.R * 0.75).sort((a, b) => b.n - a.n);
    const eL = eyesC.find((q) => q.cx > F.cx), eR = eyesC.find((q) => q.cx < F.cx);
    const eyeTop = Math.min(eL ? eL.y0 : F.cy, eR ? eR.y0 : F.cy), eyeBot = Math.max(eL ? eL.y1 : F.cy, eR ? eR.y1 : F.cy);
    const sets = { eyes: new Set(), brows: new Set(), mouth: new Set() };
    for (const q of feats) {
      const k = q === eL || q === eR ? "eyes" : q.cy < eyeTop + 1 && q.y1 < (eyeTop + eyeBot) / 2 ? "brows" : q.cy > eyeBot - 2 && Math.abs(q.cx - F.cx) < F.R * 0.45 ? "mouth" : "eyes";
      q.px.forEach((j) => sets[k].add(j));
    }
    const name = NAMES[sn - 1][r * 5 + c];
    const item = (k, s) => ({ name, paths: trace(I, s, F, k === "hair" ? 5 : 4, k === "hair" ? 10 : 2) });
    parts.hair.push(item("hair", hair)); parts.eyes.push(item("eyes", sets.eyes)); parts.brows.push(item("brows", sets.brows)); parts.mouth.push(item("mouth", sets.mouth));
    heads.push({ name, F, paths: trace(I, head, F, 9) });
    report.push(`${name}: face R ${F.R.toFixed(0)}${fallback ? " (placed)" : ""}, hair ${hair.size}px, eyes ${sets.eyes.size}, brows ${sets.brows.size}, mouth ${sets.mouth.size}`);
  }
  fs.writeFileSync(path.join(OUT, `heads-${sn}.svg`), sheetSVG(`Chibi expression heads ${sn} (traced)`, heads, 5, 280, 72));
});
for (const k of Object.keys(parts)) fs.writeFileSync(path.join(OUT, `${k === "mouth" ? "mouths" : k}.svg`), sheetSVG(`Chibi ${k} (slider sheet, ${parts[k].length} drawings)`, parts[k]));
const LBL = { hair: "Chibi hair (40)", eyes: "Chibi eyes (40)", brows: "Chibi brows (40)", mouth: "Chibi mouths (40)" };
fs.writeFileSync(path.join(OUT, "sets.json"), JSON.stringify(Object.keys(parts).map((k) => ({ id: "chibi-" + k, part: k, label: LBL[k], source: "expressions-1/2.jpg (traced)", units: "face", items: parts[k] }))));
console.log(report.join("\n"));
for (const f of fs.readdirSync(OUT)) console.log(f, (fs.statSync(path.join(OUT, f)).size / 1024).toFixed(0) + " KB");
