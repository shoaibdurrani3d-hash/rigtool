// Bones tool (phase C1): every character's skeleton on the canvas. Drag a bone's end = turn it (FK); drag a hand / foot = IK (the
// upper + lower limb reach for it; Alt = turn just that bone). With "Edit joints for this view" on (the view sitting on a drawn slot):
// drag a joint = move it in this view's rest layout, drag a bone's end = its rest angle + length. One undo step per drag.
import { create } from "zustand";
import { affApply, affInv, affMul, worldAff, type Aff } from "../core/geom";
import type { Id, Scene } from "../core/types";
import { boneTip, ikChain, poseBones, restAt, rigOf, setRig, solveIK2, viewSide, SLOTS, type Rig, type Slot } from "../core/rig";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";

export const useBones = create<{ sel: { char: Id; bone: string } | null; restEdit: boolean; set: (p: Partial<{ sel: { char: Id; bone: string } | null; restEdit: boolean }>) => void }>((set) => ({ sel: null, restEdit: false, set: (p) => set(p) }));
const S = () => useApp.getState();
const FLIP: Aff = [-1, 0, 0, 1, 0, 0];
// every bone of a character on the canvas: head, tip (view units)
export function boneLines(sc: Scene, charId: Id): { id: string; h: [number, number]; t: [number, number]; role: string }[] {
  const ch = sc.nodes[charId], r = rigOf(ch); if (!ch || !r) return [];
  const { a, mirror } = viewSide(r.view), M = poseBones(r, a), W = affMul(worldAff(sc, ch), mirror ? FLIP : [1, 0, 0, 1, 0, 0]);
  return r.bones.map((b) => { const m = M.get(b.id)!, tip = boneTip(m, restAt(b, a).len); return { id: b.id, role: b.role, h: affApply(W, m[4], m[5]) as [number, number], t: affApply(W, tip[0], tip[1]) as [number, number] }; });
}
// the pointer in a character's own (unmirrored) space
function local(sc: Scene, charId: Id, p: Ptr): [number, number] {
  const ch = sc.nodes[charId], r = rigOf(ch)!, { mirror } = viewSide(r.view);
  const q = affApply(affInv(worldAff(sc, ch)), p.wx, p.wy); return mirror ? [-q[0], q[1]] : [q[0], q[1]];
}
const chars = (sc: Scene) => Object.values(sc.nodes).filter((n) => rigOf(n) && n.visible).map((n) => n.id);
export function boneTool(): ToolHandler {
  let drag: { base: Scene; char: Id; bone: string; what: "tip" | "head"; ik: boolean } | null = null, hover: string | null = null;
  const hit = (sc: Scene, p: Ptr) => {
    let best: { char: Id; bone: string; what: "tip" | "head" } | null = null, bd = 9 / p.zoom;
    for (const c of chars(sc)) for (const L of boneLines(sc, c)) {
      const dt = Math.hypot(L.t[0] - p.wx, L.t[1] - p.wy), dh = Math.hypot(L.h[0] - p.wx, L.h[1] - p.wy);
      if (dt < bd) { bd = dt; best = { char: c, bone: L.id, what: "tip" }; }
      if (useBones.getState().restEdit && dh < bd) { bd = dh; best = { char: c, bone: L.id, what: "head" }; }
    }
    if (!best) {      // on a bone's line: select it
      for (const c of chars(sc)) for (const L of boneLines(sc, c)) { const vx = L.t[0] - L.h[0], vy = L.t[1] - L.h[1], u = Math.max(0, Math.min(1, ((p.wx - L.h[0]) * vx + (p.wy - L.h[1]) * vy) / Math.max(1e-9, vx * vx + vy * vy))), d = Math.hypot(p.wx - L.h[0] - vx * u, p.wy - L.h[1] - vy * u); if (d < bd) { bd = d; best = { char: c, bone: L.id, what: "tip" }; } }
    }
    return best;
  };
  return {
    down(p) {
      const sc = S().doc.scene, h = hit(sc, p); if (!h) { useBones.getState().set({ sel: null }); return; }
      useBones.getState().set({ sel: { char: h.char, bone: h.bone } }); S().select([h.char]);
      const r = rigOf(sc.nodes[h.char])!, b = r.bones.find((q) => q.id === h.bone)!;
      drag = { base: sc, char: h.char, bone: h.bone, what: h.what, ik: !p.alt && !useBones.getState().restEdit && (b.role === "hand" || b.role === "foot") };
    },
    move(p) {
      if (!drag) { const h = hit(S().doc.scene, p); hover = h ? h.bone : null; return; }
      if (!p.buttons) return;
      const [x, y] = local(drag.base, drag.char, p), d = drag;
      S().preview(setRig(drag.base, drag.char, (r): Rig => {
        const { a } = viewSide(r.view), b = r.bones.find((q) => q.id === d.bone)!;
        if (useBones.getState().restEdit) {      // this view's rest layout
          const sl = SLOTS.find((q) => q === a) as Slot | undefined; if (sl === undefined) return r;
          const cur = restAt(b, a), nr = d.what === "head" ? { ...cur, x, y } : { ...cur, ang: (Math.atan2(y - cur.y, x - cur.x) * 180) / Math.PI, len: Math.max(2, Math.hypot(x - cur.x, y - cur.y)) };
          return { ...r, bones: r.bones.map((q) => (q.id === b.id ? { ...q, rest: { ...q.rest, [sl]: nr } } : q)) };
        }
        if (d.ik) { const c = ikChain(r, d.bone); if (c) return { ...r, pose: solveIK2(r, c[0], c[1], x, y, a) }; }
        const m = poseBones(r, a).get(b.id)!, want = (Math.atan2(y - m[5], x - m[4]) * 180) / Math.PI, now = (Math.atan2(m[1], m[0]) * 180) / Math.PI;
        const pose = { ...r.pose, [b.id]: (r.pose[b.id] ?? 0) + ((((want - now) % 360) + 540) % 360 - 180) };
        if (b.min !== undefined || b.max !== undefined) pose[b.id] = Math.max(b.min ?? -1e9, Math.min(b.max ?? 1e9, pose[b.id]));
        return { ...r, pose };
      }));
    },
    up() { if (drag) { S().commitFrom(drag.base, useBones.getState().restEdit ? "Edit joints" : drag.ik ? "Pose (IK)" : "Pose"); drag = null; } },
    overlay(x, px) {
      const sc = S().doc.scene, sel = useBones.getState().sel;
      for (const c of chars(sc)) for (const L of boneLines(sc, c)) {
        const on = sel?.char === c && sel.bone === L.id, hv = hover === L.id, w = 5 * px;
        x.strokeStyle = on ? "#ffcc33" : hv ? "#9fd0ff" : "rgba(80,170,255,0.85)"; x.lineWidth = (on ? 3 : 2) * px;
        const vx = L.t[0] - L.h[0], vy = L.t[1] - L.h[1], l = Math.hypot(vx, vy) || 1, nx = (-vy / l) * w, ny = (vx / l) * w;      // a bone: a thin diamond head -> tip
        x.beginPath(); x.moveTo(L.h[0], L.h[1]); x.lineTo(L.h[0] + vx * 0.2 + nx, L.h[1] + vy * 0.2 + ny); x.lineTo(L.t[0], L.t[1]); x.lineTo(L.h[0] + vx * 0.2 - nx, L.h[1] + vy * 0.2 - ny); x.closePath(); x.stroke();
        x.fillStyle = L.role === "hand" || L.role === "foot" ? "#ff8a3d" : "#4da3ff"; x.beginPath(); x.arc(L.t[0], L.t[1], 3.5 * px, 0, Math.PI * 2); x.fill();
        if (useBones.getState().restEdit) { x.fillStyle = "#ffffff"; x.beginPath(); x.arc(L.h[0], L.h[1], 3 * px, 0, Math.PI * 2); x.fill(); }
      }
    },
    busy: () => !!drag,
    cancel() { if (drag) { S().preview(drag.base); drag = null; } },
  };
}
