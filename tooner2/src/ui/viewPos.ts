// Where a point of the scene is on the screen, and back. The one place that knows the canvas view and the camera's tilt (core/geom.ts camView):
// "world" = the straight picture everything is worked out in, "frame" = the finished picture (as it is on the canvas).
import { affApply, affInv, camView, type Aff } from "../core/geom";
import { useApp } from "./store";

const box = () => document.querySelector(".t2-viewport")?.getBoundingClientRect() ?? null;
export const tiltOf = (): Aff | null => { const s = useApp.getState().doc.scene; return camView(s.camera, s.frame.w, s.frame.h); };
/** how much the tilt brings the picture nearer (1 = none) */
export const tiltScale = (T: Aff | null = tiltOf()) => (T ? Math.hypot(T[0], T[1]) : 1);
export const toFrame = (wx: number, wy: number): [number, number] => { const T = tiltOf(); return T ? (affApply(T, wx, wy) as [number, number]) : [wx, wy]; };
export const fromFrame = (x: number, y: number): [number, number] => { const T = tiltOf(); return T ? (affApply(affInv(T), x, y) as [number, number]) : [x, y]; };
export const clientToFrame = (cx: number, cy: number): [number, number] => { const r = box(), v = useApp.getState().view; return r ? [v.cx + (cx - r.left - r.width / 2) / v.zoom, v.cy + (cy - r.top - r.height / 2) / v.zoom] : [0, 0]; };
export const clientToWorld = (cx: number, cy: number): [number, number] => fromFrame(...clientToFrame(cx, cy));
export const worldToClient = (wx: number, wy: number): [number, number] => { const r = box(), v = useApp.getState().view, [x, y] = toFrame(wx, wy); return r ? [r.left + r.width / 2 + (x - v.cx) * v.zoom, r.top + r.height / 2 + (y - v.cy) * v.zoom] : [0, 0]; };
