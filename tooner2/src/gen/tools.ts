// Environment tools for the nature library: Place (click = one item, drag up = its size), Area fill (drag a box = blue-noise fill,
// far = smaller), Scatter brush (paint items; tablet pressure = size; items appear while you paint). All undo as one step.
import type { ToolHandler, Ptr } from "../ui/tools";
import { paintShape } from "../core/geom";
import type { AssetId, BNode, GenSpec, Id, Scene } from "../core/types";
import { useApp } from "../ui/store";
import { readTarget } from "../ui/directTool";
import { deleteNodes } from "../core/doc";
import { ASSETS, type Item } from "./assets";
import { addGenerator, addPoints, buildVariant, chunkW, defaultSpec, genOf, groundScale, groundSpec, instances, isChunk, newPoints } from "./generate";
import { themeColors, type ThemeId } from "./themes";
import { sampleNodes, simplify } from "../core/fit";
import { kindById, kindColors, riverPolygon } from "./categories";
import { symbolTool } from "./symbols";

// library state (what the tools make)
export const lib = { cat: "trees", kind: null as string | null, asset: "pine" as AssetId, theme: "day" as ThemeId, scale: 1, density: 1, cluster: 0.2, brushRadius: 70, depthFar: 0.8, motion: true, pathMode: "on" as NonNullable<GenSpec["pathMode"]>, pathAlign: "up" as NonNullable<GenSpec["pathAlign"]>, band: 160, pathSmooth: 0.4, pathInput: "draw" as "draw" | "pen" };
const S = () => useApp.getState();
// the picked kind (Library categories), if it is a kind of the current asset
export const curKind = () => { const k = kindById(lib.kind); return k && k.asset === lib.asset ? k : null; };
export const baseSize = () => { const m = ASSETS[lib.asset]; return curKind()?.size ?? m.size; };
export const specFor = (mode: GenSpec["mode"], extra: Partial<GenSpec> = {}): GenSpec => {
  const m = ASSETS[lib.asset], k = curKind(), sp = defaultSpec(lib.asset, mode, (k && kindColors(k, lib.theme)) ?? themeColors(lib.asset, lib.theme), extra);
  if (k?.opts) sp.opts = { ...(sp.opts ?? {}), ...k.opts };
  const chunk = m.kind === "layer" && mode !== "area" && !(mode === "path" && lib.asset === "water");      // a layer as items: one piece each
  sp.size = Math.round((m.kind === "layer" && !chunk ? m.size : baseSize()) * (m.kind === "layer" ? (chunk ? (m.chunk?.s ?? 0.6) * lib.scale : 1) : lib.scale));
  sp.density = (chunk ? m.chunk?.density ?? 0.03 : m.density) * lib.density; sp.cluster = lib.cluster;
  if (!lib.motion) sp.motion = null;
  return sp;
};
// the selected generator, if it makes this asset in this mode (new items are added to it)
function selectedGen(mode: GenSpec["mode"]): Id | null {
  const s = S(), g = s.selection.length ? genOf(s.doc.scene, s.selection[0]) : null;
  return g && g.gen && g.gen.asset === lib.asset && g.gen.mode === mode ? g.id : null;
}
export function drawItem(x: CanvasRenderingContext2D, item: Item, X: number, Y: number, s: number, flip = 1) {
  for (const p of item.parts) {
    x.save(); x.translate(X + s * flip * (p.x ?? 0), Y + s * (p.y ?? 0)); x.scale(s * flip * (p.s ?? 1), s * (p.s ?? 1)); x.globalAlpha *= p.opacity ?? 1;
    paintShape(x, p.geom ?? { type: "path", d: p.d || "M 0 0 Z" }, p.fill, p.stroke ?? null);
    x.restore();
  }
}
const label = (x: CanvasRenderingContext2D, px: number, X: number, Y: number, t: string) => { x.font = `${12 * px}px system-ui, sans-serif`; const w = x.measureText(t).width; x.fillStyle = "rgba(20,30,50,0.85)"; x.fillRect(X - 4 * px, Y - 13 * px, w + 8 * px, 18 * px); x.fillStyle = "#fff"; x.fillText(t, X, Y); };
function layerArea(asset: AssetId, y: number, size: number) {
  const fw = S().doc.scene.frame.w, fh = S().doc.scene.frame.h;
  return asset === "sky" ? { x0: 0, y0: 0, x1: fw, y1: Math.max(100, y) } : { x0: -40, y0: y - size, x1: fw + 40, y1: y + (asset === "hills" ? fh * 0.4 : 0) };
}

export function placeTool(): ToolHandler {
  let hover: Ptr | null = null, down: Ptr | null = null, cur: Ptr | null = null, pv: Item | null = null, pvKey = "";
  const piece = () => ASSETS[lib.asset].kind === "layer" && !!curKind()?.piece;      // a layer kind placed as one piece (a peak, a pond)
  const unit = () => { const m = ASSETS[lib.asset]; return m.kind === "layer" ? (piece() ? Math.round(m.size * (m.chunk?.s ?? 0.6) * lib.scale) : m.size) : Math.round(baseSize() * lib.scale); };
  const size = () => down && cur && down.wy - cur.wy > 8 / cur.zoom ? down.wy - cur.wy : unit();
  return {
    down(p) { down = cur = p; },
    move(p) { hover = p; if (down) cur = p; },
    up() {
      if (!down) return;
      if (ASSETS[lib.asset].band) { down = cur = null; S().say(ASSETS[lib.asset].label + ": draw it with Path scatter (M) - from far to near"); S().setTool("path"); return; }
      const s = S(), m = ASSETS[lib.asset], sz = size(), at = down;
      down = cur = null;
      if (m.kind === "layer" && !piece()) { const r = addGenerator(s.doc.scene, specFor("area", { area: layerArea(lib.asset, at.wy, sz), size: sz, opts: lib.asset === "sky" || lib.asset === "water" ? {} : { layers: lib.asset === "mountains" ? 2 : 1 } })); s.setScene(r.scene, "Add " + m.label); s.select([r.id]); return; }
      const gid = selectedGen("single"), pt = { x: at.wx, y: at.wy, s: sz / unit() };
      if (gid) { s.setScene(addPoints(s.doc.scene, gid, [pt]), "Place " + m.label); return; }
      const r = addGenerator(s.doc.scene, specFor("single", { points: newPoints([pt]) }));
      s.setScene(r.scene, "Place " + m.label); s.select([r.id]);
    },
    overlay(x, px) {
      const at = down ?? hover; if (!at) return;
      const m = ASSETS[lib.asset], gs = groundSpec(S().doc.scene), sz = size() * (gs && !m.flat ? groundScale(gs, at.wy) : 1);      // 3/4 ground: the preview shows the size it will get there
      if (m.kind === "layer" && !piece()) { x.save(); x.setLineDash([6 * px, 4 * px]); x.strokeStyle = "#4da3ff"; x.lineWidth = 1.5 * px; x.beginPath(); x.moveTo(-1e5, at.wy); x.lineTo(1e5, at.wy); x.stroke(); x.restore(); label(x, px, at.wx + 10 * px, at.wy - 8 * px, `${m.label}: click to add (ground line here)`); return; }
      const key = lib.asset + lib.theme + lib.scale + lib.kind;
      if (key !== pvKey) { pvKey = key; const sp = specFor("single", { seed: 1 }); pv = piece() ? buildVariant({ ...sp, opts: { ...sp.opts, chunk: true } }, 0, chunkW(sp), sp.size) : buildVariant(sp, 0); }
      x.save(); x.globalAlpha = 0.75; drawItem(x, pv!, at.wx - (piece() ? (chunkW(specFor("single")) * sz) / unit() / 2 : 0), at.wy, sz / (pv!.h ? unit() : 1)); x.restore();
      label(x, px, at.wx + 12 * px, at.wy + 18 * px, down ? `size ${Math.round(sz)}` : m.label);
    },
    busy: () => !!hover || !!down,
    cancel() { hover = down = cur = null; },
  };
}

export function areaTool(): ToolHandler {
  let a: Ptr | null = null, b: Ptr | null = null, pts: [number, number][] = [], ptsKey = "";
  const box = () => ({ x0: Math.min(a!.wx, b!.wx), y0: Math.min(a!.wy, b!.wy), x1: Math.max(a!.wx, b!.wx), y1: Math.max(a!.wy, b!.wy) });
  return {
    down(p) { a = b = p; },
    move(p) { if (a) b = p; },
    up(p) {
      if (!a) return;
      b = p; const bx = box(), m = ASSETS[lib.asset], s = S(); a = b = null;
      if ((bx.x1 - bx.x0) * p.zoom < 6 || (bx.y1 - bx.y0) * p.zoom < 6) return;
      const sp = specFor("area", { area: bx, depthFar: m.depth ?? lib.depthFar, depthNear: m.depth ?? 1, ...(m.kind === "layer" ? { size: bx.y1 - bx.y0, opts: { layers: lib.asset === "sky" || lib.asset === "water" ? 1 : 2 } } : {}) });
      const r = addGenerator(s.doc.scene, sp);
      s.setScene(r.scene, "Fill area: " + m.label); s.select([r.id]);
    },
    overlay(x, px) {
      if (!a || !b) return;
      const bx = box(), m = ASSETS[lib.asset];
      x.save(); x.setLineDash([5 * px, 4 * px]); x.strokeStyle = "#4da3ff"; x.lineWidth = 1.5 * px; x.strokeRect(bx.x0, bx.y0, bx.x1 - bx.x0, bx.y1 - bx.y0); x.setLineDash([]);
      x.fillStyle = "rgba(77,163,255,0.08)"; x.fillRect(bx.x0, bx.y0, bx.x1 - bx.x0, bx.y1 - bx.y0);
      if (m.kind === "item") {
        const k = [bx.x0, bx.y0, bx.x1, bx.y1].map((v) => Math.round(v / 4)).join(",") + lib.asset + lib.density + lib.cluster;
        if (k !== ptsKey) { ptsKey = k; pts = instances({ ...specFor("area", { area: bx, seed: 5 }) }).map((i) => [i.x, i.y]); }
        x.fillStyle = "#ffffff"; for (const [X, Y] of pts) x.fillRect(X - 2 * px, Y - 2 * px, 4 * px, 4 * px);
      }
      x.restore();
      label(x, px, bx.x1 + 8 * px, bx.y1 + 18 * px, m.kind === "item" ? `${m.label}: ${pts.length} items` : m.label);
    },
    busy: () => !!a,
    cancel() { a = b = null; },
  };
}

export function brushTool(): ToolHandler {
  const eraser = symbolTool("erase")();      // Alt + drag = erase items under the brush (like Illustrator's sprayer)
  let erasing = false;
  const spray = sprayTool();
  return {
    down(p) { erasing = p.alt; (erasing ? eraser : spray).down(p); },
    move(p, s) { (erasing ? eraser : spray).move(p, s); if (!erasing) eraser.move(p, []); },
    up(p) { (erasing ? eraser : spray).up(p); erasing = false; },
    overlay(x, px) { (erasing ? eraser : spray).overlay(x, px); },
    busy: () => spray.busy() || eraser.busy(),
    cancel() { spray.cancel(); eraser.cancel(); erasing = false; },
  };
}
function sprayTool(): ToolHandler {
  let hover: Ptr | null = null, base: Scene | null = null, gid: Id | null = null, pts: { x: number; y: number }[] = [], pending: { x: number; y: number; s: number }[] = [], raf = 0;
  const m = () => ASSETS[lib.asset];
  const spacing = () => (m().kind === "layer" ? m().size * (m().chunk?.s ?? 0.6) * (m().chunk?.w ?? 1.6) * 0.55 : m().size * 0.45) * lib.scale / Math.sqrt(Math.max(0.05, lib.density)) * (lib.asset === "grass" ? 0.5 : 1);
  const flush = () => {
    raf = 0;
    if (!pending.length || !base) return;
    const s = S(), add = pending; pending = [];
    if (!gid) { const r = addGenerator(s.doc.scene, specFor("brush", { points: newPoints(add) })); gid = r.id; s.preview(r.scene); }
    else s.preview(addPoints(s.doc.scene, gid, add));
  };
  const scatter = (p: Ptr) => {
    const sp = spacing(), R = lib.brushRadius;
    for (let k = 0; k < 3; k++) {
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * R, x = p.wx + Math.cos(a) * d, y = p.wy + Math.sin(a) * d;
      if (pts.some((q) => (q.x - x) ** 2 + (q.y - y) ** 2 < sp * sp)) continue;
      pts.push({ x, y }); pending.push({ x, y, s: p.pen ? 0.55 + p.pressure * 0.9 : 1 });
    }
    if (pending.length && !raf) raf = requestAnimationFrame(flush);
  };
  return {
    down(p) {
      const s = S(); base = s.doc.scene; gid = selectedGen("brush"); pts = [];
      if (gid) { const g = s.doc.scene.nodes[gid]; if (g?.kind === "group") pts = (g.gen?.points ?? []).map((q) => ({ x: q.x, y: q.y })); }
      scatter(p);
    },
    move(p, samples) { hover = p; if (base) for (const q of samples) scatter(q); },
    up() {
      if (!base) return;
      if (raf) { cancelAnimationFrame(raf); flush(); }
      const s = S(), b = base; base = null;
      s.commitFrom(b, "Scatter brush: " + m().label);
      if (gid) s.select([gid]);
    },
    overlay(x, px) {
      if (!hover) return;
      x.save(); x.strokeStyle = "#ffffff"; x.lineWidth = 1.5 * px; x.setLineDash([4 * px, 3 * px]); x.beginPath(); x.arc(hover.wx, hover.wy, lib.brushRadius, 0, Math.PI * 2); x.stroke(); x.restore();
      label(x, px, hover.wx + lib.brushRadius + 6 * px, hover.wy, m().label);
    },
    busy: () => !!hover || !!base,
    cancel() { if (base) S().preview(base); base = null; hover = null; pending = []; },
  };
}

// Path scatter: draw a path; items stand ON it, fill a band UNDER / ABOVE it, or FILL the closed shape (biggest in the middle)
// a drawn line -> clean path points: simplified, then rounded (Chaikin) by the Smooth amount; closed = a loop
export function smoothPath(raw: [number, number][], smooth: number, zoom: number, closed: boolean): [number, number][] {
  let pts = simplify(raw, (2 + smooth * 10) / zoom);
  for (let it = 0, n = Math.round(smooth * 3); it < n && pts.length > 2; it++) {
    const out: [number, number][] = [], m = pts.length;
    if (!closed) out.push(pts[0]);
    for (let i = 0; i < (closed ? m : m - 1); i++) { const a = pts[i], b = pts[(i + 1) % m]; out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
    if (!closed) out.push(pts[m - 1]);
    pts = out;
  }
  return pts.map((q) => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10] as [number, number]);
}
// make the Path scatter generator of the library item along these points (world units)
export function pathScatterFrom(path: [number, number][], closedHint?: boolean): Id | null {
  if (path.length < 2) return null;
  const s = S(), len = path.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - path[i][0], q[1] - path[i][1]), 0), open = closedHint === undefined ? Math.hypot(path[0][0] - path[path.length - 1][0], path[0][1] - path[path.length - 1][1]) > len * 0.15 : !closedHint;
  const river = lib.asset === "water" && (!!curKind()?.river || open);      // water: an open line = a river that widens toward the viewer; a closed loop = a lake shore
  const shore = river ? riverPolygon(path, Math.max(40, lib.band * lib.scale)).map((q) => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10] as [number, number]) : path;
  const band = !!ASSETS[lib.asset].band, extra: Partial<GenSpec> = band ? { path, pathMode: "on" } : { path: shore, pathMode: lib.asset === "water" ? "fill" : lib.pathMode, pathAlign: lib.pathAlign, band: lib.band };
  const sp = specFor("path", extra); if (band) sp.opts = { width: Math.round(300 * lib.scale), ...(sp.opts ?? {}) };
  // ground things (roads, paths, water) go under the standing items (trees, houses), just above the last ground layer / ground cover
  let at: number | undefined;
  if (band || lib.asset === "water") { const sc = s.doc.scene; at = 0; sc.root.forEach((id, i) => { const n = sc.nodes[id]; if (n?.kind === "group" && n.gen && ((ASSETS[n.gen.asset]?.kind === "layer" && !isChunk(n.gen)) || n.gen.asset === "grass" || n.gen.asset === "flowers")) at = i + 1; else if (!(n?.kind === "group" && n.gen)) at = Math.max(at!, i + 1); }); }
  const r = addGenerator(s.doc.scene, sp, undefined, at);
  s.setScene(r.scene, "Path scatter: " + ASSETS[lib.asset].label); s.select([r.id]);
  return r.id;
}
// any selected shape / pen path becomes the Path scatter path of the library item (the shape itself is removed; Undo brings it back)
export function pathFromSelection() {
  const s = S(), id = s.selection[0], n = id ? s.doc.scene.nodes[id] : undefined;
  if (!n || n.kind !== "shape") { s.say("Select a shape or a pen path first (it becomes the path)"); return; }
  const r = readTarget(s.doc.scene, { kind: "shape", id }); const sp = r?.sp.sort((a, b) => b.nodes.length - a.nodes.length)[0]; if (!sp || sp.nodes.length < 2) { s.say("That shape has no outline to follow"); return; }
  const z = s.view.zoom, path = simplify(sampleNodes(sp.nodes, sp.closed, 10), 0.5 / z).map((q) => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10] as [number, number]);
  const before = s.doc.scene, gid = pathScatterFrom(path, sp.closed); if (!gid) return;
  const after = deleteNodes(S().doc.scene, [id]); S().preview(after); S().commitFrom(before, "Use selected path: " + ASSETS[lib.asset].label); S().select([gid]);
}
// Path scatter (M): draw freehand (smoothed by the Smooth slider), or Pen mode: click = sharp corner, drag = smooth curve, click the first point
// = closed shape, Enter / double-click = finish (sharp-cornered roads, smooth rivers)
export function pathTool(): ToolHandler {
  let pts: [number, number][] | null = null, hover: Ptr | null = null, pen: BNode[] = [], dragging = false, zoom = 1;
  const finishPen = (closed: boolean) => {
    const N = pen; pen = []; dragging = false;
    if (N.length < 2) return;
    const path = sampleNodes(N, closed, 8).map((q) => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10] as [number, number]);
    pathScatterFrom(simplify(path, 0.6 / zoom), closed);
  };
  return {
    down(p) {
      zoom = p.zoom;
      if (lib.pathInput === "pen") {
        if (pen.length >= 2 && Math.hypot(p.wx - pen[0].x, p.wy - pen[0].y) * p.zoom < 9) { finishPen(true); return; }
        if (p.detail >= 2 && pen.length >= 2) { finishPen(false); return; }
        pen.push({ x: p.wx, y: p.wy, ix: 0, iy: 0, ox: 0, oy: 0 }); dragging = true; return;
      }
      pts = [[p.wx, p.wy]];
    },      // every asset: layers become pieces along the path (peaks, mounds, towers); water = the drawn shore
    move(p, samples) {
      hover = p;
      if (lib.pathInput === "pen") { if (dragging && pen.length && p.buttons) { const n = pen[pen.length - 1], ox = p.wx - n.x, oy = p.wy - n.y; pen[pen.length - 1] = p.alt ? { ...n, ox, oy } : { ...n, ox, oy, ix: -ox, iy: -oy }; } return; }
      if (!pts) return; for (const q of samples) { const l = pts[pts.length - 1]; if (Math.hypot(q.wx - l[0], q.wy - l[1]) * q.zoom > 3) pts.push([q.wx, q.wy]); }
    },
    up(p) {
      if (lib.pathInput === "pen") { dragging = false; return; }
      if (!pts) return;
      const raw = pts; pts = null;
      if (raw.length < 3) return;
      if (raw.length > 3 && Math.hypot(raw[0][0] - raw[raw.length - 1][0], raw[0][1] - raw[raw.length - 1][1]) * p.zoom < 3) raw.pop();      // a closed loop: same first / last point would collapse the simplification
      const len = raw.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - raw[i][0], q[1] - raw[i][1]), 0), closed = Math.hypot(raw[0][0] - raw[raw.length - 1][0], raw[0][1] - raw[raw.length - 1][1]) <= len * 0.15;
      pathScatterFrom(smoothPath(raw, lib.pathSmooth, p.zoom, closed && (lib.asset === "water" ? !curKind()?.river : lib.pathMode === "fill")));
    },
    key(e) {
      if (lib.pathInput !== "pen" || !pen.length) return false;
      if (e.key === "Enter") { finishPen(false); return true; }
      if (e.key === "Escape") { pen = []; return true; }
      if (e.key === "Backspace" || e.key === "Delete") { pen.pop(); return true; }
      return false;
    },
    overlay(x, px) {
      if (pen.length) {      // pen mode: the curve so far, its handles, a rubber band to the cursor
        x.save(); x.strokeStyle = "#4da3ff"; x.lineWidth = 2 * px; x.beginPath(); x.moveTo(pen[0].x, pen[0].y);
        for (let i = 1; i < pen.length; i++) { const a = pen[i - 1], b = pen[i]; x.bezierCurveTo(a.x + a.ox, a.y + a.oy, b.x + b.ix, b.y + b.iy, b.x, b.y); }
        if (hover && !dragging) { const a = pen[pen.length - 1]; x.bezierCurveTo(a.x + a.ox, a.y + a.oy, hover.wx, hover.wy, hover.wx, hover.wy); }
        x.stroke();
        const l = pen[pen.length - 1]; if (l.ox || l.oy) { x.strokeStyle = "#9fd0ff"; x.lineWidth = px; x.beginPath(); x.moveTo(l.x + l.ix, l.y + l.iy); x.lineTo(l.x + l.ox, l.y + l.oy); x.stroke(); }
        pen.forEach((q, i) => { x.fillStyle = i === 0 && hover && pen.length >= 2 && Math.hypot(hover.wx - q.x, hover.wy - q.y) * hover.zoom < 9 ? "#ffd84d" : "#ffffff"; x.fillRect(q.x - 3.5 * px, q.y - 3.5 * px, 7 * px, 7 * px); });
        x.restore();
      }
      if (pts && pts.length > 1) {
        x.save(); x.strokeStyle = "#4da3ff"; x.lineWidth = 2 * px; x.beginPath(); pts.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])));
        if (lib.pathMode === "fill") { x.closePath(); x.fillStyle = "rgba(77,163,255,0.12)"; x.fill(); }
        x.stroke();
        if (lib.pathMode === "under" || lib.pathMode === "above") { x.setLineDash([5 * px, 4 * px]); x.beginPath(); pts.forEach((q, i) => { const y = q[1] + (lib.pathMode === "under" ? lib.band : -lib.band); if (i) x.lineTo(q[0], y); else x.moveTo(q[0], y); }); x.stroke(); }
        x.restore();
      }
      if (hover) label(x, px, hover.wx + 12 * px, hover.wy + 18 * px, `${ASSETS[lib.asset].label}: path · ${lib.pathMode}${lib.pathInput === "pen" ? " · pen: click = corner, drag = curve, Enter = finish" : ""}`);
    },
    busy: () => !!pts || !!hover || pen.length > 0,
    cancel() { pts = null; hover = null; pen = []; },
  };
}
