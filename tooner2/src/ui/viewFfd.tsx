// Views studio ✥ Reshape (owner 2026-12-07: "add the FFD to the view studio so I can easily make shapes move and reshape them"): a lattice
// over the chosen part (or the whole character) as it is drawn in this view. Drag a point (the points round it follow with the Soft
// falloff), drag inside the box = move the whole part, Alt-drag = turn / Ctrl-drag = scale the selected points, Shift + drag a box = select
// several; the FFD shape presets (Basic, Edges, Inner, Curve, Taper, Bend) bend it in one click. The new outline is kept in THIS view only
// (the same points: it still morphs to the neighbour views). The lattice stays bent while you work; R / ↺ = a fresh lattice.
import { create } from "zustand";
import type { Id, Scene } from "../core/types";
import { cageField } from "../core/ffd";
import { FFD_SHAPE_TABS, FFD_SHAPES_ALL, shapePts } from "../core/ffdShapes";
import { partsOf, reshapeShapes, shapesBox, shapesOf } from "../core/charViews";
import { rigOf, nearestSlot, viewSide, VIEW_NAMES } from "../core/rig";
import { useApp } from "./store";
import { useStudio } from "./viewStudio";
import { useCreate } from "./createState";
import { subtree } from "../core/doc";
import type { Ptr, ToolHandler } from "./tools";

type St = { n: number; soft: number; pick: string; amount: number; sel: number[] };
export const useVffd = create<St & { set: (p: Partial<St>) => void }>((set) => ({ n: 4, soft: 35, pick: "", amount: 1, sel: [], set: (p) => { set(p); repaint(); } }));
const S = () => useApp.getState(), V = () => useVffd.getState();
const repaint = () => (window as unknown as { __t2overlay?: () => void }).__t2overlay?.();
type Box = { x0: number; y0: number; x1: number; y1: number };
interface Sess { key: string; ids: Id[]; base: Scene; last: Scene; B: Box; n: number; pts: number[] }
let sess: Sess | null = null, live: Sess | null = null;      // live = the lattice being dragged (the document is a preview meanwhile)

// the shapes it bends: the chosen part's, or every part's (visible ones)
function targetIds(sc: Scene): { ids: Id[]; key: string; name: string } | null {
  const cr = useCreate.getState();
  if (cr.on && cr.draft && sc.nodes[cr.draft]) {      // K2b: the editor's Create step - the selected shapes, else the picked part's
    const sel = S().selection.filter((q) => sc.nodes[q]), from = sel.length ? sel : cr.active ? [cr.active] : [];
    const ids = [...new Set(from.flatMap((q) => subtree(sc, q, [])))].filter((q) => sc.nodes[q]?.kind === "shape" && sc.nodes[q].visible);
    return ids.length ? { ids, key: `create|${from.join(",")}|${V().n}`, name: sel.length ? "the selection" : sc.nodes[cr.active!]?.name ?? "" } : null;
  }
  const st = useStudio.getState(); if (!st.on || !st.char || !sc.nodes[st.char]) return null;
  const parts = st.part ? [st.part] : partsOf(sc, st.char), ids = parts.flatMap((p) => shapesOf(sc, p).filter((n) => n.visible).map((n) => n.id));
  const r = rigOf(sc.nodes[st.char]), slot = nearestSlot(viewSide(r?.view ?? 0).a);
  return ids.length ? { ids, key: `${st.char}|${st.part ?? "*"}|${r?.view ?? 0}|${V().n}`, name: `${st.part ? sc.nodes[st.part]?.name : "whole character"} · ${VIEW_NAMES[slot]}` } : null;
}
// the lattice now: kept while the document is what it left (else a fresh one round the shapes as they are)
function session(): Sess | null {
  if (live) return live;
  const sc = S().doc.scene, t = targetIds(sc); if (!t) { sess = null; return null; }
  if (sess && sess.key === t.key && (sc === sess.last || sc === sess.base)) return sess;
  const b = shapesBox(sc, t.ids); if (!b) { sess = null; return null; }
  const px = (b.x1 - b.x0) * 0.04, py = (b.y1 - b.y0) * 0.04, n = V().n;
  if (sess?.key !== t.key) V().set({ sel: [] });
  sess = { key: t.key, ids: t.ids, base: sc, last: sc, B: { x0: b.x0 - px, y0: b.y0 - py, x1: b.x1 + px, y1: b.y1 + py }, n, pts: new Array(n * n * 2).fill(0) };
  return sess;
}
const at = (q: Sess, k: number, pts = q.pts): [number, number] => { const i = k % q.n, j = Math.floor(k / q.n), w = q.B.x1 - q.B.x0, h = q.B.y1 - q.B.y0; return [q.B.x0 + (i / (q.n - 1) + pts[k * 2]) * w, q.B.y0 + (j / (q.n - 1) + pts[k * 2 + 1]) * h]; };
const bent = (q: Sess, pts: number[]): Scene => reshapeShapes(q.base, q.ids, q.B, (u, v) => cageField(pts, q.n, q.n, "smooth", u, v), useCreate.getState().on);      // Create: the fills bend with the shapes
// the Soft falloff: 1 on the selected points, smoothly down to 0 at the radius (% of the box)
function weights(q: Sess, sel: number[]): number[] {
  const out = new Array(q.n * q.n).fill(0), on = new Set(sel), w = q.B.x1 - q.B.x0, h = q.B.y1 - q.B.y0, R = (V().soft / 100) * Math.max(w, h);
  for (let k = 0; k < out.length; k++) {
    if (on.has(k)) { out[k] = 1; continue; } if (R <= 0) continue;
    const i = k % q.n, j = Math.floor(k / q.n); let d = Infinity;
    for (const s of sel) d = Math.min(d, Math.hypot(((i - (s % q.n)) / (q.n - 1)) * w, ((j - Math.floor(s / q.n)) / (q.n - 1)) * h));
    const t = Math.max(0, 1 - d / R); out[k] = t * t * (3 - 2 * t);
  }
  return out;
}
// write the lattice into the drawing (one undo step)
function commit(pts: number[], label: string) {
  const q = session(); if (!q) { S().say(useCreate.getState().on ? "FFD: select shapes (or pick a part with a drawing)" : "Reshape: pick a part in the Character views bar"); return; }
  const before = S().doc.scene; q.pts = pts; S().setScene(bent(q, pts), label);
  if (S().doc.scene !== before) q.last = S().doc.scene;
}
export const vffdOps = {
  preset(id: string) { const q = session(); if (!q) return; const sh = FFD_SHAPES_ALL.find((x) => x.id === id); if (!sh) return; const add = shapePts(sh, q.n, q.n, V().amount); commit(q.pts.map((v, k) => v + add[k]), "Reshape: " + sh.name); S().say(`${sh.name}${useCreate.getState().on ? "" : " - only in this view"} (Ctrl+Z = undo; ↺ = a fresh lattice)`); },
  fresh() { sess = null; V().set({ sel: [] }); session(); repaint(); S().say("Reshape: a fresh lattice round the shape as it is now"); },
  grid(n: number) { V().set({ n, sel: [] }); sess = null; repaint(); },
};

export function viewFfdTool(): ToolHandler {
  let drag: null | { kind: "pts"; q: Sess; before: Scene; pts0: number[]; p0: Ptr; sel: number[]; w: number[]; mode: "move" | "rotate" | "scale"; c: [number, number] } | { kind: "box"; p0: Ptr; p1: Ptr } = null;
  const pick = (q: Sess, p: Ptr) => { let best = -1, bd = 9 / p.zoom; for (let k = 0; k < q.n * q.n; k++) { const a = at(q, k), d = Math.hypot(a[0] - p.wx, a[1] - p.wy); if (d < bd) { bd = d; best = k; } } return best; };
  const inside = (q: Sess, p: Ptr) => { const c = Array.from({ length: q.n * q.n }, (_, k) => at(q, k)); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of c) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return p.wx > x0 && p.wx < x1 && p.wy > y0 && p.wy < y1; };
  return {
    down(p) {
      const q = session(); if (!q) { S().say("Reshape: pick a part in the Character views bar (or All)"); return; }
      const k = pick(q, p); let sel = V().sel;
      if (k >= 0) { if (p.shift) { sel = sel.includes(k) ? sel.filter((s) => s !== k) : [...sel, k]; V().set({ sel }); return; } if (!sel.includes(k)) { sel = [k]; V().set({ sel }); } }
      else if (!p.shift && inside(q, p)) sel = Array.from({ length: q.n * q.n }, (_, i) => i);      // inside: the whole part moves
      else { drag = { kind: "box", p0: p, p1: p }; return; }
      const all = sel.length === q.n * q.n, w = all ? new Array(q.n * q.n).fill(1) : weights(q, sel);
      let cx = 0, cy = 0; for (const s of sel) { const a = at(q, s); cx += a[0] / sel.length; cy += a[1] / sel.length; }
      live = q; drag = { kind: "pts", q, before: S().doc.scene, pts0: [...q.pts], p0: p, sel, w, mode: p.alt ? "rotate" : p.ctrl ? "scale" : "move", c: [cx, cy] };
    },
    move(p) {
      if (!drag || !p.buttons) { repaint(); return; }
      if (drag.kind === "box") { drag.p1 = p; repaint(); return; }
      const d = drag, q = d.q, W = q.B.x1 - q.B.x0, H = q.B.y1 - q.B.y0, [cx, cy] = d.c, pts = [...d.pts0];
      const A = [d.p0.wx - cx, d.p0.wy - cy], Bv = [p.wx - cx, p.wy - cy], ang = Math.atan2(Bv[1], Bv[0]) - Math.atan2(A[1], A[0]), f = Math.hypot(Bv[0], Bv[1]) / Math.max(1e-6, Math.hypot(A[0], A[1]));
      for (let k = 0; k < q.n * q.n; k++) {
        const wt = d.w[k]; if (wt <= 0) continue; const [x, y] = at(q, k, d.pts0); let nx = x, ny = y;
        if (d.mode === "move") { nx = x + (p.wx - d.p0.wx) * wt; ny = y + (p.wy - d.p0.wy) * wt; }
        else if (d.mode === "rotate") { const t = ang * wt, c = Math.cos(t), s = Math.sin(t); nx = cx + (x - cx) * c - (y - cy) * s; ny = cy + (x - cx) * s + (y - cy) * c; }
        else { const kk = 1 + (f - 1) * wt; nx = cx + (x - cx) * kk; ny = cy + (y - cy) * kk; }
        pts[k * 2] += (nx - x) / W; pts[k * 2 + 1] += (ny - y) / H;
      }
      q.pts = pts; S().preview(bent(q, pts));
    },
    up(p) {
      const d = drag; drag = null; live = null; if (!d) return;
      if (d.kind === "pts") { S().commitFrom(d.before, "Reshape (this view)"); if (S().doc.scene !== d.before) d.q.last = S().doc.scene; else d.q.pts = d.pts0; repaint(); return; }
      const q = session(); if (!q) return;
      if (Math.hypot(p.wx - d.p0.wx, p.wy - d.p0.wy) * p.zoom < 3) { if (!p.shift) V().set({ sel: [] }); return; }
      const x0 = Math.min(d.p0.wx, p.wx), x1 = Math.max(d.p0.wx, p.wx), y0 = Math.min(d.p0.wy, p.wy), y1 = Math.max(d.p0.wy, p.wy), got: number[] = [];
      for (let k = 0; k < q.n * q.n; k++) { const a = at(q, k); if (a[0] >= x0 && a[0] <= x1 && a[1] >= y0 && a[1] <= y1) got.push(k); }
      V().set({ sel: p.shift ? [...new Set([...V().sel, ...got])] : got });
    },
    key(e) {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "a") { const q = session(); if (q) V().set({ sel: Array.from({ length: q.n * q.n }, (_, i) => i) }); return true; }
      if (e.ctrlKey || e.metaKey) return false;
      if (k === "escape") { if (drag?.kind === "pts") { S().preview(drag.before); drag.q.pts = drag.pts0; } drag = null; live = null; V().set({ sel: [] }); return true; }
      if (k === "r") { vffdOps.fresh(); return true; }
      if (k.startsWith("arrow") && V().sel.length) { const q = session(); if (!q) return true; const st = (e.shiftKey ? 10 : 1) / S().view.zoom, dx = k === "arrowleft" ? -st : k === "arrowright" ? st : 0, dy = k === "arrowup" ? -st : k === "arrowdown" ? st : 0, w = weights(q, V().sel), W = q.B.x1 - q.B.x0, H = q.B.y1 - q.B.y0;
        commit(q.pts.map((v, i) => v + (i % 2 ? dy / H : dx / W) * w[i >> 1]), "Reshape nudge"); return true; }
      return false;
    },
    overlay(x, px) {
      const q = session(); if (!q) return; const t = targetIds(S().doc.scene), on = new Set(V().sel), w = V().sel.length ? weights(q, V().sel) : null;
      x.save(); x.lineWidth = px; x.strokeStyle = "rgba(255,190,90,0.9)";
      for (let j = 0; j < q.n; j++) { x.beginPath(); for (let i = 0; i < q.n; i++) { const a = at(q, j * q.n + i); if (i) x.lineTo(a[0], a[1]); else x.moveTo(a[0], a[1]); } x.stroke(); }
      for (let i = 0; i < q.n; i++) { x.beginPath(); for (let j = 0; j < q.n; j++) { const a = at(q, j * q.n + i); if (j) x.lineTo(a[0], a[1]); else x.moveTo(a[0], a[1]); } x.stroke(); }
      const sz = 7 * px;
      for (let k = 0; k < q.n * q.n; k++) { const a = at(q, k), f = w ? w[k] : 0; x.fillStyle = on.has(k) ? "#ff4d64" : f > 0 ? `rgba(255,${Math.round(210 - 110 * f)},${Math.round(130 - 70 * f)},1)` : "#ffffff"; x.strokeStyle = on.has(k) ? "#8a1020" : "#4b515c"; x.fillRect(a[0] - sz / 2, a[1] - sz / 2, sz, sz); x.strokeRect(a[0] - sz / 2, a[1] - sz / 2, sz, sz); }
      if (drag?.kind === "box") { const a = drag.p0, b = drag.p1; x.setLineDash([5 * px, 4 * px]); x.strokeStyle = "#ffffff"; x.strokeRect(a.wx, a.wy, b.wx - a.wx, b.wy - a.wy); x.setLineDash([]); }
      const a0 = at(q, 0); x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#ffd27a"; x.fillText(`✥ Reshape · ${t?.name ?? ""}`, a0[0], a0[1] - 10 * px); x.restore();
    },
    busy: () => true,      // the lattice is always drawn
    cancel() { if (drag?.kind === "pts") { S().preview(drag.before); drag.q.pts = drag.pts0; } drag = null; live = null; },
  };
}

// the options row in the Character views bar while ✥ Reshape is on
export function VffdPanel() {
  const v = useVffd();
  return <div className="vffd">
    <label className="studio-num" title="Lattice points across and down">Grid <select className="vffd-grid" value={v.n} onChange={(e) => vffdOps.grid(+e.target.value)}>{[3, 4, 5, 6, 8].map((n) => <option key={n} value={n}>{n} × {n}</option>)}</select></label>
    <label className="studio-num" title="How far round the dragged point the shape follows (% of the box)">Soft <input type="range" className="vffd-soft" min={0} max={100} step={1} value={v.soft} onChange={(e) => v.set({ soft: +e.target.value })} /><b className="vffd-val">{v.soft}%</b></label>
    <button className="mini vffd-fresh" onClick={vffdOps.fresh} title="A fresh lattice round the shape as it is now (R)">↺ Fresh lattice</button>
    <span className="studio-sep" />
    <label className="studio-num" title="FFD shape presets: pick one, then Apply (again = stronger)">Shape <select className="vffd-pick" value={v.pick || FFD_SHAPES_ALL[0].id} onChange={(e) => v.set({ pick: e.target.value })}>{FFD_SHAPE_TABS.map(([n, l]) => <optgroup key={n} label={n}>{l.map((sh) => <option key={sh.id} value={sh.id}>{sh.name}</option>)}</optgroup>)}</select></label>
    <button className="mini vffd-apply" onClick={() => vffdOps.preset(v.pick || FFD_SHAPES_ALL[0].id)} title="Bend the part with this shape (only in this view)">Apply</button>
    <label className="studio-num" title="How strong a shape preset is (negative = the other way)">Amount <input type="range" className="vffd-amount" min={-2} max={2} step={0.05} value={v.amount} onChange={(e) => v.set({ amount: +e.target.value })} /><b className="vffd-val">{v.amount.toFixed(2)}</b></label>
    <span className="dim vffd-hint">drag a point · inside = move it all · Alt turn · Ctrl scale · Shift box select · arrows nudge</span>
  </div>;
}
