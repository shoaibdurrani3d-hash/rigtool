// Stage tool (phase C2b): drag a character that stands in the 3D world to move it on the ground (its feet follow the pointer on the ground
// plane); Shift + drag = turn it to face where you drag. One undo step per drag.
import { affApply, affInv, camAff, camOf } from "../core/geom";
import type { Id, Scene } from "../core/types";
import { rigHeight, rigOf, setRig } from "../core/rig";
import { groundAt, stageOf } from "../core/stage";
import { useApp } from "./store";
import type { ToolHandler } from "./tools";

const S = () => useApp.getState();
const toFrame = (sc: Scene, x: number, y: number) => affApply(affInv(camAff(camOf(sc), sc.frame.w, sc.frame.h, 1)), x, y);
function hit(sc: Scene, x: number, y: number): Id | null {
  let best: Id | null = null, bd = Infinity;
  for (const n of Object.values(sc.nodes)) {
    const r = rigOf(n), st = stageOf(r); if (!r || !st) continue;
    const h = rigHeight(r) * Math.abs(n.t.sy), dx = Math.abs(x - n.t.x), d = y > n.t.y + h * 0.05 || y < n.t.y - h * 1.05 || dx > h * 0.35 ? Infinity : dx + (st.depth ?? 0) * 1e-6;
    if (d < bd) { bd = d; best = n.id; }
  }
  return best;
}
export function stageTool(): ToolHandler {
  let drag: { base: Scene; id: Id; turn: boolean } | null = null;
  return {
    down(p) {
      const sc = S().doc.scene, [x, y] = toFrame(sc, p.wx, p.wy), id = hit(sc, x, y);
      if (!sc.world?.on) { S().say("Stage: make a 3D world first (Environment > 3D world, or the button in the 3D stage section)"); return; }
      if (!id) return; S().select([id]); drag = { base: sc, id, turn: p.shift };
    },
    move(p) {
      if (!drag || !p.buttons) return;
      const sc = drag.base, [x, y] = toFrame(sc, p.wx, p.wy), g = groundAt(sc.world!.cam, sc.frame.w, sc.frame.h, x, y); if (!g) return;
      const d = drag;
      S().preview(setRig(sc, d.id, (r) => {
        const st = r.stage!;
        if (d.turn) { if (Math.hypot(g[0] - st.x, g[1] - st.z) < 5) return r; return { ...r, stage: { ...st, h: (Math.atan2(g[0] - st.x, g[1] - st.z) * 180) / Math.PI } }; }
        return { ...r, stage: { ...st, x: g[0], z: g[1] } };
      }));
    },
    up() { if (drag) { S().commitFrom(drag.base, drag.turn ? "Turn on stage" : "Move on stage"); drag = null; } },
    overlay(x, px) {
      const sc = S().doc.scene; if (!sc.world?.on) return;
      const m = camAff(camOf(sc), sc.frame.w, sc.frame.h, 1);
      for (const n of Object.values(sc.nodes)) {
        const st = stageOf(rigOf(n)); if (!st || !(st.depth && st.depth > 0)) continue;
        const [fx, fy] = affApply(m, n.t.x, n.t.y), a = ((st.h - sc.world.cam.yaw) * Math.PI) / 180, L = 26 * px;
        x.strokeStyle = "#ffcc33"; x.lineWidth = 2 * px; x.beginPath(); x.ellipse(fx, fy, 14 * px, 5 * px, 0, 0, Math.PI * 2); x.stroke();
        x.beginPath(); x.moveTo(fx, fy); x.lineTo(fx + Math.sin(a) * L, fy - Math.cos(a) * L * 0.35); x.stroke();      // the heading, laid on the ground
      }
    },
    busy: () => true,      // the overlay always shows while the tool is on (the Viewport draws a tool overlay only when busy)
    cancel() { if (drag) { S().preview(drag.base); drag = null; } },
  };
}
