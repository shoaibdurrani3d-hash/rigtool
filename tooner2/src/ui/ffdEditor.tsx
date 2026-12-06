// V6 FFD Editor (Animate mode > ▦ FFD; Cartoon Animator's FFD Editor): the lattice round the selected object on the canvas. Click a point,
// Shift / Ctrl + click or drag a box for several; drag = Move / Rotate / Scale them (W / E / T) - the points round them follow with a smooth
// FALLOFF (Soft selection radius + curve: the shape bends in one smooth curve instead of a stretched spot). Every edit is a key at the
// playhead. M = mirror edit (the left / right twin moves too), R = reset, A = average, B = show bones, 1..6 = the preset tabs, arrows nudge.
// The left panel: layers (additive, intensity, solo), lattice size / mode / softness / in-betweens, the edit buttons (mirror, flip, align,
// average, align to root, intensity - / +, reset, set key), the keys with their curves, the preset tabs + motion clips + Mine, Spring.
import { create } from "zustand";
import { useState } from "react";
import type { Id, Scene } from "../core/types";
import type { Modifier } from "../core/mods";
import { affApply, affInv, worldAff, type Aff } from "../core/geom";
import { bonesOf, ffdBox, ffdLayersOf } from "../core/deform";
import { cageRest, FFD_CURVES, FFD_MAX, FFD_MIN, layerOf, layerPts, parseKeys, resample, subdivide, type FfdCurve, type FfdKey, type FfdMode } from "../core/ffd";
import { addFfdLayer, applyClip, restBox, setFfdKeys, setFfdP, writeFfdKey } from "../core/ffdScene";
import { CLIP_CATS, CLIPS } from "../core/ffdLib";
import { FFD_SHAPE_TABS, shapePts } from "../core/ffdShapes";
import { SPRING_PRESETS } from "../core/freeBones";
import { rootOf } from "../core/anim";
import { hitTest } from "./hit";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";
import { Section } from "./Section";
import { KeyBtn } from "./Panels";
import { drawBones } from "./boneEditor";

type Curve = "smooth" | "linear" | "sharp" | "sphere";
type Rts = "move" | "rotate" | "scale";
interface FfdEd { layer: string | null; sel: number[]; fall: number; curve: Curve; rts: Rts; mirror: boolean; additive: boolean; tab: number; showBones: boolean; set: (p: Partial<FfdEd>) => void }
export const useFfdEd = create<FfdEd>((set) => ({ layer: null, sel: [], fall: 30, curve: "smooth", rts: "move", mirror: false, additive: false, tab: 0, showBones: true, set: (p) => { set(p); repaint(); } }));
const S = () => useApp.getState(), E = () => useFfdEd.getState();
export const repaint = () => (window as unknown as { __t2overlay?: () => void }).__t2overlay?.();
const MODK = "mod:";

// ---------------- the target, its layer, the lattice now ----------------
export const ffdTargetOf = (sc: Scene): Id | null => { const id = S().selection[0]; return id && sc.nodes[id] ? id : null; };
export function activeLayer(sc: Scene, target: Id | null): Modifier | null {
  if (!target) return null; const L = (sc.mods ?? []).filter((m) => m.type === "ffd" && m.targets[0] === target);
  return L.find((m) => m.id === E().layer) ?? L[L.length - 1] ?? null;
}
// a layer to edit: the chosen one, or a new "FFD 1" on the target
function ensureLayer(sc: Scene, target: Id): { scene: Scene; id: string } {
  const m = activeLayer(sc, target); if (m) return { scene: sc, id: m.id };
  const n = (sc.mods ?? []).filter((q) => q.type === "ffd" && q.targets[0] === target).length + 1, r = addFfdLayer(sc, target, "FFD " + n, {}); E().set({ layer: r.id }); return r;
}
interface Lat { m: Modifier | null; nx: number; ny: number; B: { x0: number; y0: number; x1: number; y1: number }; w: number; h: number; W: Aff; Wi: Aff; pts: number[]; P: (k: number, pts?: number[]) => [number, number] }
function lattice(sc: Scene, target: Id): Lat {
  const m = activeLayer(sc, target), L = layerOf(m?.p ?? { nx: 5, ny: 5 }), B = m ? ffdBox(sc, target, [m]) : restBox(sc, target), w = B.x1 - B.x0 || 1, h = B.y1 - B.y0 || 1;
  const W = worldAff(sc, sc.nodes[target]), pts = m ? layerPts(L, S().frame, 1, w / h) : new Array(L.nx * L.ny * 2).fill(0);
  const P = (k: number, q = pts): [number, number] => { const i = k % L.nx, j = Math.floor(k / L.nx); return affApply(W, B.x0 + (i / (L.nx - 1) + (q[k * 2] ?? 0)) * w, B.y0 + (j / (L.ny - 1) + (q[k * 2 + 1] ?? 0)) * h); };
  return { m, nx: L.nx, ny: L.ny, B, w, h, W, Wi: affInv(W), pts, P };
}
// the falloff weight of every point from the selection (1 on it; 0 beyond the radius); dist in the real shape (box %)
const shape = (c: Curve, t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : c === "linear" ? t : c === "sharp" ? t * t * t : c === "sphere" ? Math.sqrt(1 - (1 - t) * (1 - t)) : t * t * (3 - 2 * t));
export function falloff(nx: number, ny: number, w: number, h: number, sel: number[], radius: number, c: Curve): number[] {
  const out = new Array(nx * ny).fill(0), R = (radius / 100) * Math.max(w, h), on = new Set(sel); if (!sel.length) return out;
  for (let k = 0; k < nx * ny; k++) {
    if (on.has(k)) { out[k] = 1; continue; } if (R <= 0) continue;
    const i = k % nx, j = Math.floor(k / nx); let d = Infinity;
    for (const q of sel) { const a = q % nx, b = Math.floor(q / nx); d = Math.min(d, Math.hypot(((i - a) / (nx - 1)) * w, ((j - b) / (ny - 1)) * h)); }
    out[k] = shape(c, 1 - d / R);
  }
  return out;
}
const twin = (k: number, nx: number) => { const i = k % nx, j = Math.floor(k / nx); return j * nx + (nx - 1 - i); };
// apply an edit to the lattice moves: f(point in real box units, weight, mirrored) -> new point; with Mirror the twins get the mirrored edit
function editPts(L: { nx: number; ny: number; w: number; h: number }, base: number[], sel: number[], f: (x: number, y: number, wt: number, mir: boolean) => [number, number]): number[] {
  const { nx, ny, w, h } = L, e = E(), wt = falloff(nx, ny, w, h, sel, e.fall, e.curve), wm = e.mirror ? falloff(nx, ny, w, h, sel.map((k) => twin(k, nx)), e.fall, e.curve) : null, out = [...base];
  for (let k = 0; k < nx * ny; k++) {
    const a = wt[k], b = wm ? wm[k] : 0; if (a <= 0 && b <= 0) continue;
    const i = k % nx, j = Math.floor(k / nx), x = (i / (nx - 1) + base[k * 2]) * w, y = (j / (ny - 1) + base[k * 2 + 1]) * h;
    let dx = 0, dy = 0;
    if (a > 0) { const q = f(x, y, a, false); dx += q[0] - x; dy += q[1] - y; }
    if (b > 0) { const q = f(x, y, b, true); dx += q[0] - x; dy += q[1] - y; }
    if (a > 0 && b > 0) { const s = Math.max(a, b) / (a + b); dx *= s; dy *= s; }
    out[k * 2] = base[k * 2] + dx / w; out[k * 2 + 1] = base[k * 2 + 1] + dy / h;
  }
  return out;
}
const centre = (L: { nx: number; ny: number; w: number; h: number }, pts: number[], sel: number[]): [number, number] => {
  let x = 0, y = 0; for (const k of sel) { x += (k % L.nx / (L.nx - 1) + pts[k * 2]) * L.w; y += (Math.floor(k / L.nx) / (L.ny - 1) + pts[k * 2 + 1]) * L.h; } return [x / sel.length, y / sel.length];
};
// write the layer's moves at the playhead (a key) - one undo step
function commitPts(label: string, f: (sc: Scene, target: Id, L: Lat) => number[] | null) {
  const sc0 = S().doc.scene, target = ffdTargetOf(sc0); if (!target) { S().say("FFD: select an object first"); return; }
  const r = ensureLayer(sc0, target), L = lattice(r.scene, target), pts = f(r.scene, target, L); if (!pts) return;
  S().setScene(writeFfdKey(r.scene, r.id, S().frame, pts), label);
}

// ---------------- the canvas tool ----------------
export function ffdTool(): ToolHandler {
  let drag: null | { kind: "pts"; base: Scene; work: Scene; id: string; target: Id; pts0: number[]; L: Lat; p0: Ptr; c: [number, number] } | { kind: "box"; p0: Ptr; p1: Ptr } = null, hover: Ptr | null = null;
  const pick = (L: Lat, p: Ptr) => { let best = -1, bd = 9 / p.zoom; for (let k = 0; k < L.nx * L.ny; k++) { const q = L.P(k), d = Math.hypot(q[0] - p.wx, q[1] - p.wy); if (d < bd) { bd = d; best = k; } } return best; };
  return {
    down(p) {
      const sc = S().doc.scene; let target = ffdTargetOf(sc);
      if (target) { const L = lattice(sc, target), k = pick(L, p);
        if (k >= 0) {
          let sel = E().sel; if (p.shift || p.ctrl) sel = sel.includes(k) ? sel.filter((q) => q !== k) : [...sel, k]; else if (!sel.includes(k)) sel = [k];
          E().set({ sel }); if (!sel.includes(k)) return;
          const r = ensureLayer(sc, target), L2 = lattice(r.scene, target); if (r.scene !== sc) S().preview(r.scene);
          drag = { kind: "pts", base: sc, work: r.scene, id: r.id, target, pts0: L2.pts, L: L2, p0: p, c: centre(L2, L2.pts, sel) }; return;
        }
        const [lx, ly] = affApply(L.Wi, p.wx, p.wy), pad = 0.15;      // inside the lattice: a box select
        if (lx > L.B.x0 - L.w * pad && lx < L.B.x1 + L.w * pad && ly > L.B.y0 - L.h * pad && ly < L.B.y1 + L.h * pad) { drag = { kind: "box", p0: p, p1: p }; return; }
      }
      const hit = hitTest(sc, p.wx, p.wy, 4 / p.zoom);      // anything else: pick the object (Ctrl = the part itself)
      if (hit) { target = p.ctrl ? hit : rootOf(sc, hit); S().select([target]); E().set({ sel: [], layer: null }); return; }
      drag = { kind: "box", p0: p, p1: p };
    },
    move(p) {
      hover = p; if (!drag || !p.buttons) { repaint(); return; }
      if (drag.kind === "box") { drag.p1 = p; repaint(); return; }
      const d = drag, L = d.L, a = affApply(L.Wi, d.p0.wx, d.p0.wy), b = affApply(L.Wi, p.wx, p.wy), [cx, cy] = d.c, sel = E().sel, mode = p.alt ? "rotate" : E().rts;
      let pts: number[];
      if (mode === "move") { const dx = b[0] - a[0], dy = b[1] - a[1]; pts = editPts(L, d.pts0, sel, (x, y, wt, mir) => [x + (mir ? -dx : dx) * wt, y + dy * wt]); }
      else {
        const rel = (q: [number, number]): [number, number] => [q[0] - L.B.x0 - cx, q[1] - L.B.y0 - cy], A = rel(a), Bv = rel(b);
        if (mode === "rotate") { const ang = Math.atan2(Bv[1], Bv[0]) - Math.atan2(A[1], A[0]);
          pts = editPts(L, d.pts0, sel, (x, y, wt, mir) => { const [ox, oy] = mir ? [L.w - cx, cy] : [cx, cy], t = (mir ? -ang : ang) * wt, c = Math.cos(t), s = Math.sin(t); return [ox + (x - ox) * c - (y - oy) * s, oy + (x - ox) * s + (y - oy) * c]; }); }
        else { const f = Math.hypot(Bv[0], Bv[1]) / Math.max(1e-6, Math.hypot(A[0], A[1]));
          pts = editPts(L, d.pts0, sel, (x, y, wt, mir) => { const [ox, oy] = mir ? [L.w - cx, cy] : [cx, cy], k = 1 + (f - 1) * wt; return [ox + (x - ox) * k, oy + (y - oy) * k]; }); }
      }
      S().preview(writeFfdKey(d.work, d.id, S().frame, pts));      // the mirrored twins turn / scale about the mirrored centre (w - cx)
    },
    up(p) {
      const d = drag; drag = null; if (!d) return;
      if (d.kind === "pts") { S().commitFrom(d.base, "FFD key"); return; }
      const sc = S().doc.scene, target = ffdTargetOf(sc); if (!target) return;
      if (Math.hypot(p.wx - d.p0.wx, p.wy - d.p0.wy) * p.zoom < 3) { if (!p.shift && !p.ctrl) E().set({ sel: [] }); return; }
      const L = lattice(sc, target), x0 = Math.min(d.p0.wx, p.wx), x1 = Math.max(d.p0.wx, p.wx), y0 = Math.min(d.p0.wy, p.wy), y1 = Math.max(d.p0.wy, p.wy), got: number[] = [];
      for (let k = 0; k < L.nx * L.ny; k++) { const q = L.P(k); if (q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1) got.push(k); }
      E().set({ sel: p.shift || p.ctrl ? [...new Set([...E().sel, ...got])] : got });
    },
    key(e) {
      if (e.ctrlKey || e.metaKey) { if (e.key.toLowerCase() === "a") { const sc = S().doc.scene, t = ffdTargetOf(sc); if (t) { const L = lattice(sc, t); E().set({ sel: Array.from({ length: L.nx * L.ny }, (_, k) => k) }); } return true; } return false; }
      const k = e.key.toLowerCase();
      if (k === "escape") { if (drag?.kind === "pts") S().preview(drag.base); drag = null; E().set({ sel: [] }); return true; }
      if (k === "m") { E().set({ mirror: !E().mirror }); S().say("FFD mirror edit " + (E().mirror ? "on" : "off")); return true; }
      if (k === "r") { ffdOps.reset(!E().sel.length); return true; }
      if (k === "a") { ffdOps.average(); return true; }
      if (k === "b") { E().set({ showBones: !E().showBones }); return true; }
      if (k === "w") { E().set({ rts: "move" }); return true; } if (k === "e") { E().set({ rts: "rotate" }); return true; } if (k === "t") { E().set({ rts: "scale" }); return true; }
      if (/^[1-6]$/.test(k)) { E().set({ tab: +k - 1 }); return true; }
      if (k.startsWith("arrow") && E().sel.length) { const st = e.shiftKey ? 10 : 1, z = S().view.zoom, dx = (k === "arrowleft" ? -st : k === "arrowright" ? st : 0) / z, dy = (k === "arrowup" ? -st : k === "arrowdown" ? st : 0) / z;
        commitPts("FFD nudge", (_, __, L) => { const a = affApply(L.Wi, 0, 0), b = affApply(L.Wi, dx, dy), ox = b[0] - a[0], oy = b[1] - a[1]; return editPts(L, L.pts, E().sel, (x, y, wt, mir) => [x + (mir ? -ox : ox) * wt, y + oy * wt]); }); return true; }
      return false;
    },
    overlay(x, px) {
      const sc = S().doc.scene, target = ffdTargetOf(sc);
      if (!target) { if (hover) { x.save(); x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#fff"; x.fillText("FFD: click an object (Ctrl = a part)", hover.wx + 12 * px, hover.wy); x.restore(); } return; }
      const L = lattice(sc, target), e = E(), wt = falloff(L.nx, L.ny, L.w, L.h, e.sel, e.fall, e.curve), wm = e.mirror ? falloff(L.nx, L.ny, L.w, L.h, e.sel.map((k) => twin(k, L.nx)), e.fall, e.curve) : null;
      if (e.showBones) for (const m of bonesOf(sc, target)) drawBones(x, px, sc, m, null);
      x.save(); x.lineWidth = 1 * px; x.strokeStyle = "rgba(150,156,168,0.95)";
      const Pk = (i: number, j: number) => L.P(j * L.nx + i);
      for (let j = 0; j < L.ny; j++) { x.beginPath(); for (let i = 0; i < L.nx; i++) { const q = Pk(i, j); if (i) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); } x.stroke(); }
      for (let i = 0; i < L.nx; i++) { x.beginPath(); for (let j = 0; j < L.ny; j++) { const q = Pk(i, j); if (j) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); } x.stroke(); }
      const sz = (L.nx * L.ny > 400 ? 4 : 6) * px, on = new Set(e.sel);
      for (let k = 0; k < L.nx * L.ny; k++) {
        const q = L.P(k), f = Math.max(wt[k], wm ? wm[k] : 0);
        x.fillStyle = on.has(k) ? "#ff4d64" : f > 0 ? `rgba(255,${Math.round(200 - 110 * f)},${Math.round(120 - 60 * f)},1)` : "#ffffff";
        x.strokeStyle = on.has(k) ? "#8a1020" : "#4b515c"; x.fillRect(q[0] - sz / 2, q[1] - sz / 2, sz, sz); x.strokeRect(q[0] - sz / 2, q[1] - sz / 2, sz, sz);
      }
      if (e.sel.length && e.fall > 0) {      // the falloff reach round the selection
        const [cx, cy] = centre(L, L.pts, e.sel), c = affApply(L.W, L.B.x0 + cx, L.B.y0 + cy), R = (e.fall / 100) * Math.max(L.w, L.h) * Math.hypot(L.W[0], L.W[1]);
        x.setLineDash([4 * px, 4 * px]); x.strokeStyle = "rgba(255,170,80,0.8)"; x.beginPath(); x.arc(c[0], c[1], R, 0, Math.PI * 2); x.stroke(); x.setLineDash([]);
      }
      if (drag?.kind === "box") { const a = drag.p0, b = drag.p1; x.setLineDash([5 * px, 4 * px]); x.strokeStyle = "#ffffff"; x.strokeRect(a.wx, a.wy, b.wx - a.wx, b.wy - a.wy); x.setLineDash([]); }
      const q0 = L.P(0), keyed = L.m ? parseKeys(L.m.p.keys).some((k) => k.f === S().frame) : false;
      x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#ffd27a";
      x.fillText(`FFD · ${L.m?.name ?? "new layer"} · ${e.rts}${e.mirror ? " · mirror" : ""}${keyed ? " · ◆ key here" : ""}`, q0[0], q0[1] - 26 * px); x.restore();
    },
    busy: () => true,
    cancel() { if (drag?.kind === "pts") S().preview(drag.base); drag = null; },
  };
}

// ---------------- the edit buttons ----------------
const selOrAll = (L: Lat) => (E().sel.length ? E().sel : Array.from({ length: L.nx * L.ny }, (_, k) => k));
export const ffdOps = {
  reset(all: boolean) { commitPts(all ? "FFD reset all" : "FFD reset selected", (_, __, L) => { if (all) return new Array(L.nx * L.ny * 2).fill(0); const out = [...L.pts]; for (const k of E().sel) out[k * 2] = out[k * 2 + 1] = 0; return out; }); },
  // Average: the lattice redistributed evenly from its 4 corners (a clean perspective / slant from the corners)
  average() { commitPts("FFD average", (_, __, L) => { const c = (i: number, j: number) => { const k = (j * L.nx + i) * 2; return [L.pts[k], L.pts[k + 1]]; }, a = c(0, 0), b = c(L.nx - 1, 0), d = c(0, L.ny - 1), e = c(L.nx - 1, L.ny - 1), out: number[] = [];
    for (let j = 0; j < L.ny; j++) for (let i = 0; i < L.nx; i++) { const u = i / (L.nx - 1), v = j / (L.ny - 1); for (const q of [0, 1]) out.push((1 - u) * (1 - v) * a[q] + u * (1 - v) * b[q] + (1 - u) * v * d[q] + u * v * e[q]); } return out; }); },
  // Align to root: the shape kept, moved back so its middle sits where it rests
  alignRoot() { commitPts("FFD align to root", (_, __, L) => { const n = L.nx * L.ny; let x = 0, y = 0; for (let k = 0; k < n; k++) { x += L.pts[k * 2]; y += L.pts[k * 2 + 1]; } return L.pts.map((v, k) => v - (k % 2 ? y : x) / n); }); },
  intensity(f: number) { commitPts(f > 1 ? "FFD intensity +" : "FFD intensity -", (_, __, L) => { const sel = new Set(selOrAll(L)); return L.pts.map((v, k) => (sel.has(k >> 1) ? v * f : v)); }); },
  flip(axis: "h" | "v") { commitPts("FFD flip", (_, __, L) => { const out = [...L.pts]; for (let j = 0; j < L.ny; j++) for (let i = 0; i < L.nx; i++) { const k = (j * L.nx + i) * 2, o = axis === "h" ? (j * L.nx + (L.nx - 1 - i)) * 2 : ((L.ny - 1 - j) * L.nx + i) * 2; out[k] = axis === "h" ? -L.pts[o] : L.pts[o]; out[k + 1] = axis === "v" ? -L.pts[o + 1] : L.pts[o + 1]; } return out; }); },
  // Mirror: the selected points' moves copied to their twins (horizontal: left <-> right, vertical: top <-> bottom)
  mirror(axis: "h" | "v") { commitPts("FFD mirror", (_, __, L) => { const out = [...L.pts]; for (const k of E().sel) { const i = k % L.nx, j = Math.floor(k / L.nx), o = (axis === "h" ? j * L.nx + (L.nx - 1 - i) : (L.ny - 1 - j) * L.nx + i) * 2; out[o] = axis === "h" ? -L.pts[k * 2] : L.pts[k * 2]; out[o + 1] = axis === "v" ? -L.pts[k * 2 + 1] : L.pts[k * 2 + 1]; } return out; }); },
  align(how: "left" | "hcentre" | "right" | "top" | "vcentre" | "bottom") { commitPts("FFD align", (_, __, L) => { const sel = E().sel; if (sel.length < 2) { S().say("Align: select 2 or more points"); return null; }
    const X = sel.map((k) => (k % L.nx) / (L.nx - 1) + L.pts[k * 2]), Y = sel.map((k) => Math.floor(k / L.nx) / (L.ny - 1) + L.pts[k * 2 + 1]), out = [...L.pts];
    const tx = how === "left" ? Math.min(...X) : how === "right" ? Math.max(...X) : X.reduce((a, b) => a + b, 0) / X.length, ty = how === "top" ? Math.min(...Y) : how === "bottom" ? Math.max(...Y) : Y.reduce((a, b) => a + b, 0) / Y.length;
    sel.forEach((k) => { if (how === "left" || how === "hcentre" || how === "right") out[k * 2] = tx - (k % L.nx) / (L.nx - 1); else out[k * 2 + 1] = ty - Math.floor(k / L.nx) / (L.ny - 1); }); return out; }); },
  numeric(mx: number, my: number, rot: number, sc: number) { commitPts("FFD transform", (_, __, L) => { const sel = selOrAll(L), [cx, cy] = centre(L, L.pts, sel), t = (rot * Math.PI) / 180;
    return editPts(L, L.pts, sel, (x, y, wt) => { const k = 1 + (sc / 100 - 1) * wt, a = t * wt, c = Math.cos(a), s = Math.sin(a), X = (x - cx) * k, Y = (y - cy) * k; return [cx + X * c - Y * s + (mx / 100) * L.w * wt, cy + X * s + Y * c + (my / 100) * L.h * wt]; }); }); },
  setKey() { commitPts("FFD set key", (_, __, L) => [...L.pts]); },
  shape(id: string) { const sh = FFD_SHAPE_TABS.flatMap(([, l]) => l).find((q) => q.id === id); if (!sh) return; commitPts("FFD preset: " + sh.name, (_, __, L) => { const add = shapePts(sh, L.nx, L.ny); return E().additive ? L.pts.map((v, k) => v + add[k]) : add; }); },
};

// ---------------- Mine: saved shapes / clips (this computer) ----------------
type Mine = { id: string; name: string; kind: "shape" | "clip"; nx: number; ny: number; keys: FfdKey[] };
const MINE = "t2.ffdMine";
const loadMine = (): Mine[] => { try { return JSON.parse(localStorage.getItem(MINE) || "[]"); } catch { return []; } };
const saveMine = (l: Mine[]) => { try { localStorage.setItem(MINE, JSON.stringify(l)); } catch { /* storage blocked */ } };
function applyMine(it: Mine) {
  const sc0 = S().doc.scene, target = ffdTargetOf(sc0); if (!target) { S().say("Select an object first"); return; }
  if (it.kind === "shape") { commitPts("FFD: " + it.name, (_, __, L) => { const p = it.nx === L.nx && it.ny === L.ny ? it.keys[0].pts : resample(it.keys[0].pts, it.nx, it.ny, "smooth", L.nx, L.ny); return E().additive ? L.pts.map((v, k) => v + p[k]) : p; }); return; }
  const f0 = S().frame, r = addFfdLayer(sc0, target, it.name, { nx: it.nx, ny: it.ny, keys: JSON.stringify(it.keys.map((k) => ({ ...k, f: k.f + f0 }))) }); E().set({ layer: r.id }); S().setScene(r.scene, "FFD clip: " + it.name);
}

// ---------------- the panel ----------------
const Thumb = ({ pts, nx, ny }: { pts: number[]; nx: number; ny: number }) => {
  const P = (i: number, j: number) => { const k = (j * nx + i) * 2; return [4 + (i / (nx - 1) + pts[k]) * 32, 4 + (j / (ny - 1) + pts[k + 1]) * 32].map((v) => Math.round(v * 10) / 10).join(" "); };
  let d = ""; for (let j = 0; j < ny; j++) d += "M" + Array.from({ length: nx }, (_, i) => P(i, j)).join(" L"); for (let i = 0; i < nx; i++) d += "M" + Array.from({ length: ny }, (_, j) => P(i, j)).join(" L");
  return <svg width="40" height="40" viewBox="0 0 40 40"><path d={d} fill="none" stroke="currentColor" strokeWidth="1" /></svg>;
};
const Num = ({ label, v, set, min, max, step = 1, cls }: { label: string; v: number; set: (v: number) => void; min: number; max: number; step?: number; cls?: string }) =>
  <label className="prop slider"><span>{label}</span><input className={cls} type="range" min={min} max={max} step={step} value={v} onChange={(e) => set(+e.target.value)} /><code>{Math.round(v * 100) / 100}</code></label>;

export function FfdPanel() {
  const sc = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame), sel = useApp((s) => s.selection), e = useFfdEd();
  const [num, setNum] = useState({ x: 0, y: 0, r: 0, s: 100 }), [mine, setMine] = useState<Mine[]>(loadMine), [nm, setNm] = useState("");
  const target = sel[0] && sc.nodes[sel[0]] ? sel[0] : null;
  if (!target) return <div className="ffd-panel"><h4>▦ FFD Editor</h4><p className="dim">Click an object on the canvas (Ctrl+click = one part) - the lattice appears round it. Moving points makes a key at the playhead.</p></div>;
  const layers = ffdLayersOf({ ...sc, mods: (sc.mods ?? []).map((m) => (m.type === "ffd" && m.targets[0] === target ? { ...m, on: true } : m)) }, target).filter((m) => m.type === "ffd"), m = activeLayer(sc, target), L = m ? layerOf(m.p) : null;
  const edit = (patch: Partial<Modifier["p"]>, label: string, key?: string) => { if (!m) return; S().setScene(setFfdP(S().doc.scene, m.id, patch), label, key); };
  const setGrid = (nx: number, ny: number) => { if (!m || !L) return; nx = Math.max(FFD_MIN, Math.min(FFD_MAX, Math.round(nx))); ny = Math.max(FFD_MIN, Math.min(FFD_MAX, Math.round(ny)));
    const keys = L.keys.map((k) => ({ ...k, pts: resample(k.pts, L.nx, L.ny, L.mode, nx, ny, L.soft).map((v) => Math.round(v * 1e4) / 1e4) })); E().set({ sel: [] });
    S().setScene(setFfdKeys(setFfdP(S().doc.scene, m.id, { nx, ny }), m.id, keys), "FFD lattice " + nx + " x " + ny); };
  // a new mode: every key converted to the new grid (Perspective = 2 x 2; back = the layer's columns / rows) - keys of another size would not bend the art
  const setMode = (mode: FfdMode) => { if (!m || !L) return; const nx = mode === "persp" ? 2 : Math.max(FFD_MIN, Math.round(Number(m.p.nx) || 5)), ny = mode === "persp" ? 2 : Math.max(FFD_MIN, Math.round(Number(m.p.ny) || 5));
    const keys2 = L.keys.map((k) => ({ ...k, pts: resample(k.pts, L.nx, L.ny, L.mode, nx, ny, L.soft).map((v) => Math.round(v * 1e4) / 1e4) })); E().set({ sel: [] });
    S().setScene(setFfdKeys(setFfdP(S().doc.scene, m.id, { mode }), m.id, keys2), "FFD mode"); };
  const keys = L?.keys ?? [], here = keys.find((k) => k.f === frame), prev = [...keys].reverse().find((k) => k.f <= frame);
  const setCurve = (f: number, c: FfdCurve) => { if (!m) return; S().setScene(setFfdKeys(S().doc.scene, m.id, keys.map((k) => (k.f === f ? { ...k, c } : k))), "FFD curve"); };
  const delKey = (f: number) => { if (!m) return; S().setScene(setFfdKeys(S().doc.scene, m.id, keys.filter((k) => k.f !== f)), "FFD delete key"); };
  const asp = (() => { const B = m ? ffdBox(sc, target, [m]) : restBox(sc, target); return (B.x1 - B.x0) / (B.y1 - B.y0 || 1); })();
  return <div className="ffd-panel">
    <h4>▦ FFD Editor <span className="dim">· {sc.nodes[target].name}</span></h4>
    <Section id="ffd-layers" title="Layers (they add up)" defaultOpen>
      {layers.map((q) => <div key={q.id} className={"row ffd-layer" + (q.id === m?.id ? " on" : "")}>
        <input type="radio" checked={q.id === m?.id} onChange={() => E().set({ layer: q.id, sel: [] })} title="Edit this layer" />
        <input className="ffd-name" value={q.name} onChange={(ev) => S().setScene({ ...S().doc.scene, mods: (S().doc.scene.mods ?? []).map((x) => (x.id === q.id ? { ...x, name: ev.target.value } : x)) }, "Rename FFD layer", "ffdname" + q.id)} />
        <label title="Shown"><input type="checkbox" checked={(sc.mods ?? []).find((x) => x.id === q.id)?.on ?? true} onChange={(ev) => S().setScene({ ...S().doc.scene, mods: (S().doc.scene.mods ?? []).map((x) => (x.id === q.id ? { ...x, on: ev.target.checked } : x)) }, "FFD layer on / off")} />👁</label>
        <label title="Solo: only this layer"><input type="checkbox" checked={q.p.solo === true} onChange={(ev) => S().setScene(setFfdP(S().doc.scene, q.id, { solo: ev.target.checked }), "FFD solo")} />S</label>
        <button className="mini" title="Delete this layer" onClick={() => S().setScene({ ...S().doc.scene, mods: (S().doc.scene.mods ?? []).filter((x) => x.id !== q.id) }, "Delete FFD layer")}>✕</button>
      </div>)}
      <button className="ffd-new" onClick={() => { const r = addFfdLayer(S().doc.scene, target, "FFD " + (layers.length + 1), {}); E().set({ layer: r.id, sel: [] }); S().setScene(r.scene, "New FFD layer"); }}>+ New layer</button>
      {m ? <label className="prop slider"><span>Intensity</span><KeyBtn id={MODK + m.id} p="p.intensity" /><input className="ffd-intensity" type="range" min={0} max={2} step={0.01} value={Number(m.p.intensity ?? 1)} onChange={(ev) => edit({ intensity: +ev.target.value }, "FFD intensity", "ffdint" + m.id)} /><code>{Math.round(Number(m.p.intensity ?? 1) * 100)} %</code></label> : null}
    </Section>
    {m && L ? <>
      <Section id="ffd-lattice" title="Lattice" defaultOpen>
        <div className="row"><label className="prop"><span>Cols</span><input className="ffd-nx" type="number" min={FFD_MIN} max={FFD_MAX} value={L.nx} disabled={L.mode === "persp"} onChange={(ev) => setGrid(+ev.target.value, L.ny)} /></label>
          <label className="prop"><span>Rows</span><input className="ffd-ny" type="number" min={FFD_MIN} max={FFD_MAX} value={L.ny} disabled={L.mode === "persp"} onChange={(ev) => setGrid(L.nx, +ev.target.value)} /></label></div>
        <div className="row"><button title="Add a row / column between every two (the shape is kept)" onClick={() => { const keys2 = L.keys.map((k) => ({ ...k, pts: subdivide(k.pts, L.nx, L.ny, L.mode, L.soft).pts })); S().setScene(setFfdKeys(setFfdP(S().doc.scene, m.id, { nx: L.nx * 2 - 1, ny: L.ny * 2 - 1 }), m.id, keys2), "FFD subdivide"); }} disabled={L.nx * 2 - 1 > FFD_MAX || L.mode === "persp"}>Subdivide</button>
          {[3, 5, 8, 12].map((n) => <button key={n} className="mini" onClick={() => setGrid(n, n)}>{n}×{n}</button>)}</div>
        <label className="prop"><span>Mode</span><select className="ffd-mode" value={L.mode} onChange={(ev) => setMode(ev.target.value as FfdMode)}><option value="smooth">Smooth (through the points)</option><option value="straight">Straight cells</option><option value="persp">Perspective (2 x 2)</option></select></label>
        <Num label="Softness" v={L.soft} min={0} max={1} step={0.01} set={(v) => edit({ soft: v }, "FFD softness", "ffdsoft")} />
        <label className="prop"><span>Mesh detail</span><select value={L.detail} onChange={(ev) => edit({ detail: +ev.target.value }, "FFD mesh detail")}><option value={1}>Normal</option><option value={2}>Fine</option><option value={3}>Ultra</option></select></label>
        <label className="prop chk" title="Arc: a part that turns between two keys keeps its size; Straight: points go on straight lines"><input type="checkbox" checked={L.arc} onChange={(ev) => edit({ arc: ev.target.checked }, "FFD in-betweens")} /><span>Arc in-betweens</span></label>
      </Section>
    </> : null}
    <Section id="ffd-edit" title="Edit points" defaultOpen>
      <div className="row ffd-rts">{(["move", "rotate", "scale"] as Rts[]).map((r) => <button key={r} className={e.rts === r ? "on" : ""} onClick={() => E().set({ rts: r })} title={r === "move" ? "W" : r === "rotate" ? "E (or Alt + drag)" : "T"}>{r === "move" ? "✥ Move" : r === "rotate" ? "⟳ Rotate" : "⤢ Scale"}</button>)}</div>
      <Num label="Falloff radius %" v={e.fall} min={0} max={100} cls="ffd-fall" set={(v) => E().set({ fall: v })} />
      <label className="prop"><span>Falloff</span><select className="ffd-curve-fall" value={e.curve} onChange={(ev) => E().set({ curve: ev.target.value as Curve })}><option value="smooth">Smooth</option><option value="linear">Linear</option><option value="sharp">Sharp</option><option value="sphere">Round</option></select></label>
      <label className="prop chk" title="M: the left / right twin points move mirrored with the ones you drag"><input className="ffd-mirror" type="checkbox" checked={e.mirror} onChange={(ev) => E().set({ mirror: ev.target.checked })} /><span>Mirror edit (M)</span></label>
      <div className="row"><span className="dim">{e.sel.length} selected</span><button className="mini" onClick={() => E().set({ sel: L ? Array.from({ length: L.nx * L.ny }, (_, k) => k) : [] })}>All</button><button className="mini" onClick={() => E().set({ sel: [] })}>None</button></div>
      <div className="row"><label className="prop"><span>Move X %</span><input type="number" value={num.x} onChange={(ev) => setNum({ ...num, x: +ev.target.value })} /></label><label className="prop"><span>Y %</span><input type="number" value={num.y} onChange={(ev) => setNum({ ...num, y: +ev.target.value })} /></label></div>
      <div className="row"><label className="prop"><span>Rotate °</span><input type="number" value={num.r} onChange={(ev) => setNum({ ...num, r: +ev.target.value })} /></label><label className="prop"><span>Scale %</span><input type="number" value={num.s} onChange={(ev) => setNum({ ...num, s: +ev.target.value })} /></label>
        <button onClick={() => ffdOps.numeric(num.x, num.y, num.r, num.s)}>Apply</button></div>
      <div className="row"><button onClick={() => ffdOps.mirror("h")} disabled={!e.sel.length} title="Copy the selected points' moves to their left / right twins">Mirror ↔</button><button onClick={() => ffdOps.mirror("v")} disabled={!e.sel.length}>Mirror ↕</button>
        <button onClick={() => ffdOps.flip("h")}>Flip ↔</button><button onClick={() => ffdOps.flip("v")}>Flip ↕</button></div>
      <div className="row ffd-align">{([["left", "⇤"], ["hcentre", "↔"], ["right", "⇥"], ["top", "⤒"], ["vcentre", "↕"], ["bottom", "⤓"]] as const).map(([h, i]) => <button key={h} className="mini" title={"Align " + h} onClick={() => ffdOps.align(h)}>{i}</button>)}</div>
      <div className="row"><button onClick={() => ffdOps.average()} title="A: even out the lattice from its 4 corners">Average</button><button onClick={() => ffdOps.alignRoot()} title="Move the shape back to where it rests (the shape is kept)">Align to root</button></div>
      <div className="row"><span>Intensity</span><button className="ffd-minus" onClick={() => ffdOps.intensity(0.85)}>−</button><button className="ffd-plus" onClick={() => ffdOps.intensity(1.15)}>+</button>
        <button onClick={() => ffdOps.reset(false)} disabled={!e.sel.length}>Reset selected</button><button className="ffd-reset" onClick={() => ffdOps.reset(true)}>Reset all (R)</button></div>
      <div className="row"><button className="ffd-setkey" onClick={() => ffdOps.setKey()}>◆ Set key at {frame}</button><label className="prop chk"><input type="checkbox" checked={e.showBones} onChange={(ev) => E().set({ showBones: ev.target.checked })} /><span>Show bones (B)</span></label></div>
    </Section>
    {m ? <Section id="ffd-keys" title={`Keys (${keys.length})`} defaultOpen>
      {prev ? <label className="prop"><span>Curve from {prev.f}</span><select className="ffd-curve" value={prev.c ?? "smooth"} onChange={(ev) => setCurve(prev.f, ev.target.value as FfdCurve)}>{FFD_CURVES.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select></label> : null}
      <div className="ffd-keys">{keys.map((k) => <div key={k.f} className={"row" + (k === here ? " on" : "")}><button className="mini" onClick={() => S().setFrame(k.f)}>◆ {k.f}</button><span className="dim">{FFD_CURVES.find((c) => c[0] === (k.c ?? "smooth"))?.[1]}</span><button className="mini" onClick={() => delKey(k.f)} title="Delete this key">✕</button></div>)}</div>
    </Section> : null}
    <Section id="ffd-presets" title="Presets (1 - 6)" defaultOpen>
      <div className="row ffd-tabs">{FFD_SHAPE_TABS.map(([t], i) => <button key={t} className={e.tab === i ? "on" : ""} onClick={() => E().set({ tab: i })}>{i + 1} {t}</button>)}</div>
      <label className="prop chk" title="Add the preset to the shape at the playhead instead of replacing it"><input className="ffd-additive" type="checkbox" checked={e.additive} onChange={(ev) => E().set({ additive: ev.target.checked })} /><span>Additive</span></label>
      <div className="ffd-grid">{FFD_SHAPE_TABS[e.tab][1].map((sh) => <button key={sh.id} className="ffd-shape" data-shape={sh.id} title={sh.name} onClick={() => ffdOps.shape(sh.id)}><Thumb pts={shapePts(sh, 5, 5)} nx={5} ny={5} /><span>{sh.name}</span></button>)}</div>
    </Section>
    <Section id="ffd-clips" title={`Motion clips (${CLIPS.length})`}>
      {CLIP_CATS.map(([c, label]) => <div key={c}><div className="dim">{label}</div><div className="ffd-grid">{CLIPS.filter((q) => q.cat === c).map((q) => <button key={q.id} className="ffd-clip" data-clip={q.id} title={`${q.name} · ${q.len} frames${q.loop ? " · loops" : ""}: added as a new layer at the playhead`} onClick={() => { const r = applyClip(S().doc.scene, target, q.id, frame); if (r) { E().set({ layer: r.id }); S().setScene(r.scene, "FFD clip: " + q.name); } }}><span>{q.name}</span></button>)}</div></div>)}
    </Section>
    <Section id="ffd-mine" title={`Mine (${mine.length})`}>
      <div className="row"><input placeholder="name" value={nm} onChange={(ev) => setNm(ev.target.value)} />
        <button disabled={!m} onClick={() => { if (!m || !L) return; const it: Mine = { id: "m" + Date.now().toString(36), name: nm.trim() || "My shape", kind: "shape", nx: L.nx, ny: L.ny, keys: [{ f: 0, pts: layerPts(L, frame, 1, asp) }] }, l = [it, ...mine]; setMine(l); saveMine(l); S().say(`Saved "${it.name}" (shape)`); }}>Save shape</button>
        <button disabled={!m || keys.length < 2} onClick={() => { if (!m || !L) return; const f0 = keys[0].f, it: Mine = { id: "m" + Date.now().toString(36), name: nm.trim() || "My clip", kind: "clip", nx: L.nx, ny: L.ny, keys: keys.map((k) => ({ ...k, f: k.f - f0 })) }, l = [it, ...mine]; setMine(l); saveMine(l); S().say(`Saved "${it.name}" (clip, ${keys.length} keys)`); }}>Save clip</button></div>
      <div className="row"><button onClick={() => { const b = new Blob([JSON.stringify(mine, null, 1)], { type: "application/json" }), a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "my-ffd-presets.t2ffd"; a.click(); }}>Save to file…</button>
        <label className="btn">Load file…<input type="file" accept=".t2ffd,.json" hidden onChange={async (ev) => { const f = ev.target.files?.[0]; if (!f) return; try { const l = [...(JSON.parse(await f.text()) as Mine[]), ...mine]; setMine(l); saveMine(l); } catch { S().say("Not an FFD preset file"); } }} /></label></div>
      <div className="ffd-grid">{mine.map((it) => <div key={it.id} className="ffd-mine"><button onClick={() => applyMine(it)} title={it.kind === "clip" ? `${it.keys.length} keys: a new layer at the playhead` : "Put on the key at the playhead"}><Thumb pts={it.nx * it.ny * 2 === it.keys[0].pts.length ? it.keys[it.keys.length > 1 ? Math.floor(it.keys.length / 2) : 0].pts : cageRest(2, 2).flat().map(() => 0)} nx={it.nx} ny={it.ny} /><span>{it.kind === "clip" ? "▶ " : ""}{it.name}</span></button><button className="mini" onClick={() => { const l = mine.filter((q) => q.id !== it.id); setMine(l); saveMine(l); }}>✕</button></div>)}</div>
    </Section>
    {m ? <Section id="ffd-spring" title="Spring on FFD (jelly follow-through)">
      <label className="prop chk"><input className="ffd-spr" type="checkbox" checked={m.p.sprOn === true} onChange={(ev) => edit({ sprOn: ev.target.checked }, "FFD spring")} /><span>Spring: the lattice lags and wobbles when the object moves</span></label>
      {m.p.sprOn === true ? <>
        <label className="prop"><span>Preset</span><select value={String(m.p.sprPreset ?? "jelly")} onChange={(ev) => { const pr = SPRING_PRESETS.find((q) => q.id === ev.target.value)!; edit({ sprPreset: pr.id, sprB: pr.s.bounce, sprS: pr.s.speed, sprG: pr.s.gravity }, "FFD spring preset"); }}>{SPRING_PRESETS.map((q) => <option key={q.id} value={q.id}>{q.name} - {q.note}</option>)}</select></label>
        <Num label="Bounciness" v={Number(m.p.sprB ?? 90)} min={0} max={100} set={(v) => edit({ sprB: v }, "FFD spring", "ffdsprb")} />
        <Num label="Speed" v={Number(m.p.sprS ?? 35)} min={0} max={100} set={(v) => edit({ sprS: v }, "FFD spring", "ffdsprs")} />
        <Num label="Gravity" v={Number(m.p.sprG ?? 5)} min={-100} max={100} set={(v) => edit({ sprG: v }, "FFD spring", "ffdsprg")} />
        <Num label="Strength" v={Number(m.p.sprK ?? 1)} min={0} max={2} step={0.01} set={(v) => edit({ sprK: v }, "FFD spring", "ffdsprk")} />
        <label className="prop"><span>Stays still at</span><select value={String(m.p.sprAnchor ?? "bottom")} onChange={(ev) => edit({ sprAnchor: ev.target.value }, "FFD spring anchor")}>{[["bottom", "Bottom"], ["top", "Top"], ["left", "Left"], ["right", "Right"], ["centre", "Centre"], ["none", "Nothing (all wobbles)"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <p className="dim">The spring reacts to the object's own motion (its keys, its parents). Press Play to see it.</p>
      </> : null}
    </Section> : null}
  </div>;
}
export type { Lat };
