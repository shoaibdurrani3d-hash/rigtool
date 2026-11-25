// 3D world panel: start / remove, camera presets + sliders, time of day, far mountains, templates, objects; Turntable for selected art.
import type { Cam3, Scene, ShapeNode, World3 } from "../core/types";
import { useApp } from "../ui/store";
import { defaultWorld, orbitCam, removeWorld, setWorld } from "./engine";
import { WORLD_TEMPLATES, applyWorldTemplate } from "./templates";
import { TURN_VIEWS, autoMode, turnItem, type TurnMode } from "./turntable";
import { worldAff } from "../core/geom";
import { geomToPaths, mapPaths, toD } from "../core/paths";
import { addNodes, uid } from "../core/doc";
import type { Item } from "../gen/assets";
import { useState } from "react";

const S = () => useApp.getState();
const PRESETS: [string, string, Partial<Cam3>][] = [["eye", "Eye level", { h: 170, pitch: 3 }], ["c15", "15°", { h: 700, pitch: 15 }], ["c35", "35° (3/4)", { h: 1800, pitch: 35 }], ["c60", "60° high", { h: 4000, pitch: 60 }], ["top", "Top 90°", { h: 7000, pitch: 89 }], ["worm", "Worm's eye", { h: 35, pitch: -16 }]];
export function WorldPanel() {
  const scene = useApp((s) => s.doc.scene), w = scene.world;
  const set = (nw: World3, label: string, key?: string) => { const s = S(); s.setScene(setWorld(s.doc.scene, nw), label, key); };
  const cam = (c: Partial<Cam3>, label: string, key?: string) => w && set({ ...w, cam: { ...w.cam, ...c } }, label, key);
  if (!w) return <div className="world">
    <p className="dim">A ground map you place things on, seen through a camera: eye level, 15-90° high, looking up, turned. Buildings, tents and benches show their sides; trees and your art face the camera; lakes mirror everything.</p>
    <button className="world-start" onClick={() => set(defaultWorld(), "Start a 3D world")}>Start a 3D world</button>
    <div className="dim">or a template</div>
    <div className="grid2">{WORLD_TEMPLATES.map((t) => <button key={t.id} data-wtemplate={t.id} onClick={() => { const s = S(); s.setScene(applyWorldTemplate(s.doc.scene, t.id), "World template: " + t.label); }}>{t.label}</button>)}</div>
  </div>;
  return <div className="world">
    <div className="dim">Camera (tool C: drag to orbit, Shift pan, Alt forward, Ctrl height)</div>
    <div className="grid2 cam-presets">{PRESETS.map(([id, l, c]) => <button key={id} data-campreset={id} onClick={() => cam(c, "Camera: " + l)}>{l}</button>)}
      <button data-campreset="left" onClick={() => cam(orbitCam(w.cam, scene.frame.w, scene.frame.h, -45), "Turn left")}>⟲ Turn left 45°</button><button data-campreset="right" onClick={() => cam(orbitCam(w.cam, scene.frame.w, scene.frame.h, 45), "Turn right")}>Turn right 45° ⟳</button></div>
    {([["yaw", "Turn", -180, 180, 1], ["pitch", "Tilt", -30, 89, 1], ["h", "Height", 10, 9000, 5], ["fov", "Lens (fov)", 20, 100, 1]] as const).map(([k, l, a, b, st]) => <label key={k} className="prop slider"><span>{l}</span><input type="range" className={"cam-" + k} min={a} max={b} step={st} value={w.cam[k]} onChange={(e) => cam({ [k]: +e.target.value }, "Camera " + l, "cam:" + k)} /><code>{Math.round(w.cam[k])}</code></label>)}
    <div className="seg world-theme">{(["day", "golden", "dusk", "night"] as const).map((t) => <button key={t} data-v={t} className={w.theme === t ? "on" : ""} onClick={() => set({ ...w, theme: t }, "World: " + t)}>{t}</button>)}</div>
    <label className="prop chk"><input type="checkbox" checked={w.backdrop.some((b) => b.asset === "mountains")} onChange={(e) => set({ ...w, backdrop: e.target.checked ? [{ asset: "mountains" }] : [] }, "Far mountains")} /><span>Far mountains on the horizon</span></label>
    <p className="dim">World place (W): pick something in the library, click the ground (drag = which way it faces). Water: drag around a lake. Roads / paths: drag the line. Alt+click removes. {w.objs.length} objects.</p>
    <div className="dim">Templates (replace the world)</div>
    <div className="grid2">{WORLD_TEMPLATES.map((t) => <button key={t.id} data-wtemplate={t.id} onClick={() => { const s = S(); s.setScene(applyWorldTemplate(s.doc.scene, t.id), "World template: " + t.label); }}>{t.label}</button>)}</div>
    <div className="row2"><button className="world-clear" onClick={() => set({ ...w, objs: [] }, "World: clear")}>Clear objects</button><button className="world-remove" onClick={() => { const s = S(); s.setScene(removeWorld(s.doc.scene), "Remove the 3D world"); }}>Remove world</button></div>
  </div>;
}
// Turntable: the selected shapes as one piece of art, seen from 5 sides; the views are added next to it as groups you can edit / use
export function TurntablePanel() {
  const [mode, setMode] = useState<"auto" | TurnMode>("auto");
  const make = () => {
    const s = S(), sc = s.doc.scene, shapes = s.selection.map((id) => sc.nodes[id]).filter((n): n is ShapeNode => !!n && n.kind === "shape");
    if (!shapes.length) { s.say("Turntable: select the shapes of one piece of art first"); return; }
    const parts = shapes.map((n) => { const m = worldAff(sc, n, false); return { name: n.name, d: toD(mapPaths(geomToPaths(n.geom), (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]])), fill: n.fill, stroke: n.stroke, opacity: n.opacity }; });
    const item: Item = { parts, h: 1 }, md = mode === "auto" ? autoMode(item) : mode;
    let x0 = Infinity, x1 = -Infinity; for (const p of parts) for (const v of (p.d.match(/-?\d*\.?\d+/g) || []).map(Number).filter((_, i) => i % 2 === 0)) { x0 = Math.min(x0, v); x1 = Math.max(x1, v); }
    const step = (x1 - x0) * 1.35 || 200; let next: Scene = sc; const made: string[] = [];
    TURN_VIEWS.slice(1).forEach(([label, deg], i) => {
      const v = turnItem(item, deg, md), gid = uid("g");
      const kids = v.parts.map((p) => ({ id: uid("s"), kind: "shape" as const, name: label + " · " + p.name, parent: gid, visible: true, locked: false, opacity: p.opacity ?? 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path" as const, d: p.d || "M 0 0 Z" }, fill: p.fill, stroke: p.stroke ?? null }));
      next = addNodes(next, [{ id: gid, kind: "group", name: "Turntable: " + label, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: step * (i + 1), y: 0, rot: 0, sx: 1, sy: 1 }, children: kids.map((k) => k.id) }] as never);
      next = { ...next, nodes: { ...next.nodes, ...Object.fromEntries(kids.map((k) => [k.id, k])) } };      // the view's shapes live inside its group only
      made.push(gid);
    });
    s.setScene(next, "Turntable (" + md + ")"); s.select(made); s.say(`Turntable: 4 views (${TURN_VIEWS.slice(1).map((v) => v[0]).join(", ")}) added to the right, ${md} mode`);
  };
  return <div className="turntable">
    <p className="dim">Select a piece of vector art (its shapes), then make its other views: 3/4 left, side, 3/4 right, back. Round = plants, characters, rocks; Box = buildings, signs, props.</p>
    <div className="seg turn-mode">{(["auto", "round", "box"] as const).map((m) => <button key={m} data-v={m} className={mode === m ? "on" : ""} onClick={() => setMode(m)}>{m}</button>)}</div>
    <button className="turn-make" onClick={make}>Turntable: make the views</button>
  </div>;
}
