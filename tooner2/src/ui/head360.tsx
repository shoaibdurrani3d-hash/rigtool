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
import { affApply, affInv, affMul, geomBox, pathOf, worldAff, type Aff } from "../core/geom";
import { applyRigs, charOf, rigOf } from "../core/rig";
import { headLayers, type HeadLayer } from "../core/headLayers";
import { dvGrid, gridOf, gridValue, latticeAt, latticeFrame, padPoints, padRange, padXs, padYs, pkey, pparse, QUICK_DEFAULT, restHandles, sprAt, zoneAt, type HGrid, type HLayout, type HPoint, type QuickSet } from "../core/head360";
import { clearSprite, resetDv, setDv, setGrid, setSpr, setWeight } from "../core/head360Edit";
import { thumbOf } from "./layerManager";
import { averagePoint, clearPoint, copyPoint, discard360, ensure360, h360Of, keyHeadTurn, mirrorPoint, mirrorSide, pastePoint, quickSetup, resetXf, setHeadTurn, setLayout, setPointOrder, setPoints, setXf } from "../core/head360Edit";
import type { ToolHandler } from "./tools";
import { ROLE_LABEL, SOURCE_LABEL, autoOn, faceElements, faceSource, fillFromAuto, isAutoPoint, setAuto, setEl, setSmooth, smoothDeg, type FaceSource } from "../core/faceModel";
import type { FaceTurn } from "../core/head360";

interface H3UI { pt: string | null; tab: "xf" | "deform" | "sprite" | "order"; clip: HPoint | null; onion: boolean; onion2: boolean; quick: QuickSet | null; qbase: Scene | null; playing: boolean; set: (p: Partial<H3UI>) => void }
export const useH360 = create<H3UI>((set) => ({ pt: null, tab: "xf", clip: null, onion: true, onion2: false, quick: null, qbase: null, playing: false, set: (p) => set(p) }));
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
  const ref = useRef<SVGSVGElement>(null), set = setPoints(h), base = useRef<Scene | null>(null), auto = autoOn(sc, charId);
  const at = (e: { clientX: number; clientY: number }): [number, number] => { const b = ref.current!.getBoundingClientRect(), sx = W / b.width; const x = ((e.clientX - b.left) * sx - m) / (W - 2 * m) * 2 * R - R, y = 1 - (((e.clientY - b.top) * sx - m) / (H - 2 * m)) * 2; return [Math.max(-R, Math.min(R, x)), Math.max(-1, Math.min(1, y))]; };
  const down = (e: React.PointerEvent) => {
    if ((e.target as Element).closest("[data-pt]")) return;
    base.current = S().doc.scene; U().set({ pt: null }); const mv = (ev: PointerEvent) => { const [x, y] = at(ev); S().preview(setHeadTurn(base.current!, charId, x, y)); };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (base.current) S().commitFrom(base.current, "Head turn"); base.current = null; };
    mv(e.nativeEvent); window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const pts = padPoints(h.layout), tab = useH360((q) => q.tab), zone: [number, number][] = [];
  if (pt && (tab === "order" || tab === "sprite")) {      // the picked point's zone for the switches (cells of the pad)
    const mine = h.pts[pt], has = (p: HPoint) => p === mine || !!(Object.keys(p.order ?? {}).length || Object.keys(p.spr ?? {}).length);
    for (let i = 0; i < 40; i++) for (let j = 0; j < 24; j++) { const x = -R + ((i + 0.5) / 40) * 2 * R, y = 1 - ((j + 0.5) / 24) * 2; if ((mine || pt === FRONT) && zoneAt({ ...h, pts: mine ? h.pts : { ...h.pts, [pt]: {} } }, (p) => has(p) || p === h.pts[pt], x, y) === pt) zone.push([i, j]); }
  }
  return <svg ref={ref} className="h3-pad" viewBox={`0 0 ${W} ${H}`} style={{ width: W, maxWidth: "100%" }} onPointerDown={down}>
    <rect x={m} y={m} width={W - 2 * m} height={H - 2 * m} rx={6} className="h3-pad-bg" />
    {zone.map(([i, j]) => <rect key={i + "_" + j} x={m + (i / 40) * (W - 2 * m)} y={m + (j / 24) * (H - 2 * m)} width={(W - 2 * m) / 40 + 0.3} height={(H - 2 * m) / 24 + 0.3} className="h3-zone" />)}
    {padXs(h.layout).map((x) => <line key={"x" + x} x1={X(x)} x2={X(x)} y1={m} y2={H - m} className={"h3-pad-l" + (x === 0 ? " mid" : "")} />)}
    {padYs(h.layout).map((y) => <line key={"y" + y} y1={Y(y)} y2={Y(y)} x1={m} x2={W - m} className={"h3-pad-l" + (y === 0 ? " mid" : "")} />)}
    {pts.map(([x, y]) => { const k = pkey(x, y); return <circle key={k} data-pt={k} cx={X(x)} cy={Y(y)} r={k === FRONT ? 6 : 5.5} className={"h3-pt" + (set.has(k) ? " set" : isAutoPoint(h, k, auto) ? " auto" : "") + (pt === k ? " on" : "") + (k === FRONT ? " front" : "")} data-auto={!set.has(k) && isAutoPoint(h, k, auto) ? 1 : undefined} onClick={() => pick(charId, k)}><title>{ptName(k) + (set.has(k) ? " (set)" : k === FRONT ? " (the drawing)" : auto ? " (Auto turn on a ball)" : " (in-between)")}</title></circle>; })}
    <path d={`M${X(r.hx ?? 0) - 5} ${Y(r.hy ?? 0)}h10M${X(r.hx ?? 0)} ${Y(r.hy ?? 0) - 5}v10`} className="h3-now" />
    <text x={m + 2} y={H - 3} className="h3-pad-t">Left</text><text x={W - m - 2} y={H - 3} textAnchor="end" className="h3-pad-t">Right</text><text x={W / 2} y={11} textAnchor="middle" className="h3-pad-t">Up</text>
  </svg>;
}

// ⚖ Weight: how far the picked point's zone reaches for the layer order / sprite switch (the pad shows the zone pink)
function Weight({ charId }: { charId: Id }) {
  const sc = useApp((s) => s.doc.scene), pt = useH360((q) => q.pt), h = h360Of(sc, charId)!; if (!pt) return null;
  const w = h.pts[pt]?.w ?? 1;
  return <label className="h3-q h3-weight" title="⚖ Weight: the zone where this point's layer order / sprite is used (100 % = half way to the next point; bigger = it switches earlier)"><span>⚖ Weight</span><input type="range" min={20} max={400} step={5} value={Math.round(w * 100)} data-h3="weight" onChange={(e) => edit((s) => setWeight(s, charId, pt, +e.target.value / 100), "360 weight")} /><b>{Math.round(w * 100)}%</b></label>;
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
    <label className="h3-chk"><input type="checkbox" checked={q.hair !== false} data-q="hair" onChange={(e) => show({ ...q, hair: e.target.checked }, null)} /> Wrap hair (the front hair bends round the head)</label>
    <div className="row wrap"><button className="mini" data-q="preview" onClick={play} disabled={playing}>▶ Preview</button>
      <button className="mini h3-apply" data-q="apply" onClick={() => { S().preview(setHeadTurn(quickSetup(qbase, charId, q), charId, 0, 0)); S().commitFrom(qbase, "Quick Head Turn Setup"); U().set({ quick: null, qbase: null, pt: null }); }}>Apply</button>
      <button className="mini" data-q="cancel" onClick={() => { S().preview(qbase); U().set({ quick: null, qbase: null }); }}>Cancel</button></div>
  </div>;
}

// ---- Phase 0.8: the face model's parts (Face source, Auto turn, Elements, Smooth Mode, Play turntable) ----
function Source({ charId }: { charId: Id }) {
  const sc = useApp((s) => s.doc.scene), src = faceSource(sc, charId);
  return <div className="h3-new h3-source" data-h3="source" data-source={src}><span className="dim">Face source:</span>{(Object.keys(SOURCE_LABEL) as FaceSource[]).map((k) => <span key={k} className={"h3-chip" + (k === src ? " on" : "")} title={{ views: "Drawn in every view (Max / Mia, made from a 3D model): each drawn view is a sprite at its pad point; between two, both turn on the head's ball and meet half way", face: "A face made in the Face step: its pieces are made from its settings on its own ball; the pad turns it", layers: "A head from your own layers / Photoshop layers: each element turns on the ball from the front (or follows the points you set)" }[k]}>{SOURCE_LABEL[k]}</span>)}</div>;
}
function AutoTurn({ charId }: { charId: Id }) {
  const sc = useApp((s) => s.doc.scene), on = autoOn(sc, charId), src = faceSource(sc, charId);
  return <div className="h3-new h3-auto row wrap" data-h3="auto">
    <label className="h3-chk" title="Points you have not set are made by turning each element on the head's ball (front slides, the far side folds away, small pieces move whole and narrow). Off: only your points (Max / Mia: the drawn views switch as in 0.7)"><input type="checkbox" checked={on} data-h3="auto-on" onChange={(e) => edit((s) => setAuto(s, charId, e.target.checked), e.target.checked ? "Auto turn on" : "Auto turn off")} /> <b>Auto turn (on a ball)</b></label>
    <button className="mini" data-h3b="fill" disabled={!on || src === "views"} title={src === "views" ? "Drawn views already have a drawing at every point" : "Write what the Auto turn makes into every point of this layout, to fine-tune any angle by hand"} onClick={() => edit((s) => fillFromAuto(s, charId), "Fill all points from Auto turn")}>Fill all points from Auto turn</button>
  </div>;
}
const TURN_LABEL: Record<FaceTurn, string> = { ball: "Auto ball", sprite: "Points only", fixed: "Stays" };
function Elements({ charId }: { charId: Id }) {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), rows = faceElements(sc, charId), on = autoOn(sc, charId);
  if (faceSource(sc, charId) === "face") return <p className="h3-new dim" data-h3="elements-face">This face is made in the Face step: its pieces come from its settings and sit on its own ball (eyes, nose, ears by angle) - the pad turns it. Change its features with the Face step's sliders.</p>;
  return <details className="h3-new h3-elements" data-h3="elements" open><summary><b>Elements</b> <span className="dim">({rows.length}) role · depth on the ball · turn</span></summary>
    <div className="h3-el-h"><span>Element</span><span>Role</span><span>Depth</span><span>Turn</span><span title="✂ clipped by the head shape">✂</span></div>
    {rows.map((q) => <div key={q.id} className={"h3-el-row" + (sel.includes(q.id) ? " sel" : "")} data-el-row={q.id}>
      <span className="h3-el-n" title={q.name} onClick={() => S().select([q.id])}>{q.part ? "▸ " : ""}{q.name}</span>
      <select value={q.role} data-el-role={q.id} onChange={(e) => edit((s) => setEl(s, charId, q.id, { r: e.target.value }), "Element role")}>{Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <span className="h3-el-d"><input type="range" min={-100} max={150} step={5} value={Math.round(q.depth * 100)} data-el-depth={q.id} disabled={q.turn !== "ball" || q.mine} title="Depth on the head's ball: 100 = on the face, more = sticks out (slides further, e.g. the nose), 0 = the rim, below 0 = behind the face (moves the other way, e.g. the back hair)" onChange={(e) => edit((s) => setEl(s, charId, q.id, { d: +e.target.value / 100 }), "Element depth")} /><i>{Math.round(q.depth * 100)}</i></span>
      <select value={q.mine ? "mine" : q.turn} data-el-turn={q.id} disabled={q.mine} title={q.mine ? "You set it at a point: it follows your points (Reset it there to give it back to the Auto turn)" : "Auto ball = turns on the ball by itself; Points only = only the points / drawings you set; Stays = does not move with the turn (the head shape)"} onChange={(e) => edit((s) => setEl(s, charId, q.id, { t: e.target.value as FaceTurn }), "Element turn")}>{q.mine ? <option value="mine">Your points</option> : null}{(Object.keys(TURN_LABEL) as FaceTurn[]).map((k) => <option key={k} value={k}>{TURN_LABEL[k]}</option>)}</select>
      <span className="h3-el-m">{q.mask ? "✂" : ""}</span>
    </div>)}
    {!on ? <p className="dim">Auto turn is off: depth and turn are used when it is on.</p> : null}
  </details>;
}
function Smooth({ charId }: { charId: Id }) {
  const sc = useApp((s) => s.doc.scene), h = h360Of(sc, charId), d = smoothDeg(h ?? undefined), [last, setLast] = useState(d || 12);
  return <div className="h3-new h3-smooth row wrap" data-h3="smooth">
    <label className="h3-chk" title="Where an element changes into its next drawing (a front ear into a side ear, Max's 45° hair into the 90° one) both are turned to the same angle and blended over these degrees; off = a hard swap"><input type="checkbox" checked={d > 0} data-h3="smooth-on" onChange={(e) => { if (!e.target.checked) setLast(d || last); edit((s) => setSmooth(s, charId, e.target.checked ? last || 12 : 0), "Smooth Mode"); }} /> <b>Smooth Mode</b></label>
    <span className="dim">blend</span><input type="range" min={1} max={30} value={d || last} disabled={d === 0} data-h3="smooth-w" onChange={(e) => edit((s) => setSmooth(s, charId, +e.target.value), "Smooth Mode width")} /><b data-h3="smooth-v">{d}°</b>
  </div>;
}
function PlayTurn({ charId }: { charId: Id }) {
  const ui = useH360(), sc = useApp((s) => s.doc.scene), h = h360Of(sc, charId); if (!h) return null; const R = padRange(h.layout);
  const play = () => { if (U().playing) return; U().set({ playing: true, pt: null }); const base = S().doc.scene, r0 = rigOf(base.nodes[charId]), y0 = r0?.hy ?? 0, t0 = performance.now(), T = R === 2 ? 6000 : 3200;
    const tick = (t: number) => { const u = (t - t0) / T; if (u >= 1 || !U().playing) { S().preview(base); U().set({ playing: false }); return; } S().preview(setHeadTurn(base, charId, R === 2 ? -2 + 4 * u : Math.sin(u * Math.PI * 2), y0)); requestAnimationFrame(tick); }; requestAnimationFrame(tick); };
  return <div className="h3-new h3-play row wrap" data-h3="play"><button className="mini" data-h3b="play" onClick={() => (ui.playing ? U().set({ playing: false }) : play())}>{ui.playing ? "■ Stop" : "▶ Play turntable"}</button>
    <label className="h3-chk" title="Onion skin of the two angle points on both sides of the turn shown (left one blue, right one orange)"><input type="checkbox" checked={ui.onion2} data-h3="onion2" onChange={(e) => U().set({ onion2: e.target.checked })} /> Onion: both neighbours</label>
    <span className="dim">Up / down rows turn on the same ball.</span></div>;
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
  const lay2 = layer ?? rows.find((q) => sel.includes(q.id)), L2 = lay2 ? sc.nodes[lay2.id] : undefined, els = L2?.kind === "group" ? L2.children : [], [spx, spy] = pt ? pparse(pt) : [r.hx ?? 0, r.hy ?? 0], shown = lay2 ? sprAt(h, lay2.id, spx, spy) : null;
  const [px, py] = pt ? pparse(pt) : [0, 0], cur = layer && pt ? gridValue(h, layer.id, px, py) : null, stored = !!(layer && pt && h.pts[pt]?.xf?.[layer.id]);
  const setV = (patch: Record<string, number>) => { if (!layer || !editable || !cur) return; edit((s) => setXf(s, charId, pt!, layer.id, { x: cur.x, y: cur.y, r: cur.r, sx: cur.sx, sy: cur.sy, h: cur.h, ...patch }), "360: " + layer.name); };
  return <div className="h3" data-h3-char={charId}>
    <Source charId={charId} />
    <div className="h3-layouts">{(["quick", "9", "25", "full"] as HLayout[]).map((l) => <button key={l} data-layout={l} className={"mini" + (h.layout === l ? " on" : "")} title={{ quick: "4 directions (made by Quick Head Turn Setup); the corners follow", "9": "9 points: right / left / up / down and the corners", "25": "25 points: in-betweens too", full: "Full 360: ±1 = the profile, ±2 = the back" }[l]} onClick={() => edit((s) => setLayout(s, charId, l), "360 layout")}>{{ quick: "Quick", "9": "9", "25": "25", full: "Full 360" }[l]}</button>)}</div>
    <Pad charId={charId} />
    <div className="h3-legend dim"><span className="h3-dot set" /> you set it <span className="h3-dot auto" /> Auto turn <span className="h3-dot" /> in-between</div>
    <AutoTurn charId={charId} />
    <Elements charId={charId} />
    <div className="h3-pt-info"><b data-h3="pt">{pt ? ptName(pt) : "▶ Preview (" + (+(r.hx ?? 0).toFixed(2)) + ", " + (+(r.hy ?? 0).toFixed(2)) + ")"}</b><span className="dim">{pt ? (pt === FRONT ? " - the drawing itself (move layers with the Select tool)" : setPoints(h).has(pt) ? " - set" : " - in-between (edit = set it)") : " - drag in the pad to try; click a point to edit it"}</span></div>
    <div className="row wrap h3-turnbtns"><button className="mini" data-h3b="front" onClick={() => pick(charId, FRONT)}>⟲ Front</button><button className="mini" data-h3b="key" title="Key the head turn as it is now at the playhead (rig.hx / rig.hy on the timeline)" onClick={() => edit((s) => keyHeadTurn(s, charId, S().frame), "Key head turn")}>◆ Key head turn</button><label className="h3-chk"><input type="checkbox" checked={ui.onion} onChange={(e) => U().set({ onion: e.target.checked })} /> Onion (front dashed, 🔄 tool)</label></div>
    <div className="h3-tabs">{([["xf", "Transform"], ["deform", "Deform"], ["sprite", "Sprite"], ["order", "Layer order"]] as const).map(([k, l]) => <button key={k} data-h3tab={k} className={ui.tab === k ? "on" : ""} onClick={() => U().set({ tab: k })}>{l}</button>)}</div>
    {ui.tab === "xf" ? <div className="h3-xf">
      <div className="h3-layer">Layer: <b>{layer ? layer.name : "—"}</b>{!layer ? <span className="dim"> pick one on the canvas (🔄 tool) or in the 🗂 Layer Manager</span> : stored ? <span className="h3-set"> set here</span> : null}</div>
      {layer && editable && cur ? <><div className="h3-nums">
        <Num label="Move X" v={cur.x} set={(v) => setV({ x: v })} /><Num label="Move Y" v={cur.y} set={(v) => setV({ y: v })} /><Num label="Turn" v={cur.r} suffix="°" set={(v) => setV({ r: v })} />
        <Num label="Width" v={cur.sx * 100} suffix="%" set={(v) => setV({ sx: v / 100 })} /><Num label="Height" v={cur.sy * 100} suffix="%" set={(v) => setV({ sy: v / 100 })} />
        <label className="h3-chk"><input type="checkbox" checked={cur.h >= 0.5} data-h3="hide" onChange={(e) => setV({ h: e.target.checked ? 1 : 0 })} /> Hide here</label></div>
        <button className="mini" data-h3b="reset" disabled={!stored} title="This layer at this point comes from its neighbours again" onClick={() => edit((s) => resetXf(s, charId, pt!, [layer.id]), "360 reset")}>↺ Reset layer</button></> : layer ? <p className="dim">Click a point on the pad (not the front) to give {layer.name} its own place there.</p> : null}
    </div> : ui.tab === "deform" ? <div className="h3-deform">
      <div className="h3-layer">Layer: <b>{layer ? layer.name : "—"}</b>{layer && pt && h.pts[pt]?.dv?.[layer.id] ? <span className="h3-set"> bent here</span> : null}</div>
      {layer ? <><div className="row wrap h3-grids">{([2, 3, 4, "p"] as HGrid[]).map((g) => <button key={String(g)} data-grid={String(g)} className={"mini" + (gridOf(h, layer.id) === g ? " on" : "")} title={g === "p" ? "Perspective: 4 corners make a perspective plane (a nose seen from the side), 4 middles bow the edges" : `Control points ${g}×${g} (a smooth lattice through every handle)`} onClick={() => edit((s) => setGrid(s, charId, layer.id, g), "360 lattice")}>{g === "p" ? "Perspective" : `${g}×${g}`}</button>)}</div>
        <p className="dim">{pt ? <>Drag the handles on the canvas (🔄 tool): the shape at <b>{ptName(pt)}</b>; in between it blends. The front can be bent too.</> : "Click a point on the pad, then drag the lattice handles on the canvas (🔄 tool)."}</p>
        <button className="mini" data-h3b="dv-reset" disabled={!pt || !h.pts[pt]?.dv?.[layer.id]} title="This layer's lattice at this point comes from its neighbours again" onClick={() => edit((s) => resetDv(s, charId, pt!, [layer.id]), "360 deform reset")}>↺ Reset deform</button></> : <p className="dim">Pick a layer on the canvas (🔄 tool) or in the 🗂 Layer Manager.</p>}
    </div> : ui.tab === "sprite" ? <div className="h3-sprite">
      <div className="h3-layer">Layer: <b>{lay2 ? lay2.name : "—"}</b></div>
      {lay2 && els.length > 1 ? <><div className="h3-els">{els.map((c, i) => <button key={c} data-el={i} className={"h3-el" + (shown === i ? " on" : "") + (pt && h.pts[pt]?.spr?.[lay2.id] === i ? " set" : "")} disabled={!pt} title={pt ? "Show this element at " + ptName(pt) : "Click a point on the pad first"} onClick={() => edit((s) => setSpr(s, charId, pt!, lay2.id, i), "360 sprite")}><img alt="" src={thumbOf(sc, c)} /><span>{sc.nodes[c]?.name}</span></button>)}</div>
        <div className="row wrap"><button className="mini" data-h3b="spr-reset" disabled={!pt || h.pts[pt]?.spr?.[lay2.id] === undefined} title="This point no longer picks an element (the zone of a neighbour decides)" onClick={() => edit((s) => setSpr(s, charId, pt!, lay2.id, null), "360 sprite reset")}>↺ From neighbours</button><button className="mini" data-h3b="spr-clear" disabled={sprAt(h, lay2.id, 0, 0) === null} title="Not a sprite layer any more: every element shows" onClick={() => edit((s) => clearSprite(s, charId, lay2.id), "360 not a sprite")}>All shown</button></div></>
        : <p className="dim">{lay2 ? <>{lay2.name} has one element. A sprite layer holds several drawings (its own groups: an SVG feature group with named groups inside, e.g. nose › nose_front, nose_side) and shows one per point.</> : "Pick a layer (a group with several elements)."}</p>}
      <Weight charId={charId} />
    </div> : <div className="h3-order"><p className="dim">{editable ? <>Drag rows in the 🗂 Layer Manager: the order is kept for <b>{ptName(pt!)}</b>; Weight below sets where it switches.</> : "Click a point on the pad, then drag rows in the 🗂 Layer Manager."}</p>
      <div className="row wrap"><button className="mini" data-h3b="lmgr" onClick={() => wm.open("lmgr")}>🗂 Layer Manager</button><button className="mini" data-h3b="order-reset" disabled={!editable || !h.pts[pt!]?.order} onClick={() => edit((s) => { let o = s; for (const c of Object.keys(h.pts[pt!]?.order ?? {})) o = setPointOrder(o, charId, pt!, c, null); return o; }, "360 order reset")}>↺ Drawing's order here</button></div>
      <Weight charId={charId} /></div>}
    <Smooth charId={charId} />
    <div className="h3-tools row wrap">
      <button className="mini" data-h3b="copy" disabled={!pt || !h.pts[pt]} title="⧉ Copy this point (every layer + its order)" onClick={() => U().set({ clip: copyPoint(S().doc.scene, charId, pt!) })}>⧉ Copy</button>
      <button className="mini" data-h3b="paste" disabled={!editable || !ui.clip} title="Paste the copied point here" onClick={() => edit((s) => pastePoint(s, charId, pt!, ui.clip!), "360 paste")}>📋 Paste</button>
      <button className="mini" data-h3b="mirror" disabled={!pt || px === 0 || !h.pts[pt]} title="◫ This point onto its mirror (Eye L <-> Eye R, moves flipped)" onClick={() => edit((s) => mirrorPoint(s, charId, pt!), "360 mirror")}>◫ Mirror</button>
      <button className="mini" data-h3b="mirror-r" title="◫ Every right point onto the left" onClick={() => edit((s) => mirrorSide(s, charId, "right"), "360 mirror right to left")}>◫ All R→L</button>
      <button className="mini" data-h3b="mirror-l" title="◫ Every left point onto the right" onClick={() => edit((s) => mirrorSide(s, charId, "left"), "360 mirror left to right")}>◫ All L→R</button>
      <button className="mini" data-h3b="average" disabled={!editable} title="≈ This point = the mix of the points above and below it (or left and right)" onClick={() => edit((s) => averagePoint(s, charId, pt!), "360 average")}>≈ Average</button>
      <button className="mini" data-h3b="clear" disabled={!pt || !h.pts[pt]} title="✕ Clear this point (it becomes an in-between again)" onClick={() => edit((s) => clearPoint(s, charId, pt!), "360 clear point")}>✕ Clear</button>
    </div>
    <PlayTurn charId={charId} />
    <div className="row wrap h3-foot"><button className="mini" data-h3b="quick" onClick={startQuick}>⚡ Quick Head Turn Setup</button><button className="mini danger" data-h3b="discard" title="Remove every 360 setting of this head (the drawing stays)" onClick={() => { U().set({ pt: null }); edit((s) => discard360(setHeadTurn(s, charId, 0, 0), charId), "Discard 360 settings"); }}>Discard 360</button></div>
  </div>;
}

// ---- the 🔄 tool: drag a head layer at the picked point (Shift = turn, Alt = size); the front (dashed) as onion ----
const onionCache = new WeakMap<object, Scene>(), onion2Cache = new WeakMap<object, Map<string, Scene>>();
function worldBox(sc: Scene, id: Id): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (q: Id) => { const n = sc.nodes[q]; if (!n || n.visible === false) return; if (n.kind === "group") { n.children.forEach(walk); return; } if (n.kind !== "shape") return; const b = geomBox(n.geom), W = worldAff(sc, n); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [X, Y] = affApply(W, x, y); x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); } };
  walk(id); return x1 > x0 ? { x0, y0, x1, y1 } : null;
}
const lin = (m: Aff): Aff => [m[0], m[1], m[2], m[3], 0, 0];
// the picked layer's lattice handles in canvas (world) space at the head's turn now: rest + moves of the picked point (or what blends there)
export function handlesNow(sc: Scene, charId: Id, layer: Id): { pts: [number, number][]; toBox: (wx: number, wy: number) => [number, number]; g: HGrid; dv: number[]; key: string } | null {
  const h = h360Of(sc, charId), r = rigOf(sc.nodes[charId]), key = U().pt; if (!h || !r || !key) return null;
  const [x, y] = pparse(key), f = latticeFrame((q) => sc.nodes[q], charId, h, layer, r.hx ?? 0, r.hy ?? 0), H = sc.nodes[h.frame]; if (!f || !H) return null;
  const g = gridOf(h, layer), dv = dvGrid(h, layer, x, y), M = affMul(worldAff(sc, H), f.T), Mi = affInv(M);
  const pts = restHandles(g).map(([u, v], k) => affApply(M, f.x0 + (u + dv[2 * k]) * f.w, f.y0 + (v + dv[2 * k + 1]) * f.h));
  return { pts, g, dv, key, toBox: (wx, wy) => { const [X, Y] = affApply(Mi, wx, wy); return [(X - f.x0) / f.w, (Y - f.y0) / f.h]; } };
}
export function head360Tool(): ToolHandler {
  let hd: { base: Scene; charId: Id; layer: Id; k: number; dv: number[]; key: string; toBox: (wx: number, wy: number) => [number, number]; rest: [number, number] } | null = null;
  let drag: { base: Scene; charId: Id; layer: Id; pt: string; x0: number; y0: number; cx: number; cy: number; v: { x: number; y: number; r: number; sx: number; sy: number; h: number }; mode: "move" | "turn" | "size"; front: boolean } | null = null;
  return {
    down(p) {
      const sc = S().doc.scene, charId = charNow(sc) ?? (() => { for (const n of Object.values(sc.nodes)) if (rigOf(n)) return n.id; return null; })(); if (!charId) return;
      if (U().tab === "deform") {      // a lattice handle of the picked layer
        const sel = S().selection[0], hn = sel && headLayers(sc, charId).some((q) => q.id === sel) ? handlesNow(sc, charId, sel) : null;
        const k = hn ? hn.pts.findIndex(([X, Y]) => Math.hypot(X - p.wx, Y - p.wy) < 9 / (p.zoom || 1)) : -1;
        if (hn && k >= 0) { hd = { base: sc, charId, layer: sel!, k, dv: hn.dv, key: hn.key, toBox: hn.toBox, rest: restHandles(hn.g)[k] }; return; }
      }
      const rows = headLayers(sc, charId).filter((q) => !q.kids); let best: Id | null = null, ba = Infinity;
      for (const q of rows) { const b = worldBox(sc, q.id); if (!b || p.wx < b.x0 || p.wx > b.x1 || p.wy < b.y0 || p.wy > b.y1) continue; const a = (b.x1 - b.x0) * (b.y1 - b.y0); if (a < ba) { ba = a; best = q.id; } }
      // CTA: the layer picked in the Layer Manager stays the one dragged while the press is inside its box (a big layer under small ones)
      const was = S().selection.length === 1 ? rows.find((q) => q.id === S().selection[0]) : undefined, wb = was ? worldBox(sc, was.id) : null;
      if (was && wb && p.wx >= wb.x0 && p.wx <= wb.x1 && p.wy >= wb.y0 && p.wy <= wb.y1) best = was.id;
      if (!best) return; S().select([best]); if (U().tab === "deform" || U().tab === "sprite") return;      // there a click only picks the layer
      const h = h360Of(sc, charId), pt = U().pt, b = worldBox(sc, best)!;
      if (!h || !pt) { S().say(h ? "Pick a point on the 🔄 360 Head Creator's pad first (the canvas edits that point)" : "Start the 🔄 360 Head Creator first (⚡ Quick setup or 9 points)"); return; }
      const front = pt === FRONT; if (front && sc.nodes[best].parent === charId) { S().say("A head part's place at the front is its binding: move it in Edit › Part, or pick another point"); return; }
      const [x, y] = pparse(pt); drag = { base: sc, charId, layer: best, pt, x0: p.wx, y0: p.wy, cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, v: gridValue(h, best, x, y), mode: p.shift ? "turn" : p.alt ? "size" : "move", front };
    },
    move(p) {
      if (hd && p.buttons) { const [u, v] = hd.toBox(p.wx, p.wy), dv = [...hd.dv]; dv[2 * hd.k] = u - hd.rest[0]; dv[2 * hd.k + 1] = v - hd.rest[1]; S().preview(setDv(hd.base, hd.charId, hd.key, hd.layer, dv)); return; }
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
    up() { if (hd) { S().commitFrom(hd.base, "360 deform: " + (hd.base.nodes[hd.layer]?.name ?? "layer") + " at " + ptName(hd.key)); hd = null; return; } if (drag) { S().commitFrom(drag.base, drag.front ? "Move head layer" : "360: " + (drag.base.nodes[drag.layer]?.name ?? "layer") + " at " + ptName(drag.pt)); drag = null; } },
    overlay(x, px) {
      const sc = S().doc.scene, charId = charNow(sc); if (!charId) return; const h = h360Of(sc, charId), r = rigOf(sc.nodes[charId]); if (!h || !r) return;
      if (U().onion && (Math.abs(r.hx ?? 0) > 1e-3 || Math.abs(r.hy ?? 0) > 1e-3)) {      // the front, dashed
        let f = onionCache.get(sc.nodes); if (!f) { f = applyRigs(setHeadTurn(sc, charId, 0, 0)); onionCache.set(sc.nodes, f); }
        x.save(); x.setLineDash([4 * px, 3 * px]); x.strokeStyle = "rgba(90,160,255,.75)"; x.lineWidth = px;
        for (const q of headLayers(f, charId)) { if (q.kids) continue; const walk = (id: Id) => { const n = f!.nodes[id]; if (!n || n.visible === false) return; if (n.kind === "group") { n.children.forEach(walk); return; } if (n.kind !== "shape") return; const W = worldAff(f!, n); x.save(); x.transform(W[0], W[1], W[2], W[3], W[4], W[5]); const k = Math.sqrt(Math.abs(W[0] * W[3] - W[1] * W[2])) || 1; x.lineWidth = px / k; x.setLineDash([(4 * px) / k, (3 * px) / k]); x.stroke(pathOf(n.geom)); x.restore(); }; walk(q.id); }
        x.restore();
      }
      if (U().onion2) {      // Phase 0.8: the two angle points either side of the turn shown (left blue, right orange)
        const xs = padXs(h.layout), hx = r.hx ?? 0, hy = r.hy ?? 0, lo = [...xs].filter((q) => q < hx - 1e-6).pop(), hi = xs.find((q) => q > hx + 1e-6);
        for (const [xv, col] of [[lo, "rgba(90,160,255,.8)"], [hi, "rgba(255,160,60,.85)"]] as const) {
          if (xv === undefined) continue; const key = xv + ":" + hy; let m = onion2Cache.get(sc.nodes); if (!m) onion2Cache.set(sc.nodes, (m = new Map())); let f = m.get(key); if (!f) { f = applyRigs(setHeadTurn(sc, charId, xv, hy)); m.set(key, f); }
          x.save(); x.strokeStyle = col;
          for (const q of headLayers(f, charId)) { if (q.kids) continue; const walk = (id: Id) => { const n = f!.nodes[id]; if (!n || n.visible === false) return; if (n.kind === "group") { n.children.forEach(walk); return; } if (n.kind !== "shape") return; const W = worldAff(f!, n); x.save(); x.transform(W[0], W[1], W[2], W[3], W[4], W[5]); const k = Math.sqrt(Math.abs(W[0] * W[3] - W[1] * W[2])) || 1; x.lineWidth = px / k; x.setLineDash([(3 * px) / k, (3 * px) / k]); x.stroke(pathOf(n.geom)); x.restore(); }; walk(q.id); }
          x.restore();
        }
      }
      const sel = S().selection[0], b = sel ? worldBox(sc, sel) : null;      // the picked layer
      if (b && headLayers(sc, charId).some((q) => q.id === sel)) {
        const hn = U().tab === "deform" ? handlesNow(sc, charId, sel!) : null;
        if (hn) {      // the lattice: its lines (through the field) + its handles
          const f = latticeFrame((q) => sc.nodes[q], charId, h, sel!, r.hx ?? 0, r.hy ?? 0)!, M = affMul(worldAff(sc, sc.nodes[h.frame]), f.T), at = (u: number, v: number) => { const d = latticeAt(hn.g, hn.dv, u, v); return affApply(M, f.x0 + (u + d[0]) * f.w, f.y0 + (v + d[1]) * f.h); };
          const lines = hn.g === "p" ? [0, 1] : Array.from({ length: hn.g }, (_, i) => i / ((hn.g as number) - 1));
          x.save(); x.strokeStyle = "rgba(255,138,216,.85)"; x.lineWidth = px;
          for (const c of lines) for (const dir of [0, 1]) { x.beginPath(); for (let s = 0; s <= 16; s++) { const [X, Y] = dir ? at(c, s / 16) : at(s / 16, c); if (s) x.lineTo(X, Y); else x.moveTo(X, Y); } x.stroke(); }
          x.fillStyle = "#fff"; x.strokeStyle = "#e0469e"; for (const [X, Y] of hn.pts) { x.beginPath(); x.rect(X - 4 * px, Y - 4 * px, 8 * px, 8 * px); x.fill(); x.stroke(); }
          x.restore();
        } else { x.save(); x.strokeStyle = "#ff8ad8"; x.lineWidth = 1.5 * px; x.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); x.restore(); }
      }
    },
    busy: () => true,
    cancel() { if (hd) { S().preview(hd.base); hd = null; } if (drag) { S().preview(drag.base); drag = null; } },
    hint: () => (!U().pt ? "🔄 Pick a point on the 360 Head Creator's pad" : U().tab === "deform" ? "🔄 " + ptName(U().pt!) + ": drag the pink handles = bend the picked layer here · click another layer to pick it" : "🔄 " + ptName(U().pt!) + ": drag a head layer = move it here · Shift = turn · Alt = size"),
  };
}
