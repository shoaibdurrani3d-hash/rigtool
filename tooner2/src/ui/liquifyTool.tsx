// Liquify (Shift+Q): brush over the selected shapes to reshape them like wet paint (Illustrator's liquify tools / Photoshop's Liquify):
// Push (forward warp), Twirl (Alt = the other way), Pucker (pull in), Bloat (push out), Smooth (relax the outline), Crystallize (spikes out),
// Wrinkle (random ripples). Size + strength in the panel (also [ / ] for size). Shapes become paths; generated items become plain shapes.
import { useState } from "react";
import type { Id, Scene } from "../core/types";
import { mapPaths, type SubPath } from "../core/paths";
import { readTarget } from "./directTool";
import { editableShapes } from "./transformTool";
import { hitTest } from "./hit";
import { itemOf } from "../core/doc";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";

export type LiqMode = "push" | "twirl" | "pucker" | "bloat" | "smooth" | "crystal" | "wrinkle";
export const LIQ_MODES: [LiqMode, string][] = [["push", "Push"], ["twirl", "Twirl"], ["pucker", "Pucker"], ["bloat", "Bloat"], ["smooth", "Smooth"], ["crystal", "Crystallize"], ["wrinkle", "Wrinkle"]];
export const liquify = { mode: "push" as LiqMode, size: 120, strength: 0.5 };
const S = () => useApp.getState();
interface Work { id: Id; sp: SubPath[]; write: (sp: SubPath[]) => Scene }

// one brush dab at (cx, cy); dx / dy = how far the brush moved since the last dab; returns true if anything changed
export function dab(sp: SubPath[], mode: LiqMode, cx: number, cy: number, r: number, k: number, dx = 0, dy = 0, alt = false, seed = 0): boolean {
  let hit = false; const r2 = r * r;
  const fall = (x: number, y: number) => { const d2 = (x - cx) ** 2 + (y - cy) ** 2; if (d2 >= r2) return 0; const u = 1 - d2 / r2; return u * u; };
  const move = (x: number, y: number, w: number): [number, number] => {
    switch (mode) {
      case "push": return [x + dx * w * k * 1.6, y + dy * w * k * 1.6];
      case "twirl": { const a = (alt ? -1 : 1) * w * k * 0.35, c = Math.cos(a), s = Math.sin(a), ox = x - cx, oy = y - cy; return [cx + ox * c - oy * s, cy + ox * s + oy * c]; }
      case "pucker": return [x + (cx - x) * w * k * 0.25, y + (cy - y) * w * k * 0.25];
      case "bloat": return [x - (cx - x) * w * k * 0.25, y - (cy - y) * w * k * 0.25];
      case "crystal": { const d = Math.hypot(x - cx, y - cy) || 1; return [x + ((x - cx) / d) * w * k * r * 0.12, y + ((y - cy) / d) * w * k * r * 0.12]; }
      case "wrinkle": { const h = Math.sin(x * 12.9898 + y * 78.233 + seed) * 43758.5453, n = (h - Math.floor(h)) * 2 - 1, m = Math.cos(x * 4.1 + y * 7.3 + seed) ; return [x + n * w * k * r * 0.06, y + m * w * k * r * 0.06]; }
      default: return [x, y];
    }
  };
  for (const s of sp) {
    const N = s.nodes, n = N.length;
    if (mode === "smooth") {      // each anchor moves toward the middle of its neighbours, handles shrink a little
      const old = N.map((q) => ({ ...q }));
      for (let i = 0; i < n; i++) { const w = fall(old[i].x, old[i].y); if (!w) continue; const a = old[(i - 1 + n) % n], b = old[(i + 1) % n]; if (!s.closed && (i === 0 || i === n - 1)) continue; const t = w * k * 0.5; N[i].x += ((a.x + b.x) / 2 - old[i].x) * t; N[i].y += ((a.y + b.y) / 2 - old[i].y) * t; N[i].ix *= 1 - t * 0.3; N[i].iy *= 1 - t * 0.3; N[i].ox *= 1 - t * 0.3; N[i].oy *= 1 - t * 0.3; hit = true; }
      continue;
    }
    for (const q of N) {
      const w = fall(q.x, q.y); if (!w) continue; hit = true;
      const [nx, ny] = move(q.x, q.y, w), [ax, ay] = move(q.x + q.ix, q.y + q.iy, fall(q.x + q.ix, q.y + q.iy) || w), [bx, by] = move(q.x + q.ox, q.y + q.oy, fall(q.x + q.ox, q.y + q.oy) || w);
      q.x = nx; q.y = ny; q.ix = ax - nx; q.iy = ay - ny; q.ox = bx - nx; q.oy = by - ny;
    }
  }
  return hit;
}
// more points where needed so the brush can bend the outline (segments longer than ~1/4 of the brush are split)
function dense(sp: SubPath[], r: number): SubPath[] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of sp) for (const q of s.nodes) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
  const n = Math.max(1, Math.min(24, Math.ceil(Math.max(x1 - x0, y1 - y0) / (1.5 * (r / 4)))));
  return mapPaths(sp, (x, y) => [x, y], n);
}
export function liquifyTool(): ToolHandler {
  let orig: Scene | null = null, base: Scene | null = null, work: Work[] = [], last: Ptr | null = null, hover: Ptr | null = null, raf = 0, pend: Ptr | null = null, timer = 0, seed = 0;
  const r = (_p: Ptr) => liquify.size / 2;      // size = brush diameter in page units
  const step = (p: Ptr) => {
    if (!base || !last) return;
    const dx = p.wx - last.wx, dy = p.wy - last.wy, rad = r(p);
    let changed = false;
    for (const w of work) if (dab(w.sp, liquify.mode, p.wx, p.wy, rad, liquify.strength, dx, dy, p.alt, seed)) changed = true;
    last = p;
    if (!changed) return;
    const nodes = { ...base.nodes }; for (const w of work) nodes[w.id] = w.write(w.sp).nodes[w.id];
    base = { ...base, nodes }; S().preview(base);
  };
  const tick = () => { raf = 0; if (pend) step(pend); };
  return {
    down(p) {
      const s = S();
      if (!s.selection.length) { const id = hitTest(s.doc.scene, p.wx, p.wy, 4 / p.zoom); if (!id) { s.say("Liquify: select shapes first (or click one), then brush over them"); return; } s.select(itemOf(s.doc.scene, id)); }
      orig = S().doc.scene;
      const e = editableShapes(orig, S().selection); base = e.scene;
      if (e.sel) S().select(e.sel);
      work = e.shapes.map((id) => { const t = readTarget(base!, { kind: "shape", id }); return t ? { id, sp: dense(t.sp, r(p)), write: t.write } : null; }).filter((w): w is Work => !!w);
      last = p; seed = Math.random() * 100;
      if (liquify.mode !== "push") { clearInterval(timer); timer = window.setInterval(() => { if (last) { pend = last; step(last); } }, 40); }      // holding still keeps twirling / puckering
    },
    move(p) { hover = p; if (!base || !p.buttons) return; pend = p; if (!raf) raf = requestAnimationFrame(tick); },
    up() {
      clearInterval(timer); timer = 0; if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (orig && base) { S().preview(base); S().commitFrom(orig, "Liquify: " + liquify.mode); }
      orig = base = null; work = []; last = null; pend = null;
    },
    key(e) {
      if ((e.key === "[" || e.key === "]") && !e.ctrlKey && !e.metaKey) { liquify.size = Math.max(10, Math.min(2000, liquify.size * (e.key === "]" ? 1.2 : 1 / 1.2))); return true; }
      if (e.key === "Escape" && orig) { clearInterval(timer); S().preview(orig); orig = base = null; work = []; return true; }
      return false;
    },
    overlay(x, px) {
      const p = hover; if (!p) return;
      x.save(); x.strokeStyle = "#ffffff"; x.lineWidth = 1.5 * px; x.setLineDash([5 * px, 4 * px]); x.beginPath(); x.arc(p.wx, p.wy, liquify.size / 2, 0, Math.PI * 2); x.stroke(); x.setLineDash([]);
      x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#fff"; x.fillText(`Liquify: ${LIQ_MODES.find((m) => m[0] === liquify.mode)![1]}${liquify.mode === "twirl" ? " (Alt = other way)" : ""} · [ ] size`, p.wx + liquify.size / 2 + 6 * px, p.wy); x.restore();
    },
    busy: () => !!orig,
    cancel() { clearInterval(timer); if (orig) S().preview(orig); orig = base = null; work = []; },
  };
}

export function LiquifyPanel() {
  const [, tick] = useState(0), up = () => tick((v) => v + 1);
  return <div className="liquify">
    <div className="dim">Liquify (Shift+Q): brush over the selected shapes</div>
    <div className="seg liq-mode wrap">{LIQ_MODES.map(([m, l]) => <button key={m} data-v={m} className={liquify.mode === m ? "on" : ""} onClick={() => { liquify.mode = m; up(); }}>{l}</button>)}</div>
    <label className="prop slider"><span>Size</span><input type="range" className="liq-size" min={10} max={1200} step={5} value={liquify.size} onChange={(e) => { liquify.size = +e.target.value; up(); }} /><code>{Math.round(liquify.size)}</code></label>
    <label className="prop slider"><span>Strength</span><input type="range" className="liq-strength" min={0.05} max={1} step={0.05} value={liquify.strength} onChange={(e) => { liquify.strength = +e.target.value; up(); }} /><code>{liquify.strength.toFixed(2)}</code></label>
    <p className="dim">Push drags the outline along; Twirl / Pucker / Bloat keep working while you hold still. [ and ] change the size. Shapes become paths you can keep editing (D); generated trees become plain shapes.</p>
  </div>;
}
