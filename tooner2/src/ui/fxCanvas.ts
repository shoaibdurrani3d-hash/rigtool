// FX layers on the canvas (owner round 7): every gradient / light layer shows a pin in the Select tool, so a layer that sits behind the
// objects can still be picked and dragged. The selected one also shows its shape: the gradient line (drag the end = angle + length) or
// circle (radial: drag = radius), the light's range (point: radius), size (area / portal window: corner) and beam (portal: angle + length).
import { fxHandles, fxOf, gradGeom, type FxHandle } from "../core/layerfx";
import type { Id, Scene } from "../core/types";

export const hasFx = (s: Scene) => s.root.some((id) => !!fxOf(s.nodes[id]));
// the handle under the pointer (selected layers' shape handles win over pins)
export function hitFx(s: Scene, sel: Id[], wx: number, wy: number, r: number): FxHandle | null {
  const hs = fxHandles(s, sel); let best: FxHandle | null = null, bd = r;
  for (const h of hs) { const d = Math.hypot(h.x - wx, h.y - wy) - (h.h === "move" ? 0 : 1e-3); if (d <= bd) { bd = d; best = h; } }
  return best;
}
const num = (v: unknown, d = 0) => (typeof v === "number" ? v : typeof v === "string" && v !== "" && isFinite(+v) ? +v : d);
export function drawFxHandles(x: CanvasRenderingContext2D, px: number, s: Scene, sel: Id[]) {
  const fw = s.frame.w, fh = s.frame.h;
  x.save(); x.lineWidth = 1.5 * px;
  for (const gid of s.root) {      // the selected layers' shapes (dashed)
    const fx = fxOf(s.nodes[gid]); if (!fx || !sel.includes(gid)) continue;
    const p = fx.p; x.setLineDash([6 * px, 4 * px]); x.strokeStyle = "#ffd27a"; x.beginPath();
    if (fx.kind === "gradient") { const g = gradGeom(p, fw, fh); if (g.mode === "radial") x.arc(g.cx, g.cy, g.len, 0, Math.PI * 2); else { x.moveTo(g.x0, g.y0); x.lineTo(g.x1, g.y1); } }
    else if (fx.kind === "point") x.arc(num(p.x), num(p.y), num(p.radius, 300), 0, Math.PI * 2);
    else if (fx.kind === "area") x.rect(num(p.x) - num(p.w, 600) / 2, num(p.y) - num(p.h, 200) / 2, num(p.w, 600), num(p.h, 200));
    else { const a = (num(p.angle, 60) * Math.PI) / 180, L = num(p.length, 800); x.rect(num(p.x) - num(p.w, 200) / 2, num(p.y) - num(p.h, 240) / 2, num(p.w, 200), num(p.h, 240)); x.moveTo(num(p.x), num(p.y)); x.lineTo(num(p.x) + Math.cos(a) * L, num(p.y) + Math.sin(a) * L); }
    x.stroke(); x.setLineDash([]);
    if (fx.kind === "gradient" && gradGeom(p, fw, fh).mode === "linear") { const g = gradGeom(p, fw, fh); x.fillStyle = "#ffffff"; x.beginPath(); x.arc(g.x0, g.y0, 3.5 * px, 0, Math.PI * 2); x.fill(); }      // the start end
  }
  for (const h of fxHandles(s, sel)) {
    const fx = fxOf(s.nodes[h.gid])!, on = sel.includes(h.gid);
    if (h.h === "move") {      // the pin: a ring in the layer's colour
      const c = fx.kind === "gradient" ? String(fx.p.c1 ?? "#ffffff").slice(0, 7) : String(fx.p.color ?? "#ffffff").slice(0, 7);
      x.beginPath(); x.arc(h.x, h.y, 8 * px, 0, Math.PI * 2); x.fillStyle = c; x.fill(); x.lineWidth = (on ? 3 : 1.5) * px; x.strokeStyle = on ? "#4da3ff" : "#ffffff"; x.stroke();
      x.beginPath(); x.arc(h.x, h.y, 2.5 * px, 0, Math.PI * 2); x.fillStyle = "#1a1a1a"; x.fill();
    } else { x.fillStyle = "#ffffff"; x.strokeStyle = "#1a1a1a"; x.lineWidth = px; x.fillRect(h.x - 5 * px, h.y - 5 * px, 10 * px, 10 * px); x.strokeRect(h.x - 5 * px, h.y - 5 * px, 10 * px, 10 * px); }
  }
  x.restore();
}
