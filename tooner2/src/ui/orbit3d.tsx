// Phase 0.4 (owner plan 2026-12-20, mockup p0/mock/v3d.png): the 3D view ON THE CANVAS - the whole stage turns 3D, not a side window.
//   Every top object stands in 3D as a flat card at its real depth: its Position Z (nearer +), placed on the 2D camera's ray so the
//   default 3D camera (= "Back to the 2D camera") shows exactly the 2D picture. Orbit (drag), pan (right-drag / Shift+drag), zoom
//   (wheel), Frame all, Front / Right / Back / Left / Top + a view cube, the 2D camera frame (the picture at Z 0, dashed), a floor
//   grid, soft floor shadows and - for rigged characters - the 3D skeleton (each joint from the rig's front view + side view, as the
//   3D Motion dummy). A click on a card selects it.
// Owner 2026-12-20 fix round: (1) cards are pictures made by the app's own renderer (masks, sprite hands / feet, every fill exactly as
// the 2D canvas - the hand-made SVG cards lost colours and let hands / feet float off); (2) ONE canvas drawn by us, only when something
// changes (camera, scene, selection, size) - no CSS 3D layers (the browser composited a 6000-unit grid + every card in perspective on
// every mouse move: 100 % GPU). The 2D canvas under it stops drawing while 3D is open.
import React, { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { useApp } from "./store";
import { Z_FOCAL, affApply, geomBox, worldAff } from "../core/geom";
import { subtree } from "../core/doc";
import { viewAt } from "../core/anim";
import { rigOf } from "../core/rig";
import { isBoneChar } from "../core/freeBones";
import { dummy3D } from "../core/motion3d";
import { Renderer } from "../render/renderer";
import type { Id, Scene, SceneNode } from "../core/types";
import { register } from "./shortcuts";
import { GuideButton } from "./guideView";
import { hitTest } from "./hit";
import { pickIds, setHover, usePick } from "./pick";
import { geomToPaths, mapPaths } from "../core/paths";

type Show = { chars: boolean; skel: boolean; frame: boolean; grid: boolean; scenery: boolean; face: boolean };
type St = { on: boolean; yaw: number; pitch: number; dist: number; T: [number, number, number] | null; show: Show };
const LS = "t2.orbit";
const DEF: Show = { chars: true, skel: false, frame: true, grid: true, scenery: false, face: true };
const load = (): Show => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(LS) || "{}") }; } catch { return { ...DEF }; } };
export const useOrbit = create<St>(() => ({ on: false, yaw: 0, pitch: 0, dist: Z_FOCAL, T: null, show: load() }));
export const setOrbitShow = (k: keyof Show, v: boolean) => { const show = { ...useOrbit.getState().show, [k]: v }; useOrbit.setState({ show }); try { localStorage.setItem(LS, JSON.stringify(show)); } catch { /* fine */ } };
// the axis line of a G / R / S transform in 3D (ui/transformKeys.ts sets it)
export const useXfDraw = create<{ axis: "" | "x" | "y" | "z"; c: [number, number, number] | null }>(() => ({ axis: "", c: null }));
// "Back to the 2D camera": the 3D camera where the 2D camera is (the picture fills the view as in 2D)
export const backTo2D = () => useOrbit.setState({ yaw: 0, pitch: 0, dist: Z_FOCAL, T: null });
export const toggleOrbit = (v?: boolean) => {
  const was = useOrbit.getState().on, on = v ?? !was; useOrbit.setState({ on });
  if (on && !was) { useOrbit.setState({ yaw: -28, pitch: 16 }); frameCards(); }
  if (!on && was) requestAnimationFrame(() => (window as unknown as { __t2redraw?: () => void }).__t2redraw?.());      // the 2D canvas draws again
};
const lastSize = { w: 1100, h: 700 };
// Frame all: the camera turns about the middle of what is shown and backs off until it all fits
export function frameCards() {
  const sc = useApp.getState().doc.scene, st = useOrbit.getState(), all = cardsOf(sc), sh = all.filter((c) => (c.char ? st.show.chars : st.show.scenery)), L = sh.length ? sh : all, fw = sc.frame.w, fh = sc.frame.h;
  if (!L.length) { backTo2D(); return; }
  const x0 = Math.min(...L.map((c) => c.x)), x1 = Math.max(...L.map((c) => c.x + c.w)), y0 = Math.min(...L.map((c) => c.y)), y1 = Math.max(...L.map((c) => c.y + c.h)), z0 = Math.min(...L.map((c) => c.z)), z1 = Math.max(...L.map((c) => c.z));
  const r = Math.max(120, Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2), k = Math.min(lastSize.w / fw, lastSize.h / fh) * 0.86, half = Math.min(lastSize.w, lastSize.h) / 2;
  useOrbit.setState({ T: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], dist: Math.max(300, (r * Z_FOCAL * k) / half * 1.45) });
}

const S = () => useApp.getState();
export const isChar = (n: SceneNode | undefined) => !!n && (!!rigOf(n) || isBoneChar(n));
export const zScaleOf = (z: number) => Z_FOCAL / (Z_FOCAL - Math.min(z, Z_FOCAL * 0.9));
const shown1 = (sc: Scene, q: Id) => { for (let n: SceneNode | undefined = sc.nodes[q]; n; n = n.parent ? sc.nodes[n.parent] : undefined) if (!n.visible || n.opacity <= 0.001) return false; return true; };
// the object's box on the 2D picture (screen space), with a margin for strokes / soft edges
function boxOf(sc: Scene, id: Id): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of subtree(sc, id, [])) { const n = sc.nodes[q]; if (!n || n.kind !== "shape" || !shown1(sc, q)) continue; const m = worldAff(sc, n, false), b = geomBox(n.geom);
    for (const [a, c] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const p = affApply(m, a, c); x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } }
  if (!(x1 - x0 > 0.5 && y1 - y0 > 0.5)) return null;
  const m = Math.max(x1 - x0, y1 - y0) * 0.05 + 4; return { x0: x0 - m, y0: y0 - m, x1: x1 + m, y1: y1 + m };
}
// box = the picture area on the 2D frame; x / y / w / h / z = the card in 3D (world units), foot = its lowest point, cx = its middle
export type Card = { id: Id; name: string; char: boolean; box: { x0: number; y0: number; x1: number; y1: number }; x: number; y: number; w: number; h: number; z: number; foot: number; cx: number };
// a top object -> its card in 3D: the picture as drawn put back on its depth plane along the 2D camera's rays
export function cardsOf(sc: Scene): Card[] {
  const cx = sc.frame.w / 2, cy = sc.frame.h / 2, out: Card[] = [];
  for (const id of sc.root) {
    const n = sc.nodes[id]; if (!n || n.visible === false) continue;
    const box = boxOf(sc, id); if (!box) continue;
    const z = n.t.z ?? 0, s = zScaleOf(z), X0 = cx + (box.x0 - cx) / s, Y0 = cy + (box.y0 - cy) / s, w = (box.x1 - box.x0) / s, h = (box.y1 - box.y0) / s;
    out.push({ id, name: n.name, char: isChar(n), box, x: X0, y: Y0, w, h, z, foot: Y0 + h, cx: X0 + w / 2 });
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
// world origin of a top object in 3D (its pivot on its depth plane)
export function originOf(sc: Scene, n: SceneNode): [number, number, number] { const cx = sc.frame.w / 2, cy = sc.frame.h / 2, z = n.t.z ?? 0, s = zScaleOf(z); return [cx + (n.t.x - cx) / s, cy + (n.t.y - cy) / s, z]; }

// ---- the 3D camera (the same maths as before: orbit about T at `dist`, Z_FOCAL perspective, k = screen px per world unit at Z 0) ----
export type Cam = { k: number; w: number; h: number; proj: (v: number[]) => [number, number, number] | null; toCam: (v: number[]) => [number, number, number]; fromCam: (c: number[]) => [number, number, number] };
export function cameraOf(sc: Scene, w: number, h: number, st = useOrbit.getState()): Cam {
  const fw = sc.frame.w, fh = sc.frame.h, k = Math.min(w / fw, h / fh) * 0.86, T = st.T ?? [fw / 2, fh / 2, 0], D = Math.PI / 180;
  const cy = Math.cos(st.yaw * D), sy = Math.sin(st.yaw * D), cp = Math.cos(-st.pitch * D), sp = Math.sin(-st.pitch * D);
  const toCam = (v: number[]): [number, number, number] => { const x = v[0] - T[0], y = v[1] - T[1], z = v[2] - T[2], x1 = x * cy + z * sy, z1 = -x * sy + z * cy; return [x1, y * cp - z1 * sp, y * sp + z1 * cp]; };
  const fromCam = (c: number[]): [number, number, number] => { const y = c[1] * cp + c[2] * sp, z1 = -c[1] * sp + c[2] * cp; return [c[0] * cy - z1 * sy, y, c[0] * sy + z1 * cy]; };
  const proj = (v: number[]): [number, number, number] | null => { const c = toCam(v), d = st.dist - c[2]; if (d < 8) return null; const f = (Z_FOCAL * k) / d; return [w / 2 + c[0] * f, h / 2 + c[1] * f, d]; };
  return { k, w, h, proj, toCam, fromCam };
}
export const getOrbitSize = () => ({ ...lastSize });

// ---- card pictures: the app's renderer draws each object alone, on black and on white -> exact colours + exact transparency ----
let crd: Renderer | null = null, ccv: HTMLCanvasElement | null = null;
const pics = new Map<Id, { img: HTMLCanvasElement; box: Card["box"] }>();
let busy = false, again: (() => void) | null = null;
async function grab(sc: Scene, id: Id, box: Card["box"], bg: string, W: number, H: number, zoom: number, time: number): Promise<ImageData | null> {
  const r = crd!, s1: Scene = { ...sc, root: [id], frame: { ...sc.frame, bg }, look: { ...sc.look, vignette: 0, grain: { ...sc.look.grain, amount: 0 } }, world: sc.world ? { ...sc.world, on: false } : sc.world };
  r.background = bg; const view = { cx: (box.x0 + box.x1) / 2, cy: (box.y0 + box.y1) / 2, zoom };
  let st = r.render(s1, view, W, H, 1, undefined, time);
  for (let i = 0; i < 30 && st.queued > 0; i++) { await r.idle(); st = r.render(s1, view, W, H, 1, undefined, time); }
  const c2 = document.createElement("canvas"); c2.width = W; c2.height = H; const x = c2.getContext("2d", { willReadFrequently: true })!; x.drawImage(ccv!, 0, 0);      // copy in the same task (WebGL clears)
  return x.getImageData(0, 0, W, H);
}
async function makePics(sc0: Scene, cards: Card[], done: () => void) {
  if (busy) { again = () => void makePics(sc0, cards, done); return; }
  busy = true;
  try {
    if (!crd) { ccv = document.createElement("canvas"); crd = new Renderer(ccv); crd.showFrame = false; }
    const f = useApp.getState().frame, sc = viewAt(sc0, f), time = useApp.getState().time;
    for (const c of cards) {
      const bw = c.box.x1 - c.box.x0, bh = c.box.y1 - c.box.y0, zoom = Math.min(2, 1024 / Math.max(bw, bh)), W = Math.max(2, Math.ceil(bw * zoom)), H = Math.max(2, Math.ceil(bh * zoom));
      const B = await grab(sc, c.id, c.box, "#000000", W, H, zoom, time), Wt = await grab(sc, c.id, c.box, "#ffffff", W, H, zoom, time); if (!B || !Wt) continue;
      const out = new ImageData(W, H), b = B.data, w = Wt.data, o = out.data;
      for (let i = 0; i < o.length; i += 4) {
        const a = 1 - ((w[i] - b[i]) + (w[i + 1] - b[i + 1]) + (w[i + 2] - b[i + 2])) / 765;
        if (a < 0.004) { o[i + 3] = 0; continue; }
        o[i] = Math.min(255, b[i] / a); o[i + 1] = Math.min(255, b[i + 1] / a); o[i + 2] = Math.min(255, b[i + 2] / a); o[i + 3] = Math.round(a * 255);
      }
      const img = document.createElement("canvas"); img.width = W; img.height = H; img.getContext("2d")!.putImageData(out, 0, 0);
      pics.set(c.id, { img, box: c.box });
    }
    for (const id of [...pics.keys()]) if (!cards.some((c) => c.id === id)) pics.delete(id);
  } catch (e) { console.warn("3D view cards:", e); }
  busy = false; done();
  const a = again; again = null; a?.();
}

// a picture on a 3D quad (p00 top-left, p10 top-right, p01 bottom-left, p11 bottom-right world points), split into small triangles
function drawQuad(x: CanvasRenderingContext2D, cam: Cam, img: HTMLCanvasElement, q: number[][], N = 8) {
  const W = img.width, H = img.height, pts: ([number, number, number] | null)[] = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const u = i / N, v = j / N, top = [q[0][0] + (q[1][0] - q[0][0]) * u, q[0][1] + (q[1][1] - q[0][1]) * u, q[0][2] + (q[1][2] - q[0][2]) * u], bot = [q[2][0] + (q[3][0] - q[2][0]) * u, q[2][1] + (q[3][1] - q[2][1]) * u, q[2][2] + (q[3][2] - q[2][2]) * u]; pts.push(cam.proj([top[0] + (bot[0] - top[0]) * v, top[1] + (bot[1] - top[1]) * v, top[2] + (bot[2] - top[2]) * v])); }
  const tri = (a: number, b: number, c: number) => {
    const A = pts[a], B = pts[b], C = pts[c]; if (!A || !B || !C) return;
    const ua = ((a % (N + 1)) / N) * W, va = (Math.floor(a / (N + 1)) / N) * H, ub = ((b % (N + 1)) / N) * W, vb = (Math.floor(b / (N + 1)) / N) * H, uc = ((c % (N + 1)) / N) * W, vc = (Math.floor(c / (N + 1)) / N) * H;
    const den = (ub - ua) * (vc - va) - (uc - ua) * (vb - va); if (Math.abs(den) < 1e-9) return;
    const m11 = ((B[0] - A[0]) * (vc - va) - (C[0] - A[0]) * (vb - va)) / den, m12 = ((B[1] - A[1]) * (vc - va) - (C[1] - A[1]) * (vb - va)) / den;
    const m21 = ((C[0] - A[0]) * (ub - ua) - (B[0] - A[0]) * (uc - ua)) / den, m22 = ((C[1] - A[1]) * (ub - ua) - (B[1] - A[1]) * (uc - ua)) / den;
    const dx = A[0] - m11 * ua - m21 * va, dy = A[1] - m12 * ua - m22 * va, gx = (A[0] + B[0] + C[0]) / 3, gy = (A[1] + B[1] + C[1]) / 3, g = (p: number[]) => { const l = Math.hypot(p[0] - gx, p[1] - gy) || 1; return [p[0] + ((p[0] - gx) / l) * 0.7, p[1] + ((p[1] - gy) / l) * 0.7]; };
    const [a1, b1, c1] = [g(A), g(B), g(C)];
    x.save(); x.beginPath(); x.moveTo(a1[0], a1[1]); x.lineTo(b1[0], b1[1]); x.lineTo(c1[0], c1[1]); x.closePath(); x.clip();
    x.transform(m11, m12, m21, m22, dx, dy); x.drawImage(img, 0, 0); x.restore();
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; tri(a, a + 1, a + N + 1); tri(a + 1, a + N + 2, a + N + 1); }
}
// a 3D line, clipped at the camera
function line3(x: CanvasRenderingContext2D, cam: Cam, a: number[], b: number[]) {
  const ca = cam.toCam(a), cb = cam.toCam(b), D = useOrbit.getState().dist, near = 10, da = D - ca[2], db = D - cb[2]; if (da < near && db < near) return;
  let A = a, B = b; if (da < near) { const t = (near - da) / (db - da); A = a.map((v, i) => v + (b[i] - v) * t); } else if (db < near) { const t = (near - db) / (da - db); B = b.map((v, i) => v + (a[i] - v) * t); }
  const p = cam.proj(A), q = cam.proj(B); if (!p || !q) return; x.moveTo(p[0], p[1]); x.lineTo(q[0], q[1]);
}
// the card's four corners in 3D (facing the camera = upright, turned about its own middle)
function quadOf(c: Card, face: boolean, yaw: number): number[][] {
  if (!face) return [[c.x, c.y, c.z], [c.x + c.w, c.y, c.z], [c.x, c.y + c.h, c.z], [c.x + c.w, c.y + c.h, c.z]];
  const a = (yaw * Math.PI) / 180, ux = Math.cos(a) * c.w / 2, uz = Math.sin(a) * c.w / 2;
  return [[c.cx - ux, c.y, c.z - uz], [c.cx + ux, c.y, c.z + uz], [c.cx - ux, c.y + c.h, c.z - uz], [c.cx + ux, c.y + c.h, c.z + uz]];
}
// Phase 0.5 picking in 3D: a point of the card (u, v in 0..1 across its picture) <-> the drawing's 2D world point
const onQuad = (Q: number[][], u: number, v: number): number[] => [0, 1, 2].map((i) => (Q[0][i] * (1 - u) + Q[1][i] * u) * (1 - v) + (Q[2][i] * (1 - u) + Q[3][i] * u) * v);
function uvAt(cam: Cam, Q: number[][], px: number, py: number): [number, number] | null {      // Newton on the projected card (exact for the perspective)
  let u = 0.5, v = 0.5; const f = (a: number, b: number) => cam.proj(onQuad(Q, a, b));
  for (let it = 0; it < 12; it++) {
    const p = f(u, v), pu = f(u + 1e-3, v), pv = f(u, v + 1e-3); if (!p || !pu || !pv) return null;
    const ex = px - p[0], ey = py - p[1], a = (pu[0] - p[0]) / 1e-3, b = (pv[0] - p[0]) / 1e-3, c = (pu[1] - p[1]) / 1e-3, d = (pv[1] - p[1]) / 1e-3, det = a * d - b * c; if (Math.abs(det) < 1e-9) return null;
    u += (d * ex - b * ey) / det; v += (a * ey - c * ex) / det; if (Math.abs(ex) + Math.abs(ey) < 0.05) break;
  }
  return u >= -0.01 && u <= 1.01 && v >= -0.01 && v <= 1.01 ? [u, v] : null;
}
const under = (sc: Scene, id: Id, top: Id) => { for (let n: SceneNode | undefined = sc.nodes[id], d = 0; n && d < 64; n = n.parent ? sc.nodes[n.parent] : undefined, d++) if (n.id === top) return true; return false; };
// the shape of card c under screen point (px, py), or null
function shapeAtCard(sc: Scene, cam: Cam, c: Card, Q: number[][], px: number, py: number): Id | null {
  const uv = uvAt(cam, Q, px, py); if (!uv) return null; const bw = c.box.x1 - c.box.x0, bh = c.box.y1 - c.box.y0;
  const P0 = cam.proj(Q[0]), P1 = cam.proj(Q[1]), scr = P0 && P1 ? Math.hypot(P1[0] - P0[0], P1[1] - P0[1]) / Math.max(1, bw) : 1;
  const hit = hitTest(sc, c.box.x0 + uv[0] * bw, c.box.y0 + uv[1] * bh, 4 / Math.max(1e-3, scr));
  return hit && under(sc, hit, c.id) ? hit : null;
}
// the outline of every shape of `id` drawn on its card
function outlineOnCard(x: CanvasRenderingContext2D, sc: Scene, cam: Cam, c: Card, Q: number[][], id: Id) {
  const bw = c.box.x1 - c.box.x0 || 1, bh = c.box.y1 - c.box.y0 || 1; let n = 0;
  for (const q of subtree(sc, id, [])) { const sh = sc.nodes[q]; if (!sh || sh.kind !== "shape" || !sh.visible || ++n > 400) continue; const m = worldAff(sc, sh);
    const ps = mapPaths(geomToPaths(sh.geom), (a, b) => affApply(m, a, b) as [number, number], 4);
    for (const sp of ps) { let first = true; for (const nd of [...sp.nodes, ...(sp.closed && sp.nodes.length ? [sp.nodes[0]] : [])]) { const p = cam.proj(onQuad(Q, (nd.x - c.box.x0) / bw, (nd.y - c.box.y0) / bh)); if (!p) { first = true; continue; } if (first) { x.moveTo(p[0], p[1]); first = false; } else x.lineTo(p[0], p[1]); } } }
}
const inPoly = (px: number, py: number, P: number[][]) => { let k = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > py) !== (P[j][1] > py) && px < ((P[j][0] - P[i][0]) * (py - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) k = !k; return k; };

export function Orbit3D() {
  const on = useOrbit((q) => q.on), st = useOrbit(), sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), xf = useXfDraw();
  const hov = usePick((q) => q.hover);
  const quads = useRef<{ c: Card; Q: number[][] }[]>([]);
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), [size, setSize] = useState({ w: 800, h: 600 }), [picGen, setPicGen] = useState(0);
  const hits = useRef<{ id: Id; P: number[][] }[]>([]);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight }); return () => ro.disconnect(); }, [on]);
  // the card pictures follow the scene (a short wait while it keeps changing - a drag, playback)
  useEffect(() => { if (!on) return; const t = setTimeout(() => void makePics(sc, cardsOf(sc), () => setPicGen((g) => g + 1)), useApp.getState().playing ? 120 : 30); return () => clearTimeout(t); }, [on, sc]);
  // draw: once per change (camera, scene, pictures, selection, size, options) - nothing runs while nothing changes
  useEffect(() => {
    if (!on) return; const c = cv.current; if (!c) return; const id = requestAnimationFrame(() => {
      const dpr = Math.min(2, window.devicePixelRatio || 1), w = size.w, h = size.h; if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      const x = c.getContext("2d")!; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h);
      lastSize.w = w; lastSize.h = h;
      const cam = cameraOf(sc, w, h, st), cards = cardsOf(sc), chars = cards.filter((q) => q.char), list = cards.filter((q) => (q.char ? st.show.chars : st.show.scenery)), fw = sc.frame.w, fh = sc.frame.h, T = st.T ?? [fw / 2, fh / 2, 0];
      const floor = chars.length ? Math.max(...chars.map((q) => q.foot)) : fh;
      if (st.show.grid) {      // the floor: lines every 200 units round the middle
        x.beginPath(); x.strokeStyle = "rgba(150,165,195,0.28)"; x.lineWidth = 1;
        const gx0 = Math.round((T[0] - 3000) / 200) * 200, gz0 = Math.round((T[2] - 3000) / 200) * 200;
        for (let i = 0; i <= 30; i++) { line3(x, cam, [gx0 + i * 200, floor, gz0], [gx0 + i * 200, floor, gz0 + 6000]); line3(x, cam, [gx0, floor, gz0 + i * 200], [gx0 + 6000, floor, gz0 + i * 200]); }
        x.stroke();
      }
      for (const q of list) if (q.char) {      // soft shadows on the floor
        const ring = (r: number) => { x.beginPath(); let first = true; for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI * 2, p = cam.proj([q.cx + Math.cos(a) * q.w * 0.45 * r, q.foot, q.z + Math.sin(a) * q.w * 0.22 * r]); if (!p) return; if (first) { x.moveTo(p[0], p[1]); first = false; } else x.lineTo(p[0], p[1]); } x.fill(); };
        x.fillStyle = "rgba(0,0,0,0.18)"; ring(1); x.fillStyle = "rgba(0,0,0,0.22)"; ring(0.6);
      }
      // cards (+ their bones) far to near; the 2D camera frame sorted among them
      type Item = { d: number; draw: () => void };
      const items: Item[] = [], newHits: { id: Id; P: number[][] }[] = []; quads.current = list.map((q) => ({ c: q, Q: quadOf(q, st.show.face, st.yaw) }));
      for (const q of list) {
        const Q = quadOf(q, st.show.face, st.yaw), mid = cam.proj([(Q[0][0] + Q[3][0]) / 2, (Q[0][1] + Q[3][1]) / 2, (Q[0][2] + Q[3][2]) / 2]); if (!mid) continue;
        items.push({ d: mid[2], draw: () => {
          const pic = pics.get(q.id), ghost = st.show.skel && q.char;
          if (pic) { x.globalAlpha = ghost ? 0.35 : 1; drawQuad(x, cam, pic.img, Q); x.globalAlpha = 1; }
          else { const P = Q.map((v) => cam.proj(v)); if (P.every(Boolean)) { x.fillStyle = "rgba(120,140,180,0.25)"; x.beginPath(); x.moveTo(P[0]![0], P[0]![1]); x.lineTo(P[1]![0], P[1]![1]); x.lineTo(P[3]![0], P[3]![1]); x.lineTo(P[2]![0], P[2]![1]); x.fill(); } }
          const P = [Q[0], Q[1], Q[3], Q[2]].map((v) => cam.proj(v)); if (P.every(Boolean)) { const pp = P as number[][]; newHits.push({ id: q.id, P: pp });
            if (sel.includes(q.id)) { x.strokeStyle = "#ffd23f"; x.lineWidth = 2.5; x.beginPath(); pp.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath(); x.stroke(); } }
          for (const [ids, col] of [[sel, "#ffd23f"], [hov.filter((h) => !sel.includes(h)), "#4da3ff"]] as [Id[], string][]) { const mine = ids.filter((h) => h !== q.id && sc.nodes[h] && under(sc, h, q.id)); if (!mine.length) continue;      // Phase 0.5: a picked / hovered part drawn on its card
            x.beginPath(); for (const h of mine) outlineOnCard(x, sc, cam, q, Q, h); x.strokeStyle = col; x.lineWidth = 2; x.lineJoin = "round"; x.stroke(); }
          if (st.show.skel && q.char) for (const b of skeletonOf(sc, q.id)) { x.beginPath(); x.strokeStyle = b.side === "L" ? "#4aa3ff" : b.side === "R" ? "#ff8a3d" : "#e8ecf5"; x.lineWidth = 3.5; line3(x, cam, b.a, b.b); x.stroke(); }
        } });
      }
      if (st.show.frame) { const m = cam.proj([fw / 2, fh / 2, 0]); items.push({ d: m ? m[2] : 0, draw: () => {
        x.save(); x.setLineDash([9, 7]); x.strokeStyle = "#ffd23f"; x.lineWidth = 2; x.beginPath(); line3(x, cam, [0, 0, 0], [fw, 0, 0]); line3(x, cam, [fw, 0, 0], [fw, fh, 0]); line3(x, cam, [fw, fh, 0], [0, fh, 0]); line3(x, cam, [0, fh, 0], [0, 0, 0]); x.stroke(); x.restore();
        const p = cam.proj([0, 0, 0]); if (p) { x.fillStyle = "#ffd23f"; x.font = "12px system-ui, sans-serif"; x.fillText("2D camera (Z 0)", p[0] + 6, p[1] + 16); }
        const k = cam.proj([fw / 2, fh / 2, Z_FOCAL]); if (k) { x.font = "28px system-ui, sans-serif"; x.fillText("📷", k[0] - 14, k[1] + 10); }
      } }); }
      items.sort((a, b) => b.d - a.d).forEach((it) => it.draw());
      if (xf.c && xf.axis) {      // the G / R / S axis line
        x.beginPath(); x.strokeStyle = xf.axis === "x" ? "#ff5a5a" : xf.axis === "y" ? "#7ad35a" : "#4aa3ff"; x.lineWidth = 1.5;
        const d = xf.axis === "x" ? [1, 0, 0] : xf.axis === "y" ? [0, 1, 0] : [0, 0, 1]; line3(x, cam, xf.c.map((v, i) => v - d[i] * 6000), xf.c.map((v, i) => v + d[i] * 6000)); x.stroke();
      }
      hits.current = newHits;
    });
    return () => cancelAnimationFrame(id);
  }, [on, st, sc, sel, size, picGen, xf, hov]);
  if (!on) return null;
  const fw = sc.frame.w, fh = sc.frame.h;
  // mouse: drag = orbit, right / Shift / middle drag = pan, wheel = zoom; a click without moving on a card = select it (the nearest on top)
  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest(".o3-ui")) return; e.preventDefault();
    const pan = e.button === 2 || e.button === 1 || e.shiftKey, x0 = e.clientX, y0 = e.clientY, s0 = useOrbit.getState(), T0 = s0.T ?? [fw / 2, fh / 2, 0], cam0 = cameraOf(sc, size.w, size.h, s0); let moved = false;
    const mv = (ev: PointerEvent) => { const dx = ev.clientX - x0, dy = ev.clientY - y0; if (Math.abs(dx) + Math.abs(dy) > 3) moved = true; if (!moved) return;
      if (pan) { const u = s0.dist / Z_FOCAL / cam0.k, d = cam0.fromCam([dx * u, dy * u, 0]); useOrbit.setState({ T: [T0[0] - d[0], T0[1] - d[1], T0[2] - d[2]] }); }
      else useOrbit.setState({ yaw: s0.yaw + dx * 0.4, pitch: Math.max(-10, Math.min(89, s0.pitch + dy * 0.3)) }); };
    const up = (ev: PointerEvent) => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (moved || e.button !== 0) return;
      const r = box.current!.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top;
      const ids = pickAt3(px, py, ev.altKey, ev.ctrlKey || ev.metaKey);      // Phase 0.5: the part under the mouse (Alt = the whole character, Ctrl = the shape)
      S().select(ids, ev.shiftKey ? "add" : "set"); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  // the card under the mouse (nearest on top), then the shape of its drawing there -> what a click picks
  const pickAt3 = (px: number, py: number, alt: boolean, deep: boolean): Id[] => {
    const hit = [...hits.current].reverse().find((q) => inPoly(px, py, q.P)); if (!hit) return [];
    const qd = quads.current.find((q) => q.c.id === hit.id); const cam = cameraOf(sc, size.w, size.h, useOrbit.getState());
    const sh = qd ? shapeAtCard(sc, cam, qd.c, qd.Q, px, py) : null;
    return sh ? pickIds(sc, sh, { alt, deep }) : [hit.id];
  };
  const hover = (e: React.PointerEvent) => { if (e.buttons) return; const r = box.current!.getBoundingClientRect(); setHover(pickAt3(e.clientX - r.left, e.clientY - r.top, e.altKey, e.ctrlKey || e.metaKey)); };
  const wheel = (e: React.WheelEvent) => { const d = useOrbit.getState().dist; useOrbit.setState({ dist: Math.max(150, Math.min(Z_FOCAL * 12, d * (e.deltaY > 0 ? 1.12 : 1 / 1.12))) }); };
  const views: [string, number, number][] = [["Front", 0, 0], ["Right", -90, 0], ["Back", 180, 0], ["Left", 90, 0], ["Top", 0, 89]];
  return <div ref={box} className="o3" data-orbit="1" onPointerDown={down} onPointerMove={hover} onPointerLeave={() => setHover([])} onWheel={wheel} onContextMenu={(e) => e.preventDefault()}>
    <canvas ref={cv} className="o3-cv" style={{ width: size.w, height: size.h }} />
    <div className="o3-ui o3-bar">
      <GuideButton id="orbit3d" /><span className="o3-hint">Drag = orbit · right-drag = pan · wheel = zoom · G / R / S = move / turn / size</span>
      <button data-o3="frame" onClick={frameCards}>⛶ Frame all</button>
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
// a drawing tool picked while in 3D: drawing happens on the 2D canvas - back to 2D (the 3D view is for looking, picking and G / R / S)
const DRAWS = new Set(["direct", "pen", "curve", "freehand", "rect", "ellipse", "paintbrush", "eraser", "width", "gradient", "xform", "liquify", "viewffd", "addpt", "delpt"]);
useApp.subscribe((s, p) => { if (s.tool !== p.tool && DRAWS.has(s.tool) && useOrbit.getState().on) { toggleOrbit(false); s.say("Drawing happens on the 2D canvas - switched to 2D (View 3D to look again)"); } });
