// Modifier handles (owner round 6): the anchors of the modifiers drawn on the canvas and dragged with the mouse - attractor / vortex centre
// and radius, the floor (pivot + angle handle), the water line, the liquify spot, the path-follow progress. A drag edits the setting; if
// the setting is animated (⏱) or "Key handle drags" is on, the drag writes a key at the playhead. One undo step per drag.
import type { Scene } from "../core/types";
import type { Modifier } from "../core/mods";
import { MODK, setKey } from "../core/anim";
import { affApply, worldAff } from "../core/geom";
import { targetBox } from "../core/deform";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";

export const handles = { autoKey: false, hot: null as string | null };
const S = () => useApp.getState();
const num = (v: unknown, d = 0) => (typeof v === "number" ? v : typeof v === "string" && v !== "" && !Number.isNaN(+v) ? +v : d);
export interface Handle { id: string; mod: Modifier; kind: "center" | "radius" | "pivot" | "angle" | "line" | "spot"; x: number; y: number; color: string; label: string }

export function handlesOf(sc: Scene): Handle[] {
  const out: Handle[] = [];
  for (const m of sc.mods ?? []) {
    if (!m.on) continue; const p = m.p;
    if (m.type === "attract" || m.type === "vortex") {
      const cx = num(p.cx), cy = num(p.cy), R = num(p.radius, 600), col = m.type === "vortex" ? "#c08aff" : p.mode === "repel" ? "#ff6a6a" : "#7dff9a";
      out.push({ id: m.id + ":c", mod: m, kind: "center", x: cx, y: cy, color: col, label: m.name + " · centre" }, { id: m.id + ":r", mod: m, kind: "radius", x: cx + R, y: cy, color: col, label: m.name + " · radius" });
    } else if (m.type === "collide") {
      const y = num(p.floor, sc.frame.h), px = num(p.px, sc.frame.w / 2), a = (num(p.angle) * Math.PI) / 180;
      out.push({ id: m.id + ":p", mod: m, kind: "pivot", x: px, y, color: "#ffb04d", label: m.name + " · floor" }, { id: m.id + ":a", mod: m, kind: "angle", x: px + Math.cos(a) * 260, y: y + Math.sin(a) * 260, color: "#ffb04d", label: m.name + " · floor angle" });
    } else if (m.type === "buoyancy") out.push({ id: m.id + ":l", mod: m, kind: "line", x: sc.frame.w / 2, y: num(p.surface, 700), color: "#4dc3ff", label: m.name + " · water line" });
    else if (m.type === "liquify" && m.targets[0] && sc.nodes[m.targets[0]]) {
      const B = targetBox(sc, m.targets[0]), W = worldAff(sc, sc.nodes[m.targets[0]], false), [x, y] = affApply(W, B.x0 + num(p.u, 0.5) * (B.x1 - B.x0), B.y0 + num(p.v, 0.5) * (B.y1 - B.y0));
      out.push({ id: m.id + ":s", mod: m, kind: "spot", x, y, color: "#5fd0ff", label: m.name + " · spot" });
    }
  }
  return out;
}
// the settings a handle drag writes
function apply(sc: Scene, h: Handle, x: number, y: number, shift: boolean): Record<string, number> {
  const p = h.mod.p;
  switch (h.kind) {
    case "center": return { cx: Math.round(x), cy: Math.round(y) };
    case "radius": return { radius: Math.max(10, Math.round(Math.hypot(x - num(p.cx), y - num(p.cy)))) };
    case "pivot": return { px: Math.round(x), floor: Math.round(y) };
    case "angle": { let a = (Math.atan2(y - num(p.floor, sc.frame.h), x - num(p.px, sc.frame.w / 2)) * 180) / Math.PI; if (a > 90) a -= 180; if (a < -90) a += 180; a = Math.max(-80, Math.min(80, a)); return { angle: shift ? Math.round(a / 15) * 15 : Math.round(a * 2) / 2 }; }
    case "line": return { surface: Math.round(y) };
    case "spot": {
      const t = sc.nodes[h.mod.targets[0]]; if (!t) return {};
      const B = targetBox(sc, t.id), W = worldAff(sc, t, false), det = W[0] * W[3] - W[1] * W[2] || 1, dx = x - W[4], dy = y - W[5], lx = (W[3] * dx - W[2] * dy) / det, ly = (-W[1] * dx + W[0] * dy) / det;
      return { u: Math.round(((lx - B.x0) / (B.x1 - B.x0 || 1)) * 100) / 100, v: Math.round(((ly - B.y0) / (B.y1 - B.y0 || 1)) * 100) / 100 };
    }
  }
}
const write = (sc: Scene, id: string, vals: Record<string, number>): Scene => ({ ...sc, mods: (sc.mods ?? []).map((q) => (q.id === id ? { ...q, p: { ...q.p, ...vals } } : q)) });

export function modHandlesTool(): ToolHandler {
  let drag: { h: Handle; base: Scene; vals: Record<string, number> } | null = null, hover: Ptr | null = null;
  const pick = (sc: Scene, p: Ptr) => { let best: Handle | null = null, bd = 12 / p.zoom; for (const h of handlesOf(sc)) { const d = Math.hypot(h.x - p.wx, h.y - p.wy); if (d < bd) { bd = d; best = h; } } return best; };
  return {
    down(p) {
      const sc = S().doc.scene, h = pick(sc, p);
      if (!h) { if (!handlesOf(sc).length) S().say("No modifier handles here: add an Attractor, Vortex, Collision (floor), Buoyancy or Liquify modifier"); return; }
      drag = { h, base: sc, vals: {} };
    },
    move(p) {
      hover = p; handles.hot = drag?.h.id ?? pick(S().doc.scene, p)?.id ?? null;
      if (!drag || !p.buttons) return;
      drag.vals = apply(drag.base, drag.h, p.wx, p.wy, p.shift);
      S().preview(write(drag.base, drag.h.mod.id, drag.vals));
    },
    up() {
      if (!drag) return;
      const d = drag; drag = null;
      if (!Object.keys(d.vals).length) return;
      if (handles.autoKey) {      // key every moved setting at the playhead (starts the track if needed)
        let sc = S().doc.scene; const f = S().frame;
        if (!sc.anim) sc = { ...sc, anim: { fps: 24, frames: 120, tracks: {} } };
        for (const k in d.vals) sc = setKey(sc, MODK + d.h.mod.id, "p." + k, f, d.vals[k]);
        S().preview(sc);
      }
      S().commitFrom(d.base, "Move " + d.h.label);
    },
    busy: () => !!drag,
    cancel() { if (drag) { S().preview(drag.base); drag = null; } },
    overlay(x, px) {
      const sc = S().doc.scene, hs = handlesOf(sc);
      x.save(); x.font = `${11 * px}px system-ui, sans-serif`;
      for (const h of hs) {
        const hot = handles.hot === h.id, r = (hot ? 8 : 6) * px;
        if (h.kind === "radius") { x.setLineDash([6 * px, 5 * px]); x.strokeStyle = h.color; x.lineWidth = 1.2 * px; x.beginPath(); x.arc(num(h.mod.p.cx), num(h.mod.p.cy), Math.hypot(h.x - num(h.mod.p.cx), h.y - num(h.mod.p.cy)), 0, Math.PI * 2); x.stroke(); x.setLineDash([]); }
        if (h.kind === "angle") { x.strokeStyle = h.color; x.lineWidth = 1.2 * px; x.beginPath(); x.moveTo(num(h.mod.p.px, sc.frame.w / 2), num(h.mod.p.floor, sc.frame.h)); x.lineTo(h.x, h.y); x.stroke(); }
        x.fillStyle = hot ? "#ffffff" : h.color; x.strokeStyle = "#101010"; x.lineWidth = 2 * px;
        x.beginPath(); if (h.kind === "angle" || h.kind === "radius") x.rect(h.x - r, h.y - r, 2 * r, 2 * r); else x.arc(h.x, h.y, r, 0, Math.PI * 2); x.fill(); x.stroke();
        if (hot) { x.fillStyle = "#fff"; x.fillText(h.label, h.x + 12 * px, h.y - 10 * px); }
      }
      if (!hs.length && hover) { x.fillStyle = "#fff"; x.fillText("add an Attractor, Vortex, Collision, Buoyancy or Liquify modifier to get handles", hover.wx + 12 * px, hover.wy); }
      x.restore();
    },
  };
}
