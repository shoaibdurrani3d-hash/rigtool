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
import { partOf, rigOf, setPartSkin, TEMPLATES, VIEW_NAMES, nearestSlot, viewSide, type Rig } from "../core/rig";
import { attachAtJoint, attachTo, autoAttachByNames, detachAll, detachPart, isAttached, limbPair, moveInOrder, partOrder, setPartOrder } from "../core/charImport";
import type { Id, Scene } from "../core/types";

const S = () => useApp.getState();
type Tab = "attach" | "bones" | "views";
export const useCharEditor = create<{ id: Id | null; tab: Tab; before: Scene | null; file: string; sel: Id | null; fit: boolean }>(() => ({ id: null, tab: "attach", before: null, file: "", sel: null, fit: false }));
export const openCharEditor = (id: Id, file = "") => useCharEditor.setState({ id, tab: "attach", before: S().doc.scene, file, sel: null, fit: false });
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
function EditorWindow({ id }: { id: Id }) {
  const sc = useApp((s) => s.doc.scene), ed = useCharEditor(), ch = sc.nodes[id], rig = rigOf(ch);
  const stageRef = useRef<HTMLDivElement>(null), glRef = useRef<HTMLCanvasElement>(null), ovRef = useRef<HTMLCanvasElement>(null), rdRef = useRef<Renderer | null>(null);
  const [hot, setHot] = useState<Hot | null>(null), [drag, setDrag] = useState<{ part: Id; x: number; y: number } | null>(null), [size, setSize] = useState({ w: 800, h: 600 });
  const box = useMemo(() => (ch ? charBox(sc, id) : null), [ch ? id : null, size.w, size.h]);      // eslint-disable-line react-hooks/exhaustive-deps
  const view = useMemo(() => { if (!box) return { cx: 0, cy: 0, zoom: 1 }; const bw = box.x1 - box.x0, bh = box.y1 - box.y0; return { cx: (box.x0 + box.x1) / 2, cy: (box.y0 + box.y1) / 2, zoom: Math.min(size.w / (bw * 1.25), size.h / (bh * 1.15)) }; }, [box, size.w, size.h]);
  const toWorld = (cx: number, cy: number): [number, number] => { const r = stageRef.current!.getBoundingClientRect(); return [view.cx + (cx - r.left - r.width / 2) / view.zoom, view.cy + (cy - r.top - r.height / 2) / view.zoom]; };
  // only this character is shown in the editor
  const only = useMemo(() => { const nodes = { ...sc.nodes }; for (const r of sc.root) if (r !== id && nodes[r]) nodes[r] = { ...nodes[r], visible: false }; return { ...sc, nodes }; }, [sc, id]);
  useEffect(() => { const el = stageRef.current!, ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight }); return () => ro.disconnect(); }, []);
  useEffect(() => { try { rdRef.current = new Renderer(glRef.current!); } catch { rdRef.current = null; } return () => { rdRef.current?.dispose(); rdRef.current = null; }; }, []);
  // draw: the art (GPU renderer) + bones / joints / the hot target (overlay)
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = 0; const dpr = window.devicePixelRatio || 1, rd = rdRef.current;
      if (rd) { rd.onDirty = () => { if (!raf) raf = requestAnimationFrame(draw); }; rd.render(only, view, size.w, size.h, dpr, undefined, 0); }
      const c = ovRef.current!; c.width = Math.round(size.w * dpr); c.height = Math.round(size.h * dpr); const x = c.getContext("2d")!;
      x.setTransform(dpr * view.zoom, 0, 0, dpr * view.zoom, dpr * (size.w / 2 - view.cx * view.zoom), dpr * (size.h / 2 - view.cy * view.zoom)); const px = 1 / view.zoom;
      const sel = ed.sel, rr = rigOf(only.nodes[id]), sp = sel ? rr?.parts.find((p) => p.node === sel) : null, selBones = sp ? new Set([sp.bone, ...(sp.skin?.bones ?? [])]) : null;
      for (const L of boneLines(only, id)) {
        const on = (hot?.kind === "bone" && hot.bone === L.id) || (hot?.kind === "joint" && (hot.upper === L.id || hot.lower === L.id)), mine = selBones?.has(L.id);
        x.beginPath(); x.moveTo(L.h[0], L.h[1]); x.lineTo(L.t[0], L.t[1]); x.lineCap = "round"; x.strokeStyle = on ? "#ffffff" : mine ? "#5fd36f" : COL[L.side] ?? COL.C; x.lineWidth = (on ? 9 : mine ? 7 : 5) * px; x.globalAlpha = on || mine ? 1 : 0.9; x.stroke(); x.globalAlpha = 1;
      }
      for (const j of jointsOf(only, id)) { const on = hot?.kind === "joint" && hot.upper === j.upper && hot.lower === j.lower; x.beginPath(); x.arc(j.at[0], j.at[1], (on ? 8 : 5) * px, 0, Math.PI * 2); x.fillStyle = on ? "#ffffff" : "#1c1c24"; x.fill(); x.lineWidth = 2 * px; x.strokeStyle = "#ffd23f"; x.stroke(); }
      if (ed.fit) for (const L of boneLines(only, id)) for (const p of [L.h, L.t]) { x.beginPath(); x.arc(p[0], p[1], 6 * px, 0, Math.PI * 2); x.strokeStyle = "#5fd36f"; x.lineWidth = 2 * px; x.stroke(); }
      if (sel && only.nodes[sel]) { const tb = thumbBox(only, sel); if (tb) { x.setLineDash([6 * px, 4 * px]); x.strokeStyle = "#4da3ff"; x.lineWidth = 2 * px; x.strokeRect(tb.x0, tb.y0, tb.x1 - tb.x0, tb.y1 - tb.y0); x.setLineDash([]); } }
    };
    draw(); return () => { if (raf) cancelAnimationFrame(raf); };
  }, [only, view, size, hot, ed.sel, ed.fit, id]);
  // test hook: where a bone's middle / a joint is on screen
  useEffect(() => { const w = window as unknown as { __t2ced?: unknown }; w.__t2ced = { bone: (b: string) => { const L = boneLines(S().doc.scene, id).find((q) => q.id === b); if (!L) return null; const r = stageRef.current!.getBoundingClientRect(), x = (L.h[0] + L.t[0]) / 2, y = (L.h[1] + L.t[1]) / 2; return [r.left + r.width / 2 + (x - view.cx) * view.zoom, r.top + r.height / 2 + (y - view.cy) * view.zoom]; },
    joint: (lower: string) => { const j = jointsOf(S().doc.scene, id).find((q) => q.lower === lower); if (!j) return null; const r = stageRef.current!.getBoundingClientRect(); return [r.left + r.width / 2 + (j.at[0] - view.cx) * view.zoom, r.top + r.height / 2 + (j.at[1] - view.cy) * view.zoom]; } }; return () => { delete w.__t2ced; }; }, [view, id]);
  if (!ch || !rig) { close(); return null; }
  const order = partOrder(sc, id), attached = order.filter((q) => isAttached(sc, id, q)).length;
  // dragging a slot onto a bone / joint
  const slotDown = (e: React.PointerEvent, part: Id) => {
    if (e.button !== 0) return; e.preventDefault(); const x0 = e.clientX, y0 = e.clientY; let moved = false, target: Hot | null = null;
    const move = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 5) moved = true; if (!moved) return;
      setDrag({ part, x: ev.clientX, y: ev.clientY }); const r = stageRef.current!.getBoundingClientRect();
      target = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom ? hotAt(S().doc.scene, id, ...toWorld(ev.clientX, ev.clientY), view.zoom) : null; setHot(target);
    };
    const up = () => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); setDrag(null); setHot(null);
      useCharEditor.setState({ sel: part }); if (!moved || !target) { if (moved) S().say("Drop the part ON a bone (it lights up) or a joint ●"); return; }
      const s0 = S().doc.scene, nm = s0.nodes[part]?.name;
      if (target.kind === "joint") { S().setScene(attachAtJoint(s0, id, part, target.upper, target.lower), "Attach (bend)"); S().say(`"${nm}" bends over ${target.name}`); }
      else { const out = isAttached(s0, id, part) && rigOf(s0.nodes[id])!.parts.find((p) => p.node === part)?.skin ? setPartSkin(s0, id, part, false) : s0; S().setScene(attachTo(out, id, part, target.bone), "Attach"); S().say(`"${nm}" is on ${target.name}`); }
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  // the stage: click a part = select it; Fit skeleton: drag a joint / bone end (the art stays)
  const stageDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return; const [wx, wy] = toWorld(e.clientX, e.clientY);
    if (ed.fit) {
      let best: { bone: string; what: "head" | "tip" } | null = null, bd = 10 / view.zoom;
      for (const L of boneLines(S().doc.scene, id)) for (const [p, what] of [[L.h, "head"], [L.t, "tip"]] as const) { const d = Math.hypot(p[0] - wx, p[1] - wy); if (d < bd) { bd = d; best = { bone: L.id, what }; } }
      if (!best) return; const b = best;
      const move = (ev: PointerEvent) => { const s0 = S().doc.scene, [mx, my] = toWorld(ev.clientX, ev.clientY), [lx, ly] = affApply(affInv(worldAff(s0, s0.nodes[id])), mx, my); S().setScene(fitJoint(s0, id, b.bone, b.what, lx, ly), "Fit skeleton", "fit:" + id + b.bone + b.what); };
      const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
      window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); return;
    }
    const h = hitTest(only, wx, wy, 2), p = h ? partOf(only, h) : null; useCharEditor.setState({ sel: p && p.parent === id ? p.id : null });
  };
  const stageMove = (e: React.PointerEvent) => { if (drag || e.buttons) return; const h = hotAt(S().doc.scene, id, ...toWorld(e.clientX, e.clientY), view.zoom); if ((h?.name ?? null) !== (hot?.name ?? null)) setHot(h); };
  const cancel = () => { const b = ed.before; if (b) S().setScene(b, "Cancel character editor"); close(); };
  return <div className="ced-bg" onPointerDown={(e) => e.stopPropagation()}>
    <div className="ced-win" data-char={id}>
      <div className="ced-title"><b>🦴 Character Editor</b><span>{ed.file || ch.name} · {TEMPLATES.find((t) => t.id === rig.template)?.label ?? "Your own bones"} · <span className="ced-count">{attached} of {order.length} parts attached</span></span><button className="mini ced-x" title="Close (keeps the changes)" onClick={close}>✕</button></div>
      <div className="ced-tabs">{([["attach", "① Attach parts"], ["bones", "② Bones & IK"], ["views", "③ 360 views"]] as [Tab, string][]).map(([t, l]) => <button key={t} data-tab={t} className={"ced-tab" + (ed.tab === t ? " on" : "")} disabled={t !== "attach"} title={t === "attach" ? "" : "Coming in the next sessions"} onClick={() => useCharEditor.setState({ tab: t })}>{l}</button>)}</div>
      <div className="ced-slots"><span className="ced-hd">PARTS</span>{order.map((q) => { const th = thumbOf(sc, q), at = rig.parts.find((p) => p.node === q), bn = (b: string) => rig.bones.find((x) => x.id === b)?.name ?? b, label = at ? (at.skin ? [...new Set([at.bone, ...at.skin.bones])].map(bn).join(" + ") : bn(at.bone)) : null;
        return <div key={q} className={"ced-slot" + (at ? " attached" : "") + (ed.sel === q ? " on" : "") + (drag?.part === q ? " dragging" : "")} data-part={q} title={at ? `On ${label} - drag onto another bone to change` : "Drag onto a bone (or a joint ● to bend)"} onPointerDown={(e) => slotDown(e, q)}>
          <svg viewBox={th.vb} width="58" height="52">{th.paths.map((p, i) => <path key={i} d={p.d} fill={p.fill} stroke={p.stroke} strokeWidth={p.w} fillRule="evenodd" />)}</svg>
          <b>{sc.nodes[q]?.name}</b><i>{label ? "✓ " + label : "drag onto a bone"}</i></div>; })}</div>
      <div className="ced-stage" ref={stageRef} onPointerDown={stageDown} onPointerMove={stageMove} onPointerLeave={() => !drag && setHot(null)}>
        <canvas ref={glRef} className="ced-gl" /><canvas ref={ovRef} className="ced-ov" />
        {hot ? <div className="ced-tip">{hot.kind === "joint" ? `${hot.name} · joint: bends over both bones` : hot.name}</div> : null}
        <div className="ced-hint">{ed.fit ? "Fit skeleton: drag a joint or a bone end onto your art (the art stays where it is). Press Fit skeleton again when done." : "Drag a part from the top onto a bone (it lights up). Drop on a joint ● = the part bends round it. Click a part to select it."}</div>
      </div>
      <div className="ced-side"><PartPanel id={id} rig={rig} /><OrderPanel id={id} rig={rig} /></div>
      <div className="ced-foot">
        <label>Template <select className="ced-template" value={rig.template ?? "custom"} onChange={(e) => { if (!fitTemplateFn) return; S().setScene(fitTemplateFn(S().doc.scene, id, e.target.value), "Template " + e.target.value); S().say("New skeleton fitted to the art - every part is detached: drag them onto the bones again"); }}>{TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
        <button className="ced-auto" title="Attach every part whose name says where it goes (head, arm_l, hand_r, leg_l, foot_r, tail...)" onClick={() => { const r = autoAttachByNames(S().doc.scene, id); S().setScene(r.scene, "Auto-attach by names"); S().say(r.done.length ? `${r.done.length} parts attached by their names` : "No part names matched a bone (name them head, torso, arm_l, hand_r, leg_l, foot_r...)"); }}>Auto-attach by names</button>
        <button className={"ced-fit" + (ed.fit ? " on" : "")} title="Drag joints onto your art (the art does not move)" onClick={() => useCharEditor.setState({ fit: !ed.fit })}>Fit skeleton (move joints)</button>
        <button className="ced-detach-all" onClick={() => S().setScene(detachAll(S().doc.scene, id), "Detach all")}>Detach all</button>
        <span className="ced-r"><button className="ced-cancel" onClick={cancel}>Cancel</button><button className="ced-done on" onClick={close}>Done</button></span>
      </div>
    </div>
    {drag ? (() => { const th = thumbOf(sc, drag.part); return <div className="ced-ghost" style={{ left: drag.x - 30, top: drag.y - 30 }}><svg viewBox={th.vb} width="58" height="52">{th.paths.map((p, i) => <path key={i} d={p.d} fill={p.fill} stroke={p.stroke} strokeWidth={p.w} />)}</svg><b>{sc.nodes[drag.part]?.name}</b></div>; })() : null}
  </div>;
}
const thumbBox = (sc: Scene, pid: Id) => { const t = thumbOf(sc, pid); if (t.vb === "0 0 1 1") return null; const [x, y, w, h] = t.vb.split(" ").map(Number); return { x0: x, y0: y, x1: x + w, y1: y + h }; };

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
