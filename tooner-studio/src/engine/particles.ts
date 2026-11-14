// 2D particle effects (fire, smoke, sparks, dust, water, confetti, blood...). Every particle
// is worked out from the time alone (no stored simulation), so scrubbing, undo and export
// always give the same picture. Units are px in the effect's own space (y down).
export interface ParticleDef {
  name: string;
  rate: number;            // particles per second (0 with a burst = one shot)
  burst: number;           // particles thrown out at the start
  dur: number;             // seconds it keeps emitting (0 = for ever)
  life: number; lifeVar: number;        // seconds each one lives, +- variation (0..1)
  speed: number; speedVar: number;      // px / s
  angle: number; spread: number;        // degrees: 0 = right, -90 = up; spread = cone width
  gravity: number; drag: number; wind: number;
  area: number;            // radius of the emitting area
  size0: number; size1: number; sizeVar: number;
  color0: string; color1: string; op0: number; op1: number;
  shape: "dot" | "soft" | "spark" | "square" | "star" | "drop" | "ring" | "shard";
  spin: number;            // degrees / s
  ground: number | null;   // y of a floor they bounce on (null = none)
  bounce: number;
  blend: "normal" | "add" | "screen" | "multiply";
  seed: number;
}
const D: ParticleDef = { name: "Custom", rate: 30, burst: 0, dur: 0, life: 1, lifeVar: 0.3, speed: 120, speedVar: 0.4, angle: -90, spread: 40, gravity: 0, drag: 0, wind: 0, area: 4, size0: 10, size1: 4, sizeVar: 0.3, color0: "#ffffff", color1: "#ffffff", op0: 1, op1: 0, shape: "dot", spin: 0, ground: null, bounce: 0.4, blend: "normal", seed: 1 };
const P = (name: string, o: Partial<ParticleDef>): ParticleDef => ({ ...D, name, ...o });
export const FX_PRESETS: ParticleDef[] = [
  P("Fire", { rate: 70, life: 0.8, speed: 150, spread: 26, gravity: -160, area: 16, size0: 34, size1: 6, color0: "#ffd23a", color1: "#e0340c", op0: 0.9, shape: "soft", blend: "add" }),
  P("Smoke", { rate: 22, life: 2.4, speed: 60, spread: 30, gravity: -30, drag: 0.4, wind: 12, area: 10, size0: 22, size1: 90, color0: "#6a6a6a", color1: "#bdbdbd", op0: 0.5, shape: "soft" }),
  P("Steam", { rate: 0, burst: 24, dur: 0.01, life: 0.9, lifeVar: 0.35, speed: 260, speedVar: 0.5, angle: -90, spread: 50, gravity: -120, drag: 2.0, area: 26, size0: 26, size1: 70, color0: "#ffffff", color1: "#f2f2f2", op0: 0.95, op1: 0, shape: "soft" }),
  P("Sparks", { rate: 60, life: 0.7, speed: 420, speedVar: 0.6, spread: 70, gravity: 900, size0: 16, size1: 4, color0: "#fff2a8", color1: "#ff7a1a", shape: "spark", blend: "add", ground: 120, bounce: 0.35 }),
  P("Explosion", { rate: 0, burst: 90, dur: 0.01, life: 0.9, speed: 520, speedVar: 0.7, angle: -90, spread: 360, gravity: 200, drag: 2.2, area: 8, size0: 60, size1: 12, color0: "#fff0a0", color1: "#d13a0a", op0: 1, shape: "soft", blend: "add" }),
  P("Dust puff", { rate: 0, burst: 26, dur: 0.01, life: 1.1, speed: 160, spread: 150, gravity: -20, drag: 2.5, area: 14, size0: 18, size1: 60, color0: "#cdb89a", color1: "#e6dccb", op0: 0.6, shape: "soft" }),
  P("Rain", { rate: 160, life: 0.9, lifeVar: 0.1, speed: 900, speedVar: 0.1, angle: 80, spread: 4, area: 520, size0: 22, size1: 22, color0: "#a9d2ff", color1: "#a9d2ff", op0: 0.7, op1: 0.7, shape: "spark" }),
  P("Water splash", { rate: 0, burst: 40, dur: 0.01, life: 0.9, speed: 380, speedVar: 0.5, spread: 80, gravity: 1100, size0: 12, size1: 5, color0: "#bfe6ff", color1: "#5fb4f0", op0: 0.95, op1: 0.3, shape: "drop", ground: 60, bounce: 0.2 }),
  P("Water drip", { rate: 3, life: 1.2, lifeVar: 0.05, speed: 10, angle: 90, spread: 0, gravity: 900, area: 2, size0: 12, size1: 12, color0: "#8fd0ff", color1: "#5fb4f0", op0: 0.95, op1: 0.9, shape: "drop" }),
  P("Confetti", { rate: 0, burst: 120, dur: 0.01, life: 2.6, speed: 560, speedVar: 0.6, spread: 70, gravity: 520, drag: 1.4, wind: 30, size0: 12, size1: 12, color0: "#ff4d6d", color1: "#4dd2ff", op0: 1, op1: 1, shape: "square", spin: 540 }),
  P("Muzzle flash", { rate: 0, burst: 14, dur: 0.01, life: 0.12, lifeVar: 0.2, speed: 700, angle: 0, spread: 24, size0: 46, size1: 6, color0: "#fff6c0", color1: "#ff8a1a", shape: "spark", blend: "add" }),
  P("Blood", { rate: 0, burst: 34, dur: 0.01, life: 0.9, speed: 330, speedVar: 0.6, spread: 70, gravity: 1200, size0: 12, size1: 7, color0: "#c0121f", color1: "#8a0c16", op0: 1, op1: 0.9, shape: "drop", ground: 80, bounce: 0.05 }),
  P("Tears", { rate: 3, life: 0.9, lifeVar: 0.15, speed: 30, speedVar: 0.3, angle: 100, spread: 12, gravity: 420, area: 4, size0: 9, size1: 7, color0: "#8ccff2", color1: "#5aa9dd", op0: 0.95, op1: 0.6, shape: "drop" }),
  P("Tear stream", { rate: 26, life: 0.7, lifeVar: 0.1, speed: 160, speedVar: 0.2, angle: 60, spread: 10, gravity: 700, area: 2, size0: 7, size1: 5, color0: "#9fd8f7", color1: "#4f9fd6", op0: 0.95, op1: 0.5, shape: "drop" }),
  P("Blood drip", { rate: 2.5, life: 1.1, lifeVar: 0.05, speed: 8, angle: 90, spread: 0, gravity: 800, area: 3, size0: 10, size1: 10, color0: "#c0121f", color1: "#8a0c16", op0: 1, op1: 1, shape: "drop" }),
  P("Hit stars", { rate: 0, burst: 9, dur: 0.01, life: 0.6, speed: 300, spread: 360, drag: 3, size0: 30, size1: 12, color0: "#fff27a", color1: "#ffb400", shape: "star", spin: 240 }),
  P("Impact ring", { rate: 0, burst: 1, dur: 0.01, life: 0.4, lifeVar: 0, speed: 0, spread: 0, area: 0, size0: 20, size1: 220, sizeVar: 0, color0: "#ffffff", color1: "#ffffff", op0: 0.9, shape: "ring" }),
  P("Magic sparkle", { rate: 26, life: 1.1, speed: 50, spread: 360, gravity: -40, area: 60, size0: 4, size1: 22, color0: "#fff6b0", color1: "#b48cff", shape: "star", blend: "add", spin: 120 }),
  P("Debris", { rate: 0, burst: 22, dur: 0.01, life: 1.6, speed: 460, speedVar: 0.6, spread: 110, gravity: 1300, size0: 18, size1: 14, color0: "#6b5a4a", color1: "#3f352c", op0: 1, op1: 1, shape: "shard", spin: 420, ground: 100, bounce: 0.4 }),
  P("Bubbles", { rate: 8, life: 2.2, speed: 70, spread: 30, gravity: -40, wind: 10, area: 30, size0: 10, size1: 26, color0: "#d8f1ff", color1: "#ffffff", op0: 0.8, shape: "ring" }),
  P("Snow", { rate: 50, life: 4, speed: 80, angle: 90, spread: 30, wind: 20, area: 520, size0: 7, size1: 7, color0: "#ffffff", color1: "#ffffff", op0: 0.9, op1: 0.9, shape: "dot" }),
  P("Wind streaks", { rate: 14, life: 0.5, lifeVar: 0.2, speed: 900, angle: 0, spread: 3, area: 160, size0: 60, size1: 60, color0: "#ffffff", color1: "#ffffff", op0: 0.5, shape: "spark" }),
  P("Speed dust", { rate: 40, life: 0.6, speed: 120, angle: 180, spread: 50, gravity: -60, drag: 2, area: 8, size0: 10, size1: 34, color0: "#d9cbb4", color1: "#efe7d8", op0: 0.5, shape: "soft" })
];
export const newFx = (name = "Sparks"): ParticleDef => ({ ...(FX_PRESETS.find((p) => p.name === name) || D), seed: 1 + Math.floor(Math.random() * 999) });

const rnd = (i: number, k: number, seed: number) => { const x = Math.sin(i * 127.1 + k * 311.7 + seed * 74.7) * 43758.5453; return x - Math.floor(x); };
const hex = (c: string): [number, number, number] => { let h = c.replace("#", ""); if (h.length === 3) h = h.split("").map((x) => x + x).join(""); const n = parseInt(h, 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export interface Particle { x: number; y: number; size: number; rot: number; op: number; color: string; vx: number; vy: number; b: number }   // b: when it was born
// the particles alive at time t (seconds since the effect started)
export function particlesAt(d: ParticleDef, t: number, max = 700): Particle[] {
  const out: Particle[] = [];
  if (t < 0) return out;
  const c0 = hex(d.color0), c1 = hex(d.color1), lifeMax = d.life * (1 + d.lifeVar);
  const one = (i: number, birth: number) => {
    const life = Math.max(0.02, d.life * (1 + (rnd(i, 1, d.seed) * 2 - 1) * d.lifeVar)), age = t - birth;
    if (age < 0 || age > life) return;
    const u = age / life, a = ((d.angle + (rnd(i, 2, d.seed) - 0.5) * d.spread) * Math.PI) / 180, sp = d.speed * (1 + (rnd(i, 3, d.seed) * 2 - 1) * d.speedVar);
    const ar = d.area * Math.sqrt(rnd(i, 4, d.seed)), aa = rnd(i, 5, d.seed) * Math.PI * 2;
    const k = d.drag, tr = k > 1e-3 ? (1 - Math.exp(-k * age)) / k : age, vf = k > 1e-3 ? Math.exp(-k * age) : 1;
    let x = Math.cos(aa) * ar + Math.cos(a) * sp * tr + d.wind * age, y = Math.sin(aa) * ar * 0.4 + Math.sin(a) * sp * tr + 0.5 * d.gravity * age * age;
    let vx = Math.cos(a) * sp * vf + d.wind, vy = Math.sin(a) * sp * vf + d.gravity * age;
    if (d.ground !== null && y > d.ground) { const over = y - d.ground; y = d.ground - over * d.bounce; vy = -vy * d.bounce; if (d.bounce < 0.1) { y = d.ground; vx *= 0.2; } }
    const size = Math.max(0.2, (d.size0 + (d.size1 - d.size0) * u) * (1 + (rnd(i, 6, d.seed) * 2 - 1) * d.sizeVar));
    const m = rnd(i, 7, d.seed) < 0.5 || d.shape !== "square" ? u : 1 - u;             // confetti: two colour families
    const col = `rgb(${Math.round(c0[0] + (c1[0] - c0[0]) * m)},${Math.round(c0[1] + (c1[1] - c0[1]) * m)},${Math.round(c0[2] + (c1[2] - c0[2]) * m)})`;
    out.push({ x, y, size, rot: ((d.spin * age * (rnd(i, 8, d.seed) > 0.5 ? 1 : -1)) * Math.PI) / 180 + rnd(i, 9, d.seed) * 6.28, op: Math.max(0, (d.op0 + (d.op1 - d.op0) * u) * Math.min(1, age / Math.max(0.02, life * 0.08))), color: col, vx, vy, b: birth });
  };
  for (let i = 0; i < Math.min(d.burst, max); i++) one(i + 100000, 0);
  if (d.rate > 0) {
    const end = d.dur > 0 ? Math.min(t, d.dur) : t, first = Math.max(0, Math.ceil((t - lifeMax) * d.rate)), last = Math.floor(end * d.rate);
    for (let i = Math.max(first, last - max); i <= last; i++) one(i, i / d.rate);
  }
  return out;
}
// frameAt (trailing effects): the drawing frame the emitter had when a particle was born, so each particle stays
// where it was let go and moves on its own from there
export function drawParticles(ctx: CanvasRenderingContext2D, d: ParticleDef, t: number, frameAt?: (birth: number) => DOMMatrix | null) {
  const list = particlesAt(d, t);
  if (!list.length) return;
  ctx.save();
  const q = new Map<number, DOMMatrix | null>();
  const frame = (b: number) => { const k = Math.round(b * 60); if (!q.has(k)) q.set(k, frameAt!(k / 60)); return q.get(k)!; };
  ctx.globalCompositeOperation = d.blend === "add" ? "lighter" : d.blend === "normal" ? "source-over" : d.blend;
  const base = ctx.globalAlpha;
  for (const p of list) {
    if (frameAt) { const M = frame(p.b); if (!M) continue; ctx.setTransform(M); }
    ctx.globalAlpha = base * Math.min(1, p.op);
    ctx.fillStyle = p.color; ctx.strokeStyle = p.color;
    const s = p.size;
    if (d.shape === "dot") { ctx.beginPath(); ctx.arc(p.x, p.y, s / 2, 0, 6.2832); ctx.fill(); }
    else if (d.shape === "soft") { const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, s / 2); g.addColorStop(0, p.color); g.addColorStop(1, p.color.replace("rgb", "rgba").replace(")", ",0)")); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, s / 2, 0, 6.2832); ctx.fill(); }
    else if (d.shape === "ring") { ctx.lineWidth = Math.max(1, s * 0.08); ctx.beginPath(); ctx.arc(p.x, p.y, s / 2, 0, 6.2832); ctx.stroke(); }
    else if (d.shape === "spark" || d.shape === "drop") {
      // stretched along its motion
      const v = Math.hypot(p.vx, p.vy) || 1, ux = p.vx / v, uy = p.vy / v, len = d.shape === "spark" ? s : s * 1.5, w = d.shape === "spark" ? Math.max(1, s * 0.14) : s * 0.5;
      if (d.shape === "spark") { ctx.lineWidth = w; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(p.x - ux * len / 2, p.y - uy * len / 2); ctx.lineTo(p.x + ux * len / 2, p.y + uy * len / 2); ctx.stroke(); }
      else { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(uy, ux) - Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, -len * 0.7); ctx.bezierCurveTo(w, -len * 0.1, w, len * 0.4, 0, len * 0.4); ctx.bezierCurveTo(-w, len * 0.4, -w, -len * 0.1, 0, -len * 0.7); ctx.fill(); ctx.restore(); }
    } else {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      if (d.shape === "square") ctx.fillRect(-s / 2, -s * 0.3, s, s * 0.6);
      else if (d.shape === "shard") { ctx.beginPath(); ctx.moveTo(-s / 2, s * 0.3); ctx.lineTo(0, -s / 2); ctx.lineTo(s / 2, s * 0.2); ctx.lineTo(s * 0.1, s * 0.5); ctx.closePath(); ctx.fill(); }
      else { ctx.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? s * 0.22 : s / 2, a = (i * Math.PI) / 5 - Math.PI / 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); }
      ctx.restore();
    }
  }
  ctx.restore();
}
