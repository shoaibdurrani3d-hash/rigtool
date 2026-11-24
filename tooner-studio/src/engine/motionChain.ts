// Motion chain (8.1): a chain of links along the path a body part travels over the frames around
// the playhead (past = cool, future = warm), with arrows showing which way it goes, and a turn
// arrow at the selected part's joint showing which way it rotates.
import type { Projector, V3 } from "./camera";
import type { Animated, Project } from "./types";
import { worldSkeleton } from "./gizmo";
import { PART } from "./parts";

export interface ChainPt { x: number; y: number; k: number }      // k: -1 (past) .. 0 (now) .. 1 (future)
export function chainPaths(l: Animated, p: Project, t: number, cam: Projector, part: string | null, span = 12): Record<string, ChainPt[]> {
  const def = part ? PART[part] : null;
  const rig = l.kind === "rig";
  const joints = def ? [def.ik ? (rig ? def.rseg[0] : def.seg[0]) : (rig ? def.rseg[1] : def.seg[1])] : rig ? ["wristR", "wristL", "ankleR", "ankleL", "headTop"] : ["handR", "handL", "ankleR", "ankleL", "headC"];
  const out: Record<string, ChainPt[]> = {};
  for (const j of joints) out[j] = [];
  for (let f = -span; f <= span; f++) {
    const tt = t + f / p.fps;
    if (tt < 0 || tt > p.duration) continue;
    let ws;
    try { ws = worldSkeleton(l, p, tt); } catch { continue; }
    for (const j of joints) { const w = ws.j[j] as V3 | undefined, q = w && cam.project(w); if (q) out[j].push({ x: q.x, y: q.y, k: f / span }); }
  }
  return out;
}
const lerp = (a: number[], b: number[], u: number) => a.map((v, i) => Math.round(v + (b[i] - v) * u));
const col = (k: number) => { const c = k < 0 ? lerp([70, 160, 255], [230, 230, 230], 1 + k) : lerp([230, 230, 230], [255, 140, 40], k); return `rgb(${c[0]},${c[1]},${c[2]})`; };
// links like a chain: ellipses along the path, alternating flat / edge-on, arrows every few links
export function drawChain(ctx: CanvasRenderingContext2D, paths: Record<string, ChainPt[]>, sc: number) {
  ctx.save(); ctx.lineCap = "round";
  for (const pts of Object.values(paths)) {
    if (pts.length < 2) continue;
    let acc = 0, n = 0;
    const step = 9 / sc;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d < 1e-6) continue;
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      acc += d;
      while (acc >= step) {
        acc -= step;
        const u = 1 - acc / d, x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u, k = a.k + (b.k - a.k) * u;
        ctx.globalAlpha = 0.25 + 0.75 * (1 - Math.abs(k));
        ctx.strokeStyle = col(k); ctx.lineWidth = 2 / sc;
        ctx.beginPath();
        if (n % 2 === 0) ctx.ellipse(x, y, 5.5 / sc, 3 / sc, ang, 0, Math.PI * 2);
        else { ctx.moveTo(x - Math.cos(ang) * 5 / sc, y - Math.sin(ang) * 5 / sc); ctx.lineTo(x + Math.cos(ang) * 5 / sc, y + Math.sin(ang) * 5 / sc); }
        ctx.stroke();
        if (n % 6 === 3) {                                         // direction arrow
          const s = 6 / sc;
          ctx.fillStyle = col(k); ctx.beginPath();
          ctx.moveTo(x + Math.cos(ang) * s * 1.6, y + Math.sin(ang) * s * 1.6);
          ctx.lineTo(x + Math.cos(ang + 2.5) * s, y + Math.sin(ang + 2.5) * s);
          ctx.lineTo(x + Math.cos(ang - 2.5) * s, y + Math.sin(ang - 2.5) * s); ctx.closePath(); ctx.fill();
        }
        n++;
      }
    }
    const now = pts.reduce((b, q) => (Math.abs(q.k) < Math.abs(b.k) ? q : b), pts[0]);
    ctx.globalAlpha = 1; ctx.fillStyle = "#fff"; ctx.strokeStyle = "#111"; ctx.lineWidth = 1.5 / sc;
    ctx.beginPath(); ctx.arc(now.x, now.y, 3.5 / sc, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
// which way a part turns at the playhead: a curved arrow round its pivot (sign of the track change)
export function drawTurnArrow(ctx: CanvasRenderingContext2D, x: number, y: number, dir: number, r: number, sc: number) {
  if (Math.abs(dir) < 1e-3) return;
  const a0 = -Math.PI * 0.75, a1 = a0 + Math.sign(dir) * Math.min(Math.PI * 1.2, 0.4 + Math.abs(dir) * 0.08);
  ctx.save(); ctx.strokeStyle = "#ffb347"; ctx.fillStyle = "#ffb347"; ctx.lineWidth = 2.5 / sc; ctx.globalAlpha = 0.9;
  ctx.beginPath(); ctx.arc(x, y, r, a0, a1, dir < 0); ctx.stroke();
  const ex = x + Math.cos(a1) * r, ey = y + Math.sin(a1) * r, tg = a1 + (dir > 0 ? Math.PI / 2 : -Math.PI / 2), s = 7 / sc;
  ctx.beginPath(); ctx.moveTo(ex + Math.cos(tg) * s, ey + Math.sin(tg) * s); ctx.lineTo(ex + Math.cos(tg + 2.4) * s, ey + Math.sin(tg + 2.4) * s); ctx.lineTo(ex + Math.cos(tg - 2.4) * s, ey + Math.sin(tg - 2.4) * s); ctx.closePath(); ctx.fill();
  ctx.restore();
}
