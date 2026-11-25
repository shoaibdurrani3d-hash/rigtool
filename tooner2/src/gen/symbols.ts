// Symbolism tools (like Illustrator's): brush over generated items to Shift, Scrunch (pull together, Alt = push apart), Size (Alt = smaller),
// Spin (Alt = the other way), Screen (fade, Alt = back to opaque); the Sprayer erases with Alt. Items inside the brush get a blue outline.
// Edits are stored per item in the generator (spec.edits), so they survive regenerate / colour / edge changes. One drag = one undo step.
import type { Ptr, ToolHandler } from "../ui/tools";
import type { GenSpec, GroupNode, Id, ItemEdit, Scene, ShapeNode } from "../core/types";
import { useApp } from "../ui/store";
import { worldBox } from "../ui/hit";
import { ASSETS } from "./assets";
import { genOf, instances, isChunk, regenerate, type Inst } from "./generate";
import { lib } from "./tools";
import { ensureLib } from "./library";

export type SymKind = "shift" | "scrunch" | "size" | "spin" | "screen" | "erase";
export const SYM_LABEL: Record<SymKind, string> = { shift: "Symbol shifter", scrunch: "Symbol scruncher", size: "Symbol sizer", spin: "Symbol spinner", screen: "Symbol screener", erase: "Erase items" };
export const sym = { intensity: 0.5 };
const S = () => useApp.getState();

// the generators the brush works on: the selected one, else every item generator in the scene
export function targets(scene: Scene): GroupNode[] {
  ensureLib(scene);
  const s = S(), g = s.selection.length ? genOf(scene, s.selection[0]) : null;
  if (g?.gen && ASSETS[g.gen.asset]) return [g];      // every generator (layers too: a whole range / lake / skyline can be shifted, sized, spun, faded)
  return Object.values(scene.nodes).filter((n): n is GroupNode => n.kind === "group" && !!n.gen && !!ASSETS[n.gen.asset] && n.visible && (ASSETS[n.gen.asset].kind === "item" || isChunk(n.gen)));      // with nothing selected: items + layer pieces (not whole backdrops)
}
// world boxes of every item (parent:gi) of the given generators, cached per scene
let boxCache: { scene: Scene | null; boxes: Map<string, { x0: number; y0: number; x1: number; y1: number }> } = { scene: null, boxes: new Map() };
export function itemBoxes(scene: Scene) {
  if (boxCache.scene === scene) return boxCache.boxes;
  const boxes = new Map<string, { x0: number; y0: number; x1: number; y1: number }>();
  for (const n of Object.values(scene.nodes)) {
    if (n.kind !== "shape" || n.gi === undefined || !n.parent || n.name.endsWith("cast shadow")) continue;
    const k = n.parent + ":" + n.gi, b = worldBox(scene, n as ShapeNode), o = boxes.get(k);
    boxes.set(k, o ? { x0: Math.min(o.x0, b.x0), y0: Math.min(o.y0, b.y0), x1: Math.max(o.x1, b.x1), y1: Math.max(o.y1, b.y1) } : b);
  }
  boxCache = { scene, boxes };
  return boxes;
}
// blue outlines of the items whose base is inside the brush
export function drawInRange(x: CanvasRenderingContext2D, px: number, scene: Scene, wx: number, wy: number, R: number) {
  const tg = targets(scene), boxes = itemBoxes(scene), gens = new Set(tg.map((g) => g.id)), whole = new Set(tg.filter((g) => ASSETS[g.gen!.asset].kind === "layer" && !isChunk(g.gen!)).map((g) => g.id));
  x.save(); x.strokeStyle = "#4da3ff"; x.lineWidth = 1.5 * px;
  for (const [k, b] of boxes) {
    if (!gens.has(k.slice(0, k.lastIndexOf(":")))) continue;
    const gid = k.slice(0, k.lastIndexOf(":")), wl = whole.has(gid);      // a whole layer (range, lake, skyline): the brush only has to touch it
    const bx = wl ? Math.max(b.x0, Math.min(b.x1, wx)) : (b.x0 + b.x1) / 2, by = wl ? Math.max(b.y0, Math.min(b.y1, wy)) : b.y1;
    if (Math.hypot(bx - wx, by - wy) > R) continue;
    x.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
  }
  x.restore();
}
const brushRing = (x: CanvasRenderingContext2D, px: number, p: Ptr, R: number, label: string) => {
  x.save(); x.strokeStyle = "#ffffff"; x.lineWidth = 1.5 * px; x.setLineDash([4 * px, 3 * px]); x.beginPath(); x.arc(p.wx, p.wy, R, 0, Math.PI * 2); x.stroke();
  x.setLineDash([]); x.strokeStyle = "#4da3ff"; x.beginPath(); x.arc(p.wx, p.wy, R * Math.max(0.15, sym.intensity), 0, Math.PI * 2); x.stroke();
  x.font = `${12 * px}px system-ui, sans-serif`; const w = x.measureText(label).width; x.fillStyle = "rgba(20,30,50,0.85)"; x.fillRect(p.wx + R + 4 * px, p.wy - 13 * px, w + 8 * px, 18 * px); x.fillStyle = "#fff"; x.fillText(label, p.wx + R + 8 * px, p.wy); x.restore();
};

// apply one brush step to one generator's items; returns the new edits (or null if nothing was in range)
export function brushStep(spec: GenSpec, list: Inst[], kind: SymKind, wx: number, wy: number, R: number, ddx: number, ddy: number, alt: boolean, k = sym.intensity): Record<number, ItemEdit> | null {
  const edits: Record<number, ItemEdit> = { ...(spec.edits ?? {}) };
  let hit = false;
  const meta = ASSETS[spec.asset], wl = meta.kind === "layer" && !isChunk(spec), a = spec.area ?? { x0: 0, y0: 0, x1: 1920, y1: 1080 }, lw = Math.abs(a.x1 - a.x0);
  for (const it of list) {
    const d = wl ? Math.hypot(Math.max(it.x, Math.min(it.x + lw, wx)) - wx, Math.max(it.y - spec.size, Math.min(it.y, wy)) - wy) : Math.hypot(it.x - wx, it.y - wy);      // whole layer: anywhere over it
    if (d > R) continue;
    const w = (1 - d / R) ** 2 * k * 2, e = { ...edits[it.gi] };
    hit = true;
    if (kind === "shift") { e.dx = (e.dx ?? 0) + ddx * w; e.dy = (e.dy ?? 0) + ddy * w; it.x += ddx * w; it.y += ddy * w; }
    else if (kind === "scrunch") { const f = (alt ? -0.06 : 0.06) * w, mx = (wx - it.x) * f, my = (wy - it.y) * f; e.dx = (e.dx ?? 0) + mx; e.dy = (e.dy ?? 0) + my; it.x += mx; it.y += my; }
    else if (kind === "size") { const f = alt ? 1 / (1 + 0.05 * w) : 1 + 0.05 * w; e.s = Math.min(6, Math.max(0.1, (e.s ?? 1) * f)); }
    else if (kind === "spin") e.rot = ((e.rot ?? 0) + (alt ? -1 : 1) * 4 * w + 540) % 360 - 180;
    else if (kind === "screen") e.op = Math.min(1, Math.max(0.05, alt ? (e.op ?? 1) + 0.04 * w : (e.op ?? 1) * (1 - 0.05 * w)));
    else if (kind === "erase") e.del = true;
    edits[it.gi] = e;
  }
  return hit ? edits : null;
}

export function symbolTool(kind: SymKind): () => ToolHandler {
  return () => {
    let hover: Ptr | null = null, base: Scene | null = null, last: Ptr | null = null, lists = new Map<Id, Inst[]>(), raf = 0, pend: Ptr[] = [];
    const flush = () => {
      raf = 0;
      if (!base || !pend.length) return;
      let sc = S().doc.scene;
      for (const p of pend) {
        const ddx = last ? p.wx - last.wx : 0, ddy = last ? p.wy - last.wy : 0; last = p;
        if (kind === "shift" && !ddx && !ddy) continue;
        for (const g of targets(sc)) {
          const cur = sc.nodes[g.id] as GroupNode; if (!cur?.gen) continue;
          let list = lists.get(g.id); if (!list) { list = instances(cur.gen); lists.set(g.id, list); }
          const ed = brushStep(cur.gen, list, kind, p.wx, p.wy, lib.brushRadius, ddx, ddy, p.alt);
          if (ed) { sc = regenerate(sc, g.id, { edits: ed }); if (kind === "erase") lists.delete(g.id); }
        }
      }
      pend = [];
      S().preview(sc);
    };
    return {
      down(p) { base = S().doc.scene; last = p; lists = new Map(); pend = kind === "shift" ? [] : [p]; if (pend.length) raf = requestAnimationFrame(flush); },
      move(p, samples) { hover = p; if (!base) return; pend.push(...(kind === "shift" ? samples : [p])); if (!raf) raf = requestAnimationFrame(flush); },
      up() {
        if (!base) return;
        if (raf) { cancelAnimationFrame(raf); flush(); }
        const b = base; base = null; last = null;
        S().commitFrom(b, SYM_LABEL[kind]);
      },
      overlay(x, px) {
        if (!hover) return;
        drawInRange(x, px, S().doc.scene, hover.wx, hover.wy, lib.brushRadius);
        brushRing(x, px, hover, lib.brushRadius, SYM_LABEL[kind] + (kind === "shift" ? "" : kind === "erase" ? "" : " (Alt = reverse)"));
      },
      busy: () => !!hover || !!base,
      cancel() { if (base) S().preview(base); base = null; hover = null; pend = []; },
    };
  };
}
