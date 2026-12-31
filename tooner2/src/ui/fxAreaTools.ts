// VFX tools that draw on the canvas (F1): ▨ Effect area (an effect comes out of what you draw: from inside it or from its edges, and flies free), ⏚ Ground (where pieces land, with depth)
// and ⤢ Depth (from where, far away, to where, close by).
import { create } from "zustand";
import { newAnim, setKey } from "../core/anim";
import { updateNodes } from "../core/doc";
import { fitPath, simplify } from "../core/fit";
import { addGuide, areaOf, guideOf, guides, setArea } from "../core/fxArea";
import { fxLayers } from "../core/fxScene";
import { affApply, affInv, camAff, pathOf, recentre, worldAff } from "../core/geom";
import { addEmitter, presetOf } from "../core/particlePresets";
import { emVal, emitOf, setEmit } from "../core/particles";
import { toD } from "../core/paths";
import { sfxPreset } from "../core/shaderFx";
import type { Geom, Id, Scene } from "../core/types";
import { parentMap } from "./motionRecord";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";
import { pickName, useVfx } from "./vfxTools";

const S = () => useApp.getState();
export type DrawKind = "round" | "brush" | "box";
export const useAreaTool = create<{ how: DrawKind; width: number; depthMode: "each" | "whole"; frames: number; from: "in" | "edge"; clip: boolean }>(() => ({ how: "round", from: "in", clip: false, width: 60, depthMode: "each", frames: 48 }));
const emsOf = (s: Scene, id: Id | undefined) => { const L = fxLayers(s, id); return L ? { top: L.top, list: L.list.filter((q) => !!emitOf(s.nodes[q])) } : null; };

// the outlines of areas and grounds (only in VFX mode, never in the film)
// playing = nothing lies over the effect; a place of something not selected is only a thin line
export function drawGuides(x: CanvasRenderingContext2D, px: number, s: Scene, sel: Id[], playing = false) {
  if (playing) return;
  const mine = new Set(sel.flatMap((id) => fxLayers(s, id)?.list ?? []).flatMap((id) => areaOf(s.nodes[id])?.areas ?? []));
  for (const n of guides(s)) { if (!n.visible) continue; const g = guideOf(n)!, m = worldAff(s, n), k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1, hot = mine.has(n.id) || sel.includes(n.id), c = g.role === "area" ? "77,208,255" : "255,176,64", p = pathOf(n.geom);
    x.save(); x.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
    if (n.stroke) { x.lineCap = x.lineJoin = "round"; x.lineWidth = n.stroke.width; x.strokeStyle = `rgba(${c},${hot ? 0.16 : 0.05})`; x.stroke(p); x.lineWidth = (1.2 * px) / k; x.strokeStyle = `rgba(${c},${hot ? 0.8 : 0.45})`; x.stroke(p); }
    else { x.fillStyle = `rgba(${c},${hot ? 0.16 : 0.07})`; x.fill(p); x.lineWidth = ((hot ? 2 : 1.3) * px) / k; x.setLineDash([(7 * px) / k, (5 * px) / k]); x.strokeStyle = `rgba(${c},0.95)`; x.stroke(p); x.setLineDash([]);
      if (g.role === "ground") { x.clip(p); x.lineWidth = px / k; x.strokeStyle = `rgba(${c},0.35)`; const b = boxOf(n.geom), h = b[3] - b[1]; for (let i = 1; i < 7; i++) { const y = b[1] + h * (i / 7) ** 1.7; x.beginPath(); x.moveTo(b[0], y); x.lineTo(b[2], y); x.stroke(); } } }
    x.restore(); if (!hot) continue; const q = affApply(m, boxOf(n.geom)[0], boxOf(n.geom)[1]); x.save(); x.fillStyle = `rgb(${c})`; x.font = `${11 * px}px system-ui, sans-serif`; x.fillText(n.name, q[0], q[1] - 5 * px); x.restore(); }
}
const boxOf = (g: Geom): [number, number, number, number] => { if (g.type === "rect") return [-g.w / 2, -g.h / 2, g.w / 2, g.h / 2]; if (g.type === "ellipse") return [-g.rx, -g.ry, g.rx, g.ry]; if (g.type !== "path") return [-50, -50, 50, 50]; const v = (g.d.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number); let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (let i = 0; i + 1 < v.length; i += 2) { a = Math.min(a, v[i]); c = Math.max(c, v[i]); b = Math.min(b, v[i + 1]); d = Math.max(d, v[i + 1]); } return [a, b, c, d]; };

const geomFrom = (how: DrawKind, P: [number, number][], tol: number): { geom: Geom; x: number; y: number } | null => {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of P) { a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); }
  if (how === "box") { if (c - a < 3 || d - b < 3) return null; return { geom: { type: "path", d: `M ${-(c - a) / 2} ${-(d - b) / 2} L ${(c - a) / 2} ${-(d - b) / 2} L ${(c - a) / 2} ${(d - b) / 2} L ${-(c - a) / 2} ${(d - b) / 2} Z` }, x: (a + c) / 2, y: (b + d) / 2 }; }
  if (P.length < 3 && how === "round") return null; if (how === "round" && (c - a < 4 || d - b < 4)) return null;
  const closed = how === "round", q = P.length < 3 ? [...P, [P[0][0] + 0.5, P[0][1]] as [number, number]] : P, r = recentre(fitPath(simplify(q, tol * 0.4) as [number, number][], tol, closed), closed); return { geom: { type: "path", d: toD([{ nodes: r.nodes, closed }]) }, x: r.cx, y: r.cy };
};
// the effect itself goes to its first drawn place (its mark, its handles), as long as nothing moves it
function moveTo(s: Scene, top: Id, area: Id, depth: number): Scene {
  const n = s.nodes[top], q = s.nodes[area]; if (n.parent || Object.keys(s.anim?.tracks[top] ?? {}).some((k) => k === "t.x" || k === "t.y") || (s.mods ?? []).some((m) => m.type === "path" && m.targets.includes(top)) || q.kind !== "shape" || n.depth !== depth) return s; const b = boxOf(q.geom); return updateNodes(s, [top], (z) => ({ ...z, t: { ...z.t, x: Math.round(q.t.x + (b[0] + b[2]) / 2), y: Math.round(q.t.y + b[3]) } }));
}
// rings that lie on the water stay on the water
const onWater = (s: Scene, ids: Id[]) => ids.length > 0 && ids.every((id) => emVal(emitOf(s.nodes[id])!, "real") === "ring");
// draws a new area / ground. Area: for the selected effect; nothing selected = the chosen effect is made there
export function guideTool(role: "area" | "ground"): () => ToolHandler {
  return () => {
    let P: [number, number][] | null = null, hover: Ptr | null = null, a0: Ptr | null = null;
    const pts = (p: Ptr): [number, number][] => useAreaTool.getState().how === "box" && a0 ? [[a0.wx, a0.wy], [p.wx, p.wy]] : P!;
    return {
      down(p) { a0 = p; P = [[p.wx, p.wy]]; },
      move(p, samples) { hover = p; if (!P) return; for (const q of samples?.length ? samples : [p]) { const l = P[P.length - 1]; if (Math.hypot(q.wx - l[0], q.wy - l[1]) * p.zoom > 2) P.push([q.wx, q.wy]); } },
      up(p) {
        if (!P || !a0) return; const T = useAreaTool.getState(), s = S(); let sc = s.doc.scene; const E = role === "area" ? emsOf(sc, s.selection[0]) : null, depth = E?.list.length ? sc.nodes[E.list[0]].depth : 1, inv = affInv(camAff(sc.camera, sc.frame.w, sc.frame.h, depth)), g = geomFrom(T.how, pts(p).map(([x, y]) => affApply(inv, x, y)), 2.5 / p.zoom); P = a0 = null;
        if (!g) { s.say(T.how === "box" ? "Drag a box" : T.how === "round" ? "Draw round the place, in one go" : "Press and paint"); return; }
        const r = addGuide(sc, role, g.geom, g.x, g.y, depth, T.how === "brush" ? T.width : 0); sc = r.scene;
        if (role === "ground") { s.setScene(sc, "Draw a ground"); s.select([r.id]); s.say("Ground: pieces, stones and drops land on it. Draw a second one for another depth"); return; }
        if (E?.list.length) { const old = areaOf(sc.nodes[E.list[0]]), first = !old?.areas.length; sc = setArea(sc, E.list, { areas: [...(old?.areas ?? []), r.id], ...(first || !old?.born ? { born: T.from, clip: T.clip } : {}), ...(first && T.clip ? { soft: 6 } : {}) }); if (first) sc = moveTo(sc, E.top, r.id, depth);
          s.setScene(sc, "Effect area"); s.select([E.top]); useApp.setState({ playing: true }); s.say(`${sc.nodes[E.top].name} ${T.from === "edge" ? "comes from the edges of" : "comes out of"} what you drew. Draw more to add more places`); return; }
        const pick = useVfx.getState().pick; if (sfxPreset(pick) || pick.startsWith("mine:") || presetOf(pick)?.on) { s.setScene(sc, "Effect area"); s.select([r.id]); s.say("Area drawn. Select an effect and choose this area under Comes out of a drawing"); return; }
        const q = addEmitter({ ...sc, anim: sc.anim ?? newAnim() }, pick, [g.x, g.y]); const ids = emsOf(q.scene, q.id)?.list ?? []; sc = q.scene;
        sc = setArea(sc, ids, { areas: [r.id], born: T.from, ...(T.clip || onWater(sc, ids) ? { clip: true, soft: 6 } : {}), ...(presetOf(pick)?.cat === "water" ? { far: 0.6 } : {}) }); s.setScene(sc, "Effect in an area"); s.select([q.id]); useApp.setState({ timeline: true, playing: true }); s.say(`${pickName(pick)} ${T.from === "edge" ? "comes from the edges of" : "comes out of"} what you drew. K = play / stop`);
      },
      key(e) { if (e.key === "Escape" && P) { P = a0 = null; return true; } return false; },
      overlay(x, px) {
        const T = useAreaTool.getState(), c = role === "area" ? "#4dd0ff" : "#ffb040"; x.save(); x.strokeStyle = c; x.fillStyle = role === "area" ? "rgba(77,208,255,.18)" : "rgba(255,176,64,.18)"; x.lineWidth = 2 * px; x.lineCap = x.lineJoin = "round";
        if (P && hover) { x.beginPath(); if (T.how === "box") { x.rect(a0!.wx, a0!.wy, hover.wx - a0!.wx, hover.wy - a0!.wy); x.fill(); x.stroke(); } else { P.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); if (T.how === "round") { x.fill(); x.stroke(); } else { x.lineWidth = T.width; x.globalAlpha = 0.4; x.stroke(); } } }
        else if (hover) { if (T.how === "brush") { x.beginPath(); x.arc(hover.wx, hover.wy, T.width / 2, 0, 7); x.stroke(); } const E = emsOf(S().doc.scene, S().selection[0]); tag(x, px, role === "ground" ? "Draw the ground: where things land" : E?.list.length ? `Draw where ${S().doc.scene.nodes[E.top].name} comes from` : `Draw: ${pickName(useVfx.getState().pick)} comes out of it`, hover); }
        x.restore();
      },
      busy: () => !!hover, cancel() { P = a0 = null; hover = null; },
    };
  };
}
const tag = (x: CanvasRenderingContext2D, px: number, t: string, p: Ptr) => { x.save(); x.font = `${12 * px}px system-ui, sans-serif`; const w = x.measureText(t).width; x.fillStyle = "rgba(20,30,50,0.85)"; x.fillRect(p.wx + 12 * px, p.wy - 24 * px, w + 10 * px, 19 * px); x.fillStyle = "#fff"; x.fillText(t, p.wx + 17 * px, p.wy - 10 * px); x.restore(); };

// ---- depth: two rings. The small one = where it starts (far), the big one = where it arrives (near). Drag the middle = place, the rim = size
const RING = 90;
interface Ends { a: [number, number]; b: [number, number]; sa: number; sb: number }
export function endsOf(s: Scene, E: { top: Id; list: Id[] }): Ends | null {
  const id = E.list.find((q) => emVal(emitOf(s.nodes[q])!, "dz")) ?? E.list[0]; if (!id) return null; const e = emitOf(s.nodes[id])!, m = worldAff(s, s.nodes[E.top]), k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])), n = (q: string) => Number(emVal(e, q)); return { a: [m[4], m[5]], b: [m[4] + n("dtx") * k, m[5] + n("dty") * k], sa: n("ds"), sb: n("de") };
}
// every particle flies through depth
export function depthEach(s: Scene, E: { top: Id; list: Id[] }, D: Ends): Scene {
  const inv = affInv(parentMap(s, s.nodes[E.top])), p = affApply(inv, ...D.a), mw = worldAff(s, s.nodes[E.top]), k = Math.sqrt(Math.abs(mw[0] * mw[3] - mw[1] * mw[2])) || 1; let out = updateNodes(s, [E.top], (n) => ({ ...n, t: { ...n.t, x: p[0], y: p[1] } })); const nodes = { ...out.nodes };
  for (const id of E.list) { let n = nodes[id]; const e = emitOf(n)!; if (!emVal(e, "dz") && id !== E.top && Math.hypot(n.t.x, n.t.y) > 150) n = { ...n, t: { ...n.t, x: 0, y: 0 } } as typeof n; nodes[id] = setEmit(n, {}, { dz: true, ds: Math.round(D.sa * 1000) / 1000, de: Math.round(D.sb * 1000) / 1000, dtx: Math.round((D.b[0] - D.a[0]) / k), dty: Math.round((D.b[1] - D.a[1]) / k) }); }
  out = { ...out, nodes }; return out;
}
// the whole effect flies: keys for its place and scale, bigger and faster as it comes near; what it leaves behind stays small and far
export function depthWhole(s: Scene, E: { top: Id; list: Id[] }, D: Ends, f0: number, frames: number): Scene {
  const inv = affInv(parentMap(s, s.nodes[E.top])), A = affApply(inv, ...D.a), B = affApply(inv, ...D.b), N = Math.max(2, Math.round(frames)); let out: Scene = { ...s, anim: s.anim ?? newAnim() }; out = { ...out, anim: { ...out.anim!, frames: Math.max(out.anim!.frames, f0 + N) } };
  const T = { ...(out.anim!.tracks[E.top] ?? {}) }; for (const p of ["t.x", "t.y", "t.sx", "t.sy"]) if (T[p]) T[p] = T[p].filter((k) => k.f < f0 || k.f > f0 + N); out = { ...out, anim: { ...out.anim!, tracks: { ...out.anim!.tracks, [E.top]: T } } };
  const M = Math.min(N, 12); for (let i = 0; i <= M; i++) { const u = i / M, k = D.sa * Math.pow(D.sb / D.sa, u), w = Math.abs(D.sb - D.sa) < 1e-4 ? u : (k - D.sa) / (D.sb - D.sa), f = f0 + Math.round(N * u); for (const [p, v] of [["t.x", A[0] + (B[0] - A[0]) * w], ["t.y", A[1] + (B[1] - A[1]) * w], ["t.sx", k], ["t.sy", k]] as const) out = setKey(out, E.top, p, f, Math.round(v * 1000) / 1000); }
  return updateNodes(out, [E.top], (n) => ({ ...n, t: { ...n.t, x: A[0], y: A[1], sx: D.sa, sy: D.sa } }));
}
export function depthTool(): ToolHandler {
  let hover: Ptr | null = null, drag: { what: "new" | "a" | "b" | "sa" | "sb"; D: Ends; base: Scene; E: { top: Id; list: Id[] }; p0: Ptr; moved: boolean } | null = null;
  const sel = () => { const s = S(), E = emsOf(s.doc.scene, s.selection[0]); return E?.list.length ? E : null; };
  const apply = (sc: Scene) => (useAreaTool.getState().depthMode === "each" ? depthEach(sc, drag!.E, drag!.D) : sc);
  return {
    down(p) {
      useApp.setState({ playing: false });
      const s = S(); let E = sel(), sc = s.doc.scene; const base = sc, fresh = !E; if (!E) { const pick = useVfx.getState().pick; if (sfxPreset(pick) || pick.startsWith("mine:") || presetOf(pick)?.on) { s.say("Select an effect first"); return; } const r = addEmitter({ ...sc, anim: sc.anim ?? newAnim() }, pick, [p.wx, p.wy]); sc = r.scene; E = emsOf(sc, r.id)!; s.preview(sc); s.select([r.id]); }
      const D = endsOf(sc, E)!, on = E.list.some((q) => emVal(emitOf(sc.nodes[q])!, "dz")), d = (q: [number, number]) => Math.hypot(p.wx - q[0], p.wy - q[1]), z = p.zoom; let what: "new" | "a" | "b" | "sa" | "sb" = "new";
      if (on && !fresh) { const ra = Math.max(8 / z, RING * D.sa), rb = Math.max(8 / z, RING * D.sb); what = Math.abs(d(D.b) - rb) < 9 / z ? "sb" : Math.abs(d(D.a) - ra) < 6 / z && ra > 14 / z ? "sa" : d(D.a) < Math.max(ra, 12 / z) ? "a" : d(D.b) < rb ? "b" : "new"; }
      drag = { what, D: what === "new" ? { a: [p.wx, p.wy], b: [p.wx, p.wy], sa: on ? D.sa : 0.08, sb: on ? D.sb : 1.4 } : D, base, E, p0: p, moved: false };
    },
    move(p) {
      hover = p; if (!drag) return; if (!drag.moved && Math.hypot(p.wx - drag.p0.wx, p.wy - drag.p0.wy) * p.zoom < 3) return; drag.moved = true; const D = { ...drag.D }, dx = p.wx - drag.p0.wx, dy = p.wy - drag.p0.wy;
      if (drag.what === "new") D.b = [p.wx, p.wy]; else if (drag.what === "a") { D.a = [D.a[0] + dx, D.a[1] + dy]; drag.p0 = p; } else if (drag.what === "b") { D.b = [D.b[0] + dx, D.b[1] + dy]; drag.p0 = p; } else { const c = drag.what === "sa" ? D.a : D.b, v = Math.max(0.01, Math.min(6, Math.hypot(p.wx - c[0], p.wy - c[1]) / RING)); if (drag.what === "sa") D.sa = v; else D.sb = v; }
      drag.D = D; S().preview(apply(S().doc.scene));
    },
    up() {
      if (!drag) return; const d = drag, T = useAreaTool.getState(), s = S(); if (!d.moved) { drag = null; if (s.doc.scene !== d.base) s.preview(d.base); s.say("Depth: drag from where it starts (far away) to where it arrives (near)"); return; }
      if (T.depthMode === "whole") s.preview(depthWhole(s.doc.scene, d.E, d.D, s.frame, T.frames)); drag = null; S().commitFrom(d.base, "Depth"); S().select([d.E.top]); useApp.setState({ timeline: true, ...(T.depthMode === "each" ? { playing: true } : {}) }); S().say(T.depthMode === "whole" ? `It flies from there to here in ${T.frames} frames (keys on Position and Scale). K = play` : "Every particle now flies from the small ring to the big ring. Drag the rings to change it");
    },
    key(e) { if (e.key === "Escape" && drag) { S().preview(drag.base); drag = null; return true; } return false; },
    overlay(x, px) {
      const E = sel(), sc = S().doc.scene, on = !!E?.list.some((q) => emVal(emitOf(sc.nodes[q])!, "dz")), D = drag?.D ?? (E && on ? endsOf(sc, E) : null); if (D) { const ra = Math.max(4 * px, RING * D.sa), rb = Math.max(4 * px, RING * D.sb); x.save(); x.lineWidth = 2 * px; x.strokeStyle = "#7dffa8"; const an = Math.atan2(D.b[1] - D.a[1], D.b[0] - D.a[0]) + Math.PI / 2, cx = Math.cos(an), cy = Math.sin(an); x.fillStyle = "rgba(125,255,168,.10)"; x.beginPath(); x.moveTo(D.a[0] + cx * ra, D.a[1] + cy * ra); x.lineTo(D.b[0] + cx * rb, D.b[1] + cy * rb); x.lineTo(D.b[0] - cx * rb, D.b[1] - cy * rb); x.lineTo(D.a[0] - cx * ra, D.a[1] - cy * ra); x.closePath(); x.fill();
        for (const [c, r, t] of [[D.a, ra, "Start (far)"], [D.b, rb, "Arrives (near)"]] as [[number, number], number, string][]) { x.beginPath(); x.arc(c[0], c[1], r, 0, 7); x.stroke(); x.fillStyle = "#7dffa8"; x.font = `${11 * px}px system-ui, sans-serif`; x.fillText(t, c[0] + r + 5 * px, c[1]); } x.restore(); }
      if (hover && !drag) tag(x, px, D ? "Drag a ring = move it, its rim = size" : E ? "Drag from far away to near" : `Drag from far away to near: ${pickName(useVfx.getState().pick)}`, hover);
    },
    busy: () => !!hover || !!sel(), hovers: () => !!sel(), cancel() { if (drag) S().preview(drag.base); drag = null; hover = null; },
  };
}
