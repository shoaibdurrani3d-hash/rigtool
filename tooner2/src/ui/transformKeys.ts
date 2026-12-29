// Owner 2026-12-20: Blender's transform keys on the canvas, in 2D and in the 3D view.
//   G = move (grab), R = rotate, S = scale the selection; the mouse sets the amount, then
//   X / Y / Z = only along that axis (press again = free; Shift+X / Y / Z = everything but that axis),
//   type a number = exact amount (Backspace, - for negative), Enter or left click = done, Esc or right click = cancel.
//   Z = depth (Position Z, nearer the camera +) in 2D and 3D. In 3D a free G moves in the view's plane.
//   R then Y on a rigged character turns the character (its View angle) - in 2D and 3D. G / R / S again = switch.
//   Alt+R = rotation back to 0. With "Edits go to: Animate (keys)" (or values that already have keys) the result is a key.
import { create } from "zustand";
import { useApp } from "./store";
import { register } from "./shortcuts";
import { clientToWorld, worldToClient } from "./Viewport";
import { affApply, affInv, affMul, worldAff, Z_FOCAL } from "../core/geom";
import { jointOf, placePart } from "../core/partOps";
import { rigOf, setRig } from "../core/rig";
import { cameraOf, getOrbitSize, originOf, useOrbit, useXfDraw, zScaleOf } from "./orbit3d";
import type { Id, Scene, SceneNode } from "../core/types";

type Mode = "move" | "rotate" | "scale";
type Axis = "" | "x" | "y" | "z";
export const useXf = create<{ mode: Mode | null; axis: Axis; plane: boolean; num: string; text: string }>(() => ({ mode: null, axis: "", plane: false, num: "", text: "" }));
const S = () => useApp.getState();
const LABEL: Record<Mode, string> = { move: "Move", rotate: "Rotate", scale: "Scale" };
const mouse = { x: 0, y: 0, seen: false };
if (typeof window !== "undefined") window.addEventListener("pointermove", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.seen = true; }, true);

// the selection's top-most nodes (a part inside a selected character moves with it)
function topSel(sc: Scene, sel: Id[]): Id[] { const set = new Set(sel); return sel.filter((id) => { if (!sc.nodes[id]) return false; for (let n = sc.nodes[id]; n?.parent; n = sc.nodes[n.parent]) if (set.has(n.parent)) return false; return true; }); }
const put = (s: Scene, id: Id, t: Partial<SceneNode["t"]>): Scene => { const n = s.nodes[id]; return { ...s, nodes: { ...s.nodes, [id]: { ...n, t: { ...n.t, ...t } } } }; };

let session: { mode: Mode; base: Scene; ids: Id[]; x0: number; y0: number; in3d: boolean; end: () => void } | null = null;

export function startXf(mode: Mode) {
  const st = S(); if (session) { switchMode(mode); return; }
  const ids = topSel(st.doc.scene, st.selection); if (!ids.length) { st.say(`${LABEL[mode]} (${mode === "move" ? "G" : mode === "rotate" ? "R" : "S"}): select something first`); return; }
  const r = document.querySelector(useOrbit.getState().on ? ".o3" : ".t2-viewport")?.getBoundingClientRect();
  const x0 = mouse.seen ? mouse.x : r ? r.left + r.width / 2 : 0, y0 = mouse.seen ? mouse.y : r ? r.top + r.height / 2 : 0;
  const base = st.doc.scene, in3d = useOrbit.getState().on;
  useXf.setState({ mode, axis: "", plane: false, num: "", text: "" });
  const mv = (e: PointerEvent) => { mouse.x = e.clientX; mouse.y = e.clientY; apply(); };
  const down = (e: PointerEvent) => { e.preventDefault(); e.stopPropagation(); if (e.button === 2) cancel(); else confirm(); };
  const swallow = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
  const key = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase(); e.preventDefault(); e.stopPropagation();
    if (k === "escape") return cancel();
    if (k === "enter" || k === " ") return confirm();
    if (k === "x" || k === "y" || k === "z") { const q = useXf.getState(), plane = e.shiftKey; useXf.setState(q.axis === k && q.plane === plane ? { axis: "", plane: false } : { axis: k as Axis, plane }); return apply(); }
    if (k === "g" || k === "r" || k === "s") return switchMode(k === "g" ? "move" : k === "r" ? "rotate" : "scale");
    if (/^[0-9.]$/.test(k)) { useXf.setState({ num: useXf.getState().num + k }); return apply(); }
    if (k === "-") { const n = useXf.getState().num; useXf.setState({ num: n.startsWith("-") ? n.slice(1) : "-" + n }); return apply(); }
    if (k === "backspace") { useXf.setState({ num: useXf.getState().num.slice(0, -1) }); return apply(); }
  };
  window.addEventListener("pointermove", mv, true); window.addEventListener("pointerdown", down, true); window.addEventListener("pointerup", swallow, true); window.addEventListener("click", swallow, true); window.addEventListener("contextmenu", swallow, true); window.addEventListener("keydown", key, true);
  const end = () => { window.removeEventListener("pointermove", mv, true); window.removeEventListener("pointerdown", down, true); window.removeEventListener("keydown", key, true);
    setTimeout(() => { window.removeEventListener("pointerup", swallow, true); window.removeEventListener("click", swallow, true); window.removeEventListener("contextmenu", swallow, true); }, 0);      // (the click / menu of the confirming press)
    useXf.setState({ mode: null, axis: "", num: "", text: "" }); useXfDraw.setState({ axis: "", c: null }); session = null; };
  session = { mode, base, ids, x0, y0, in3d, end };
  apply();
}
function switchMode(mode: Mode) { if (!session) return; session.mode = mode; session.x0 = mouse.x; session.y0 = mouse.y; useXf.setState({ mode, axis: "", plane: false, num: "" }); S().preview(session.base); apply(); }
function confirm() { if (!session) return; const s = session, q = useXf.getState(); s.end(); if (S().doc.scene !== s.base) S().commitFrom(s.base, `${LABEL[s.mode]}${q.axis ? " " + q.axis.toUpperCase() : ""}`); }
function cancel() { if (!session) return; const s = session; s.end(); useApp.setState((st) => ({ doc: { ...st.doc, scene: s.base } })); S().say(`${LABEL[s.mode]} cancelled`); }

/** a part of a character turns and scales round its JOINT (its own origin is the middle of the character's feet); null = not a part */
export function roundJoint(s: Scene, base: Scene, id: Id, deg: number, fx: number, fy: number): Scene | null {
  const j = jointOf(base, id); if (!j) return null; const a = (deg * Math.PI) / 180, c = Math.cos(a), q = Math.sin(a), T = affMul([1, 0, 0, 1, j.x, j.y], affMul([c * fx, q * fx, -q * fy, c * fy, 0, 0], [1, 0, 0, 1, -j.x, -j.y])); return placePart(s, id, affMul(T, worldAff(base, base.nodes[id], false)));
}
// the pivot of a node on the screen (2D: its origin; 3D: its origin projected)
function pivotScreen(sc: Scene, n: SceneNode, in3d: boolean): [number, number] {
  if (in3d) { const el = document.querySelector(".o3")!.getBoundingClientRect(), sz = getOrbitSize(), p = cameraOf(sc, sz.w, sz.h).proj(originOf(sc, n)); return p ? [el.left + p[0], el.top + p[1]] : [el.left + el.width / 2, el.top + el.height / 2]; }
  const j = jointOf(sc, n.id); if (j) return worldToClient(j.x, j.y) as [number, number];      // a part of a character: its joint
  const W = worldAff(sc, n, false), o = affApply(W, 0, 0); return worldToClient(o[0], o[1]) as [number, number];
}

function apply() {
  if (!session) return;
  const { mode, base, ids, x0, y0, in3d } = session, { axis, plane, num } = useXf.getState(), N = num && num !== "-" && num !== "." ? parseFloat(num) : NaN;
  const dxs = mouse.x - x0, dys = mouse.y - y0;
  let s = base, info = "";
  const first = base.nodes[ids[0]];
  if (mode === "move") {
    let d: [number, number, number];      // the move in world units (x right, y down, z toward the camera)
    if (in3d) {
      const sz = getOrbitSize(), cam = cameraOf(base, sz.w, sz.h), o = originOf(base, first), c = cam.toCam(o), dist = useOrbit.getState().dist - c[2], u = dist / (Z_FOCAL * cam.k);
      if (axis && !plane) {      // along one axis: the mouse movement projected on that axis as it shows on the screen
        const a = axis === "x" ? [1, 0, 0] : axis === "y" ? [0, 1, 0] : [0, 0, 1], p0 = cam.proj(o), p1 = cam.proj(o.map((v, i) => v + a[i] * 100));
        let t = 0; if (p0 && p1) { const sx = p1[0] - p0[0], sy = p1[1] - p0[1], l2 = sx * sx + sy * sy; t = l2 > 1e-6 ? ((dxs * sx + dys * sy) / l2) * 100 : 0; }
        d = [a[0] * t, a[1] * t, a[2] * t];
      } else { d = cam.fromCam([dxs * u, dys * u, 0]); if (plane) d[axis === "x" ? 0 : axis === "y" ? 1 : 2] = 0; }
      useXfDraw.setState({ axis: plane ? "" : axis, c: o });
    } else {
      const [ax, ay] = clientToWorld(x0, y0), [bx, by] = clientToWorld(mouse.x, mouse.y);
      d = [bx - ax, by - ay, -dys * 2];      // 2D: Z = depth by the mouse up / down (up = nearer)
      if (!axis) d[2] = 0; else if (!plane) d = d.map((v, i) => (i === "xyz".indexOf(axis) ? v : 0)) as [number, number, number]; else d["xyz".indexOf(axis)] = 0;
    }
    if (Number.isFinite(N)) { const i = axis && !plane ? "xyz".indexOf(axis) : 0; d = [0, 0, 0]; d[i] = N; }
    for (const id of ids) {
      const n = base.nodes[id];
      if (!n.parent) {      // a top object: moved in 3D world space, kept on the 2D camera's ray (its size in the picture follows its depth)
        const cx = base.frame.w / 2, cy = base.frame.h / 2, o = originOf(base, n), z = Math.min(o[2] + d[2], Z_FOCAL * 0.9), sn = zScaleOf(z), wx = o[0] + d[0], wy = o[1] + d[1];
        s = put(s, id, in3d ? { x: cx + (wx - cx) * sn, y: cy + (wy - cy) * sn, z: Math.round(z * 10) / 10 } : { x: n.t.x + d[0], y: n.t.y + d[1], ...(d[2] ? { z: Math.round(z * 10) / 10 } : {}) });      // 2D: Z = depth only (stays at its place in the picture, its size follows)
      } else { const P = affInv(worldAff(base, base.nodes[n.parent], false)), q0 = affApply(P, 0, 0), q1 = affApply(P, d[0], d[1]); s = put(s, id, { x: n.t.x + q1[0] - q0[0], y: n.t.y + q1[1] - q0[1], ...(d[2] ? { z: (n.t.z ?? 0) + d[2] } : {}) }); }
    }
    info = axis && !plane ? `${Math.round(d["xyz".indexOf(axis)])}` : `X ${Math.round(d[0])}  Y ${Math.round(d[1])}${d[2] ? "  Z " + Math.round(d[2]) : ""}`;
  } else if (mode === "rotate") {
    let deg: number;
    if (in3d) deg = dxs * 0.5;
    else { const c = pivotScreen(base, first, false); deg = ((Math.atan2(mouse.y - c[1], mouse.x - c[0]) - Math.atan2(y0 - c[1], x0 - c[0])) * 180) / Math.PI; }
    if (Number.isFinite(N)) deg = N;
    deg = Math.round(deg * 10) / 10;
    for (const id of ids) { const n = base.nodes[id];
      if (axis === "y" && rigOf(n)) s = setRig(s, id, (r) => ({ ...r, view: (((r.view ?? 0) + deg) % 360 + 360) % 360 }));      // turn the character itself
      else s = roundJoint(s, base, id, deg, 1, 1) ?? put(s, id, { rot: n.t.rot + deg }); }
    info = axis === "y" && rigOf(first) ? `Turn (view): ${deg}°` : `${deg}°`;
    if (in3d) useXfDraw.setState({ axis: axis === "y" ? "y" : "", c: originOf(base, first) });
  } else {
    let f: number;
    if (in3d) f = Math.exp(dxs * 0.006);
    else { const c = pivotScreen(base, first, false), r0 = Math.hypot(x0 - c[0], y0 - c[1]) || 1; f = Math.hypot(mouse.x - c[0], mouse.y - c[1]) / r0; }
    if (Number.isFinite(N)) f = N;
    f = Math.round(f * 1000) / 1000;
    for (const id of ids) { const n = base.nodes[id], onX = !axis || (plane ? axis !== "x" : axis === "x"), onY = !axis || (plane ? axis !== "y" : axis === "y"), fx = onX ? f : 1, fy = onY ? f : 1; s = roundJoint(s, base, id, 0, fx, fy) ?? put(s, id, { sx: n.t.sx * fx, sy: n.t.sy * fy }); }
    info = `×${f}`;
    if (in3d) useXfDraw.setState({ axis: axis === "z" ? "" : axis, c: originOf(base, first) });
  }
  useXf.setState({ text: `${LABEL[mode]}${axis ? (plane ? ` (not ${axis.toUpperCase()})` : ` along ${axis.toUpperCase()}`) : ""}   ${num ? "[" + num + "]  " : ""}${info}` });
  S().preview(s);
}

register({ id: "xf.move", label: "Move the selection (Blender G; then X / Y / Z)", scope: "global", defaults: ["G"], run: () => startXf("move") });
register({ id: "xf.rotate", label: "Rotate the selection (Blender R; Y on a character = turn it)", scope: "global", defaults: ["R"], run: () => startXf("rotate") });
register({ id: "xf.scale", label: "Scale the selection (Blender S; then X / Y)", scope: "global", defaults: ["S"], run: () => startXf("scale") });
register({ id: "xf.clearRot", label: "Rotation back to 0 (Blender Alt+R)", scope: "global", defaults: ["Alt+R"], run: () => { const st = S(), ids = topSel(st.doc.scene, st.selection); if (!ids.length) return; let s = st.doc.scene; for (const id of ids) s = put(s, id, { rot: 0 }); st.setScene(s, "Clear rotation"); } });
