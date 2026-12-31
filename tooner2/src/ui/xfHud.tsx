// the G / R / S readout on the canvas (like Blender's header while transforming) + the axis line in 2D
import { useXf } from "./transformKeys";
import { useApp } from "./store";
import { tiltOf, worldToClient } from "./viewPos";
import { useOrbit } from "./orbit3d";
import { worldAff, affApply } from "../core/geom";
export function XfHud() {
  const q = useXf(), o3 = useOrbit((s) => s.on), sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection);
  if (!q.mode) return null;
  let line: JSX.Element | null = null;
  if (!o3 && q.axis && !q.plane && q.axis !== "z") {      // 2D: the axis through the pivot, across the canvas
    const el = document.querySelector(".t2-viewport")?.getBoundingClientRect(), n = sc.nodes[sel[0]], T = tiltOf(), deg = T ? (Math.atan2(T[1], T[0]) * 180) / Math.PI : 0;
    if (el && n) { const o = affApply(worldAff(sc, n), 0, 0), [sx, sy] = worldToClient(o[0], o[1]), px = sx - el.left, py = sy - el.top;
      line = <svg className="xf-axis" width={el.width} height={el.height}>{q.axis === "x" ? <line x1={px - 4000} y1={py} x2={px + 4000} y2={py} stroke="#ff5a5a" transform={`rotate(${deg} ${px} ${py})`} /> : <line x1={px} y1={py - 4000} x2={px} y2={py + 4000} stroke="#7ad35a" transform={`rotate(${deg} ${px} ${py})`} />}</svg>; }
  }
  return <>{line}<div className="xf-hud" data-xf={q.mode}><b>{q.text}</b><span>X / Y / Z = axis (Shift = not that axis) · type a number · Enter / click = done · Esc / right-click = cancel{q.mode === "rotate" ? " · R then Y on a character = turn it" : ""}</span></div></>;
}
