// Attach tool (A, B1): put art on a bone without it jumping. Drag a part (or any loose object) onto a bone: the bone lights up, let go =
// attached. Or click the part, then click the bone. Hover a part = its bone is shown. Loose objects are pulled into the character.
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";
import { boneLines } from "./boneTool";
import { hitTest } from "./hit";
import { charOf, partOf, rigOf } from "../core/rig";
import { attachTo } from "../core/charImport";
import { geomBox, worldAff, affApply } from "../core/geom";
import type { Id, Scene } from "../core/types";

const S = () => useApp.getState();
type BoneHit = { char: Id; bone: string; name: string; h: [number, number]; t: [number, number] };
function segD(px: number, py: number, h: [number, number], t: [number, number]) {
  const vx = t[0] - h[0], vy = t[1] - h[1], L2 = vx * vx + vy * vy || 1e-9, u = Math.max(0, Math.min(1, ((px - h[0]) * vx + (py - h[1]) * vy) / L2));
  return Math.hypot(px - h[0] - vx * u, py - h[1] - vy * u);
}
const allChars = (sc: Scene) => Object.values(sc.nodes).filter((n) => rigOf(n) && n.visible).map((n) => n.id);
// the bone under the pointer (any visible character), within 10 screen px
export function boneAt(sc: Scene, x: number, y: number, zoom: number, only?: Id): BoneHit | null {
  let best: BoneHit | null = null, bd = 10 / zoom;
  for (const c of only ? [only] : allChars(sc)) for (const L of boneLines(sc, c)) { const d = segD(x, y, L.h, L.t); if (d < bd) { bd = d; best = { char: c, bone: L.id, name: L.name, h: L.h, t: L.t }; } }
  return best;
}
// what a click picks: a character's part (its direct child), else the top-level object
function pickAt(sc: Scene, x: number, y: number): Id | null {
  const hit = hitTest(sc, x, y, 2); if (!hit) return null;
  const pt = partOf(sc, hit); if (pt) return pt.id;
  if (charOf(sc, hit)) return null;
  let n = sc.nodes[hit]; while (n?.parent && sc.nodes[n.parent]) n = sc.nodes[n.parent]; return n?.id ?? null;
}
const centre = (sc: Scene, id: Id): [number, number] => {
  const n = sc.nodes[id]; if (!n) return [0, 0];
  if (n.kind === "shape") { const b = geomBox(n.geom); return affApply(worldAff(sc, n), (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2) as [number, number]; }
  const W = worldAff(sc, n); return [W[4], W[5]];
};
const boneOfPart = (sc: Scene, id: Id): { char: Id; bone: string } | null => { const ch = charOf(sc, sc.nodes[id]?.parent ?? undefined), r = rigOf(ch ?? undefined), p = r?.parts.find((q) => q.node === id); return ch && p ? { char: ch.id, bone: p.bone } : null; };

export function attachTool(): ToolHandler {
  let picked: Id | null = null, drag: { id: Id; x: number; y: number; moved: boolean } | null = null, hover: BoneHit | null = null, hoverPart: Id | null = null, at: [number, number] = [0, 0];
  const attach = (id: Id, b: BoneHit) => {
    const sc = S().doc.scene, name = sc.nodes[id]?.name ?? "it", from = charOf(sc, id)?.id === b.char ? "" : " (pulled into the character)";
    S().setScene(attachTo(sc, b.char, id, b.bone), "Attach to " + b.name); S().select([id]);
    S().say(`"${name}" is on ${b.name}${from} - it stays where it is and follows that bone`);
  };
  return {
    down(p: Ptr) {
      const sc = S().doc.scene, b = boneAt(sc, p.wx, p.wy, p.zoom);
      if (picked && b) { attach(picked, b); picked = null; return; }
      const id = pickAt(sc, p.wx, p.wy);
      if (!id) { picked = null; S().say("Attach: drag a part (or any object) onto a bone, or click it and then click the bone"); return; }
      drag = { id, x: p.wx, y: p.wy, moved: false };
    },
    move(p: Ptr) {
      const sc = S().doc.scene; at = [p.wx, p.wy];
      if (drag && p.buttons) { if (Math.hypot(p.wx - drag.x, p.wy - drag.y) * p.zoom > 4) drag.moved = true; hover = boneAt(sc, p.wx, p.wy, p.zoom); return; }
      hover = boneAt(sc, p.wx, p.wy, p.zoom); hoverPart = hover ? null : pickAt(sc, p.wx, p.wy);
    },
    up() {
      if (!drag) return; const d = drag; drag = null;
      if (d.moved) { if (hover) attach(d.id, hover); else S().say("Let go ON a bone (it lights up) to attach"); return; }
      picked = d.id; S().select([d.id]); S().say(`"${S().doc.scene.nodes[d.id]?.name}" picked - now click the bone it should follow`);
    },
    overlay(x, px) {
      const sc = S().doc.scene, cur = hoverPart ? boneOfPart(sc, hoverPart) : null;
      for (const c of allChars(sc)) for (const L of boneLines(sc, c)) {
        const on = hover?.char === c && hover.bone === L.id, mine = cur?.char === c && cur.bone === L.id;
        x.beginPath(); x.moveTo(L.h[0], L.h[1]); x.lineTo(L.t[0], L.t[1]); x.strokeStyle = on ? "#ffffff" : mine ? "#5fd36f" : L.side === "R" ? "#ff7a45" : L.side === "L" ? "#3d9bff" : "#ffd23f";
        x.lineWidth = (on || mine ? 6 : 3) * px; x.stroke();
      }
      const src = drag?.moved ? drag.id : picked;
      if (src) { const c = centre(sc, src); x.setLineDash([6 * px, 4 * px]); x.strokeStyle = "#5fd36f"; x.lineWidth = 2 * px; x.beginPath(); x.moveTo(c[0], c[1]); x.lineTo(at[0], at[1]); x.stroke(); x.setLineDash([]); }
      const label = hover ? hover.name : cur ? `${sc.nodes[hoverPart!]?.name} → ${rigOf(sc.nodes[cur.char])?.bones.find((q) => q.id === cur.bone)?.name}` : null;
      if (label) { x.font = `bold ${12 * px}px system-ui, sans-serif`; const w = x.measureText(label).width; x.fillStyle = "rgba(20,24,32,0.85)"; x.fillRect(at[0] + 12 * px, at[1] + 10 * px, w + 10 * px, 18 * px); x.fillStyle = "#fff"; x.fillText(label, at[0] + 17 * px, at[1] + 23 * px); }
    },
    busy: () => true,
    cancel() { drag = null; picked = null; hover = null; },
  };
}
