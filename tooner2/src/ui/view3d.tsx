// 3D-9 🧊 3D View (owner 2026-12-16: "Build 3D-9", mockup tests/browser/mockups-3d9.html sheet 3; Cartoon Animator's camera toolbar 3D View:
// the scene seen from above, drag a character's blue arrow = its Z). The 3D stage (C2b) from above, turned so the camera looks up the
// window: the camera and what it sees, the world's props (buildings, tents, benches, roads, lakes, cards), every character standing in the
// world as a dot with its heading. Drag a dot = its ground X and Z; drag its blue arrow = only its depth (toward / away from the camera);
// the mouse wheel over a dot = depth too (Shift = bigger steps). With Auto-key on, keys on Ground X / Z already, or the 🎞 Motion clip
// window open it is a key at the playhead. The main canvas follows live (size, in front of / behind props).
import React, { useRef, useState } from "react";
import { Z_FOCAL } from "../core/geom";
import { useApp } from "./store";
import { setKey } from "../core/anim";
import type { Id, Obj3, Scene } from "../core/types";
import { rigOf, setRig } from "../core/rig";
import { groundAt, stageOf } from "../core/stage";
import { applyWorldTemplate } from "../world/templates";
import { layoutOf, wm } from "./editorWindows";
import { register } from "./shortcuts";

const S = () => useApp.getState();
const D = Math.PI / 180, W = 300, H = 300, PAD = 26;
type Fit = { cx: number; cz: number; yaw: number; k: number; ox: number; oy: number };
// world (x, z) -> camera-relative ground (right, forward)
const rel = (f: Fit, x: number, z: number): [number, number] => { const dx = x - f.cx, dz = z - f.cz, c = Math.cos(f.yaw * D), s = Math.sin(f.yaw * D); return [dx * c - dz * s, dx * s + dz * c]; };
const toS = (f: Fit, x: number, z: number): [number, number] => { const [u, v] = rel(f, x, z); return [f.ox + u * f.k, f.oy - v * f.k]; };
const fromS = (f: Fit, sx: number, sy: number): [number, number] => { const u = (sx - f.ox) / f.k, v = (f.oy - sy) / f.k, c = Math.cos(f.yaw * D), s = Math.sin(f.yaw * D); return [f.cx + u * c + v * s, f.cz - u * s + v * c]; };
export const stageChars = (s: Scene): Id[] => Object.values(s.nodes).filter((n) => !!stageOf(rigOf(n))).map((n) => n.id);
const objPts = (o: Obj3): [number, number][] => {
  if (o.pts?.length) return o.pts;
  const [w, d] = o.kind === "building" ? [Number(o.opts?.w ?? 520) * o.s, Number(o.opts?.d ?? 460) * o.s] : o.kind === "tent" ? [300 * o.s, 380 * o.s] : o.kind === "bench" ? [160 * o.s, 50 * o.s] : [120 * o.s, 120 * o.s];
  const c = Math.cos(o.rot * D), sn = Math.sin(o.rot * D); return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([x, z]) => [o.x + x * c + z * sn, o.z - x * sn + z * c] as [number, number]);
};
// fit: the camera, the props and the characters in the window (the camera at the bottom, looking up)
export function fitOf(s: Scene): Fit | null {
  const w = s.world; if (!w?.on) return null; const c = w.cam, f0: Fit = { cx: c.x, cz: c.z, yaw: c.yaw, k: 1, ox: 0, oy: 0 };
  const pts: [number, number][] = [[0, 0], [0, 600]];
  for (const o of w.objs) for (const p of objPts(o)) pts.push(rel(f0, p[0], p[1]));
  let far = 0; for (const id of stageChars(s)) { const st = stageOf(rigOf(s.nodes[id]))!, q = rel(f0, st.x, st.z); pts.push(q); far = Math.max(far, q[1]); }
  const lim = Math.max(3000, far + 2000); for (let i = pts.length - 1; i >= 0; i--) if (pts[i][1] > lim) pts.splice(i, 1);      // the area around the characters (a long street is cut off far away)
  let u0 = Math.min(...pts.map((p) => p[0])), u1 = Math.max(...pts.map((p) => p[0])), v1 = Math.max(...pts.map((p) => p[1]));
  const v0 = Math.min(0, ...pts.map((p) => p[1])); u0 = Math.min(u0, -200); u1 = Math.max(u1, 200); v1 = Math.max(Math.min(v1, lim), 600);
  const k = Math.min((W - 2 * PAD) / Math.max(1, u1 - u0), (H - 2 * PAD) / Math.max(1, v1 - v0));
  return { ...f0, k, ox: W / 2 - ((u0 + u1) / 2) * k, oy: H - PAD + v0 * k };
}
const clipWinOpen = () => !!layoutOf(S().mode).wins.mclip?.open;
// move a character on the stage (a key when Auto-key / keyed / the clip window is open)
function placed(base: Scene, id: Id, x: number, z: number): Scene {
  let s = setRig(base, id, (r) => ({ ...r, stage: { ...r.stage!, x: Math.round(x), z: Math.round(z) } }));
  if (clipWinOpen()) { const f = S().frame; s = setKey(setKey(s, id, "rig.stage.x", f, Math.round(x)), id, "rig.stage.z", f, Math.round(z)); }
  return s;
}
export function depthStep(id: Id, d: number) {
  const s = S().doc.scene, st = stageOf(rigOf(s.nodes[id])); if (!st || !s.world) return; const y = s.world.cam.yaw * D;
  S().setScene(placed(s, id, st.x + Math.sin(y) * d, st.z + Math.cos(y) * d), "3D View: depth", "v3dz:" + id);
}
// Objects (Z) (owner 2026-12-19: "Move Z ... does not show in the 3D View"): every top object of the scene from above - x across, its Z
// (Position Z, nearer +) toward the camera at the bottom. The picture is the line Z 0; nearer objects draw bigger and in front.
// Drag a dot = X and Z; the blue arrow / mouse wheel = only Z. A key when Auto-key is on or the object already has keys.
export const zObjs = (s: Scene): Id[] => s.root.filter((id) => s.nodes[id]?.visible !== false);
export function ObjZ() {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), svg = useRef<SVGSVGElement>(null), hold = useRef<{ x0: number; x1: number; z0: number } | null>(null);
  const ids = zObjs(sc), fw = sc.frame.w;
  const xs = ids.map((id) => sc.nodes[id].t.x), zs = ids.map((id) => sc.nodes[id].t.z ?? 0);
  const fit = hold.current ?? { x0: Math.min(0, ...xs) - 150, x1: Math.max(fw, ...xs) + 150, z0: Math.min(-1200, ...zs.map((z) => z - 300)) };
  const kx = (W - 2 * PAD) / (fit.x1 - fit.x0), kz = (H - 2 * PAD - 10) / (Z_FOCAL - fit.z0);
  const sx = (x: number) => PAD + (x - fit.x0) * kx, sy = (z: number) => PAD + (z - fit.z0) * kz;
  const pt = (e: { clientX: number; clientY: number }): [number, number] => { const b = svg.current!.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * W, ((e.clientY - b.top) / b.height) * H]; };
  const put = (s: Scene, id: Id, x: number, z: number): Scene => { const n = s.nodes[id]; return { ...s, nodes: { ...s.nodes, [id]: { ...n, t: { ...n.t, x: Math.round(x), z: Math.round(Math.min(z, Z_FOCAL * 0.9)) } } } }; };
  const startDrag = (e: React.PointerEvent, id: Id, mode: "xz" | "z") => {
    e.stopPropagation(); e.preventDefault(); if (e.button !== 0) return; S().select([id]);
    const base = S().doc.scene, n0 = base.nodes[id], p0 = pt(e); hold.current = fit; let moved = false;
    const mv = (ev: PointerEvent) => { const p = pt(ev); moved = true;
      S().preview(put(base, id, mode === "z" ? n0.t.x : n0.t.x + (p[0] - p0[0]) / kx, (n0.t.z ?? 0) + (p[1] - p0[1]) / kz)); };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); hold.current = null; if (moved) S().commitFrom(base, mode === "z" ? "3D View: Position Z" : "3D View: Position X and Z"); else useApp.setState({}); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const wheel = (e: React.WheelEvent) => { const id = (e.target as Element).closest("[data-v3zobj]")?.getAttribute("data-v3zobj"); if (!id) return; e.preventDefault();
    const s = S().doc.scene, n = s.nodes[id]; S().setScene(put(s, id, n.t.x, (n.t.z ?? 0) + (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 250 : 50)), "3D View: Position Z", "v3zz:" + id); };
  const cam: [number, number] = [sx(fw / 2), sy(Z_FOCAL)], far = sy(fit.z0), t = (far - cam[1]) / (sy(0) - cam[1]);
  const ray = (x: number) => cam[0] + (sx(x) - cam[0]) * t;
  return <div data-v3zview="1">
    <svg ref={svg} className="v3d-svg" viewBox={`0 0 ${W} ${H}`} width="100%" onWheel={wheel}>
      <rect x={0} y={0} width={W} height={H} className="v3d-bg" />
      <polygon points={`${cam[0]},${cam[1]} ${ray(0)},${far} ${ray(fw)},${far}`} className="v3d-view" />
      <line x1={sx(0)} y1={sy(0)} x2={sx(fw)} y2={sy(0)} className="v3z-pic" /><text x={sx(fw) + 3} y={sy(0) + 3} className="v3z-lab">Z 0</text>
      <g className="v3d-cam" transform={`translate(${cam[0]},${cam[1]})`}><rect x={-9} y={-5} width={18} height={12} rx={2} /><polygon points="-5,-5 5,-5 8,-11 -8,-11" /><text y={22} textAnchor="middle">📷 camera</text></g>
      {[...ids.filter((id) => !sel.includes(id)), ...ids.filter((id) => sel.includes(id))].map((id) => { const n = sc.nodes[id], x = sx(n.t.x), y = sy(n.t.z ?? 0), on = sel.includes(id);      // the selected on top (dots that overlap)
        return <g key={id} data-v3zobj={id} className={"v3d-char" + (on ? " on" : "")}>
          <g className="v3d-z" data-v3zz={id} onPointerDown={(e) => startDrag(e, id, "z")}><line x1={x} y1={y} x2={x} y2={y - 22} /><polygon points={`${x - 5},${y - 18} ${x + 5},${y - 18} ${x},${y - 27}`} /><title>Drag = only its Z (nearer + toward the camera)</title></g>
          <circle cx={x} cy={y} r={on ? 7 : 5.5} data-v3zdot={id} onPointerDown={(e) => startDrag(e, id, "xz")}><title>{n.name}: Z {Math.round(n.t.z ?? 0)} · drag = X and Z · wheel = Z</title></circle>
          <text x={x + 9} y={y + 4} className="v3d-name">{n.name}</text>
        </g>; })}
    </svg>
    <p className="dim v3d-help">Objects from above: the line Z 0 is the picture; nearer the camera (Z +) = bigger and in front. Drag a dot = X and Z · blue arrow / wheel = Z only · a key with Auto-key on or when the object has keys.</p>
  </div>;
}
export function View3D() {
  const w0 = useApp((s) => s.doc.scene.world), [tab, setTab] = useState<"world" | "z">("world");
  const make = <button className="mini pri v3d-make" onClick={() => S().setScene(applyWorldTemplate(S().doc.scene, "w-street"), "3D street")}>Make a 3D street</button>;
  if (!w0?.on) return <div className="v3d" data-v3d="1"><ObjZ /><p className="ced-p">No 3D world in this scene (a camera, props and a ground the characters stand on).</p>{make}</div>;
  return <div className="v3d" data-v3d="1"><div className="v3d-tabs">{(["world", "z"] as const).map((k) => <button key={k} className={"mini" + (tab === k ? " on" : "")} data-v3dtab={k} onClick={() => setTab(k)}>{k === "world" ? "3D world" : "Objects (Z)"}</button>)}</div>{tab === "z" ? <ObjZ /> : <World3D />}</div>;
}
function World3D() {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), drag = useRef<{ fit: Fit } | null>(null), svg = useRef<SVGSVGElement>(null);
  const w = sc.world!;
  const fit = drag.current?.fit ?? fitOf(sc)!, chars = stageChars(sc), selChar = sel.find((id) => rigOf(sc.nodes[id]));
  const pt = (e: React.PointerEvent | React.WheelEvent): [number, number] => { const b = svg.current!.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * W, ((e.clientY - b.top) / b.height) * H]; };
  const startDrag = (e: React.PointerEvent, id: Id, mode: "xz" | "z") => {
    e.stopPropagation(); e.preventDefault(); if (e.button !== 0) return; S().select([id]);
    const base = S().doc.scene, st0 = stageOf(rigOf(base.nodes[id]))!, f = fit, p0 = pt(e), g0 = fromS(f, p0[0], p0[1]); drag.current = { fit: f }; let moved = false;
    const y = f.yaw * D, fw: [number, number] = [Math.sin(y), Math.cos(y)];
    const mv = (ev: PointerEvent) => { const b = svg.current!.getBoundingClientRect(), g = fromS(f, ((ev.clientX - b.left) / b.width) * W, ((ev.clientY - b.top) / b.height) * H); let dx = g[0] - g0[0], dz = g[1] - g0[1];
      if (mode === "z") { const t = dx * fw[0] + dz * fw[1]; dx = fw[0] * t; dz = fw[1] * t; }
      moved = true; S().preview(placed(base, id, st0.x + dx, st0.z + dz)); };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); drag.current = null; if (moved) S().commitFrom(base, mode === "z" ? "3D View: depth" : "3D View: move on the ground"); else useApp.setState({}); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const cam = toS(fit, w.cam.x, w.cam.z), hf = Math.atan(Math.tan((w.cam.fov * D) / 2) * (sc.frame.w / sc.frame.h)), L = 2000 * fit.k;
  const fr = (a: number) => [cam[0] + Math.sin(a) * L, cam[1] - Math.cos(a) * L];
  const [la, lb] = [fr(-hf), fr(hf)], grid: number[] = []; for (let g = -20000; g <= 20000; g += 500) grid.push(g);
  const onStage = selChar ? !!stageOf(rigOf(sc.nodes[selChar])) : false;
  const turnOn = () => { if (!selChar) return; const s0 = S().doc.scene, n = s0.nodes[selChar], g = groundAt(w.cam, s0.frame.w, s0.frame.h, n.t.x, n.t.y);
    S().setScene(setRig(s0, selChar, (r) => ({ ...r, stage: { face: true, ...(r.stage ?? {}), on: true, x: g?.[0] ?? w.cam.x, z: g?.[1] ?? w.cam.z + 1200, h: w.cam.yaw + 180 } })), "Stand in the 3D world"); };
  return <div>
    <svg ref={svg} className="v3d-svg" viewBox={`0 0 ${W} ${H}`} width="100%" onWheel={(e) => { const id = (e.target as Element).closest("[data-v3dchar]")?.getAttribute("data-v3dchar"); if (!id) return; e.preventDefault(); depthStep(id, (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 250 : 50)); }}>
      <rect x={0} y={0} width={W} height={H} className="v3d-bg" />
      {grid.map((g) => { const a = toS(fit, g, -20000), b = toS(fit, g, 20000), c = toS(fit, -20000, g), d = toS(fit, 20000, g); return <g key={g}><line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className="v3d-grid" /><line x1={c[0]} y1={c[1]} x2={d[0]} y2={d[1]} className="v3d-grid" /></g>; })}
      <polygon points={`${cam[0]},${cam[1]} ${la[0]},${la[1]} ${lb[0]},${lb[1]}`} className="v3d-view" />
      {w.objs.map((o) => { const P = objPts(o).map((p) => toS(fit, p[0], p[1])), open = (o.kind === "road" || o.kind === "fence") && !!o.pts?.length;
        return open ? <polyline key={o.id} points={P.map((p) => p.join(",")).join(" ")} className={"v3d-o v3d-" + o.kind} style={{ strokeWidth: o.kind === "road" ? Math.max(3, Number(o.opts?.w ?? 600) * o.s * fit.k) : 2 }}><title>{o.kind}</title></polyline>
          : <polygon key={o.id} points={P.map((p) => p.join(",")).join(" ")} className={"v3d-o v3d-" + (["building", "tent", "bench", "lake"].includes(o.kind) ? o.kind : "card")}><title>{o.kind}</title></polygon>; })}
      <g className="v3d-cam" transform={`translate(${cam[0]},${cam[1]})`}><rect x={-9} y={-5} width={18} height={12} rx={2} /><polygon points="-5,-5 5,-5 8,-11 -8,-11" /><text y={22} textAnchor="middle">📷 camera</text></g>
      {chars.map((id) => { const n = sc.nodes[id], st = stageOf(rigOf(n))!, [x, y] = toS(fit, st.x, st.z), a = (st.h - fit.yaw) * D, on = sel.includes(id), zx = 0, zy = -26;
        return <g key={id} data-v3dchar={id} className={"v3d-char" + (on ? " on" : "")}>
          <line x1={x} y1={y} x2={x + Math.sin(a) * 16} y2={y - Math.cos(a) * 16} className="v3d-head" />
          <g className="v3d-z" data-v3dz={id} onPointerDown={(e) => startDrag(e, id, "z")}><line x1={x} y1={y} x2={x + zx} y2={y + zy} /><polygon points={`${x - 5},${y + zy + 4} ${x + 5},${y + zy + 4} ${x},${y + zy - 5}`} /><title>Drag = its depth (Z): toward / away from the camera</title></g>
          <circle cx={x} cy={y} r={on ? 8 : 6.5} data-v3ddot={id} onPointerDown={(e) => startDrag(e, id, "xz")}><title>{n.name}: drag = move on the ground (X and Z) · wheel = depth</title></circle>
          <text x={x + 10} y={y + 4} className="v3d-name">{n.name}</text>
        </g>; })}
    </svg>
    {!chars.length ? <p className="dim">No character stands in the 3D world yet.{selChar && !onStage ? "" : " Select one first."}</p> : null}
    {selChar && !onStage ? <button className="mini v3d-on" onClick={turnOn}>Stand {sc.nodes[selChar]?.name} in the 3D world</button> : null}
    <p className="dim v3d-help">Drag a dot = move on the ground · blue arrow / wheel = depth (Z) · {clipWinOpen() ? "keys at the playhead (the 🎞 clip window is open)" : "a key with Auto-key on, or when Ground X / Z already have keys"}.</p>
  </div>;
}
export const openView3D = () => wm.open("v3d", false);
for (const m of ["character", "animate"]) register({ id: "v3d." + m, label: "3D View (the 3D stage from above)", scope: m, defaults: ["Alt+V"], run: openView3D });
