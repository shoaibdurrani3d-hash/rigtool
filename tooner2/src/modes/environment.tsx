// Environment mode (Stage 0 part): shape tools, a palette, a sample scene and a stress test. Generators, scatter brushes, motion and image-to-vector come in Stages 2-4.
import { useState } from "react";
import { addNodes, makeShape } from "../core/doc";
import type { ShapeNode } from "../core/types";
import { useApp } from "../ui/store";
import type { ModeModule } from "./registry";

// night palette taken from the owner's reference set (moonlit blues / purples, warm accents)
export const PALETTE = ["#0b1430", "#14244f", "#1f3a73", "#2c5596", "#4a7bc0", "#8fb4e8", "#e9f0ff", "#3a2a5e", "#6a4c9c", "#f6c35b", "#ff8a3d", "#2e5e3a", "#1d3b26", "#0d1a12"];
let fill = PALETTE[4];
const rng = (seed: number) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const box = (x0: number, y0: number, x1: number, y1: number, sq: boolean) => { let w = Math.abs(x1 - x0), h = Math.abs(y1 - y0); if (sq) w = h = Math.max(w, h); return { cx: x0 + (Math.sign(x1 - x0) || 1) * w / 2, cy: y0 + (Math.sign(y1 - y0) || 1) * h / 2, w, h }; };

function sampleScene(): ShapeNode[] {
  const r = rng(7), out: ShapeNode[] = [];
  const add = (n: ShapeNode, depth: number, name: string) => { n.depth = depth; n.name = name; out.push(n); };
  add(makeShape({ type: "rect", w: 1920, h: 640 }, 960, 320, "#14244f"), 0.02, "Sky high");
  add(makeShape({ type: "rect", w: 1920, h: 300 }, 960, 590, "#1f3a73"), 0.03, "Sky low");
  const halo = makeShape({ type: "ellipse", rx: 150, ry: 150 }, 1430, 230, "#8fb4e8"); halo.opacity = 0.18; add(halo, 0.05, "Moon halo");
  add(makeShape({ type: "ellipse", rx: 62, ry: 62 }, 1430, 230, "#e9f0ff"), 0.05, "Moon");
  for (let i = 0; i < 60; i++) { const s = makeShape({ type: "ellipse", rx: 1 + r() * 2.2, ry: 1 + r() * 2.2 }, r() * 1920, r() * 520, "#e9f0ff"); s.opacity = 0.5 + r() * 0.5; add(s, 0.02, "Star " + (i + 1)); }
  const ridge = (y: number, amp: number, n: number, color: string, depth: number, name: string, seed: number, bottom = 1100) => {
    const q = rng(seed), pts: string[] = [`M -20 ${bottom}`, `L -20 ${y}`];
    for (let i = 0; i <= n; i++) pts.push(`L ${(1960 * i) / n - 20} ${y - q() * amp}`);
    pts.push(`L 1960 ${bottom} Z`);
    add(makeShape({ type: "path", d: pts.join(" ") }, 0, 0, color), depth, name);
  };
  ridge(640, 260, 9, "#2c5596", 0.2, "Far mountains", 3);
  ridge(760, 180, 14, "#1f3a73", 0.45, "Mid hills", 5);
  add(makeShape({ type: "rect", w: 1920, h: 360 }, 960, 900, "#1a3166"), 0.7, "Lake");
  for (let i = 0; i < 5; i++) { const g = makeShape({ type: "rect", w: 300 - i * 50, h: 5, r: 2.5 }, 1430 + (i % 2 ? 18 : -12), 900 + i * 26, "#e9f0ff"); g.opacity = 0.42 - i * 0.06; add(g, 0.7, "Moon glint " + (i + 1)); }
  ridge(840, 60, 20, "#0b1430", 1, "Near shore", 9, 870);
  add(makeShape({ type: "rect", w: 1960, h: 120 }, 960, 1030, "#0b1430"), 1.2, "Foreground bank");
  for (let i = 0; i < 26; i++) {
    const x = r() * 1920, h = 90 + r() * 170, t = makeShape({ type: "polygon", sides: 3, radius: h / 2 }, x, 850 - h * 0.25, i % 3 ? "#0d1a12" : "#0b1430");
    t.t.sy = 1.25; t.t.sx = 0.55 + r() * 0.2; add(t, 1.1, "Pine " + (i + 1));
  }
  return out;
}

function Panel() {
  const [cur, setCur] = useState(fill), setScene = useApp((s) => s.setScene);
  const addAll = (list: ShapeNode[], label: string) => { const s = useApp.getState(); setScene(addNodes(s.doc.scene, list), label); };
  const stress = () => {
    const r = rng(42), list: ShapeNode[] = [], kinds = ["rect", "ellipse", "polygon"] as const;
    for (let i = 0; i < 1000; i++) {
      const k = kinds[i % 3], sz = 12 + r() * 60, x = r() * 1920, y = r() * 1080, c = PALETTE[Math.floor(r() * PALETTE.length)];
      const g = k === "rect" ? { type: "rect" as const, w: sz, h: sz * (0.5 + r()), r: r() * 8 } : k === "ellipse" ? { type: "ellipse" as const, rx: sz / 2, ry: sz / 2 * (0.5 + r()) } : { type: "polygon" as const, sides: 3 + Math.floor(r() * 5), radius: sz / 2, star: r() < 0.3 ? 0.5 : undefined };
      const n = makeShape(g, x, y, c, "Test " + (i + 1)); n.t.rot = r() * 360; list.push(n);
    }
    addAll(list, "Stress test");
  };
  return (
    <>
      <h4>Environment</h4>
      <div className="dim">Fill colour for new shapes</div>
      <div className="swatches">{PALETTE.map((c) => <button key={c} className={"sw" + (c === cur ? " on" : "")} style={{ background: c, outline: c === cur ? "2px solid #fff" : "none" }} title={c} onClick={() => { fill = c; setCur(c); }} />)}</div>
      <button className="sample" onClick={() => addAll(sampleScene(), "Sample scene")}>Add sample: moonlit lake</button>
      <button className="stress" onClick={stress}>Stress test: add 1000 shapes</button>
      <p className="dim">Generators, scatter brush, wind / water / fire motion and image to vector arrive in Stages 2-4.</p>
    </>
  );
}

const mode: ModeModule = {
  id: "environment",
  tools: [
    { id: "select", label: "Select", key: "V", hint: "Click to select, drag to move, drag on empty space for a box" },
    { id: "rect", label: "Rectangle", key: "R", hint: "Drag to draw (Shift = square)", create: (x0, y0, x1, y1, sq) => { const b = box(x0, y0, x1, y1, sq); return b.w < 1 || b.h < 1 ? null : makeShape({ type: "rect", w: b.w, h: b.h }, b.cx, b.cy, fill); } },
    { id: "ellipse", label: "Ellipse", key: "E", hint: "Drag to draw (Shift = circle)", create: (x0, y0, x1, y1, sq) => { const b = box(x0, y0, x1, y1, sq); return b.w < 1 || b.h < 1 ? null : makeShape({ type: "ellipse", rx: b.w / 2, ry: b.h / 2 }, b.cx, b.cy, fill); } },
    { id: "polygon", label: "Polygon", key: "P", hint: "Drag from the centre", create: (x0, y0, x1, y1) => { const r = Math.hypot(x1 - x0, y1 - y0); return r < 1 ? null : makeShape({ type: "polygon", sides: 6, radius: r }, x0, y0, fill); } },
    { id: "star", label: "Star", key: "S", hint: "Drag from the centre", create: (x0, y0, x1, y1) => { const r = Math.hypot(x1 - x0, y1 - y0); return r < 1 ? null : makeShape({ type: "polygon", sides: 5, radius: r, star: 0.45 }, x0, y0, fill, "Star"); } },
  ],
  Panel,
};
export default mode;
