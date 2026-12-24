// Motion record (A2, like After Effects' Motion Sketch): pick the Motion record tool (Shift+R), press on an object and drag it - the
// playhead runs in real time (at the capture speed) while you move it; on release the motion becomes keyframes: one every N frames or the
// fewest keys that follow the path (Smart), smoothed, with the chosen easing; optional auto-orient (it turns along its path). Keys of the
// recorded properties inside the recorded time are replaced. The selected object's motion path shows on the canvas (a dot per frame,
// bigger dots on keys).
import { useState } from "react";
import type { Id, Scene, SceneNode } from "../core/types";
import { affApply, affInv, affMul, camAff, camOf, worldAff, type Aff } from "../core/geom";
import { clickTarget, updateNodes } from "../core/doc";
import { newAnim, valueAt, type Key } from "../core/anim";
import { hitTest } from "./hit";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";

export const mrec = { keys: "every" as "every" | "smart", every: 2, tolerance: 4, smooth: 0.3, speed: 1, ease: "auto" as "linear" | "ease" | "auto", orient: false, extend: true };
const S = () => useApp.getState();
interface Sample { f: number; x: number; y: number }
// view (canvas) point <-> the node's own t.x / t.y space (its parents and the camera parallax)
export function parentMap(s: Scene, n: SceneNode): Aff { return affMul(camAff(camOf(s), s.frame.w, s.frame.h, n.depth), n.parent && s.nodes[n.parent] ? worldAff(s, s.nodes[n.parent], false) : [1, 0, 0, 1, 0, 0]); }

// samples -> one value per whole frame (linear between samples), smoothed with a moving average
export function perFrame(samples: Sample[], smooth: number): Sample[] {
  if (!samples.length) return [];
  const f0 = Math.ceil(samples[0].f), f1 = Math.floor(samples[samples.length - 1].f), out: Sample[] = [];
  let j = 0;
  for (let f = f0; f <= f1; f++) { while (j < samples.length - 2 && samples[j + 1].f < f) j++; const a = samples[j], b = samples[Math.min(samples.length - 1, j + 1)], u = b.f > a.f ? Math.max(0, Math.min(1, (f - a.f) / (b.f - a.f))) : 0; out.push({ f, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u }); }
  if (!out.length) out.push({ f: Math.round(samples[0].f), x: samples[0].x, y: samples[0].y });
  const w = Math.round(smooth * 8); if (w < 1 || out.length < 3) return out;
  return out.map((q, i) => { if (i === 0 || i === out.length - 1) return q; let sx = 0, sy = 0, n = 0; for (let k = Math.max(0, i - w); k <= Math.min(out.length - 1, i + w); k++) { sx += out[k].x; sy += out[k].y; n++; } return { f: q.f, x: sx / n, y: sy / n }; });
}
// which frames become keys: every N frames (+ the last), or the fewest that keep the path within the tolerance (Douglas-Peucker in time)
export function keyFramesOf(P: Sample[], mode: "every" | "smart", every: number, tol: number): number[] {
  if (P.length <= 2) return P.map((q) => q.f);
  if (mode === "every") { const out: number[] = []; for (let i = 0; i < P.length; i += Math.max(1, every)) out.push(P[i].f); if (out[out.length - 1] !== P[P.length - 1].f) out.push(P[P.length - 1].f); return out; }
  const keep = new Set([0, P.length - 1]);
  const dp = (a: number, b: number) => { let best = -1, bd = tol; for (let i = a + 1; i < b; i++) { const u = (P[i].f - P[a].f) / (P[b].f - P[a].f), x = P[a].x + (P[b].x - P[a].x) * u, y = P[a].y + (P[b].y - P[a].y) * u, d = Math.hypot(P[i].x - x, P[i].y - y); if (d > bd) { bd = d; best = i; } } if (best >= 0) { keep.add(best); dp(a, best); dp(best, b); } };
  dp(0, P.length - 1);
  return [...keep].sort((a, b) => a - b).map((i) => P[i].f);
}
// the recorded motion written as keys (x / y in the node's own space; rot0 = its rotation at the start for auto-orient)
export function writeMotion(s: Scene, id: Id, P: Sample[], opt: typeof mrec, rot0: number): Scene {
  if (!P.length) return s;
  const frames = keyFramesOf(P, opt.keys, opt.every, opt.tolerance), at = (f: number) => P.find((q) => q.f === f)!, fA = P[0].f, fB = P[P.length - 1].f;
  const ease = (i: number, n: number): Pick<Key, "i" | "o"> => opt.ease === "linear" ? { i: "linear", o: "linear" } : opt.ease === "ease" ? { i: "ease", o: "ease" } : { i: i === n - 1 ? "ease" : "linear", o: i === 0 ? "ease" : "linear" };      // auto: slow in / out at the ends only
  const A = s.anim ?? newAnim(), tracks = { ...A.tracks }, tr = { ...(tracks[id] ?? {}) };
  const put = (p: string, val: (f: number, i: number) => number) => { const old = (tr[p] ?? []).filter((k) => k.f < fA || k.f > fB); const nk: Key[] = frames.map((f, i) => ({ f, v: Math.round(val(f, i) * 100) / 100, ...ease(i, frames.length) })); tr[p] = [...old, ...nk].sort((a, b) => a.f - b.f); };
  put("t.x", (f) => at(f).x); put("t.y", (f) => at(f).y);
  if (opt.orient && P.length > 2) {      // turn along the path: the angle of travel, unwrapped, relative to the start
    const ang = (i: number) => { const a = P[Math.max(0, i - 2)], b = P[Math.min(P.length - 1, i + 2)]; return Math.hypot(b.x - a.x, b.y - a.y) > 0.5 ? (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI : NaN; };
    let last = NaN, acc = 0, first = NaN; const byF = new Map<number, number>();
    P.forEach((q, i) => { let a = ang(i); if (Number.isNaN(a)) a = Number.isNaN(last) ? 0 : last; if (!Number.isNaN(last)) { let d = a - last; while (d > 180) d -= 360; while (d < -180) d += 360; acc += d; } else acc = a; last = a; if (Number.isNaN(first)) first = acc; byF.set(q.f, acc); });
    put("t.rot", (f) => rot0 + (byF.get(f)! - first));
  }
  tracks[id] = tr;
  return { ...s, anim: { ...A, frames: opt.extend ? Math.max(A.frames, fB) : A.frames, tracks } };
}

export function motionRecordTool(): ToolHandler {
  let rec: { id: Id; orig: Scene; f0: number; t0: number; off: [number, number]; inv: Aff; rot0: number; samples: Sample[]; raf: number; last: Ptr } | null = null, hover: Ptr | null = null;
  const fNow = () => rec!.f0 + ((performance.now() - rec!.t0) / 1000) * (S().doc.scene.anim?.fps ?? 24) * mrec.speed;
  const step = () => {
    if (!rec) return;
    const A = S().doc.scene.anim ?? newAnim(), f = rec.samples.length ? fNow() : rec.f0, limit = mrec.extend ? Math.max(A.frames, 100000) : A.frames;
    if (f > limit) { finish(); return; }
    const [lx, ly] = affApply(rec.inv, rec.last.wx, rec.last.wy), x = lx + rec.off[0], y = ly + rec.off[1];
    rec.samples.push({ f, x, y });      // the first sample is exactly at the start frame (the first key lands there)
    const s = S(), fi = Math.floor(f);
    if (fi !== s.frame) { if (s.doc.scene.anim && fi > s.doc.scene.anim.frames) s.preview({ ...s.doc.scene, anim: { ...s.doc.scene.anim, frames: fi } }); S().setFrame(fi); }      // the rest of the scene plays along
    S().preview(updateNodes(S().doc.scene, [rec.id], (n) => ({ ...n, t: { ...n.t, x, y } })));
    rec.raf = requestAnimationFrame(step);
  };
  const finish = () => {
    if (!rec) return; cancelAnimationFrame(rec.raf);
    const r = rec; rec = null;
    const P = perFrame(r.samples, mrec.smooth);
    if (P.length < 2) { S().preview(r.orig); S().setFrame(r.f0); S().say("Motion record: drag longer (hold the mouse while you move)"); return; }
    const out = writeMotion({ ...r.orig, anim: r.orig.anim ?? newAnim() }, r.id, P, mrec, r.rot0);
    const fEnd = P[P.length - 1].f;
    S().preview(out); S().commitFrom(r.orig, "Motion record"); S().setFrame(fEnd);
    const n = out.anim!.tracks[r.id]["t.x"].filter((k) => k.f >= P[0].f && k.f <= fEnd).length;
    S().say(`Motion record: ${n} keys from frame ${P[0].f} to ${fEnd}${mrec.orient ? " (auto-orient)" : ""}`);
  };
  return {
    down(p) {
      const s = S(), hit = hitTest(s.doc.scene, p.wx, p.wy, 4 / p.zoom);
      let id = s.selection.length === 1 ? s.selection[0] : null;
      if (hit) { const t = clickTarget(s.doc.scene, hit); id = t.length === 1 ? t[0] : id; if (t.length === 1 && t[0] !== s.selection[0]) s.select(t); }
      const n = id ? s.doc.scene.nodes[id] : undefined;
      if (!n || (n.kind === "shape" && n.gi !== undefined)) { s.say("Motion record: press on an object (a shape, group or whole generator) and drag it"); return; }
      if (!s.timeline) useApp.setState({ timeline: true });
      const sc = s.doc.scene.anim ? s.doc.scene : { ...s.doc.scene, anim: newAnim() };
      const inv = affInv(parentMap(sc, n)), [lx, ly] = affApply(inv, p.wx, p.wy);
      rec = { id: n.id, orig: s.doc.scene, f0: s.frame, t0: performance.now(), off: [n.t.x - lx, n.t.y - ly], inv, rot0: n.t.rot, samples: [], raf: 0, last: p };
      if (!s.doc.scene.anim) s.preview(sc);
      step();
    },
    move(p) { hover = p; if (rec) rec.last = p; },
    up(p) { if (rec) { rec.last = p; finish(); } },
    key(e) { if (e.key === "Escape" && rec) { cancelAnimationFrame(rec.raf); const r = rec; rec = null; S().preview(r.orig); S().setFrame(r.f0); return true; } return false; },
    overlay(x, px) {
      const s = S(), id = rec?.id ?? (s.selection.length === 1 ? s.selection[0] : null), n = id ? s.doc.scene.nodes[id] : undefined;
      if (n) drawMotionPath(x, px, s.doc.scene, n, rec ? rec.samples : null);
      if (hover && !rec) { x.save(); x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#fff"; x.fillText("⏺ press on an object and drag: the timeline records", hover.wx + 12 * px, hover.wy - 8 * px); x.restore(); }
      if (rec) { x.save(); x.fillStyle = "#ff4040"; x.beginPath(); x.arc(rec.last.wx, rec.last.wy - 18 * px, 5 * px, 0, Math.PI * 2); x.fill(); x.font = `${12 * px}px system-ui, sans-serif`; x.fillText(`REC frame ${Math.floor(fNow())}`, rec.last.wx + 10 * px, rec.last.wy - 14 * px); x.restore(); }
    },
    busy: () => true,
    cancel() { if (rec) { cancelAnimationFrame(rec.raf); S().preview(rec.orig); rec = null; } },
  };
}
// the motion path of an animated object: a dot per frame, bigger on keys (or the live recording)
export function drawMotionPath(x: CanvasRenderingContext2D, px: number, s: Scene, n: SceneNode, live: Sample[] | null) {
  const M = parentMap(s, n), tr = s.anim?.tracks[n.id], kx = tr?.["t.x"], ky = tr?.["t.y"];
  x.save(); x.lineWidth = 1.5 * px;
  if (live && live.length > 1) { x.strokeStyle = "#ff6060"; x.beginPath(); live.forEach((q, i) => { const [a, b] = affApply(M, q.x, q.y); if (i) x.lineTo(a, b); else x.moveTo(a, b); }); x.stroke(); x.restore(); return; }
  if (!kx?.length && !ky?.length) { x.restore(); return; }
  const fs = [...(kx ?? []), ...(ky ?? [])].map((k) => k.f), f0 = Math.min(...fs), f1 = Math.max(...fs), keyF = new Set(fs);
  x.strokeStyle = "rgba(255,210,122,0.8)"; x.beginPath();
  const pt = (f: number) => affApply(M, kx?.length ? (valueAt(kx, f) as number) : n.t.x, ky?.length ? (valueAt(ky, f) as number) : n.t.y);
  for (let f = f0; f <= f1; f++) { const [a, b] = pt(f); if (f === f0) x.moveTo(a, b); else x.lineTo(a, b); }
  x.stroke();
  for (let f = f0; f <= f1; f++) { const [a, b] = pt(f), k = keyF.has(f); x.fillStyle = k ? "#ffd27a" : "rgba(255,210,122,0.7)"; x.beginPath(); x.arc(a, b, (k ? 4 : 1.6) * px, 0, Math.PI * 2); x.fill(); }
  x.restore();
}
export function MotionRecordPanel() {
  const [, tick] = useState(0), up = () => tick((v) => v + 1);
  return <div className="mrec">
    <div className="dim">Keys</div>
    <div className="seg mrec-keys">{([["every", "Every N frames"], ["smart", "Smart (fewest)"]] as const).map(([v, l]) => <button key={v} data-v={v} className={mrec.keys === v ? "on" : ""} onClick={() => { mrec.keys = v; up(); }}>{l}</button>)}</div>
    {mrec.keys === "every" ? <label className="prop slider"><span>Every</span><input type="range" className="mrec-every" min={1} max={12} step={1} value={mrec.every} onChange={(e) => { mrec.every = +e.target.value; up(); }} /><code>{mrec.every} fr</code></label>
      : <label className="prop slider"><span>Tolerance</span><input type="range" className="mrec-tol" min={0.5} max={30} step={0.5} value={mrec.tolerance} onChange={(e) => { mrec.tolerance = +e.target.value; up(); }} /><code>{mrec.tolerance}</code></label>}
    <label className="prop slider"><span>Smoothing</span><input type="range" className="mrec-smooth" min={0} max={1} step={0.05} value={mrec.smooth} onChange={(e) => { mrec.smooth = +e.target.value; up(); }} /><code>{mrec.smooth.toFixed(2)}</code></label>
    <div className="dim">Capture speed</div>
    <div className="seg mrec-speed">{[0.25, 0.5, 1, 2].map((v) => <button key={v} data-v={v} className={mrec.speed === v ? "on" : ""} onClick={() => { mrec.speed = v; up(); }}>{v * 100}%</button>)}</div>
    <div className="dim">Easing of the keys</div>
    <div className="seg mrec-ease">{([["auto", "Ends eased"], ["linear", "Linear"], ["ease", "Easy ease"]] as const).map(([v, l]) => <button key={v} data-v={v} className={mrec.ease === v ? "on" : ""} onClick={() => { mrec.ease = v; up(); }}>{l}</button>)}</div>
    <label className="prop chk"><input type="checkbox" className="mrec-orient" checked={mrec.orient} onChange={(e) => { mrec.orient = e.target.checked; up(); }} /><span>Auto-orient (turn along the path)</span></label>
    <label className="prop chk"><input type="checkbox" checked={mrec.extend} onChange={(e) => { mrec.extend = e.target.checked; up(); }} /><span>Make the timeline longer if needed</span></label>
    <p className="dim">Shift+R. Press on an object and drag it: recording starts at the playhead and runs while you hold the mouse; other animation plays along. 50% speed = record slowly, it plays twice as fast. Esc cancels. Keys you had in the recorded time are replaced (one undo step).</p>
  </div>;
}
