// 3D-A (mockup 3D-A sheets 1 + 2; Cartoon Animator's 360 system for every part): the 🔄 360 Angle Creator window + its canvas tool.
// Each part of a 3D-motion character has an angle pad: columns = which side of the part faces the camera (0 front .. 180 back; the left
// side mirrored), rows = its bone pointing at (▲) / across (●) / away from (▼) the camera. Both CTA methods per part / per point:
// 🃏 Sprite (a drawing swapped in, Weight = where) and 〰 Smooth (path morph: the part's paths edited at the point with ✒ Pen and ▦ FFD
// 2×2 / 3×3 / 4×4 / Perspective, morphing between points). ⤢ Transform, ☰ Layer and ◐ Mask per point too. ⚡ Generate makes every
// point's first drawing; the canvas shows a test pose (library pose / motion frame) at a camera angle so a drawing is fixed in the pose
// where it shows; ▶ Pose check = 7 test poses × 5 cameras, each marked ✓ / ✗, a click shows that pose.
import { create } from "zustand";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Id, Scene } from "../core/types";
import { useApp } from "./store";
import { affApply, affInv, affMul, geomBox, worldAff, type Aff } from "../core/geom";
import { applyRigs, charOf, rigOf, setRig, type Rig } from "../core/rig";
import { libPoseRig, type MotionLib } from "../core/motionLib";
import { toLib3D } from "../core/lib3d";
import { loadLib } from "./motion3dPanel";
import { shapesOf as charShapes } from "../core/myChars";
import { latticeAt, restHandles, type HGrid } from "../core/head360";
import { A3_LAYOUTS, A3_LAYOUT_NAME, akey, aparse, colName, colsOf, dvPoint, gridOfPad, pointName, rowName, rowsOf, xfPoint, type ALayout, type AMethod } from "../core/angle360";
import {
  averagePoint, clearPoint, copyPoint, discardPad, drawInto, ensurePad, exportProfile, generate, importProfile, mirrorPart, nearestPoint, padOf, pastePoint, placeOf, pointShapes, pointState,
  resetPoint, revertDrawing, setDv, setEd, setGrid, setLay, setLayout, setMask, setMethod, setWeight, setXf, shapesOf, twinPart, type A3Profile, type PtClip, type PtState,
} from "../core/angle360Edit";
import { setCharMode } from "./charMode";
import { skinMode } from "../core/skin";
import type { ToolHandler } from "./tools";

type A3Tool = "xf" | "ffd" | "pen" | "draw" | "layer" | "mask";
interface Backup { char: Id; rig: Pick<Rig, "pose" | "fw" | "z" | "view" | "root" | "pitch"> }
interface A3UI { part: Id | null; key: string | null; tool: A3Tool; onion: boolean; test: string; cam: number; clip: PtClip | null; backup: Backup | null; chk: boolean; set: (p: Partial<A3UI>) => void }
export const useA360 = create<A3UI>((set) => ({ part: null, key: null, tool: "xf", onion: true, test: "stand", cam: 0, clip: null, backup: null, chk: false, set: (p) => set(p) }));
const S = () => useApp.getState(), U = () => useA360.getState();
const edit = (f: (s: Scene) => Scene, label: string) => { const s0 = S().doc.scene, s1 = f(s0); if (s1 !== s0) S().setScene(s1, label); };
export const charNow = (sc: Scene): Id | null => charOf(sc, S().selection[0])?.id ?? (() => { for (const n of Object.values(sc.nodes)) if (rigOf(n)?.parts.length) return n.id; return null; })();

// ---- test poses (the pose check rows): library poses / motion frames of the 3D library ----
export const TESTS: { id: string; n: string; src: string | null }[] = [
  { id: "stand", n: "Standing", src: null }, { id: "walkc", n: "Walk contact", src: "walk@0" }, { id: "walkp", n: "Walk passing", src: "walk@6" },
  { id: "kneel", n: "Kneel", src: "t3_kneeldown@2" }, { id: "reach", n: "Reach", src: "t3_reach@2" }, { id: "sit", n: "Sit", src: "t3_sitchair@0" }, { id: "up", n: "Arms up", src: "p:woo" },
];
export const CAMS = [0, 45, 90, 135, 180];
let LIB3: MotionLib | null = null;
export const libReady = () => (LIB3 ? Promise.resolve(LIB3) : loadLib().then((c) => (LIB3 = toLib3D(c.lib))));
function poseOf(test: string): Parameters<typeof libPoseRig>[1] | null {
  const t = TESTS.find((q) => q.id === test); if (!t?.src || !LIB3) return null;
  if (t.src.startsWith("p:")) return LIB3.poses.find((p) => p.id === t.src!.slice(2)) ?? null;
  const [id, i] = t.src.split("@"), a = LIB3.anims.find((q) => q.id === id); if (!a) return null; const k = a.keys[Math.min(a.keys.length - 1, +i)]; return k ? k[1] : null;
}
// the rig in a test pose at a camera angle (Standing = no pose)
export function posedRig(r: Rig, test: string, cam: number): Rig { const p = poseOf(test), base = { ...r, pose: {}, fw: {}, z: {}, root: undefined }; return { ...(p ? libPoseRig(base, p) : base), view: cam }; }
// where a part points in a test pose at a camera - the posing is slow (hands on knees: an IK search), and the point card asked for every test pose x
// camera on each redraw (30+ s after a click); it only changes with the skeleton, so it is kept per bones list
const poseCache = new WeakMap<object, Map<string, Rig>>();
function testPlace(r: Rig, test: string, cam: number, part: Id) {
  let m = poseCache.get(r.bones); if (!m) { m = new Map(); poseCache.set(r.bones, m); }
  const key = test + "|" + r.view; let q = m.get(key); if (!q) { q = posedRig(r, test, cam); m.set(key, q); }      // the pose does not depend on the camera (posedRig sets the view after posing)
  return placeOf({ ...q, parts: r.parts, view: cam }, part);
}
function showTest(charId: Id, test: string, cam: number) {
  const st = U(), s0 = S().doc.scene, r = rigOf(s0.nodes[charId]); if (!r) return;
  if (!st.backup || st.backup.char !== charId) U().set({ backup: { char: charId, rig: { pose: r.pose, fw: r.fw, z: r.z, view: r.view, root: r.root, pitch: r.pitch } } });
  U().set({ test, cam, key: null });
  S().setScene(setRig(setEd(s0, charId, null), charId, (q) => posedRig(q, test, cam)), "360 Angle Creator: " + (TESTS.find((t) => t.id === test)?.n ?? test) + " at " + cam + "°");
}
function restoreBackup() {
  const b = U().backup; U().set({ backup: null, key: null }); const s0 = S().doc.scene; if (!s0.nodes[b?.char ?? ""] && !b) return;
  let s = s0; for (const n of Object.values(s.nodes)) if (rigOf(n)?.a3ed) s = setEd(s, n.id, null);
  if (b && s.nodes[b.char]) s = setRig(s, b.char, (r) => ({ ...r, ...b.rig }));
  if (s !== s0) S().setScene(s, "360 Angle Creator closed (the character's own pose back)");
}
// pick a point = the part shows exactly that point (the camera turns to its column); edits go there
function pick(charId: Id, part: Id, key: string) { U().set({ part, key }); edit((s) => setEd(ensurePad(s, charId, part), charId, { part, key }), "360: " + pointName(key)); }

// ---- small pictures ----
const colorOf = (p: unknown): string => { const q = p as { type?: string; color?: string; stops?: { color: string }[] } | null | undefined; return !q ? "none" : q.type === "solid" ? q.color ?? "#999" : q.stops?.[0]?.color ?? q.color ?? "#999"; };
function PointThumb({ sc, part, k, box }: { sc: Scene; part: Id; k: string; box: [number, number, number, number] }) {
  const list = pointShapes(sc, part, k);
  return <svg viewBox={box.join(" ")} className="a3-th">{list.map((p, i) => <path key={i} d={p.d} transform={`matrix(${p.M.join(" ")})`} fill={colorOf(p.fill)} stroke={colorOf(p.stroke)} strokeWidth={(p.stroke as { width?: number } | undefined)?.width ?? 0} vectorEffect="non-scaling-stroke" fillRule="evenodd" />)}</svg>;
}
function partBox(sc: Scene, part: Id, keys: string[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const k of keys) for (const p of pointShapes(sc, part, k)) { const nums = p.d.match(/-?\d*\.?\d+(e-?\d+)?/g)?.map(Number) ?? []; for (let i = 0; i + 1 < nums.length; i += 2) { const [X, Y] = affApply(p.M as Aff, nums[i], nums[i + 1]); x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); } }
  if (!(x1 > x0)) return [0, 0, 10, 10]; const m = Math.max(x1 - x0, y1 - y0) * 0.08; return [x0 - m, y0 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m];
}
// the whole character in a test pose at a camera (the pose check cells)
export function poseThumb(sc: Scene, charId: Id, test: string, cam: number): string {
  const mesh = skinMode.mesh; skinMode.mesh = false;      // the canvas bends skinned parts on the GPU (a warp); a picture needs the bent outline: the same bend on the CPU
  let s1: Scene; try { s1 = applyRigs(setRig(sc, charId, (r) => { const { a3ed: _e, ...q } = posedRig(r, test, cam); void _e; return q as Rig; })); } finally { skinMode.mesh = mesh; }
  const { paths, box } = charShapes(s1, charId);
  if (!box) return ""; const w = box.x1 - box.x0, h = box.y1 - box.y0, m = Math.max(w, h) * 0.05, sz = Math.max(w, h) + 2 * m, cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  const e = (t: string) => t.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);
  return "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${cx - sz / 2} ${cy - sz / 2} ${sz} ${sz}">` + paths.map((p, i) => (p.clip && !p.clipOut ? `<clipPath id="c${i}"><path d="${e(p.clip)}"/></clipPath>` : "") + `<path d="${e(p.d)}" fill="${e(p.fill)}" fill-rule="${p.ev ? "evenodd" : "nonzero"}" stroke="${e(p.stroke)}" stroke-width="${p.w}"${p.clip && !p.clipOut ? ` clip-path="url(#c${i})"` : ""}/>`).join("") + "</svg>");
}
const STATE_TAG: Record<PtState, string> = { edited: "✎ edited", gen: "gen", drawn: "drawn", auto: "auto" };
function partName(sc: Scene, r: Rig, part: Id) { const p = r.parts.find((q) => q.node === part), b = p && r.bones.find((q) => q.id === p.bone); return (sc.nodes[part]?.name ?? part) + (b ? " · " + (b.name ?? b.id) : ""); }

// ---- the pad: columns × rows, each point a thumbnail with its state; click = edit that point ----
function Pad({ charId, part }: { charId: Id; part: Id }) {
  const sc = useApp((s) => s.doc.scene), key = useA360((q) => q.key), pad = padOf(sc, charId, part);
  const layout = pad?.layout ?? "std", C = colsOf(layout), R = rowsOf(layout), keys = C.flatMap((c) => R.map((r) => akey(c, r)));
  const box = useMemo(() => partBox(sc, part, keys), [sc, part, layout]);      // eslint-disable-line react-hooks/exhaustive-deps
  const r = rigOf(sc.nodes[charId])!, now = key ? null : placeOf(r, part);
  return <div className="a3-padwrap"><table className="a3-pad" data-a3pad={part}><thead><tr><th />{C.map((c) => <th key={c}>{colName(c)}</th>)}</tr></thead>
    <tbody>{R.map((rw) => <tr key={rw}><th>{rowName(rw)}</th>{C.map((c) => { const k = akey(c, rw), st = pointState(sc, charId, part, k), on = key === k, here = !!now && nearestPoint(pad ?? { layout, method: "smooth", pts: {} }, now[0], now[1]) === k;
      return <td key={k}><button data-a3pt={k} className={"a3-cell " + st + (on ? " on" : "") + (here ? " here" : "")} title={pointName(k) + " - " + STATE_TAG[st] + (here ? " (the pose uses this point now)" : "")} onClick={() => pick(charId, part, k)}>
        <PointThumb sc={sc} part={part} k={k} box={box} /><i>{st === "auto" ? "auto" : st === "edited" ? "✎" : st}</i></button></td>; })}</tr>)}</tbody></table>
    <p className="dim a3-pad-note">Left side (180°–360°) = these mirrored. {now ? <>The test pose uses <b>{pointName(nearestPoint(pad ?? { layout, method: "smooth", pts: {} }, now[0], now[1]))}</b> (ringed).</> : null}</p></div>;
}
function Num({ label, v, set, suffix }: { label: string; v: number; set: (v: number) => void; suffix?: string }) {
  const [t, setT] = useState(String(+v.toFixed(2))); useEffect(() => setT(String(+v.toFixed(2))), [v]);
  return <label className="h3-num"><span>{label}</span><input type="number" value={t} onChange={(e) => setT(e.target.value)} onBlur={() => { const n = parseFloat(t); if (Number.isFinite(n) && n !== v) set(n); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />{suffix ? <i>{suffix}</i> : null}</label>;
}

// ---- the point card (what this point holds) ----
// the test poses that use this point - worked out one test pose at a time after the card shows (the first time takes a few seconds: the
// sit / kneel poses fit the hands on the knees), so a click on a point never freezes the window
type Used = { t: typeof TESTS[number]; c: number }[];
function useUsed(r: Rig, pad: NonNullable<ReturnType<typeof padOf>>, part: Id, k: string): Used | null {
  const [v, setV] = useState<Used | null>(null);
  useEffect(() => {
    let alive = true, i = 0; const out: Used = []; setV(null);
    const step = () => { if (!alive) return; const t = TESTS[i++]; if (!t) { setV(out); return; }
      for (const c of CAMS) { const pl = testPlace(r, t.id, c, part); if (pl && nearestPoint(pad, pl[0], pl[1]) === k) out.push({ t, c }); }
      setTimeout(step, 0); };
    const h = setTimeout(step, 30); return () => { alive = false; clearTimeout(h); };
  }, [r.bones, r.parts, r.view, pad, part, k]);      // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}
function PointCard({ charId, part, k }: { charId: Id; part: Id; k: string }) {
  const sc = useApp((s) => s.doc.scene), tool = useA360((q) => q.tool), pad = padOf(sc, charId, part); if (!pad) return null;
  const r = rigOf(sc.nodes[charId])!, pt = pad.pts[k] ?? {}, st = pointState(sc, charId, part, k), o = xfPoint(pad, k), others = r.parts.filter((p) => p.node !== part && sc.nodes[p.node]);
  const up = pt.xf?.u ?? 0, setV = (patch: Record<string, number>) => edit((s) => setXf(s, charId, part, k, { x: o.x, y: o.y, r: o.r, sx: o.sx, sy: o.sy, h: o.h, ...(up ? { u: up } : {}), ...patch }), "360 Transform");
  const used = useUsed(r, pad, part, k);
  return <div className="a3-card" data-a3card={k}>
    <div className="a3-card-h"><b>{pointName(k)}</b> <span className={"a3-tag " + st}>{(pt.m ?? pad.method) === "sprite" ? "🃏 Sprite" : "〰 Smooth"} · {STATE_TAG[st]}</span></div>
    <label className="a3-row"><span>Method here</span><select data-a3="pmethod" value={pt.m ?? ""} onChange={(e) => edit((s) => setMethod(s, charId, part, (e.target.value || pad.method) as AMethod, k), "360 method here")}><option value="">as the part ({pad.method === "sprite" ? "Sprite" : "Smooth"})</option><option value="smooth">〰 Smooth (path morph)</option><option value="sprite">🃏 Sprite (swap)</option></select></label>
    <div className="a3-row"><span>Paths</span><span className="dim">{st === "edited" ? "pen-edited / drawn here" : st === "gen" ? "generated (⚡)" : st === "drawn" ? "a drawing of its own" : "the character's own (auto turn)"}</span>
      <button className="mini" data-a3b="revert" disabled={st !== "edited"} title="⟲ The paths back to what ⚡ Generate made (or the auto turn)" onClick={() => edit((s) => revertDrawing(s, charId, part, k), "360: paths back")}>⟲ Back</button></div>
    {tool === "xf" || tool === "pen" || tool === "draw" ? <div className="h3-nums a3-xf">
      <Num label="Move X" v={o.x} set={(v) => setV({ x: v })} /><Num label="Move Y" v={o.y} set={(v) => setV({ y: v })} /><Num label="Turn" v={o.r} suffix="°" set={(v) => setV({ r: v })} />
      <Num label="Width" v={o.sx * 100} suffix="%" set={(v) => setV({ sx: v / 100 })} /><Num label="Height" v={o.sy * 100} suffix="%" set={(v) => setV({ sy: v / 100 })} />
      <label className="h3-chk"><input type="checkbox" data-a3="hide" checked={o.h >= 0.5} onChange={(e) => setV({ h: e.target.checked ? 1 : 0 })} /> Hide here</label>
      <label className="a3-row" title={(pt.w ?? 1) < 1 ? "Upright: what this point shows stands on the screen as you set it (Move / Turn are on the screen), whatever way the bone turns while the pose passes through - e.g. a foot standing on its toes behind a kneeling knee" : "Upright works on a point with a Weight below 1 (it shows there by itself, no blending)"}><span>Upright</span><select data-a3="upright" value={up} disabled={(pt.w ?? 1) >= 1 && !up} onChange={(e) => setV({ u: +e.target.value })}><option value={0}>off (turns with its bone)</option><option value={1}>upright, from its own joint</option><option value={2}>upright, from the joint above (a foot from the knee)</option></select></label>
      <button className="mini" data-a3b="xf-reset" disabled={!pt.xf && !pt.dv} title="Transform and lattice of this point back to nothing (the drawing stays)" onClick={() => edit((s) => resetPoint(s, charId, part, k), "360 reset point")}>↺ Reset point</button></div> : null}
    {tool === "ffd" ? <div className="a3-row"><span>Deform</span><span className="dim">{gridOfPad(pad) === "p" ? "Perspective" : `${gridOfPad(pad)}×${gridOfPad(pad)}`} lattice{pt.dv ? " · bent here" : ""} (blends with the neighbours)</span><button className="mini" data-a3b="dv-reset" disabled={!pt.dv} onClick={() => edit((s) => setDv(s, charId, part, k, null), "360 deform reset")}>↺</button></div> : null}
    {tool === "layer" ? <label className="a3-row"><span>Layer</span><select data-a3="lay-rel" value={pt.lay?.rel ?? ""} onChange={(e) => { const rel = e.target.value as "above" | "below" | ""; edit((s) => setLay(s, charId, part, k, rel ? { rel, part: pt.lay?.part ?? others[0]?.node } : null), "360 layer"); }}><option value="">drawing's order</option><option value="above">above</option><option value="below">behind</option></select>
      {pt.lay ? <select data-a3="lay-part" value={pt.lay.part} onChange={(e) => edit((s) => setLay(s, charId, part, k, { rel: pt.lay!.rel, part: e.target.value }), "360 layer")}>{others.map((p) => <option key={p.node} value={p.node}>{sc.nodes[p.node]?.name}</option>)}</select> : null}</label> : null}
    {tool === "mask" ? <label className="a3-row"><span>Mask</span><select data-a3="mask" value={pad.mask?.by ?? ""} onChange={(e) => edit((s) => setMask(s, charId, part, e.target.value ? { by: e.target.value, out: pad.mask?.out } : null), "360 mask")}><option value="">off</option>{others.map((p) => <option key={p.node} value={p.node}>clipped by {sc.nodes[p.node]?.name}</option>)}</select>
      {pad.mask ? <label className="h3-chk"><input type="checkbox" checked={!!pad.mask.out} onChange={(e) => edit((s) => setMask(s, charId, part, { by: pad.mask!.by, out: e.target.checked }), "360 mask")} /> outside</label> : null}</label> : null}
    {(pt.m ?? pad.method) === "sprite" ? <label className="h3-q h3-weight"><span>⚖ Weight</span><input type="range" min={20} max={400} step={5} value={Math.round((pt.w ?? 1) * 100)} data-a3="weight" onChange={(e) => edit((s) => setWeight(s, charId, part, k, +e.target.value / 100), "360 weight")} /><b>{Math.round((pt.w ?? 1) * 100)}%</b></label> : null}
    <div className="a3-used"><span>Used by these test poses</span>{used === null ? <i className="dim"> working it out…</i> : used.length ? used.slice(0, 12).map((u) => <button key={u.t.id + u.c} className="mini" data-a3used={u.t.id + "@" + u.c} onClick={() => showTest(charId, u.t.id, u.c)}>{u.t.n} {u.c}°</button>) : <i className="dim"> none of them</i>}</div>
  </div>;
}

// ---- ▶ Pose check: 7 test poses × 5 cameras; ✓ / ✗ per cell (kept in the rig); click a picture = show that pose ----
function PoseCheck({ charId }: { charId: Id }) {
  const sc = useApp((s) => s.doc.scene), r = rigOf(sc.nodes[charId])!, chk = r.a3chk ?? {}, [pics, setPics] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false);
  const run = () => { setBusy(true); const base = S().doc.scene, out: Record<string, string> = {}, cells = TESTS.flatMap((t) => CAMS.map((c) => [t.id, c] as const)); let i = 0;
    const step = () => { for (let n = 0; n < 3 && i < cells.length; n++, i++) { const [t, c] = cells[i]; out[t + "@" + c] = poseThumb(base, charId, t, c); } setPics({ ...out }); if (i < cells.length) setTimeout(step, 0); else setBusy(false); }; step(); };
  useEffect(() => { void libReady().then(run); }, []);      // eslint-disable-line react-hooks/exhaustive-deps
  const mark = (k: string, v: string | null) => edit((s) => setRig(s, charId, (q) => { const m = { ...(q.a3chk ?? {}) }; if (v) m[k] = v; else delete m[k]; return { ...q, a3chk: m }; }), "Pose check mark");
  const bad = Object.values(chk).filter((v) => v === "bad").length, ok = Object.values(chk).filter((v) => v === "ok").length;
  return <div className="a3-chk" data-a3="posecheck">
    <div className="row wrap"><b>▶ Pose check</b><span className="dim"> {ok} ✓ · {bad} ✗ · {TESTS.length * CAMS.length - ok - bad} not marked</span><button className="mini" data-a3b="chk-run" disabled={busy} onClick={run}>{busy ? "…" : "⟳ Again"}</button><button className="mini" data-a3b="chk-close" onClick={() => U().set({ chk: false })}>✕</button></div>
    <table className="a3-chkgrid"><thead><tr><th />{CAMS.map((c) => <th key={c}>{c}°</th>)}</tr></thead><tbody>{TESTS.map((t) => <tr key={t.id}><th>{t.n}</th>{CAMS.map((c) => { const k = t.id + "@" + c, v = chk[k];
      return <td key={c} className={v ?? ""}><button className="a3-chkpic" data-a3cell={k} title={`${t.n} at ${c}° - click: show it on the canvas`} onClick={() => showTest(charId, t.id, c)}>{pics[k] ? <img alt="" src={pics[k]} /> : <i>…</i>}</button>
        <span className="a3-chkbtns"><button data-a3ok={k} className={v === "ok" ? "on" : ""} title="Right" onClick={() => mark(k, v === "ok" ? null : "ok")}>✓</button><button data-a3bad={k} className={v === "bad" ? "on" : ""} title="Wrong - fix it in this pose" onClick={() => mark(k, v === "bad" ? null : "bad")}>✗</button></span></td>; })}</tr>)}</tbody></table>
    <p className="dim">Mark each cell. For a ✗: click it (the canvas shows that pose and camera), pick the wrong part, then its ringed point, and fix it.</p>
  </div>;
}

// ---- the window ----
export function Angle360Panel() {
  const sc = useApp((s) => s.doc.scene), ui = useA360(), charId = charNow(sc), fileRef = useRef<HTMLInputElement>(null), [, setLib] = useState(0);
  useEffect(() => { void libReady().then(() => setLib(1)); return () => { stopDraw(); restoreBackup(); }; }, []);
  useEffect(() => { if (ui.tool === "draw" && ui.part && ui.key) startDraw(); else stopDraw(); }, [ui.tool, ui.part, ui.key]);
  if (!charId) return <div className="a3"><p className="dim">Select a character (a person skeleton with parts).</p></div>;
  const r = rigOf(sc.nodes[charId])!, parts = r.parts.filter((p) => sc.nodes[p.node]), part = ui.part && sc.nodes[ui.part] ? ui.part : null, pad = part ? padOf(sc, charId, part) : null, k = ui.key;
  const test = TESTS.find((t) => t.id === ui.test) ?? TESTS[0];
  const toolBtn = (t: A3Tool, label: string, tip: string) => <button key={t} data-a3tool={t} className={"mini" + (ui.tool === t ? " on" : "")} title={tip} onClick={() => {
    U().set({ tool: t });
    if (t === "pen") { if (!part || !k) { S().say("Pick a part and a point first"); return; } const sh = shapesOf(S().doc.scene, part)[0]; if (sh) S().select([sh.id]); setCharMode("edit"); S().setTool("direct"); S().say("✒ Edit the part's points (Edit points / Pen / Curvature): the change goes into " + pointName(k) + " only"); }
    else if (t === "draw") { if (!part || !k) { S().say("Pick a part and a point first"); return; } setCharMode("edit"); S().setTool("pen"); S().say("✎ Draw with the Pen / Brush: new strokes go into " + (sc.nodes[part]?.name ?? "the part") + ", shown only at " + pointName(k)); }
    else { setCharMode("pose"); S().setTool("a360"); if (S().selection.some((q) => S().doc.scene.nodes[q]?.kind === "shape")) S().select([charId]); }      // back from ✒ Pen: the part's path was left selected (a blue box on the canvas)
  }}>{label}</button>;
  const preview = () => { const base = setEd(S().doc.scene, charId, null), t0 = performance.now(); U().set({ key: null }); const tick = (t: number) => { const u = (t - t0) / 3600; if (u >= 1) { S().preview(base); return; } S().preview(setRig(base, charId, (q) => ({ ...q, view: (u * 360) % 360 }))); requestAnimationFrame(tick); }; requestAnimationFrame(tick); };
  const save = () => { const blob = new Blob([JSON.stringify(exportProfile(S().doc.scene, charId))], { type: "application/json" }), a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = (sc.nodes[charId]?.name ?? "character") + "-360-profile.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  const load = (f: File) => { void f.text().then((t) => { try { const res = importProfile(S().doc.scene, charId, JSON.parse(t) as A3Profile); if (!res.n) S().say("No parts of this character in that profile"); else { S().setScene(res.scene, "Load 360 profile"); S().say(`360 profile loaded: ${res.n} parts`); } } catch { S().say("That file is not a 360 profile"); } }); };
  const genAll = () => edit((s) => generate(s, charId, parts.map((p) => p.node)), "⚡ Generate all angle points");
  const mirrorAll = () => edit((s) => { let o = s; for (const p of parts) { const b = r.bones.find((q) => q.id === p.bone); if (b?.side !== "R" || !padOf(o, charId, p.node)) continue; const tw = twinPart(o, charId, p.node); if (tw) o = mirrorPart(o, charId, p.node, tw); } return o; }, "⇋ Mirror right → left");
  return <div className="a3" data-a3-char={charId}>
    <div className="a3-top row wrap"><label>Test pose <select data-a3="test" value={test.id} onChange={(e) => showTest(charId, e.target.value, ui.cam)}>{TESTS.map((t) => <option key={t.id} value={t.id}>{t.n}</option>)}</select></label>
      <label>Camera <select data-a3="cam" value={ui.cam} onChange={(e) => showTest(charId, ui.test, +e.target.value)}>{[...CAMS, 225, 270, 315].map((c) => <option key={c} value={c}>{c}°</option>)}</select></label>
      <button className="mini" data-a3b="preview" title="⏵ Turn him round once in this pose (nothing is stored)" onClick={preview}>⏵ Preview turn</button>
      {ui.backup ? <button className="mini" data-a3b="ownpose" title="The character's own pose and view back" onClick={restoreBackup}>↩ Own pose</button> : null}</div>
    <div className="a3-body">
      <div className="a3-parts"><b>Parts</b>{parts.map((p) => { const pd = padOf(sc, charId, p.node), ed = pd ? Object.keys(pd.pts).filter((q) => pointState(sc, charId, p.node, q) === "edited").length : 0;
        return <button key={p.node} data-a3part={p.bone} className={"a3-part" + (part === p.node ? " on" : "")} onClick={() => { U().set({ part: p.node, key: null }); edit((s) => setEd(s, charId, null), "360: " + sc.nodes[p.node]?.name); S().select([p.node]); }}>
          <span>{partName(sc, r, p.node)}</span><i className={pd ? (ed ? "edited" : "gen") : "auto"}>{pd ? (ed ? `✎ ${ed} edited` : Object.keys(pd.pts).length ? "gen" : "pad") : "auto"}</i></button>; })}
        <button className="mini a3-big" data-a3b="gen-all" title="⚡ Every part's angle points get their first drawing from the front art (the auto turn becomes the FIRST drawing of each point, not the final one). Edited points are kept." onClick={genAll}>⚡ Generate all angle points</button>
        <button className="mini" data-a3b="mirror-all" title="⇋ Every right part's pad onto its left twin (drawings flipped)" onClick={mirrorAll}>⇋ Mirror right → left</button>
        <button className="mini" data-a3b="posecheck" onClick={() => U().set({ chk: !ui.chk })}>▶ Pose check…</button>
        <div className="row wrap"><button className="mini" data-a3b="save" title="⤓ Save every pad + point drawing to a file" onClick={save}>⤓ Save profile</button><button className="mini" data-a3b="load" onClick={() => fileRef.current?.click()}>⤒ Load</button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f); e.target.value = ""; }} /></div>
      </div>
      <div className="a3-main">
        {ui.chk ? <PoseCheck charId={charId} /> : null}
        {!part ? <p className="dim">Pick a part on the left (or click it on the canvas with the 🔄 tool).</p> : <>
          <div className="a3-ptitle"><b>{partName(sc, r, part)}</b>{pad ? null : <span className="dim"> - no pad yet: it shows the character's own turn.</span>}</div>
          <div className="row wrap a3-method"><span>Method:</span>{(["sprite", "smooth"] as AMethod[]).map((m) => <button key={m} data-a3method={m} className={"mini" + ((pad?.method ?? "smooth") === m ? " on" : "")} title={m === "sprite" ? "🃏 Sprite: a drawing swapped in at the point (Weight = where it switches)" : "〰 Smooth: the paths morph point by point between angle points (edit them with the Pen and the FFD)"} onClick={() => edit((s) => setMethod(ensurePad(s, charId, part), charId, part, m, null), "360 method")}>{m === "sprite" ? "🃏 Sprite (swap)" : "〰 Smooth (path morph)"}</button>)}</div>
          <div className="row wrap a3-tools">{toolBtn("xf", "⤢ Transform", "Drag the part on the canvas = move it at this point (Shift = turn, Alt = size)")}{toolBtn("ffd", "▦ Deform", "FFD lattice: drag its handles on the canvas")}{toolBtn("pen", "✒ Pen", "Edit the part's paths at this point (Edit points, add / delete points, curvature)")}{toolBtn("draw", "✎ Draw", "New strokes go into the part, only at this point")}{toolBtn("layer", "☰ Layer", "Above / behind another part at this point")}{toolBtn("mask", "◐ Mask", "Clip the part by another part")}
            <label className="h3-chk"><input type="checkbox" data-a3="onion" checked={ui.onion} onChange={(e) => U().set({ onion: e.target.checked })} /> 👻 Onion</label></div>
          {ui.tool === "ffd" && pad ? <div className="row wrap h3-grids">{([2, 3, 4, "p"] as HGrid[]).map((g) => <button key={String(g)} data-a3grid={String(g)} className={"mini" + (gridOfPad(pad) === g ? " on" : "")} onClick={() => edit((s) => setGrid(s, charId, part, g), "360 lattice")}>{g === "p" ? "Perspective" : `${g}×${g}`}</button>)}</div> : null}
          <div className="row wrap a3-layouts">{A3_LAYOUTS.map((l: ALayout) => <button key={l} data-a3layout={l} className={"mini" + ((pad?.layout ?? "std") === l ? " on" : "")} onClick={() => edit((s) => setLayout(ensurePad(s, charId, part), charId, part, l), "360 layout")}>{A3_LAYOUT_NAME[l]}</button>)}</div>
          <Pad charId={charId} part={part} />
          <div className="h3-tools row wrap">
            <button className="mini" data-a3b="copy" disabled={!k} onClick={() => U().set({ clip: copyPoint(S().doc.scene, charId, part, k!) })}>⧉ Copy</button>
            <button className="mini" data-a3b="paste" disabled={!k || !ui.clip} onClick={() => edit((s) => pastePoint(s, charId, part, k!, ui.clip!), "360 paste")}>📋 Paste</button>
            <button className="mini" data-a3b="mirror" disabled={!pad || !twinPart(sc, charId, part)} title="⇋ This part's pad onto its twin (Foot R → Foot L)" onClick={() => edit((s) => mirrorPart(s, charId, part, twinPart(s, charId, part)!), "360 mirror part")}>⇋ Mirror</button>
            <button className="mini" data-a3b="average" disabled={!k} title="≈ The mix of its neighbours" onClick={() => edit((s) => averagePoint(s, charId, part, k!), "360 average")}>≈ Average</button>
            <button className="mini" data-a3b="clear" disabled={!k} title="✕ The point back to auto (its drawing and settings removed)" onClick={() => edit((s) => clearPoint(s, charId, part, k!), "360 clear point")}>✕ Clear</button>
            <button className="mini" data-a3b="leave" disabled={!k} title="Stop editing the point: the part follows the pose again" onClick={() => { U().set({ key: null }); edit((s) => setEd(s, charId, null), "360: follow the pose"); }}>⏏ Follow pose</button>
            <button className="mini danger" data-a3b="discard" disabled={!pad} title="Remove this part's pad (the drawing stays)" onClick={() => { U().set({ key: null }); edit((s) => discardPad(setEd(s, charId, null), charId, part), "Discard 360 pad"); }}>Discard pad</button>
          </div>
          {k && pad ? <PointCard charId={charId} part={part} k={k} /> : <p className="dim">Click a point on the pad to edit it; the canvas shows the part at that point.</p>}
        </>}
      </div>
    </div>
  </div>;
}

// ---- ✎ Draw: strokes drawn while Draw is on go into the part at the point ----
let known: Set<Id> | null = null, unsub: (() => void) | null = null;
function startDraw() {
  if (unsub) return; known = new Set(Object.keys(S().doc.scene.nodes));
  const check = () => setTimeout(() => {
    const st = U(), s = S().doc.scene, charId = charNow(s); if (!known || !st.part || !st.key || !charId || st.tool !== "draw") return;
    const fresh = s.root.filter((id) => !known!.has(id) && s.nodes[id]?.kind === "shape");
    if (fresh.length) { S().setScene(drawInto(s, charId, st.part, st.key, fresh), "Draw into " + pointName(st.key)); S().say(`${fresh.length} stroke${fresh.length > 1 ? "s" : ""} added to ${s.nodes[st.part]?.name}, only at ${pointName(st.key)}`); }
    known = new Set(Object.keys(S().doc.scene.nodes));
  }, 40);
  window.addEventListener("pointerup", check); window.addEventListener("keyup", check);
  unsub = () => { window.removeEventListener("pointerup", check); window.removeEventListener("keyup", check); };
}
function stopDraw() { unsub?.(); unsub = null; known = null; }

// ---- the 🔄 canvas tool: click a part = pick it; at a point: drag = move (Shift = turn, Alt = size), or the lattice handles (Deform) ----
function boxOf(sc: Scene, id: Id): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (q: Id, d: number) => { const n = sc.nodes[q]; if (!n || n.visible === false || d > 12) return; if (n.kind === "group") { n.children.forEach((c) => walk(c, d + 1)); return; } if (n.kind !== "shape") return; const b = geomBox(n.geom), W = worldAff(sc, n); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [X, Y] = affApply(W, x, y); x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); } };
  walk(id, 0); return x1 > x0 ? { x0, y0, x1, y1 } : null;
}
const affMul2 = affMul;
// the part's lattice at the point: box (part space, of the point's own drawing) + handles in canvas space
export function latticeNow(sc: Scene, charId: Id, part: Id, key: string) {
  const pad = padOf(sc, charId, part), n = sc.nodes[part]; if (!pad || !n) return null;
  const [bx, by, bw0, bh0] = partBox(sc, part, [key]), m = Math.max(bw0, bh0) * 0.08 / 1.16, x0 = bx + m, y0 = by + m, bw = bw0 - 2 * m, bh = bh0 - 2 * m; if (!(bw > 0 && bh > 0)) return null;
  const g = gridOfPad(pad), dv = dvPoint(pad, key), W = worldAff(sc, n), Wi = affInv(W);
  const at = (u: number, v: number) => { const d = latticeAt(g, dv, u, v); return affApply(W, x0 + (u + d[0]) * bw, y0 + (v + d[1]) * bh); };
  const pts = restHandles(g).map(([u, v], k) => affApply(W, x0 + (u + dv[2 * k]) * bw, y0 + (v + dv[2 * k + 1]) * bh));
  return { g, dv, pts, at, toBox: (wx: number, wy: number): [number, number] => { const [X, Y] = affApply(Wi, wx, wy); return [(X - x0) / bw, (Y - y0) / bh]; } };
}
export function angle360Tool(): ToolHandler {
  let hd: { base: Scene; charId: Id; part: Id; key: string; k: number; dv: number[]; toBox: (x: number, y: number) => [number, number]; rest: [number, number] } | null = null;
  let drag: { base: Scene; charId: Id; part: Id; key: string; x0: number; y0: number; cx: number; cy: number; o: ReturnType<typeof xfPoint>; mode: "move" | "turn" | "size"; Li: Aff } | null = null;
  return {
    down(p) {
      const sc = S().doc.scene, charId = charNow(sc); if (!charId) return; const st = U(), r = rigOf(sc.nodes[charId])!;
      if (st.tool === "ffd" && st.part && st.key) { const L = latticeNow(sc, charId, st.part, st.key), k = L ? L.pts.findIndex(([X, Y]) => Math.hypot(X - p.wx, Y - p.wy) < 9 / (p.zoom || 1)) : -1; if (L && k >= 0) { hd = { base: sc, charId, part: st.part, key: st.key, k, dv: L.dv, toBox: L.toBox, rest: restHandles(L.g)[k] }; return; } }
      // the part under the cursor (the smallest box)
      let best: Id | null = null, ba = Infinity;
      for (const q of r.parts) { const b = sc.nodes[q.node] ? boxOf(sc, q.node) : null; if (!b || p.wx < b.x0 || p.wx > b.x1 || p.wy < b.y0 || p.wy > b.y1) continue; const a = (b.x1 - b.x0) * (b.y1 - b.y0); if (a < ba) { ba = a; best = q.node; } }
      if (!best) return;
      if (best !== st.part) { U().set({ part: best, key: null }); S().select([best]); S().setScene(setEd(sc, charId, null), "360: " + sc.nodes[best]?.name); return; }
      if (!st.key || st.tool !== "xf") { if (!st.key) S().say("Pick a point on the 360 Angle Creator's pad (the ringed one is the pose's)"); return; }
      const b = boxOf(sc, best)!, pad = padOf(sc, charId, best), n = sc.nodes[best]; if (!pad || !n) return;
      const W = worldAff(sc, n); drag = { base: sc, charId, part: best, key: st.key, x0: p.wx, y0: p.wy, cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, o: xfPoint(pad, st.key), mode: p.shift ? "turn" : p.alt ? "size" : "move", Li: affInv([W[0], W[1], W[2], W[3], 0, 0]) };
    },
    move(p) {
      if (hd && p.buttons) { const [u, v] = hd.toBox(p.wx, p.wy), dv = [...hd.dv]; dv[2 * hd.k] = u - hd.rest[0]; dv[2 * hd.k + 1] = v - hd.rest[1]; S().preview(setDv(hd.base, hd.charId, hd.part, hd.key, dv)); return; }
      const d = drag; if (!d || !p.buttons) return; const o = d.o;
      const u = padOf(d.base, d.charId, d.part)?.pts[d.key]?.xf?.u, ku = u ? { u } : {};      // an Upright point: keep it upright, its move is on the screen
      if (d.mode === "move") { const [dx, dy] = u ? [p.wx - d.x0, p.wy - d.y0] : affApply(d.Li, p.wx - d.x0, p.wy - d.y0); S().preview(setXf(d.base, d.charId, d.part, d.key, { ...o, ...ku, x: o.x + dx * (u ? 1 : o.sx), y: o.y + dy * (u ? 1 : o.sy) })); return; }
      if (d.mode === "turn") { const a0 = Math.atan2(d.y0 - d.cy, d.x0 - d.cx), a1 = Math.atan2(p.wy - d.cy, p.wx - d.cx); S().preview(setXf(d.base, d.charId, d.part, d.key, { ...o, ...ku, r: o.r + ((a1 - a0) * 180) / Math.PI })); return; }
      const k = Math.max(0.05, Math.hypot(p.wx - d.cx, p.wy - d.cy) / Math.max(1e-3, Math.hypot(d.x0 - d.cx, d.y0 - d.cy))); S().preview(setXf(d.base, d.charId, d.part, d.key, { ...o, ...ku, sx: o.sx * k, sy: o.sy * k }));
    },
    up() { if (hd) { S().commitFrom(hd.base, "360 deform at " + pointName(hd.key)); hd = null; return; } if (drag) { S().commitFrom(drag.base, "360 Transform at " + pointName(drag.key)); drag = null; } },
    overlay(x, px) {
      const sc = S().doc.scene, charId = charNow(sc), st = U(); if (!charId || !st.part || !sc.nodes[st.part]) return; const n = sc.nodes[st.part];
      if (st.onion && st.key) {      // the neighbouring points' drawings, faint and dashed (same place)
        const pad = padOf(sc, charId, st.part); if (pad) {
          const [c, rw] = aparse(st.key), C = colsOf(pad.layout), i = C.indexOf(c), W = worldAff(sc, n), nb = [C[i - 1], C[i + 1]].filter((q) => q !== undefined).map((q) => akey(q, rw));
          x.save(); x.strokeStyle = "rgba(90,160,255,.7)";
          for (const k of nb) for (const s of pointShapes(sc, st.part, k)) { const M = affMul2(W, s.M as Aff); x.save(); x.transform(M[0], M[1], M[2], M[3], M[4], M[5]); const sk = Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])) || 1; x.lineWidth = px / sk; x.setLineDash([(4 * px) / sk, (3 * px) / sk]); x.stroke(new Path2D(s.d)); x.restore(); }
          x.restore();
        }
      }
      const L = st.tool === "ffd" && st.key ? latticeNow(sc, charId, st.part, st.key) : null;
      if (L) {
        const lines = L.g === "p" ? [0, 1] : Array.from({ length: L.g }, (_, i) => i / ((L.g as number) - 1));
        x.save(); x.strokeStyle = "rgba(255,138,216,.85)"; x.lineWidth = px;
        for (const c of lines) for (const dir of [0, 1]) { x.beginPath(); for (let s = 0; s <= 16; s++) { const [X, Y] = dir ? L.at(c, s / 16) : L.at(s / 16, c); if (s) x.lineTo(X, Y); else x.moveTo(X, Y); } x.stroke(); }
        x.fillStyle = "#fff"; x.strokeStyle = "#e0469e"; for (const [X, Y] of L.pts) { x.beginPath(); x.rect(X - 4 * px, Y - 4 * px, 8 * px, 8 * px); x.fill(); x.stroke(); }
        x.restore(); return;
      }
      const b = boxOf(sc, st.part); if (b) { x.save(); x.strokeStyle = "#ff8ad8"; x.lineWidth = 1.5 * px; x.setLineDash([]); x.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); x.restore(); }
    },
    busy: () => true,
    cancel() { if (hd) { S().preview(hd.base); hd = null; } if (drag) { S().preview(drag.base); drag = null; } },
    hint: () => { const st = U(); return !st.part ? "🔄 Click a part (or pick it in the 360 Angle Creator)" : !st.key ? "🔄 Pick a point on the pad (the ringed one is the pose's)" : st.tool === "ffd" ? "🔄 " + pointName(st.key) + ": drag the pink handles = bend the part here" : "🔄 " + pointName(st.key) + ": drag the part = move it here · Shift = turn · Alt = size"; },
  };
}
