// Depth view (optional second view under the canvas): every top-level layer as a card standing in a row, seen from the side - placed by its
// parallax depth (Depth) or by its stacking order (Stack). Click a card = select it; drag a card sideways = change its depth (Depth mode,
// every shape in it) or move it in the stacking order (Stack mode). The main view updates live.
import { useEffect, useRef, useState } from "react";
import type { Id, Scene, ShapeNode } from "../core/types";
import { isLocked, reorder, updateNodes } from "../core/doc";
import { FX_ICON, FX_LABEL, fxOf, insertFx, type FxKind } from "../core/layerfx";
import { affMul, paintShape, worldAff } from "../core/geom";
import { useApp } from "./store";

type DMode = "depth" | "stack";
interface Card { id: Id; name: string; depth: number; order: number; x: number; y: number; w: number; h: number; shapes: ShapeNode[] }
const S = () => useApp.getState();
import { layerDepth, shapesOf } from "../core/layerDepth";
export { layerDepth };
// the cards and where they stand (x along the row); equal depths fan out a little so each one shows
export function layout(sc: Scene, mode: DMode, W: number, H: number): Card[] {
  const ids = sc.root.filter((id) => sc.nodes[id]?.visible !== false), fw = sc.frame.w, fh = sc.frame.h;
  const ch = Math.min(H * 0.46, 150), cw = (ch * fw) / fh, pad = 40 + cw * 0.25;
  const depths = ids.map((id) => layerDepth(sc, id)), maxD = Math.max(1.4, ...depths), cards: Card[] = [];
  const seen = new Map<string, number>();
  ids.forEach((id, i) => {
    const d = depths[i], key = d.toFixed(2), k = seen.get(key) ?? 0; seen.set(key, k + 1);
    const u = mode === "depth" ? d / maxD : ids.length > 1 ? i / (ids.length - 1) : 0.5;
    cards.push({ id, name: sc.nodes[id].name, depth: d, order: i, x: pad + u * Math.max(10, W - pad * 2) + (mode === "depth" ? k * 10 : 0), y: H * 0.36 + (mode === "depth" ? k * 3 : 0), w: cw, h: ch, shapes: shapesOf(sc, id) });
  });
  return cards;
}
const SKEW = -0.28, SQ = 0.42;      // a card = the frame turned ~65 degrees: narrower, its far edge higher
export function DepthView() {
  const cv = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<DMode>(() => { try { return (localStorage.getItem("t2.depthMode") as DMode) || "depth"; } catch { return "depth"; } });
  const cards = useRef<Card[]>([]), drag = useRef<{ id: Id; x0: number; base: Scene; moved: boolean } | null>(null), hover = useRef<Id | null>(null);
  useEffect(() => { try { localStorage.setItem("t2.depthMode", mode); } catch { /* fine */ } }, [mode]);
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = 0; const c = cv.current, el = box.current; if (!c || !el) return;
      const s = S(), sc = s.doc.scene, dpr = window.devicePixelRatio || 1, W = el.clientWidth, H = el.clientHeight;
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      const x = c.getContext("2d")!; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
      x.fillStyle = "#15181e"; x.fillRect(0, 0, W, H);
      const L = layout(sc, mode, W, H); cards.current = L;
      // the axis
      x.strokeStyle = "#3a404c"; x.lineWidth = 1; x.beginPath(); x.moveTo(20, H - 22); x.lineTo(W - 20, H - 22); x.stroke();
      x.fillStyle = "#8a93a6"; x.font = "11px system-ui, sans-serif";
      x.fillText(mode === "depth" ? "far (sky, depth 0)" : "back", 22, H - 8); const nearTxt = mode === "depth" ? "near (foreground, depth > 1) →" : "front →"; x.fillText(nearTxt, W - 22 - x.measureText(nearTxt).width, H - 8);
      const many = L.reduce((a, q) => a + q.shapes.length, 0) > 6000;      // huge scenes: plain cards, no thumbnails
      const sel = new Set(s.selection);
      for (const cd of L) {
        const on = sel.has(cd.id) || cd.shapes.some((n) => sel.has(n.id)), hot = hover.current === cd.id;
        x.save(); x.translate(cd.x, cd.y); x.transform(SQ, SKEW, 0, 1, 0, 0); x.translate(-cd.w / 2, -cd.h / 2);
        x.fillStyle = "rgba(40,60,100,0.35)"; x.fillRect(0, 0, cd.w, cd.h);
        if (!many) {
          x.save(); x.beginPath(); x.rect(0, 0, cd.w, cd.h); x.clip(); const k = cd.w / sc.frame.w;
          const base = x.getTransform();
          for (const n of cd.shapes) { const m = affMul([k, 0, 0, k, 0, 0], worldAff(sc, n, false)); x.setTransform(base.multiply(new DOMMatrix([m[0], m[1], m[2], m[3], m[4], m[5]]))); x.globalAlpha = Math.max(0.05, n.opacity); try { paintShape(x, n.geom, n.fill, n.stroke); } catch { /* a paint the 2D canvas cannot draw */ } }
          x.restore();
        }
        const isFx = !!fxOf(sc.nodes[cd.id]); if (isFx) x.setLineDash([5, 4]);
        x.lineWidth = on ? 2.5 : 1; x.strokeStyle = on ? "#4da3ff" : hot ? "#cfe3ff" : isFx ? "#e0b050" : "#5a6478"; x.strokeRect(0, 0, cd.w, cd.h); x.setLineDash([]);
        x.restore();
      }
      // labels in lanes: one that would overlap the last label in its lane goes to the next lane (the selected / hovered one always shows)
      const lanes: number[] = [], LH = 26;
      x.font = "11px system-ui, sans-serif";
      for (const cd of [...L].sort((a, b) => a.x - b.x)) {
        const on = sel.has(cd.id) || cd.shapes.some((n) => sel.has(n.id)) || hover.current === cd.id;
        const lbl = cd.name.length > 18 ? cd.name.slice(0, 17) + "…" : cd.name, dl = mode === "depth" ? "depth " + cd.depth.toFixed(2) : "#" + (cd.order + 1);
        const w = Math.max(x.measureText(lbl).width, x.measureText(dl).width) + 8, x0 = cd.x - w / 2;
        let lane = lanes.findIndex((r) => r < x0); if (lane < 0) { if (lanes.length < 3) { lane = lanes.length; lanes.push(-Infinity); } else if (!on) continue; else lane = 0; }
        lanes[lane] = x0 + w;
        const ly = H * 0.36 + Math.min(H * 0.46, 150) * 0.5 + 22 + LH * lane;      // label rows under the cards
        x.fillStyle = on ? "#9fd0ff" : "#c8d0dc"; x.fillText(lbl, cd.x - x.measureText(lbl).width / 2, ly);
        x.fillStyle = "#7d8799"; x.fillText(dl, cd.x - x.measureText(dl).width / 2, ly + 12);
      }
    };
    const sched = () => { if (!raf) raf = requestAnimationFrame(draw); };
    sched();
    const unsub = useApp.subscribe((s, p) => { if (s.doc.scene !== p.doc.scene || s.selection !== p.selection) sched(); });
    const ro = new ResizeObserver(sched); if (box.current) ro.observe(box.current);
    (box.current as unknown as { redraw?: () => void }).redraw = sched;
    return () => { unsub(); ro.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, [mode]);
  const hit = (e: React.PointerEvent): Card | null => {
    const r = box.current!.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
    for (let i = cards.current.length - 1; i >= 0; i--) { const cd = cards.current[i], u = (px - cd.x) / SQ, v = py - cd.y - SKEW * u; if (Math.abs(u) <= cd.w / 2 && Math.abs(v) <= cd.h / 2) return cd; }
    return null;
  };
  const redraw = () => (box.current as unknown as { redraw?: () => void })?.redraw?.();
  return (
    <div className="t2-depth">
      <div className="t2-depth-head"><b>Depth view</b>
        <span className="seg depth-mode">{([["depth", "Depth (parallax)"], ["stack", "Stack order"]] as const).map(([v, l]) => <button key={v} data-v={v} className={mode === v ? "on" : ""} onClick={() => setMode(v)}>{l}</button>)}</span>
        <span className="dim">click = select · drag a card sideways = {mode === "depth" ? "change its depth" : "move it in the stack"}</span>
        <FxAdd />
        <button className="depth-close" title="Close the depth view" onClick={() => useApp.setState({ depthView: false })}>×</button>
      </div>
      <div className="t2-depth-body" ref={box}
        onPointerDown={(e) => { const cd = hit(e); if (!cd) { S().select([]); return; } if (isLocked(S().doc.scene, cd.id)) { S().say("Locked layer"); return; } (e.target as HTMLElement).setPointerCapture(e.pointerId); S().select([cd.id]); drag.current = { id: cd.id, x0: e.clientX, base: S().doc.scene, moved: false }; }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) { const cd = hit(e); const id = cd?.id ?? null; if (id !== hover.current) { hover.current = id; redraw(); } return; }
          const dx = e.clientX - d.x0; if (Math.abs(dx) < 3 && !d.moved) return; d.moved = true;
          const W = box.current!.clientWidth, L = layout(d.base, mode, W, box.current!.clientHeight), cd = L.find((q) => q.id === d.id); if (!cd) return;
          if (mode === "depth") {
            const maxD = Math.max(1.4, ...L.map((q) => q.depth)), pad = 40 + cd.w * 0.25, dd = (dx / Math.max(10, W - pad * 2)) * maxD, ids = shapesOf(d.base, d.id).map((n) => n.id);
            S().preview(updateNodes(d.base, [d.id, ...ids], (n) => ({ ...n, depth: Math.max(0, Math.min(3, Math.round((n.depth + dd) * 100) / 100)) })));
          } else {
            const target = L.reduce((b, q) => (Math.abs(q.x - (cd.x + dx)) < Math.abs(b.x - (cd.x + dx)) ? q : b), cd), steps = target.order - cd.order;
            let sc = d.base; for (let k = 0; k < Math.abs(steps); k++) sc = reorder(sc, [d.id], steps > 0 ? "forward" : "backward");
            S().preview(sc);
          }
        }}
        onPointerUp={() => { const d = drag.current; drag.current = null; if (d?.moved) S().commitFrom(d.base, mode === "depth" ? "Depth (depth view)" : "Stack order (depth view)"); }}
        onPointerLeave={() => { if (hover.current) { hover.current = null; redraw(); } }}>
        <canvas ref={cv} />
      </div>
    </div>
  );
}
// add a gradient layer or a light between the selected layer and its neighbour (in front of it or behind it)
function FxAdd() {
  const sel = useApp((st) => st.selection), sc = useApp((st) => st.doc.scene), [side, setSide] = useState<"front" | "behind">("front");
  const top = sel.length === 1 ? (sc.root.includes(sel[0]) ? sel[0] : null) : null;
  const add = (k: FxKind) => { const r = insertFx(S().doc.scene, k, top, side); S().setScene(r.scene, "Add " + FX_LABEL[k]); S().select([r.id]); };
  return <span className="depth-fx" title={top ? "Insert between the selected layer and the next one" : "Select a layer card first (or it goes on top)"}>
    <select className="depth-fx-side" value={side} onChange={(e) => setSide(e.target.value as "front" | "behind")}><option value="front">in front of</option><option value="behind">behind</option></select>
    <span className="dim">{top ? "“" + (sc.nodes[top]?.name ?? "").slice(0, 14) + "”" : "top"}:</span>
    {(["gradient", "point", "area", "portal"] as FxKind[]).map((k) => <button key={k} className={"depth-add-" + k} title={"Add a " + FX_LABEL[k]} onClick={() => add(k)}>{FX_ICON[k]} {k === "gradient" ? "Gradient" : k === "point" ? "Point" : k === "area" ? "Area" : "Portal"}</button>)}
  </span>;
}
