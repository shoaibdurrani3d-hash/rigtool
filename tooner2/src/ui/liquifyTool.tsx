// Liquify (Shift+Q): brush over the selected shapes to reshape them like wet paint (Illustrator's liquify tools / Photoshop's Liquify):
// Push (forward warp), Twirl (Alt = the other way), Pucker (pull in), Bloat (push out), Smooth (relax the outline), Crystallize (spikes out),
// Wrinkle (random ripples). Size + strength in the panel (also [ / ] for size). Shapes become paths; generated items become plain shapes.
import { useState } from "react";
import type { Id, Scene } from "../core/types";
import { mapPaths, type SubPath } from "../core/paths";
import { readTarget } from "./directTool";
import { editableShapes } from "./transformTool";
import { hitTest } from "./hit";
import { itemOf } from "../core/doc";
import { affApply, affInv, worldAff } from "../core/geom";
import { paintPoints, withPaintPoints } from "../core/paintPts";
import { useApp } from "./store";
import { newAnim, setKey, toggleTrack, type Key } from "../core/anim";
import type { Ptr, ToolHandler } from "./tools";

export type LiqMode = "push" | "twirl" | "pucker" | "bloat" | "smooth" | "crystal" | "wrinkle";
export const LIQ_MODES: [LiqMode, string][] = [["push", "Push"], ["twirl", "Twirl"], ["pucker", "Pucker"], ["bloat", "Bloat"], ["smooth", "Smooth"], ["crystal", "Crystallize"], ["wrinkle", "Wrinkle"]];
// record (round 8e, like Motion record): while you brush, the playhead runs in real time and the outline is keyed every N frames, so the
// liquify plays back as an animation (the shape morphs between the keys)
export const liquify = { mode: "push" as LiqMode, size: 120, strength: 0.5, record: false, every: 2, speed: 1 };
const S = () => useApp.getState();
interface Work { id: Id; sp: SubPath[]; write: (sp: SubPath[]) => Scene; pp?: SubPath[] }      // pp = the fill's points (world), bent by the same brush

// one brush dab at (cx, cy); dx / dy = how far the brush moved since the last dab; returns true if anything changed
export function dab(sp: SubPath[], mode: LiqMode, cx: number, cy: number, r: number, k: number, dx = 0, dy = 0, alt = false, seed = 0): boolean {
  let hit = false; const r2 = r * r;
  const fall = (x: number, y: number) => { const d2 = (x - cx) ** 2 + (y - cy) ** 2; if (d2 >= r2) return 0; const u = 1 - d2 / r2; return u * u; };
  const move = (x: number, y: number, w: number): [number, number] => {
    switch (mode) {
      case "push": return [x + dx * w * k * 1.6, y + dy * w * k * 1.6];
      case "twirl": { const a = (alt ? -1 : 1) * w * k * 0.35, c = Math.cos(a), s = Math.sin(a), ox = x - cx, oy = y - cy; return [cx + ox * c - oy * s, cy + ox * s + oy * c]; }
      case "pucker": return [x + (cx - x) * w * k * 0.25, y + (cy - y) * w * k * 0.25];
      case "bloat": return [x - (cx - x) * w * k * 0.25, y - (cy - y) * w * k * 0.25];
      case "crystal": { const d = Math.hypot(x - cx, y - cy) || 1; return [x + ((x - cx) / d) * w * k * r * 0.12, y + ((y - cy) / d) * w * k * r * 0.12]; }
      case "wrinkle": { const h = Math.sin(x * 12.9898 + y * 78.233 + seed) * 43758.5453, n = (h - Math.floor(h)) * 2 - 1, m = Math.cos(x * 4.1 + y * 7.3 + seed) ; return [x + n * w * k * r * 0.06, y + m * w * k * r * 0.06]; }
      default: return [x, y];
    }
  };
  for (const s of sp) {
    const N = s.nodes, n = N.length;
    if (mode === "smooth") {      // each anchor moves toward the middle of its neighbours, handles shrink a little
      const old = N.map((q) => ({ ...q }));
      for (let i = 0; i < n; i++) { const w = fall(old[i].x, old[i].y); if (!w) continue; const a = old[(i - 1 + n) % n], b = old[(i + 1) % n]; if (!s.closed && (i === 0 || i === n - 1)) continue; const t = w * k * 0.5; N[i].x += ((a.x + b.x) / 2 - old[i].x) * t; N[i].y += ((a.y + b.y) / 2 - old[i].y) * t; N[i].ix *= 1 - t * 0.3; N[i].iy *= 1 - t * 0.3; N[i].ox *= 1 - t * 0.3; N[i].oy *= 1 - t * 0.3; hit = true; }
      continue;
    }
    for (const q of N) {
      const w = fall(q.x, q.y); if (!w) continue; hit = true;
      const [nx, ny] = move(q.x, q.y, w), [ax, ay] = move(q.x + q.ix, q.y + q.iy, fall(q.x + q.ix, q.y + q.iy) || w), [bx, by] = move(q.x + q.ox, q.y + q.oy, fall(q.x + q.ox, q.y + q.oy) || w);
      q.x = nx; q.y = ny; q.ix = ax - nx; q.iy = ay - ny; q.ox = bx - nx; q.oy = by - ny;
    }
  }
  return hit;
}
// more points where needed so the brush can bend the outline: only when a segment is longer than ~1/4 of the brush (then every segment is
// split the same number of times). Strokes with the same brush keep the point count, so shape keys can morph into each other.
function dense(sp: SubPath[], r: number): SubPath[] {
  let longest = 0;
  for (const s of sp) for (let i = 0; i < s.nodes.length; i++) { const a = s.nodes[i], b = s.nodes[(i + 1) % s.nodes.length]; if (!s.closed && i === s.nodes.length - 1) break; longest = Math.max(longest, Math.hypot(b.x - a.x, b.y - a.y)); }
  const n = Math.min(24, Math.ceil(longest / Math.max(1, r / 4)));
  return n <= 1 ? sp : mapPaths(sp, (x, y) => [x, y], n);
}
const S_ = () => useApp.getState();
// key the outline of the selected shapes at the playhead (shapes become paths first)
export function keyShapes(): number {
  const s = S_(), e = editableShapes(s.doc.scene, s.selection); let sc = e.scene; const f = s.frame;
  if (!sc.anim) sc = { ...sc, anim: newAnim() };
  for (const id of e.shapes) sc = sc.anim!.tracks[id]?.["geom.d"]?.length ? setKey(sc, id, "geom.d", f) : toggleTrack(sc, id, "geom.d", f);
  if (e.shapes.length) { s.setScene(sc, "Key the shape outline", undefined, true); if (e.sel) s.select(e.sel); }
  return e.shapes.length;
}
export function liquifyTool(): ToolHandler {
  let orig: Scene | null = null, base: Scene | null = null, work: Work[] = [], last: Ptr | null = null, hover: Ptr | null = null, raf = 0, pend: Ptr | null = null, timer = 0, seed = 0;
  let rec: { f0: number; t0: number; frames: Map<number, Record<Id, string>>; raf: number } | null = null;
  const dOf = (sc: Scene, id: Id) => { const n = sc.nodes[id]; return n?.kind === "shape" && n.geom.type === "path" ? n.geom.d : ""; };
  const snap = (f: number) => { if (!rec || !base) return; const o: Record<Id, string> = {}; for (const w of work) o[w.id] = dOf(base, w.id); rec.frames.set(f, o); };
  // the playhead runs while you hold the mouse: the rest of the scene plays along, the brushed shapes keep their new outline
  const recTick = () => {
    if (!rec || !base) return;
    const fps = S().doc.scene.anim?.fps ?? 24, f = rec.f0 + Math.floor(((performance.now() - rec.t0) / 1000) * fps * liquify.speed);
    if (f !== S().frame) {
      snap(S().frame);
      const s0 = S().doc.scene; if (s0.anim && f > s0.anim.frames) S().preview({ ...s0, anim: { ...s0.anim, frames: f } });
      S().setFrame(f);
      const posed = S().doc.scene, nodes = { ...posed.nodes };
      for (const w of work) { const b = base.nodes[w.id], q = nodes[w.id]; if (b && q && b.kind === "shape") nodes[w.id] = { ...q, geom: b.geom } as typeof q; }
      base = { ...posed, nodes }; S().preview(base);
    }
    rec.raf = requestAnimationFrame(recTick);
  };
  // the recorded outlines -> keys every N frames (first and last always), old outline keys in that time replaced; one undo step
  const finishRec = () => {
    if (!rec || !base) return null;
    cancelAnimationFrame(rec.raf); snap(S().frame);
    const fs = [...rec.frames.keys()].sort((a, b) => a - b), f0 = fs[0], f1 = fs[fs.length - 1], N = Math.max(1, liquify.every);
    const pick = fs.filter((f, i) => i === 0 || i === fs.length - 1 || (f - f0) % N === 0);
    const A = base.anim ?? newAnim(), tracks = { ...A.tracks };
    for (const w of work) {
      const tr = { ...(tracks[w.id] ?? {}) }, old = (tr["geom.d"] ?? []).filter((k) => k.f < f0 || k.f > f1);
      const nk: Key[] = pick.map((f) => ({ f, v: rec!.frames.get(f)![w.id], i: "linear", o: "linear" }));
      tr["geom.d"] = [...old, ...nk].sort((a, b) => a.f - b.f); tracks[w.id] = tr;
    }
    const out = { ...base, anim: { ...A, frames: Math.max(A.frames, f1), tracks } };
    const n = pick.length; rec = null;
    return { out, n, f0, f1 };
  };
  const r = (_p: Ptr) => liquify.size / 2;      // size = brush diameter in page units
  const step = (p: Ptr) => {
    if (!base || !last) return;
    const dx = p.wx - last.wx, dy = p.wy - last.wy, rad = r(p);
    let changed = false;
    for (const w of work) { if (dab(w.sp, liquify.mode, p.wx, p.wy, rad, liquify.strength, dx, dy, p.alt, seed)) changed = true; if (w.pp && liquify.mode !== "smooth") dab(w.pp, liquify.mode, p.wx, p.wy, rad, liquify.strength, dx, dy, p.alt, seed); }
    last = p;
    if (!changed) return;
    const nodes = { ...base.nodes }; for (const w of work) { const n = w.write(w.sp).nodes[w.id]; nodes[w.id] = w.pp && n.kind === "shape" ? { ...n, fill: withPaintPoints(n.fill, w.pp[0].nodes.map((q) => affApply(affInv(worldAff(base!, n, false)), q.x, q.y) as [number, number])) } : n; }
    base = { ...base, nodes }; S().preview(base);
  };
  const tick = () => { raf = 0; if (pend) step(pend); };
  return {
    down(p) {
      const s = S();
      if (!s.selection.length) { const id = hitTest(s.doc.scene, p.wx, p.wy, 4 / p.zoom); if (!id) { s.say("Liquify: select shapes first (or click one), then brush over them"); return; } s.select(itemOf(s.doc.scene, id)); }
      orig = S().doc.scene;
      const e = editableShapes(orig, S().selection); base = e.scene;
      if (e.sel) S().select(e.sel);
      work = e.shapes.map((id): Work | null => { const t = readTarget(base!, { kind: "shape", id }); if (!t) return null; const n = base!.nodes[id], W = n?.kind === "shape" ? worldAff(base!, n, false) : null, pts = n?.kind === "shape" ? paintPoints(n.fill) : [];      // the fill's points (world) bend with the outline
        return { id, sp: dense(t.sp, r(p)), write: t.write, pp: W && pts.length ? [{ closed: false, nodes: pts.map(([x, y]) => { const [X, Y] = affApply(W, x, y); return { x: X, y: Y, ix: 0, iy: 0, ox: 0, oy: 0 }; }) }] : undefined }; }).filter((w): w is Work => !!w);
      last = p; seed = Math.random() * 100;
      if (liquify.record && work.length) {      // ⏺ record: start at the playhead
        if (!S().timeline) useApp.setState({ timeline: true });
        if (!base.anim) base = { ...base, anim: newAnim() };
        S().preview(base);
        rec = { f0: S().frame, t0: performance.now(), frames: new Map(), raf: 0 }; snap(S().frame); rec.raf = requestAnimationFrame(recTick);
      }
      if (liquify.mode !== "push") { clearInterval(timer); timer = window.setInterval(() => { if (last) { pend = last; step(last); } }, 40); }      // holding still keeps twirling / puckering
    },
    move(p) { hover = p; if (!base || !p.buttons) return; pend = p; if (!raf) raf = requestAnimationFrame(tick); },
    up() {
      clearInterval(timer); timer = 0; if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (rec && orig) { const r = finishRec(); if (r) { S().preview(r.out); S().commitFrom(orig, "Liquify record"); S().say(r.n > 1 ? `Liquify record: ${r.n} shape keys, frames ${r.f0}-${r.f1}` : "Liquify record: hold the mouse longer to record motion"); } }
      else if (orig && base) { S().preview(base); S().commitFrom(orig, "Liquify: " + liquify.mode); }
      orig = base = null; work = []; last = null; pend = null; rec = null;
    },
    key(e) {
      if ((e.key === "[" || e.key === "]") && !e.ctrlKey && !e.metaKey) { liquify.size = Math.max(10, Math.min(2000, liquify.size * (e.key === "]" ? 1.2 : 1 / 1.2))); return true; }
      if (e.key === "Escape" && orig) { clearInterval(timer); if (rec) { cancelAnimationFrame(rec.raf); const f0 = rec.f0; rec = null; S().preview(orig); S().setFrame(f0); } else S().preview(orig); orig = base = null; work = []; return true; }
      return false;
    },
    overlay(x, px) {
      const p = hover; if (!p) return;
      x.save(); x.strokeStyle = "#ffffff"; x.lineWidth = 1.5 * px; x.setLineDash([5 * px, 4 * px]); x.beginPath(); x.arc(p.wx, p.wy, liquify.size / 2, 0, Math.PI * 2); x.stroke(); x.setLineDash([]);
      x.font = `${12 * px}px system-ui, sans-serif`; x.fillStyle = "#fff"; x.fillText(`Liquify: ${LIQ_MODES.find((m) => m[0] === liquify.mode)![1]}${liquify.mode === "twirl" ? " (Alt = other way)" : ""} · [ ] size`, p.wx + liquify.size / 2 + 6 * px, p.wy);
      if (rec || liquify.record) { x.fillStyle = "#ff4040"; x.beginPath(); x.arc(p.wx, p.wy - liquify.size / 2 - 14 * px, 5 * px, 0, Math.PI * 2); x.fill(); x.fillText(rec ? `REC frame ${S().frame}` : "⏺ record on: brush to record", p.wx + 10 * px, p.wy - liquify.size / 2 - 10 * px); }
      x.restore();
    },
    busy: () => !!orig,
    cancel() { clearInterval(timer); if (rec) { cancelAnimationFrame(rec.raf); rec = null; } if (orig) S().preview(orig); orig = base = null; work = []; },
  };
}

export function LiquifyPanel({ noAnim }: { noAnim?: boolean } = {}) {
  const [, tick] = useState(0), up = () => tick((v) => v + 1);
  return <div className="liquify">
    <div className="dim">Liquify (Shift+Q): brush over the selected shapes</div>
    <div className="seg liq-mode wrap">{LIQ_MODES.map(([m, l]) => <button key={m} data-v={m} className={liquify.mode === m ? "on" : ""} onClick={() => { liquify.mode = m; up(); }}>{l}</button>)}</div>
    <label className="prop slider"><span>Size</span><input type="range" className="liq-size" min={10} max={1200} step={5} value={liquify.size} onChange={(e) => { liquify.size = +e.target.value; up(); }} /><code>{Math.round(liquify.size)}</code></label>
    <label className="prop slider"><span>Strength</span><input type="range" className="liq-strength" min={0.05} max={1} step={0.05} value={liquify.strength} onChange={(e) => { liquify.strength = +e.target.value; up(); }} /><code>{liquify.strength.toFixed(2)}</code></label>
    {noAnim ? null : <>
    <h5>Animate</h5>
    <label className="prop chk"><input type="checkbox" className="liq-record" checked={liquify.record} onChange={(e) => { liquify.record = e.target.checked; up(); }} /><span>⏺ Motion record (the timeline runs while you brush)</span></label>
    {liquify.record ? <>
      <label className="prop slider"><span>Key every</span><input type="range" className="liq-every" min={1} max={12} step={1} value={liquify.every} onChange={(e) => { liquify.every = +e.target.value; up(); }} /><code>{liquify.every} fr</code></label>
      <div className="dim">Capture speed</div>
      <div className="seg liq-speed">{[0.25, 0.5, 1, 2].map((v) => <button key={v} data-v={v} className={liquify.speed === v ? "on" : ""} onClick={() => { liquify.speed = v; up(); }}>{v * 100}%</button>)}</div>
    </> : null}
    <div className="row"><button className="liq-key" title="Key the outline of the selected shapes at the playhead: liquify at another frame and key again - it morphs between the keys" onClick={() => { const n = keyShapes(); S_().say(n ? `Shape key at frame ${S_().frame} (${n} shape${n > 1 ? "s" : ""})` : "Select shapes first"); }}>◆ Key shape at playhead</button></div>
    <p className="dim">Record: press and brush; recording starts at the playhead and runs while you hold the mouse (other animation plays along); the outline is keyed every N frames. Or key by hand: ◆ Key shape, move the playhead, liquify, and it keys again by itself. Keys morph when the outline has the same points (same brush size); Esc cancels.</p>
    </>}
    <p className="dim">Push drags the outline along; Twirl / Pucker / Bloat keep working while you hold still. [ and ] change the size. Shapes become paths you can keep editing (D); generated trees become plain shapes.</p>
  </div>;
}
