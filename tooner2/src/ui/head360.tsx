// F2 (face mockup sheet F2): the 🔄 360 Head Creator window (Cartoon Animator's 360 Head Creator) + its canvas tool.
// Pad = the angle points (Quick / 9 / 25 / Full 360): click a point = the head turns there and edits go into that point; ▶ Preview =
// drag in the pad to try the turn (nothing is stored). Transform tab: the picked layer's move / turn / width / height / hide at the point
// (or drag it on the canvas with the 🔄 tool: drag = move, Shift = turn, Alt = size). Layer order: drag rows in the 🗂 Layer Manager while
// a point is picked. Tools: Copy / Paste, Mirror (this point / a whole side), Average, Reset, Clear, Onion (the front faint, dashed),
// ◆ Key the head turn. ⚡ Quick Head Turn Setup: max angle per direction + Auto Masking + Auto Layering, live while you drag, Apply / Cancel.
import { create } from "zustand";
import { useEffect, useRef, useState } from "react";
import type { Id, Scene } from "../core/types";
import { useApp } from "./store";
import { wm } from "./editorWindows";
import { affApply, affInv, geomBox, pathOf, worldAff, type Aff } from "../core/geom";
import { applyRigs, charOf, rigOf } from "../core/rig";
import { headLayers, type HeadLayer } from "../core/headLayers";
import { gridValue, padPoints, padRange, padXs, padYs, pkey, pparse, QUICK_DEFAULT, type HLayout, type HPoint, type QuickSet } from "../core/head360";
import { averagePoint, clearPoint, copyPoint, discard360, ensure360, h360Of, keyHeadTurn, mirrorPoint, mirrorSide, pastePoint, quickSetup, resetXf, setHeadTurn, setLayout, setPointOrder, setPoints, setXf } from "../core/head360Edit";
import type { ToolHandler } from "./tools";

interface H3UI { pt: string | null; tab: "xf" | "order"; clip: HPoint | null; onion: boolean; quick: QuickSet | null; qbase: Scene | null; set: (p: Partial<H3UI>) => void }
export const useH360 = create<H3UI>((set) => ({ pt: null, tab: "xf", clip: null, onion: true, quick: null, qbase: null, set: (p) => set(p) }));
const S = () => useApp.getState(), U = () => useH360.getState();
const FRONT = pkey(0, 0);
export const charNow = (sc: Scene): Id | null => charOf(sc, S().selection[0])?.id ?? null;
export const ptName = (k: string) => { const [x, y] = pparse(k); const lr = x === 0 ? "" : Math.abs(x) === 2 ? "Back" : (x > 0 ? "Right" : "Left") + (Math.abs(x) === 1.5 ? " back ¾" : Math.abs(x) === 0.5 ? " ½" : ""), ud = y === 0 ? "" : (y > 0 ? "Up" : "Down") + (Math.abs(y) === 0.5 ? " ½" : ""); return [lr, ud].filter(Boolean).join(" · ") || "Front"; };
// the head turns to a point (the canvas shows it; edits go there)
function pick(charId: Id, k: string) { const [x, y] = pparse(k); U().set({ pt: k }); S().setScene(setHeadTurn(S().doc.scene, charId, x, y), "Head turn: " + ptName(k)); }
const edit = (f: (s: Scene) => Scene, label: string) => { const s0 = S().doc.scene, s1 = f(s0); if (s1 !== s0) S().setScene(s1, label); };

// the pad: points of the layout (● set, ○ in-between), the picked one ringed, the head's turn now = the cross; drag (Preview) = try a turn
function Pad({ charId }: { charId: Id }) {
  const sc = useApp((s) => s.doc.scene), pt = useH360((q) => q.pt), h = h360Of(sc, charId)!, r = rigOf(sc.nodes[charId])!, R = padRange(h.layout);
  const W = R === 2 ? 300 : 200, H = 150, m = 16, X = (x: number) => m + ((x + R) / (2 * R)) * (W - 2 * m), Y = (y: number) => m + ((1 - y) / 2) * (H - 2 * m);
  const ref = useRef<SVGSVGElement>(null), set = setPoints(h), base = useRef<Scene | null>(null);
  const at = (e: { clientX: number; clientY: number }): [number, number] => { const b = ref.current!.getBoundingClientRect(), sx = W / b.width; const x = ((e.clientX - b.left) * sx - m) / (W - 2 * m) * 2 * R - R, y = 1 - (((e.clientY - b.top) * sx - m) / (H - 2 * m)) * 2; return [Math.max(-R, Math.min(R, x)), Math.max(-1, Math.min(1, y))]; };
  const down = (e: React.PointerEvent) => {
    if ((e.target as Element).closest("[data-pt]")) return;
    base.current = S().doc.scene; U().set({ pt: null }); const mv = (ev: PointerEvent) => { const [x, y] = at(ev); S().preview(setHeadTurn(base.current!, charId, x, y)); };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (base.current) S().commitFrom(base.current, "Head turn"); base.current = null; };
    mv(e.nativeEvent); window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const pts = padPoints(h.layout);
  return <svg ref={ref} className="h3-pad" viewBox={`0 0 ${W} ${H}`} style={{ width: W, maxWidth: "100%" }} onPointerDown={down}>
    <rect x={m} y={m} width={W - 2 * m} height={H - 2 * m} rx={6} className="h3-pad-bg" />
    {padXs(h.layout).map((x) => <line key={"x" + x} x1={X(x)} x2={X(x)} y1={m} y2={H - m} className={"h3-pad-l" + (x === 0 ? " mid" : "")} />)}
    {padYs(h.layout).map((y) => <line key={"y" + y} y1={Y(y)} y2={Y(y)} x1={m} x2={W - m} className={"h3-pad-l" + (y === 0 ? " mid" : "")} />)}
    {pts.map(([x, y]) => { const k = pkey(x, y); return <circle key={k} data-pt={k} cx={X(x)} cy={Y(y)} r={k === FRONT ? 6 : 5.5} className={"h3-pt" + (set.has(k) ? " set" : "") + (pt === k ? " on" : "") + (k === FRONT ? " front" : "")} onClick={() => pick(charId, k)}><title>{ptName(k) + (set.has(k) ? " (set)" : k === FRONT ? " (the drawing)" : " (in-between)")}</title></circle>; })}
    <path d={`M${X(r.hx ?? 0) - 5} ${Y(r.hy ?? 0)}h10M${X(r.hx ?? 0)} ${Y(r.hy ?? 0) - 5}v10`} className="h3-now" />
    <text x={m + 2} y={H - 3} className="h3-pad-t">Left</text><text x={W - m - 2} y={H - 3} textAnchor="end" className="h3-pad-t">Right</text><text x={W / 2} y={11} textAnchor="middle" className="h3-pad-t">Up</text>
  </svg>;
}

function Num({ label, v, set, step = 1, suffix }: { label: string; v: number; set: (v: number) => void; step?: number; suffix?: string }) {
  const [t, setT] = useState(String(+v.toFixed(2))); useEffect(() => setT(String(+v.toFixed(2))), [v]);
  return <label className="h3-num"><span>{label}</span><input type="number" step={step} value={t} onChange={(e) => setT(e.target.value)} onBlur={() => { const n = parseFloat(t); if (Number.isFinite(n) && n !== v) set(n); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />{suffix ? <i>{suffix}</i> : null}</label>;
}

// ⚡ Quick Head Turn Setup (live: the head shows the direction whose slider moves; Apply keeps it, Cancel puts everything back)
function Quick({ charId }: { charId: Id }) {
  const q = useH360((x) => x.quick)!, qbase = useH360((x) => x.qbase)!;
  const show = (nq: QuickSet, dir: "r" | "l" | "u" | "d" | null) => { U().set({ quick: nq }); const d = dir ?? "r", [x, y] = d === "r" ? [1, 0] : d === "l" ? [-1, 0] : d === "u" ? [0, 1] : [0, -1]; S().preview(setHeadTurn(quickSetup(qbase, charId, nq), charId, x, y)); };
  const row = (k: "r" | "u" | "l" | "d", label: string) => <label className="h3-q" key={k}><span>{label}</span><input type="range" min={0} max={90} value={q[k]} data-q={k} onChange={(e) => show({ ...q, [k]: +e.target.value }, k)} /><b>{q[k]}°</b></label>;
  const [playing, setPlaying] = useState(false);
  const play = () => { if (playing) return; setPlaying(true); const s1 = quickSetup(qbase, charId, q), t0 = performance.now(); const tick = (t: number) => { const u = (t - t0) / 2400; if (u >= 1) { S().preview(setHeadTurn(s1, charId, 0, 0)); setPlaying(false); return; } const a = u * Math.PI * 2; S().preview(setHeadTurn(s1, charId, Math.sin(a), Math.sin(a * 2) * 0.6)); requestAnimationFrame(tick); }; requestAnimationFrame(tick); };
  return <div className="h3-quick" data-h3="quick">
    <b>⚡ Quick Head Turn Setup</b><p className="dim">The maximum turn for each direction (the head updates while you drag).</p>
    {row("r", "Max angle (Right)")}{row("u", "Max angle (Up)")}{row("l", "Max angle (Left)")}{row("d", "Max angle (Down)")}
    <label className="h3-chk"><input type="checkbox" checked={q.mask} data-q="mask" onChange={(e) => show({ ...q, mask: e.target.checked }, null)} /> Auto Masking (eyes, brows clipped by the Face)</label>
    <label className="h3-chk"><input type="checkbox" checked={q.layer} data-q="layer" onChange={(e) => show({ ...q, layer: e.target.checked }, null)} /> Auto Layering (past the edge = under the face)</label>
    <div className="row wrap"><button className="mini" data-q="preview" onClick={play} disabled={playing}>▶ Preview</button>
      <button className="mini h3-apply" data-q="apply" onClick={() => { S().preview(setHeadTurn(quickSetup(qbase, charId, q), charId, 0, 0)); S().commitFrom(qbase, "Quick Head Turn Setup"); U().set({ quick: null, qbase: null, pt: null }); }}>Apply</button>
      <button className="mini" data-q="cancel" onClick={() => { S().preview(qbase); U().set({ quick: null, qbase: null }); }}>Cancel</button></div>
  </div>;
}

export function Head360Panel() {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), ui = useH360(), charId = charNow(sc);
  if (!charId) return <div className="h3"><p className="dim">Select a character (or one of its head layers).</p></div>;
  const h = h360Of(sc, charId), r = rigOf(sc.nodes[charId])!;
  const startQuick = () => { const e = ensure360(S().doc.scene, charId); if (!e.ok) { S().say(e.why ?? ""); return; } if (e.scene !== S().doc.scene) S().setScene(e.scene, "360 Head Creator"); U().set({ quick: { ...(h360Of(e.scene, charId)?.quick ?? QUICK_DEFAULT) }, qbase: S().doc.scene }); };
  if (!h) return <div className="h3"><p className="ced-p">Make the head turn in 360°: features slide round the face, squash at its edge and go under it at the back - at angle points you set, blended in between.</p>
    <div className="row wrap"><button className="mini h3-start" onClick={startQuick}>⚡ Quick Head Turn Setup</button><button className="mini h3-start9" onClick={() => { const e = ensure360(S().doc.scene, charId); if (!e.ok) S().say(e.why ?? ""); else S().setScene(e.scene, "360 Head Creator"); }}>Start with 9 points</button></div>
    <p className="dim">Needs a Face layer (🗂 Layer Manager › head layers).</p></div>;
  if (ui.quick && ui.qbase) return <div className="h3"><Quick charId={charId} /></div>;
  const rows = headLayers(sc, charId), layer: HeadLayer | undefined = rows.find((q) => sel.includes(q.id) && !q.kids), pt = ui.pt, editable = !!pt && pt !== FRONT;
  const [px, py] = pt ? pparse(pt) : [0, 0], cur = layer && pt ? gridValue(h, layer.id, px, py) : null, stored = !!(layer && pt && h.pts[pt]?.xf?.[layer.id]);
  const setV = (patch: Record<string, number>) => { if (!layer || !editable || !cur) return; edit((s) => setXf(s, charId, pt!, layer.id, { x: cur.x, y: cur.y, r: cur.r, sx: cur.sx, sy: cur.sy, h: cur.h, ...patch }), "360: " + layer.name); };
  return <div className="h3" data-h3-char={charId}>
    <div className="h3-layouts">{(["quick", "9", "25", "full"] as HLayout[]).map((l) => <button key={l} data-layout={l} className={"mini" + (h.layout === l ? " on" : "")} title={{ quick: "4 directions (made by Quick Head Turn Setup); the corners follow", "9": "9 points: right / left / up / down and the corners", "25": "25 points: in-betweens too", full: "Full 360: ±1 = the profile, ±2 = the back" }[l]} onClick={() => edit((s) => setLayout(s, charId, l), "360 layout")}>{{ quick: "Quick", "9": "9", "25": "25", full: "Full 360" }[l]}</button>)}</div>
    <Pad charId={charId} />
    <div className="h3-pt-info"><b data-h3="pt">{pt ? ptName(pt) : "▶ Preview (" + (+(r.hx ?? 0).toFixed(2)) + ", " + (+(r.hy ?? 0).toFixed(2)) + ")"}</b><span className="dim">{pt ? (pt === FRONT ? " - the drawing itself (move layers with the Select tool)" : setPoints(h).has(pt) ? " - set" : " - in-between (edit = set it)") : " - drag in the pad to try; click a point to edit it"}</span></div>
    <div className="row wrap h3-turnbtns"><button className="mini" data-h3b="front" onClick={() => pick(charId, FRONT)}>⟲ Front</button><button className="mini" data-h3b="key" title="Key the head turn as it is now at the playhead (rig.hx / rig.hy on the timeline)" onClick={() => edit((s) => keyHeadTurn(s, charId, S().frame), "Key head turn")}>◆ Key head turn</button><label className="h3-chk"><input type="checkbox" checked={ui.onion} onChange={(e) => U().set({ onion: e.target.checked })} /> Onion (front dashed, 🔄 tool)</label></div>
    <div className="h3-tabs">{([["xf", "Transform"], ["order", "Layer order"]] as const).map(([k, l]) => <button key={k} data-h3tab={k} className={ui.tab === k ? "on" : ""} onClick={() => U().set({ tab: k })}>{l}</button>)}<button disabled title="Deform (lattice per point) and Sprite switch come next (F2b)">Deform</button><button disabled title="Sprite switch with Weight lines comes next (F2b)">Sprite</button></div>
    {ui.tab === "xf" ? <div className="h3-xf">
      <div className="h3-layer">Layer: <b>{layer ? layer.name : "—"}</b>{!layer ? <span className="dim"> pick one on the canvas (🔄 tool) or in the 🗂 Layer Manager</span> : stored ? <span className="h3-set"> set here</span> : null}</div>
      {layer && editable && cur ? <><div className="h3-nums">
        <Num label="Move X" v={cur.x} set={(v) => setV({ x: v })} /><Num label="Move Y" v={cur.y} set={(v) => setV({ y: v })} /><Num label="Turn" v={cur.r} suffix="°" set={(v) => setV({ r: v })} />
        <Num label="Width" v={cur.sx * 100} suffix="%" set={(v) => setV({ sx: v / 100 })} /><Num label="Height" v={cur.sy * 100} suffix="%" set={(v) => setV({ sy: v / 100 })} />
        <label className="h3-chk"><input type="checkbox" checked={cur.h >= 0.5} data-h3="hide" onChange={(e) => setV({ h: e.target.checked ? 1 : 0 })} /> Hide here</label></div>
        <button className="mini" data-h3b="reset" disabled={!stored} title="This layer at this point comes from its neighbours again" onClick={() => edit((s) => resetXf(s, charId, pt!, [layer.id]), "360 reset")}>↺ Reset layer</button></> : layer ? <p className="dim">Click a point on the pad (not the front) to give {layer.name} its own place there.</p> : null}
    </div> : <div className="h3-order"><p className="dim">{editable ? <>Drag rows in the 🗂 Layer Manager: the order is kept for <b>{ptName(pt!)}</b> and switches half way to the next point.</> : "Click a point on the pad, then drag rows in the 🗂 Layer Manager."}</p>
      <div className="row wrap"><button className="mini" data-h3b="lmgr" onClick={() => wm.open("lmgr")}>🗂 Layer Manager</button><button className="mini" data-h3b="order-reset" disabled={!editable || !h.pts[pt!]?.order} onClick={() => edit((s) => { let o = s; for (const c of Object.keys(h.pts[pt!]?.order ?? {})) o = setPointOrder(o, charId, pt!, c, null); return o; }, "360 order reset")}>↺ Drawing's order here</button></div></div>}
    <div className="h3-tools row wrap">
      <button className="mini" data-h3b="copy" disabled={!pt || !h.pts[pt]} title="⧉ Copy this point (every layer + its order)" onClick={() => U().set({ clip: copyPoint(S().doc.scene, charId, pt!) })}>⧉ Copy</button>
      <button className="mini" data-h3b="paste" disabled={!editable || !ui.clip} title="Paste the copied point here" onClick={() => edit((s) => pastePoint(s, charId, pt!, ui.clip!), "360 paste")}>📋 Paste</button>
      <button className="mini" data-h3b="mirror" disabled={!pt || px === 0 || !h.pts[pt]} title="◫ This point onto its mirror (Eye L <-> Eye R, moves flipped)" onClick={() => edit((s) => mirrorPoint(s, charId, pt!), "360 mirror")}>◫ Mirror</button>
      <button className="mini" data-h3b="mirror-r" title="◫ Every right point onto the left" onClick={() => edit((s) => mirrorSide(s, charId, "right"), "360 mirror right to left")}>◫ All R→L</button>
      <button className="mini" data-h3b="mirror-l" title="◫ Every left point onto the right" onClick={() => edit((s) => mirrorSide(s, charId, "left"), "360 mirror left to right")}>◫ All L→R</button>
      <button className="mini" data-h3b="average" disabled={!editable} title="≈ This point = the mix of the points above and below it (or left and right)" onClick={() => edit((s) => averagePoint(s, charId, pt!), "360 average")}>≈ Average</button>
      <button className="mini" data-h3b="clear" disabled={!pt || !h.pts[pt]} title="✕ Clear this point (it becomes an in-between again)" onClick={() => edit((s) => clearPoint(s, charId, pt!), "360 clear point")}>✕ Clear</button>
    </div>
    <div className="row wrap h3-foot"><button className="mini" data-h3b="quick" onClick={startQuick}>⚡ Quick Head Turn Setup</button><button className="mini danger" data-h3b="discard" title="Remove every 360 setting of this head (the drawing stays)" onClick={() => { U().set({ pt: null }); edit((s) => discard360(setHeadTurn(s, charId, 0, 0), charId), "Discard 360 settings"); }}>Discard 360</button></div>
  </div>;
}

// ---- the 🔄 tool: drag a head layer at the picked point (Shift = turn, Alt = size); the front (dashed) as onion ----
const onionCache = new WeakMap<object, Scene>();
function worldBox(sc: Scene, id: Id): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (q: Id) => { const n = sc.nodes[q]; if (!n || n.visible === false) return; if (n.kind === "group") { n.children.forEach(walk); return; } if (n.kind !== "shape") return; const b = geomBox(n.geom), W = worldAff(sc, n); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [X, Y] = affApply(W, x, y); x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); } };
  walk(id); return x1 > x0 ? { x0, y0, x1, y1 } : null;
}
const lin = (m: Aff): Aff => [m[0], m[1], m[2], m[3], 0, 0];
export function head360Tool(): ToolHandler {
  let drag: { base: Scene; charId: Id; layer: Id; pt: string; x0: number; y0: number; cx: number; cy: number; v: { x: number; y: number; r: number; sx: number; sy: number; h: number }; mode: "move" | "turn" | "size"; front: boolean } | null = null;
  return {
    down(p) {
      const sc = S().doc.scene, charId = charNow(sc) ?? (() => { for (const n of Object.values(sc.nodes)) if (rigOf(n)) return n.id; return null; })(); if (!charId) return;
      const rows = headLayers(sc, charId).filter((q) => !q.kids); let best: Id | null = null, ba = Infinity;
      for (const q of rows) { const b = worldBox(sc, q.id); if (!b || p.wx < b.x0 || p.wx > b.x1 || p.wy < b.y0 || p.wy > b.y1) continue; const a = (b.x1 - b.x0) * (b.y1 - b.y0); if (a < ba) { ba = a; best = q.id; } }
      if (!best) return; S().select([best]);
      const h = h360Of(sc, charId), pt = U().pt, b = worldBox(sc, best)!;
      if (!h || !pt) { S().say(h ? "Pick a point on the 🔄 360 Head Creator's pad first (the canvas edits that point)" : "Start the 🔄 360 Head Creator first (⚡ Quick setup or 9 points)"); return; }
      const front = pt === FRONT; if (front && sc.nodes[best].parent === charId) { S().say("A head part's place at the front is its binding: move it in Edit › Part, or pick another point"); return; }
      const [x, y] = pparse(pt); drag = { base: sc, charId, layer: best, pt, x0: p.wx, y0: p.wy, cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, v: gridValue(h, best, x, y), mode: p.shift ? "turn" : p.alt ? "size" : "move", front };
    },
    move(p) {
      const d = drag; if (!d || !p.buttons) return; const sc = d.base, n = sc.nodes[d.layer];
      if (d.mode === "move") {
        const frame = d.front ? (n.parent ? sc.nodes[n.parent] : undefined) : sc.nodes[h360Of(sc, d.charId)!.frame]; if (!frame) return;
        const [dx, dy] = affApply(affInv(lin(worldAff(sc, frame))), p.wx - d.x0, p.wy - d.y0);
        if (d.front) { S().preview({ ...sc, nodes: { ...sc.nodes, [d.layer]: { ...n, t: { ...n.t, x: n.t.x + dx, y: n.t.y + dy } } } }); return; }
        S().preview(setXf(sc, d.charId, d.pt, d.layer, { ...d.v, x: d.v.x + dx, y: d.v.y + dy })); return;
      }
      if (d.front) return;
      if (d.mode === "turn") { const a0 = Math.atan2(d.y0 - d.cy, d.x0 - d.cx), a1 = Math.atan2(p.wy - d.cy, p.wx - d.cx); S().preview(setXf(sc, d.charId, d.pt, d.layer, { ...d.v, r: d.v.r + ((a1 - a0) * 180) / Math.PI })); return; }
      const k = Math.max(0.05, Math.hypot(p.wx - d.cx, p.wy - d.cy) / Math.max(1e-3, Math.hypot(d.x0 - d.cx, d.y0 - d.cy))); S().preview(setXf(sc, d.charId, d.pt, d.layer, { ...d.v, sx: d.v.sx * k, sy: d.v.sy * k }));
    },
    up() { if (drag) { S().commitFrom(drag.base, drag.front ? "Move head layer" : "360: " + (drag.base.nodes[drag.layer]?.name ?? "layer") + " at " + ptName(drag.pt)); drag = null; } },
    overlay(x, px) {
      const sc = S().doc.scene, charId = charNow(sc); if (!charId) return; const h = h360Of(sc, charId), r = rigOf(sc.nodes[charId]); if (!h || !r) return;
      if (U().onion && (Math.abs(r.hx ?? 0) > 1e-3 || Math.abs(r.hy ?? 0) > 1e-3)) {      // the front, dashed
        let f = onionCache.get(sc.nodes); if (!f) { f = applyRigs(setHeadTurn(sc, charId, 0, 0)); onionCache.set(sc.nodes, f); }
        x.save(); x.setLineDash([4 * px, 3 * px]); x.strokeStyle = "rgba(90,160,255,.75)"; x.lineWidth = px;
        for (const q of headLayers(f, charId)) { if (q.kids) continue; const walk = (id: Id) => { const n = f!.nodes[id]; if (!n || n.visible === false) return; if (n.kind === "group") { n.children.forEach(walk); return; } if (n.kind !== "shape") return; const W = worldAff(f!, n); x.save(); x.transform(W[0], W[1], W[2], W[3], W[4], W[5]); const k = Math.sqrt(Math.abs(W[0] * W[3] - W[1] * W[2])) || 1; x.lineWidth = px / k; x.setLineDash([(4 * px) / k, (3 * px) / k]); x.stroke(pathOf(n.geom)); x.restore(); }; walk(q.id); }
        x.restore();
      }
      const sel = S().selection[0], b = sel ? worldBox(sc, sel) : null;      // the picked layer
      if (b && headLayers(sc, charId).some((q) => q.id === sel)) { x.save(); x.strokeStyle = "#ff8ad8"; x.lineWidth = 1.5 * px; x.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); x.restore(); }
    },
    busy: () => true,
    cancel() { if (drag) { S().preview(drag.base); drag = null; } },
    hint: () => (U().pt ? "🔄 " + ptName(U().pt!) + ": drag a head layer = move it here · Shift = turn · Alt = size" : "🔄 Pick a point on the 360 Head Creator's pad"),
  };
}
