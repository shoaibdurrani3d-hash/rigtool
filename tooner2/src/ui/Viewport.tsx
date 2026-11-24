// The viewport: GPU canvas (Renderer) + a light 2D overlay (frame border, selection, marquee). Draws only when something changed.
// Mouse: middle drag or Space + drag = pan, wheel = zoom at the cursor, click = select (Shift = toggle), drag on a shape = move,
// drag on empty space = marquee (Shift = add), shape tools = drag to create. Esc during a drag cancels it. Pointer capture keeps drags alive outside the canvas.
import { useEffect, useRef } from "react";
import { addNodes, moveBy } from "../core/doc";
import { affApply, geomBox, strokePad, worldAff } from "../core/geom";
import type { Scene, ShapeNode } from "../core/types";
import { Renderer } from "../render/renderer";
import { activeMode } from "../modes/registry";
import { hitTest, inBox } from "./hit";
import { live, useApp, vp } from "./store";

type Drag =
  | { kind: "pan"; x: number; y: number; cx: number; cy: number }
  | { kind: "move"; base: Scene; wx: number; wy: number; ids: string[]; moved: boolean }
  | { kind: "marquee"; wx: number; wy: number; x1: number; y1: number; add: boolean }
  | { kind: "create"; base: Scene; wx: number; wy: number; tool: string };

export let renderer: Renderer | null = null;
export const clientToWorld = (cx: number, cy: number) => { const r = document.querySelector(".t2-viewport")!.getBoundingClientRect(), v = useApp.getState().view; return [v.cx + (cx - r.left - r.width / 2) / v.zoom, v.cy + (cy - r.top - r.height / 2) / v.zoom]; };
export const worldToClient = (wx: number, wy: number) => { const r = document.querySelector(".t2-viewport")!.getBoundingClientRect(), v = useApp.getState().view; return [r.left + r.width / 2 + (wx - v.cx) * v.zoom, r.top + r.height / 2 + (wy - v.cy) * v.zoom]; };

export default function Viewport() {
  const box = useRef<HTMLDivElement>(null), gl = useRef<HTMLCanvasElement>(null), ov = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null), space = useRef(false), raf = useRef(0);

  useEffect(() => {
    let rd: Renderer;
    try { rd = new Renderer(gl.current!); } catch (e) { useApp.getState().say("Cannot start the GPU renderer: " + (e as Error).message); return; }
    renderer = rd;
    const draw = () => {
      raf.current = 0;
      const s = useApp.getState(), el = box.current!, w = el.clientWidth, h = el.clientHeight, dpr = window.devicePixelRatio || 1;
      vp.w = w; vp.h = h;
      const st = rd.render(s.doc.scene, s.view, w, h, dpr);
      const now = performance.now();
      live.frames.push(now); while (live.frames.length && now - live.frames[0] > 1000) live.frames.shift();
      Object.assign(live, { frameMs: st.ms, fps: live.frames.length, drawn: st.drawn, items: st.items, calls: st.calls, queued: st.queued, pages: st.pages, textures: st.textures });
      overlay(s.doc.scene, w, h, dpr);
    };
    const schedule = () => { if (!raf.current) raf.current = requestAnimationFrame(draw); };
    rd.onDirty = schedule;
    let had = false;      // the overlay is cleared / redrawn only while it shows something (selection, marquee)
    const overlay = (sc: Scene, w: number, h: number, dpr: number) => {
      const c = ov.current!, s = useApp.getState(), v = s.view, d0 = drag.current;
      const need = s.selection.length > 0 || d0?.kind === "marquee";
      if (!need && !had) return;
      had = need;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      const x = c.getContext("2d")!;
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height);
      if (!need) return;
      x.setTransform(dpr * v.zoom, 0, 0, dpr * v.zoom, dpr * (w / 2 - v.cx * v.zoom), dpr * (h / 2 - v.cy * v.zoom));
      const px = 1 / v.zoom;
      x.strokeStyle = "#4da3ff"; x.lineWidth = 1.5 * px;
      for (const id of s.selection) {
        const n = sc.nodes[id] as ShapeNode | undefined;
        if (!n || n.kind !== "shape") continue;
        const m = worldAff(sc, n), b = geomBox(n.geom), pad = strokePad(n.stroke) + 2 * px;
        const q = [[b.x0 - pad, b.y0 - pad], [b.x1 + pad, b.y0 - pad], [b.x1 + pad, b.y1 + pad], [b.x0 - pad, b.y1 + pad]].map(([a, bb]) => affApply(m, a, bb));
        x.beginPath(); q.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath(); x.stroke();
        x.fillStyle = "#4da3ff"; for (const p of q) x.fillRect(p[0] - 3 * px, p[1] - 3 * px, 6 * px, 6 * px);
      }
      const d = drag.current;
      if (d?.kind === "marquee") { x.setLineDash([5 * px, 4 * px]); x.strokeStyle = "#ffffff"; x.lineWidth = px; x.strokeRect(d.wx, d.wy, d.x1 - d.wx, d.y1 - d.wy); x.setLineDash([]); x.fillStyle = "rgba(77,163,255,0.12)"; x.fillRect(d.wx, d.wy, d.x1 - d.wx, d.y1 - d.wy); }
    };
    const unsub = useApp.subscribe((s, p) => { if (s.doc.scene !== p.doc.scene || s.view !== p.view || s.selection !== p.selection) schedule(); });
    const ro = new ResizeObserver(schedule); ro.observe(box.current!);
    schedule();
    (window as unknown as { __t2redraw?: () => void }).__t2redraw = schedule;
    return () => { unsub(); ro.disconnect(); rd.dispose(); renderer = null; if (raf.current) cancelAnimationFrame(raf.current); };
  }, []);

  useEffect(() => {
    const kd = (e: KeyboardEvent) => { if (e.code === "Space" && !(e.target instanceof HTMLInputElement)) { space.current = true; if (box.current) box.current.style.cursor = "grab"; } };
    const ku = (e: KeyboardEvent) => { if (e.code === "Space") { space.current = false; if (box.current) box.current.style.cursor = ""; } };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && drag.current) { cancel(); e.stopImmediatePropagation(); } };
    window.addEventListener("keydown", esc, true); window.addEventListener("keydown", kd); window.addEventListener("keyup", ku);
    return () => { window.removeEventListener("keydown", esc, true); window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku); };
  }, []);

  const redraw = () => (window as unknown as { __t2redraw?: () => void }).__t2redraw?.();
  const cancel = () => {
    const d = drag.current, s = useApp.getState();
    drag.current = null;
    if (d && (d.kind === "move" || d.kind === "create")) s.preview(d.base);
    redraw();
  };

  const onDown = (e: React.PointerEvent) => {
    const s = useApp.getState(), [wx, wy] = clientToWorld(e.clientX, e.clientY);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    if (e.button === 1 || (e.button === 0 && space.current)) { drag.current = { kind: "pan", x: e.clientX, y: e.clientY, cx: s.view.cx, cy: s.view.cy }; e.preventDefault(); return; }
    if (e.button !== 0) return;
    const tool = activeMode()?.tools.find((t) => t.id === s.tool);
    if (tool?.create) { drag.current = { kind: "create", base: s.doc.scene, wx, wy, tool: tool.id }; return; }
    const hit = hitTest(s.doc.scene, wx, wy, 4 / s.view.zoom);
    if (hit) {
      if (e.shiftKey) { s.select([hit], "toggle"); return; }
      if (!s.selection.includes(hit)) s.select([hit]);
      drag.current = { kind: "move", base: s.doc.scene, wx, wy, ids: useApp.getState().selection, moved: false };
    } else drag.current = { kind: "marquee", wx, wy, x1: wx, y1: wy, add: e.shiftKey };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (e.buttons === 0) { onUp(e); return; }
    const s = useApp.getState(), [wx, wy] = clientToWorld(e.clientX, e.clientY);
    if (d.kind === "pan") s.setView({ cx: d.cx - (e.clientX - d.x) / s.view.zoom, cy: d.cy - (e.clientY - d.y) / s.view.zoom });
    else if (d.kind === "move") { d.moved = true; s.preview(moveBy(d.base, d.ids, wx - d.wx, wy - d.wy)); }
    else if (d.kind === "marquee") { d.x1 = wx; d.y1 = wy; redraw(); }
    else if (d.kind === "create") {
      const n = activeMode()?.tools.find((t) => t.id === d.tool)?.create?.(d.wx, d.wy, wx, wy, e.shiftKey);
      s.preview(n ? addNodes(d.base, [{ ...n, id: "__creating" }]) : d.base);
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current, s = useApp.getState();
    drag.current = null;
    if (!d) return;
    const [wx, wy] = clientToWorld(e.clientX, e.clientY);
    if (d.kind === "move") { if (d.moved) s.commitFrom(d.base, "Move"); }
    else if (d.kind === "marquee") {
      const small = Math.abs(d.x1 - d.wx) * s.view.zoom < 3 && Math.abs(d.y1 - d.wy) * s.view.zoom < 3;
      if (small) { if (!d.add) s.select([]); } else s.select(inBox(s.doc.scene, { x0: d.wx, y0: d.wy, x1: d.x1, y1: d.y1 }), d.add ? "add" : "set");
      redraw();
    } else if (d.kind === "create") {
      const tool = activeMode()?.tools.find((t) => t.id === d.tool);
      const tiny = Math.hypot(wx - d.wx, wy - d.wy) * s.view.zoom < 4;
      const n = tool?.create?.(d.wx, d.wy, tiny ? d.wx + 160 : wx, tiny ? d.wy + 120 : wy, e.shiftKey);
      s.preview(d.base);
      if (n) { s.setScene(addNodes(d.base, [n]), "Add " + n.name); s.select([n.id]); }
    }
  };
  const onWheel = (e: React.WheelEvent) => {
    const s = useApp.getState(), [wx, wy] = clientToWorld(e.clientX, e.clientY);
    const z = Math.min(64, Math.max(0.02, s.view.zoom * Math.pow(1.0015, -e.deltaY)));
    const r = box.current!.getBoundingClientRect(), ox = e.clientX - r.left - r.width / 2, oy = e.clientY - r.top - r.height / 2;
    s.setView({ zoom: z, cx: wx - ox / z, cy: wy - oy / z });
  };

  return (
    <div className="t2-viewport" ref={box} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onWheel={onWheel} onContextMenu={(e) => e.preventDefault()}>
      <canvas ref={gl} className="t2-gl" />
      <canvas ref={ov} className="t2-overlay" />
    </div>
  );
}
