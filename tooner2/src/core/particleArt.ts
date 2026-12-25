// The drawings of the VFX particles (F1): flat cartoon shapes in the scenery's style, drawn as vectors into three "slots" - light, body and
// shade - so one drawing takes any colour over its life and keeps its cartoon shading. An art = variants (picked per particle) x frames
// (played over its life, or looped). Own space: -1..1 both ways, right = the way it flies. The renderer rasterises them once.
export interface ArtDef { id: string; label: string; variants: number; frames: number; res: number; loop?: number; grow?: number; flip?: boolean; dark?: boolean; draw: (c: Ctx2, v: number, f: number) => void }      // f = 0..1 through the frames; loop = frames / s
export type Ctx2 = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export const L = "#ff0000", B = "#00ff00", S = "#0000ff";
const TAU = Math.PI * 2;
const r1 = (i: number, c: number) => { const s = Math.sin(i * 127.1 + c * 311.7) * 43758.5453; return s - Math.floor(s); };
const fill = (c: Ctx2, col: string, f: () => void) => { c.fillStyle = col; c.beginPath(); f(); c.fill(); };
const poly = (c: Ctx2, p: number[]) => { c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); };
const circ = (c: Ctx2, x: number, y: number, r: number) => { if (r > 0) { c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU); } };
// a drop: round at the front (right), a long tapered tail
const drop = (c: Ctx2, x0: number, x1: number, h: number, y = 0) => { c.moveTo(x0, y); c.bezierCurveTo(x0 + (x1 - x0) * 0.55, y - h * 0.35, x1 - h * 1.5, y - h, x1 - h * 0.7, y - h); c.arc(x1 - h, y, h, -Math.PI / 2, Math.PI / 2); c.bezierCurveTo(x1 - h * 1.5, y + h, x0 + (x1 - x0) * 0.55, y + h * 0.35, x0, y); };
// a star with n pointed arms, curved in between
const star = (c: Ctx2, x: number, y: number, n: number, R: number, r: number, rot = 0, sq = 1) => { for (let i = 0; i <= n; i++) { const a = rot + (i / n) * TAU, px = x + Math.cos(a) * R * (i % 2 ? sq : 1), py = y + Math.sin(a) * R * (i % 2 ? sq : 1); if (!i) c.moveTo(px, py); else { const m = a - TAU / n / 2; c.quadraticCurveTo(x + Math.cos(m) * r, y + Math.sin(m) * r, px, py); } } };

// ---- puffs: a cloud of lobes with a shaded underside and a light cap; at the end each lobe thins into a curl and is gone ----
interface Lobe { x: number; y: number; r: number }
const lobes = (v: number, flat: number): Lobe[] => {
  const n = 7 + (v % 2), out: Lobe[] = [{ x: 0, y: 0, r: 0.46 }];
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU + (r1(v, i) - 0.5) * 0.5 + v, up = Math.sin(a) < 0.2, r = (0.27 + r1(v, i + 40) * 0.13) * (up ? 1.08 : 0.9), d = 0.9 - r - r1(v, i + 20) * 0.1; out.push({ x: Math.cos(a) * d, y: Math.sin(a) * d * flat, r }); }
  return out;
};
function puff(c: Ctx2, v: number, f: number, flat: number) {
  const Q = lobes(v, flat), late = Math.max(0, (f - 0.4) / 0.6);
  const one = (dx: number, dy: number, k: number, only?: (q: Lobe) => boolean) => () => Q.forEach((q, i) => { if (only && !only(q)) return; const z = i ? 1 - late * (0.2 + 0.5 * r1(v, i + 60)) : 1 - late * 0.75; circ(c, q.x * (1 + late * 0.08) + dx, q.y * (1 + late * 0.08) + dy, q.r * k * z); });
  c.save(); fill(c, S, one(0, 0, 1)); c.clip();      // everything stays inside the silhouette
  fill(c, B, one(-0.05, -0.1, 0.98)); fill(c, L, one(-0.17, -0.27, 0.86, (q) => q.y < 0.12 && q.x < 0.45));
  c.restore();
  if (late > 0) {      // each lobe is eaten from below right: round puff -> curl -> nothing
    c.save(); c.globalCompositeOperation = "destination-out"; c.fillStyle = "#000"; c.beginPath();
    Q.forEach((q, i) => { const k = Math.max(0, late * 1.35 - 0.3 * r1(v, i + 80)); if (k > 0) circ(c, q.x + q.r * 0.75 * (1.1 - k), q.y + q.r * 0.85 * (1.1 - k), q.r * Math.min(1.25, k * 1.12)); });
    c.fill(); c.restore();
  }
}
// ---- the six splash frames (rain hitting the ground, drops landing): a crown that rises, opens and breaks into droplets ----
export function drawSplash(c: Ctx2, k: number) {
  const u = k / 5, w = 0.3 + 0.62 * Math.sqrt(u), h = [0.3, 0.62, 0.7, 0.5, 0.2, 0][k], y = 0.35, th = 0.13 * (1 - u * 0.75);
  c.save();
  fill(c, k > 3 ? L : B, () => { c.ellipse(0, y, w, w * 0.26, 0, 0, TAU); c.moveTo(w - th, y); c.ellipse(0, y, w - th, Math.max(0.01, w * 0.26 - th * 0.5), 0, TAU, 0, true); });
  if (h > 0) for (const [sx, k2] of [[-1, 1], [1, 0.9], [-0.42, 1.25], [0.46, 1.15]]) {      // tongues of water leaning out
    const x = sx * w * 0.86, tipX = x + sx * 0.2 * (0.4 + u), tip = y - h * k2, b = 0.11 * (1 - u * 0.6);
    fill(c, Math.abs(sx) < 0.8 ? L : B, () => { c.moveTo(x - b, y); c.quadraticCurveTo(x - b * 0.5, (y + tip) / 2, tipX, tip); c.quadraticCurveTo(x + b * 0.9, (y + tip) / 2, x + b, y); c.closePath(); });
  }
  if (k > 0) for (let i = 0; i < 5; i++) { const a = -Math.PI * (0.14 + 0.18 * i), d = 0.35 + u * 0.75, px = Math.cos(a) * d * 0.95, py = y + Math.sin(a) * d * 0.95 + u * u * 0.55, r = 0.075 * (1 - u * 0.65); if (py < y) fill(c, i % 2 ? L : B, () => { c.moveTo(px, py - r * 2); c.quadraticCurveTo(px + r * 1.3, py, px, py + r); c.quadraticCurveTo(px - r * 1.3, py, px, py - r * 2); }); }
  c.restore();
}

export const ARTS: ArtDef[] = [
  { id: "rain", label: "Rain streak", variants: 3, frames: 1, res: 128, draw: (c, v) => {
    const h = [0.062, 0.05, 0.075][v], a = [-0.95, -0.6, -0.85][v]; fill(c, B, () => drop(c, a, 0.95, h)); fill(c, L, () => drop(c, a * 0.15, 0.9, h * 0.45, -h * 0.2)); } },
  { id: "drop", label: "Water drop", variants: 3, frames: 1, res: 128, draw: (c, v) => {
    const h = [0.42, 0.34, 0.5][v], a = [-0.95, -0.8, -0.6][v]; fill(c, S, () => drop(c, a, 0.8, h)); c.save(); c.beginPath(); drop(c, a, 0.8, h); c.clip(); fill(c, B, () => drop(c, a - 0.1, 0.72, h * 0.95, -h * 0.22)); c.restore(); fill(c, L, () => c.ellipse(0.8 - h * 1.05, -h * 0.42, h * 0.38, h * 0.2, -0.25, 0, TAU)); } },
  { id: "flake", label: "Snowflake", variants: 5, frames: 1, res: 128, flip: true, draw: (c, v) => {
    if (v > 2) {      // soft clumps of snow: an uneven little ball with a shaded side
      const q = [[0, 0, 0.56], [0.26, -0.2, 0.36], [-0.28, 0.12, 0.4], [0.16, 0.26, 0.38], [-0.16, -0.26, 0.38]], k = v === 3 ? 1 : 0.8; c.save(); fill(c, S, () => q.forEach(([x, y, r]) => circ(c, x * k, y * (v === 3 ? 1 : -1) * k, r * k))); c.clip(); fill(c, L, () => q.forEach(([x, y, r]) => circ(c, x * k - 0.09, y * (v === 3 ? 1 : -1) * k - 0.12, r * k))); c.restore(); return; }
    c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = L;
    for (let i = 0; i < 6; i++) { c.save(); c.rotate((i / 6) * TAU); c.lineWidth = 0.13; c.beginPath(); c.moveTo(0, 0); c.lineTo(0.86, 0); c.stroke(); c.lineWidth = 0.105; c.beginPath();
      if (v === 0) { c.moveTo(0.76, -0.22); c.lineTo(0.54, 0); c.lineTo(0.76, 0.22); c.moveTo(0.44, -0.16); c.lineTo(0.28, 0); c.lineTo(0.44, 0.16); }
      else if (v === 1) { c.moveTo(0.72, -0.27); c.lineTo(0.42, 0); c.lineTo(0.72, 0.27); }
      else { c.moveTo(0.4, -0.23); c.lineTo(0.4, 0.23); }
      c.stroke(); if (v === 2) fill(c, L, () => poly(c, [0.66, 0, 0.8, -0.14, 0.95, 0, 0.8, 0.14])); c.restore(); }
    fill(c, S, () => { for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; if (!i) c.moveTo(0.2, 0); else c.lineTo(Math.cos(a) * 0.2, Math.sin(a) * 0.2); } c.closePath(); }); } },
  { id: "spark", label: "Spark", variants: 3, frames: 1, res: 128, draw: (c, v) => {
    const h = [0.11, 0.085, 0.14][v], x = [0.45, 0.6, 0.3][v];
    fill(c, S, () => poly(c, [-0.98, 0, x - 0.2, -h * 1.15, x, -h * 1.5, 0.98, 0, x, h * 1.5, x - 0.2, h * 1.15])); fill(c, B, () => poly(c, [-0.7, 0, x, -h, 0.86, 0, x, h])); fill(c, L, () => poly(c, [-0.2, 0, x + 0.05, -h * 0.55, 0.72, 0, x + 0.05, h * 0.55])); } },
  { id: "ember", label: "Ember", variants: 4, frames: 1, res: 96, flip: true, draw: (c, v) => {
    const n = [5, 6, 5, 4][v], P = (k: number) => { const p: number[] = []; for (let i = 0; i < n; i++) { const a = (i / n) * TAU + r1(v, i) * 0.5, d = (0.55 + r1(v, i + 9) * 0.4) * k; p.push(Math.cos(a) * d, Math.sin(a) * d * 0.72); } return p; };
    fill(c, S, () => poly(c, P(1))); fill(c, B, () => poly(c, P(0.74))); fill(c, L, () => poly(c, P(0.4))); } },
  { id: "smoke", label: "Smoke puff", variants: 4, frames: 8, res: 256, flip: true, draw: (c, v, f) => puff(c, v, f, 0.92) },
  { id: "dust", label: "Dust puff", variants: 4, frames: 8, res: 192, flip: true, draw: (c, v, f) => { c.translate(0, 0.12); puff(c, v + 7, f, 0.58); } },
  { id: "mote", label: "Dust speck", variants: 4, frames: 1, res: 64, flip: true, draw: (c, v) => {
    if (v < 2) { fill(c, B, () => star(c, 0, 0, 4, 0.95, 0.12, 0, v ? 0.6 : 1)); fill(c, L, () => star(c, 0, 0, 4, 0.5, 0.1, 0, v ? 0.6 : 1)); }
    else if (v === 2) { c.strokeStyle = B; c.lineCap = "round"; c.lineWidth = 0.2; c.beginPath(); c.moveTo(-0.7, 0.25); c.quadraticCurveTo(-0.1, -0.6, 0.7, 0.05); c.stroke(); }
    else { fill(c, B, () => poly(c, [-0.6, 0.1, -0.1, -0.55, 0.6, -0.2, 0.35, 0.5, -0.25, 0.5])); fill(c, L, () => poly(c, [-0.35, 0.05, -0.05, -0.32, 0.3, -0.12, 0.05, 0.12])); } } },
  { id: "firefly", label: "Firefly", variants: 1, frames: 4, res: 128, loop: 14, flip: true, draw: (c, _v, f) => {
    const up = [1, 0.4, -0.2, 0.4][Math.round(f * 3)];      // wing beat
    c.lineCap = "round"; c.strokeStyle = S; c.lineWidth = 0.05; c.beginPath(); c.moveTo(0.62, -0.12); c.quadraticCurveTo(0.74, -0.42, 0.92, -0.4); c.moveTo(0.66, -0.08); c.quadraticCurveTo(0.84, -0.26, 0.97, -0.2); c.stroke();      // feelers
    for (const [px, k, col] of [[0.24, 0.85, S], [0.1, 1, L]] as [number, number, string][]) { c.save(); c.translate(px, -0.14); c.rotate(-2.15 + (1 - up) * 0.55 + (1 - k) * 2); fill(c, col, () => { c.moveTo(0, 0); c.bezierCurveTo(0.2, -0.2, 0.62, -0.24, 0.78, -0.02); c.bezierCurveTo(0.7, 0.16, 0.25, 0.16, 0, 0); }); c.restore(); }
    fill(c, B, () => { c.moveTo(0.16, -0.16); c.bezierCurveTo(-0.2, -0.3, -0.72, -0.16, -0.88, 0.2); c.bezierCurveTo(-0.6, 0.44, -0.1, 0.4, 0.16, 0.16); });      // the lit tail
    fill(c, L, () => { c.moveTo(0.02, -0.08); c.bezierCurveTo(-0.24, -0.16, -0.56, -0.06, -0.7, 0.18); c.bezierCurveTo(-0.5, 0.3, -0.16, 0.28, 0.02, 0.1); });
    c.strokeStyle = B; c.lineWidth = 0.05; c.beginPath(); for (const x of [-0.18, -0.4]) { c.moveTo(x, -0.2); c.quadraticCurveTo(x - 0.1, 0.06, x + 0.02, 0.34); } c.stroke();
    fill(c, S, () => { c.ellipse(0.27, 0, 0.2, 0.19, 0, 0, TAU); c.moveTo(0.73, -0.02); c.ellipse(0.57, -0.02, 0.16, 0.15, 0, 0, TAU); }); } },
  { id: "confetti", label: "Confetti", variants: 6, frames: 1, res: 128, flip: true, draw: (c, v) => {
    if (v < 2) { const w = v ? 0.34 : 0.5, h = v ? 0.8 : 0.36; fill(c, B, () => poly(c, [-w, -h, w, -h * 0.92, w * 0.96, h, -w, h * 0.94])); fill(c, S, () => poly(c, [w * 0.1, -h * 0.95, w, -h * 0.92, w * 0.96, h, w * 0.4, h * 0.97])); fill(c, L, () => poly(c, [-w, -h, -w * 0.62, -h * 0.98, -w * 0.62, h * 0.95, -w, h * 0.94])); }
    else if (v === 2) {      // a curled paper streamer: front and back faces take turns
      const y = (t: number) => Math.sin(t * 9.4) * 0.3, n = 40, th = 0.17; for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1.35) / n, X = (t: number) => -0.92 + 1.84 * Math.min(1, t); fill(c, Math.cos(a * 9.4) > 0 ? B : S, () => poly(c, [X(a), y(a) - th, X(b), y(b) - th, X(b), y(b) + th, X(a), y(a) + th])); }
      c.fillStyle = L; for (const t of [0.167, 0.835]) { c.beginPath(); c.ellipse(-0.92 + 1.84 * t, y(t) - th * 0.55, 0.13, 0.045, 0, 0, TAU); c.fill(); } }
    else if (v === 3) { const p: number[] = []; for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU - Math.PI / 2, d = i % 2 ? 0.38 : 0.86; p.push(Math.cos(a) * d, Math.sin(a) * d); } fill(c, B, () => poly(c, p)); for (let i = 0; i < 10; i += 2) fill(c, S, () => poly(c, [0, 0, p[i * 2], p[i * 2 + 1], p[i * 2 + 2], p[i * 2 + 3]])); }
    else if (v === 4) { fill(c, B, () => poly(c, [-0.62, 0.52, 0.02, -0.66, 0.66, 0.44])); fill(c, S, () => poly(c, [0.1, 0.48, 0.02, -0.66, 0.66, 0.44])); }
    else { fill(c, B, () => c.ellipse(0, 0, 0.56, 0.56, 0, 0, TAU)); fill(c, S, () => { c.arc(0, 0, 0.56, -0.5, 1.75); c.closePath(); }); } } },
  // ---- hits and weather shapes ----
  { id: "ring", label: "Ring (shockwave, ripple)", variants: 1, frames: 6, res: 256, draw: (c, _v, f) => {      // a ring that thins and breaks as it grows
    const th = 0.12 * (1 - f * 0.75), R = 0.95; c.lineCap = "round";
    const arc = (col: string, r: number, w: number, a0: number, a1: number) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(0, 0, r, a0, a1); c.stroke(); };
    const gaps = f > 0.55 ? 5 : 1; for (let i = 0; i < gaps; i++) { const a0 = (i / gaps) * TAU + 0.3, a1 = a0 + (TAU / gaps) * (gaps > 1 ? 1 - (f - 0.5) * 1.1 : 1); arc(B, R - th / 2, th, a0, a1); if (th > 0.06) arc(L, R - th * 0.72, th * 0.3, a0 + 3.4, Math.min(a1 + 3.4, a0 + 5)); } } },
  { id: "burst", label: "Hit star", variants: 3, frames: 5, res: 192, flip: true, draw: (c, v, f) => {      // an impact flash: a spiky star that opens and breaks into bits
    const n = 9 + v * 2, k = [0.45, 1, 0.92, 0.8, 0.7][Math.round(f * 4)], hole = Math.max(0, f - 0.25) * 1.25;
    const sp = (R: number, r: number) => () => { for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU + v, d = i % 2 ? r : R * (0.62 + 0.38 * r1(v, i)); if (!i) c.moveTo(Math.cos(a) * d, Math.sin(a) * d); else c.lineTo(Math.cos(a) * d, Math.sin(a) * d); } c.closePath(); };
    fill(c, S, sp(0.98 * k, 0.4 * k)); fill(c, B, sp(0.84 * k, 0.32 * k)); fill(c, L, sp(0.55 * k, 0.2 * k));
    if (hole > 0) { c.save(); c.globalCompositeOperation = "destination-out"; fill(c, "#000", () => circ(c, 0, 0, hole * 0.8 * k)); c.restore(); } } },
  { id: "bolt", label: "Lightning bolt", variants: 2, frames: 9, res: 512, draw: (c, v, f) => {      // flies to the right (sky -> ground). 9 pictures: a dagger grows down (3), full hit with braided strands (2), thins (1), breaks from the top (3)
    const k = Math.round(f * 8), sd = v * 7.3 + 1;
    const y = (t: number, s2: number, amp: number) => (0.062 * Math.sin(t * 4.4 + s2) + 0.05 * Math.sin(t * 9.3 + s2 * 2.1) + 0.03 * Math.sin(t * 21 + s2 * 3.3) + 0.011 * Math.sin(t * 47 + s2) + 0.004 * Math.sin(t * 95 + s2 * 1.7)) * amp * Math.pow(Math.sin(Math.min(1, Math.max(0, t)) * Math.PI), 0.55);
    const X = (t: number) => -0.96 + 1.92 * t;
    // one piece of the bolt from t0 to t1 as a filled brush shape: its width changes along it
    const piece = (t0: number, t1: number, wid: (u: number, t: number) => number, off: (t: number) => number, mul: number, col: string, blur: number, alpha = 1) => {
      const M = Math.max(8, Math.round((t1 - t0) * 90)), up: number[] = [], dn: number[] = [];
      for (let i = 0; i <= M; i++) { const u = i / M, t = t0 + (t1 - t0) * u, e = 0.004, px = X(t), py = y(t, sd, 1) + off(t), dx = X(t + e) - X(t - e), dy = y(t + e, sd, 1) + off(t + e) - y(t - e, sd, 1) - off(t - e), l = Math.hypot(dx, dy) || 1, w = Math.max(0.0012, wid(u, t) * mul); up.push(px - (dy / l) * w, py + (dx / l) * w); dn.unshift(px + (dy / l) * w, py - (dx / l) * w); }
      c.save(); c.globalAlpha = alpha; c.shadowColor = col; c.shadowBlur = blur; c.fillStyle = col; c.beginPath(); c.moveTo(up[0], up[1]); for (let i = 2; i < up.length; i += 2) c.lineTo(up[i], up[i + 1]); for (let i = 0; i < dn.length; i += 2) c.lineTo(dn[i], dn[i + 1]); c.closePath(); c.fill(); c.restore(); };
    const W = [0.016, 0.024, 0.034, 0.03, 0.036, 0.017, 0.011, 0.01, 0.008][k], lump = (t: number) => 1 + 0.22 * Math.sin(t * 19 + sd) + 0.1 * Math.sin(t * 43 + sd * 2);
    const dagger = (u: number, t: number) => W * lump(t) * (0.25 + 0.75 * Math.pow(u, 0.8)) * Math.min(1, (1 - u) * 3.2) * Math.min(1, u * 14 + 0.25), full = (u: number, t: number) => W * lump(t) * Math.min(1, u * 16 + 0.3) * (0.8 + 0.3 * t), thin = (u: number, t: number) => W * lump(t) * Math.min(1, u * 9) * Math.min(1, (1 - u) * 9 + 0.5);
    const P: [number, number][] = [[[0, 0.17]], [[0, 0.44]], [[0, 0.76]], [[0, 1]], [[0, 1]], [[0, 1]], [[0.05, 0.13], [0.3, 0.37], [0.45, 1]], [[0.6, 0.66], [0.72, 1]], [[0.93, 1]]][k] as [number, number][];
    const wf = k < 3 ? dagger : k < 5 ? full : thin, zero = () => 0;
    const all = (mul: number, col: string, blur: number, alpha: number) => {
      for (const [a, b2] of P) piece(a, b2, wf, zero, mul, col, blur, alpha);
      if (k >= 2 && k <= 5) for (let q = 0; q < (k === 5 ? 2 : 4); q++) {      // strands that leave the bolt and join it again
        const a = 0.08 + r1(v + 3, q) * 0.5 * (k === 2 ? 0.6 : 1), len = 0.16 + r1(v + 4, q) * 0.22, b2 = Math.min(k === 2 ? 0.72 : 0.97, a + len), sg = q % 2 ? 1 : -1, amp = (0.022 + r1(v + 5, q) * 0.035) * sg;
        piece(a, b2, (u) => W * 0.3 * Math.min(1, u * 6 + 0.2) * Math.min(1, (1 - u) * 6 + 0.2), (t) => amp * Math.sin(((t - a) / (b2 - a)) * Math.PI) * (1 + 0.35 * Math.sin(t * 60 + q)), mul, col, blur, alpha); } };
    all(1.5, B, 60, 0.75); all(1.7, B, 14, 1); all(1, L, 4, 1);
    if (k < 6) { c.save(); c.globalAlpha = 0.6; c.shadowColor = B; c.shadowBlur = 22; c.fillStyle = B; c.beginPath(); c.ellipse(-0.965, 0, 0.008, 0.07 * Math.min(1, 0.4 + k * 0.2), 0, 0, TAU); c.fill(); c.restore(); } } },
  // ---- things of the story: leaves, feathers, signs... (L = light, B = body, S = shade) ----
  { id: "leaf", label: "Leaf", variants: 3, frames: 1, res: 128, flip: true, draw: (c, v) => { const h = [0.42, 0.3, 0.5][v], half = (k: number) => () => { c.moveTo(-0.85, 0); c.bezierCurveTo(-0.4, -h * k * 1.5, 0.35, -h * k * 1.3, 0.9, 0); c.lineTo(-0.85, 0); }; fill(c, B, half(1)); fill(c, S, half(-1)); c.strokeStyle = S; c.lineWidth = 0.05; c.lineCap = "round"; c.beginPath(); c.moveTo(-1, 0.03); c.lineTo(0.8, 0); c.stroke(); c.strokeStyle = L; c.lineWidth = 0.035; c.beginPath(); for (const x of [-0.45, -0.1, 0.25]) { c.moveTo(x, -0.02); c.lineTo(x + 0.22, -h * 0.62); } c.stroke(); } },
  { id: "petal", label: "Petal", variants: 3, frames: 1, res: 96, flip: true, draw: (c, v) => { const k = [1, 0.8, 1.1][v]; const p = () => { c.moveTo(-0.8, 0.1); c.bezierCurveTo(-0.5, -0.65 * k, 0.45, -0.75 * k, 0.82, -0.2); c.lineTo(0.62, 0.02); c.lineTo(0.84, 0.22); c.bezierCurveTo(0.4, 0.62 * k, -0.4, 0.6 * k, -0.8, 0.1); }; fill(c, B, p); c.save(); c.beginPath(); p(); c.clip(); fill(c, S, () => c.ellipse(-0.6, 0.4, 0.9, 0.4, -0.2, 0, TAU)); fill(c, L, () => c.ellipse(0.35, -0.4, 0.42, 0.18, 0.2, 0, TAU)); c.restore(); } },
  { id: "feather", label: "Feather", variants: 2, frames: 1, res: 160, flip: true, draw: (c, v) => { const h = v ? 0.24 : 0.32; fill(c, B, () => { c.moveTo(-0.6, 0); c.bezierCurveTo(-0.4, -h * 1.4, 0.5, -h * 1.3, 0.95, -0.08); c.bezierCurveTo(0.6, h, -0.2, h * 1.1, -0.6, 0); }); fill(c, S, () => { c.moveTo(-0.6, 0); c.bezierCurveTo(0, 0.02, 0.6, 0, 0.95, -0.08); c.bezierCurveTo(0.6, h, -0.2, h * 1.1, -0.6, 0); }); c.save(); c.globalCompositeOperation = "destination-out"; fill(c, "#000", () => { poly(c, [0.1, h * 1.2, 0.02, 0.05, 0.2, h * 1.2]); poly(c, [0.45, -h * 1.4, 0.4, -0.08, 0.56, -h * 1.4]); }); c.restore(); c.strokeStyle = L; c.lineWidth = 0.045; c.lineCap = "round"; c.beginPath(); c.moveTo(-0.97, 0.04); c.quadraticCurveTo(0, 0.03, 0.8, -0.06); c.stroke(); } },
  { id: "seed", label: "Dandelion seed", variants: 2, frames: 1, res: 128, draw: (c, v) => { c.strokeStyle = B; c.lineCap = "round"; c.lineWidth = 0.04; c.beginPath(); c.moveTo(0, 0.8); c.quadraticCurveTo(0.08, 0.3, 0, -0.1); for (let i = 0; i < 9; i++) { const a = -Math.PI / 2 + (i - 4) * (v ? 0.24 : 0.32); c.moveTo(0, -0.1); c.lineTo(Math.cos(a) * 0.72, -0.1 + Math.sin(a) * 0.72); } c.stroke(); fill(c, S, () => c.ellipse(0, 0.8, 0.055, 0.14, 0, 0, TAU)); fill(c, L, () => { for (let i = 0; i < 9; i++) { const a = -Math.PI / 2 + (i - 4) * (v ? 0.24 : 0.32); circ(c, Math.cos(a) * 0.74, -0.1 + Math.sin(a) * 0.74, 0.05); } }); } },
  { id: "heart", label: "Heart", variants: 2, frames: 1, res: 160, draw: (c, v) => { const p = (k: number, dx = 0, dy = 0) => () => { c.moveTo(dx, dy + 0.82 * k); c.bezierCurveTo(dx - 1.25 * k, dy - 0.05 * k, dx - 0.72 * k, dy - 1.02 * k, dx, dy - 0.38 * k); c.bezierCurveTo(dx + 0.72 * k, dy - 1.02 * k, dx + 1.25 * k, dy - 0.05 * k, dx, dy + 0.82 * k); }; fill(c, S, p(1)); c.save(); c.beginPath(); p(1)(); c.clip(); fill(c, B, p(0.96, -0.07, -0.1)); fill(c, L, () => c.ellipse(-0.42, -0.36, 0.2, 0.12, -0.7, 0, TAU)); if (v) fill(c, L, () => circ(c, -0.62, -0.06, 0.06)); c.restore(); } },
  { id: "star5", label: "Star", variants: 2, frames: 1, res: 160, draw: (c, v) => { const p = (k: number, dx = 0, dy = 0) => { const q: number[] = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i / 10) * TAU, r = (i % 2 ? (v ? 0.5 : 0.42) : 0.95) * k; q.push(dx + Math.cos(a) * r, dy + Math.sin(a) * r); } return q; }; c.lineJoin = "round"; c.lineWidth = 0.12; c.strokeStyle = S; fill(c, S, () => poly(c, p(0.92))); c.stroke(); fill(c, B, () => poly(c, p(0.84, -0.03, -0.04))); fill(c, L, () => poly(c, p(0.4, -0.12, -0.14))); } },
  { id: "note", label: "Music note", variants: 2, frames: 1, res: 160, draw: (c, v) => { const d = (col: string, o: number) => { c.save(); c.translate(o, o); c.fillStyle = c.strokeStyle = col; c.lineWidth = 0.12; if (v) { c.beginPath(); c.ellipse(-0.52, 0.55, 0.26, 0.19, -0.35, 0, TAU); c.ellipse(0.46, 0.4, 0.26, 0.19, -0.35, 0, TAU); c.fill(); c.beginPath(); c.moveTo(-0.32, 0.5); c.lineTo(-0.32, -0.6); c.moveTo(0.66, 0.35); c.lineTo(0.66, -0.75); c.stroke(); c.beginPath(); poly(c, [-0.38, -0.66, 0.72, -0.84, 0.72, -0.54, -0.38, -0.36]); c.fill(); } else { c.beginPath(); c.ellipse(-0.18, 0.58, 0.3, 0.22, -0.35, 0, TAU); c.fill(); c.beginPath(); c.moveTo(0.06, 0.52); c.lineTo(0.06, -0.8); c.stroke(); c.beginPath(); c.moveTo(0, -0.86); c.bezierCurveTo(0.2, -0.4, 0.62, -0.45, 0.5, 0.06); c.bezierCurveTo(0.46, -0.24, 0.16, -0.24, 0.0, -0.34); c.fill(); } c.restore(); }; d(S, 0.06); d(B, 0); fill(c, L, () => c.ellipse(v ? -0.6 : -0.28, v ? 0.48 : 0.51, 0.08, 0.05, -0.35, 0, TAU)); } },
  { id: "only!", label: "Exclamation mark", variants: 1, frames: 1, res: 160, draw: (c) => { for (const [col, k, o] of [[S, 1, 0], [B, 0.7, -0.02], [L, 0.22, -0.1]] as [string, number, number][]) { fill(c, col, () => { c.moveTo(-0.24 * k + o, -0.86 * (0.5 + 0.5 * k)); c.lineTo(0.24 * k + o, -0.86 * (0.5 + 0.5 * k)); c.lineTo(0.12 * k + o, 0.3 * k); c.lineTo(-0.12 * k + o, 0.3 * k); c.closePath(); circ(c, o, 0.66 + o, 0.22 * k); }); } } },
  { id: "only?", label: "Question mark", variants: 1, frames: 1, res: 160, draw: (c) => { for (const [col, w, o] of [[S, 0.44, 0], [B, 0.3, -0.02], [L, 0.1, -0.09]] as [string, number, number][]) { c.strokeStyle = c.fillStyle = col; c.lineCap = "round"; c.lineWidth = w; c.beginPath(); c.moveTo(-0.36 + o, -0.42 + o); c.bezierCurveTo(-0.3 + o, -0.9 + o, 0.46 + o, -0.84 + o, 0.36 + o, -0.32 + o); c.bezierCurveTo(0.3 + o, -0.08 + o, 0.02 + o, -0.06 + o, 0.02 + o, 0.2 + o); c.stroke(); c.beginPath(); circ(c, 0.01 + o, 0.68 + o, w * 0.58); c.fill(); } } },
  { id: "anger", label: "Anger mark", variants: 1, frames: 1, res: 160, draw: (c) => { for (const [col, w] of [[S, 0.3], [B, 0.19]] as [string, number][]) { c.strokeStyle = col; c.lineWidth = w; c.lineCap = "round"; c.beginPath(); for (let i = 0; i < 4; i++) { c.save(); c.rotate((i * Math.PI) / 2 + 0.12); c.moveTo(0.2, -0.78); c.quadraticCurveTo(0.24, -0.24, 0.78, -0.2); c.restore(); } c.stroke(); } } },
  { id: "zzz", label: "Z (sleep)", variants: 1, frames: 1, res: 128, draw: (c) => { c.lineJoin = "round"; c.lineCap = "round"; for (const [col, w] of [[S, 0.42], [B, 0.24]] as [string, number][]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(-0.55, -0.6); c.lineTo(0.55, -0.6); c.lineTo(-0.55, 0.6); c.lineTo(0.55, 0.6); c.stroke(); } } },
  { id: "coin", label: "Coin", variants: 1, frames: 8, res: 128, loop: 14, draw: (c, _v, f) => { const w = Math.abs(Math.cos(f * Math.PI)) * 0.86 + 0.08; fill(c, S, () => c.ellipse(0.05, 0, w, 0.9, 0, 0, TAU)); fill(c, B, () => c.ellipse(-0.03, 0, w, 0.88, 0, 0, TAU)); fill(c, S, () => c.ellipse(-0.03, 0, w * 0.74, 0.66, 0, 0, TAU)); fill(c, B, () => c.ellipse(0, 0.03, w * 0.68, 0.61, 0, 0, TAU)); fill(c, L, () => c.ellipse(-w * 0.45, -0.42, w * 0.18, 0.2, 0.4, 0, TAU)); } },
  { id: "skull", label: "Skull", variants: 1, frames: 1, res: 192, draw: (c) => { const p = (o: number) => () => { c.moveTo(-0.72 + o, -0.1 + o); c.bezierCurveTo(-0.76 + o, -1.08 + o, 0.76 + o, -1.08 + o, 0.72 + o, -0.1 + o); c.bezierCurveTo(0.72 + o, 0.24 + o, 0.5 + o, 0.3 + o, 0.44 + o, 0.4 + o); c.lineTo(0.42 + o, 0.8 + o); c.lineTo(-0.42 + o, 0.8 + o); c.lineTo(-0.44 + o, 0.4 + o); c.bezierCurveTo(-0.5 + o, 0.3 + o, -0.72 + o, 0.24 + o, -0.72 + o, -0.1 + o); }; fill(c, S, p(0.05)); fill(c, B, p(-0.02)); fill(c, L, () => c.ellipse(-0.3, -0.58, 0.22, 0.12, -0.5, 0, TAU)); c.save(); c.globalCompositeOperation = "destination-out"; fill(c, "#000", () => { c.ellipse(-0.33, -0.06, 0.21, 0.24, 0.2, 0, TAU); c.moveTo(0.54, -0.06); c.ellipse(0.33, -0.06, 0.21, 0.24, -0.2, 0, TAU); poly(c, [-0.09, 0.34, 0, 0.16, 0.09, 0.34]); for (const x of [-0.16, 0, 0.16]) c.rect(x - 0.022, 0.52, 0.044, 0.3); }); c.restore(); } },
  { id: "glass", label: "Glass shard", variants: 4, frames: 1, res: 128, flip: true, draw: (c, v) => { const n = 3 + (v % 2), p: number[] = []; for (let i = 0; i < n; i++) { const a = (i / n) * TAU + r1(v, i) * 0.9, d = 0.5 + r1(v, i + 5) * 0.48; p.push(Math.cos(a) * d * 1.05, Math.sin(a) * d); } c.globalAlpha = 0.55; fill(c, B, () => poly(c, p)); c.globalAlpha = 1; c.strokeStyle = L; c.lineWidth = 0.06; c.lineJoin = "round"; c.stroke(); c.save(); c.clip(); c.globalAlpha = 0.9; fill(c, L, () => poly(c, [-0.5, -1, -0.2, -1, 0.3, 1, 0, 1])); c.restore(); } },
  { id: "wood", label: "Wood splinter", variants: 4, frames: 1, res: 128, flip: true, draw: (c, v) => { const h = [0.16, 0.22, 0.12, 0.28][v], a = r1(v, 3) * 0.3; fill(c, S, () => poly(c, [-0.95, -h * 0.5, -0.6, -h, 0.7, -h * 0.9, 0.95, -h * 0.1 + a * 0.2, 0.62, h * 0.4, 0.75, h, -0.7, h * 0.9, -0.55, h * 0.2])); fill(c, B, () => poly(c, [-0.9, -h * 0.5, -0.6, -h * 0.95, 0.7, -h * 0.85, 0.88, -h * 0.1, 0.55, h * 0.2, -0.6, h * 0.1])); c.strokeStyle = L; c.lineWidth = 0.035; c.beginPath(); c.moveTo(-0.6, -h * 0.55); c.lineTo(0.6, -h * 0.45); c.moveTo(-0.3, -h * 0.15); c.lineTo(0.5, -h * 0.1); c.stroke(); } },
  { id: "brick", label: "Brick", variants: 3, frames: 1, res: 128, flip: true, draw: (c, v) => { const w = [0.85, 0.6, 0.72][v], h = 0.36, k = v === 1 ? 0.3 : 0; fill(c, S, () => poly(c, [-w, -h, -w + 0.2, -h - 0.22, w, -h - 0.22, w, h - 0.18, w - 0.2, h, -w, h])); fill(c, B, () => poly(c, [-w, -h, w - 0.2 - k, -h, w - 0.2, -h + k, w - 0.2, h, -w, h])); fill(c, L, () => poly(c, [-w, -h, -w + 0.2, -h - 0.22, w, -h - 0.22, w - 0.2, -h])); } },
  { id: "bee", label: "Butterfly", variants: 1, frames: 6, res: 128, loop: 16, draw: (c, _v, f) => { const k = 0.35 + 0.65 * Math.abs(Math.cos(f * Math.PI)); for (const s of [-1, 1]) { fill(c, B, () => { c.moveTo(0, 0); c.bezierCurveTo(s * 0.3 * k, -0.95, s * 1.05 * k, -0.9, s * 0.92 * k, -0.25); c.bezierCurveTo(s * 0.8 * k, 0.05, s * 0.2 * k, 0.1, 0, 0); }); fill(c, S, () => { c.moveTo(0, 0); c.bezierCurveTo(s * 0.5 * k, 0, s * 0.85 * k, 0.4, s * 0.5 * k, 0.72); c.bezierCurveTo(s * 0.2 * k, 0.8, 0, 0.3, 0, 0); }); fill(c, L, () => c.ellipse(s * 0.56 * k, -0.46, 0.17 * k, 0.17, 0, 0, TAU)); } fill(c, S, () => c.ellipse(0, 0.02, 0.06, 0.4, 0, 0, TAU)); } },
  { id: "glowpuff", label: "Glowing puff", variants: 2, frames: 5, res: 256, grow: 0.4, dark: true, draw: (c, v, f) => {      // (the last variant is plain: the dark ones)
    if (v) { const g = c.createRadialGradient(0, 0, 0, 0, 0, 0.98); g.addColorStop(0, "rgba(0,255,0,1)"); g.addColorStop(0.8, "rgba(0,255,0,1)"); g.addColorStop(1, "rgba(0,255,0,0)"); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 0.98, 0, TAU); c.fill(); return; }      // a soft round puff, hot in the middle while it is young, with a lighter rim: many of them stack into glowing fire or soft smoke
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 0.98), h = Math.round(215 * (1 - f) ** 1.5); g.addColorStop(0, `rgba(${h},${255 - h},0,1)`); g.addColorStop(0.3, `rgba(${Math.round(h * 0.8)},${255 - Math.round(h * 0.8)},0,1)`); g.addColorStop(0.62, "rgba(0,255,0,1)"); g.addColorStop(0.8, "rgba(34,221,0,1)"); g.addColorStop(0.88, "rgba(34,221,0,0.85)"); g.addColorStop(1, "rgba(34,221,0,0)"); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 0.98, 0, TAU); c.fill(); } },
  { id: "flare", label: "Ground flare", variants: 1, frames: 6, res: 512, draw: (c, _v, f) => {      // where a bolt lands: a soft bloom, a long streak along the ground and fine hairs of light; fades down
    const k = [0.7, 1, 0.8, 0.5, 0.3, 0.14][Math.round(f * 5)];
    // soft light: a gradient that fades to nothing (no hard disc)
    const glow = (col: string, r: number, al: number, ry = r) => { c.save(); c.scale(1, ry / r); const g = c.createRadialGradient(0, 0, 0, 0, 0, r), rgb = col === L ? "255,0,0" : "0,255,0"; g.addColorStop(0, `rgba(${rgb},${al})`); g.addColorStop(0.35, `rgba(${rgb},${al * 0.45})`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); c.restore(); };
    glow(B, 0.5 * k, 0.55); glow(B, 0.24 * k, 0.8); glow(B, 0.98 * k, 0.8, 0.03 * k + 0.004);
    c.lineCap = "round"; for (let i = 0; i < 44; i++) { const up = r1(7, i) < 0.75, a = up ? -Math.PI * (0.04 + 0.92 * r1(8, i)) : (r1(8, i) < 0.5 ? 0 : Math.PI) + (r1(9, i) - 0.5) * 0.16, d0 = 0.03 + r1(10, i) * 0.06, d1 = d0 + (0.04 + Math.pow(r1(11, i), 3) * 0.34) * k * (up ? 1 : 1.6);
      c.save(); c.globalAlpha = 0.5 + 0.5 * r1(12, i); c.strokeStyle = i % 3 ? B : L; c.shadowColor = B; c.shadowBlur = 6; c.lineWidth = 0.002 + 0.003 * r1(13, i); c.beginPath(); c.moveTo(Math.cos(a) * d0, Math.sin(a) * d0); c.lineTo(Math.cos(a) * d1, Math.sin(a) * d1); c.stroke(); c.restore(); }
    glow(L, 0.6 * k, 1, 0.012 * k + 0.002); glow(L, 0.13 * k, 1); } },
  { id: "crack", label: "Crack", variants: 3, frames: 6, res: 256, grow: 0.12, flip: true, draw: (c, v, f) => {      // cracks running out from the hit; grows fast, then stays
    c.lineCap = "round"; c.lineJoin = "round"; const n = 5 + v, grow = 0.25 + 0.75 * f;
    for (let i = 0; i < n; i++) { let a = (i / n) * TAU + r1(v, i) * 0.8, x = 0, y = 0; const len = (0.5 + r1(v, i + 20) * 0.45) * grow, st = 5, P: number[] = [0, 0];
      for (let j = 1; j <= st; j++) { a += (r1(v, i * 9 + j) - 0.5) * 0.9; x += (Math.cos(a) * len) / st; y += (Math.sin(a) * len) / st; P.push(x, y); }
      for (let j = 0; j < st; j++) { c.strokeStyle = S; c.lineWidth = 0.075 * (1 - j / st) + 0.012; c.beginPath(); c.moveTo(P[j * 2], P[j * 2 + 1]); c.lineTo(P[j * 2 + 2], P[j * 2 + 3]); c.stroke(); }
      if (f > 0.5 && i % 2 === 0) { const j = 2, b = a + 1.1; c.lineWidth = 0.022; c.beginPath(); c.moveTo(P[j * 2], P[j * 2 + 1]); c.lineTo(P[j * 2] + Math.cos(b) * len * 0.3, P[j * 2 + 1] + Math.sin(b) * len * 0.3); c.stroke(); } }
    fill(c, S, () => { for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU + v, d = 0.07 + r1(v, i + 70) * 0.07; if (!i) c.moveTo(Math.cos(a) * d, Math.sin(a) * d); else c.lineTo(Math.cos(a) * d, Math.sin(a) * d); } c.closePath(); }); } },
  { id: "rock", label: "Debris", variants: 5, frames: 1, res: 128, flip: true, draw: (c, v) => {      // faceted chunks: light top, body, dark side
    const n = 5 + (v % 3), P: number[][] = []; for (let i = 0; i < n; i++) { const a = (i / n) * TAU + r1(v, i) * 0.6, d = 0.6 + r1(v, i + 11) * 0.36; P.push([Math.cos(a) * d, Math.sin(a) * d * 0.82]); }
    fill(c, B, () => poly(c, P.flat())); const m = [r1(v, 40) * 0.2 - 0.1, r1(v, 41) * 0.2 - 0.15];
    P.forEach((p, i) => { const q = P[(i + 1) % n], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2; if (my > 0.15 || mx > 0.45) fill(c, S, () => poly(c, [...p, ...q, ...m])); else if (my < -0.2 && mx < 0.2) fill(c, L, () => poly(c, [...p, ...q, ...m])); }); } },
];
export const ART: Record<string, ArtDef> = Object.fromEntries(ARTS.map((a) => [a.id, a]));
// draw one cell (variant v, frame k) into a res x res square whose top left corner is at (x, y)
export function drawArtCell(c: Ctx2, a: ArtDef, v: number, k: number, x: number, y: number, res: number) {
  c.save(); c.beginPath(); c.rect(x, y, res, res); c.clip(); c.translate(x + res / 2, y + res / 2); c.scale(res / 2 - 1.5, res / 2 - 1.5);
  a.draw(c, v, a.frames > 1 ? k / (a.frames - 1) : 0); c.restore();
}
