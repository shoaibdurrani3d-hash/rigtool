// F4 head-turn gizmo (face mockup sheet F4 "On the canvas": Cartoon Animator's Head Turn gizmo, Stage): a dashed ring round the head of a
// character made with the 360 Head Creator. Drag the blue dot (or anywhere inside the ring) = the head turns left / right and looks up /
// down; drag the orange handle along the ring = the head tilts (the Head bone); double-click inside = back to the front. Every drag is a
// key at the playhead (the timeline's Head rows), like the Face Key Editor's head buttons. Shift = one direction only (the bigger one).
// Its small window shows the values to type and ⟲ Front.
import { useEffect, useState } from "react";
import type { Id, Scene } from "../core/types";
import { useApp } from "./store";
import { affApply, geomBox, worldAff } from "../core/geom";
import { rigOf } from "../core/rig";
import { padRange } from "../core/head360";
import { faceLayer } from "../core/headLayers";
import { headBoneOf, keyMany } from "../core/faceKeys";
import { faceChar } from "./faceKeys";
import type { ToolHandler } from "./tools";

const S = () => useApp.getState();
const RING = 1.35;      // the ring's radius: × the face's half height
const TILT0 = -Math.PI / 4, TILT_MAX = 45;      // the tilt handle sits on the ring at 45° up-right when straight; ±45° of tilt
// the head's ring now (world space): the face's box as drawn
export function ringOf(sc: Scene, charId: Id): { cx: number; cy: number; R: number; hx: number; hy: number; tilt: number; max: number; hb: string | null } | null {
  const r = rigOf(sc.nodes[charId]); if (!r?.h360) return null; const f = faceLayer(sc, charId); if (!f) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (id: Id, d = 0) => { const n = sc.nodes[id]; if (!n || d > 12) return; if (n.kind === "shape") { const b = geomBox(n.geom), m = worldAff(sc, n); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [X, Y] = affApply(m, x, y); x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); } } else if (n.kind === "group") n.children.forEach((c) => walk(c, d + 1)); };
  walk(f); if (!(x1 > x0)) return null; const hb = headBoneOf(sc, charId);
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, R: Math.max(x1 - x0, y1 - y0) / 2 * RING, hx: r.hx ?? 0, hy: r.hy ?? 0, tilt: hb ? r.pose?.[hb] ?? 0 : 0, max: padRange(r.h360.layout), hb };
}
const dotOf = (g: NonNullable<ReturnType<typeof ringOf>>) => [g.cx + (g.hx / g.max) * g.R * 0.8, g.cy - (g.hy) * g.R * 0.8] as [number, number];
const tiltAt = (g: NonNullable<ReturnType<typeof ringOf>>) => { const a = TILT0 + (g.tilt * Math.PI) / 180; return [g.cx + Math.cos(a) * g.R, g.cy + Math.sin(a) * g.R] as [number, number]; };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function headTurnTool(): ToolHandler {
  let d: { base: Scene; charId: Id; mode: "turn" | "tilt"; f: number; g: NonNullable<ReturnType<typeof ringOf>> } | null = null, last = 0;
  return {
    down(p) {
      const sc = S().doc.scene, charId = faceChar(sc); if (!charId) { S().say("Select a character made with the 🔄 360 Head Creator"); return; }
      const g = ringOf(sc, charId); if (!g) { S().say("This character has no 360 head yet: Character › Face › 🔄 360 Head Creator › Quick setup"); return; }
      const tol = 10 / (p.zoom || 1), [tx, ty] = tiltAt(g), now = performance.now(), dist = Math.hypot(p.wx - g.cx, p.wy - g.cy);
      if (g.hb && Math.hypot(p.wx - tx, p.wy - ty) < tol * 1.4) { d = { base: sc, charId, mode: "tilt", f: S().frame, g }; return; }
      if (dist > g.R + tol) return;
      if (now - last < 320) { last = 0; S().setScene(keyMany(sc, charId, S().frame, { "rig.hx": 0, "rig.hy": 0, ...(g.hb ? { ["rig.r." + g.hb]: 0 } : {}) }), "Head turn: front"); return; }      // double-click = the front
      last = now; d = { base: sc, charId, mode: "turn", f: S().frame, g }; this.move({ ...p, buttons: 1 }, []);
    },
    move(p) {
      if (!d || !p.buttons) return; const g = d.g;
      if (d.mode === "turn") { let x = clamp(((p.wx - g.cx) / (g.R * 0.8)) * g.max, -g.max, g.max), y = clamp(-(p.wy - g.cy) / (g.R * 0.8), -1, 1); if (p.shift) { if (Math.abs(x) / g.max > Math.abs(y)) y = 0; else x = 0; }
        S().preview(keyMany(d.base, d.charId, d.f, { "rig.hx": +x.toFixed(3), "rig.hy": +y.toFixed(3) })); return; }
      if (!g.hb) return;
      const a = Math.atan2(p.wy - g.cy, p.wx - g.cx); let deg = ((a - TILT0) * 180) / Math.PI; while (deg > 180) deg -= 360; while (deg < -180) deg += 360;
      S().preview(keyMany(d.base, d.charId, d.f, { ["rig.r." + g.hb]: +clamp(deg, -TILT_MAX, TILT_MAX).toFixed(1) }));
    },
    up() { if (!d) return; if (S().doc.scene !== d.base) S().commitFrom(d.base, d.mode === "turn" ? "Head turn" : "Head tilt"); d = null; },
    hovers: () => true,
    overlay(x, px) {
      const sc = S().doc.scene, charId = faceChar(sc); if (!charId) return; const g = ringOf(sc, charId); if (!g) return;
      const [dx, dy] = dotOf(g), [tx, ty] = tiltAt(g);
      x.save(); x.lineWidth = 1.6 * px;
      x.setLineDash([5 * px, 4 * px]); x.strokeStyle = "rgba(70,150,255,.9)"; x.beginPath(); x.arc(g.cx, g.cy, g.R, 0, Math.PI * 2); x.stroke();
      x.setLineDash([2 * px, 4 * px]); x.strokeStyle = "rgba(70,150,255,.45)"; x.beginPath(); x.arc(g.cx, g.cy, g.R * 0.8, 0, Math.PI * 2); x.moveTo(g.cx - g.R * 0.8, g.cy); x.lineTo(g.cx + g.R * 0.8, g.cy); x.moveTo(g.cx, g.cy - g.R * 0.8); x.lineTo(g.cx, g.cy + g.R * 0.8); x.stroke(); x.setLineDash([]);
      if (g.hb) { x.strokeStyle = "#ff7a2f"; x.lineWidth = 4 * px; x.beginPath(); const a0 = TILT0, a1 = TILT0 + (g.tilt * Math.PI) / 180; x.arc(g.cx, g.cy, g.R, Math.min(a0, a1) - 0.12, Math.max(a0, a1) + 0.12); x.stroke(); x.fillStyle = "#ff7a2f"; x.beginPath(); x.arc(tx, ty, 5.5 * px, 0, Math.PI * 2); x.fill(); }
      x.strokeStyle = "rgba(70,150,255,.7)"; x.lineWidth = 1.4 * px; x.beginPath(); x.moveTo(g.cx, g.cy); x.lineTo(dx, dy); x.stroke();
      x.fillStyle = "#2f8bff"; x.strokeStyle = "#fff"; x.lineWidth = 2 * px; x.beginPath(); x.arc(dx, dy, 7 * px, 0, Math.PI * 2); x.fill(); x.stroke();
      x.font = `${11 * px}px sans-serif`; x.fillStyle = "#1f5fb8"; x.fillText(`${g.hx >= 0 ? "R" : "L"} ${Math.round(Math.abs(g.hx) * 100)} · ${g.hy >= 0 ? "Up" : "Down"} ${Math.round(Math.abs(g.hy) * 100)}${g.hb ? ` · Tilt ${Math.round(g.tilt)}°` : ""}`, g.cx - g.R, g.cy + g.R + 16 * px);
      x.restore();
    },
    busy: () => !!d,
    cancel() { if (d) { S().preview(d.base); d = null; } },
    hint: () => "🎯 Head turn: drag the blue dot = turn / look up-down · the orange handle = tilt · Shift = one direction · double-click = front (keys at the playhead)",
  };
}

// the small window: the values now (type = a key), ⟲ Front
function Num({ label, v, set, suffix, data }: { label: string; v: number; set: (v: number) => void; suffix?: string; data: string }) {
  const [t, setT] = useState<string | null>(null);
  return <label className="h3-num"><span>{label}</span><input type="number" data-ht={data} value={t ?? String(+v.toFixed(1))} onFocus={() => setT(String(+v.toFixed(1)))} onChange={(e) => setT(e.target.value)} onBlur={() => { const n = parseFloat(t ?? ""); setT(null); if (Number.isFinite(n) && n !== v) set(n); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />{suffix ? <i>{suffix}</i> : null}</label>;
}
export function HeadTurnPanel() {
  const sc = useApp((s) => s.doc.scene), f = useApp((s) => s.frame), tool = useApp((s) => s.tool), charId = faceChar(sc), g = charId ? ringOf(sc, charId) : null;
  useEffect(() => { (window as unknown as { __t2overlay?: () => void }).__t2overlay?.(); }, [tool, sc, f]);      // the ring shows at once (not only after the mouse moves)
  if (!charId) return <div className="fk"><p className="dim">Select a character made with the 🔄 360 Head Creator (▶ Examples › 18 / 19).</p></div>;
  if (!g) return <div className="fk"><p className="ced-p">This character has no 360 head yet: Character › Face › 🔄 360 Head Creator › ⚡ Quick Head Turn Setup.</p></div>;
  const key = (vals: Record<string, number>, label: string) => S().setScene(keyMany(S().doc.scene, charId, f, vals), label);
  return <div className="fk" data-ht-char={charId}>
    <div className="fk-frame dim">Keys at frame <b>{f}</b></div>
    <p className="dim">On the canvas: drag the <b style={{ color: "#2f8bff" }}>blue dot</b> = turn / look up-down, the <b style={{ color: "#ff7a2f" }}>orange handle</b> on the ring = tilt. Shift = one direction only. Double-click inside the ring = front.</p>
    <div className="h3-nums">
      <Num label="Turn →" suffix="%" data="hx" v={(g.hx / g.max) * 100} set={(v) => key({ "rig.hx": clamp(v / 100, -1, 1) * g.max }, "Head turn")} />
      <Num label="Up ↑" suffix="%" data="hy" v={g.hy * 100} set={(v) => key({ "rig.hy": clamp(v / 100, -1, 1) }, "Head up / down")} />
      {g.hb ? <Num label="Tilt" suffix="°" data="tilt" v={g.tilt} set={(v) => key({ ["rig.r." + g.hb]: clamp(v, -TILT_MAX, TILT_MAX) }, "Head tilt")} /> : null}
    </div>
    <div className="row wrap"><button className="mini" data-htb="front" onClick={() => key({ "rig.hx": 0, "rig.hy": 0, ...(g.hb ? { ["rig.r." + g.hb]: 0 } : {}) }, "Head turn: front")}>⟲ Front</button>
      <button className="mini" data-htb="side" onClick={() => key({ "rig.hx": 1, "rig.hy": 0 }, "Head turn: right")}>→ Right</button>
      <button className="mini" data-htb="lside" onClick={() => key({ "rig.hx": -1, "rig.hy": 0 }, "Head turn: left")}>← Left</button></div>
    <p className="dim">-100 = full left, 100 = full right (Full 360 head: 200 % = the back); Up -100 = full down.</p>
  </div>;
}
