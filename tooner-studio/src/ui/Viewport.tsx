import { useEffect, useRef, useState } from "react";
import { cameraStateAt, makeProjector } from "../engine/camera";
import { evalKeys } from "../engine/keys";
import { getImage, placementOf, renderFrame, type CharHit } from "../engine/render";
import { restAffine } from "../rig/rigpose";
import { BONES, JOINT_LABEL } from "../rig/bones";
import { newShapeLayer, worldToLocal } from "../engine/shapes";
import type { CharacterLayer, Project, RigLayer, ShapeLayer } from "../engine/types";
import { flatten, node, pointAt } from "../vector/geom";
import { newStroke, widthAt, type StrokeStyle } from "../vector/stroke";
import { useStore } from "./store";
import {
  activeStrokeIndex, addNodeAt, appendPenNode, drawOverlay, hitShape, makeShapeLayer, moveNodes, pickNode, pickSegment,
  planePoint, screenPaths, setHandle, shapeFromDrag, shapeOf, SHAPE_TOOLS, toggleSmooth, widthHit, type NodeHit
} from "./vectorTools";

type Drag = {
  mode: string; x: number; y: number; cx: number; cy: number; id?: string;
  cam?: ReturnType<typeof cameraStateAt>; w0?: [number, number]; hit?: NodeHit; si?: number; wi?: number; z?: number;
};

// Editor view: shows the comp frame fitted into the panel, with zoom/pan and the editing tools.
export default function Viewport() {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const hits = useRef<CharHit[]>([]);
  const view = useRef({ zoom: 1, panX: 0, panY: 0, fit: 1, ox: 0, oy: 0 });
  const pen = useRef<string | null>(null);        // shape layer being drawn with the pen
  const [size, setSize] = useState({ w: 800, h: 450 });
  const project = useStore((s) => s.project);
  const time = useStore((s) => s.time);
  const selection = useStore((s) => s.selection);
  const cameraMode = useStore((s) => s.cameraMode);
  const tool = useStore((s) => s.tool);
  const multi = useStore((s) => s.multi);
  const nodeSel = useStore((s) => s.nodeSel);
  const activeItem = useStore((s) => s.activeItem);
  const rigEdit = useStore((s) => s.rigEdit);
  const [, force] = useState(0);

  useEffect(() => {
    const ro = new ResizeObserver(() => {
      const r = wrap.current!.getBoundingClientRect();
      setSize({ w: Math.max(100, Math.floor(r.width)), h: Math.max(100, Math.floor(r.height)) });
    });
    ro.observe(wrap.current!);
    return () => ro.disconnect();
  }, []);

  // finish the pen path on Enter / Esc / tool change
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === "Escape") pen.current = null; };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => { if (tool !== "pen") pen.current = null; }, [tool]);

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
    if (!project.background) {
      ctx.fillStyle = "#ccc"; ctx.fillRect(0, 0, project.width, project.height);
      ctx.fillStyle = "#eee";
      for (let y = 0; y < project.height; y += 40) for (let x = (y / 40) % 2 ? 40 : 0; x < project.width; x += 80) ctx.fillRect(x, y, 40, 40);
    }
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, project.width, project.height); ctx.clip();
    hits.current = renderFrame(ctx, project, time, { selection, guides: true, transparent: !project.background, rigEdit });
    ctx.restore();
    drawOverlay(ctx, project, time, tool, selection, multi, nodeSel, activeItem, sc);
    if (rigEdit) drawRigOverlay(ctx, hits.current.find((h) => h.id === rigEdit), sc);
    ctx.strokeStyle = "#555"; ctx.lineWidth = 1 / sc; ctx.strokeRect(0, 0, project.width, project.height);
  }, [project, time, selection, size, cameraMode, tool, multi, nodeSel, activeItem, rigEdit]);

  useEffect(() => {
    const pending = project.layers.filter((l) => l.kind === "image" && !getImage(l.src));
    if (pending.length) { const id = setTimeout(() => force((n) => n + 1), 150); return () => clearTimeout(id); }
  });

  const sc = () => view.current.fit * view.current.zoom;
  function toComp(e: React.MouseEvent | React.WheelEvent) {
    const r = cv.current!.getBoundingClientRect(), v = view.current;
    return { x: (e.clientX - r.left - v.ox) / sc(), y: (e.clientY - r.top - v.oy) / sc() };
  }
  // topmost layer under the point (shapes by outline/fill, characters by joints)
  function pick(x: number, y: number): string | null {
    const tol = 8 / sc();
    for (let i = hits.current.length - 1; i >= 0; i--) {
      const h = hits.current[i];
      if (h.kind === "shape" && h.shape) { if (hitShape(h.shape, x, y, tol)) return h.id; continue; }
      if (h.kind === "rig" && h.box && x >= h.box[0] - tol && x <= h.box[2] + tol && y >= h.box[1] - tol && y <= h.box[3] + tol) return h.id;
      for (const p of Object.values(h.joints)) if (Math.hypot(p.x - x, p.y - y) < 45) return h.id;
    }
    return null;
  }

  // Drags edit the project live; on release the whole drag becomes one undo step.
  const drag = useRef<Drag | null>(null);
  const dragBase = useRef<Project | null>(null);
  function begin(d: Drag) { drag.current = d; dragBase.current = useStore.getState().project; }
  function live(fn: (p: Project) => void, fromBase = false) {
    const src = fromBase && dragBase.current ? dragBase.current : useStore.getState().project;
    const temp = structuredClone(src);
    fn(temp);
    useStore.setState({ project: temp });
  }
  function finish() {
    const d = drag.current, base = dragBase.current;
    drag.current = null; dragBase.current = null;
    if (!d || d.mode === "pan" || !base) return;
    if (d.mode === "shape" && !d.id) {
      // a click without dragging: default-size shape
      const s = useStore.getState();
      const w = d.w0!;
      const L = makeShapeLayer(s.tool, s.project, w[0] - 60, w[1] - 60, w[0] + 60, w[1] + 60, 0, true);
      s.commit((p) => { p.layers.push(L); });
      s.select(L.id);
      return;
    }
    const final = useStore.getState().project;
    if (final === base) return;
    useStore.setState({ project: base });
    useStore.getState().commit((p) => { Object.assign(p, structuredClone(final)); });
  }
  const findShape = (p: Project, id?: string) => p.layers.find((l) => l.id === id) as ShapeLayer | undefined;

  function onDown(e: React.MouseEvent) {
    const s = useStore.getState();
    const p = toComp(e), t = s.time, P = s.project;
    if (e.button === 1 || e.button === 2) { drag.current = { mode: "pan", x: e.clientX, y: e.clientY, cx: view.current.panX, cy: view.current.panY }; return; }
    if (s.cameraMode) { begin({ mode: e.shiftKey ? "campan" : "orbit", x: e.clientX, y: e.clientY, cx: 0, cy: 0, cam: cameraStateAt(P.camera, t) }); return; }
    const tool = s.tool;

    if (tool === "pen") {
      const cur = shapeOf(P, pen.current);
      const z = cur ? cur.z : 0;
      const w = planePoint(P, t, p.x, p.y, z);
      if (!w) return;
      if (!cur) {
        const L = newShapeLayer("Path " + (P.layers.filter((l) => l.kind === "shape").length + 1), w[0], w[1], 0, [{ closed: false, nodes: [node(0, 0)] }], { items: [newStroke("#141414", 6)] });
        s.commit((q) => { q.layers.push(L); });
        s.select(L.id); s.setNodeSel(["0:0"]);
        pen.current = L.id;
        begin({ mode: "penhandle", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: L.id, z });
        return;
      }
      const sp = screenPaths(P, t, cur);
      const last = cur.paths.length - 1, first = sp?.paths[last]?.nodes[0];
      if (first && cur.paths[last].nodes.length >= 2 && Math.hypot(first.x - p.x, first.y - p.y) < 9 / sc()) {
        s.commit((q) => { const L = findShape(q, cur.id); if (L) L.paths[last].closed = true; });
        pen.current = null;
        return;
      }
      begin({ mode: "penhandle", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: cur.id, z });
      const lp = worldToLocal(cur, w[0], w[1]);
      live((q) => { const L = findShape(q, cur.id); if (L) appendPenNode(L, lp[0], lp[1]); });
      s.setNodeSel([last + ":" + cur.paths[last].nodes.length]);
      return;
    }

    if (SHAPE_TOOLS.includes(tool)) {
      const w = planePoint(P, t, p.x, p.y, 0);
      if (w) begin({ mode: "shape", x: e.clientX, y: e.clientY, cx: 0, cy: 0, w0: w });
      return;
    }

    if (tool === "direct" || tool === "width") {
      const L = shapeOf(P, s.selection);
      const sp = L ? screenPaths(P, t, L) : null;
      if (tool === "direct" && L && sp) {
        const hit = pickNode(sp.paths, p.x, p.y, 7 / sc(), s.nodeSel);
        if (hit) {
          const key = hit.pi + ":" + hit.ni;
          if (hit.part === "node") {
            if (e.shiftKey) s.setNodeSel(s.nodeSel.includes(key) ? s.nodeSel.filter((k) => k !== key) : [...s.nodeSel, key]);
            else if (!s.nodeSel.includes(key)) s.setNodeSel([key]);
            const w = planePoint(P, t, p.x, p.y, L.z)!;
            begin({ mode: "nodes", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: L.id, w0: worldToLocal(L, w[0], w[1]) });
          } else begin({ mode: "handle", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: L.id, hit });
          return;
        }
        if (e.altKey) {
          const seg = pickSegment(sp.paths, p.x, p.y, 8 / sc());
          if (seg) { s.commit((q) => { const T = findShape(q, L!.id); if (T) addNodeAt(T, seg.pi, seg.seg, seg.t); }); return; }
        }
      }
      if (tool === "width" && L && sp) {
        const si = activeStrokeIndex(L, s.activeItem);
        if (si >= 0) {
          const st = L.appearance.items[si] as StrokeStyle;
          const wh = widthHit(sp.paths, st, sp.s, p.x, p.y);
          if (wh) {
            begin({ mode: "width", x: e.clientX, y: e.clientY, cx: wh.u, cy: 0, id: L.id, si, wi: wh.idx });
            if (wh.idx < 0) {
              const [l, r] = widthAt(st.widths, wh.u);
              // like Illustrator: the first width point keeps the ends at the stroke weight
              const seed = st.widths.length ? [] : [{ u: 0, l: 1, r: 1 }, { u: 1, l: 1, r: 1 }];
              live((q) => { const T = findShape(q, L!.id); (T!.appearance.items[si] as StrokeStyle).widths.push(...seed, { u: wh.u, l, r }); });
              drag.current!.wi = st.widths.length + seed.length;
              dragBase.current = useStore.getState().project;
            }
            return;
          }
        }
      }
      const id = pick(p.x, p.y);
      const other = shapeOf(P, id);
      s.select(other ? other.id : null);
      return;
    }

    // pivot editing: drag the joints of the rig being built
    if (s.rigEdit && s.tool === "select") {
      const h = hits.current.find((x) => x.id === s.rigEdit);
      if (h) {
        let best = "", bd = 10 / sc();
        for (const [k, q] of Object.entries(h.joints)) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = k; } }
        if (best) { begin({ mode: "pivot", x: e.clientX, y: e.clientY, cx: 0, cy: 0, id: s.rigEdit, w0: [0, 0], hit: { pi: 0, ni: 0, part: "node" } as NodeHit }); (drag.current as Drag & { joint?: string }).joint = best; return; }
      }
    }

    // select tool
    const id = pick(p.x, p.y);
    if (e.shiftKey && id && s.selection && id !== s.selection) { s.toggleMulti(id); return; }
    s.select(id);
    const layer = P.layers.find((l) => l.id === id);
    if (!layer) return;
    if (layer.kind === "character" || layer.kind === "rig") {
      begin({ mode: e.altKey ? "z" : "move", x: e.clientX, y: e.clientY, cx: evalKeys(layer.x, t, 0), cy: evalKeys(layer.z, t, 0), id: layer.id });
    } else if (layer.kind === "shape") {
      const w = planePoint(P, t, p.x, p.y, layer.z);
      if (w) begin({ mode: "shapemove", x: e.clientX, y: e.clientY, cx: layer.x, cy: layer.y, id: layer.id, w0: w, z: layer.z });
    }
  }

  function onMove(e: React.MouseEvent) {
    const d = drag.current;
    if (!d) return;
    const s = useStore.getState(), v = view.current, k = sc(), t = s.time;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    const p = toComp(e);
    if (d.mode === "pan") { v.panX = d.cx + dx; v.panY = d.cy + dy; force((n) => n + 1); return; }
    if (d.mode === "orbit" && d.cam) { liveCamera({ yaw: d.cam.yaw - dx * 0.3, pitch: Math.max(-80, Math.min(80, d.cam.pitch + dy * 0.3)) }); return; }
    if (d.mode === "campan" && d.cam) { liveCamera({ tx: d.cam.tx - dx / k, ty: d.cam.ty - dy / k }); return; }
    if ((d.mode === "move" || d.mode === "z") && d.id) {
      live((temp) => {
        const T = temp.layers.find((l) => l.id === d.id) as CharacterLayer | undefined;
        if (!T) return;
        if (d.mode === "move") T.x = setStatic(T.x, t, d.cx + dx / k);
        else T.z = setStatic(T.z, t, d.cy - dy * 3);
      });
      return;
    }
    const base = dragBase.current!;
    if (d.mode === "pivot") {
      const joint = (d as Drag & { joint?: string }).joint;
      const L = base.layers.find((l) => l.id === d.id) as RigLayer | undefined;
      if (!L || !joint) return;
      const cam = makeProjector(cameraStateAt(base.camera, t), base.width, base.height);
      const m = restAffine(L, placementOf(L, base, t), cam);
      if (!m) return;
      const det = m[0] * m[3] - m[1] * m[2];
      if (Math.abs(det) < 1e-9) return;
      const X = p.x - m[4], Y = p.y - m[5];
      const ax = (m[3] * X - m[2] * Y) / det, ay = (-m[1] * X + m[0] * Y) / det;
      live((q) => { const T = q.layers.find((l) => l.id === d.id) as RigLayer | undefined; if (T) T.joints = { ...T.joints, [joint]: [ax, ay] }; }, true);
      return;
    }
    if (d.mode === "shapemove" && d.w0) {
      const w = planePoint(base, t, p.x, p.y, d.z || 0);
      if (w) live((q) => { const T = findShape(q, d.id); if (T) { T.x = d.cx + w[0] - d.w0![0]; T.y = d.cy + w[1] - d.w0![1]; } }, true);
      return;
    }
    if (d.mode === "shape" && d.w0) {
      if (!d.id && Math.hypot(dx, dy) < 3) return;
      const w = planePoint(base, t, p.x, p.y, 0);
      if (!w) return;
      if (!d.id) {
        const L = makeShapeLayer(s.tool, base, d.w0[0], d.w0[1], w[0], w[1], 0, e.shiftKey);
        d.id = L.id;
        live((q) => { q.layers.push(L); }, true);
        s.select(L.id);
      } else {
        const sh = shapeFromDrag(s.tool, d.w0[0], d.w0[1], w[0], w[1], e.shiftKey);
        live((q) => { const T = findShape(q, d.id); if (T) { T.x = sh.cx; T.y = sh.cy; T.paths = [sh.path]; } });
      }
      return;
    }
    if (d.mode === "penhandle") {
      const cur = findShape(useStore.getState().project, d.id);
      if (!cur || Math.hypot(dx, dy) < 3) return;
      const w = planePoint(base, t, p.x, p.y, d.z || 0);
      if (!w) return;
      const lp = worldToLocal(cur, w[0], w[1]);
      live((q) => {
        const T = findShape(q, d.id)!; const path = T.paths[T.paths.length - 1]; const n = path.nodes[path.nodes.length - 1];
        n.ox = lp[0] - n.x; n.oy = lp[1] - n.y; n.ix = -n.ox; n.iy = -n.oy; n.smooth = true;
      });
      return;
    }
    if (d.mode === "nodes" && d.w0) {
      const L = findShape(base, d.id);
      if (!L) return;
      const w = planePoint(base, t, p.x, p.y, L.z);
      if (!w) return;
      const lp = worldToLocal(L, w[0], w[1]);
      live((q) => { const T = findShape(q, d.id); if (T) moveNodes(T, useStore.getState().nodeSel, lp[0] - d.w0![0], lp[1] - d.w0![1]); }, true);
      return;
    }
    if (d.mode === "handle" && d.hit) {
      const L = findShape(base, d.id);
      if (!L) return;
      const w = planePoint(base, t, p.x, p.y, L.z);
      if (!w) return;
      const lp = worldToLocal(L, w[0], w[1]);
      live((q) => { const T = findShape(q, d.id); if (T) setHandle(T, d.hit!, lp[0], lp[1], e.altKey); }, true);
      return;
    }
    if (d.mode === "width" && d.si !== undefined && d.wi !== undefined) {
      const L = findShape(base, d.id);
      const sp = L && screenPaths(base, t, L);
      if (!L || !sp) return;
      const st = L.appearance.items[d.si] as StrokeStyle;
      const f = flatten(sp.paths[0], 0.5), pt = pointAt(f, d.cx);
      const nd = (p.x - pt.x) * -pt.ty + (p.y - pt.y) * pt.tx;     // signed distance along the normal
      const m = Math.min(8, Math.abs(nd) / Math.max(0.5, (st.width * sp.s) / 2));
      live((q) => {
        const T = findShape(q, d.id)!; const ws = (T.appearance.items[d.si!] as StrokeStyle).widths; const wp = ws[d.wi!];
        if (!wp) return;
        if (e.altKey) { if (nd >= 0) wp.l = m; else wp.r = m; } else { wp.l = m; wp.r = m; }
      }, true);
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
  function onDouble(e: React.MouseEvent) {
    const s = useStore.getState();
    const L = shapeOf(s.project, s.selection);
    if (s.tool === "direct" && L) {
      const sp = screenPaths(s.project, s.time, L), p = toComp(e);
      if (sp) {
        const hit = pickNode(sp.paths, p.x, p.y, 7 / sc(), []);
        if (hit && hit.part === "node") { s.commit((q) => { const T = findShape(q, L.id); if (T) toggleSmooth(T, hit.pi, hit.ni); }); return; }
        const seg = pickSegment(sp.paths, p.x, p.y, 8 / sc());
        if (seg) { s.commit((q) => { const T = findShape(q, L.id); if (T) addNodeAt(T, seg.pi, seg.seg, seg.t); }); return; }
      }
    }
    if (s.tool === "pen") { pen.current = null; return; }
    if (s.tool === "select") { view.current = { ...view.current, zoom: 1, panX: 0, panY: 0 }; force((n) => n + 1); }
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

  const HINTS: Record<string, string> = {
    select: "Select (V): click to select · drag to move · Shift+click to add shapes for booleans · Alt+drag = depth",
    direct: "Direct Select (A): drag points & handles · Shift+click multi · Alt+drag handle = break · double-click point = smooth/corner · double-click segment = add point · Delete = remove points",
    pen: "Pen (P): click = corner · drag = smooth · click first point to close · Enter/Esc = finish",
    rect: "Rectangle (M): drag · Shift = square", ellipse: "Ellipse (L): drag · Shift = circle", polygon: "Polygon (Y): drag from centre", star: "Star (S): drag from centre", line: "Line (\\): drag",
    width: "Width (Shift+W): drag on a stroke to widen/narrow at that point · Alt = one side · Delete point in the Appearance panel"
  };
  return (
    <div className={"viewport" + (cameraMode ? " cam" : "") + " tool-" + tool + (rigEdit ? " rigedit" : "")} ref={wrap}>
      <canvas ref={cv} style={{ width: size.w, height: size.h }} onMouseDown={onDown} onMouseMove={onMove} onMouseUp={finish} onMouseLeave={finish} onContextMenu={(e) => e.preventDefault()} onWheel={onWheel} onDoubleClick={onDouble} />
      <div className="vp-hint">{cameraMode ? "Camera: drag = orbit · Shift+drag = pan · wheel = dolly · C to exit" : rigEdit ? "Edit pivots: drag a dot to move that pivot · press “Done editing pivots” in the Rig panel when finished" : HINTS[tool]}</div>
    </div>
  );
}

function setStatic(keys: { t: number; v: number; ease?: string }[], t: number, v: number) {
  if (keys.length <= 1) return [{ t: 0, v, ease: keys[0]?.ease as never }];
  const out = keys.filter((k) => Math.abs(k.t - t) > 1e-4);
  out.push({ t, v, ease: "smooth" as never });
  return out.sort((a, b) => a.t - b.t) as never;
}

// bones and pivots of the rig being built (drawn over the art as drawn)
const SIDE_COL: Record<string, string> = { R: "#3d9bff", L: "#ff7a3d" };
function drawRigOverlay(ctx: CanvasRenderingContext2D, h: CharHit | undefined, sc: number) {
  if (!h) return;
  const J = h.joints;
  ctx.save();
  ctx.lineCap = "round";
  for (const b of BONES) {
    if (b.chain || !J[b.a] || !J[b.b]) continue;
    ctx.strokeStyle = b.side ? SIDE_COL[b.side] : "#2ecc71";
    ctx.lineWidth = 3 / sc; ctx.globalAlpha = 0.8;
    ctx.beginPath(); ctx.moveTo(J[b.a].x, J[b.a].y); ctx.lineTo(J[b.b].x, J[b.b].y); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.font = `${11 / sc}px Segoe UI, sans-serif`;
  for (const [k, q] of Object.entries(J)) {
    const side = /[RL]$/.test(k) && k !== "hip" ? k.slice(-1) : "";
    ctx.fillStyle = side ? SIDE_COL[side] : "#2ecc71";
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5 / sc;
    ctx.beginPath(); ctx.arc(q.x, q.y, 5.5 / sc, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#111";
    ctx.fillText(JOINT_LABEL[k] || k, q.x + 8 / sc, q.y - 6 / sc);
  }
  ctx.restore();
}
