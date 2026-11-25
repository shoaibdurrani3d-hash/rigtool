// 3/4 ground plane (Stage 3 part 4): a ground seen from above at an angle. Items placed anywhere on it get their size from the distance below the
// horizon (true perspective), far ones a little haze, and depth sort draws near ones in front - so a scene can surround a point (grass on all
// sides of the campfire, tents behind and in front, a lake to one side). Ground tool (H): drag = move the horizon; the grid shows the plane.
import { useApp } from "../ui/store";
import type { Ptr, ToolHandler } from "../ui/tools";
import type { Ground, Scene } from "../core/types";
import { groundScale, setGround } from "./generate";

const S = () => useApp.getState();
export const DEFAULT_GROUND = (s: Scene): Ground => ({ on: true, horizon: Math.round(s.frame.h * 0.42), far: 0.12, grid: true });
// the ground grid: rows spaced by perspective, lines toward the vanishing point (frame centre on the horizon)
export function drawGroundGrid(x: CanvasRenderingContext2D, px: number, s: Scene, active = false) {
  const g = s.ground; if (!g?.on) return;
  const W = s.frame.w, H = s.frame.h, vx = W / 2, hz = g.horizon, gs = { horizon: hz, far: g.far, h: H };
  x.save(); x.lineWidth = px; x.strokeStyle = active ? "rgba(77,163,255,0.75)" : "rgba(77,163,255,0.35)";
  x.beginPath();
  for (let i = 1; i <= 14; i++) { const y = hz + (H - hz) * Math.pow(i / 14, 1.8) * 1.15; x.moveTo(-W * 0.3, y); x.lineTo(W * 1.3, y); }      // rows (closer together far away)
  for (let i = -12; i <= 12; i++) { const bx = vx + i * W * 0.11; x.moveTo(vx + (bx - vx) * 0.02, hz + 1); x.lineTo(vx + (bx - vx) * 1.4, H * 1.15); }
  x.stroke();
  x.setLineDash([8 * px, 5 * px]); x.lineWidth = 2 * px; x.strokeStyle = active ? "#4da3ff" : "rgba(77,163,255,0.6)";
  x.beginPath(); x.moveTo(-W * 0.3, hz); x.lineTo(W * 1.3, hz); x.stroke(); x.setLineDash([]);
  // size guides: a 100-unit figure at three distances
  x.fillStyle = "rgba(255,255,255,0.55)";
  for (const t of [0.25, 0.55, 1]) { const y = hz + (H - hz) * t, k = groundScale(gs, y), h = 100 * k; x.fillRect(W * 0.06 - h * 0.12, y - h, h * 0.24, h); }
  x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#cfe3ff"; x.fillText("horizon", 12 * px, hz - 6 * px);
  x.restore();
}
export function groundTool(): ToolHandler {
  let base: Scene | null = null, hover: Ptr | null = null;
  const move = (p: Ptr) => { const s = S(), sc = s.doc.scene, g = sc.ground?.on ? sc.ground : DEFAULT_GROUND(sc); s.preview(setGround(base ?? sc, { ...g, on: true, horizon: Math.round(Math.max(0, Math.min(sc.frame.h * 0.9, p.wy))) })); };
  return {
    down(p) { base = S().doc.scene; move(p); },
    move(p) { hover = p; if (base && p.buttons) move(p); },
    up() { if (base) S().commitFrom(base, "Ground: horizon"); base = null; },
    overlay(x, px) { drawGroundGrid(x, px, S().doc.scene, true); if (hover && !base) { x.save(); x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#fff"; x.fillText(S().doc.scene.ground?.on ? "drag: move the horizon" : "click: turn the 3/4 ground on, horizon here", hover.wx + 12 * px, hover.wy - 8 * px); x.restore(); } },
    busy: () => true,
    cancel() { if (base) S().preview(base); base = null; hover = null; },
  };
}
export function GroundPanel() {
  const scene = useApp((s) => s.doc.scene), g = scene.ground ?? { ...DEFAULT_GROUND(scene), on: false };
  const set = (patch: Partial<Ground>, label: string) => { const s = S(); s.setScene(setGround(s.doc.scene, { ...g, ...patch }), "Ground: " + label, "ground:" + label); };
  return <div className="ground">
    <label className="prop chk"><input type="checkbox" className="ground-on" checked={g.on} onChange={(e) => set({ on: e.target.checked }, "on")} /><span>3/4 ground plane: items shrink toward the horizon, wherever you place them</span></label>
    {g.on ? <>
      <label className="prop slider"><span>Horizon</span><input type="range" className="ground-horizon" min={0} max={Math.round(scene.frame.h * 0.9)} step={1} value={g.horizon} onChange={(e) => set({ horizon: +e.target.value }, "horizon")} /><code>{g.horizon}</code></label>
      <label className="prop slider"><span>Far size</span><input type="range" className="ground-far" min={0.03} max={0.7} step={0.01} value={g.far} onChange={(e) => set({ far: +e.target.value }, "far")} /><code>{g.far.toFixed(2)}</code></label>
      <label className="prop chk"><input type="checkbox" checked={g.grid} onChange={(e) => set({ grid: e.target.checked }, "grid")} /><span>Show the ground grid with the Ground tool</span></label>
    </> : null}
    <p className="dim">Ground tool (H): drag to move the horizon. Lower = a higher camera looking down (more ground to fill around a campfire); higher = a low camera. Depth sort draws nearer items in front.</p>
  </div>;
}
