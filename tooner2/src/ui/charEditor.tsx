// 🦴 Character Editor (owner 2026-12-05, TOONER2_FEATURE_PLAN.md section 8): a popup like Cartoon Animator's. Tab ① Attach parts:
// the parts as SLOTS along the top; drag a slot onto a bone (it lights up) = the part follows that bone, where it is drawn; drop on a
// joint ● = it bends over both bones. Right column: the selected part (bone, bend, smoothness, detach) and the layer order. Bottom:
// template, auto-attach by names (only when pressed), fit skeleton, detach all, Cancel / Done. Tabs ② Bones & IK and ③ 360 views come next.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { useApp } from "./store";
import { boneLines, fitJoint } from "./boneTool";
import { hitTest } from "./hit";
import { Renderer } from "../render/renderer";
import { affApply, affInv, geomBox, worldAff } from "../core/geom";
import { geomToPaths, mapPaths, parseD, toD } from "../core/paths";
import { subtree } from "../core/doc";
import { addBone, clampRig, ikChain, isIkEnd, mirrorPose, moveRoot, partOf, pinFrom, pinPoint, removeBone, rigOf, setPartSkin, setRig, solveIK2, turnBone, twoAngles, TEMPLATES, VIEW_NAMES, nearestSlot, viewSide, type Bone, type Rig } from "../core/rig";
import GUIDE from "../data/characterGuide.md?raw";
import { attachAtJoint, attachTo, autoAttachByNames, detachAll, detachPart, isAttached, limbPair, moveInOrder, partOrder, setPartOrder } from "../core/charImport";
import type { Id, Scene } from "../core/types";

const S = () => useApp.getState();
type Tab = "attach" | "bones" | "views";
export const useCharEditor = create<{ id: Id | null; tab: Tab; before: Scene | null; file: string; sel: Id | null; fit: boolean; tool: "attach" | "pose" | "addbone" | "fit" | "delete" | "pin"; bone: string | null }>(() => ({ id: null, tab: "attach", before: null, file: "", sel: null, fit: false, tool: "attach", bone: null }));
export const openCharEditor = (id: Id, file = "") => useCharEditor.setState({ id, tab: "attach", before: S().doc.scene, file, sel: null, fit: false, tool: "attach", bone: null });
if (typeof window !== "undefined") (window as unknown as { __t2openCharEditor?: (id: Id) => void }).__t2openCharEditor = (id: Id) => openCharEditor(id);      // the viewport's double-click (Select tool, Character mode)
const close = () => useCharEditor.setState({ id: null, before: null, sel: null, fit: false });

// fitting a template's skeleton to the character's art (set from the editor's Template menu; every part is detached)
export type FitTemplate = (s: Scene, charId: Id, template: string) => Scene;
let fitTemplateFn: FitTemplate | null = null;
export const setFitTemplate = (f: FitTemplate) => { fitTemplateFn = f; };

type Hot = { kind: "bone"; bone: string; name: string } | { kind: "joint"; upper: string; lower: string; name: string };
const COL: Record<string, string> = { R: "#ff7a45", L: "#3d9bff", C: "#ffd23f" };
function segD(px: number, py: number, h: [number, number], t: [number, number]) {
  const vx = t[0] - h[0], vy = t[1] - h[1], L2 = vx * vx + vy * vy || 1e-9, u = Math.max(0, Math.min(1, ((px - h[0]) * vx + (py - h[1]) * vy) / L2));
  return Math.hypot(px - h[0] - vx * u, py - h[1] - vy * u);
}
// the joints of a character: where a bone starts at its parent's tip (elbow, knee, neck...)
function jointsOf(sc: Scene, id: Id) {
  const L = boneLines(sc, id), by = new Map(L.map((q) => [q.id, q])), r = rigOf(sc.nodes[id])!;
  const out: { upper: string; lower: string; at: [number, number]; name: string }[] = [];
  for (const b of r.bones) { if (!b.parent) continue; const c = by.get(b.id), p = by.get(b.parent); if (!c || !p) continue; if (Math.hypot(c.h[0] - p.t[0], c.h[1] - p.t[1]) < 2) out.push({ upper: p.id, lower: c.id, at: c.h, name: `${p.name} + ${c.name}` }); }
  return out;
}
// what is under a world point: a joint (within 9 px) first, else a bone (within 10 px)
function hotAt(sc: Scene, id: Id, x: number, y: number, zoom: number): Hot | null {
  let best: Hot | null = null, bd = 9 / zoom;
  for (const j of jointsOf(sc, id)) { const d = Math.hypot(j.at[0] - x, j.at[1] - y); if (d < bd) { bd = d; best = { kind: "joint", upper: j.upper, lower: j.lower, name: j.name }; } }
  if (best) return best; bd = 10 / zoom;
  for (const L of boneLines(sc, id)) { const d = segD(x, y, L.h, L.t); if (d < bd) { bd = d; best = { kind: "bone", bone: L.id, name: L.name }; } }
  return best;
}
// a part's outline as a small SVG (the slot thumbnails)
function thumbOf(sc: Scene, pid: Id): { vb: string; paths: { d: string; fill: string; stroke: string; w: number }[] } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const paths: { d: string; fill: string; stroke: string; w: number }[] = [];
  for (const q of subtree(sc, pid, [])) {
    const n = sc.nodes[q]; if (!n || n.kind !== "shape" || !n.visible || n.geom.type === "text") continue;
    const W = worldAff(sc, n, false), sp = mapPaths(n.geom.type === "path" ? parseD(n.geom.d) : geomToPaths(n.geom), (x, y) => affApply(W, x, y) as [number, number]);
    for (const p of sp) for (const v of p.nodes) { x0 = Math.min(x0, v.x); y0 = Math.min(y0, v.y); x1 = Math.max(x1, v.x); y1 = Math.max(y1, v.y); }
    const fill = n.fill?.type === "solid" ? n.fill.color : n.fill ? "#9a9aa6" : "none";
    paths.push({ d: toD(sp), fill, stroke: n.stroke?.color ?? "none", w: (n.stroke?.width ?? 0) * Math.hypot(W[0], W[1]) });
  }
  const pad = Math.max(4, (x1 - x0 + y1 - y0) * 0.06);
  return { vb: x1 > x0 ? `${x0 - pad} ${y0 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}` : "0 0 1 1", paths };
}
function charBox(sc: Scene, id: Id) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of subtree(sc, id, [])) { const n = sc.nodes[q]; if (!n || n.kind !== "shape") continue; const b = geomBox(n.geom), W = worldAff(sc, n, false); for (const [a, c] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [x, y] = affApply(W, a, c); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } }
  for (const L of boneLines(sc, id)) for (const p of [L.h, L.t]) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  return x1 > x0 ? { x0, y0, x1, y1 } : { x0: 0, y0: 0, x1: 100, y1: 100 };
}

export function CharacterEditor() {
  const id = useCharEditor((q) => q.id); if (!id) return null;
  return createPortal(<EditorWindow id={id} />, document.body);
}
type Tool = "attach" | "pose" | "addbone" | "fit" | "delete" | "pin";
const TOOLS: [Tool, string, string][] = [["attach", "🖐", "Attach: drag the part slots onto bones / joints; click a part to select it"], ["pose", "🦴", "Test pose: drag a bone to turn it and check the parts follow (not saved)"], ["addbone", "➕", "Add bone: drag from a joint (or anywhere); keep dragging from the new end to chain bones"], ["fit", "✥", "Fit joints: drag a joint or a bone end onto your art (the art stays where it is)"], ["delete", "🗑", "Delete bone: click a bone (its parts go to its parent bone)"]];
// ② Bones & IK: the bones and their helpers only (the art faded behind)
const TOOLS_B: [Tool, string, string][] = [["pose", "✋", "Pose: drag a bone = turn it (FK); drag a ○ handle = the limb reaches (IK); □ = move the body; click a bone = its settings"], ["addbone", "➕", "Add bone: drag from a joint (or anywhere)"], ["pin", "📍", "Pin: click a ○ hand / foot handle = it stays where it is while the body moves (test)"], ["fit", "✥", "Fit joints: drag a joint or a bone end onto your art"]];
const HINT_B: Partial<Record<Tool, string>> = { pose: "Drag a bone = turn it (FK) · drag a ○ = the limb reaches (IK) · drag □ = move the body · click a bone = its settings. Test only: Done / Cancel / another tab put it back.", pin: "Click a ○ hand / foot handle to pin it (red dot), then drag the □ body handle with the Pose tool: pinned hands / feet stay put and the limbs bend.", addbone: "Add bone: drag from a joint (it snaps) to where the new bone ends.", fit: "Fit joints: drag a joint or a bone end onto your art (the art does not move)." };
type Disp = { bones: boolean; ik: boolean; pins: boolean; color: "side" | "one"; one: string; size: number; op: number };
const DISP0: Disp = { bones: true, ik: true, pins: true, color: "side", one: "#ffd23f", size: 1, op: 0.9 };
const HINT: Record<Tool, string> = { attach: "Drag a part from the top onto a bone (it lights up). Drop on a joint ● = the part bends round it. Click a part to select it.", pin: "", pose: "Test pose: drag any bone to turn it - the attached parts follow. ↺ Reset pose (or leaving this tool) puts it back; nothing is saved.", addbone: "Add bone: drag from a joint (it snaps) to where the new bone ends; drag again from its end to chain. Wheel = zoom, Space + drag = pan.", fit: "Fit joints: drag a joint or a bone end onto your art (the art does not move).", delete: "Delete bone: click a bone. Its parts and child bones go to its parent." };
const lsGet = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* */ } };
const BGS = ["#ece6d8", "#ffffff", "#7a7a80", "#1d1d21"];
type PoseSnap = Pick<Rig, "pose" | "fw" | "z" | "root" | "pins">;
function EditorWindow({ id }: { id: Id }) {
  const sc = useApp((s) => s.doc.scene), ed = useCharEditor(), ch = sc.nodes[id], rig = rigOf(ch);
  const stageRef = useRef<HTMLDivElement>(null), glRef = useRef<HTMLDivElement>(null), ovRef = useRef<HTMLCanvasElement>(null), rdRef = useRef<Renderer | null>(null);
  const [hot, setHot] = useState<Hot | null>(null), [drag, setDrag] = useState<{ part: Id; x: number; y: number } | null>(null), [size, setSize] = useState({ w: 800, h: 600 });
  const [zoomK, setZoomK] = useState(1), [pan, setPan] = useState<[number, number]>([0, 0]), [bg, setBg] = useState(() => lsGet("t2.cedBg", BGS[0])), [snap, setSnap] = useState(() => lsGet("t2.cedSnap", "1") === "1");
  const [line, setLine] = useState<[number, number, number, number] | null>(null), [moving, setMoving] = useState(false), [guide, setGuide] = useState(false);
  const snapRef = useRef<PoseSnap | null>(null), motionRef = useRef(0), spaceRef = useRef(false);
  const [disp, setDisp0] = useState<Disp>(() => { try { return { ...DISP0, ...JSON.parse(lsGet("t2.cedDisp", "{}")) }; } catch { return DISP0; } }), setDisp = (d: Partial<Disp>) => { const n = { ...disp, ...d }; setDisp0(n); lsSet("t2.cedDisp", JSON.stringify(n)); };
  const bonesTab = ed.tab === "bones";
  const box = useMemo(() => (ch ? charBox(sc, id) : null), [ch ? id : null, size.w, size.h]);      // eslint-disable-line react-hooks/exhaustive-deps
  const base = useMemo(() => { if (!box) return { cx: 0, cy: 0, zoom: 1 }; const bw = box.x1 - box.x0, bh = box.y1 - box.y0; return { cx: (box.x0 + box.x1) / 2, cy: (box.y0 + box.y1) / 2, zoom: Math.min(size.w / (bw * 1.25), size.h / (bh * 1.15)) }; }, [box, size.w, size.h]);
  const view = { cx: base.cx + pan[0], cy: base.cy + pan[1], zoom: base.zoom * zoomK };
  const toWorld = (cx: number, cy: number): [number, number] => { const r = stageRef.current!.getBoundingClientRect(); return [view.cx + (cx - r.left - r.width / 2) / view.zoom, view.cy + (cy - r.top - r.height / 2) / view.zoom]; };
  const toLocal = (wx: number, wy: number): [number, number] => { const s0 = S().doc.scene; return affApply(affInv(worldAff(s0, s0.nodes[id])), wx, wy) as [number, number]; };
  // only this character is shown in the editor
  const only = useMemo(() => { const nodes = { ...sc.nodes }; for (const r of sc.root) if (r !== id && nodes[r]) nodes[r] = { ...nodes[r], visible: false }; return { ...sc, nodes }; }, [sc, id]);
  const shown = useMemo(() => (bonesTab && only.nodes[id] ? { ...only, nodes: { ...only.nodes, [id]: { ...only.nodes[id], opacity: (only.nodes[id].opacity ?? 1) * 0.3 } } } : only), [only, bonesTab, id]);
  useEffect(() => { const el = stageRef.current!, ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight }); return () => ro.disconnect(); }, []);
  // the editor's own GPU canvas: a fresh one per open, its WebGL context RELEASED on close (browsers keep ~16 contexts and then drop the
  // oldest one - the main canvas - which went blank after the editor had been opened a few times)
  useEffect(() => {
    const c = document.createElement("canvas"); c.className = "ced-gl"; glRef.current!.appendChild(c);
    try { rdRef.current = new Renderer(c); } catch { rdRef.current = null; }
    return () => { rdRef.current?.dispose(); rdRef.current = null; (c.getContext("webgl2") as WebGL2RenderingContext | null)?.getExtension("WEBGL_lose_context")?.loseContext(); c.remove(); };
  }, []);
  useEffect(() => { const k = (e: KeyboardEvent, on: boolean) => { if (e.code === "Space") { spaceRef.current = on; if (on && !(e.target instanceof HTMLInputElement)) e.preventDefault(); } }, d = (e: KeyboardEvent) => k(e, true), u = (e: KeyboardEvent) => k(e, false); window.addEventListener("keydown", d); window.addEventListener("keyup", u); return () => { window.removeEventListener("keydown", d); window.removeEventListener("keyup", u); }; }, []);
  // test pose / test motion: the rig's pose is changed WITHOUT history and always put back (Reset, another tool, Done, Cancel)
  const testSet = (f: (r: Rig) => Partial<Rig>) => { const s0 = S().doc.scene, r = rigOf(s0.nodes[id]); if (!r) return; if (!snapRef.current) snapRef.current = { pose: r.pose, fw: r.fw, z: r.z, root: r.root, pins: r.pins }; S().preview(setRig(s0, id, (q) => ({ ...q, ...f(q) }))); };
  const stopMotion = () => { if (motionRef.current) cancelAnimationFrame(motionRef.current); motionRef.current = 0; setMoving(false); };
  const resetPose = () => { stopMotion(); const p = snapRef.current; snapRef.current = null; if (p) S().preview(setRig(S().doc.scene, id, (q) => ({ ...q, ...p }))); };
  const startMotion = () => {
    if (motionRef.current) { resetPose(); return; } setMoving(true); const t0 = performance.now(), r = rigOf(S().doc.scene.nodes[id])!;
    const amp: Record<string, number> = { upperArm: 35, forearm: 35, thigh: 18, shin: 25, hand: 15, head: 10, neck: 6, spine: 5, tail: 25, wing: 30, ear: 15 };
    const tick = () => { const t = (performance.now() - t0) / 1000, pose: Record<string, number> = {};
      r.bones.forEach((b, i) => { if (!b.parent) return; const a = amp[b.role] ?? 15, sgn = b.side === "L" ? -1 : 1, ph = b.side === "L" ? Math.PI : 0; pose[b.id] = sgn * a * Math.sin(t * 3 + ph + (b.role === "forearm" || b.role === "shin" ? 0.7 : 0) + (b.side === "C" ? i * 0.6 : 0)) + (b.role === "forearm" ? sgn * -20 : b.role === "shin" ? sgn * 15 : 0); });
      testSet(() => ({ pose })); motionRef.current = requestAnimationFrame(tick); };
    tick();
  };
  useEffect(() => () => { if (motionRef.current) cancelAnimationFrame(motionRef.current); }, []);
  const setTool = (t: Tool) => { if (t !== "pose" && !(bonesTab && t === "pin")) resetPose(); setLine(null); useCharEditor.setState({ tool: t, fit: t === "fit" }); };
  const setTab = (t: Tab) => { resetPose(); setLine(null); setHot(null); useCharEditor.setState({ tab: t, tool: t === "bones" ? "pose" : "attach" }); };
  // snapping (Add bone / Fit joints): to the bone ends nearby, else a grid of 10 units
  const ends = (except?: string) => boneLines(S().doc.scene, id).flatMap((L) => (L.id === except ? [] : [{ bone: L.id, at: L.t, tip: true }, { bone: L.id, at: L.h, tip: false }]));
  const snapPt = (wx: number, wy: number, except?: string): { p: [number, number]; end: { bone: string; tip: boolean } | null } => {
    if (!snap) return { p: [wx, wy], end: null };
    let best: { bone: string; at: [number, number]; tip: boolean } | null = null, bd = 12 / view.zoom; for (const e of ends(except)) { const d = Math.hypot(e.at[0] - wx, e.at[1] - wy); if (d < bd) { bd = d; best = e; } }
    if (best) return { p: [best.at[0], best.at[1]], end: { bone: best.bone, tip: best.tip } };
    return { p: [Math.round(wx / 10) * 10, Math.round(wy / 10) * 10], end: null };
  };
  // ② Bones & IK overlay: bones (display settings), joints, IK handles ○ (red dot = pinned), the body handle □, the selected bone white
  const drawBonesTab = (x: CanvasRenderingContext2D, px: number) => {
    const r = rigOf(only.nodes[id]); if (!r) return; const L = boneLines(only, id), byId = new Map(r.bones.map((b) => [b.id, b]));
    if (line) { x.beginPath(); x.moveTo(line[0], line[1]); x.lineTo(line[2], line[3]); x.strokeStyle = "#5fd36f"; x.lineWidth = 5 * px; x.lineCap = "round"; x.stroke(); }
    if (disp.bones) for (const q of L) {
      const on = ed.bone === q.id, hv = hot?.kind === "bone" && hot.bone === q.id, col = disp.color === "one" ? disp.one : COL[q.side] ?? COL.C;
      x.globalAlpha = on || hv ? 1 : disp.op; x.beginPath(); x.moveTo(q.h[0], q.h[1]); x.lineTo(q.t[0], q.t[1]); x.lineCap = "round"; x.strokeStyle = on ? "#ffffff" : col; x.lineWidth = (on || hv ? 8 : 5) * disp.size * px; x.stroke(); x.globalAlpha = 1;
      x.beginPath(); x.arc(q.h[0], q.h[1], 4.5 * disp.size * px, 0, Math.PI * 2); x.fillStyle = "#1c1c24"; x.fill(); x.lineWidth = 2 * px; x.strokeStyle = col; x.stroke();
      if (byId.get(q.id)?.lock) { x.fillStyle = "#9aa3b5"; x.fillRect((q.h[0] + q.t[0]) / 2 - 4 * px, (q.h[1] + q.t[1]) / 2 - 4 * px, 8 * px, 8 * px); }
    }
    for (const q of L) {
      const b = byId.get(q.id); if (!b) continue; const col = COL[q.side] ?? COL.C;
      if (!b.parent) { x.lineWidth = 2.5 * px; x.strokeStyle = "#ffffff"; x.fillStyle = "rgba(255,255,255,0.85)"; x.fillRect(q.h[0] - 7 * px, q.h[1] - 7 * px, 14 * px, 14 * px); x.strokeStyle = "#1c1c24"; x.strokeRect(q.h[0] - 7 * px, q.h[1] - 7 * px, 14 * px, 14 * px); }
      if (disp.ik && isIkEnd(r, b)) { x.beginPath(); x.arc(q.t[0], q.t[1], 9 * px, 0, Math.PI * 2); x.lineWidth = 3 * px; x.strokeStyle = col; x.stroke(); }
      if (disp.pins && r.pins?.[b.id]) { x.beginPath(); x.arc(q.t[0], q.t[1], 4.5 * px, 0, Math.PI * 2); x.fillStyle = "#e03030"; x.fill(); }
    }
  };
  // draw: the art (GPU renderer) + bones / joints / the hot target / tool guides (overlay)
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = 0; const dpr = window.devicePixelRatio || 1, rd = rdRef.current;
      if (rd) { rd.onDirty = () => { if (!raf) raf = requestAnimationFrame(draw); }; rd.render({ ...shown, frame: { ...shown.frame, bg } }, view, size.w, size.h, dpr, undefined, 0); }
      const c = ovRef.current!; c.width = Math.round(size.w * dpr); c.height = Math.round(size.h * dpr); const x = c.getContext("2d")!;
      x.setTransform(dpr * view.zoom, 0, 0, dpr * view.zoom, dpr * (size.w / 2 - view.cx * view.zoom), dpr * (size.h / 2 - view.cy * view.zoom)); const px = 1 / view.zoom;
      if (snap && (ed.tool === "addbone" || ed.tool === "fit")) { const g = 10, x0 = view.cx - size.w / 2 / view.zoom, y0 = view.cy - size.h / 2 / view.zoom, x1 = view.cx + size.w / 2 / view.zoom, y1 = view.cy + size.h / 2 / view.zoom, step = g * Math.max(1, Math.ceil(6 / (g * view.zoom))); x.fillStyle = "rgba(120,120,140,0.35)"; for (let gx = Math.floor(x0 / step) * step; gx < x1; gx += step) for (let gy = Math.floor(y0 / step) * step; gy < y1; gy += step) x.fillRect(gx - px, gy - px, 2 * px, 2 * px); }
      const sel = ed.sel, rr = rigOf(only.nodes[id]), sp = sel ? rr?.parts.find((p) => p.node === sel) : null, selBones = sp ? new Set([sp.bone, ...(sp.skin?.bones ?? [])]) : null;
      if (bonesTab) { drawBonesTab(x, px); return; }
      for (const L of boneLines(only, id)) {
        const on = (hot?.kind === "bone" && hot.bone === L.id) || (hot?.kind === "joint" && (hot.upper === L.id || hot.lower === L.id)), mine = selBones?.has(L.id), del = ed.tool === "delete" && on;
        x.beginPath(); x.moveTo(L.h[0], L.h[1]); x.lineTo(L.t[0], L.t[1]); x.lineCap = "round"; x.strokeStyle = del ? "#ff4d4d" : on ? "#ffffff" : mine ? "#5fd36f" : COL[L.side] ?? COL.C; x.lineWidth = (on ? 9 : mine ? 7 : 5) * px; x.globalAlpha = on || mine ? 1 : 0.9; x.stroke(); x.globalAlpha = 1;
      }
      for (const j of jointsOf(only, id)) { const on = hot?.kind === "joint" && hot.upper === j.upper && hot.lower === j.lower; x.beginPath(); x.arc(j.at[0], j.at[1], (on ? 8 : 5) * px, 0, Math.PI * 2); x.fillStyle = on ? "#ffffff" : "#1c1c24"; x.fill(); x.lineWidth = 2 * px; x.strokeStyle = "#ffd23f"; x.stroke(); }
      if (ed.tool === "fit" || ed.tool === "addbone") for (const L of boneLines(only, id)) for (const p of [L.h, L.t]) { x.beginPath(); x.arc(p[0], p[1], 6 * px, 0, Math.PI * 2); x.strokeStyle = "#5fd36f"; x.lineWidth = 2 * px; x.stroke(); }
      if (line) { x.beginPath(); x.moveTo(line[0], line[1]); x.lineTo(line[2], line[3]); x.strokeStyle = "#5fd36f"; x.lineWidth = 5 * px; x.lineCap = "round"; x.stroke(); }
      if (sel && only.nodes[sel] && ed.tool === "attach") { const tb = thumbBox(only, sel); if (tb) { x.setLineDash([6 * px, 4 * px]); x.strokeStyle = "#4da3ff"; x.lineWidth = 2 * px; x.strokeRect(tb.x0, tb.y0, tb.x1 - tb.x0, tb.y1 - tb.y0); x.setLineDash([]); } }
    };
    draw(); return () => { if (raf) cancelAnimationFrame(raf); };
  }, [only, shown, view.cx, view.cy, view.zoom, size, hot, ed.sel, ed.tool, ed.bone, ed.tab, id, bg, snap, line, disp]);      // eslint-disable-line react-hooks/exhaustive-deps
  // test hook: where a bone's middle / end / a joint is on screen
  useEffect(() => { const w = window as unknown as { __t2ced?: unknown }, scr = (x: number, y: number) => { const r = stageRef.current!.getBoundingClientRect(); return [r.left + r.width / 2 + (x - view.cx) * view.zoom, r.top + r.height / 2 + (y - view.cy) * view.zoom]; };
    w.__t2ced = { bone: (b: string, at = 0.5) => { const L = boneLines(S().doc.scene, id).find((q) => q.id === b); return L ? scr(L.h[0] + (L.t[0] - L.h[0]) * at, L.h[1] + (L.t[1] - L.h[1]) * at) : null; },
      joint: (lower: string) => { const j = jointsOf(S().doc.scene, id).find((q) => q.lower === lower); return j ? scr(j.at[0], j.at[1]) : null; }, world: scr, zoom: () => view.zoom };
    return () => { delete w.__t2ced; }; }, [view.cx, view.cy, view.zoom, id]);      // eslint-disable-line react-hooks/exhaustive-deps
  if (!ch || !rig) { close(); return null; }
  const order = partOrder(sc, id), attached = order.filter((q) => isAttached(sc, id, q)).length;
  const drag2 = (move: (ev: PointerEvent) => void, up?: (ev: PointerEvent) => void) => { const u = (ev: PointerEvent) => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", u); up?.(ev); }; window.addEventListener("pointermove", move); window.addEventListener("pointerup", u); };
  // dragging a slot onto a bone / joint
  const slotDown = (e: React.PointerEvent, part: Id) => {
    if (e.button !== 0) return; e.preventDefault(); if (ed.tool !== "attach") setTool("attach"); const x0 = e.clientX, y0 = e.clientY; let moved = false, target: Hot | null = null;
    drag2((ev) => {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 5) moved = true; if (!moved) return;
      setDrag({ part, x: ev.clientX, y: ev.clientY }); const r = stageRef.current!.getBoundingClientRect();
      target = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom ? hotAt(S().doc.scene, id, ...toWorld(ev.clientX, ev.clientY), view.zoom) : null; setHot(target);
    }, () => {
      setDrag(null); setHot(null);
      useCharEditor.setState({ sel: part }); if (!moved || !target) { if (moved) S().say("Drop the part ON a bone (it lights up) or a joint ●"); return; }
      const s0 = S().doc.scene, nm = s0.nodes[part]?.name;
      if (target.kind === "joint") { S().setScene(attachAtJoint(s0, id, part, target.upper, target.lower), "Attach (bend)"); S().say(`"${nm}" bends over ${target.name} - try 🦴 Test pose or ▶ Test motion`); }
      else { const out = isAttached(s0, id, part) && rigOf(s0.nodes[id])!.parts.find((p) => p.node === part)?.skin ? setPartSkin(s0, id, part, false) : s0; S().setScene(attachTo(out, id, part, target.bone), "Attach"); S().say(`"${nm}" is on ${target.name}`); }
    });
  };
  const nearBone = (wx: number, wy: number) => { let best: { id: string; name: string; h: [number, number]; t: [number, number]; parent: boolean } | null = null, bd = 10 / view.zoom; for (const L of boneLines(S().doc.scene, id)) { const d = segD(wx, wy, L.h, L.t); if (d < bd) { bd = d; best = { id: L.id, name: L.name, h: L.h, t: L.t, parent: !L.root }; } } return best; };
  const stageDown = (e: React.PointerEvent) => {
    // pan: middle button or Space + drag
    if (e.button === 1 || (e.button === 0 && spaceRef.current)) { e.preventDefault(); const x0 = e.clientX, y0 = e.clientY, p0 = pan, z = view.zoom; drag2((ev) => setPan([p0[0] - (ev.clientX - x0) / z, p0[1] - (ev.clientY - y0) / z])); return; }
    if (e.button !== 0) return; const [wx, wy] = toWorld(e.clientX, e.clientY);
    if (bonesTab && (ed.tool === "pose" || ed.tool === "pin")) { bonesDown(wx, wy); return; }
    if (ed.tool === "pose") {
      const b = nearBone(wx, wy); if (!b) return; const r0 = rigOf(S().doc.scene.nodes[id])!, a0 = Math.atan2(wy - b.h[1], wx - b.h[0]), base0 = r0.pose[b.id] ?? 0;
      drag2((ev) => { const [mx, my] = toWorld(ev.clientX, ev.clientY), a1 = Math.atan2(my - b.h[1], mx - b.h[0]); let d = ((a1 - a0) * 180) / Math.PI; d = ((d + 540) % 360) - 180; testSet((q) => ({ pose: { ...q.pose, [b.id]: base0 + d } })); });
      return;
    }
    if (ed.tool === "fit") {
      let best: { bone: string; what: "head" | "tip" } | null = null, bd = 10 / view.zoom;
      for (const L of boneLines(S().doc.scene, id)) for (const [p, what] of [[L.h, "head"], [L.t, "tip"]] as const) { const d = Math.hypot(p[0] - wx, p[1] - wy); if (d < bd) { bd = d; best = { bone: L.id, what }; } }
      if (!best) return; const b = best;
      drag2((ev) => { const s0 = S().doc.scene, [mx, my] = toWorld(ev.clientX, ev.clientY), sp = snapPt(mx, my, b.bone), [lx, ly] = toLocal(sp.p[0], sp.p[1]); S().setScene(fitJoint(s0, id, b.bone, b.what, lx, ly), "Fit skeleton", "fit:" + id + b.bone + b.what); });
      return;
    }
    if (ed.tool === "addbone") {
      const st = snapPt(wx, wy), r0 = rigOf(S().doc.scene.nodes[id])!, rootId = r0.bones.find((q) => !q.parent)?.id ?? null;
      const parent = st.end ? (st.end.tip ? st.end.bone : (r0.bones.find((q) => q.id === st.end!.bone)?.parent ?? st.end.bone)) : rootId;
      let end = st.p; setLine([st.p[0], st.p[1], st.p[0], st.p[1]]);
      drag2((ev) => { const [mx, my] = toWorld(ev.clientX, ev.clientY); end = snapPt(mx, my).p; setLine([st.p[0], st.p[1], end[0], end[1]]); }, () => {
        setLine(null); if (Math.hypot(end[0] - st.p[0], end[1] - st.p[1]) * view.zoom < 8) { S().say("Drag to draw a bone (from a joint, or anywhere)"); return; }
        const s0 = S().doc.scene, r = rigOf(s0.nodes[id])!, [x0, y0] = toLocal(st.p[0], st.p[1]), [x1, y1] = toLocal(end[0], end[1]), nr = addBone(r, parent, x0, y0, x1, y1, viewSide(r.view).a), nb = nr.bones[nr.bones.length - 1];
        S().setScene(setRig(s0, id, () => nr), "Add bone"); S().say(`${nb.name} added (from ${r.bones.find((q) => q.id === parent)?.name ?? "nothing"}) - drag from its end to chain another`);
      });
      return;
    }
    if (ed.tool === "delete") {
      const b = nearBone(wx, wy); if (!b) return; if (!b.parent) { S().say("The root bone can't be deleted (everything hangs from it)"); return; }
      S().setScene(removeBone(S().doc.scene, id, b.id), "Delete bone"); S().say(`${b.name} deleted - its parts went to its parent bone`); setHot(null); return;
    }
    const h = hitTest(only, wx, wy, 2), p = h ? partOf(only, h) : null; useCharEditor.setState({ sel: p && p.parent === id ? p.id : null });
  };
  // ② Bones & IK: what is under the pointer - an IK handle ○ (a tip), the body handle □, a bone
  const bonesHit = (wx: number, wy: number): { kind: "ik" | "root" | "bone"; bone: string; name: string } | null => {
    const r = rigOf(S().doc.scene.nodes[id])!, L = boneLines(S().doc.scene, id), byId = new Map(r.bones.map((b) => [b.id, b])), tol = 11 / view.zoom;
    for (const q of L) { const b = byId.get(q.id); if (b && isIkEnd(r, b) && Math.hypot(q.t[0] - wx, q.t[1] - wy) < tol) return { kind: "ik", bone: q.id, name: q.name }; }
    for (const q of L) if (q.root && Math.hypot(q.h[0] - wx, q.h[1] - wy) < tol) return { kind: "root", bone: q.id, name: "Body (move)" };
    const b = nearBone(wx, wy); return b ? { kind: "bone", bone: b.id, name: b.name } : null;
  };
  const bonesDown = (wx: number, wy: number) => {
    const h = bonesHit(wx, wy), r0 = rigOf(S().doc.scene.nodes[id])!, { a, mirror } = viewSide(r0.view);
    if (ed.tool === "pin") {
      if (!h || h.kind !== "ik") { S().say("Click a ○ hand / foot handle to pin it"); return; }
      const pins = { ...(r0.pins ?? {}) }; if (pins[h.bone]) delete pins[h.bone]; else { const q = pinPoint(r0, h.bone); if (q) pins[h.bone] = q; }
      testSet(() => ({ pins })); S().say(pins[h.bone] ? `${h.name} pinned - drag the □ body handle (Pose tool) to see it stay` : `${h.name} unpinned`); return;
    }
    if (!h) { useCharEditor.setState({ bone: null }); return; }
    useCharEditor.setState({ bone: h.kind === "root" ? (r0.bones.find((b) => !b.parent)?.id ?? null) : h.bone });
    if (mirror && h.kind !== "bone") { S().say("Test IK / body moves in a view facing right (0-180°)"); return; }
    if (h.kind === "ik") {
      const c = ikChain(r0, h.bone); if (!c) return;
      drag2((ev) => { const [x, y] = toLocal(...toWorld(ev.clientX, ev.clientY)); testSet((q) => { const pins = q.pins?.[h.bone] ? { ...q.pins, [h.bone]: pinFrom(q, h.bone, x, y, a) } : q.pins, t = solveIK2({ ...q, pins: undefined }, c[0], c[1], x, y, a); return { pose: t.pose, fw: t.fw, pins }; }); });
      return;
    }
    if (h.kind === "root") {
      const [x0, y0] = toLocal(wx, wy);
      drag2((ev) => { const [x, y] = toLocal(...toWorld(ev.clientX, ev.clientY)), m = moveRoot(r0, x - x0, y - y0, a); testSet(() => ({ root: m.root, pose: m.pose, fw: m.fw, pins: m.pins })); });
      return;
    }
    const b = r0.bones.find((q) => q.id === h.bone); if (b?.lock) { S().say(`${b.name} is locked (untick Lock bone to turn it)`); return; }
    const L = boneLines(S().doc.scene, id).find((q) => q.id === h.bone)!, a0 = Math.atan2(wy - L.h[1], wx - L.h[0]);
    drag2((ev) => { const [mx, my] = toWorld(ev.clientX, ev.clientY); let d = ((Math.atan2(my - L.h[1], mx - L.h[0]) - a0) * 180) / Math.PI; d = ((d + 540) % 360) - 180; const t = clampRig(turnBone(r0, h.bone, mirror ? -d : d, a)); testSet(() => ({ pose: t.pose, fw: t.fw })); });
  };
  const stageMove = (e: React.PointerEvent) => {
    if (drag || e.buttons) return; const [wx, wy] = toWorld(e.clientX, e.clientY);
    if (bonesTab && (ed.tool === "pose" || ed.tool === "pin")) { const q = bonesHit(wx, wy), hh = q ? ({ kind: "bone", bone: q.bone, name: q.kind === "ik" ? q.name + " · IK handle" : q.name } as Hot) : null; if ((hh?.name ?? null) !== (hot?.name ?? null)) setHot(hh); return; }
    const h = ed.tool === "attach" ? hotAt(S().doc.scene, id, wx, wy, view.zoom) : ed.tool === "pose" || ed.tool === "delete" ? (() => { const b = nearBone(wx, wy); return b ? ({ kind: "bone", bone: b.id, name: b.name } as Hot) : null; })() : null;
    if ((h?.name ?? null) !== (hot?.name ?? null)) setHot(h);
  };
  const wheel = (e: React.WheelEvent) => { const [wx, wy] = toWorld(e.clientX, e.clientY), k = Math.max(0.2, Math.min(8, zoomK * Math.exp(-e.deltaY * 0.0015))), z1 = base.zoom * k, r = stageRef.current!.getBoundingClientRect(); setZoomK(k); setPan([wx - (e.clientX - r.left - r.width / 2) / z1 - base.cx, wy - (e.clientY - r.top - r.height / 2) / z1 - base.cy]); };
  const zoomBy = (f: number) => setZoomK(Math.max(0.2, Math.min(8, zoomK * f)));
  const done = () => { resetPose(); close(); };
  const cancel = () => { resetPose(); const b = ed.before; if (b) S().setScene(b, "Cancel character editor"); close(); };
  return <div className="ced-bg" onPointerDown={(e) => e.stopPropagation()}>
    <div className={"ced-win tab-" + ed.tab} data-char={id}>
      <div className="ced-title"><b>🦴 Character Editor</b><span>{ed.file || ch.name} · {TEMPLATES.find((t) => t.id === rig.template)?.label ?? "Your own bones"} · <span className="ced-count">{attached} of {order.length} parts attached</span></span><button className="mini ced-guide-btn" onClick={() => setGuide(true)}>? Naming guide</button><button className="mini ced-x" title="Close (keeps the changes)" onClick={done}>✕</button></div>
      <div className="ced-tabs">{([["attach", "① Attach parts"], ["bones", "② Bones & IK"], ["views", "③ 360 views"]] as [Tab, string][]).map(([t, l]) => <button key={t} data-tab={t} className={"ced-tab" + (ed.tab === t ? " on" : "")} disabled={t === "views"} title={t === "views" ? "Coming in the next session" : ""} onClick={() => setTab(t)}>{l}</button>)}</div>
      <div className="ced-slots"><span className="ced-hd">PARTS</span>{order.map((q) => { const th = thumbOf(sc, q), at = rig.parts.find((p) => p.node === q), bn = (b: string) => rig.bones.find((x) => x.id === b)?.name ?? b, label = at ? (at.skin ? [...new Set([at.bone, ...at.skin.bones])].map(bn).join(" + ") : bn(at.bone)) : null;
        return <div key={q} className={"ced-slot" + (at ? " attached" : "") + (ed.sel === q ? " on" : "") + (drag?.part === q ? " dragging" : "")} data-part={q} title={at ? `On ${label} - drag onto another bone to change` : "Drag onto a bone (or a joint ● to bend)"} onPointerDown={(e) => slotDown(e, q)}>
          <svg viewBox={th.vb} width="58" height="52">{th.paths.map((p, i) => <path key={i} d={p.d} fill={p.fill} stroke={p.stroke} strokeWidth={p.w} fillRule="evenodd" />)}</svg>
          <b>{sc.nodes[q]?.name}</b><i>{label ? "✓ " + label : "drag onto a bone"}</i></div>; })}</div>
      <div className={"ced-stage tool-" + ed.tool} ref={stageRef} style={{ background: bg }} onPointerDown={stageDown} onPointerMove={stageMove} onPointerLeave={() => !drag && setHot(null)} onWheel={wheel} onAuxClick={(e) => e.preventDefault()}>
        <div ref={glRef} className="ced-glbox" /><canvas ref={ovRef} className="ced-ov" />
        <div className="ced-tools" onPointerDown={(e) => e.stopPropagation()}>{(bonesTab ? TOOLS_B : TOOLS).map(([t, ic, tip]) => <button key={t} data-tool={t} className={"ced-tool" + (ed.tool === t ? " on" : "")} title={tip} onClick={() => setTool(t)}>{ic}</button>)}</div>
        <div className="ced-viewbar" onPointerDown={(e) => e.stopPropagation()}>
          <button className="mini ced-zoom-out" onClick={() => zoomBy(1 / 1.25)}>−</button><span className="ced-zoom">{Math.round(view.zoom * 100)}%</span><button className="mini ced-zoom-in" onClick={() => zoomBy(1.25)}>+</button><button className="mini ced-zoom-fit" onClick={() => { setZoomK(1); setPan([0, 0]); }}>⤢ Fit</button>
          <button className={"mini ced-snap" + (snap ? " on" : "")} title="Add bone / Fit joints snap to bone ends and a grid" onClick={() => { setSnap(!snap); lsSet("t2.cedSnap", snap ? "0" : "1"); }}>🧲 Snap</button>
          <span className="dim">Background</span>{BGS.map((c) => <button key={c} className={"ced-swatch" + (bg === c ? " on" : "")} style={{ background: c }} title={c} onClick={() => { setBg(c); lsSet("t2.cedBg", c); }} />)}<input type="color" className="ced-bg-pick" value={bg} onChange={(e) => { setBg(e.target.value); lsSet("t2.cedBg", e.target.value); }} />
        </div>
        {hot ? <div className="ced-tip">{ed.tool === "delete" ? `Delete ${hot.name}` : hot.kind === "joint" ? `${hot.name} · joint: bends over both bones` : hot.name}</div> : null}
        {bonesTab ? null : <div className="ced-testbar" onPointerDown={(e) => e.stopPropagation()}><button className={"mini ced-motion" + (moving ? " on" : "")} title="Plays a short wave / walk so you can check every part follows (not saved)" onClick={startMotion}>{moving ? "⏹ Stop" : "▶ Test motion"}</button><button className="mini ced-reset" onClick={resetPose}>↺ Reset pose</button></div>}
        <div className="ced-hint">{bonesTab ? HINT_B[ed.tool] ?? HINT[ed.tool] : HINT[ed.tool]}</div>
      </div>
      <div className="ced-side">{bonesTab ? <><BonePanel id={id} rig={rig} />
        <div className="ced-sec"><h5>Bone helpers</h5>
          <div className="row wrap"><button className={"mini ced-d-bones" + (disp.bones ? " on" : "")} onClick={() => setDisp({ bones: !disp.bones })}>Show bones</button><button className={"mini ced-d-ik" + (disp.ik ? " on" : "")} onClick={() => setDisp({ ik: !disp.ik })}>IK handles</button><button className={"mini ced-d-pins" + (disp.pins ? " on" : "")} onClick={() => setDisp({ pins: !disp.pins })}>Pins</button></div>
          <div className="row">Colour <button className={"mini" + (disp.color === "side" ? " on" : "")} onClick={() => setDisp({ color: "side" })}>by side</button><button className={"mini ced-d-one" + (disp.color === "one" ? " on" : "")} onClick={() => setDisp({ color: "one" })}>one colour</button><input type="color" value={disp.one} onChange={(e) => setDisp({ color: "one", one: e.target.value })} /></div>
          <label className="prop slider"><span>Size</span><input type="range" className="ced-d-size" min={0.4} max={2.5} step={0.1} value={disp.size} onChange={(e) => setDisp({ size: Number(e.target.value) })} /></label>
          <label className="prop slider"><span>Opacity</span><input type="range" min={0.2} max={1} step={0.05} value={disp.op} onChange={(e) => setDisp({ op: Number(e.target.value) })} /></label></div>
        <div className="ced-sec"><h5>Test pose</h5><div className="row wrap"><button className="mini ced-rest" title="Every bone back to its rest angle, the body back in place, no pins (a test: Done / Cancel restore the pose it had)" onClick={() => { stopMotion(); testSet(() => ({ pose: {}, fw: {}, z: {}, root: undefined, pins: undefined })); }}>↺ Rest pose</button><button className="mini ced-mirror" title="The pose seen in a mirror (left <-> right)" onClick={() => testSet((q) => mirrorPose(q))}>⇋ Mirror pose</button><button className={"mini ced-motion" + (moving ? " on" : "")} onClick={startMotion}>{moving ? "⏹ Stop" : "▶ Test motion"}</button></div><p className="dim">Poses here are only a test: another tab, Done or Cancel put the character back as it was.</p></div>
      </> : <><PartPanel id={id} rig={rig} /><OrderPanel id={id} rig={rig} /></>}</div>
      <div className="ced-foot">
        <label>Template <select className="ced-template" value={rig.template ?? "custom"} onChange={(e) => { if (!fitTemplateFn) return; resetPose(); S().setScene(fitTemplateFn(S().doc.scene, id, e.target.value), "Template " + e.target.value); S().say("New skeleton fitted to the art - every part is detached: drag them onto the bones again"); }}>{TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
        {bonesTab ? null : <>
        <button className="ced-auto" title="Attach every part whose name says where it goes (head, arm_l, hand_r, leg_l, foot_r, tail...)" onClick={() => { resetPose(); const r = autoAttachByNames(S().doc.scene, id); S().setScene(r.scene, "Auto-attach by names"); S().say(r.done.length ? `${r.done.length} parts attached by their names` : "No part names matched a bone (see ? Naming guide)"); }}>Auto-attach by names</button>
        <button className={"ced-fit" + (ed.tool === "fit" ? " on" : "")} title="Drag joints onto your art (the art does not move)" onClick={() => setTool(ed.tool === "fit" ? "attach" : "fit")}>Fit skeleton (move joints)</button>
        <button className="ced-detach-all" onClick={() => { resetPose(); S().setScene(detachAll(S().doc.scene, id), "Detach all"); }}>Detach all</button></>}
        <span className="ced-r"><button className="ced-cancel" onClick={cancel}>Cancel</button><button className="ced-done on" onClick={done}>Done</button></span>
      </div>
    </div>
    {drag ? (() => { const th = thumbOf(sc, drag.part); return <div className="ced-ghost" style={{ left: drag.x - 30, top: drag.y - 30 }}><svg viewBox={th.vb} width="58" height="52">{th.paths.map((p, i) => <path key={i} d={p.d} fill={p.fill} stroke={p.stroke} strokeWidth={p.w} />)}</svg><b>{sc.nodes[drag.part]?.name}</b></div>; })() : null}
    {guide ? <GuideBox onClose={() => setGuide(false)} /> : null}
  </div>;
}
// the SVG naming guide (src/data/characterGuide.md; the same text as TOONER2_CHARACTER_SVG_GUIDE.md at the repo root)
function inline(t: string): React.ReactNode[] { return t.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((q, i) => (q.startsWith("`") ? <code key={i}>{q.slice(1, -1)}</code> : q.startsWith("**") ? <b key={i}>{q.slice(2, -2)}</b> : q)); }
function GuideBox({ onClose }: { onClose: () => void }) {
  const out: React.ReactNode[] = []; const lines = GUIDE.split("\n"); let i = 0;
  while (i < lines.length) {
    const L = lines[i];
    if (L.startsWith("|")) { const rows: string[][] = []; while (i < lines.length && lines[i].startsWith("|")) { const c = lines[i].split("|").slice(1, -1).map((q) => q.trim()); if (!c.every((q) => /^-+$/.test(q))) rows.push(c); i++; } out.push(<table key={i}><tbody>{rows.map((r, k) => <tr key={k}>{r.map((c, j) => (k === 0 ? <th key={j}>{inline(c)}</th> : <td key={j}>{inline(c)}</td>))}</tr>)}</tbody></table>); continue; }
    if (L.startsWith("# ")) out.push(<h3 key={i}>{inline(L.slice(2))}</h3>); else if (L.startsWith("## ")) out.push(<h4 key={i}>{inline(L.slice(3))}</h4>);
    else if (/^(-|\d+\.) /.test(L)) { let t = L.replace(/^(-|\d+\.) /, ""); while (i + 1 < lines.length && /^ {2,}\S/.test(lines[i + 1])) t += " " + lines[++i].trim(); out.push(<p key={i} className="li">{/^\d/.test(L) ? L.split(" ")[0] + " " : "• "}{inline(t)}</p>); }
    else if (L.trim()) out.push(<p key={i}>{inline(L)}</p>);
    i++;
  }
  return <div className="ced-guide-bg" onClick={onClose}><div className="ced-guide" onClick={(e) => e.stopPropagation()}><button className="mini ced-guide-x" onClick={onClose}>✕</button>{out}</div></div>;
}
const thumbBox = (sc: Scene, pid: Id) => { const t = thumbOf(sc, pid); if (t.vb === "0 0 1 1") return null; const [x, y, w, h] = t.vb.split(" ").map(Number); return { x0: x, y0: y, x1: x + w, y1: y + h }; };

// ② Bones & IK: the selected bone's settings (saved with the character): name, FK / IK, the IK chain, bend direction, limits, lock, remove
const setBone = (id: Id, bone: string, patch: Partial<Bone>, label: string, key?: string) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, bones: r.bones.map((b) => (b.id === bone ? { ...b, ...patch } : b)) })), label, key ?? null);
function BonePanel({ id, rig }: { id: Id; rig: Rig }) {
  const bid = useCharEditor((q) => q.bone), b = bid ? rig.bones.find((q) => q.id === bid) : null, [nm, setNm] = useState(b?.name ?? "");
  useEffect(() => setNm(b?.name ?? ""), [bid, b?.name]);
  if (!b) return <div className="ced-sec"><h5>Selected bone</h5><p className="dim">Click a bone (Pose tool ✋) to see its settings.</p></div>;
  const name = (q: string) => rig.bones.find((x) => x.id === q)?.name ?? q, chain = ikChain(rig, b.id), ik = isIkEnd(rig, b), lower = chain ? rig.bones.find((q) => q.id === chain[1]) : null;
  const lim = b.min !== undefined || b.max !== undefined, two = twoAngles(rig) && !!b.parent, fwLim = b.fwMin !== undefined || b.fwMax !== undefined;
  const num = (v: string, d: number) => (Number.isFinite(Number(v)) && v.trim() !== "" ? Number(v) : d);
  return <div className="ced-sec ced-bone" data-bone={b.id}><h5>Selected bone</h5>
    <input className="ced-bone-name" value={nm} onChange={(e) => setNm(e.target.value)} onBlur={() => nm.trim() && nm !== b.name && setBone(id, b.id, { name: nm.trim() }, "Rename bone")} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
    {chain ? <>
      <div className="row">Mode <button className={"mini ced-fk" + (!ik ? " on" : "")} onClick={() => setBone(id, b.id, { ik: false }, "FK")}>FK</button><button className={"mini ced-ik" + (ik ? " on" : "")} onClick={() => setBone(id, b.id, { ik: true }, "IK")}>IK</button></div>
      {ik ? <>
        <div className="row dim ced-chain">IK chain: {name(chain[0])} → {name(chain[1])} → {b.name}</div>
        <div className="row">Bend <button className={"mini ced-bend-cw" + (lower?.bend === 1 ? " on" : "")} title="The middle joint bends this way" onClick={() => setBone(id, chain[1], { bend: 1 }, "Bend direction")}>↻</button><button className={"mini ced-bend-ccw" + (lower?.bend === -1 ? " on" : "")} onClick={() => setBone(id, chain[1], { bend: -1 }, "Bend direction")}>↺</button><button className={"mini" + (!lower?.bend ? " on" : "")} title="Keeps the way it bends now" onClick={() => setBone(id, chain[1], { bend: undefined }, "Bend direction")}>auto</button></div>
      </> : <p className="dim">FK: turn each bone by itself. IK: drag the ○ at its end and {name(chain[0])} + {name(chain[1])} follow.</p>}
    </> : <p className="dim">No IK here (IK needs two bones above this one).</p>}
    <label className="ced-check"><input type="checkbox" className="ced-lim" checked={lim} onChange={(e) => setBone(id, b.id, e.target.checked ? { min: b.min ?? -90, max: b.max ?? 90 } : { min: undefined, max: undefined }, "Limits")} /> Limit the turn</label>
    {lim ? <div className="row">min <input className="ced-min num" defaultValue={b.min ?? -90} key={"mn" + b.id + b.min} onBlur={(e) => setBone(id, b.id, { min: num(e.target.value, -90) }, "Limits")} />° max <input className="ced-max num" defaultValue={b.max ?? 90} key={"mx" + b.id + b.max} onBlur={(e) => setBone(id, b.id, { max: num(e.target.value, 90) }, "Limits")} />°</div> : null}
    {two ? <><label className="ced-check"><input type="checkbox" checked={fwLim} onChange={(e) => setBone(id, b.id, e.target.checked ? { fwMin: b.fwMin ?? -90, fwMax: b.fwMax ?? 90 } : { fwMin: undefined, fwMax: undefined }, "Limits")} /> Limit the forward / back swing</label>
      {fwLim ? <div className="row">back <input className="num" defaultValue={b.fwMin ?? -90} key={"fn" + b.id + b.fwMin} onBlur={(e) => setBone(id, b.id, { fwMin: num(e.target.value, -90) }, "Limits")} />° fwd <input className="num" defaultValue={b.fwMax ?? 90} key={"fx" + b.id + b.fwMax} onBlur={(e) => setBone(id, b.id, { fwMax: num(e.target.value, 90) }, "Limits")} />°</div> : null}</> : null}
    <label className="ced-check"><input type="checkbox" className="ced-lock" checked={!!b.lock} onChange={(e) => setBone(id, b.id, { lock: e.target.checked || undefined }, e.target.checked ? "Lock bone" : "Unlock bone")} /> Lock bone (it does not turn)</label>
    <button className="mini ced-remove-bone" disabled={!b.parent} title={b.parent ? "Its parts and child bones go to its parent" : "The root bone can't be removed"} onClick={() => { S().setScene(removeBone(S().doc.scene, id, b.id), "Delete bone"); useCharEditor.setState({ bone: null }); }}>Remove bone</button>
  </div>;
}
// the selected part: its bone, bending, detach
function PartPanel({ id, rig }: { id: Id; rig: Rig }) {
  const sc = useApp((s) => s.doc.scene), sel = useCharEditor((q) => q.sel), n = sel ? sc.nodes[sel] : null;
  if (!sel || !n || n.parent !== id) return <div className="ced-sec"><h5>Selected part</h5><p className="dim">Click a part (a slot or on the art) to see its settings.</p></div>;
  const pr = rig.parts.find((q) => q.node === sel), name = (b: string) => rig.bones.find((q) => q.id === b)?.name ?? b;
  const bones = pr?.skin ? [...new Set([pr.bone, ...pr.skin.bones])] : [], soft = pr?.skin?.soft ?? 0.5;
  const bend = (on: boolean, sft = soft, bl?: string[]) => S().setScene(setPartSkin(S().doc.scene, id, sel, on, sft, bl ?? (pr?.skin ? pr.skin.bones : limbPair(rig, pr!.bone) ?? undefined)), on ? "Bend with joints" : "Rigid part", on && pr?.skin ? "bend:" + sel : null);
  return <div className="ced-sec ced-part" data-part={sel}><h5>Selected part</h5><b className="ced-part-name">{n.name}</b>
    {!pr ? <p className="dim ced-free">Not attached: drag its slot onto a bone.</p> : <>
      <label className="prop"><span>Bone</span><select className="ced-bone" value={pr.bone} onChange={(e) => S().setScene(attachTo(S().doc.scene, id, sel, e.target.value), "Attach")}>{rig.bones.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      <label className="ced-check"><input type="checkbox" className="ced-bend" checked={!!pr.skin} onChange={(e) => bend(e.target.checked)} /> Bend with joints</label>
      {pr.skin ? <>
        <label className="prop slider"><span>Smoothness</span><input type="range" className="ced-soft" min={0} max={1} step={0.05} value={soft} onChange={(e) => bend(true, Number(e.target.value))} /><b>{soft.toFixed(2)}</b></label>
        <div className="row wrap">{bones.map((b) => <button key={b} className="mini ced-bbone" disabled={b === pr.bone} title={b === pr.bone ? "Its own bone" : "Remove"} onClick={() => bend(true, soft, bones.filter((q) => q !== b))}>{name(b)}{b === pr.bone ? "" : " ×"}</button>)}
          <select className="mini ced-add-bone" value="" onChange={(e) => e.target.value && bend(true, soft, [...bones, e.target.value])}><option value="">+ bone</option>{rig.bones.filter((b) => !bones.includes(b.id)).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
      </> : null}
      <button className="mini ced-detach" onClick={() => S().setScene(detachPart(S().doc.scene, id, sel), "Detach")}>Detach</button>
    </>}
  </div>;
}
// layer order of the parts for the current view (back at the top); pointer drag, Ctrl+click several
function OrderPanel({ id, rig }: { id: Id; rig: Rig }) {
  const sc = useApp((s) => s.doc.scene), order = partOrder(sc, id), [pick, setPick] = useState<Id[]>([]), [over, setOver] = useState<Id | "end" | null>(null);
  const write = (ids: Id[], all = false) => S().setScene(setPartOrder(S().doc.scene, id, ids, all), all ? "Layer order: all views" : "Layer order");
  const down = (e: React.PointerEvent, q: Id) => {
    if (e.button !== 0) return; const y0 = e.clientY, multi = e.ctrlKey || e.metaKey, mv = pick.includes(q) && !multi ? pick : [q]; let moved = false, tgt: Id | "end" | null = null;
    const at = (ev: PointerEvent): Id | "end" | null => { const el = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest("[data-order]") as HTMLElement | null; return el ? (el.dataset.order as Id | "end") : null; };
    const move = (ev: PointerEvent) => { if (Math.abs(ev.clientY - y0) > 4) moved = true; if (moved) { tgt = at(ev); setOver(tgt); } };
    const up = () => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); setOver(null);
      if (!moved) { if (multi) setPick(pick.includes(q) ? pick.filter((x) => x !== q) : [...pick, q]); else { setPick([q]); useCharEditor.setState({ sel: q }); } return; }
      if (!tgt || mv.includes(tgt as Id)) return; const next = moveInOrder(partOrder(S().doc.scene, id), mv, tgt === "end" ? null : tgt); if (next.join() !== order.join()) write(next);
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  return <div className="ced-sec"><h5>Layer order ({VIEW_NAMES[nearestSlot(viewSide(rig.view).a)]} view)</h5>
    <div className="ced-order">{order.map((q) => <div key={q} data-order={q} className={"ced-order-row" + (pick.includes(q) ? " on" : "") + (over === q ? " over" : "")} onPointerDown={(e) => down(e, q)}>≡ {sc.nodes[q]?.name}</div>)}
      <div data-order="end" className={"ced-order-end" + (over === "end" ? " over" : "")}>(drop here = in front)</div></div>
    <button className="mini ced-order-all" onClick={() => write(order, true)}>Copy to all views</button>
    <p className="dim">Top = at the back. Drag a row onto another to put it behind that one; Ctrl+click several to move them together.</p>
  </div>;
}
