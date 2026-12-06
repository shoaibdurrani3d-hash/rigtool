// V5 3D Motion -> 2D window (TOONER2_FEATURE_PLAN.md section 9 "V5 plan", mockup tests/browser/mockups-v5-motion3d.py -> m11):
// left = the motion (Library / Mine / File), middle = the character playing it live (its own stage) + the 3D view with the projection
// camera on a ring + transport, right = tabs Projection / Motion / Body / Camera; Apply to timeline = one undo, Cancel = nothing kept.
// While it is open the canvas shows the motion too (preview without history).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { useApp } from "./store";
import { Renderer } from "../render/renderer";
import { applyPose } from "../core/anim";
import { affApply, geomBox, worldAff } from "../core/geom";
import { subtree } from "../core/doc";
import { rigOf } from "../core/rig";
import { applyMotion3D, bvhToClip, dummy3D, M3_DEFAULT, sourceName, type BvhClip, type M3Opts, type M3Source } from "../core/motion3d";
import type { LibAnim, MotionLib } from "../core/motionLib";
import type { Id, Scene } from "../core/types";
import { GuideBox } from "./charEditor";

const S = () => useApp.getState();
type Tab = "proj" | "motion" | "body" | "camera";
type Src = "lib" | "mine" | "file";
export const useM3 = create<{ open: boolean; ids: Id[]; src: M3Source | null; o: M3Opts; tab: Tab; srcTab: Src; before: Scene | null; frame0: number; range: [number, number]; turns: boolean; playing: boolean; rate: number; loop: boolean; note: string }>(() => ({ open: false, ids: [], src: null, o: { ...M3_DEFAULT }, tab: "proj", srcTab: "lib", before: null, frame0: 0, range: [0, 0], turns: false, playing: false, rate: 1, loop: true, note: "" }));
let libCache: { lib: MotionLib; thumbs: Record<string, string> } | null = null;
const loadLib = async () => { if (!libCache) { const [l, t] = await Promise.all([import("../data/stickrigLib.json"), import("../data/stickrigThumbs.json")]); libCache = { lib: (l.default ?? l) as unknown as MotionLib, thumbs: (t.default ?? t) as unknown as Record<string, string> }; } return libCache; };
const MINE = "t2.m3mine";
const loadMine = (): BvhClip[] => { try { return JSON.parse(localStorage.getItem(MINE) || "[]") as BvhClip[]; } catch { return []; } };
const saveMine = (l: BvhClip[]) => { try { localStorage.setItem(MINE, JSON.stringify(l)); } catch { S().say("Your motions are too big to keep on this computer (the newest one stays until you close)"); } };
// open the window for these characters (optionally with a library motion picked)
export function open3DMotion(ids: Id[], anim?: LibAnim) {
  const st = S(), frame0 = st.frame;
  useM3.setState({ open: true, ids, before: st.doc.scene, frame0, src: anim ? { kind: "lib", anim } : useM3.getState().src, o: { ...useM3.getState().o, start: frame0 }, playing: false, note: "" });
  void loadLib().then((d) => { if (!useM3.getState().src) useM3.setState({ src: { kind: "lib", anim: d.lib.anims.find((a) => a.id === "walk") ?? d.lib.anims[0] } }); });
}
// the motion with the panel's settings on every chosen character -> the canvas (no history)
// owner 2026-12-06 "every setting change is jagging": while a control is dragged the motion is worked out without the foot / hand contact
// IK (2/3 of the cost, every frame of the range on every change) - a draft; releasing the mouse runs the full pass once
let tmp: Scene | null = null, raf = 0, drafting = false, drafted = false;
function recompute() {
  raf = 0; const st = useM3.getState(); if (!st.open || !st.src || !st.before) return;
  let sc = st.before, a = st.o.start, b = st.o.start, turns = false; const o = drafting ? { ...st.o, footContact: false, handContact: false } : st.o; drafted ||= drafting;
  for (const id of st.ids) { const r = applyMotion3D(sc, id, st.src, o); sc = r.scene; a = r.start; b = Math.max(b, r.end); turns ||= r.turns; }
  tmp = sc; useM3.setState({ range: [a, b], turns });
  const f = Math.max(a, Math.min(b, S().frame)); useApp.setState((s) => ({ frame: f, doc: { ...s.doc, scene: applyPose(sc, f) } }));
}
const schedule = () => { if (!raf) raf = requestAnimationFrame(recompute); };
const startDraft = () => { drafting = true; const up = () => { window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true); drafting = false; if (drafted) { drafted = false; schedule(); } }; window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true); };
const setO = (p: Partial<M3Opts>) => { useM3.setState((s) => ({ o: { ...s.o, ...p } })); schedule(); };
const close = () => { useM3.setState({ open: false, playing: false, before: null }); tmp = null; };
function cancel() { const st = useM3.getState(); if (st.before) { useApp.setState((s) => ({ frame: st.frame0, doc: { ...s.doc, scene: applyPose(st.before!, st.frame0) } })); } close(); }
function apply() {
  const st = useM3.getState(); if (!st.before || !tmp || !st.src) return;
  const f = st.range[0]; useApp.setState((s) => ({ frame: f, doc: { ...s.doc, scene: applyPose(tmp!, f) } }));
  S().commitFrom(st.before, "3D motion: " + sourceName(st.src)); if (!S().timeline) useApp.setState({ timeline: true });
  S().say(`3D motion "${sourceName(st.src)}" keyed: frames ${st.range[0]} - ${st.range[1]} (projection ${Math.round(st.o.proj)}°) - one undo`); close();
}
const Chk = ({ cls, on, set, label, note, dis }: { cls: string; on: boolean; set: (v: boolean) => void; label: string; note?: string; dis?: boolean }) => <label className={"ced-check m3-chk" + (dis ? " dim" : "")}><input type="checkbox" className={cls} checked={on} disabled={dis} onChange={(e) => set(e.target.checked)} /> {label}{note ? <span className="m3-note">{note}</span> : null}</label>;
const Sl = ({ cls, label, v, min, max, step = 1, fmt, set }: { cls: string; label: string; v: number; min: number; max: number; step?: number; fmt: (v: number) => string; set: (v: number) => void }) => <label className="ced-row"><span>{label}</span><span className="ced-sv"><input type="range" className={cls} min={min} max={max} step={step} value={v} onChange={(e) => set(+e.target.value)} /><em>{fmt(v)}</em></span></label>;

// ---- the projection dial: seen from above, the character faces the front (down); the camera on the ring ----
function Dial({ proj, set }: { proj: number; set: (v: number) => void }) {
  const r = 78, c = r + 16, ref = useRef<SVGSVGElement>(null), th = (proj * Math.PI) / 180, cam = [c - r * Math.sin(th), c + r * Math.cos(th)];
  const at = (e: { clientX: number; clientY: number }) => { const b = ref.current!.getBoundingClientRect(), x = e.clientX - b.left - c, y = e.clientY - b.top - c; set(Math.round((Math.atan2(-x, y) * 180) / Math.PI)); };
  const down = (e: React.PointerEvent) => { e.preventDefault(); at(e); const mv = (ev: PointerEvent) => at(ev), up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); }; window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); };
  const big = ((proj % 360) + 360) % 360 > 180 ? 1 : 0, ex = c - (r - 14) * Math.sin(th), ey = c + (r - 14) * Math.cos(th), sweep = proj >= 0 ? 1 : 0;
  return <svg ref={ref} className="m3-dial" width={2 * c} height={2 * c} onPointerDown={down}>
    <circle cx={c} cy={c} r={r} fill="#16171b" stroke="#363842" strokeWidth={1.5} />
    {Array.from({ length: 24 }, (_, i) => i * 15).map((q) => <line key={q} x1={c - (r - 6) * Math.sin((q * Math.PI) / 180)} y1={c + (r - 6) * Math.cos((q * Math.PI) / 180)} x2={c - r * Math.sin((q * Math.PI) / 180)} y2={c + r * Math.cos((q * Math.PI) / 180)} stroke="#6f7180" strokeWidth={q % 90 === 0 ? 2 : 1} />)}
    {proj !== 0 ? <path d={`M${c} ${c + r - 14} A${r - 14} ${r - 14} 0 ${Math.abs(proj) > 180 ? 1 - big : 0} ${sweep} ${ex} ${ey}`} fill="none" stroke="#ffd23f" strokeWidth={3} /> : null}
    <ellipse cx={c} cy={c} rx={16} ry={10} fill="#e2574c" stroke="#111" strokeWidth={1.5} /><circle cx={c} cy={c} r={7} fill="#f5d0b0" stroke="#111" strokeWidth={1.5} /><path d={`M${c - 5} ${c + 12} L${c} ${c + 20} L${c + 5} ${c + 12}`} fill="#f5d0b0" stroke="#111" strokeWidth={1.2} />
    <line x1={cam[0]} y1={cam[1]} x2={c} y2={c} stroke="#ffd23f" strokeWidth={1.5} strokeDasharray="4 3" />
    <circle className="m3-dial-cam" cx={cam[0]} cy={cam[1]} r={11} fill="#ffd23f" stroke="#fff" strokeWidth={2} /><text x={cam[0]} y={cam[1] + 4} fontSize={11} textAnchor="middle">🎥</text>
    {([[0, "Front"], [90, "R"], [180, "Back"], [270, "L"]] as [number, string][]).map(([q, l]) => <text key={q} x={c - (r + 9) * Math.sin((q * Math.PI) / 180)} y={c + (r + 9) * Math.cos((q * Math.PI) / 180) + 4} fontSize={10} fill="#9b9dab" textAnchor="middle">{l}</text>)}
  </svg>;
}
// ---- the 3D view: grid floor, the motion's dummy (left blue, right orange, spine green), the projection camera on a ring (drag it) ----
function View3D({ id, proj, set }: { id: Id; proj: number; set: (v: number) => void }) {
  const sc = useApp((s) => s.doc.scene), [psi, setPsi] = useState(-35), ref = useRef<SVGSVGElement>(null), w = 330, h = 230, cx = w * 0.48, cy = h * 0.72;
  const r = rigOf(sc.nodes[id]); if (!r) return null;
  const d = dummy3D(r), ys = d.bones.flatMap((q) => [q.a[1], q.b[1]]), y1 = Math.max(...ys), y0 = Math.min(...ys), k = 150 / Math.max(1, y1 - y0), mx = d.bones.find((q) => q.id === "hips")?.a ?? [0, y1, 0];
  const P = (x: number, y: number, z: number): [number, number] => { const p = (psi * Math.PI) / 180, X = (x - mx[0]) * k, Y = (y - y1) * k, Z = (z - mx[2]) * k; return [cx + (X * Math.cos(p) + Z * Math.sin(p)) * 0.82, cy + (Y * 0.92 + (-X * Math.sin(p) + Z * Math.cos(p)) * 0.34) * 0.82]; };
  const F = (x: number, z: number) => P(x / k + mx[0], y1, z / k + mx[2]), R0 = 118, th = (proj * Math.PI) / 180;
  const ring = Array.from({ length: 46 }, (_, i) => F(-R0 * Math.sin((i * 8 * Math.PI) / 180), R0 * Math.cos((i * 8 * Math.PI) / 180)).join(",")).join(" ");
  const arc = Array.from({ length: Math.max(1, Math.round(Math.abs(proj) / 3)) + 1 }, (_, i) => { const q = (Math.sign(proj) * i * 3 * Math.PI) / 180; return F(-R0 * Math.sin(q), R0 * Math.cos(q)).join(","); }).join(" ");
  const cam = F(-R0 * Math.sin(th), R0 * Math.cos(th)), camUp: [number, number] = [cam[0], cam[1] - 44 * 0.82], tgt = P(mx[0], mx[1], mx[2]);
  const drag = (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation(); const b = ref.current!.getBoundingClientRect(), onCam = Math.hypot(e.clientX - b.left - camUp[0], e.clientY - b.top - camUp[1]) < 20 || Math.hypot(e.clientX - b.left - cam[0], e.clientY - b.top - cam[1]) < 20;
    const x0 = e.clientX, p0 = psi;
    const mv = (ev: PointerEvent) => {
      if (!onCam) { setPsi(p0 + (ev.clientX - x0) * 0.5); return; }      // orbit the view
      const p = (psi * Math.PI) / 180, u = (ev.clientX - b.left - cx) / 0.82, v = (ev.clientY - b.top - cy) / (0.34 * 0.82), X = u * Math.cos(p) - v * Math.sin(p), Z = u * Math.sin(p) + v * Math.cos(p);
      set(Math.round((Math.atan2(-X, Z) * 180) / Math.PI));
    };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); }; window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); mv(e.nativeEvent);
  };
  const col = (sd: string, id2: string) => (sd === "L" ? "#3d9bff" : sd === "R" ? "#ff7a45" : id2 === "head" ? "#5fd36f" : "#5fd36f"), head = d.bones.find((q) => q.id === "head");
  return <div className="m3-3d" onPointerDown={(e) => e.stopPropagation()}>
    <div className="m3-3d-hd"><b>3D view</b><span className="dim">drag 🎥 round the ring = the projection angle</span><span className="m3-r"><button className="m3-home" title="Back to the start view" onClick={() => setPsi(-35)}>⌂</button><button className="m3-orbit" title="Drag the view to orbit it" onClick={() => setPsi(psi - 45)}>⟳ Orbit</button></span></div>
    <svg ref={ref} width={w} height={h} className="m3-3d-svg" onPointerDown={drag}>
      {Array.from({ length: 9 }, (_, i) => (i - 4) * 34).map((q) => { const a1 = F(q, -136), a2 = F(q, 136), b1 = F(-136, q), b2 = F(136, q); return <g key={q}><line x1={a1[0]} y1={a1[1]} x2={a2[0]} y2={a2[1]} stroke="#3a3d4a" /><line x1={b1[0]} y1={b1[1]} x2={b2[0]} y2={b2[1]} stroke="#3a3d4a" /></g>; })}
      <polyline points={ring} fill="none" stroke="#4c9dff66" strokeWidth={1.5} strokeDasharray="4 4" /><polyline points={arc} fill="none" stroke="#ffd23f" strokeWidth={3} />
      {d.bones.map((q) => { const a = P(q.a[0], q.a[1], q.a[2]), b = P(q.b[0], q.b[1], q.b[2]); return <line key={q.id} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={col(q.side, q.id)} strokeWidth={4} strokeLinecap="round" />; })}
      {head ? (() => { const t = P(head.b[0], head.b[1], head.b[2]); return <circle cx={t[0]} cy={t[1]} r={10} fill="none" stroke="#5fd36f" strokeWidth={3} />; })() : null}
      <line x1={cam[0]} y1={cam[1]} x2={camUp[0]} y2={camUp[1]} stroke="#ffd23f88" strokeWidth={1.5} /><line x1={camUp[0]} y1={camUp[1]} x2={tgt[0]} y2={tgt[1]} stroke="#ffd23f" strokeWidth={1.5} strokeDasharray="5 4" />
      <g className="m3-cam" transform={`translate(${camUp[0]},${camUp[1]})`}><rect x={-13} y={-9} width={22} height={18} rx={3} fill="#ffd23f" stroke="#111" strokeWidth={1.5} /><path d="M9 -5 L18 -9 L18 9 L9 5z" fill="#ffd23f" stroke="#111" strokeWidth={1.5} /></g>
      {(() => { const l = F(-(R0 + 30) * Math.sin(th / 2), (R0 + 30) * Math.cos(th / 2)); return <text x={l[0]} y={l[1]} fontSize={13} fontWeight={700} fill="#ffd23f" textAnchor="middle">{Math.round(proj)}°</text>; })()}
    </svg>
  </div>;
}
// ---- the stage: the character alone, followed as it moves, on its ground line ----
function Stage({ ids }: { ids: Id[] }) {
  const sc = useApp((s) => s.doc.scene), box = useRef<HTMLDivElement>(null), gl = useRef<HTMLDivElement>(null), ov = useRef<HTMLCanvasElement>(null), rd = useRef<Renderer | null>(null), [size, setSize] = useState({ w: 800, h: 600 });
  const before = useM3((q) => q.before), id = ids[0], [tick, setTick] = useState(0);
  const frame0 = useMemo(() => { const b = before ?? sc, n = b.nodes[id]; if (!n) return null; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of subtree(b, id, [])) { const m = b.nodes[q]; if (!m || m.kind !== "shape" || !m.visible) continue; const g = geomBox(m.geom), W = worldAff(b, m, false); for (const [u, v] of [[g.x0, g.y0], [g.x1, g.y1], [g.x0, g.y1], [g.x1, g.y0]]) { const [x, y] = affApply(W, u, v); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } } const W = worldAff(b, n, false); return { h: y1 - y0, dx: (x0 + x1) / 2 - W[4], top: y0 - W[5], feet: y1 - W[5] }; }, [before, id]);      // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const el = box.current!, ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight }); return () => ro.disconnect(); }, []);
  useEffect(() => { const c = document.createElement("canvas"); c.className = "ced-gl"; gl.current!.appendChild(c); try { rd.current = new Renderer(c); let q = 0; rd.current.onDirty = () => { if (!q) q = requestAnimationFrame(() => { q = 0; setTick((t) => t + 1); }); }; } catch { rd.current = null; } return () => { rd.current?.dispose(); rd.current = null; (c.getContext("webgl2") as WebGL2RenderingContext | null)?.getExtension("WEBGL_lose_context")?.loseContext(); c.remove(); }; }, []);
  useEffect(() => {
    const n = sc.nodes[id]; if (!n || !frame0) return; const W = worldAff(sc, n, false), k = Math.hypot(W[2], W[3]) / Math.max(1e-6, Math.hypot((before ?? sc).nodes[id] ? worldAff(before ?? sc, (before ?? sc).nodes[id], false)[2] : 1, (before ?? sc).nodes[id] ? worldAff(before ?? sc, (before ?? sc).nodes[id], false)[3] : 1));
    const view = { cx: W[4] + frame0.dx * k, cy: W[5] + ((frame0.top + frame0.feet) / 2) * k - frame0.h * 0.05, zoom: (size.h * 0.58) / Math.max(1, frame0.h) };
    const keep = new Set(ids), nodes = { ...sc.nodes }; for (const r of sc.root) if (!keep.has(r) && nodes[r]) nodes[r] = { ...nodes[r], visible: false };
    const dpr = window.devicePixelRatio || 1; rd.current?.render({ ...sc, nodes, camera: { x: 0, y: 0, zoom: 1 }, frame: { ...sc.frame, bg: "#ece6d8" } }, view, size.w, size.h, dpr, undefined, 0);
    const c = ov.current!; c.width = Math.round(size.w * dpr); c.height = Math.round(size.h * dpr); const x = c.getContext("2d")!; x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const gy = size.h / 2 + (W[5] + frame0.feet * k - view.cy) * view.zoom; x.strokeStyle = "#c9bfa9"; x.lineWidth = 2; x.beginPath(); x.moveTo(0, gy); x.lineTo(size.w, gy); x.stroke();
    const fx = size.w / 2 - frame0.dx * k * view.zoom, rw = frame0.h * 0.2 * k * view.zoom; x.fillStyle = "rgba(70,55,30,0.13)"; x.beginPath(); x.ellipse(fx, gy, rw, rw * 0.16, 0, 0, Math.PI * 2); x.fill();
  }, [sc, size, frame0, id, ids, before, tick]);      // tick: a part's new picture is ready (onDirty) - redraw, or limbs stay pale / missing
  return <div className="m3-stagebox" ref={box}><div ref={gl} className="ced-glbox" /><canvas ref={ov} className="ced-ov m3-ground" /></div>;
}
function Transport() {
  const range = useM3((q) => q.range), playing = useM3((q) => q.playing), rate = useM3((q) => q.rate), loop = useM3((q) => q.loop), frame = useApp((s) => s.frame), N = Math.max(1, range[1] - range[0]);
  useEffect(() => {
    if (!playing) return; let id = 0, t0 = performance.now(), f0 = Math.max(range[0], Math.min(range[1], S().frame)) - range[0];
    const tick = () => { const st = useM3.getState(); let f = f0 + ((performance.now() - t0) / 1000) * 24 * st.rate; if (f > N) { if (st.loop) { f = f % (N + 1); } else { useM3.setState({ playing: false }); f = N; } } S().setFrame(range[0] + Math.floor(f)); if (useM3.getState().playing) id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick); return () => cancelAnimationFrame(id);
  }, [playing, range[0], range[1]]);      // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="m3-transport" onPointerDown={(e) => e.stopPropagation()}>
    <button className="m3-first" title="To the first frame" onClick={() => S().setFrame(range[0])}>⏮</button>
    <button className={"m3-play" + (playing ? " pri" : "")} title="Play / pause (Space)" onClick={() => useM3.setState({ playing: !playing })}>{playing ? "⏸" : "▶"}</button>
    <button className={"m3-loop" + (loop ? " on" : "")} onClick={() => useM3.setState({ loop: !loop })}>🔁 Loop</button>
    <span className="ced-seg m3-rate">{[0.5, 1, 2].map((r) => <button key={r} className={rate === r ? "on" : ""} onClick={() => useM3.setState({ rate: r })}>{r}×</button>)}</span>
    <input type="range" className="m3-scrub" min={0} max={N} step={1} value={Math.max(0, Math.min(N, frame - range[0]))} onChange={(e) => { useM3.setState({ playing: false }); S().setFrame(range[0] + +e.target.value); }} />
    <span className="m3-fr">frame {Math.max(0, Math.min(N, frame - range[0]))} / {N}</span>
  </div>;
}
// ---- left: the motions ----
function MotionList() {
  const [data, setData] = useState(libCache), [q, setQ] = useState(""), [cat, setCat] = useState(""), [mine, setMine] = useState(loadMine), [more, setMore] = useState(false);
  const src = useM3((x) => x.src), srcTab = useM3((x) => x.srcTab), note = useM3((x) => x.note), file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!data) void loadLib().then(setData); }, [data]);
  const pick = (s: M3Source) => { useM3.setState({ src: s }); schedule(); };
  const importFile = async (f: File) => {
    if (/\.fbx$/i.test(f.name)) { useM3.setState({ note: "FBX files come next (V5b). Export the motion as BVH (Mixamo, Blender, Cascadeur can) and import that." }); return; }
    try { const r = bvhToClip(await f.text(), f.name.replace(/\.[^.]+$/, "")); if (r.clip.n < 2 || !r.clip.j.hips) { useM3.setState({ note: `"${f.name}" has no usable motion (no hips joint found)` }); return; }
      const l = [r.clip, ...mine.filter((m) => m.name !== r.clip.name)]; setMine(l); saveMine(l); useM3.setState({ srcTab: "mine", note: r.missing.length ? `Imported ${r.clip.n} frames - not found: ${r.missing.join(", ")} (those bones keep their pose)` : `Imported ${r.clip.n} frames, every joint found` }); pick({ kind: "bvh", clip: r.clip });
    } catch { useM3.setState({ note: `Could not read "${f.name}" as a BVH file` }); }
  };
  const CH = ["Locomotion", "Walk & Run Styles", "Action & Fight", "Sports Loops"], LAB: Record<string, string> = { "Walk & Run Styles": "Walk & Run", "Sports Loops": "Sports" };
  const all = data?.lib.anims ?? [], cats = [...new Set(all.map((a) => a.cat))], ql = q.trim().toLowerCase(), shown = all.filter((a) => (!cat || a.cat === cat) && (!ql || (a.n + " " + a.cat + " " + a.id).toLowerCase().includes(ql)));
  return <div className="m3-left">
    <div className="ced-seg m3-srctab">{([["lib", "Library"], ["mine", "Mine"], ["file", "File"]] as [Src, string][]).map(([k, l]) => <button key={k} data-src={k} className={srcTab === k ? "on" : ""} onClick={() => useM3.setState({ srcTab: k })}>{l}</button>)}</div>
    {srcTab === "lib" ? <>
      <input className="m3-search" placeholder="🔍 walk, run, jump, dance…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="m3-chips"><button className={!cat ? "on" : ""} onClick={() => setCat("")}>All {all.length}</button>{CH.map((c) => <button key={c} data-cat={c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>{LAB[c] ?? c}</button>)}<button className={"m3-more" + (more || (cat && !CH.includes(cat)) ? " on" : "")} onClick={() => setMore(!more)}>More ▾</button></div>
      {more ? <div className="m3-chips">{cats.filter((c) => !CH.includes(c)).map((c) => <button key={c} data-cat={c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>{c}</button>)}</div> : null}
      <div className="m3-list">{!data ? <p className="dim">Loading 164 motions…</p> : shown.map((a) => <button key={a.id} data-m3={a.id} className={"m3-item" + (src?.kind === "lib" && src.anim.id === a.id ? " on" : "")} onClick={() => pick({ kind: "lib", anim: a })}>{data.thumbs["a:" + a.id] ? <img src={"data:image/png;base64," + data.thumbs["a:" + a.id]} alt="" /> : <i />}<span><b>{a.n}</b><em>{a.cat} · {a.len} f</em></span></button>)}</div>
    </> : srcTab === "mine" ? <div className="m3-list">{mine.length ? mine.map((c) => <div key={c.id} className={"m3-item" + (src?.kind === "bvh" && src.clip.id === c.id ? " on" : "")} data-m3={c.id} onClick={() => pick({ kind: "bvh", clip: c })}><i className="m3-bvh">BVH</i><span><b>{c.name}</b><em>My motions · {c.n} f</em></span><button className="m3-del" title="Remove" onClick={(e) => { e.stopPropagation(); const l = mine.filter((m) => m.id !== c.id); setMine(l); saveMine(l); }}>✕</button></div>) : <p className="ced-p">No motions of your own yet: import a BVH file (File tab or the button below).</p>}</div>
    : <div className="m3-list"><p className="ced-p">A BVH motion file (Mixamo, CMU, Truebones, Blender, Cascadeur…): its joints are found by their names and put on the person skeleton; it is kept in Mine.</p><p className="ced-p">FBX comes next (V5b).</p></div>}
    {note ? <p className="m3-msg">{note}</p> : null}
    <input ref={file} type="file" accept=".bvh,.fbx" className="m3-file" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} />
    <button className="m3-import" onClick={() => file.current?.click()}>📂 Import BVH / FBX motion…</button>
  </div>;
}
// ---- right: the tabs ----
const Q = ({ t }: { t: string }) => <span className="m3-q" title={t}>?</span>;
const CHIPS: [number, string][] = [[0, "Front"], [45, "¾ R"], [90, "Side R"], [135, "¾ back"], [180, "Back"], [-90, "Side L (-90)"]];
function Tabs() {
  const tab = useM3((q) => q.tab), o = useM3((q) => q.o), turns = useM3((q) => q.turns), src = useM3((q) => q.src), pct = (v: number) => Math.round(v) + "%";
  return <div className="ced-side m3-side">
    <div className="ced-seg m3-tabs">{([["proj", "Projection"], ["motion", "Motion"], ["body", "Body"], ["camera", "Camera"]] as [Tab, string][]).map(([k, l]) => <button key={k} data-tab={k} className={tab === k ? "on" : ""} onClick={() => useM3.setState({ tab: k })}>{l}</button>)}</div>
    {tab === "proj" ? <>
      <div className="ced-card m3-proj"><h4>Camera projection<Q t="The angle the 3D motion is seen from. 0 = the front, 90 = the right side, 180 = the back, -90 = the left side (a side-scroller)." /></h4><p className="ced-p">Seen from above: the character faces the front (down); drag 🎥 round it</p>
        <div className="m3-center"><Dial proj={o.proj} set={(v) => setO({ proj: v })} /></div>
        <Sl cls="m3-angle" label="Angle" v={o.proj} min={-180} max={180} fmt={(v) => Math.round(v) + "°"} set={(v) => setO({ proj: v })} />
        <div className="m3-ticks"><span>-180</span><span>-90</span><span>0</span><span>90</span><span>180</span></div>
        <div className="ced-btns m3-pchips">{CHIPS.map(([v, l]) => <button key={v} data-proj={v} className={Math.round(o.proj) === v ? "on" : ""} onClick={() => setO({ proj: v })}>{l}</button>)}</div></div>
      <div className="ced-card"><h4>Turning<Q t="When the 3D body turns, the 2D character turns too: its 360 views (step 6) switch by themselves." /></h4>
        <Chk cls="m3-turnwith" on={o.turnWith} set={(v) => setO({ turnWith: v })} label="Turn with the motion" note="views switch" />
        <Chk cls="m3-lockhip" on={o.lockHip} set={(v) => setO({ lockHip: v })} label="Lock to hip" note="no broken spins" />
        <p className="ced-p">{src?.kind === "lib" || !turns ? "This motion does not turn its body. " : ""}On: when the 3D body turns (a turn-around walk, a spin), the 2D character turns too and shows its side / back views. Lock to hip: the camera follows every turn of the hips exactly (off: their sway is smoothed away), so a spin never looks flat.</p></div>
      <div className="ced-card"><h4>Apply<Q t="Start at the playhead; loops repeat the motion (a turn keeps going); blend in eases from the pose the character has now." /></h4>
        <div className="ced-row"><span>Start at</span><span>frame {o.start} (playhead)</span></div>
        <Sl cls="m3-loops" label="Loops" v={o.loops} min={1} max={12} fmt={(v) => String(v)} set={(v) => setO({ loops: v })} />
        <Sl cls="m3-blend" label="Blend in" v={o.blend} min={0} max={24} fmt={(v) => v + " f"} set={(v) => setO({ blend: v })} /></div>
    </> : tab === "motion" ? <div className="ced-card"><h4>Motion<Q t="Ground offset, contacts, travel and speed." /></h4>
      <Sl cls="m3-ground" label="Ground offset" v={o.ground} min={-30} max={30} fmt={(v) => String(v)} set={(v) => setO({ ground: v })} />
      <Chk cls="m3-foot" on={o.footContact} set={(v) => setO({ footContact: v })} label="Foot contact" note="planted feet never slide" />
      <Chk cls="m3-hand" on={o.handContact} set={(v) => setO({ handContact: v })} label="Hand contact" note="push / climb: hands stay" />
      <Chk cls="m3-root" on={o.root} set={(v) => setO({ root: v })} label="Root motion" note="moves across / in place" />
      <Chk cls="m3-flip" on={o.flip} set={(v) => setO({ flip: v })} label="Flip body" note="the same motion, the other way" />
      <Sl cls="m3-speed" label="Speed" v={o.speed} min={0.25} max={3} step={0.05} fmt={(v) => v.toFixed(1) + "×"} set={(v) => setO({ speed: v })} />
      <p className="ced-p">Ground offset: lower = crouched, higher = bouncy. Foot contact pins a foot on the frames it stands.</p></div>
    : tab === "body" ? <div className="ced-card"><h4>Body <span className="ced-h-note">motion offset</span><Q t="How much of the motion each part takes (100% = all of it). Z axis: walking toward the camera makes the character bigger." /></h4>
      <Sl cls="m3-neck" label="Neck" v={o.neck} min={0} max={200} fmt={pct} set={(v) => setO({ neck: v })} />
      <Sl cls="m3-torso" label="Torso" v={o.torso} min={0} max={200} fmt={pct} set={(v) => setO({ torso: v })} />
      <Sl cls="m3-hip" label="Hip" v={o.hip} min={0} max={200} fmt={pct} set={(v) => setO({ hip: v })} />
      <Chk cls="m3-z" on={o.zOn} set={(v) => setO({ zOn: v })} label="Enable Z axis" note="toward the camera = bigger" />
      <Sl cls="m3-zamount" label="Z amount" v={o.zAmount} min={50} max={1000} step={10} fmt={(v) => String(v)} set={(v) => setO({ zAmount: v })} />
      <Chk cls="m3-footrot" on={o.footRot} set={(v) => setO({ footRot: v })} label="Foot rotation" note="off for a flat front view" />
      <Chk cls="m3-back" on={o.backChar} set={(v) => setO({ backChar: v })} label="Back character" note="walking backwards: back views" /></div>
    : <><div className="ced-card"><h4>Camera<Q t="The scene camera follows the character; smooth = how softly, lead = how far ahead it looks." /></h4>
      <Chk cls="m3-track" on={o.track} set={(v) => setO({ track: v })} label="Camera tracking" note="the scene camera follows" />
      <div className="ced-row"><span>Follow</span><span className="ced-seg m3-follow"><button className={o.follow === "x" ? "on" : ""} onClick={() => setO({ follow: "x" })}>X only</button><button className={o.follow === "xy" ? "on" : ""} onClick={() => setO({ follow: "xy" })}>X + Y</button></span></div>
      <Sl cls="m3-smooth" label="Smooth" v={o.smooth} min={0} max={2} step={0.05} fmt={(v) => v.toFixed(1) + " s"} set={(v) => setO({ smooth: v })} />
      <Sl cls="m3-lead" label="Lead" v={o.lead} min={0} max={60} fmt={(v) => v + "%"} set={(v) => setO({ lead: v })} />
      <p className="ced-p">Side-scroller: projection -90 (Side L) + tracking: the character walks on the spot in the frame, the scenery slides by (with its parallax depth).</p></div>
      <div className="ced-card"><h4>Motion file<Q t="Import a BVH file in the motion list (Mine tab). FBX comes next (V5b)." /></h4><p className="ced-p">BVH (Mixamo, CMU, Truebones...): joints mapped to the person skeleton by name; saved to Mine.</p></div></>}
  </div>;
}
export function Motion3DWindow() {
  const [guide, setGuide] = useState(false);
  const open = useM3((q) => q.open), ids = useM3((q) => q.ids), src = useM3((q) => q.src), o = useM3((q) => q.o), range = useM3((q) => q.range), sc = useApp((s) => s.doc.scene);
  useEffect(() => { if (open) schedule(); }, [open, src]);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.code === "Space" && !(e.target instanceof HTMLInputElement && e.target.type === "text")) { e.preventDefault(); e.stopPropagation(); useM3.setState({ playing: !useM3.getState().playing }); } }; window.addEventListener("keydown", k, true); return () => window.removeEventListener("keydown", k, true); }, [open]);
  if (!open || !ids.length || !sc.nodes[ids[0]]) return null;
  const nm = sc.nodes[ids[0]]?.name ?? "character", N = range[1] - range[0];
  return createPortal(<div className="ced-bg m3-bg" onPointerDown={(e) => e.stopPropagation()} onPointerDownCapture={startDraft}>
    <div className="m3-win">
      <div className="ced-title m3-title"><b>🎥 3D Motion → 2D</b><span className="sub">{nm}{ids.length > 1 ? ` +${ids.length - 1}` : ""}{src ? " · " + sourceName(src) : ""}</span><span className="ced-r"><span className="m3-live">● Live on the canvas</span><button className="m3-guide" onClick={() => setGuide(true)}>? Guide</button><button className="ced-x" title="Cancel (nothing is kept)" onClick={cancel}>✕</button></span></div>
      <MotionList />
      <div className="ced-stage m3-stage">
        <Stage ids={ids} />
        <div className="m3-tag" style={{ left: 16, top: 14 }}>LIVE: the character on the canvas plays it while you change settings - nothing is saved until Apply</div>
        <div className="m3-tag" style={{ left: 16, top: 66, maxWidth: 260 }}>Seen from the projection angle ({Math.round(o.proj)}°). Its 360 views (V4) switch by themselves as the body turns</div>
        <View3D id={ids[0]} proj={o.proj} set={(v) => setO({ proj: v })} />
        <Transport />
      </div>
      <Tabs />
      <div className="ced-foot m3-foot"><span className="dim m3-sum">{src ? sourceName(src) : "Pick a motion"} · {N} frames · {o.loops} loop{o.loops > 1 ? "s" : ""} · projection {Math.round(o.proj)}°{o.footContact ? " · foot contact on" : ""}{o.root ? " · root motion on" : ""}</span>
        <span className="ced-r"><button className="m3-reset" onClick={() => { useM3.setState({ o: { ...M3_DEFAULT, start: useM3.getState().o.start } }); schedule(); }}>↺ Reset</button><button className="m3-cancel" onClick={cancel}>Cancel</button><button className="pri m3-apply" disabled={!src} onClick={apply}>Apply to timeline ✓</button></span></div>
    </div>
    {guide ? <GuideBox jump="6. 3D Motion" onClose={() => setGuide(false)} /> : null}
  </div>, document.body);
}
