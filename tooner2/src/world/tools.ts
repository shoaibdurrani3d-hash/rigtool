// World tools: Camera (C) - drag to orbit / tilt, Shift+drag to pan, Alt+drag to move forward / back, Ctrl+drag to rise / sink;
// World place (W) - click the ground to place the library item there (drag = which way it faces), water = drag a lake shape, roads / paths /
// fences = drag their line; Alt+click removes the nearest object.
import type { Obj3, Scene, World3 } from "../core/types";
import { useApp } from "../ui/store";
import type { Ptr, ToolHandler } from "../ui/tools";
import { ASSETS } from "../gen/assets";
import { kindById, kindColors } from "../gen/categories";
import { lib } from "../gen/tools";
import { camera, newObj, orbitCam, pick, pt2, setWorld } from "./engine";

const S = () => useApp.getState();
const world = () => S().doc.scene.world;
export function worldCameraTool(): ToolHandler {
  let base: Scene | null = null, start: Ptr | null = null, cam0: World3["cam"] | null = null;
  return {
    down(p) { const w = world(); if (!w) { S().say("Start a 3D world first (panel: 3D world)"); return; } base = S().doc.scene; start = p; cam0 = { ...w.cam }; },
    move(p) {
      if (!base || !start || !cam0 || !p.buttons) return;
      const w = base.world!, dx = (p.wx - start.wx) * p.zoom, dy = (p.wy - start.wy) * p.zoom, c = { ...cam0 }, yr = (c.yaw * Math.PI) / 180;
      if (p.shift) { const k = Math.max(2, c.h) / 300; c.x -= (Math.cos(yr) * dx - Math.sin(yr) * dy) * k * 2; c.z -= (-Math.sin(yr) * dx - Math.cos(yr) * dy) * k * 2; }      // pan over the ground
      else if (p.alt) { const k = Math.max(4, c.h) / 60; c.x -= Math.sin(yr) * dy * k; c.z -= Math.cos(yr) * dy * k; }      // forward / back
      else if (p.ctrl) c.h = Math.max(8, cam0.h * Math.pow(1.01, -dy));      // rise / sink
      else { const s0 = base.frame; Object.assign(c, orbitCam(cam0, s0.w, s0.h, dx * 0.25, dy * 0.15)); }      // orbit around what it looks at + tilt
      S().preview(setWorld(base, { ...w, cam: c }));
    },
    up() { if (base) S().commitFrom(base, "World camera"); base = null; },
    overlay(x, px) { const w = world(); if (!w) return; x.save(); x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "rgba(20,30,50,0.8)"; x.fillRect(10 * px, 10 * px, 520 * px, 20 * px); x.fillStyle = "#fff"; x.fillText(`camera: turn ${Math.round(w.cam.yaw)}°  tilt ${Math.round(w.cam.pitch)}°  height ${Math.round(w.cam.h)} · drag = orbit, Shift = pan, Alt = forward, Ctrl = height`, 16 * px, 24 * px); x.restore(); },
    busy: () => !!world(),
    cancel() { if (base) S().preview(base); base = null; },
  };
}
// what the library item becomes in the world
export function worldKind(): { kind: string; extra: Partial<Obj3>; draw?: "line" | "shape" } {
  const a = lib.asset, k = kindById(lib.kind), cols = k && k.asset === a ? kindColors(k, lib.theme) ?? undefined : undefined;
  if (a === "building") { const st = String(k?.opts?.style ?? ["house", "apartment", "shop", "tower"][Math.floor(Math.random() * 4)]); const o: Record<string, number | string | boolean> = st === "house" ? { w: 520, d: 460, h: 600, roof: "gable" } : st === "apartment" ? { w: 600, d: 600, h: 1300, roof: "flat" } : st === "tower" ? { w: 560, d: 560, h: 2400, roof: "flat" } : { w: 560, d: 480, h: 640, shop: true, roof: "flat" };
    return { kind: "building", extra: { opts: o, colors: [["#e8c89a", "#d98a6a", "#7ab0c8", "#c87a8a", "#a8b880", "#9a8ac0"][Math.floor(Math.random() * 6)], "#b4433b", ["#d0504a", "#3a8ac0", "#e0a030"][Math.floor(Math.random() * 3)]] } }; }
  if (a === "tent") return { kind: "tent", extra: { colors: [["#f0a35e", "#5a8ac0", "#c0504a", "#7aa050"][Math.floor(Math.random() * 4)]] } };
  if (a === "bench") return { kind: "bench", extra: {} };
  if (a === "water") return { kind: "lake", extra: cols ? { colors: cols } : {}, draw: "shape" };
  if (a === "road" || a === "dirtpath" || a === "bricks" || a === "fence") return { kind: "road", extra: { opts: { width: a === "road" ? 720 : 360, sidewalk: a === "road" } }, draw: "line" };
  return { kind: a, extra: { s: lib.scale, ...(cols ? { colors: cols } : {}), ...(k?.opts ? { opts: k.opts } : {}) } };
}
export function worldPlaceTool(): ToolHandler {
  let base: Scene | null = null, at: [number, number] | null = null, line: [number, number][] | null = null, obj: Obj3 | null = null, hover: Ptr | null = null, startP: Ptr | null = null;
  const P = () => { const s = S().doc.scene; return camera(s.world!.cam, s.frame.w, s.frame.h); };
  return {
    down(p) {
      const w = world(); if (!w) { S().say("Start a 3D world first (panel: 3D world)"); return; }
      const g = pick(P(), p.wx, p.wy); if (!g) { S().say("Click on the ground (below the horizon)"); return; }
      base = S().doc.scene; startP = p;
      if (p.alt) {      // remove the nearest object
        let best = -1, bd = 400; w.objs.forEach((o, i) => { const pts = o.pts ?? [[o.x, o.z]]; const d = Math.min(...pts.map((q) => Math.hypot(q[0] - g[0], q[1] - g[1]))); if (d < bd) { bd = d; best = i; } });
        if (best >= 0) { S().setScene(setWorld(base, { ...w, objs: w.objs.filter((_, i) => i !== best) }), "World: remove"); } base = null; return;
      }
      const wk = worldKind();
      if (wk.draw) { line = [g]; at = null; obj = newObj(wk.kind, g[0], g[1], wk.extra); return; }
      at = g; obj = newObj(wk.kind, g[0], g[1], wk.extra);
      S().preview(setWorld(base, { ...w, objs: [...w.objs, obj] }));
    },
    move(p) {
      hover = p;
      if (!base || !obj || !p.buttons) return;
      const g = pick(P(), p.wx, p.wy); if (!g) return;
      if (line) { const l = line[line.length - 1]; if (Math.hypot(g[0] - l[0], g[1] - l[1]) > 60) line.push(g); return; }
      if (at && startP && Math.hypot(p.wx - startP.wx, p.wy - startP.wy) * p.zoom > 6) { obj = { ...obj, rot: (Math.atan2(g[0] - at[0], -(g[1] - at[1])) * 180) / Math.PI }; S().preview(setWorld(base, { ...base.world!, objs: [...base.world!.objs, obj] })); }      // drag = which way it faces
    },
    up() {
      if (!base || !obj) { base = null; return; }
      const w = base.world!;
      if (line) { if (line.length >= (obj.kind === "lake" ? 3 : 2)) { const o = { ...obj, pts: line }; S().setScene(setWorld(base, { ...w, objs: [...w.objs, o] }), "World: " + o.kind); } else S().say(obj.kind === "lake" ? "Drag around to draw the lake's shape" : "Drag to draw the line"); }
      else { S().preview(setWorld(base, { ...w, objs: [...w.objs, obj] })); S().commitFrom(base, "World: place " + obj.kind); }
      base = null; line = null; obj = null; at = null;
    },
    overlay(x, px) {
      const s = S().doc.scene; if (!s.world) return;
      if (line && line.length > 1) { const Pp = P(); x.save(); x.strokeStyle = "#4da3ff"; x.lineWidth = 2 * px; x.beginPath(); line.forEach((q, i) => { const v = pt2(Pp, [q[0], 0, q[1]]); if (v) (i ? x.lineTo(v[0], v[1]) : x.moveTo(v[0], v[1])); }); x.stroke(); x.restore(); }
      if (hover && !base) { const g = pick(P(), hover.wx, hover.wy); x.save(); x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#fff"; x.fillText(g ? `${ASSETS[lib.asset]?.label ?? lib.asset}: ${worldKind().draw === "line" ? "drag its line" : worldKind().draw === "shape" ? "drag around its shape" : "click to place, drag = facing"} · Alt+click removes` : "point at the ground", hover.wx + 12 * px, hover.wy - 8 * px); x.restore(); }
    },
    busy: () => !!world(),
    cancel() { if (base) S().preview(base); base = null; line = null; obj = null; },
  };
}
