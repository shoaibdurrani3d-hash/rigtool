// K2b: the Width tool (Illustrator's Width tool / a thickness brush): on a line (an open stroke, or a line made thick here before) press
// anywhere along it and drag away from / toward it = thicker / thinner there, blended into the line round it (Size = how far along).
// The line becomes a filled ribbon the first time (core/widthProfile.ts); it can be widened again any time.
import { affApply, affInv, worldAff } from "../core/geom";
import { canWidth, nearestSample, ribbonOf, setWidthAt, toRibbon, withRibbon, type Ribbon } from "../core/widthProfile";
import type { Id, Scene, ShapeNode } from "../core/types";
import { hitTest } from "./hit";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";

export const widthOpts = { size: 0.3 };      // how far along the line a change spreads (part of its length)
const S = () => useApp.getState();
const lineAt = (sc: Scene, p: Ptr): ShapeNode | null => {      // the selected line, else the one under the pointer
  for (const id of S().selection) { const n = sc.nodes[id]; if (n?.kind === "shape" && canWidth(n)) return n; }
  const id = hitTest(sc, p.wx, p.wy, 8 / p.zoom), n = id ? sc.nodes[id] : null; return n?.kind === "shape" && canWidth(n) ? n : null;
};
const local = (sc: Scene, n: ShapeNode, x: number, y: number) => affApply(affInv(worldAff(sc, n, false)), x, y);
export function widthTool(): ToolHandler {
  let drag: { base: Scene; id: Id; i: number; r: Ribbon; scale: number } | null = null, hover: Ptr | null = null;
  return {
    down(p) {
      const sc = S().doc.scene, n = lineAt(sc, p); if (!n) { S().say("Width: press on a line (an open stroke) and drag away from it = thicker"); return; }
      const rb = toRibbon(n)!, r = ribbonOf(rb)!, [lx, ly] = local(sc, n, p.wx, p.wy), W = worldAff(sc, n, false);
      drag = { base: sc, id: n.id, i: nearestSample(r, lx, ly).i, r, scale: Math.hypot(W[0], W[1]) || 1 };
      if (rb !== n) S().preview({ ...sc, nodes: { ...sc.nodes, [n.id]: rb } }); S().select([n.id]);
    },
    move(p) {
      hover = p; if (!drag || !p.buttons) return;
      const sc = S().doc.scene, n = sc.nodes[drag.id] as ShapeNode; if (!n) return;
      const [lx, ly] = local(sc, n, p.wx, p.wy), c = drag.r.c[drag.i], half = Math.hypot(lx - c[0], ly - c[1]);
      let len = 0; for (let k = 1; k < drag.r.c.length; k++) len += Math.hypot(drag.r.c[k][0] - drag.r.c[k - 1][0], drag.r.c[k][1] - drag.r.c[k - 1][1]);
      S().preview({ ...sc, nodes: { ...sc.nodes, [n.id]: withRibbon(n, setWidthAt(drag.r, drag.i, Math.max(0.4, 2 * half), Math.max(len * widthOpts.size, 1), drag.r.w)) } });
    },
    up() { if (drag) { S().commitFrom(drag.base, "Width"); drag = null; } },
    overlay(x, px) {
      const sc = S().doc.scene, n = drag ? (sc.nodes[drag.id] as ShapeNode) : hover ? lineAt(sc, hover) : null; if (!n) return;
      const r = ribbonOf(n), W = worldAff(sc, n, false); x.save(); x.transform(W[0], W[1], W[2], W[3], W[4], W[5]); const k = Math.hypot(W[0], W[1]) || 1;
      if (r) { x.beginPath(); r.c.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.strokeStyle = "#4da3ff"; x.lineWidth = (1.2 * px) / k; x.setLineDash([4 * px / k, 3 * px / k]); x.stroke(); x.setLineDash([]);
        const i = drag ? drag.i : hover ? nearestSample(r, ...(local(sc, n, hover.wx, hover.wy) as [number, number])).i : -1;
        if (i >= 0) { const a = r.c[Math.max(0, i - 1)], b = r.c[Math.min(r.c.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d, h = r.w[i] / 2, c = r.c[i];
          x.beginPath(); x.moveTo(c[0] - nx * h, c[1] - ny * h); x.lineTo(c[0] + nx * h, c[1] + ny * h); x.strokeStyle = "#ffd84d"; x.lineWidth = (1.5 * px) / k; x.stroke();
          for (const s of [-1, 1]) { x.beginPath(); x.arc(c[0] + s * nx * h, c[1] + s * ny * h, (4 * px) / k, 0, Math.PI * 2); x.fillStyle = "#ffd84d"; x.fill(); } } }
      x.restore();
    },
    busy: () => true,
    cancel() { if (drag) S().preview(drag.base); drag = null; },
  };
}
