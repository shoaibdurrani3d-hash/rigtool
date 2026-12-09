// V5 / V5.1 3D Motion -> 2D (plan section 9 "V5.1 plan", mockup m13; owner 2026-12-06: "keep it on the canvas ... show the widget and the
// settings in the right hand sidebar ... we have our timeline and poses ... it doesn't have to play on 2 canvases"). No window: the
// settings are the right sidebar (Motion3DSide, mounted by Character mode in place of its cards), the 3D widget floats on the MAIN canvas
// (Motion3DWidget, a Viewport slot), everything plays on the main timeline. A motion put on the timeline is a BAND (rig.m3.bands: its
// source + settings + range): click it on the timeline to change it live, or remove it. The 3D camera (projection) is keyable (track
// rig.m3cam on the character). Pose tab: pose with the widget (FK / IK) + the Pose mode cards + Copy / Paste; Motion record keys bone
// drags while the timeline plays.
import { GuideButton } from "./guideView";
import React, { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { useApp } from "./store";
import { applyPose, removeKeys, setKey, valueAt, type Key } from "../core/anim";
import { capturePose, type LibAnim, type MotionLib } from "../core/motionLib";
import { ikChain, rigOf, setRig, type Rig } from "../core/rig";
import { applyMotion3D, bvhToClip, CAM3, clearMotion3D, dummy3D, M3_DEFAULT, reduceKeys, sourceName, type BvhClip, type M3Band, type M3Opts, type M3Source } from "../core/motion3d";
import type { Id, Scene } from "../core/types";
import { GuideBox } from "./charEditor";
import { keyRigChanges, useBones } from "./boneTool";
import { recState } from "./motionRec";
import { libFor, setLibMode, useLibMode } from "./libMode";
import { presetsOf, usePresetList } from "./presetStore";
import { USER_CAT, type Preset } from "../core/presets";

const S = () => useApp.getState();
type Tab = "motions" | "pose" | "proj" | "motion" | "body" | "camera";
type Src = "lib" | "mine" | "file";
type Sess = { band: string; isNew: boolean; before: Scene };
export const useM3 = create<{ open: boolean; ids: Id[]; src: M3Source | null; o: M3Opts; tab: Tab; srcTab: Src; sess: Sess | null; range: [number, number]; turns: boolean; note: string;
  wid: { x: number; y: number; fold: boolean; psi: number; ik: boolean }; rec: { rate: number; countIn: boolean; loop: boolean; reduce: number; state: "" | "count" | "run" } }>(() => ({
  open: false, ids: [], src: null, o: { ...M3_DEFAULT }, tab: "motions", srcTab: "lib", sess: null, range: [0, 0], turns: false, note: "",
  wid: { x: 14, y: -14, fold: false, psi: -35, ik: true }, rec: { rate: 0.5, countIn: true, loop: true, reduce: 60, state: "" } }));
let libCache: { lib: MotionLib; thumbs: Record<string, string> } | null = null;
export const loadLib = async () => { if (!libCache) { const [l, t] = await Promise.all([import("../data/stickrigLib.json"), import("../data/stickrigThumbs.json")]); libCache = { lib: (l.default ?? l) as unknown as MotionLib, thumbs: (t.default ?? t) as unknown as Record<string, string> }; } return libCache; };
const MINE = "t2.m3mine";
const loadMine = (): BvhClip[] => { try { return JSON.parse(localStorage.getItem(MINE) || "[]") as BvhClip[]; } catch { return []; } };
const saveMine = (l: BvhClip[]) => { try { localStorage.setItem(MINE, JSON.stringify(l)); } catch { S().say("Your motions are too big to keep on this computer (the newest one stays until you close)"); } };
const bandsOf = (s: Scene, id: Id): M3Band[] => rigOf(s.nodes[id])?.m3?.bands ?? [];
const camKeys = (s: Scene, id: Id) => (s.anim?.tracks[id]?.[CAM3] ?? []) as Key[];
const resolve = (b: M3Band): M3Source | null => b.src.kind === "lib" ? (() => { const a = (libCache ? libFor(libCache.lib, b.src.d3 ? "3d" : "2d").anims.find((q) => q.id === b.src.id) : undefined) ?? myAnimsNow().find((q) => q.id === b.src.id); return a ? { kind: "lib", anim: a } : null; })() : (() => { const c = loadMine().find((q) => q.id === b.src.id); return c ? { kind: "bvh", clip: c } : null; })();
// K5: your own animations (presets "anim": saved from a character's keys) - in the Library under "User Created"
const myAnim = (p: Preset<LibAnim>): LibAnim => ({ ...p.data, id: p.id, n: p.name, cat: USER_CAT });
const myAnimsNow = (): LibAnim[] => presetsOf<LibAnim>("anim").map(myAnim);
const is3D = (a: LibAnim) => a.keys.some(([, k]) => !!k.d3);      // G3a: a motion of the 3D library
const newBandId = () => "m3" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);

// ---- open / close, sessions (a band being made or changed: live on the canvas, no history until Add / Apply) ----
export function open3DMotion(ids: Id[], anim?: LibAnim) {
  useM3.setState({ open: true, ids, note: "" }); if (S().tool !== "bones") S().setTool("bones");
  void loadLib().then(() => { if (anim) pickSource({ kind: "lib", anim }); });
}
export function close3DMotion() { stopRecord(); if (useM3.getState().sess) cancelSession(); useM3.setState({ open: false }); }
function startSession(band: string | null) {
  const st = useM3.getState(); if (st.sess) return;
  useM3.setState({ sess: { band: band ?? newBandId(), isNew: !band, before: S().doc.scene }, o: band ? st.o : { ...st.o, start: S().frame } });
}
export function pickSource(src: M3Source) { useM3.setState({ src }); startSession(null); schedule(); }
// open a band of the timeline: its settings back in the panel, changes re-make it live
export async function editBand(charId: Id, bandId: string) {
  await loadLib(); if (useM3.getState().sess) cancelSession();
  const b = bandsOf(S().doc.scene, charId).find((q) => q.id === bandId); if (!b) return;
  const src = resolve(b); if (!src) { S().say(`The motion of this band (${b.name}) is not here any more - remove the band, or import the BVH again`); }
  useM3.setState({ open: true, ids: [charId], src, o: { ...b.o, start: b.start }, tab: "motions" }); if (S().tool !== "bones") S().setTool("bones");
  startSession(bandId); if (src) schedule();
}
// the scene without a band (its keys and its record), on each chosen character
function withoutBand(s: Scene, ids: Id[], bandId: string): Scene {
  for (const id of ids) { const b = bandsOf(s, id).find((q) => q.id === bandId); if (!b) continue; s = clearMotion3D(s, id, b.start, b.end, b.o.track); s = setRig(s, id, (r) => ({ ...r, m3: { bands: (r.m3?.bands ?? []).filter((q) => q.id !== bandId) } })); }
  return s;
}
// every band of a character made again (after a 3D camera key changed), except one
function remakeBands(s: Scene, id: Id, except?: string): Scene {
  for (const b of [...bandsOf(s, id)].sort((x, y) => x.start - y.start)) {
    if (b.id === except) continue; const src = resolve(b); if (!src) continue;
    s = clearMotion3D(s, id, b.start, b.end, b.o.track); const r = applyMotion3D(s, id, src, { ...b.o, start: b.start });
    s = setRig(r.scene, id, (q) => ({ ...q, m3: { bands: (q.m3?.bands ?? []).map((x) => (x.id === b.id ? { ...x, end: r.end } : x)) } }));
  }
  return s;
}
// the session's motion with the panel's settings -> the canvas (no history). While a control is dragged: a DRAFT without the foot /
// hand contact IK (2/3 of the cost); letting go runs the full pass once
let tmp: Scene | null = null, raf = 0, drafting = false, drafted = false;
function recompute() {
  raf = 0; const st = useM3.getState(); if (!st.open || !st.src || !st.sess) return;
  let sc = withoutBand(st.sess.before, st.ids, st.sess.band), a = st.o.start, b = st.o.start, turns = false; const o = drafting ? { ...st.o, footContact: false, handContact: false } : st.o; drafted ||= drafting;
  const src = st.src, band = (r: { start: number; end: number }): M3Band => ({ id: st.sess!.band, name: sourceName(src), src: src.kind === "lib" ? { kind: "lib", id: src.anim.id, ...(is3D(src.anim) ? { d3: true } : {}) } : { kind: "bvh", id: src.clip.id, name: src.clip.name }, o: { ...st.o }, start: r.start, end: r.end });
  for (const id of st.ids) { const r = applyMotion3D(sc, id, src, o); sc = setRig(r.scene, id, (q) => ({ ...q, m3: { bands: [...(q.m3?.bands ?? []).filter((x) => x.id !== st.sess!.band), band(r)] } })); a = r.start; b = Math.max(b, r.end); turns ||= r.turns; }
  tmp = sc; useM3.setState({ range: [a, b], turns });
  useApp.setState((s) => ({ doc: { ...s.doc, scene: applyPose(sc, s.frame) } }));
}
export const schedule = () => { if (!raf) raf = requestAnimationFrame(recompute); };
const startDraft = () => { drafting = true; const up = () => { window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true); drafting = false; if (drafted) { drafted = false; schedule(); } }; window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true); };
const setO = (p: Partial<M3Opts>) => { useM3.setState((s) => ({ o: { ...s.o, ...p } })); schedule(); };
export function cancelSession() { const st = useM3.getState(); if (st.sess) { const f = S().frame; useApp.setState((s) => ({ doc: { ...s.doc, scene: applyPose(st.sess!.before, f) } })); } tmp = null; useM3.setState({ sess: null }); }
function applySession() {
  const st = useM3.getState(); if (!st.sess || !tmp || !st.src) return;
  if (raf) { cancelAnimationFrame(raf); recompute(); }
  useApp.setState((s) => ({ doc: { ...s.doc, scene: applyPose(tmp!, s.frame) } }));
  S().commitFrom(st.sess.before, (st.sess.isNew ? "3D motion: " : "Change 3D motion: ") + sourceName(st.src)); if (!S().timeline) useApp.setState({ timeline: true });
  S().say(`🎥 ${sourceName(st.src)} on the timeline: frames ${st.range[0]} - ${st.range[1]} (projection ${Math.round(st.o.proj)}°) - one undo; click its band to change it`);
  tmp = null; useM3.setState({ sess: null, src: null });
}
function removeSessionBand() {
  const st = useM3.getState(); if (!st.sess) return; const s1 = withoutBand(st.sess.before, st.ids, st.sess.band);
  useApp.setState((s) => ({ doc: { ...s.doc, scene: applyPose(s1, s.frame) } })); S().commitFrom(st.sess.before, "Remove 3D motion"); tmp = null; useM3.setState({ sess: null, src: null }); S().say("The band and its keys are gone (one undo brings them back)");
}
// ---- the keyable 3D camera ----
export const camAt = (s: Scene, id: Id, f: number, fallback: number) => { const k = camKeys(s, id); return k.length ? Number(valueAt(k, f)) : fallback; };
// owner 2026-12-07 ("some time camera works sometime it doesn't"): the camera turned the character only inside a 3D motion band. Now a
// 3D camera key outside the bands also keys the character's view there (a plain pose turns with the camera, the same way as in a band)
const inBand = (s: Scene, id: Id, f: number) => bandsOf(s, id).some((b) => f >= b.start && f <= b.end);
function plainViews(s: Scene, id: Id): Scene {
  for (const k of camKeys(s, id)) { if (inBand(s, id, k.f)) continue; const cur = Number(rigOf(applyPose(s, k.f).nodes[id])?.view ?? 0), v = Number(k.v), turn = 360 * Math.round((cur - v) / 360); s = setKey(s, id, "rig.view", k.f, v + turn); }
  return s;
}
function camChange(f: (s: Scene) => Scene, label: string) {
  const st = useM3.getState();
  if (st.sess) { let b = f(st.sess.before); for (const id of st.ids) b = plainViews(remakeBands(b, id, st.sess.band), id); useM3.setState({ sess: { ...st.sess, before: b } }); schedule(); return; }
  let s = f(S().doc.scene); for (const id of st.ids) s = plainViews(remakeBands(s, id), id); S().setScene(applyPose(s, S().frame), label);
}
// set the projection: with 3D camera keys = a key at the playhead (every band follows); else the band's own angle
export function setProj(v: number) {
  const st = useM3.getState(), id = st.ids[0], fr = S().frame; if (!id) return;
  if (camKeys(st.sess?.before ?? S().doc.scene, id).length) { camChange((s) => st.ids.reduce((q, i) => setKey(q, i, CAM3, fr, v), s), "3D camera"); return; }
  if (!st.sess) { const b = bandsOf(S().doc.scene, id).find((q) => fr >= q.start && fr <= q.end); if (b) { void editBand(id, b.id).then(() => setO({ proj: v })); return; }
    const s0 = S().doc.scene; let s1 = s0; for (const i of st.ids) { const r = rigOf(s0.nodes[i]); if (!r) continue; const turn = 360 * Math.round((r.view - v) / 360); s1 = setRig(s1, i, (q) => ({ ...q, view: v + turn })); if (useBones.getState().autoKey || s0.anim?.tracks[i]?.["rig.view"]?.length) s1 = setKey(s1, i, "rig.view", fr, v + turn); }
    if (s1 !== s0) S().setScene(s1, "3D camera: view " + Math.round(v) + "°", "m3view", true); }
  setO({ proj: v });
}
export function toggleCamKey() {
  const st = useM3.getState(), id = st.ids[0], fr = S().frame; if (!id) return; const base = st.sess?.before ?? S().doc.scene, has = camKeys(base, id).some((k) => k.f === fr);
  const v = camAt(base, id, fr, st.o.proj);
  camChange((s) => st.ids.reduce((q, i) => (has ? removeKeys(q, [{ id: i, p: CAM3, f: fr }, ...(inBand(q, i, fr) ? [] : [{ id: i, p: "rig.view", f: fr }])]) : setKey(q, i, CAM3, fr, v)), s), has ? "Remove 3D camera key" : "3D camera key");
  S().say(has ? `3D camera key at frame ${fr} removed` : `◆ 3D camera ${Math.round(v)}° keyed at frame ${fr}: key another angle at another frame and the camera turns between them`);
}

// ---- Motion record: the timeline plays, held bones are keyed every frame; one undo per pass, keys thinned (Reduce) ----
let recRaf = 0, recT: ReturnType<typeof setTimeout> | null = null;
export function startRecord() {
  const st = useM3.getState(), id = st.ids[0]; if (!id || st.rec.state) return; if (st.sess) applySession();
  const fps = S().doc.scene.anim?.fps ?? 24, f0 = S().frame, f1 = Math.max(f0 + 1, S().doc.scene.anim?.frames ?? f0 + 48);
  recState.on = true; recState.held = null; recState.apply = null;
  let cur = f0, passStart = f0, passBefore = S().doc.scene, last = 0, acc = 0; const touched = new Map<Id, Set<string>>();
  const endPass = () => {
    if (!touched.size) { passBefore = S().doc.scene; return; }
    let s = S().doc.scene; const tol = (useM3.getState().rec.reduce / 100) * 2;      // Reduce 60 % = keys kept within 1.2 deg
    for (const [cid, bs] of touched) { const r = rigOf(s.nodes[cid]); const hip = r?.bones.find((b) => !b.parent)?.id; const props = [...bs].flatMap((b) => ["rig.r." + b, "rig.f." + b, ...(b === hip ? ["rig.root.x", "rig.root.y"] : [])]); s = reduceKeys(s, cid, props, passStart, cur, tol); }
    S().preview(s); S().commitFrom(passBefore, `Record: ${[...touched.values()].reduce((n, q) => n + q.size, 0)} bone(s), frames ${passStart} - ${cur}`); touched.clear(); passBefore = S().doc.scene;
  };
  let applied = false;      // the hold is already on this frame's scene (put there right after the frame step)
  const hold = () => { if (!recState.held || !recState.apply) return; const s0 = S().doc.scene, s1 = applied ? s0 : recState.apply(s0), h = recState.held; S().preview(keyRigChanges(s0, s1, h.char, cur, true, h.bones)); let t = touched.get(h.char); if (!t) touched.set(h.char, (t = new Set())); h.bones.forEach((b) => t!.add(b)); };
  const step = () => {
    hold(); cur++; applied = false;
    if (cur > f1) { endPass(); if (!useM3.getState().rec.loop) { stopRecord(); return false; } cur = f0; passStart = f0; }
    S().setFrame(cur); if (recState.held && recState.apply) { S().preview(recState.apply(S().doc.scene)); applied = true; } return true;
  };
  // at most 2 frames per screen refresh: a slow machine records slower instead of falling behind (and spiralling)
  const tick = (now: number) => { if (!last) last = now; acc = Math.min(2, acc + ((now - last) / 1000) * fps * useM3.getState().rec.rate); last = now; while (acc >= 1) { acc -= 1; if (!step()) return; } recRaf = requestAnimationFrame(tick); };
  const run = () => { recT = null; useM3.setState((q) => ({ rec: { ...q.rec, state: "run" } })); recRaf = requestAnimationFrame(tick); };
  recEnd = () => { if (recRaf) cancelAnimationFrame(recRaf); recRaf = 0; endPass(); };
  if (st.rec.countIn) { useM3.setState((q) => ({ rec: { ...q.rec, state: "count" } })); recT = setTimeout(run, 1000); } else run();
  S().say(`● Recording from frame ${f0} at ${st.rec.rate}×: drag a bone, a hand or a foot (canvas or 3D widget) - it is keyed every frame while you hold it`);
}
let recEnd: (() => void) | null = null;
export function stopRecord() {
  if (recT) { clearTimeout(recT); recT = null; } const e = recEnd; recEnd = null; if (e) e();
  recState.on = false; recState.held = null; recState.apply = null; if (useM3.getState().rec.state) useM3.setState((q) => ({ rec: { ...q.rec, state: "" } }));
}

// ---- small controls ----
const Chk = ({ cls, on, set, label, note, dis }: { cls: string; on: boolean; set: (v: boolean) => void; label: string; note?: string; dis?: boolean }) => <label className={"ced-check m3-chk" + (dis ? " dim" : "")}><input type="checkbox" className={cls} checked={on} disabled={dis} onChange={(e) => set(e.target.checked)} /> {label}{note ? <span className="m3-note">{note}</span> : null}</label>;
const Sl = ({ cls, label, v, min, max, step = 1, fmt, set, extra }: { cls: string; label: React.ReactNode; v: number; min: number; max: number; step?: number; fmt: (v: number) => string; set: (v: number) => void; extra?: React.ReactNode }) => <label className="ced-row"><span>{label}</span><span className="ced-sv"><input type="range" className={cls} min={min} max={max} step={step} value={v} onChange={(e) => set(+e.target.value)} /><em>{fmt(v)}</em>{extra}</span></label>;
const Q = ({ t }: { t: string }) => <span className="m3-q" title={t}>?</span>;
// the projection dial: seen from above, the character faces the front (down); the camera on the ring
function Dial({ proj, set }: { proj: number; set: (v: number) => void }) {
  const r = 70, c = r + 16, ref = useRef<SVGSVGElement>(null), th = (proj * Math.PI) / 180, cam = [c - r * Math.sin(th), c + r * Math.cos(th)];
  const at = (e: { clientX: number; clientY: number }) => { const b = ref.current!.getBoundingClientRect(), x = e.clientX - b.left - c, y = e.clientY - b.top - c; set(Math.round((Math.atan2(-x, y) * 180) / Math.PI)); };
  const down = (e: React.PointerEvent) => { e.preventDefault(); startDraft(); at(e); const mv = (ev: PointerEvent) => at(ev), up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); }; window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); };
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

// ---- the 3D widget on the main canvas: the dummy of the character's pose now, the projection camera on its ring; drag a joint = pose ----
type WView = { k: number; mx: number[]; y1: number; psi: number };
const W3 = 330, H3 = 230, CX = W3 * 0.48, CY = H3 * 0.72;
const wproj = (v: WView, x: number, y: number, z: number): [number, number] => { const p = (v.psi * Math.PI) / 180, X = (x - v.mx[0]) * v.k, Y = (y - v.y1) * v.k, Z = (z - v.mx[2]) * v.k; return [CX + (X * Math.cos(p) + Z * Math.sin(p)) * 0.82, CY + (Y * 0.92 + (-X * Math.sin(p) + Z * Math.cos(p)) * 0.34) * 0.82]; };
function wviewOf(r: Rig, psi: number): WView { const d = dummy3D(r), ys = d.bones.flatMap((q) => [q.a[1], q.b[1]]), y1 = Math.max(...ys), y0 = Math.min(...ys); return { k: 150 / Math.max(1, y1 - y0), mx: d.bones.find((q) => q.id === "hips")?.a ?? [0, y1, 0], y1, psi }; }
// the tip of a bone in the widget, for a rig
const tipIn = (r: Rig, bone: string, v: WView): [number, number] | null => { const q = dummy3D(r).bones.find((b) => b.id === bone); return q ? wproj(v, q.b[0], q.b[1], q.b[2]) : null; };
// pose: turn the given bones (side / forward angles) until the end's tip is at (tx, ty) in the widget (damped Gauss-Newton)
function poseTo(r: Rig, bones: string[], end: string, tx: number, ty: number, v: WView): Rig {
  const P = bones.flatMap((b) => [["p", b], ["f", b]] as ["p" | "f", string][]), get = (q: Rig, [k, b]: ["p" | "f", string]) => (k === "p" ? q.pose[b] ?? 0 : q.fw?.[b] ?? 0);
  const put = (q: Rig, x: number[]): Rig => { const pose = { ...q.pose }, fw = { ...(q.fw ?? {}) }; P.forEach(([k, b], i) => { if (k === "p") pose[b] = x[i]; else fw[b] = x[i]; }); return { ...q, pose, fw }; };
  let x = P.map((p) => get(r, p)), cur = r;
  for (let it = 0; it < 4; it++) {
    const t = tipIn(cur, end, v); if (!t) break; const ex = tx - t[0], ey = ty - t[1]; if (Math.hypot(ex, ey) < 1) break;
    const J: number[][] = P.map((_, i) => { const x2 = [...x]; x2[i] += 0.5; const t2 = tipIn(put(r, x2), end, v)!; return [(t2[0] - t[0]) / 0.5, (t2[1] - t[1]) / 0.5]; });
    // minimum-norm damped step: dx = J^T (J J^T + l I)^-1 e
    let a = 0, b = 0, d = 0; for (const j of J) { a += j[0] * j[0]; b += j[0] * j[1]; d += j[1] * j[1]; } const l = 0.05 * (a + d) + 1e-6; a += l; d += l;
    const det = a * d - b * b; if (Math.abs(det) < 1e-12) break; const u = (d * ex - b * ey) / det, w = (a * ey - b * ex) / det;
    let dx = J.map((j) => j[0] * u + j[1] * w); const m = Math.max(...dx.map(Math.abs)); if (m > 30) dx = dx.map((q) => (q * 30) / m);
    const x2 = x.map((q, i) => q + dx[i]), c2 = put(r, x2), t2 = tipIn(c2, end, v)!; if (Math.hypot(tx - t2[0], ty - t2[1]) >= Math.hypot(ex, ey)) break; x = x2; cur = c2;
  }
  return cur;
}
export function Motion3DWidget({ box }: { box: HTMLDivElement | null }) {
  const open = useM3((q) => q.open), ids = useM3((q) => q.ids), wid = useM3((q) => q.wid), o = useM3((q) => q.o), sc = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame), mode = useApp((s) => s.mode);
  const ref = useRef<SVGSVGElement>(null), selBone = useBones((s) => s.sel), [hot, setHot] = useState<string | null>(null);
  if (!open || mode !== "character" || !box) return null;
  const id = ids[0], r = id ? rigOf(sc.nodes[id]) : null; if (!id || !r) return null;
  const proj = camAt(sc, id, frame, o.proj), v = wviewOf(r, wid.psi), d = dummy3D(r), P = (p: number[]) => wproj(v, p[0], p[1], p[2]);
  const F = (x: number, z: number) => P([x / v.k + v.mx[0], v.y1, z / v.k + v.mx[2]]), R0 = 118, th = (proj * Math.PI) / 180;
  const ring = Array.from({ length: 46 }, (_, i) => F(-R0 * Math.sin((i * 8 * Math.PI) / 180), R0 * Math.cos((i * 8 * Math.PI) / 180)).join(",")).join(" ");
  const arc = Array.from({ length: Math.max(1, Math.round(Math.abs(proj) / 3)) + 1 }, (_, i) => { const q = (Math.sign(proj) * i * 3 * Math.PI) / 180; return F(-R0 * Math.sin(q), R0 * Math.cos(q)).join(","); }).join(" ");
  const cam = F(-R0 * Math.sin(th), R0 * Math.cos(th)), camUp: [number, number] = [cam[0], cam[1] - 44 * 0.82], tgt = P(v.mx);
  const joints = d.bones.filter((q) => q.side !== "C" || q.id === "head").map((q) => ({ id: q.id, p: P(q.b) }));
  const setW = (p: Partial<typeof wid>) => useM3.setState((s) => ({ wid: { ...s.wid, ...p } }));
  const down = (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation(); const b = ref.current!.getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top;
    const onCam = Math.hypot(mx - camUp[0], my - camUp[1]) < 20 || Math.hypot(mx - cam[0], my - cam[1]) < 20;
    let j: { id: string; p: [number, number] } | null = null, bd = 12; for (const q of joints) { const dd = Math.hypot(q.p[0] - mx, q.p[1] - my); if (dd < bd) { bd = dd; j = q; } }
    if (onCam) {      // the projection camera round the ring
      startDraft(); const mv = (ev: PointerEvent) => { const p = (wid.psi * Math.PI) / 180, u = (ev.clientX - b.left - CX) / 0.82, w = (ev.clientY - b.top - CY) / (0.34 * 0.82), X = u * Math.cos(p) - w * Math.sin(p), Z = u * Math.sin(p) + w * Math.cos(p); setProj(Math.round((Math.atan2(-X, Z) * 180) / Math.PI)); };
      const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); }; window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); return;
    }
    if (j) {      // pose: IK = a hand / foot pulls its arm / leg; FK = the bone under the joint turns
      const bone = r.bones.find((q) => q.id === j!.id)!, end = (bone.role === "hand" || bone.role === "foot") && wid.ik, c = end ? ikChain(r, bone.id) : null;
      const moved = c ? [c[0], c[1]] : [bone.id], tipBone = c ? c[1] : bone.id, base = S().doc.scene, v0 = v;
      useBones.getState().set({ sel: { char: id, bone: bone.id }, multi: [bone.id] });
      let last: [number, number] = [mx, my], q = 0; const pull = (s: Scene) => setRig(s, id, (r2) => poseTo(r2, moved, tipBone, last[0], last[1], v0));
      const solve = () => { q = 0; if (recState.on) { recState.held = { char: id, bones: moved }; recState.apply = pull; } S().preview(pull(S().doc.scene)); };
      const mv = (ev: PointerEvent) => { last = [ev.clientX - b.left, ev.clientY - b.top]; if (!q) q = requestAnimationFrame(solve); };      // one solve per screen refresh
      const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (q) { cancelAnimationFrame(q); solve(); }
        if (recState.on) { recState.held = null; recState.apply = null; return; }
        if (useBones.getState().autoKey) S().preview(keyRigChanges(base, S().doc.scene, id, S().frame, true));
        S().commitFrom(base, end ? "Pose in 3D (IK)" : "Pose in 3D"); };
      window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); return;
    }
    const x0 = e.clientX, p0 = wid.psi; const mv = (ev: PointerEvent) => setW({ psi: p0 + (ev.clientX - x0) * 0.5 }), up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };      // orbit
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const hover = (e: React.PointerEvent) => { const b = ref.current!.getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top; let h: string | null = null, bd = 12; for (const q of joints) { const dd = Math.hypot(q.p[0] - mx, q.p[1] - my); if (dd < bd) { bd = dd; h = q.id; } } if (h !== hot) setHot(h); };
  const dragCard = (e: React.PointerEvent) => { if ((e.target as HTMLElement).closest("button")) return; e.preventDefault(); const x0 = e.clientX, y0 = e.clientY, a = wid.x, c = wid.y; const mv = (ev: PointerEvent) => setW({ x: Math.max(0, Math.min((box?.clientWidth ?? 9999) - W3 - 8, a + ev.clientX - x0)), y: Math.min(0, Math.max(-((box?.clientHeight ?? 9999) - H3 - 44), c + ev.clientY - y0)) }), up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); }; window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); };
  const col = (sd: string) => (sd === "L" ? "#3d9bff" : sd === "R" ? "#ff7a45" : "#5fd36f"), head = d.bones.find((q) => q.id === "head"), selId = selBone?.char === id ? selBone.bone : null;
  return <div className="m3-wid" style={{ left: wid.x, bottom: -wid.y }} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
    <div className="m3-wid-hd" onPointerDown={dragCard}><b>⠿ 3D widget</b><span className="dim">{wid.fold ? "" : "drag a joint = pose · 🎥 = projection"}</span>
      <span className="m3-r"><span className="ced-seg m3-ikfk"><button className={wid.ik ? "on" : ""} data-ik="ik" title="IK: a hand / foot pulls its arm / leg" onClick={() => setW({ ik: true })}>IK</button><button className={!wid.ik ? "on" : ""} data-ik="fk" title="FK: the bone under the joint turns" onClick={() => setW({ ik: false })}>FK</button></span>
        <button className="m3-home" title="Back to the start view" onClick={() => setW({ psi: -35 })}>⌂</button><button className="m3-orbit" title="Orbit 45° (or drag the empty space)" onClick={() => setW({ psi: wid.psi - 45 })}>⟳</button>
        <button className="m3-fold" title={wid.fold ? "Open" : "Fold"} onClick={() => setW({ fold: !wid.fold })}>{wid.fold ? "▴" : "▾"}</button><button className="m3-wid-x" title="Leave 3D Motion (keys stay)" onClick={close3DMotion}>✕</button></span></div>
    {wid.fold ? null : <svg ref={ref} width={W3} height={H3} className="m3-3d-svg" onPointerDown={down} onPointerMove={hover}>
      {Array.from({ length: 9 }, (_, i) => (i - 4) * 34).map((q) => { const a1 = F(q, -136), a2 = F(q, 136), b1 = F(-136, q), b2 = F(136, q); return <g key={q}><line x1={a1[0]} y1={a1[1]} x2={a2[0]} y2={a2[1]} stroke="#3a3d4a" /><line x1={b1[0]} y1={b1[1]} x2={b2[0]} y2={b2[1]} stroke="#3a3d4a" /></g>; })}
      <polyline points={ring} fill="none" stroke="#4c9dff66" strokeWidth={1.5} strokeDasharray="4 4" /><polyline points={arc} fill="none" stroke="#ffd23f" strokeWidth={3} />
      {d.bones.map((q) => { const a = P(q.a), b2 = P(q.b), on = q.id === selId; return <line key={q.id} x1={a[0]} y1={a[1]} x2={b2[0]} y2={b2[1]} stroke={on ? "#ff9f1a" : col(q.side)} strokeWidth={on ? 6 : 4} strokeLinecap="round" />; })}
      {head ? (() => { const t = P(head.b); return <circle cx={t[0]} cy={t[1]} r={10} fill="none" stroke="#5fd36f" strokeWidth={3} />; })() : null}
      {joints.map((q) => <circle key={q.id} className="m3-joint" data-j={q.id} cx={q.p[0]} cy={q.p[1]} r={q.id === hot || q.id === selId ? 7 : 4.5} fill={q.id === selId ? "#ff9f1a" : "#fff"} stroke="#111" strokeWidth={1.5} />)}
      <line x1={cam[0]} y1={cam[1]} x2={camUp[0]} y2={camUp[1]} stroke="#ffd23f88" strokeWidth={1.5} /><line x1={camUp[0]} y1={camUp[1]} x2={tgt[0]} y2={tgt[1]} stroke="#ffd23f" strokeWidth={1.5} strokeDasharray="5 4" />
      <g className="m3-cam" transform={`translate(${camUp[0]},${camUp[1]})`}><rect x={-13} y={-9} width={22} height={18} rx={3} fill="#ffd23f" stroke="#111" strokeWidth={1.5} /><path d="M9 -5 L18 -9 L18 9 L9 5z" fill="#ffd23f" stroke="#111" strokeWidth={1.5} /></g>
      {(() => { const l = F(-(R0 + 30) * Math.sin(th / 2), (R0 + 30) * Math.cos(th / 2)); return <text x={l[0]} y={l[1]} fontSize={13} fontWeight={700} fill="#ffd23f" textAnchor="middle">{Math.round(proj)}°</text>; })()}
    </svg>}
  </div>;
}

// ---- the sidebar: the motion list ----
function MotionList() {
  const [data, setData] = useState(libCache), [q, setQ] = useState(""), [cat, setCat] = useState(""), [mine, setMine] = useState(loadMine), [more, setMore] = useState(false);
  const src = useM3((x) => x.src), srcTab = useM3((x) => x.srcTab), note = useM3((x) => x.note), file = useRef<HTMLInputElement>(null), mode = useLibMode((x) => x.mode);
  useEffect(() => { if (!data) void loadLib().then(setData); }, [data]);
  const importFile = async (f: File) => {
    if (/\.fbx$/i.test(f.name)) { useM3.setState({ note: "FBX files come next (V5b). Export the motion as BVH (Mixamo, Blender, Cascadeur can) and import that." }); return; }
    try { const r = bvhToClip(await f.text(), f.name.replace(/\.[^.]+$/, "")); if (r.clip.n < 2 || !r.clip.j.hips) { useM3.setState({ note: `"${f.name}" has no usable motion (no hips joint found)` }); return; }
      const l = [r.clip, ...mine.filter((m) => m.name !== r.clip.name)]; setMine(l); saveMine(l); useM3.setState({ srcTab: "mine", note: r.missing.length ? `Imported ${r.clip.n} frames - not found: ${r.missing.join(", ")} (those bones keep their pose)` : `Imported ${r.clip.n} frames, every joint found` }); pickSource({ kind: "bvh", clip: r.clip });
    } catch { useM3.setState({ note: `Could not read "${f.name}" as a BVH file` }); }
  };
  const mine3 = usePresetList<LibAnim>("anim");
  const CH = ["Locomotion", "Walk & Run Styles", "Action & Fight", "Sports Loops", ...(mine3.length ? [USER_CAT] : [])], LAB: Record<string, string> = { "Walk & Run Styles": "Walk & Run", "Sports Loops": "Sports" };
  const all = data ? [...libFor(data.lib, mode).anims, ...mine3.map(myAnim)] : [], cats = [...new Set(all.map((a) => a.cat))], ql = q.trim().toLowerCase(), shown = all.filter((a) => (!cat || a.cat === cat) && (!ql || (a.n + " " + a.cat + " " + a.id).toLowerCase().includes(ql)));
  return <div className="m3-mlist">
    <div className="ced-seg m3-srctab">{([["lib", "Library"], ["mine", "Mine"], ["file", "File"]] as [Src, string][]).map(([k, l]) => <button key={k} data-src={k} className={srcTab === k ? "on" : ""} onClick={() => useM3.setState({ srcTab: k })}>{l}</button>)}</div>
    {srcTab === "lib" ? <>
      <div className="ced-seg m3-libmode" title="2D: each motion as drawn (one view). 3D: both angles on every bone - true 3D like a BVH (remembered; the same switch as Pose > Library)">{(["2d", "3d"] as const).map((m) => <button key={m} data-mode={m} className={mode === m ? "on" : ""} onClick={() => { setLibMode(m); const cur = useM3.getState().src; if (cur?.kind === "lib") { const a = libFor(libCache!.lib, m).anims.find((q) => q.id === cur.anim.id); if (a) pickSource({ kind: "lib", anim: a }); } }}>Library {m.toUpperCase()}</button>)}</div>
      <input className="m3-search" placeholder="🔍 walk, run, jump, dance…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="m3-chips"><button className={!cat ? "on" : ""} onClick={() => setCat("")}>All {all.length}</button>{CH.map((c) => <button key={c} data-cat={c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>{LAB[c] ?? c}</button>)}<button className={"m3-more" + (more || (cat && !CH.includes(cat)) ? " on" : "")} onClick={() => setMore(!more)}>More ▾</button></div>
      {more ? <div className="m3-chips">{cats.filter((c) => !CH.includes(c)).map((c) => <button key={c} data-cat={c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>{c}</button>)}</div> : null}
      <div className="m3-list">{!data ? <p className="dim">Loading 164 motions…</p> : shown.map((a) => <button key={a.id} data-m3={a.id} className={"m3-item" + (src?.kind === "lib" && src.anim.id === a.id ? " on" : "")} onClick={() => pickSource({ kind: "lib", anim: a })}>{data.thumbs["a:" + a.id] ? <img src={"data:image/png;base64," + data.thumbs["a:" + a.id]} alt="" /> : <i />}<span><b>{a.n}</b><em>{a.cat} · {a.len} f</em></span></button>)}</div>
    </> : srcTab === "mine" ? <div className="m3-list">{mine.length ? mine.map((c) => <div key={c.id} className={"m3-item" + (src?.kind === "bvh" && src.clip.id === c.id ? " on" : "")} data-m3={c.id} onClick={() => pickSource({ kind: "bvh", clip: c })}><i className="m3-bvh">BVH</i><span><b>{c.name}</b><em>My motions · {c.n} f</em></span><button className="m3-del" title="Remove" onClick={(e) => { e.stopPropagation(); const l = mine.filter((m) => m.id !== c.id); setMine(l); saveMine(l); }}>✕</button></div>) : <p className="ced-p">No motions of your own yet: import a BVH file (the button below).</p>}</div>
    : <div className="m3-list"><p className="ced-p">A BVH motion file (Mixamo, CMU, Truebones, Blender, Cascadeur…): its joints are found by their names and put on the person skeleton; it is kept in Mine.</p><p className="ced-p">FBX comes next (V5b).</p></div>}
    {note ? <p className="m3-msg">{note}</p> : null}
    <input ref={file} type="file" accept=".bvh,.fbx" className="m3-file" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} />
    <button className="m3-import" onClick={() => file.current?.click()}>📂 Import BVH / FBX motion…</button>
  </div>;
}
// the bands of the character (also on the timeline): click = change it
function Bands({ id }: { id: Id }) {
  const sc = useApp((s) => s.doc.scene), sess = useM3((q) => q.sess), bands = bandsOf(sess ? sess.before : sc, id).sort((a, b) => a.start - b.start);
  if (!bands.length) return null;
  return <div className="m3-bands">{bands.map((b) => <button key={b.id} data-band={b.id} className={"m3-bandbtn" + (sess?.band === b.id ? " on" : "")} title="Change this motion (its settings come back here)" onClick={() => void editBand(id, b.id)}>🎥 {b.name}<em>{b.start} - {b.end} · {Math.round(b.o.proj)}°</em></button>)}</div>;
}
// the Pose tab: the widget's posing + Pose mode's own cards (passed in by Character mode) + copy / paste + Motion record
let poseClip: ReturnType<typeof capturePose> | null = null;
function PoseTab({ id, cards }: { id: Id; cards: React.ReactNode }) {
  const wid = useM3((q) => q.wid), rec = useM3((q) => q.rec), setRec = (p: Partial<typeof rec>) => useM3.setState((s) => ({ rec: { ...s.rec, ...p } }));
  const copy = () => { const r = rigOf(S().doc.scene.nodes[id]); if (!r) return; poseClip = capturePose(r); S().say("Pose copied - go to another frame (or character) and Paste"); };
  const paste = () => { if (!poseClip) { S().say("Copy a pose first"); return; } const c = poseClip, s0 = S().doc.scene; let s1 = setRig(s0, id, (r) => ({ ...r, pose: { ...r.pose, ...c.pose }, fw: { ...(r.fw ?? {}), ...c.fw }, root: { ...(r.root ?? { x: 0, y: 0 }), ...c.root } })); if (useBones.getState().autoKey) s1 = keyRigChanges(s0, s1, id, S().frame, true); S().setScene(s1, "Paste pose"); };
  return <>
    <div className="ced-card"><h4><GuideButton id="m3" />Pose with the 3D widget<Q t="Drag a joint in the 3D widget on the canvas: IK = a hand / foot pulls its arm / leg, FK = the bone turns. Seen from any angle (orbit the widget). Auto-key keys it at the playhead." /></h4>
      <div className="ced-row"><span>Drag</span><span className="ced-seg m3-ikfk2"><button className={wid.ik ? "on" : ""} onClick={() => useM3.setState((s) => ({ wid: { ...s.wid, ik: true } }))}>IK hands / feet</button><button className={!wid.ik ? "on" : ""} onClick={() => useM3.setState((s) => ({ wid: { ...s.wid, ik: false } }))}>FK one bone</button></span></div>
      <div className="ced-btns"><button className="m3-copy" onClick={copy}>Copy pose</button><button className="m3-paste" onClick={paste}>Paste pose</button></div></div>
    <div className={"ced-card m3-rec" + (rec.state ? " on" : "")}><h4><GuideButton id="m3" />Motion record<Q t="The timeline plays from the playhead; drag a bone / hand / foot (canvas or widget) and it is keyed on every frame while you hold it. Let go and drag another one on the next pass. Reduce keeps the fewest keys within about a degree." /></h4>
      <div className="ced-row"><span>Speed</span><span className="ced-seg m3-recrate">{[0.25, 0.5, 1].map((q) => <button key={q} className={rec.rate === q ? "on" : ""} onClick={() => setRec({ rate: q })}>{q}×</button>)}</span></div>
      <Chk cls="m3-countin" on={rec.countIn} set={(v) => setRec({ countIn: v })} label="1 s count-in" />
      <Chk cls="m3-recloop" on={rec.loop} set={(v) => setRec({ loop: v })} label="Loop the range" note="a pass each time round" />
      <Sl cls="m3-reduce" label="Reduce keys" v={rec.reduce} min={0} max={100} fmt={(v) => v + "%"} set={(v) => setRec({ reduce: v })} />
      <div className="ced-btns">{rec.state ? <button className="m3-recstop pri" onClick={stopRecord}>■ Stop {rec.state === "count" ? "(starting…)" : ""}</button> : <button className="m3-rec-btn" onClick={startRecord}>● Record</button>}</div></div>
    {cards}
  </>;
}
// ---- the sidebar panel ----
const CHIPS: [number, string][] = [[0, "Front"], [45, "¾ R"], [90, "Side R"], [135, "¾ back"], [180, "Back"], [-90, "Side L (-90)"]];
export function Motion3DSide({ poseCards }: { poseCards: React.ReactNode }) {
  const [guide, setGuide] = useState(false);
  const ids = useM3((q) => q.ids), tab = useM3((q) => q.tab), o = useM3((q) => q.o), sess = useM3((q) => q.sess), src = useM3((q) => q.src), turns = useM3((q) => q.turns), range = useM3((q) => q.range);
  const sc = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame), id = ids[0];
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !(e.target instanceof HTMLInputElement)) { if (useM3.getState().rec.state) stopRecord(); else if (useM3.getState().sess) cancelSession(); } /* owner 2026-12-07 "it auto close widget": Esc no longer leaves 3D Motion, only ✕ does */ }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, []);
  if (!id || !sc.nodes[id]) return <div className="m3-side"><p className="ced-p">The character is gone.</p><button onClick={close3DMotion}>Close</button></div>;
  const base = sess?.before ?? sc, keyed = camKeys(base, id), hasKey = keyed.some((k) => k.f === frame), proj = camAt(base, id, frame, o.proj), pct = (v: number) => Math.round(v) + "%";
  const editing = sess && !sess.isNew ? bandsOf(sess.before, id).find((b) => b.id === sess.band) : null;
  return <div className="m3-side" onPointerDownCapture={startDraft}>
    <div className="m3-side-hd"><b>🎥 3D Motion</b><span className="dim">{sc.nodes[id]?.name}{ids.length > 1 ? ` +${ids.length - 1}` : ""}</span><span className="m3-r"><button className="m3-guide" onClick={() => setGuide(true)}>? Guide</button><button className="m3-close" title="Leave 3D Motion (keys stay; a motion not added yet is dropped)" onClick={close3DMotion}>✕</button></span></div>
    <div className="m3-tabs">{([["motions", "Motions"], ["pose", "Pose"], ["proj", "Projection"], ["motion", "Motion"], ["body", "Body"], ["camera", "Camera"]] as [Tab, string][]).map(([k, l]) => <button key={k} data-tab={k} className={tab === k ? "on" : ""} onClick={() => useM3.setState({ tab: k })}>{l}</button>)}</div>
    {sess && src ? <div className="m3-sess"><b>{sess.isNew ? "New" : "Changing"}: {sourceName(src)}</b><span className="dim">frames {range[0]} - {range[1]} · {Math.round(proj)}° · live on the canvas</span>
      <div className="ced-btns"><button className="pri m3-apply" onClick={applySession}>{sess.isNew ? "✓ Add to timeline" : "✓ Apply changes"}</button><button className="m3-cancel" onClick={cancelSession}>Cancel</button>{editing ? <button className="danger m3-remove" onClick={removeSessionBand}>✕ Remove</button> : null}</div></div> : null}
    {tab === "motions" ? <>
      <MotionList />
      <div className="ced-card"><h4><GuideButton id="m3" />Put it on the timeline<Q t="A motion starts at the playhead; loops repeat it (a turn keeps going); blend in eases from the pose the character has there. Each added motion is a band on the character's timeline row: click it to change it." /></h4>
        <div className="ced-row"><span>Start at</span><span>frame {sess ? o.start : frame} {sess ? "" : "(playhead)"}</span></div>
        <Sl cls="m3-loops" label="Loops" v={o.loops} min={1} max={12} fmt={(v) => String(v)} set={(v) => setO({ loops: v })} />
        <Sl cls="m3-blend" label="Blend in" v={o.blend} min={0} max={24} fmt={(v) => v + " f"} set={(v) => setO({ blend: v })} />
        <Bands id={id} />
        <p className="ced-p">Pick a motion: it plays on the canvas from the playhead. ✓ Add to timeline keeps it as a band; then move the playhead and add the next one.</p></div>
    </> : tab === "pose" ? <PoseTab id={id} cards={poseCards} />
    : tab === "proj" ? <>
      <div className="ced-card m3-proj"><h4><GuideButton id="m3" />Camera projection<Q t="The angle the 3D motion is seen from. 0 = the front, 90 = the right side, 180 = the back, -90 = the left side (a side-scroller). ◆ keys it: then each frame is seen from its keyed angle." /></h4><p className="ced-p">Seen from above: the character faces the front (down); drag 🎥 round it (here or in the 3D widget)</p>
        <div className="m3-center"><Dial proj={proj} set={setProj} /></div>
        <Sl cls="m3-angle" label="Angle" v={Math.round(proj)} min={-180} max={180} fmt={(v) => Math.round(v) + "°"} set={setProj} extra={<button className={"m3-camkey" + (hasKey ? " on" : keyed.length ? " part" : "")} title={hasKey ? "Remove the 3D camera key here" : "Key the 3D camera at the playhead"} onClick={(e) => { e.preventDefault(); toggleCamKey(); }}>◆</button>} />
        <div className="m3-ticks"><span>-180</span><span>-90</span><span>0</span><span>90</span><span>180</span></div>
        <div className="ced-btns m3-pchips">{CHIPS.map(([v, l]) => <button key={v} data-proj={v} className={Math.round(proj) === v ? "on" : ""} onClick={() => setProj(v)}>{l}</button>)}</div>
        <p className="ced-p">{keyed.length ? `3D camera keyed (${keyed.length} key${keyed.length > 1 ? "s" : ""}, timeline row "3D camera"): changing the angle keys it at the playhead.` : "◆ = key the camera here; key another angle at another frame and the camera turns between them while the motion plays."}</p></div>
      <div className="ced-card"><h4><GuideButton id="m3" />Turning<Q t="When the 3D body turns, the 2D character turns too: its 360 views (step 6) switch by themselves." /></h4>
        <Chk cls="m3-turnwith" on={o.turnWith} set={(v) => setO({ turnWith: v })} label="Turn with the motion" note="views switch" />
        <Chk cls="m3-lockhip" on={o.lockHip} set={(v) => setO({ lockHip: v })} label="Lock to hip" note="no broken spins" />
        <p className="ced-p">{src?.kind === "lib" || !turns ? "This motion does not turn its body. " : ""}On: when the 3D body turns (a turn-around walk, a spin), the 2D character turns too and shows its side / back views. Lock to hip: the camera follows every turn of the hips exactly.</p></div>
    </> : tab === "motion" ? <div className="ced-card"><h4><GuideButton id="m3" />Motion<Q t="Ground offset, contacts, travel and speed." /></h4>
      <Sl cls="m3-ground" label="Ground offset" v={o.ground} min={-30} max={30} fmt={(v) => String(v)} set={(v) => setO({ ground: v })} />
      <Chk cls="m3-foot" on={o.footContact} set={(v) => setO({ footContact: v })} label="Foot contact" note="planted feet never slide" />
      <Chk cls="m3-hand" on={o.handContact} set={(v) => setO({ handContact: v })} label="Hand contact" note="push / climb: hands stay" />
      <Chk cls="m3-root" on={o.root} set={(v) => setO({ root: v })} label="Root motion" note="moves across / in place" />
      <Chk cls="m3-flip" on={o.flip} set={(v) => setO({ flip: v })} label="Flip body" note="the same motion, the other way" />
      <Sl cls="m3-speed" label="Speed" v={o.speed} min={0.25} max={3} step={0.05} fmt={(v) => v.toFixed(1) + "×"} set={(v) => setO({ speed: v })} />
      <p className="ced-p">Ground offset: lower = crouched, higher = bouncy. Foot contact pins a foot on the frames it stands.</p></div>
    : tab === "body" ? <div className="ced-card"><h4><GuideButton id="m3" />Body <span className="ced-h-note">motion offset</span><Q t="How much of the motion each part takes (100% = all of it). Z axis: walking toward the camera makes the character bigger." /></h4>
      <Sl cls="m3-neck" label="Neck" v={o.neck} min={0} max={200} fmt={pct} set={(v) => setO({ neck: v })} />
      <Sl cls="m3-torso" label="Torso" v={o.torso} min={0} max={200} fmt={pct} set={(v) => setO({ torso: v })} />
      <Sl cls="m3-hip" label="Hip" v={o.hip} min={0} max={200} fmt={pct} set={(v) => setO({ hip: v })} />
      <Chk cls="m3-z" on={o.zOn} set={(v) => setO({ zOn: v })} label="Enable Z axis" note="toward the camera = bigger" />
      <Sl cls="m3-zamount" label="Z amount" v={o.zAmount} min={50} max={1000} step={10} fmt={(v) => String(v)} set={(v) => setO({ zAmount: v })} />
      <Chk cls="m3-footrot" on={o.footRot} set={(v) => setO({ footRot: v })} label="Foot rotation" note="off for a flat front view" />
      <Chk cls="m3-back" on={o.backChar} set={(v) => setO({ backChar: v })} label="Back character" note="walking backwards: back views" /></div>
    : <div className="ced-card"><h4><GuideButton id="m3" />Camera<Q t="The scene camera follows the character; smooth = how softly, lead = how far ahead it looks." /></h4>
      <Chk cls="m3-track" on={o.track} set={(v) => setO({ track: v })} label="Camera tracking" note="the scene camera follows" />
      <div className="ced-row"><span>Follow</span><span className="ced-seg m3-follow"><button className={o.follow === "x" ? "on" : ""} onClick={() => setO({ follow: "x" })}>X only</button><button className={o.follow === "xy" ? "on" : ""} onClick={() => setO({ follow: "xy" })}>X + Y</button></span></div>
      <Sl cls="m3-smooth" label="Smooth" v={o.smooth} min={0} max={2} step={0.05} fmt={(v) => v.toFixed(1) + " s"} set={(v) => setO({ smooth: v })} />
      <Sl cls="m3-lead" label="Lead" v={o.lead} min={0} max={60} fmt={(v) => v + "%"} set={(v) => setO({ lead: v })} />
      <p className="ced-p">Side-scroller: projection -90 (Side L) + tracking: the character walks on the spot in the frame, the scenery slides by (with its parallax depth).</p></div>}
    <div className="m3-foot2"><button className="m3-reset" title="Every setting back to its default" onClick={() => { useM3.setState({ o: { ...M3_DEFAULT, start: useM3.getState().o.start } }); schedule(); }}>↺ Reset settings</button></div>
    {guide ? <GuideBox jump="6. 3D Motion" onClose={() => setGuide(false)} /> : null}
  </div>;
}
