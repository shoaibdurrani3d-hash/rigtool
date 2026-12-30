// 🧩 The handles of a picked part of a character (Select tool, Character and Animate): drag the part = move, the round handle beyond its end =
// turn, the squares = scale; hold E = only this part, else what hangs on it comes along (Cartoon Animator: Constraints off). In Animate
// every one of them is a key at the playhead (core/rigEdit.ts -> core/partOps.ts); in Character mode with "Setup" it is how the part is built.
import { create } from "zustand";
import type { Id, Scene } from "../core/types";
import { affApply, geomBox, worldAff } from "../core/geom";
import { rigOf } from "../core/rig";
import { jointOf, partMode, truePart } from "../core/partOps";
import { useApp } from "./store";
import { roundJoint } from "./transformKeys";

const S = () => useApp.getState();
const load = () => { try { return localStorage.getItem("t2.partWhole") !== "0"; } catch { return true; } };
/** whole = what hangs on a part follows it */
export const usePartUI = create<{ whole: boolean; busy: boolean }>(() => ({ whole: load(), busy: false }));
const sync = (e = false) => { partMode.whole = usePartUI.getState().whole && !e; }; sync();
export const setWhole = (v: boolean) => { usePartUI.setState({ whole: v }); sync(); try { localStorage.setItem("t2.partWhole", v ? "1" : "0"); } catch { /* fine */ } };
if (typeof window !== "undefined") { const f = (on: boolean) => (e: KeyboardEvent) => { const t = e.target as HTMLElement | null; if (e.key.toLowerCase() !== "e" || (on && (e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(t?.tagName ?? "")))) return; sync(on); }; window.addEventListener("keydown", f(true), true); window.addEventListener("keyup", f(false), true); window.addEventListener("blur", () => sync()); }
/** the one part that is picked (a shape inside it counts), or null: shown = the part on the canvas, part = the one a change goes to (core/partOps.ts truePart) */
export function pickedPart(s: Scene = S().doc.scene, sel: Id[] = S().selection): { char: Id; part: Id; shown: Id } | null {
  if (sel.length !== 1) return null; for (let n = s.nodes[sel[0]]; n?.parent; n = s.nodes[n.parent]) { const r = rigOf(s.nodes[n.parent]); if (r) return r.parts.some((p) => p.node === n.id) ? { char: n.parent, part: truePart(s, n.parent, n.id, r), shown: n.id } : null; } return null;
}
export const partBox = (s: Scene, id: Id): [number, number, number, number] | null => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const walk = (q: Id) => { const n = s.nodes[q]; if (!n || !n.visible) return; if (n.kind === "group") { n.children.forEach(walk); return; } if (n.kind !== "shape" || !n.geom) return; const m = worldAff(s, n), b = geomBox(n.geom); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const p = affApply(m, x, y); x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } }; walk(id); return x1 > x0 ? [x0, y0, x1, y1] : null; };
const active = () => { const s = S(); return s.tool === "select" && !s.playing && (s.mode === "character" || s.mode === "animate") ? pickedPart() : null; };
function spots(s: Scene, part: Id, zoom: number) { const j = jointOf(s, part), b = partBox(s, part); if (!j || !b) return null; const pad = 8 / zoom, B = [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad] as const; let far = j.len; for (const [x, y] of [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]]) far = Math.max(far, (x - j.x) * j.dx + (y - j.y) * j.dy); const L = far + 26 / zoom; return { j, rot: [j.x + j.dx * L, j.y + j.dy * L] as const, sc: [[B[0], B[1]], [B[2], B[1]], [B[0], B[3]], [B[2], B[3]]] as const }; }
let drag: { base: Scene; part: Id; kind: "rot" | "scale"; jx: number; jy: number; a0: number; r0: number; moved: boolean } | null = null;
export const partHandles = {
  down(x: number, y: number, zoom: number): boolean {
    const p = active(), s = S().doc.scene, q = p ? spots(s, p.shown, zoom) : null; if (!p || !q) return false; const near = (a: readonly [number, number] | readonly number[], r: number) => Math.hypot(a[0] - x, a[1] - y) < r / zoom, kind = near(q.rot, 11) ? "rot" : q.sc.some((c) => near(c, 9)) ? "scale" : null; if (!kind) return false;
    drag = { base: s, part: p.shown, kind, jx: q.j.x, jy: q.j.y, a0: Math.atan2(y - q.j.y, x - q.j.x), r0: Math.hypot(x - q.j.x, y - q.j.y) || 1, moved: false }; usePartUI.setState({ busy: true }); return true;
  },
  /** the press is inside the picked part's box, and nothing smaller (another part) is under it */
  inside(x: number, y: number, hit: Id | null): boolean {
    const p = active(), s = S().doc.scene, b = p ? partBox(s, p.shown) : null; if (!p || !b || x < b[0] || x > b[2] || y < b[1] || y > b[3]) return false;
    const h = hit ? pickedPart(s, [hit]) : null; if (!h) return !hit; if (h.shown === p.shown) return true; const o = partBox(s, h.shown); return h.char === p.char && !!o && (o[2] - o[0]) * (o[3] - o[1]) > (b[2] - b[0]) * (b[3] - b[1]);
  },
  move(x: number, y: number, shift: boolean) {
    const d = drag; if (!d) return; d.moved = true; let deg = ((Math.atan2(y - d.jy, x - d.jx) - d.a0) * 180) / Math.PI; deg = ((deg % 360) + 540) % 360 - 180; if (shift) deg = Math.round(deg / 15) * 15; const k = Math.max(0.05, Math.hypot(x - d.jx, y - d.jy) / d.r0);
    const n = d.kind === "rot" ? roundJoint(d.base, d.base, d.part, deg, 1, 1) : roundJoint(d.base, d.base, d.part, 0, k, k); if (n) S().preview(n);
  },
  up() { const d = drag; drag = null; usePartUI.setState({ busy: false }); if (d?.moved) S().commitFrom(d.base, d.kind === "rot" ? "Turn the part" : "Scale the part"); },
  draw(c: CanvasRenderingContext2D, px: number) {
    const p = active(), q = p ? spots(S().doc.scene, p.shown, 1 / px) : null; if (!q) return; c.save(); c.lineWidth = 1.6 * px; c.strokeStyle = "#ffd63c"; c.fillStyle = "#1b1b20"; c.beginPath(); c.moveTo(q.j.x, q.j.y); c.lineTo(q.rot[0], q.rot[1]); c.setLineDash([4 * px, 3 * px]); c.stroke(); c.setLineDash([]);
    c.beginPath(); c.arc(q.j.x, q.j.y, 4 * px, 0, 7); c.fillStyle = "#ffd63c"; c.fill(); c.fillStyle = "#1b1b20"; c.beginPath(); c.arc(q.rot[0], q.rot[1], 7 * px, 0, 7); c.fill(); c.stroke(); c.beginPath(); c.arc(q.rot[0], q.rot[1], 3.2 * px, 0.6, 5.4); c.stroke(); for (const [x, y] of q.sc) { c.fillRect(x - 4.5 * px, y - 4.5 * px, 9 * px, 9 * px); c.strokeRect(x - 4.5 * px, y - 4.5 * px, 9 * px, 9 * px); } c.restore();
  },
};
