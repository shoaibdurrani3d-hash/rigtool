import { useEffect, useRef, useState } from "react";
import { cameraStateAt } from "../engine/camera";
import { evalKeys } from "../engine/keys";
import { getImage, renderFrame, type CharHit } from "../engine/render";
import type { CharacterLayer } from "../engine/types";
import { useStore } from "./store";

// Editor view: shows the comp frame fitted into the panel, with zoom/pan.
export default function Viewport() {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const hits = useRef<CharHit[]>([]);
  const view = useRef({ zoom: 1, panX: 0, panY: 0, fit: 1, ox: 0, oy: 0 });
  const [size, setSize] = useState({ w: 800, h: 450 });
  const project = useStore((s) => s.project);
  const time = useStore((s) => s.time);
  const selection = useStore((s) => s.selection);
  const cameraMode = useStore((s) => s.cameraMode);
  const [, force] = useState(0);

  useEffect(() => {
    const ro = new ResizeObserver(() => {
      const r = wrap.current!.getBoundingClientRect();
      setSize({ w: Math.max(100, Math.floor(r.width)), h: Math.max(100, Math.floor(r.height)) });
    });
    ro.observe(wrap.current!);
    return () => ro.disconnect();
  }, []);

  // redraw
  useEffect(() => {
    const c = cv.current!, dpr = window.devicePixelRatio || 1;
    c.width = size.w * dpr; c.height = size.h * dpr;
    const ctx = c.getContext("2d")!;
    const v = view.current;
    v.fit = Math.min((size.w - 40) / project.width, (size.h - 40) / project.height);
    const sc = v.fit * v.zoom;
    v.ox = (size.w - project.width * sc) / 2 + v.panX;
    v.oy = (size.h - project.height * sc) / 2 + v.panY;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#1b1d22"; ctx.fillRect(0, 0, size.w, size.h);
    ctx.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * v.ox, dpr * v.oy);
    // checkerboard for transparent backgrounds
    if (!project.background) {
      ctx.fillStyle = "#ccc"; ctx.fillRect(0, 0, project.width, project.height);
      ctx.fillStyle = "#eee";
      for (let y = 0; y < project.height; y += 40) for (let x = (y / 40) % 2 ? 40 : 0; x < project.width; x += 80) ctx.fillRect(x, y, 40, 40);
    }
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, project.width, project.height); ctx.clip();
    hits.current = renderFrame(ctx, project, time, { selection, guides: true, transparent: !project.background });
    ctx.restore();
    ctx.strokeStyle = "#555"; ctx.lineWidth = 1 / sc; ctx.strokeRect(0, 0, project.width, project.height);
  }, [project, time, selection, size, cameraMode]);

  // images load async: redraw when they arrive
  useEffect(() => {
    const pending = project.layers.filter((l) => l.kind === "image" && !getImage(l.src));
    if (pending.length) { const id = setTimeout(() => force((n) => n + 1), 150); return () => clearTimeout(id); }
  });

  function toComp(e: React.MouseEvent | React.WheelEvent) {
    const r = cv.current!.getBoundingClientRect(), v = view.current, sc = v.fit * v.zoom;
    return { x: (e.clientX - r.left - v.ox) / sc, y: (e.clientY - r.top - v.oy) / sc };
  }
  function pick(x: number, y: number): string | null {
    let best: string | null = null, bd = 1e9;
    for (const h of hits.current) {
      const pts = Object.values(h.joints);
      for (const p of pts) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = h.id; } }
    }
    return bd < 60 ? best : null;
  }

  // Drags edit the project live; on release the whole drag becomes one undo step.
  const drag = useRef<{ mode: string; x: number; y: number; cx: number; cy: number; id?: string; cam?: ReturnType<typeof cameraStateAt> } | null>(null);
  const dragBase = useRef<typeof project | null>(null);
  function begin(d: NonNullable<typeof drag.current>) { drag.current = d; dragBase.current = useStore.getState().project; }
  function live(fn: (p: typeof project) => void) {
    const temp = structuredClone(useStore.getState().project);
    fn(temp);
    useStore.setState({ project: temp });
  }
  function finish() {
    const d = drag.current, base = dragBase.current;
    drag.current = null; dragBase.current = null;
    if (!d || d.mode === "pan" || !base) return;
    const final = useStore.getState().project;
    if (final === base) return;
    useStore.setState({ project: base });
    useStore.getState().commit((p) => { Object.assign(p, structuredClone(final)); });
  }
  function onDown(e: React.MouseEvent) {
    const s = useStore.getState();
    const p = toComp(e);
    if (e.button === 1 || e.button === 2) { drag.current = { mode: "pan", x: e.clientX, y: e.clientY, cx: view.current.panX, cy: view.current.panY }; return; }
    if (s.cameraMode) { begin({ mode: e.shiftKey ? "campan" : "orbit", x: e.clientX, y: e.clientY, cx: 0, cy: 0, cam: cameraStateAt(s.project.camera, s.time) }); return; }
    const id = pick(p.x, p.y);
    s.select(id);
    if (id) {
      const L = s.project.layers.find((l) => l.id === id) as CharacterLayer;
      begin({ mode: e.altKey ? "z" : "move", x: e.clientX, y: e.clientY, cx: evalKeys(L.x, s.time, 0), cy: evalKeys(L.z, s.time, 0), id });
    }
  }
  function onMove(e: React.MouseEvent) {
    const d = drag.current;
    if (!d) return;
    const s = useStore.getState(), v = view.current, sc = v.fit * v.zoom;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (d.mode === "pan") { v.panX = d.cx + dx; v.panY = d.cy + dy; force((n) => n + 1); return; }
    if (d.mode === "orbit" && d.cam) { liveCamera({ yaw: d.cam.yaw - dx * 0.3, pitch: Math.max(-80, Math.min(80, d.cam.pitch + dy * 0.3)) }); return; }
    if (d.mode === "campan" && d.cam) { liveCamera({ tx: d.cam.tx - dx / sc, ty: d.cam.ty - dy / sc }); return; }
    if ((d.mode === "move" || d.mode === "z") && d.id) {
      live((temp) => {
        const T = temp.layers.find((l) => l.id === d.id) as CharacterLayer | undefined;
        if (!T) return;
        if (d.mode === "move") T.x = setStatic(T.x, s.time, d.cx + dx / sc);
        else T.z = setStatic(T.z, s.time, d.cy - dy * 3);
      });
    }
  }
  function liveCamera(patch: Record<string, number>) {
    const t = useStore.getState().time;
    live((temp) => {
      for (const k of Object.keys(patch)) {
        const keys = (temp.camera.keys as Record<string, { t: number; v: number }[] | undefined>)[k];
        if (keys && keys.length) (temp.camera.keys as Record<string, unknown>)[k] = setStatic(keys, t, patch[k]);
        else (temp.camera.base as unknown as Record<string, number>)[k] = patch[k];
      }
    });
  }
  const wheelTimer = useRef<number | null>(null);
  function onWheel(e: React.WheelEvent) {
    const s = useStore.getState();
    if (s.cameraMode) {
      if (!drag.current) begin({ mode: "wheel", x: 0, y: 0, cx: 0, cy: 0 });
      const st = cameraStateAt(s.project.camera, s.time);
      liveCamera({ dist: Math.max(50, st.dist * (e.deltaY > 0 ? 1.08 : 1 / 1.08)) });
      if (wheelTimer.current) clearTimeout(wheelTimer.current);
      wheelTimer.current = window.setTimeout(finish, 300);
      return;
    }
    const v = view.current;
    v.zoom = Math.max(0.1, Math.min(8, v.zoom * (e.deltaY > 0 ? 1 / 1.1 : 1.1)));
    force((n) => n + 1);
  }

  return (
    <div className={"viewport" + (cameraMode ? " cam" : "")} ref={wrap}>
      <canvas ref={cv} style={{ width: size.w, height: size.h }} onMouseDown={onDown} onMouseMove={onMove} onMouseUp={finish} onMouseLeave={finish} onContextMenu={(e) => e.preventDefault()} onWheel={onWheel} onDoubleClick={() => { view.current = { ...view.current, zoom: 1, panX: 0, panY: 0 }; force((n) => n + 1); }} />
      <div className="vp-hint">{cameraMode ? "Camera: drag = orbit · Shift+drag = pan · wheel = dolly · C to exit" : "Click a character to select · drag to move · Alt+drag = depth · wheel = zoom · double-click = fit"}</div>
    </div>
  );
}

function setStatic(keys: { t: number; v: number; ease?: string }[], t: number, v: number) {
  if (keys.length <= 1) return [{ t: 0, v, ease: keys[0]?.ease as never }];
  const out = keys.filter((k) => Math.abs(k.t - t) > 1e-4);
  out.push({ t, v, ease: "smooth" as never });
  return out.sort((a, b) => a.t - b.t) as never;
}
