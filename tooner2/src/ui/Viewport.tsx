// The viewport: GPU canvas (Renderer) + a light 2D overlay (frame border, selection, marquee). Draws only when something changed.
// Mouse: middle drag or Space + drag = pan, wheel = zoom at the cursor, click = select (Shift = toggle), drag on a shape = move,
// drag on empty space = marquee (Shift = add), shape tools = drag to create. Esc during a drag cancels it. Pointer capture keeps drags alive outside the canvas.
import { useOrbit } from "./orbit3d";
import { importFiles } from "./importArt";
import { lastPin } from "./boneTool";
import { studioDisplay, studioOverlay, useStudio } from "./viewStudio";
import { geomToPaths, toD } from "../core/paths";
import { createDisplay, createOverlay, inCreate, useCreate } from "./createState";
import { useEffect, useRef, useState } from "react";
import { duplicateNodes, moveBy, subtree } from "../core/doc";
import { ghostScene, viewAt } from "../core/anim";
import { tl } from "./Timeline";
import { drawMotionPath } from "./motionRecord";
import { drawPhysicsGuides } from "../core/physics";
import { drawSnap, snapAt, snapOpts, type SnapHit } from "./snap";
import { affApply, geomBox, strokePad, worldAff } from "../core/geom";
import type { Scene, SceneNode, ShapeNode } from "../core/types";
import { Renderer } from "../render/renderer";
import { activeMode } from "../modes/registry";
import { hitTest, inBox, fxMarks } from "./hit";
import { drawFxMarks } from "./vfxTools";
import { drawGuides } from "./fxAreaTools";
import { pickIds, setHover, usePick } from "./pick";
import { useSpr } from "./springState";
import { partHandles } from "./partHandles";
import { pathOf } from "../core/geom";
import { charOf } from "../core/rig";
import { charModeDisplay } from "./charMode";
import { drawFxHandles, hasFx, hitFx } from "./fxCanvas";
import { dragFxHandle, fxOf, setFx, type FxHandle, type FxParams } from "../core/layerfx";
import type { Ptr, ToolHandler } from "./tools";
import { GLOBAL_TOOLS } from "./modHandles";
import { live, useApp, vp } from "./store";
import { skinMode } from "../core/skin";
import { applyRigs } from "../core/rig";
import { gridLines, warpPoint } from "../core/warp";

type Drag =
  | { kind: "pan"; x: number; y: number; cx: number; cy: number }
  | { kind: "move"; base: Scene; wx: number; wy: number; ids: string[]; moved: boolean; alt?: boolean; orig?: Scene; tap?: string[] }
  | { kind: "marquee"; wx: number; wy: number; x1: number; y1: number; add: boolean }
  | { kind: "fx"; base: Scene; h: FxHandle; from: FxParams; wx: number; wy: number; moved: boolean }
  | { kind: "tool" }
  | { kind: "part" };

/** play the pictures between the frames too (off while a character is animated on twos: core/anim stepping holds them anyway) */
export const smoothPlay = { on: (() => { try { return localStorage.getItem("t2.smoothPlay") !== "0"; } catch { return true; } })() };
export let renderer: Renderer | null = null;
export const clientToWorld = (cx: number, cy: number) => { const r = document.querySelector(".t2-viewport")!.getBoundingClientRect(), v = useApp.getState().view; return [v.cx + (cx - r.left - r.width / 2) / v.zoom, v.cy + (cy - r.top - r.height / 2) / v.zoom]; };
// preview resolution (optimisation): Auto renders at a lower resolution only while playing / panning / zooming and the frame rate is low,
// back to full sharpness as soon as it stops; Full / Half fixed. Export always renders at full quality (its own renderer).
export const preview = { mode: ((): "auto" | "full" | "half" => { try { const v = localStorage.getItem("t2.preview"); return v === "full" || v === "half" ? v : "auto"; } catch { return "auto"; } })(), q: 1, moved: 0 };
// GPU vector drawing of changed shapes (render/gpuRaster.ts): on by default; the status bar switch turns it off to compare
export const setGpuDraw = (on: boolean) => { try { localStorage.setItem("t2.gpuRaster", on ? "on" : "off"); } catch { /* */ } if (renderer) renderer.gpuOn = on; (window as unknown as { __t2redraw?: () => void }).__t2redraw?.(); };
// A1 mesh bending: "Bend: mesh / outline" (how skinned parts bend; outline = the older exact reshaping) and "▦ Mesh" (the bend grids drawn)
const lsBool = (k: string, d: boolean) => { try { const v = localStorage.getItem(k); return v === null ? d : v === "1"; } catch { return d; } };
export const meshView = { on: lsBool("t2.meshView", false) };
export const setMeshView = (on: boolean) => { meshView.on = on; try { localStorage.setItem("t2.meshView", on ? "1" : "0"); } catch { /* */ } (window as unknown as { __t2redraw?: () => void }).__t2redraw?.(); };
export const setBendMesh = (on: boolean) => {
  skinMode.mesh = on; try { localStorage.setItem("t2.bendMesh", on ? "1" : "0"); } catch { /* */ }
  const s = useApp.getState(); useApp.setState({ doc: { ...s.doc, scene: applyRigs(s.doc.scene) } });
};
// the bend grid of every warped shape (world space), the same cells the renderer draws
// ▦ Mesh: every bending shape's grid as the renderer draws it (V3: the rows in a bend zone bright, the others faint)
export function drawMeshGrids(x: CanvasRenderingContext2D, px: number, sc: Scene, only?: (id: string) => boolean) {
  x.save(); x.lineWidth = px;
  const faint = new Path2D(), bright = new Path2D();
  for (const id in sc.nodes) {
    const n = sc.nodes[id]; if (n.kind !== "shape" || !n.warp || !n.visible || (only && !only(id))) continue;
    const m = worldAff(sc, n), b = geomBox(n.geom), W = b.x1 - b.x0, H = b.y1 - b.y0, ln = gridLines(n.warp, b.x0, b.x1, b.y0, b.y1, Math.max(2, Math.min(24, Math.round(W / 20))), Math.max(2, Math.min(24, Math.round(H / 20))));
    const P = (i: number, j: number) => { const [lx, ly] = warpPoint(n.warp!, ln.xs[i], ln.ys[j]); return affApply(m, lx, ly); }, gx = ln.xs.length - 1, gy = ln.ys.length - 1;
    for (let j = 0; j <= gy; j++) for (let i = 0; i <= gx; i++) {
      const p = P(i, j);
      const zcol = (i > 0 && ln.zx[i - 1]) || (i < gx && ln.zx[i]), zrow = (j > 0 && ln.zy[j - 1]) || (j < gy && ln.zy[j]);      // this grid point touches a bend zone
      if (i < gx) { const q = P(i + 1, j), path = ln.zx[i] || zrow ? bright : faint; path.moveTo(p[0], p[1]); path.lineTo(q[0], q[1]); }
      if (j < gy) { const q = P(i, j + 1), path = ln.zy[j] || zcol ? bright : faint; path.moveTo(p[0], p[1]); path.lineTo(q[0], q[1]); }
      if (zcol || zrow) { bright.moveTo(p[0] + 1.6 * px, p[1]); bright.arc(p[0], p[1], 1.6 * px, 0, Math.PI * 2); }
    }
  }
  x.strokeStyle = "rgba(0,230,180,0.45)"; x.stroke(faint); x.strokeStyle = "rgba(0,240,190,1)"; x.lineWidth = 1.4 * px; x.stroke(bright); x.restore();
}
export const setPreviewMode = (m: "auto" | "full" | "half") => { preview.mode = m; try { localStorage.setItem("t2.preview", m); } catch { /* */ } (window as unknown as { __t2redraw?: () => void }).__t2redraw?.(); };
function previewScale(playing: boolean): number {
  if (preview.mode === "full") return (preview.q = 1);
  if (preview.mode === "half") return (preview.q = 0.5);
  const moving = playing || performance.now() - preview.moved < 250;
  if (!moving) { if (preview.q !== 1) { preview.q = 1; } return 1; }
  const fps = live.frames.length;
  if (fps > 0 && fps < 40 && preview.q > 0.5) preview.q = Math.max(0.5, preview.q - 0.25);
  else if (fps > 56 && preview.q < 1) preview.q = Math.min(1, preview.q + 0.25);
  if (!playing) setTimeout(() => (window as unknown as { __t2redraw?: () => void }).__t2redraw?.(), 300);      // the sharp frame after moving
  return preview.q;
}
export const worldToClient = (wx: number, wy: number) => { const r = document.querySelector(".t2-viewport")!.getBoundingClientRect(), v = useApp.getState().view; return [r.left + r.width / 2 + (wx - v.cx) * v.zoom, r.top + r.height / 2 + (wy - v.cy) * v.zoom]; };

// test / debug hook: render the current state now and read back the pixels at world points (RGBA 0..255)
// ghost frames (onion skin) while paused with the timeline open: the selected animated layers, else every animated layer
function withGhosts(sc: import("../core/types").Scene) {
  const s = useApp.getState(), g = s.ghosts;
  return createDisplay(charModeDisplay(studioDisplay(g.on && !s.playing && s.timeline && sc.anim ? ghostScene(sc, s.frame, g, s.selection) : sc)));      // K2a: the editor's Create step: only the draft (+ its live mirror)      // V2 Edit mode: the other parts faded      // character views studio: the other parts faint
}
export function probe(points: [number, number][]): number[][] {
  const rd = renderer, el = document.querySelector(".t2-viewport") as HTMLElement | null;
  if (!rd || !el) return [];
  const s = useApp.getState(), dpr = window.devicePixelRatio || 1, w = el.clientWidth, h = el.clientHeight, gl = rd.gl;
  rd.render(withGhosts(s.doc.scene), s.view, w, h, dpr, undefined, s.time);
  const out: number[][] = [], px = new Uint8Array(4);
  for (const [wx, wy] of points) {
    const x = Math.round((w / 2 + (wx - s.view.cx) * s.view.zoom) * dpr), y = Math.round((h / 2 + (wy - s.view.cy) * s.view.zoom) * dpr);
    gl.readPixels(x, Math.round(h * dpr) - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    out.push([px[0], px[1], px[2], px[3]]);
  }
  return out;
}
// the overlay's pixel at a world point (tool previews)
export function probeOverlay(wx: number, wy: number): number[] {
  const c = document.querySelector(".t2-overlay") as HTMLCanvasElement | null, s = useApp.getState(), el = document.querySelector(".t2-viewport") as HTMLElement;
  if (!c) return [0, 0, 0, 0];
  const dpr = window.devicePixelRatio || 1, x = Math.round((el.clientWidth / 2 + (wx - s.view.cx) * s.view.zoom) * dpr), y = Math.round((el.clientHeight / 2 + (wy - s.view.cy) * s.view.zoom) * dpr);
  return [...c.getContext("2d")!.getImageData(x, y, 1, 1).data];
}

// tools whose pointer snaps; tools that edit the selection do not snap to it while dragging
const SNAP_TOOLS = new Set(["pen", "curve", "rect", "ellipse", "direct", "addpt", "delpt", "path", "xform", "gradient", "place", "wplace"]);
const EDITS_SEL = new Set(["direct", "xform"]);
const snapRef: { scene: Scene | null; exclude: Set<string>; hit: SnapHit | null } = { scene: null, exclude: new Set(), hit: null };
export default function Viewport() {
  const box = useRef<HTMLDivElement>(null), gl = useRef<HTMLCanvasElement>(null), ov = useRef<HTMLCanvasElement>(null), hintRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null), space = useRef(false), spaceTap = useRef({ at: 0, used: true }), raf = useRef(0);
  // the active tool, always shown in the viewport corner (name + what it does)
  const toolId = useApp((s) => s.tool), ready = useApp((s) => s.modeReady);
  const toolDef = ready ? activeMode()?.tools.find((t) => t.id === toolId) ?? GLOBAL_TOOLS.find((t) => t.id === toolId) : undefined;
  const toolRef = useRef<{ id: string; h: ToolHandler } | null>(null);
  // the active tool's handler (a new one when the tool or the mode changes; an unfinished pen path is dropped)
  const handler = (): ToolHandler | null => {
    const s = useApp.getState(), def = activeMode()?.tools.find((t) => t.id === s.tool) ?? GLOBAL_TOOLS.find((t) => t.id === s.tool), key = s.mode + ":" + s.tool;      // (modifier handles / anchor picking work in every mode)
    if (!def?.handler) { if (toolRef.current) { toolRef.current.h.cancel(); toolRef.current = null; } return null; }
    if (toolRef.current?.id !== key) { toolRef.current?.h.cancel(); toolRef.current = { id: key, h: def.handler() }; }
    return toolRef.current.h;
  };
  useEffect(() => useApp.subscribe((s, p) => { if (s.tool !== p.tool || s.mode !== p.mode || s.modeReady !== p.modeReady) { handler(); redraw(); } }), []);      // (modeReady: a tool picked while its mode was still loading gets its handler - F4 🎯 opened from Character)
  const ptr = (e: { clientX: number; clientY: number; shiftKey: boolean; altKey: boolean; ctrlKey?: boolean; metaKey?: boolean; pressure: number; pointerType: string; detail: number; buttons: number; tiltX?: number; tiltY?: number; twist?: number; tangentialPressure?: number }): Ptr => {
    let [wx, wy] = clientToWorld(e.clientX, e.clientY);
    const st = useApp.getState();
    if (SNAP_TOOLS.has(st.tool) && snapOpts.on) {      // snapping: the tools get the snapped point
      const h = snapAt(snapRef.scene ?? st.doc.scene, wx, wy, st.view.zoom, snapRef.exclude);
      snapRef.hit = h; if (h) { wx = h.x; wy = h.y; }
    } else snapRef.hit = null;
    return { wx, wy, shift: e.shiftKey, alt: e.altKey, ctrl: !!(e.ctrlKey || e.metaKey), pressure: e.pointerType === "pen" ? e.pressure : e.buttons ? 0.5 : 0, pen: e.pointerType === "pen", detail: e.detail, zoom: useApp.getState().view.zoom, buttons: e.buttons, ...(e.pointerType === "pen" ? { tilt: Math.min(1, Math.hypot(e.tiltX ?? 0, e.tiltY ?? 0) / 90), twist: ((e.twist ?? 0) % 360) / 360, wheel: ((e.tangentialPressure ?? 0) + 1) / 2 } : {}) };
  };
  const overlayOnly = () => (window as unknown as { __t2overlay?: () => void }).__t2overlay?.();

  const [noGpu, setNoGpu] = useState("");      // the canvas could not start: said on the canvas, not only in the status bar
  const [ctxGen, setCtxGen] = useState(0);      // bumped when the browser restores a lost WebGL context: the renderer is rebuilt
  useEffect(() => {
    const cv = gl.current!, lost = (e: Event) => { e.preventDefault(); useApp.getState().say("The graphics card reset the canvas - redrawing…"); }, restored = () => setCtxGen((g) => g + 1);
    cv.addEventListener("webglcontextlost", lost); cv.addEventListener("webglcontextrestored", restored);
    return () => { cv.removeEventListener("webglcontextlost", lost); cv.removeEventListener("webglcontextrestored", restored); };
  }, []);
  useEffect(() => {
    let rd: Renderer;
    try { rd = new Renderer(gl.current!); } catch (e) { setNoGpu((e as Error).message); return; }
    setNoGpu("");
    renderer = rd;
    let said = "";      // a scene that cannot be drawn or posed is said once; the canvas and the clock go on
    const fault = (what: string, e: unknown) => { const m = `${what}: ${(e as Error)?.message ?? e}`; if (m !== said) { said = m; console.error(what, e); useApp.getState().say("⚠ " + m); } };
    const draw = () => { try { drawNow(); } catch (e) { fault("The picture could not be drawn", e); } };
    const drawNow = () => {
      raf.current = 0;
      if (useOrbit.getState().on) return;      // Phase 0.4 fix: the 3D view covers the canvas - no GPU frames under it (redrawn on the way back)
      const s = useApp.getState(), el = box.current!, w = el.clientWidth, h = el.clientHeight, dpr = window.devicePixelRatio || 1, rdpr = dpr * previewScale(s.playing);
      vp.w = w; vp.h = h;
      const st = rd.render(withGhosts(viewAt(s.doc.scene, s.frame)), s.view, w, h, rdpr, undefined, s.time);      // layers outside their in / out points or not soloed are not drawn
      const now = performance.now();
      live.frames.push(now); while (live.frames.length && now - live.frames[0] > 1000) live.frames.shift();
      Object.assign(live, { frameMs: st.ms, fps: live.frames.length, drawn: st.drawn, items: st.items, calls: st.calls, queued: st.queued, pages: st.pages, textures: st.textures });
      overlay(s.doc.scene, w, h, dpr);
    };
    const schedule = () => { if (!raf.current) raf.current = requestAnimationFrame(draw); };
    // tool previews only change the overlay: redraw it alone (no GPU frame) while drawing with a pen / dragging a new shape
    let ovRaf = 0;
    const scheduleOverlay = () => { if (raf.current || ovRaf) return; ovRaf = requestAnimationFrame(() => { ovRaf = 0; const el = box.current!; overlay(useApp.getState().doc.scene, el.clientWidth, el.clientHeight, window.devicePixelRatio || 1); }); };
    (window as unknown as { __t2overlay?: () => void }).__t2overlay = scheduleOverlay;
    rd.onDirty = schedule;
    let had = false;      // the overlay is cleared / redrawn only while it shows something (selection, marquee)
    const overlay = (sc: Scene, w: number, h: number, dpr: number) => {
      const c = ov.current!, s = useApp.getState(), v = s.view, d0 = drag.current;
      const th = toolRef.current?.h, busy = !!th && (th.busy() || !!th.hovers?.());
      { const hn = th?.hint?.() ?? ""; live.toolHint = hn; void hintRef; }      // P1: the tool's hint line
      const fxOn = !toolRef.current && !s.playing && hasFx(sc);      // FX layer pins (Select tool)
      const hov = usePick.getState().hover.filter((q) => !s.selection.includes(q) && sc.nodes[q]);
      const fxM = fxMarks.on && !s.playing;
      const need = fxM || hov.length > 0 || meshView.on || useStudio.getState().on || fxOn || s.selection.length > 0 || d0?.kind === "marquee" || busy || !!snapRef.hit || (s.timeline && !!sc.mods?.length);
      if (!need && !had) return;
      had = need;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      const x = c.getContext("2d")!;
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height);
      if (!need) return;
      x.setTransform(dpr * v.zoom, 0, 0, dpr * v.zoom, dpr * (w / 2 - v.cx * v.zoom), dpr * (h / 2 - v.cy * v.zoom));
      const px = 1 / v.zoom;
      x.strokeStyle = "#4da3ff"; x.lineWidth = 1.5 * px;
      if (hov.length) {      // Phase 0.5 hover: the outline of every shape of what a click would pick (blue) + its name
        let n = 0, lx = Infinity, ly = Infinity; x.save(); x.strokeStyle = "#4da3ff"; x.lineJoin = "round";
        for (const id of hov) for (const q of subtree(sc, id, [])) { const sh = sc.nodes[q]; if (!sh || sh.kind !== "shape" || !sh.visible || ++n > 600) continue; const m = worldAff(sc, sh), k = Math.max(1e-6, Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])));
          x.save(); x.transform(m[0], m[1], m[2], m[3], m[4], m[5]); x.lineWidth = (2 * px) / k; x.stroke(pathOf(sh.geom)); x.restore(); const b = geomBox(sh.geom), c = affApply(m, b.x0, b.y0); lx = Math.min(lx, c[0]); ly = Math.min(ly, c[1]); }
        const nm = sc.nodes[hov[0]]?.name; if (nm && isFinite(lx)) { x.fillStyle = "#4da3ff"; x.font = `bold ${11 * px}px system-ui, sans-serif`; x.fillText(nm, lx, ly - 6 * px); }
        x.restore();
      }
      for (const id of s.selection) {      // a selected group / character: a clear yellow box round all of it (which one you work on)
        const g = sc.nodes[id]; if (!g || g.kind !== "group") continue;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, n = 0;
        for (const q of subtree(sc, id, [])) { const sh = sc.nodes[q]; if (!sh || sh.kind !== "shape" || !sh.visible || ++n > 3000) continue; const m = worldAff(sc, sh), b = geomBox(sh.geom); for (const [a, bb] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const p = affApply(m, a, bb); x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } }
        if (!(x1 > x0)) continue; const pad = 8 * px;
        x.save(); x.fillStyle = "rgba(255,214,60,0.08)"; x.fillRect(x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad); x.strokeStyle = "#ffd63c"; x.lineWidth = 2 * px; x.strokeRect(x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad);
        x.fillStyle = "#ffd63c"; x.font = `bold ${11 * px}px system-ui, sans-serif`; x.fillText(g.name, x0 - pad, y0 - pad - 4 * px); x.restore();
      }
      for (const id of s.selection) {
        const n = sc.nodes[id] as ShapeNode | undefined;
        if (!n || n.kind !== "shape") continue;
        const m = worldAff(sc, n), b = geomBox(n.geom), pad = strokePad(n.stroke) + 2 * px;
        const q = [[b.x0 - pad, b.y0 - pad], [b.x1 + pad, b.y0 - pad], [b.x1 + pad, b.y1 + pad], [b.x0 - pad, b.y1 + pad]].map(([a, bb]) => affApply(m, a, bb));
        x.beginPath(); q.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath(); x.stroke();
        x.fillStyle = "#4da3ff"; for (const p of q) x.fillRect(p[0] - 3 * px, p[1] - 3 * px, 6 * px, 6 * px);
        if (n.stroke?.brush) { x.save(); x.transform(m[0], m[1], m[2], m[3], m[4], m[5]); const k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1; x.lineWidth = (1.5 * px) / k; x.strokeStyle = "#4da3ff"; x.stroke(new Path2D(toD(geomToPaths(n.geom)))); x.restore(); }      // a brush stroke: its path (edit it with the Pen / Curvature pen / Edit points)
      }
      const d = drag.current;
      if (fxOn) drawFxHandles(x, px, sc, s.selection);
      if (meshView.on) drawMeshGrids(x, px, sc, (id) => inCreate(sc, id));      // Create / Views: only this character's grids (a clean slate)
      studioOverlay(x, px, sc); createOverlay(x, px, sc, v, h);
      if (fxM) { drawGuides(x, px, sc, s.selection); drawFxMarks(x, px, sc, s.selection); }
      partHandles.draw(x, px);
      if (busy) th!.overlay(x, px);
      if (snapRef.hit) drawSnap(x, px, snapRef.hit);
      if (s.timeline && sc.mods?.length) drawPhysicsGuides(x, px, sc);
      if (s.timeline && !busy && s.selection.length === 1 && s.doc.scene.anim?.tracks[s.selection[0]]) { const n = sc.nodes[s.selection[0]]; if (n) drawMotionPath(x, px, sc, n, null); }      // the selected object's motion path
      if (d?.kind === "marquee") { x.setLineDash([5 * px, 4 * px]); x.strokeStyle = "#ffffff"; x.lineWidth = px; x.strokeRect(d.wx, d.wy, d.x1 - d.wx, d.y1 - d.wy); x.setLineDash([]); x.fillStyle = "rgba(77,163,255,0.12)"; x.fillRect(d.wx, d.wy, d.x1 - d.wx, d.y1 - d.wy); }
    };
    const unsub = useApp.subscribe((s, p) => { if (s.view !== p.view) preview.moved = performance.now(); if (p.playing && !s.playing) setTimeout(schedule, 30); if (s.doc.scene !== p.doc.scene || s.view !== p.view || s.selection !== p.selection || s.time !== p.time || s.frame !== p.frame) schedule(); if (s.playing && !p.playing) startClock(); });
    // motion preview: while playing, the clock advances every animation frame (each tick redraws through the subscription above)
    let clock = 0;
    let acc = -1;
    const startClock = () => {
      if (clock) return;
      acc = -1;
      let last = performance.now(), slow = 0, sub = false;      // sub = the last picture was between two frames; slow = the screen cannot follow: whole frames only
      const tick = (now: number) => {
        const st = useApp.getState();
        if (!st.playing) { clock = 0; if (sub) { sub = false; st.setFrame(st.frame); } return; }
        const dt = Math.min(0.1, (now - last) / 1000); last = now;
        const A = st.doc.scene.anim;
        try { if (A && st.timeline) {      // the timeline plays: the playhead moves at the scene's fps (loops), the motion clock follows it
          acc = (acc < 0 ? st.frame : acc) + dt * A.fps; if (acc > A.frames) acc = 0;
          slow = slow * 0.9 + (dt > 0.026 ? 0.1 : 0); if (slow < 0.35 && smoothPlay.on) { sub = true; st.showAt(acc); } else if (Math.floor(acc) !== st.frame) { sub = false; st.setFrame(Math.floor(acc)); } else useApp.setState({ time: acc / A.fps });
        } else useApp.setState({ time: st.time + dt });
        } catch (e) { clock = 0; useApp.setState({ playing: false }); fault(`Stopped at frame ${useApp.getState().frame}`, e); return; }
        clock = requestAnimationFrame(tick);
      };
      clock = requestAnimationFrame(tick);
    };
    if (useApp.getState().playing) startClock();
    const ro = new ResizeObserver(schedule); ro.observe(box.current!);
    schedule();
    (window as unknown as { __t2redraw?: () => void }).__t2redraw = schedule;
    return () => { unsub(); if (clock) cancelAnimationFrame(clock); ro.disconnect(); rd.dispose(); renderer = null; if (raf.current) cancelAnimationFrame(raf.current); };
  }, [ctxGen]);

  useEffect(() => {
    // Space: HOLD + drag = pan the canvas; a short TAP = play / pause (Cartoon Animator; K does the same). Not while typing, not in the tools
    // that use Space themselves (Face Puppet, Motion Pilot), not when the timeline has the focus (it plays on its own - it stops the key first)
    const typing = (t: EventTarget | null) => { const el = t as HTMLElement | null; return !!el && (el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable || (el.tagName === "INPUT" && !["checkbox", "radio", "range", "button"].includes((el as HTMLInputElement).type))); };
    const kd = (e: KeyboardEvent) => { if (e.code === "Space" && !(e.target instanceof HTMLInputElement)) { if (!e.repeat) spaceTap.current = { at: performance.now(), used: e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || typing(e.target) || ["fpup", "pilot"].includes(useApp.getState().tool) || !!document.querySelector(".guide-bg, [data-fc-window], .cmp-win, .ced-win, dialog[open]") };
      if (!spaceTap.current.used && (e.target as HTMLElement | null)?.tagName === "BUTTON") e.preventDefault();      // the tap plays; it does not press the button clicked last
      space.current = true; if (box.current) box.current.style.cursor = "grab"; } };
    const ku = (e: KeyboardEvent) => { if (e.code === "Space") { space.current = false; if (box.current) box.current.style.cursor = "";
      const tp = spaceTap.current; spaceTap.current = { at: 0, used: true }; if (!tp.used && performance.now() - tp.at < 400 && !drag.current) { if ((e.target as HTMLElement | null)?.tagName === "BUTTON") e.preventDefault(); useApp.setState((q) => ({ playing: !q.playing })); } } };
    const esc = (e: KeyboardEvent) => {
      const h = toolRef.current?.h, t = e.target as HTMLElement;
      if (h && h.busy() && !(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) && h.key?.(e)) { e.preventDefault(); e.stopImmediatePropagation(); redraw(); return; }
      if (e.key === "Escape" && drag.current) { cancel(); e.stopImmediatePropagation(); }
    };
    window.addEventListener("keydown", esc, true); window.addEventListener("keydown", kd); window.addEventListener("keyup", ku);
    return () => { window.removeEventListener("keydown", esc, true); window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku); };
  }, []);

  const redraw = () => (window as unknown as { __t2redraw?: () => void }).__t2redraw?.();
  const cancel = () => {
    const d = drag.current, s = useApp.getState();
    drag.current = null;
    if (d && (d.kind === "move" || d.kind === "fx")) s.preview(d.base);
    if (d && d.kind === "tool") toolRef.current?.h.cancel();
    if (d && d.kind === "part") partHandles.up();
    redraw();
  };

  const clicks = useRef({ t: 0, x: 0, y: 0, n: 0 });
  const onDown = (e: React.PointerEvent) => {
    { const c = clicks.current, now = performance.now(); c.n = now - c.t < 450 && Math.hypot(e.clientX - c.x, e.clientY - c.y) < 6 ? c.n + 1 : 1; c.t = now; c.x = e.clientX; c.y = e.clientY; }      // pointer-down events carry no click count in Chromium (detail 0): counted here so double-click works in the tools (end a pen line, corner <-> smooth)
    tl.focus = false; if (tl.sel.length) tl.clear();      // keys / Delete act on the canvas again (the key selection is let go)
    const s = useApp.getState(), [wx, wy] = clientToWorld(e.clientX, e.clientY);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    if (space.current) spaceTap.current.used = true;      // Space + a press = pan (or the tool's own Space drag), not a tap
    if (e.button === 0 && space.current) { const sh = handler(); if (sh?.spaceDown?.({ ...ptr(e), detail: 1 })) { drag.current = { kind: "tool" }; overlayOnly(); return; } }      // P3: Space + drag a bone = try it live (Bone Editor)
    if (e.button === 1 || (e.button === 0 && space.current)) { drag.current = { kind: "pan", x: e.clientX, y: e.clientY, cx: s.view.cx, cy: s.view.cy }; e.preventDefault(); return; }
    if (e.button === 2) { const fh = handler(); if (fh?.finish?.() || fh?.context?.({ ...ptr(e), detail: 1 }, e.clientX, e.clientY)) { e.preventDefault(); redraw(); overlayOnly(); } return; }      // P1: right-click = finish what is being drawn (pen path, bone chain...); P3: else the tool's menu (a bone)
    if (e.button !== 0) return;
    const h = handler();
    if (h) { snapRef.scene = s.doc.scene; snapRef.exclude = EDITS_SEL.has(s.tool) ? new Set(s.selection) : new Set(); const p0 = { ...ptr(e), detail: Math.max(e.detail || 0, clicks.current.n) }; drag.current = { kind: "tool" }; h.down(p0); overlayOnly(); return; }
    const fh = hasFx(s.doc.scene) ? hitFx(s.doc.scene, s.selection, wx, wy, 10 / s.view.zoom) : null;      // an FX layer pin / handle: pick + drag it
    if (fh) { if (!s.selection.includes(fh.gid)) s.select([fh.gid]); drag.current = { kind: "fx", base: s.doc.scene, h: fh, from: fxOf(s.doc.scene.nodes[fh.gid])!.p, wx, wy, moved: false }; redraw(); return; }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && partHandles.down(wx, wy, s.view.zoom)) { drag.current = { kind: "part" }; return; }      // 🧩 the picked part's turn / scale handles
    const hit = hitTest(s.doc.scene, wx, wy, 4 / s.view.zoom); useSpr.setState({ hit: hit ?? null, pick: null });
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && partHandles.inside(wx, wy, hit)) { setHover([]); drag.current = { kind: "move", base: s.doc.scene, wx, wy, ids: s.selection, moved: false, tap: hit ? pickIds(s.doc.scene, hit, { alt: false, deep: false }) : [] }; return; }      // inside the picked part's yellow box: a drag is that part's (a foot under its trouser leg; not when a smaller part is under the pointer); a click without a drag picks what is there
    if (hit) {
      const cr = useCreate.getState(), inChar = !!charOf(s.doc.scene, hit) && !(e.ctrlKey || e.metaKey || cr.on);
      const item = pickIds(s.doc.scene, hit, { alt: e.altKey, deep: e.ctrlKey || e.metaKey || cr.on });      // Phase 0.5: on a character a click = the part, Alt+click = the whole character (ui/pick.ts)
      if (e.altKey && !inChar && item.some((id) => s.selection.includes(id))) { s.select(item, "remove"); return; }      // Alt+click a selected part / object = out of the selection (Alt+drag an unselected one = a copy)      // Create: the shape itself, never the whole draft      // its group (Ctrl+click = the shape inside); a generated tree / rock: all its parts
      if (e.shiftKey) { const ch = s.doc.scene.nodes[item[0]]?.parent ?? null; if (ch && partAt(s.doc.scene, item[0]) === item[0] && s.selection.includes(ch)) { s.select([...s.selection.filter((q) => q !== ch), item[0]]); return; } s.select(item, s.selection.includes(item[0]) ? "remove" : "add"); return; }      // (a part of the selected character: the part replaces the whole character)
      if (!item.some((id) => s.selection.includes(id))) s.select(item);
      setHover([]); drag.current = { kind: "move", base: s.doc.scene, wx, wy, ids: useApp.getState().selection, moved: false, alt: e.altKey && !inChar };      // Alt + drag = drag out a copy (on a character Alt picks the whole character)
    } else drag.current = { kind: "marquee", wx, wy, x1: wx, y1: wy, add: e.shiftKey };
  };
  // the part of a character a hit belongs to (the character's child it is in), or null
  const partAt = (sc: Scene, hit: string): string | null => { for (let n = sc.nodes[hit]; n && n.parent; n = sc.nodes[n.parent]) { const par = sc.nodes[n.parent]; if (par?.kind === "group" && (par.extra as { rig?: unknown } | undefined)?.rig) return n.id; } return null; };
  // double-click (Select tool) = edit this object's points: the shape itself, even inside a group / imported SVG / generated item; Esc = back
  const onDbl = (e: React.MouseEvent) => {
    const s = useApp.getState(), poseTool = s.tool === "bones" && performance.now() - lastPin.t > 450;      // the Pose tool (active once a character is picked) lets double-click open a part; a hand / foot pin double-click doesn't
    if ((handler() && !poseTool) || e.shiftKey || !activeMode()?.tools.some((q) => q.id === "direct")) return;
    const [wx, wy] = clientToWorld(e.clientX, e.clientY), hit = hitTest(s.doc.scene, wx, wy, 4 / s.view.zoom); if (!hit) return;
    if (s.tool === "select" && activeMode()?.id === "character") {      // Character mode, Select tool: double-click a character = its Character Editor
      for (let q: SceneNode | undefined = s.doc.scene.nodes[hit]; q; q = q.parent ? s.doc.scene.nodes[q.parent] : undefined) if ((q.extra as { rig?: unknown } | undefined)?.rig) { (window as unknown as { __t2openCharEditor?: (id: string) => void }).__t2openCharEditor?.(q.id); return; }
    }
    let top = hit; for (let q = s.doc.scene.nodes[hit]; q?.parent && s.doc.scene.nodes[q.parent]; q = s.doc.scene.nodes[q.parent]) top = q.parent;
    if ((s.doc.scene.nodes[top]?.extra as { card?: unknown } | undefined)?.card) { s.select([top]); (document.querySelector(".card-title, .card-body") as HTMLInputElement | null)?.focus(); return; }      // a card: edit its text
    const par = s.doc.scene.nodes[hit]?.parent; if (par && (s.doc.scene.nodes[par]?.extra as { tm?: unknown } | undefined)?.tm) { s.select([par]); (document.querySelector(".tm-text") as HTMLTextAreaElement | null)?.focus(); return; }      // a Text motion block: edit its text
    if (par && (s.doc.scene.nodes[par]?.extra as { face?: unknown } | undefined)?.face && hit === par + "~Head") { s.select([hit]); s.setTool("liquify"); s.say("Reshape the head: brush over it (Liquify: push, twirl, pucker, bloat; [ ] = size) - it stays part of the face rig"); return; }      // face rig: double-click the head = Liquify
    s.select([hit]); s.setTool("direct"); s.say("Editing points: drag points / handles, the Pen adds or removes points, Esc = back to Select");
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.kind === "tool") {      // tool hover / drag: every coalesced sample (tablets report many per frame)
      const h = handler();
      if (!h) {      // Phase 0.5: the Select tool's hover = the outline of what a click picks (part / Alt = character / Ctrl = shape)
        if (!d) { const s = useApp.getState(); if (s.playing) return; const [wx, wy] = clientToWorld(e.clientX, e.clientY), hit = hitTest(s.doc.scene, wx, wy, 4 / s.view.zoom);
          if (setHover(partHandles.inside(wx, wy, hit) && !e.altKey && !e.ctrlKey && !e.metaKey ? [] : hit ? pickIds(s.doc.scene, hit, { alt: e.altKey, deep: e.ctrlKey || e.metaKey || useCreate.getState().on }) : [])) overlayOnly(); }
        return;
      }
      const ne = e.nativeEvent as PointerEvent, list = ne.getCoalescedEvents ? ne.getCoalescedEvents() : [];
      const p = ptr(e), samples = list.length ? list.map((q) => ptr({ clientX: q.clientX, clientY: q.clientY, shiftKey: q.shiftKey, altKey: q.altKey, pressure: q.pressure, pointerType: q.pointerType, detail: 0, buttons: q.buttons, tiltX: q.tiltX, tiltY: q.tiltY, twist: q.twist, tangentialPressure: q.tangentialPressure })) : [p];
      h.move(p, samples);
      if (d && e.buttons === 0) { onUp(e); return; }
      overlayOnly();
      return;
    }
    if (e.buttons === 0) { onUp(e); return; }
    const s = useApp.getState(), [wx, wy] = clientToWorld(e.clientX, e.clientY);
    if (d.kind === "part") partHandles.move(wx, wy, e.shiftKey);
    else if (d.kind === "pan") s.setView({ cx: d.cx - (e.clientX - d.x) / s.view.zoom, cy: d.cy - (e.clientY - d.y) / s.view.zoom });
    else if (d.kind === "move") {      // moving with the Select tool: the pointer snaps (to other shapes' points / edges / guides)
      if (d.alt && !d.orig) { const r = duplicateNodes(d.base, d.ids, 0, 0); if (r.ids.length) { d.orig = d.base; d.base = r.scene; d.ids = r.ids; s.select(r.ids); } }      // the copy is what moves; the original stays
      d.moved = true; let mx = wx, my = wy;
      const h = snapOpts.on ? snapAt(d.base, wx, wy, s.view.zoom, new Set(d.ids)) : null; snapRef.hit = h; if (h) { mx = h.x; my = h.y; }
      s.preview(moveBy(d.base, d.ids, mx - d.wx, my - d.wy));
    }
    else if (d.kind === "marquee") { d.x1 = wx; d.y1 = wy; redraw(); }
    else if (d.kind === "fx") { d.moved = true; s.preview(setFx(d.base, d.h.gid, dragFxHandle(d.base, d.h, d.from, wx, wy, wx - d.wx, wy - d.wy))); }
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current, s = useApp.getState();
    drag.current = null; snapRef.scene = null; snapRef.exclude = new Set(); snapRef.hit = null;
    if (!d) return;
    if (d.kind === "part") { partHandles.up(); redraw(); return; }
    if (d.kind === "move" && d.tap && !d.moved) { if (!d.tap.length || !d.tap.some((q) => s.selection.includes(q))) s.select(d.tap); redraw(); return; }
    if (d.kind === "move") { if (d.moved) { s.commitFrom(d.orig ?? d.base, d.orig ? "Copy (Alt + drag)" : "Move"); if (d.orig) s.say(`Copied ${d.ids.length} item${d.ids.length > 1 ? "s" : ""} (Alt + drag)`); } }
    else if (d.kind === "fx") { if (d.moved) s.commitFrom(d.base, d.h.h === "move" ? "Move FX layer" : "FX layer handle"); redraw(); }
    else if (d.kind === "marquee") {
      const small = Math.abs(d.x1 - d.wx) * s.view.zoom < 3 && Math.abs(d.y1 - d.wy) * s.view.zoom < 3;
      if (small) { if (!d.add) s.select([]); } else s.select(inBox(s.doc.scene, { x0: d.wx, y0: d.wy, x1: d.x1, y1: d.y1 }), d.add ? "add" : "set");
      redraw();
    } else if (d.kind === "tool") { toolRef.current?.h.up(ptr(e)); redraw(); }
  };
  const onWheel = (e: React.WheelEvent) => {
    const wh = e.ctrlKey ? undefined : handler(); if (wh?.wheel?.({ ...ptr({ clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey, altKey: e.altKey, pressure: 0, pointerType: "mouse", detail: 0, buttons: 0 }) }, e.deltaY)) { redraw(); return; }
    const s = useApp.getState(), [wx, wy] = clientToWorld(e.clientX, e.clientY);
    const z = Math.min(64, Math.max(0.02, s.view.zoom * Math.pow(1.0015, -e.deltaY)));
    const r = box.current!.getBoundingClientRect(), ox = e.clientX - r.left - r.width / 2, oy = e.clientY - r.top - r.height / 2;
    s.setView({ zoom: z, cx: wx - ox / z, cy: wy - oy / z });
  };

  const [, mounted] = useState(0); useEffect(() => mounted(1), []);      // K2a: the canvas can mount again (the editor's Create step borrows it): one more render so the floating widgets get its box
  return (
    <div className={"t2-viewport" + (toolDef?.handler ? " tool-on" : "")} ref={box} onPointerDown={onDown} onPointerMove={onMove} onPointerLeave={() => { if (setHover([])) overlayOnly(); }} onPointerUp={onUp} onDoubleClick={onDbl} onWheel={onWheel} onContextMenu={(e) => e.preventDefault()}
      onDragOver={(e) => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }}
      onDrop={(e) => { const files = [...e.dataTransfer.files]; if (!files.length) return; e.preventDefault(); const [wx, wy] = clientToWorld(e.clientX, e.clientY), h = handler();      // P3: drop a PNG / SVG on the canvas = import it there (on a bone in the Bone Editor = Add Image)
        if (h?.dropFiles?.(files, { wx, wy, shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey, pressure: 0, pen: false, detail: 1, zoom: useApp.getState().view.zoom, buttons: 0 })) return; void importFiles(files, [wx, wy]); }}>
      <canvas ref={gl} className="t2-gl" />
      <canvas ref={ov} className="t2-overlay" />
      {noGpu ? <div className="t2-guard whole nogpu" role="alert"><b>⚠ The canvas could not start</b><p>{noGpu}</p><p className="dim">It needs WebGL 2 of the graphics card. Close other programs that use it, or update the graphics driver, then try again.</p><div className="row"><button onClick={() => setCtxGen((g) => g + 1)}>Try again</button></div></div> : null}
    </div>
  );
}
