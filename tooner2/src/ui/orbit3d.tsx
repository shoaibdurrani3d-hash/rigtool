// Phase 0.4 (owner plan 2026-12-20, mockup p0/mock/v3d.png): the 3D view ON THE CANVAS - the whole stage turns 3D, not a side window.
//   Every top object stands in 3D as a flat card at its real depth: its Position Z (nearer +), placed on the 2D camera's ray so the
//   default 3D camera (= "Back to the 2D camera") shows exactly the 2D picture. Orbit (drag), pan (right-drag / Shift+drag), zoom
//   (wheel), Frame all, a view cube (Front / Back / Left / Right / Top), the 2D camera frame (the picture at Z 0, dashed), a floor
//   grid, soft floor shadows and - for rigged characters - the 3D skeleton (each joint from the rig's front view + side view, as the
//   3D Motion dummy). A click on a card selects it. Drawn with CSS 3D (the browser sorts depth); cards are seen flat from the side.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { useApp } from "./store";
import { Z_FOCAL, worldAff } from "../core/geom";
import { shapesOf } from "../core/myChars";
import { rigOf } from "../core/rig";
import { isBoneChar } from "../core/freeBones";
import { dummy3D } from "../core/motion3d";
import type { Id, Scene, SceneNode } from "../core/types";
import { register } from "./shortcuts";
import { GuideButton } from "./guideView";

type Show = { chars: boolean; skel: boolean; frame: boolean; grid: boolean; scenery: boolean; face: boolean };
type St = { on: boolean; yaw: number; pitch: number; dist: number; T: [number, number, number] | null; show: Show };
const LS = "t2.orbit";
const load = (): Show => { try { return { chars: true, skel: false, frame: true, grid: true, scenery: false, face: true, ...JSON.parse(localStorage.getItem(LS) || "{}") }; } catch { return { chars: true, skel: false, frame: true, grid: true, scenery: false, face: true }; } };
export const useOrbit = create<St>(() => ({ on: false, yaw: 0, pitch: 0, dist: Z_FOCAL, T: null, show: load() }));
export const setOrbitShow = (k: keyof Show, v: boolean) => { const show = { ...useOrbit.getState().show, [k]: v }; useOrbit.setState({ show }); try { localStorage.setItem(LS, JSON.stringify(show)); } catch { /* fine */ } };
// "Back to the 2D camera": the 3D camera where the 2D camera is (the picture fills the view as in 2D)
export const backTo2D = () => useOrbit.setState({ yaw: 0, pitch: 0, dist: Z_FOCAL, T: null });
export const toggleOrbit = (v?: boolean) => { const was = useOrbit.getState().on, on = v ?? !was; useOrbit.setState({ on }); if (on && !was) { useOrbit.setState({ yaw: -28, pitch: 16 }); frameCards(); } };
// Frame all: the camera turns about the middle of what is shown and backs off until it all fits
const lastSize = { w: 1100, h: 700 };
export function frameCards() {
  const sc = useApp.getState().doc.scene, st = useOrbit.getState(), all = cardsOf(sc), sh = all.filter((c) => (c.char ? st.show.chars : st.show.scenery)), L = sh.length ? sh : all, fw = sc.frame.w, fh = sc.frame.h;
  if (!L.length) { backTo2D(); return; }
  const x0 = Math.min(...L.map((c) => c.x)), x1 = Math.max(...L.map((c) => c.x + c.w)), y0 = Math.min(...L.map((c) => c.y)), y1 = Math.max(...L.map((c) => c.y + c.h)), z0 = Math.min(...L.map((c) => c.z)), z1 = Math.max(...L.map((c) => c.z));
  const r = Math.max(120, Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2), k = Math.min(lastSize.w / fw, lastSize.h / fh) * 0.86, half = Math.min(lastSize.w, lastSize.h) / 2;
  useOrbit.setState({ T: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], dist: Math.max(300, (r * Z_FOCAL * k) / half * 1.45) });
}

const S = () => useApp.getState();
export const isChar = (n: SceneNode | undefined) => !!n && (!!rigOf(n) || isBoneChar(n));
const zScaleOf = (z: number) => Z_FOCAL / (Z_FOCAL - Math.min(z, Z_FOCAL * 0.9));
const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
export type Card = { id: Id; name: string; char: boolean; url: string; x: number; y: number; w: number; h: number; z: number; foot: number; cx: number };
// a top object -> its card in 3D: the picture as drawn (screen space) put back on its depth plane along the 2D camera's rays
export function cardsOf(sc: Scene): Card[] {
  const cx = sc.frame.w / 2, cy = sc.frame.h / 2, out: Card[] = [];
  for (const id of sc.root) {
    const n = sc.nodes[id]; if (!n || n.visible === false) continue;
    const { paths, box } = shapesOf(sc, id); if (!box || !paths.length) continue;
    const z = n.t.z ?? 0, s = zScaleOf(z), bw = box.x1 - box.x0, bh = box.y1 - box.y0; if (bw < 0.5 || bh < 0.5) continue;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.x0} ${box.y0} ${bw} ${bh}" width="${Math.ceil(bw)}" height="${Math.ceil(bh)}">` + paths.map((p) => `<path d="${esc(p.d)}" fill="${esc(p.fill)}" fill-rule="${p.ev ? "evenodd" : "nonzero"}"${p.stroke !== "none" && p.w > 0 ? ` stroke="${esc(p.stroke)}" stroke-width="${p.w}"` : ""}${p.op < 1 ? ` opacity="${p.op}"` : ""}/>`).join("") + "</svg>";
    const X0 = cx + (box.x0 - cx) / s, Y0 = cy + (box.y0 - cy) / s;
    out.push({ id, name: n.name, char: isChar(n), url: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg), x: X0, y: Y0, w: bw / s, h: bh / s, z, foot: Y0 + bh / s, cx: X0 + bw / s / 2 });
  }
  return out;
}
// a rigged character's 3D skeleton in world space (front view = x / y, side view = depth; turned by the character's view)
export function skeletonOf(sc: Scene, id: Id): { a: [number, number, number]; b: [number, number, number]; side: string }[] {
  const n = sc.nodes[id], r = rigOf(n); if (!n || !r) return [];
  const cx = sc.frame.w / 2, cy = sc.frame.h / 2, z = n.t.z ?? 0, s = zScaleOf(z), A = worldAff(sc, n, false), k = Math.hypot(A[0], A[1]) / s;
  const rx = r.root?.x ?? 0, v = ((r.view ?? 0) * Math.PI) / 180, c = Math.cos(v), sn = Math.sin(v);
  const P = (q: number[]): [number, number, number] => {
    const lx = q[0] + rx, d = q[2], px = A[0] * lx + A[2] * q[1] + A[4], py = A[1] * lx + A[3] * q[1] + A[5];
    const X = cx + (px - cx) / s, Y = cy + (py - cy) / s, ox = A[4], oX = cx + (ox - cx) / s, dx = X - oX;      // turned about the character's own vertical axis
    return [oX + dx * c + d * k * sn * Math.sign(A[0] || 1), Y, z + d * k * c - dx * sn];
  };
  return dummy3D(r).bones.map((b) => ({ a: P(b.a), b: P(b.b), side: b.side }));
}

// a 3D line as a thin box: from a, length |b - a|, turned to b (CSS: rotateZ first, then rotateY)
function seg(a: number[], b: number[]) { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], h = Math.hypot(dx, dz), L = Math.hypot(h, dy); return { L, tf: `translate3d(${a[0]}px,${a[1]}px,${a[2]}px) rotateY(${Math.atan2(-dz, dx)}rad) rotateZ(${Math.atan2(dy, h)}rad)` }; }

export function Orbit3D() {
  const on = useOrbit((q) => q.on), st = useOrbit(), sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection);
  const box = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 800, h: 600 });
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight }); return () => ro.disconnect(); }, [on]);
  const cards = useMemo(() => (on ? cardsOf(sc) : []), [on, sc]);
  if (!on) return null;
  lastSize.w = size.w; lastSize.h = size.h;
  const fw = sc.frame.w, fh = sc.frame.h, k = Math.min(size.w / fw, size.h / fh) * 0.86, P = Z_FOCAL * k;
  const T = st.T ?? [fw / 2, fh / 2, 0], chars = cards.filter((c) => c.char), shown = cards.filter((c) => (c.char ? st.show.chars : st.show.scenery));
  const floor = chars.length ? Math.max(...chars.map((c) => c.foot)) : fh;
  const world = `translateZ(${P - st.dist * k}px) rotateX(${-st.pitch}deg) rotateY(${st.yaw}deg) scale3d(${k},${k},${k}) translate3d(${-T[0]}px,${-T[1]}px,${-T[2]}px)`;
  const G = 6000, gx = T[0] - G / 2, gz = -G / 2 - 1200;
  // mouse: drag = orbit, right / Shift / middle drag = pan, wheel = zoom; a click without moving on a card = select it
  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest(".o3-ui")) return; e.preventDefault();
    const pan = e.button === 2 || e.button === 1 || e.shiftKey, x0 = e.clientX, y0 = e.clientY, s0 = useOrbit.getState(), T0 = s0.T ?? [fw / 2, fh / 2, 0]; let moved = false;
    const card = (e.target as HTMLElement).closest("[data-o3card]")?.getAttribute("data-o3card");
    const mv = (ev: PointerEvent) => { const dx = ev.clientX - x0, dy = ev.clientY - y0; if (Math.abs(dx) + Math.abs(dy) > 3) moved = true; if (!moved) return;
      if (pan) { const u = s0.dist / Z_FOCAL / k, y = (s0.yaw * Math.PI) / 180; useOrbit.setState({ T: [T0[0] - dx * u * Math.cos(y), T0[1] - dy * u, T0[2] - dx * u * Math.sin(y)] }); }
      else useOrbit.setState({ yaw: s0.yaw + dx * 0.4, pitch: Math.max(-10, Math.min(89, s0.pitch + dy * 0.3)) }); };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (!moved) S().select(card ? [card] : []); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const wheel = (e: React.WheelEvent) => { const d = useOrbit.getState().dist; useOrbit.setState({ dist: Math.max(150, Math.min(Z_FOCAL * 12, d * (e.deltaY > 0 ? 1.12 : 1 / 1.12))) }); };
  const frameAll = frameCards;
  const views: [string, number, number][] = [["Front", 0, 0], ["Right", -90, 0], ["Back", 180, 0], ["Left", 90, 0], ["Top", 0, 89]];
  const skel = st.show.skel ? chars.flatMap((c) => skeletonOf(sc, c.id).map((b, i) => ({ ...b, key: c.id + i }))) : [];
  return <div ref={box} className="o3" data-orbit="1" onPointerDown={down} onWheel={wheel} onContextMenu={(e) => e.preventDefault()} style={{ perspective: `${P}px` }}>
    <div className="o3-world" style={{ transform: world }}>
      {st.show.grid ? <div className="o3-grid" style={{ width: G, height: G, transform: `translate3d(${gx}px,${floor}px,${gz}px) rotateX(90deg)` }} /> : null}
      {st.show.frame ? <div className="o3-frame" data-o3frame="1" style={{ width: fw, height: fh, borderWidth: 3 / k }}><span style={{ fontSize: 14 / k }}>2D camera (Z 0)</span></div> : null}
      {st.show.frame ? <div className="o3-cam" style={{ transform: `translate3d(${fw / 2 - 40}px,${fh / 2 - 30}px,${Z_FOCAL}px)` }}>📷</div> : null}
      {shown.filter((c) => c.char).map((c) => <div key={"sh" + c.id} className="o3-shadow" style={{ width: c.w * 0.9, height: c.w * 0.45, transform: `translate3d(${c.cx - c.w * 0.45}px,${c.foot - 1}px,${c.z - c.w * 0.225}px) rotateX(90deg)` }} />)}
      {shown.map((c) => <div key={c.id} data-o3card={c.id} className={"o3-card" + (sel.includes(c.id) ? " on" : "") + (st.show.skel && c.char ? " ghost" : "")} title={`${c.name} · depth (Z) ${Math.round(c.z)}`}
        style={{ width: c.w, height: c.h, backgroundImage: `url("${c.url}")`, transform: st.show.face ? `translate3d(${c.cx}px,${c.y}px,${c.z}px) rotateY(${-st.yaw}deg) translateX(${-c.w / 2}px)` : `translate3d(${c.x}px,${c.y}px,${c.z}px)`, outlineWidth: 3 / k }} />)}
      {skel.map((b) => { const q = seg(b.a, b.b); return <div key={b.key} className={"o3-bone " + (b.side === "L" ? "l" : b.side === "R" ? "r" : "c")} style={{ width: q.L, height: 6, marginTop: -3, transform: q.tf }} />; })}
    </div>
    <div className="o3-ui o3-bar">
      <GuideButton id="orbit3d" /><span className="o3-hint">Drag = orbit · right-drag = pan · wheel = zoom</span>
      <button data-o3="frame" onClick={frameAll}>⛶ Frame all</button>
      <button data-o3="back2d" onClick={backTo2D}>🎥 Back to the 2D camera</button>
    </div>
    <div className="o3-ui o3-views">{views.map(([nm, y, pt]) => <button key={nm} data-o3v={nm} onClick={() => { useOrbit.setState({ yaw: y, pitch: pt }); frameCards(); }}>{nm}</button>)}</div>
    <div className="o3-ui o3-cube" title="Click a face: look from there">
      <div className="o3-cubein" style={{ transform: `rotateX(${-st.pitch}deg) rotateY(${st.yaw}deg)` }}>
        {views.slice(0, 4).map(([nm, y]) => <button key={nm} data-o3view={nm} className="o3-face" style={{ transform: `rotateY(${-y}deg) translateZ(28px)` }} onClick={() => useOrbit.setState({ yaw: y, pitch: 0 })}>{nm.toUpperCase()}</button>)}
        <button data-o3view="Top" className="o3-face" style={{ transform: "rotateX(90deg) translateZ(28px)" }} onClick={() => useOrbit.setState({ yaw: 0, pitch: 89 })}>TOP</button>
      </div>
    </div>
    <div className="o3-ui o3-checks">
      {([["chars", "Characters"], ["face", "Cards face the camera"], ["skel", "3D skeleton"], ["frame", "2D camera frame"], ["grid", "Floor grid"], ["scenery", "Scenery"]] as [keyof Show, string][]).map(([key, label]) =>
        <label key={key} className="chk"><input type="checkbox" data-o3show={key} checked={st.show[key]} onChange={(e) => setOrbitShow(key, e.target.checked)} /> {label}</label>)}
    </div>
  </div>;
}
register({ id: "view.orbit3d", label: "3D view (orbit) on the canvas", scope: "global", defaults: ["Alt+3"], run: () => toggleOrbit() });
