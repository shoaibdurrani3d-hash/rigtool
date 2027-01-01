// 3D-4 Motion clips (mockup docs/mockups/mockups-3d4-clips.html; Cartoon Animator's motion clip track): the 🎥 Motion row on a
// character's timeline (one bar per clip: drag = move, right edge = loop or speed - the ↻ Loop / ⏩ Speed switch, Ctrl = the other one -,
// left edge = trim the start, gold dot = Blend in, double-click = Import 3D Motion, right-click = the clip menu), the ✎ Fixes row (keys
// made while a clip plays ride on top of it), the timeline's clip bar (Break, Loop / Speed, Flatten, Align, Mark in / out, Collect) and
// the 🎥 Motion clip window (every setting of the picked clip). The clip model: core/motionClips.ts; posed edits: core/motionClipOps.ts.
import React from "react";
import { create } from "zustand";
import { useApp } from "./store";
import { applyPose, removeKeys, setKey, valueAt } from "../core/anim";
import type { Id, Scene } from "../core/types";
import { register } from "./shortcuts";
import { baked, breakMClip, clipWeight, edgeMClip, FIX, fixEndKeys, fixFrames, fixReach, fixSwitch, MCURVES, mclipsOf, mdur, mend, mfadeIn, mfadeOut, newMClipId, ownAt, putMClips, setMClip, type MAlign, type MClip, type MCurve } from "../core/motionClips";
import { allMask, MASK_PRESETS, partBones, presetMask, presetOfMask, remakeLibClip } from "../core/libClips";
import { editBand as _eb, loadLib, rebakeClip as _rb } from "./motion3dPanel";
import { presetsOf } from "./presetStore";
import { clipFromMotion, MINC_ALL, motionFromClip, type MInc, type MyMotion } from "../core/myMotions";
import { exportPreset, savePreset } from "./presetStore";
import { duplicateNodes } from "../core/doc";
import { targetBox } from "../core/deform";
import { rigOf } from "../core/rig";
import { charMod } from "../core/boneChar";
import { bakeFbClip } from "../core/fbMotion";
import { bakeMClip, collectMClips, dropMClip, flattenMClip, settleClips } from "../core/motionClipOps";
import { editBand, clipSource, rebakeClip } from "./motion3dPanel";
import { wm } from "./editorWindows";
import { GuideButton } from "./guideView";

const S = () => useApp.getState();
type Menu = { x: number; y: number; id: string; char: Id; f: number };
export const useMC = create<{ sel: string | null; mode: "loop" | "speed"; mark: [number | null, number | null]; menu: Menu | null; clip: MClip | null; clipAt: number; fixMenu: { x: number; y: number; char: Id; f: number } | null; saveAt: number; multi: { x: number; y: number; id: string } | null }>(() => ({ saveAt: 0, multi: null, sel: null, mode: "loop", mark: [null, null], menu: null, clip: null, clipAt: 0, fixMenu: null }));
const MC = () => useMC.getState();
export const pickedClip = (s: Scene = S().doc.scene) => { const id = MC().sel; return id ? mclipsOf(s).find((c) => c.id === id) ?? null : null; };
// a clip edit: aligned / camera keys made again, posed at the playhead, one undo (no keys made from the pose change)
export function commitClips(next: Scene, char: Id, label: string) { const s = settleClips(next, char); S().setScene(applyPose(s, S().frame), label, null, true); }
export const editClip = (c: MClip, p: Partial<MClip>, label: string) => commitClips(setMClip(S().doc.scene, c.id, p), c.char, "Motion clip: " + label);
export function breakClip(c: MClip | null = pickedClip(), f = S().frame) {
  if (!c) { S().say("Pick a motion clip on the 🎥 Motion row first"); return; }
  if (f <= c.at || f >= mend(c)) { S().say(`Put the playhead inside "${c.name}" (frames ${c.at} - ${mend(c) - 1}) to break it there`); return; }
  commitClips(breakMClip(S().doc.scene, c.id, f), c.char, `Break "${c.name}" at ${f}`); S().say(`"${c.name}" is two clips now (frame ${f}): delete one half to trim, or drag an edge back out - nothing is lost` + (c.tw && c.tw !== "linear" ? ". Its Time Warp was taken off: set it again on each half" : ""));
}
// Cartoon Animator: Ctrl+B = Break (also B while the clip strip has the focus)
for (const m of ["character", "animate"]) { register({ id: "mclip.markIn." + m, label: "Mark in at the playhead (motion clips)", scope: m, defaults: [], run: () => { const f = S().frame, k = useMC.getState().mark; useMC.setState({ mark: [k[0] === f ? null : f, k[1]] }); S().say(k[0] === f ? "Mark in cleared" : `⇤ Mark in: frame ${f}`); } });
  register({ id: "mclip.markOut." + m, label: "Mark out at the playhead (motion clips)", scope: m, defaults: [], run: () => { const f = S().frame, k = useMC.getState().mark; useMC.setState({ mark: [k[0], k[1] === f ? null : f] }); S().say(k[1] === f ? "Mark out cleared" : `⇥ Mark out: frame ${f}`); } }); }
for (const m of ["character", "animate"]) register({ id: "mclip.break." + m, label: "Break the picked motion clip at the playhead", scope: m, defaults: ["Ctrl+B"], run: () => breakClip() });
export function flattenClip(c: MClip | null = pickedClip()) { if (!c) return; S().setScene(applyPose(flattenMClip(S().doc.scene, c.id), S().frame), `Flatten "${c.name}"`, null, true); useMC.setState({ sel: null }); S().say(`"${c.name}" is plain keys on the bone rows now (one undo brings the clip back)`); }
export function removeClip(c: MClip | null = pickedClip()) { if (!c) return; S().setScene(applyPose(dropMClip(S().doc.scene, c.id), S().frame), `Remove "${c.name}"`, null, true); useMC.setState({ sel: null }); }
export function collectClips(char?: Id) {
  const [a, b] = MC().mark, s = S().doc.scene, ch = char ?? pickedClip()?.char ?? S().selection.find((id) => mclipsOf(s, id).length) ?? mclipsOf(s)[0]?.char;
  if (!ch) { S().say("No motion clips to collect"); return; }
  const f0 = a ?? Math.min(...mclipsOf(s, ch).map((c) => c.at)), f1 = b ?? Math.max(...mclipsOf(s, ch).map((c) => mend(c) - 1)), n = mclipsOf(s, ch).filter((c) => c.at >= f0 && mend(c) - 1 <= f1).length;
  if (n < 1) { S().say(`No whole clip lies between Mark in ${f0} and Mark out ${f1}`); return; }
  const next = collectMClips(s, ch, f0, f1); S().setScene(applyPose(next, S().frame), `Collect ${n} motion clip(s)`, null, true);
  useMC.setState({ sel: mclipsOf(next, ch).find((c) => c.src.kind === "collect" && c.at >= f0)?.id ?? null }); S().say(`⧉ ${n} clip(s) and their fixes are one clip now (frames ${f0} - ${f1})`);
}
export const copyClip = (c: MClip | null = pickedClip(), cut = false) => { if (!c) return; useMC.setState({ clip: c, clipAt: Date.now() }); if (cut) removeClip(c); S().say(`${cut ? "Cut" : "Copied"} "${c.name}" - Ctrl+V (or right-click the 🎥 row) pastes it at the playhead, also on another character`); };
export async function pasteClip(char?: Id, f = S().frame) {      // 3D-B: onto a free-bone character = made again for its bones
  const c = MC().clip, s = S().doc.scene, to = char ?? S().selection.find((id) => !!s.nodes[id]) ?? c?.char; if (!c || !to) { S().say("Copy a motion clip first"); return; }
  let n: MClip = { ...c, id: newMClipId(), char: to, at: f, cam: undefined, ax: undefined, av: undefined };
  if (to !== c.char) { const src = await clipSource(c), fbTo = !rigOf(s.nodes[to]) && !!charMod(s, to); const b = src && c.o ? (fbTo ? bakeFbClip(s, to, src, c.src, c.o, f, c.name) : bakeMClip(s, to, src, c.src, c.o, f, c.name)) : null; if (b) n = { ...b, off: c.off, len: c.len, u0: c.u0, loop: c.loop, speed: c.speed, blendIn: c.blendIn, curve: c.curve, strength: c.strength, align: c.align, foot: c.foot, name: c.name };
    else if (!baked(c) && s.nodes[c.char]) { const r = clipFromMotion(s, to, myMotionOf(s, c, MINC_ALL).m, { id: c.src.kind === "my" ? c.src.id : c.id, name: c.name }, f); if (r.clip) { n = { ...r.clip, blendIn: c.blendIn, curve: c.curve, strength: c.strength }; if (r.skipped.length) S().say(`Pasted "${c.name}" retargeted - skipped (not on this character): ${r.skipped.join(", ")}`); } } }      // 3D-9: a saved / collected clip is retargeted
  commitClips(putMClips(s, [...mclipsOf(s), n]), to, `Paste "${c.name}"`); useMC.setState({ sel: n.id });
}
// ---- 3D-9 ★ Save to My 3D motions: the clip (its fixes, trims, loops, speed and joins baked in: one pass) for any character ----
export function myMotionOf(s: Scene, c: MClip, inc: MInc): { m: MyMotion; skipped: string[] } {
  const solo = putMClips(s, [...mclipsOf(s).filter((q) => q.char !== c.char), { ...c, blendIn: undefined, ax: undefined, av: undefined, align: "off" }]), col = collectMClips(solo, c.char, c.at, mend(c) - 1), cc = mclipsOf(col, c.char)[0];
  return motionFromClip(col, cc ? { ...cc, o: c.o, pre: { ...(c.pre ?? {}), ...(cc.pre ?? {}) } } : c, inc);
}
export async function saveMyMotion(c: MClip, name: string, inc: MInc = MINC_ALL, exp = false) {
  const s = S().doc.scene, { m } = myMotionOf(s, c, inc), nm = name.trim() || c.name;
  if (!Object.keys(m.keys).length) { S().say("Nothing to save: tick at least one group (Body, Head, Hands, Layers)"); return; }
  try { const p = await savePreset<MyMotion>("m3", nm, m); if (exp) await exportPreset(p); S().say(`★ "${nm}" saved to My 3D motions (${m.len} frames, from ${m.from}) - Pose › Animation 3D › ★ My 3D motions: drop it on any character`); }
  catch (e) { S().say(String((e as Error).message ?? e)); }
}
// a saved motion as a clip on a character at frame f (retargeted to its legs / arms)
export function applyMyMotion(char: Id, id: string, name: string, m: MyMotion, f = S().frame) {
  const s = S().doc.scene, r = clipFromMotion(s, char, m, { id, name }, f); if (!r.clip) { S().say("Pick a character with a skeleton first"); return; }
  commitClips(putMClips(s, [...mclipsOf(s), r.clip]), char, `★ ${name}`); useMC.setState({ sel: r.clip.id });
  const k = Math.abs(r.kLeg - 1) > 0.02 ? ` · retargeted: legs ×${r.kLeg.toFixed(2)}${Math.abs(r.kArm - r.kLeg) > 0.02 ? `, arms ×${r.kArm.toFixed(2)}` : ""}` : "";
  S().say(`★ "${name}" on ${s.nodes[char]?.name} at frame ${r.clip.at}${k}${r.skipped.length ? ` · skipped (not on this character): ${r.skipped.join(", ")}` : ""}`);
}
// ---- 3D-9 multi-angle A: projection keys inside a clip (the clip is made again from its 3D motion; the motion itself is not changed) ----
export const projAtClip = (c: MClip, f: number): number => { const o = ownAt(c, Math.max(c.at, Math.min(mend(c) - 1, f))), pk = c.o?.pk; return pk?.length && o ? Number(valueAt(pk, o[0])) : c.o?.proj ?? 0; };
export async function setProjKey(c: MClip, f: number, v: number | null, key = true) {
  if (!baked(c) || !c.o || c.fb) { S().say(c.fb ? `"${c.name}" is on a free-bone character (drawn from one angle): set its projection in its 🎥 3D Motion window` : `"${c.name}" is not made from a 3D motion (saved / collected): its turns stay as they are`); return; }
  const o0 = ownAt(c, f); if (!o0) { S().say(`Put the playhead inside "${c.name}" (frames ${c.at} - ${mend(c) - 1})`); return; }
  const lf = (c.loop ?? 1) > 1.001 && !c.o.pk?.length ? Math.round(c.off + (c.u0 ?? 0) + (f - c.at) * (c.speed ?? 1)) : Math.round(o0[0]); let pk = [...(c.o.pk ?? [])], proj = c.o.proj;
  if (v === null) pk = pk.filter((q) => q.f !== lf);
  else if (key || pk.length) { if (!pk.length && lf !== 0) pk.push({ f: 0, v: proj, i: "linear" }); pk = [...pk.filter((q) => q.f !== lf), { f: lf, v, i: "linear" as const }].sort((a, b) => a.f - b.f); }
  else proj = v;
  if (pk.length === 1 && v === null) pk = [];
  const src = await clipSource(c); if (!src) { S().say(`The 3D motion of "${c.name}" is gone (a removed file?)`); return; }
  const o = { ...c.o, proj: pk.length ? Number(pk[0].v) : proj, pk: pk.length ? pk : undefined, loops: !c.o.pk?.length && pk.length ? Math.max(1, Math.round(c.loop ?? 1)) : c.o.loops };      // a looped clip: the first projection key bakes its loops in (the keys run across the passes)
  commitClips(rebakeClip(S().doc.scene, c, o, src), c.char, v === null ? "Remove projection key" : key ? `◆ Projection key ${Math.round(v)}° at ${f}` : `Projection ${Math.round(v)}°`);
}
// ---- 3D-9 multi-angle B (Cartoon Animator's way): copies of the character side by side, the same clip at their own projections ----
export async function multiAngleCopies(c: MClip, angles: number[], flip: boolean) {
  if (!baked(c) || !c.o || c.fb) { S().say(c.fb ? "Multi-angle copies are for Character-mode rigs (a free-bone character is drawn from one angle)" : "Multi-angle copies need a clip made from a 3D motion"); return; }
  const src = await clipSource(c); if (!src) return; let s = S().doc.scene; const node = s.nodes[c.char]; if (!node) return;
  const b = targetBox(s, c.char), w = Math.max(40, (b.x1 - b.x0) * Math.abs(node.t.sx || 1) * 1.6), made: Id[] = [], list = [...angles.map((a) => ({ a, fl: false })), ...(flip ? [{ a: c.o.proj, fl: true }] : [])];
  list.forEach(({ a, fl }, i) => {
    const d = duplicateNodes(s, [c.char], w * (i + 1), 0); s = d.scene; const id = d.ids[0]; s = { ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], name: `${node.name} ${fl ? "flipped" : Math.round(a) + "°"}` } } };
    const o = { ...c.o!, proj: a, pk: undefined, flip: fl ? !c.o!.flip : c.o!.flip, track: false }, n = bakeMClip(putMClips(s, mclipsOf(s)), id, src, c.src, o, c.at, `${c.name} ${fl ? "flipped" : Math.round(a) + "°"}`);
    if (n) { s = putMClips(s, [...mclipsOf(s), { ...n, off: c.off, len: n.full === c.full ? c.len : n.len, loop: c.loop, speed: c.speed, align: "off" }]); s = settleClips(s, id); made.push(id); }
  });
  if (!made.length) return; S().setScene(applyPose(s, S().frame), `Multi-angle copies (${made.length})`, null, true); S().select([c.char, ...made]);
  S().say(`⧉ ${made.length} copies of ${node.name}, each with "${c.name}" at its own projection - move them, then a camera move (Camera mode) for the multi-angle shot`);
}
// fixes on top: "back to the clip" (a 0 key on every fixed value) / remove the fix keys at a frame / move them
const fixProps = (s: Scene, char: Id) => Object.keys(s.anim?.tracks[char] ?? {}).filter((p) => p.startsWith(FIX)), fixAll = (s: Scene, char: Id) => Object.keys(s.anim?.tracks[char] ?? {}).filter((p) => p.startsWith(FIX) || fixSwitch(p));
export function backToClip(char: Id, f = S().frame) { const s = S().doc.scene, ps = fixProps(s, char); if (!fixAll(s, char).length) { S().say("No fixes on this character yet: pose it while a clip plays and the change rides on the clip"); return; }
  let out = s; const from = Math.max(0, ...mclipsOf(s, char).filter((c) => f >= c.at && f < mend(c)).map((c) => c.at)); for (const p of ps) for (const k of fixEndKeys(s.anim!.tracks[char][p], f, from)) out = setKey(out, char, p, k.f, k.v);
  const tr = s.anim!.tracks[char]; for (const p of Object.keys(tr)) if (fixSwitch(p) && tr[p].some((k) => k.f > 0 && k.f <= f)) { const none = p === "rig.lay" ? "" : p.startsWith("rig.p.") ? -1 : /\.(w|h)$|^rig\.(bs|ls)\./.test(p) ? 1 : 0; if (/^rig\.(t|mx|my|bs|ls)\./.test(p)) out = setKey(out, char, p, Math.max(0, f - fixReach.ease), valueAt(tr[p], Math.max(0, f - fixReach.ease))); out = setKey(out, char, p, f, none); }
  S().setScene(applyPose(out, f), "Fixes end here", null, true); S().say(`From frame ${f} the clip plays as it is again (a grey key on the ✎ Motion layer row)`); }
export function removeFixAt(char: Id, f: number) { const s = S().doc.scene, sel = fixAll(s, char).filter((p) => s.anim!.tracks[char][p].some((k) => k.f === f)).map((p) => ({ id: char, p, f })); if (sel.length) S().setScene(applyPose(removeKeys(s, sel), S().frame), "Delete fix", null, true); }

// ---- the 🎥 Motion row (Timeline): bars + gestures ----
type LaneCtx = { X: (f: number) => number; pxF: number; scene: Scene; laneDown: (e: React.PointerEvent) => void; frameAt: (cx: number) => number };
function dragClip(e: React.PointerEvent, c: MClip, mode: "move" | "edge" | "left" | "bin" | "bout", pxF: number) {
  e.stopPropagation(); if (e.button !== 0) return; useMC.setState({ sel: c.id }); window.dispatchEvent(new Event("t2-showclip")); const base = S().doc.scene, x0 = e.clientX, alt = e.ctrlKey || e.metaKey; let df = 0;
  const em = mode === "edge" ? ((MC().mode === "speed") !== alt ? "speed" : "loop") : mode;
  const mv = (ev: PointerEvent) => { const d = Math.round((ev.clientX - x0) / pxF); if (d === df) return; df = d;
    const p: Partial<MClip> = em === "move" ? { at: Math.max(0, c.at + df) } : em === "bin" ? { blendIn: Math.max(0, Math.min(mdur(c), (c.blendIn ?? 0) + df)) || undefined, ex: c.ex } : em === "bout" ? { fadeOut: Math.max(0, Math.min(mdur(c), (c.fadeOut ?? 0) - df)) || undefined, ex: 1 } : edgeMClip(c, em as "loop" | "speed" | "left", df);
    S().preview(settleClips(setMClip(base, c.id, p), c.char)); S().setFrame(S().frame); };
  const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (df) S().commitFrom(base, "Motion clip: " + (em === "move" ? "move" : em === "bin" ? "blend in" : em === "bout" ? "fade out" : em === "left" ? "trim the start" : em)); };
  window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
}
export function mclipLane(id: Id, k: LaneCtx, sel: string | null) {
  const all = mclipsOf(k.scene, id).sort((a, b) => a.at - b.at);
  // Phase 0.6: clips that overlap stack in lanes inside the one Motion row (the later one blends over the earlier)
  const laneOf = new Map<string, number>(), ends: number[] = [];
  for (const c of all) { let L = ends.findIndex((e) => e <= c.at); if (L < 0) { L = ends.length; ends.push(0); } ends[L] = mend(c); laneOf.set(c.id, L); }
  const nL = Math.max(1, ends.length), lh = 100 / nL;
  return <div key={"mclip" + id} className="tl-lane tlprop grp mclip-lane" data-mclane={id} onPointerDown={k.laneDown}
    onContextMenu={(e) => { if (!MC().clip) return; e.preventDefault(); useMC.setState({ menu: { x: e.clientX, y: e.clientY, id: "", char: id, f: k.frameAt(e.clientX) } }); }}>
    {all.map((c, i) => { const w = Math.max(12, k.X(mend(c)) - k.X(c.at)), L = c.len / (c.speed ?? 1) * k.pxF, u0 = (c.u0 ?? 0) / (c.speed ?? 1) * k.pxF, fi = mfadeIn(all, i), pr = c.o?.proj;
      const loops = (c.loop ?? 1) + ((c.u0 ?? 0) / Math.max(1e-6, c.len)), lines: number[] = []; for (let q = 1; q < Math.ceil(loops - 1e-6); q++) { const x = q * L - u0; if (x > 2 && x < w - 2) lines.push(x); }
      const label = `${c.src.kind === "pilot" ? "" : c.src.kind === "lib2d" ? (c.src.pose ? "🧍 " : "🎬 ") : "🎥 "}${c.name}${pr !== undefined && c.src.kind !== "collect" ? ` · ${Math.round(pr)}°` : ""}${(c.loop ?? 1) > 1.01 ? ` · ×${+(c.loop ?? 1).toFixed(2)}` : ""}${Math.abs((c.speed ?? 1) - 1) > 0.005 ? ` · ${Math.round((c.speed ?? 1) * 100)}%` : ""}`;
      const fo = mfadeOut(c), Ln = laneOf.get(c.id) ?? 0, badges = [c.mask ? "◐ parts" : "", c.mode === "add" ? "+ add" : "", (c.weight ?? 1) < 0.999 || c.wk?.length ? `${Math.round((c.weight ?? 1) * 100)}%${c.wk?.length ? "◆" : ""}` : "", c.rev ? "⇄" : ""].filter(Boolean);
      return <div key={c.id} className={"mc-bar" + (c.id === sel ? " on" : "") + (c.src.kind === "collect" ? " col" : c.src.kind === "pilot" ? " pilot" : c.src.kind === "lib2d" ? (c.src.pose ? " pose2d" : " lib2d") : "")} data-mcbar={c.id} data-mclane-i={Ln} style={{ left: k.X(c.at), width: w, ...(nL > 1 ? { top: `calc(${Ln * lh}% + 1px)`, bottom: "auto", height: `calc(${lh}% - 2px)` } : {}) }}
        title={`${c.name}: frames ${c.at} - ${mend(c) - 1} · speed ${Math.round((c.speed ?? 1) * 100)} % · loops ${+(c.loop ?? 1).toFixed(2)}${c.align && c.align !== "off" ? " · aligned by " + c.align : ""}\nDrag = move · right edge = ${MC().mode} (Ctrl = ${MC().mode === "loop" ? "speed" : "loop"}) · left edge = trim the start · gold dot = Blend in · double-click = Import 3D Motion · right-click = menu`}
        onPointerDown={(e) => dragClip(e, c, "move", k.pxF)} onDoubleClick={() => void editBand(c.char, c.id)}
        onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); useMC.setState({ sel: c.id, menu: { x: e.clientX, y: e.clientY, id: c.id, char: c.char, f: k.frameAt(e.clientX) } }); }}>
        {fi > 0 ? <i className="mc-ramp" style={{ width: fi * k.pxF }} /> : null}
        <b className="mc-bh" data-mcbin={c.id} style={{ left: Math.max(4, fi * k.pxF - 4) }} title={`Blend in: ${fi} frames from what is under it - drag`} onPointerDown={(e) => dragClip(e, c, "bin", k.pxF)} />
        {fo > 0 ? <i className="mc-ramp out" data-mcfo={c.id} style={{ width: fo * k.pxF }} /> : null}
        <b className="mc-bh out" data-mcbout={c.id} style={{ left: "auto", right: Math.max(4, fo * k.pxF - 4) }} title={`Fade out: ${fo} frames back to what is under it - drag`} onPointerDown={(e) => dragClip(e, c, "bout", k.pxF)} />
        <span>{label}{badges.map((b) => <em key={b} className="mc-badge">{b}</em>)}</span>{lines.map((x) => <i key={x} className="mc-loop" style={{ left: x }} />)}
        {(c.o?.pk ?? []).filter((q) => q.f >= c.off && q.f <= c.off + c.len).map((q) => { const x = ((q.f - c.off - (c.u0 ?? 0)) / (c.speed ?? 1)) * k.pxF; return x >= 0 && x <= w ? <i key={"pk" + q.f} className="mc-pk" data-mcpk={q.f} style={{ left: x }} title={`◆ Projection ${Math.round(Number(q.v))}° (clip frame ${q.f})`} /> : null; })}
        <b className="mc-ledge" data-mcledge={c.id} title="Drag: trim the start" onPointerDown={(e) => dragClip(e, c, "left", k.pxF)} />
        <b className="mc-edge" data-mcedge={c.id} title={`Drag: ${MC().mode} (Ctrl: ${MC().mode === "loop" ? "speed" : "loop"})`} onPointerDown={(e) => dragClip(e, c, "edge", k.pxF)} /></div>; })}
    {(() => { const [a, b] = MC().mark; return <>{a !== null ? <i className="mc-mark in" style={{ left: k.X(a) }} title={`Mark in ${a}`} /> : null}{b !== null ? <i className="mc-mark out" style={{ left: k.X(b) }} title={`Mark out ${b}`} /> : null}</>; })()}
  </div>;
}
// ---- Phase 0.6: the ◐ Weight row of the picked clip (its fades, weight and weight keys as a curve) ----
export function mweightLane(id: Id, k: LaneCtx) {
  const c = pickedClip(k.scene); if (!c || c.char !== id) return <div key={"mw" + id} className="tl-lane tlprop" onPointerDown={k.laneDown} />;
  const all = mclipsOf(k.scene, id).sort((a, b) => a.at - b.at), i = all.findIndex((q) => q.id === c.id), e = mend(c) + Math.max(0, ...Object.values(c.moff ?? {})), pts: string[] = [];
  for (let f = Math.max(0, c.at - 1); f <= e + 1; f++) pts.push(`${k.X(f).toFixed(1)},${(2 + (1 - clipWeight(all, i, f)) * 16).toFixed(1)}`);
  return <div key={"mw" + id} className="tl-lane tlprop mweight-lane" data-mwlane={id} onPointerDown={k.laneDown}>
    <svg className="mw-svg" width="100%" height="20"><polyline points={pts.join(" ")} fill="none" stroke="#b08cff" strokeWidth="1.6" /></svg>
    {(c.wk ?? []).map((q) => <span key={q.f} className="kf mwk" data-mwk={q.f} style={{ left: k.X(c.at + q.f) }} title={`Weight key ${Math.round(Number(q.v) * 100)}% at ${c.at + q.f}`} />)}
  </div>;
}
// ---- the ✎ Fixes row: red = a fix, grey = back to the clip; drag = move it, click = go there, right-click = menu ----
export function mfixLane(id: Id, k: LaneCtx, frameNow: number) {
  const tr = k.scene.anim?.tracks[id];
  const drag = (e: React.PointerEvent, f: number) => { e.stopPropagation(); if (e.button !== 0) return; const base = S().doc.scene, x0 = e.clientX, sel = fixAll(base, id).filter((p) => base.anim!.tracks[id][p].some((q) => q.f === f)); let df = 0;
    const mv = (ev: PointerEvent) => { const d = Math.round((ev.clientX - x0) / k.pxF); if (d === df) return; df = d; let out = removeKeys(base, sel.map((p) => ({ id, p, f })));
      for (const p of sel) { const kk = base.anim!.tracks[id][p].find((q) => q.f === f)!; out = setKey(out, id, p, Math.max(0, f + df), kk.v); } S().preview(out); S().setFrame(S().frame); };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (df) S().commitFrom(base, "Move fix"); else S().setFrame(f); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); };
  return <div key={"mfix" + id} className="tl-lane tlprop mfix-lane" data-mfixlane={id} onPointerDown={k.laneDown}>
    {fixFrames(tr).map(({ f, zero }) => <span key={f} className={"kf mfix" + (zero ? " zero" : "") + (f === frameNow ? " now" : "")} data-mfix={f} style={{ left: k.X(f) }}
      title={zero ? `Frame ${f}: back to the clip (the fixes end here)` : `Frame ${f}: a fix on top of the clip (${fixAll(k.scene, id).filter((p) => tr![p].some((q) => q.f === f)).length} values) - drag = move, right-click = menu`}
      onPointerDown={(e) => drag(e, f)} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); useMC.setState({ fixMenu: { x: e.clientX, y: e.clientY, char: id, f } }); }} />)}
  </div>;
}
// ---- menus (right-click a clip / an empty 🎥 row / a fix key) ----
export function MotionClipMenus() {
  const menu = useMC((q) => q.menu), fm = useMC((q) => q.fixMenu); const close = () => useMC.setState({ menu: null, fixMenu: null });
  React.useEffect(() => { if (!menu && !fm) return; const c = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest(".mc-menu")) close(); }, k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("pointerdown", c, true); window.addEventListener("keydown", k); return () => { window.removeEventListener("pointerdown", c, true); window.removeEventListener("keydown", k); }; }, [menu, fm]);
  const go = (fn: () => void) => () => { close(); fn(); };
  if (fm) return <div className="tl-bonemenu mc-menu" role="menu" style={{ left: fm.x, top: Math.max(8, fm.y - 90) }}><b>✎ Fix at frame {fm.f}</b>
    <button data-mfm="go" onClick={go(() => S().setFrame(fm.f))}>Go to frame {fm.f}</button>
    <button data-mfm="back" onClick={go(() => backToClip(fm.char, S().frame))}>Back to the clip at the playhead ({S().frame})</button>
    <button data-mfm="del" onClick={go(() => removeFixAt(fm.char, fm.f))}>✕ Delete this fix</button></div>;
  if (!menu) return null;
  const s = S().doc.scene, c = mclipsOf(s).find((q) => q.id === menu.id), cb = MC().clip, f = S().frame;
  const align = (a: MAlign) => go(() => c && editClip(c, { align: a }, "align " + a));
  return <div className="tl-bonemenu mc-menu" role="menu" style={{ left: menu.x, top: Math.max(8, menu.y - 260) }}>
    <b>🎥 {c ? c.name : "Motion row"}</b>
    {c ? <>
      <button data-mcm="open" disabled={!baked(c)} onClick={go(() => void editBand(c.char, c.id))}>Open in Import 3D Motion<span>double-click</span></button>
      <button data-mcm="win" onClick={go(() => { useMC.setState({ sel: c.id }); openClipWin(); })}>🎞 Motion clip window…</button>
      <button data-mcm="break" disabled={f <= c.at || f >= mend(c)} onClick={go(() => breakClip(c, f))}>✂ Break at playhead ({f})<span>B</span></button>
      <button data-mcm="flatten" onClick={go(() => flattenClip(c))}>⇩ Flatten to keys</button>
      <button data-mcm="rspeed" disabled={Math.abs((c.speed ?? 1) - 1) < 1e-3} onClick={go(() => editClip(c, { speed: 1 }, "reset speed"))}>Reset Speed</button>
      <button data-mcm="al-off" className={!c.align || c.align === "off" ? "on" : ""} onClick={align("off")}>Align with previous: Off</button>
      <button data-mcm="al-feet" className={c.align === "feet" ? "on" : ""} onClick={align("feet")}>Align with previous: Feet</button>
      <button data-mcm="al-hip" className={c.align === "hip" ? "on" : ""} onClick={align("hip")}>Align with previous: Hip</button>
      <button data-mcm="copy" onClick={go(() => copyClip(c))}>⧉ Copy<span>Ctrl+C</span></button>
      <button data-mcm="cut" onClick={go(() => copyClip(c, true))}>✂ Cut<span>Ctrl+X</span></button></> : null}
    <button data-mcm="paste" disabled={!cb} onClick={go(() => void pasteClip(menu.char, c ? f : menu.f))}>📋 Paste{cb ? ` "${cb.name}"` : ""} at frame {c ? f : menu.f}<span>Ctrl+V</span></button>
    <button data-mcm="collect" onClick={go(() => collectClips(menu.char))}>⧉ Collect clips in Mark in - out</button>
    {c ? <button data-mcm="save" title="Save this clip as your own 3D motion, for any character (retargeted to its legs and arms)" onClick={go(() => { useMC.setState({ sel: c.id, saveAt: Date.now() }); openClipWin(); })}>★ Save to My 3D motions…</button> : null}
    {c ? <button data-mcm="multi" disabled={!baked(c)} title={baked(c) ? "Copies of the character side by side, each with this clip at its own projection (Cartoon Animator's multi-angle)" : "Needs a clip made from a 3D motion"} onClick={go(() => useMC.setState({ multi: { x: menu.x, y: menu.y, id: c.id } }))}>⧉ Multi-angle copies…</button> : null}
    {c ? <button data-mcm="del" onClick={go(() => removeClip(c))}>✕ Remove<span>Del</span></button> : null}
  </div>;
}
export const openClipWin = () => wm.open("mclip", false);
// ---- the timeline's clip bar (shown when a character has motion clips) ----
export function MotionClipBar() {
  const mode = useMC((q) => q.mode), mark = useMC((q) => q.mark), sel = useMC((q) => q.sel), scene = useApp((s) => s.doc.scene), c = sel ? mclipsOf(scene).find((q) => q.id === sel) : null;
  if (!mclipsOf(scene).length) return null;
  return <span className="mc-tbar" data-mc="bar">
    <button className="mini" data-mcb="break" title="Cut the picked clip in two at the playhead (B)" disabled={!c} onClick={() => breakClip()}>✂ Break</button>
    <span className="ced-seg mc-mode"><button className={mode === "loop" ? "on" : ""} data-mcb="loop" title="Dragging a clip's right edge loops it (Ctrl = speed)" onClick={() => useMC.setState({ mode: "loop" })}>↻ Loop</button><button className={mode === "speed" ? "on" : ""} data-mcb="speed" title="Dragging a clip's right edge changes its speed (Ctrl = loop)" onClick={() => useMC.setState({ mode: "speed" })}>⏩ Speed</button></span>
    <button className="mini" data-mcb="flatten" title="The picked clip as plain keys on the bone rows" disabled={!c} onClick={() => flattenClip()}>⇩ Flatten</button>
    <select className="mini mc-align" data-mcb="align" title="Align with previous: where the picked clip starts" disabled={!c} value={c?.align ?? "off"} onChange={(e) => c && editClip(c, { align: e.target.value as MAlign }, "align " + e.target.value)}><option value="off">⇥ Align: Off</option><option value="feet">⇥ Align: Feet</option><option value="hip">⇥ Align: Hip</option></select>
    <button className={"mini" + (mark[0] !== null ? " on" : "")} data-mcb="in" title="Mark in at the playhead (click again to clear)" onClick={() => useMC.setState({ mark: [mark[0] === S().frame ? null : S().frame, mark[1]] })}>[ {mark[0] ?? "in"}</button>
    <button className={"mini" + (mark[1] !== null ? " on" : "")} data-mcb="out" title="Mark out at the playhead (click again to clear)" onClick={() => useMC.setState({ mark: [mark[0], mark[1] === S().frame ? null : S().frame] })}>{mark[1] ?? "out"} ]</button>
    <button className="mini pri" data-mcb="collect" title="Every whole clip between Mark in and Mark out (with its fixes) becomes one clip" onClick={() => collectClips()}>⧉ Collect</button>
    <button className="mini" data-mcb="win" title="🎞 Motion clip window: every setting of the picked clip" onClick={openClipWin}>🎞</button>
  </span>;
}
// ---- the 🎥 Motion clip window ----
const Num = ({ v, set, min, max, step = 1, cls }: { v: number; set: (v: number) => void; min?: number; max?: number; step?: number; cls: string }) =>
  <input type="number" className={"num mc-num " + cls} value={+v.toFixed(3)} min={min} max={max} step={step} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => { const x = parseFloat(e.target.value); if (Number.isFinite(x)) set(x); }} />;
export function MotionClipPanel() {
  const scene = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame), sel = useMC((q) => q.sel), c = sel ? mclipsOf(scene).find((q) => q.id === sel) : null;
  if (!c) { const any = mclipsOf(scene); return <div className="mc-win"><p className="ced-p">Pick a clip on a character's 🎥 Motion row (timeline).</p>
    {any.length ? <div className="m3-bands">{any.sort((a, b) => a.at - b.at).map((q) => <button key={q.id} className="m3-bandbtn" data-mcpick={q.id} onClick={() => useMC.setState({ sel: q.id })}>🎥 {q.name}<em>{scene.nodes[q.char]?.name} · {q.at} - {mend(q) - 1}</em></button>)}</div> : <p className="dim">No motion clips yet: Character › Pose › Animation 3D, drop a motion on the character, Apply to Timeline.</p>}</div>; }
  const ed = (p: Partial<MClip>, l: string) => editClip(c, p, l), fixes = fixFrames(scene.anim?.tracks[c.char]).filter((q) => q.f >= c.at && q.f < mend(c));
  return <div className="mc-win" data-mcwin={c.id}>
    <div className="ced-row"><span>Name</span><input className="mc-name" value={c.name} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => ed({ name: e.target.value }, "rename")} /></div>
    <p className="dim mc-from">{c.src.kind === "collect" ? "Collected clips (one clip)" : c.src.kind === "pilot" ? (c.tk ? "🕹 Motion Pilot Puppet Clip (the blended motion of a take; its transform keys are on the object's own rows)" : "🕹 Motion Pilot take (its place, turn, size and motion frames, recorded from the mouse)") : c.src.kind === "lib2d" ? `${c.src.pose ? "Library pose" : "Library animation"} (2D) · ${c.src.name ?? c.src.id}` : `${c.src.kind === "bvh" ? "BVH " + c.src.name : c.src.kind === "my" ? "★ My 3D motion " + c.src.name : c.src.kind === "animal" ? "🐾 Animal move" : c.src.d3 ? "3D library" : "Library"} · ${Math.round(c.o?.proj ?? 0)}°`} · on {scene.nodes[c.char]?.name}</p>
    <div className="row"><button className="mini" data-mcw="open" disabled={!baked(c)} onClick={() => void editBand(c.char, c.id)}>⚙ Open in Import 3D Motion</button></div>
    <h4 className="mc-h"><GuideButton id="an-mclips" />Time</h4>
    <div className="ced-row"><span>Starts at</span><Num cls="mc-at" v={c.at} min={0} set={(v) => ed({ at: Math.max(0, Math.round(v)) }, "move")} /><span className="dim">ends {mend(c) - 1}</span></div>
    <div className="ced-row"><span>Trim in / out</span><Num cls="mc-tin" v={c.off} min={0} max={c.off + c.len - 1} set={(v) => { const a = Math.max(0, Math.min(c.off + c.len - 1, Math.round(v))); ed({ off: a, len: c.off + c.len - a }, "trim in"); }} /><Num cls="mc-tout" v={c.off + c.len} min={c.off + 1} max={c.full} set={(v) => ed({ len: Math.max(1, Math.min(c.full, Math.round(v)) - c.off) }, "trim out")} /><span className="dim">of {c.full}</span></div>
    <div className="ced-row"><span>Speed %</span><input type="range" className="mc-speed" min={10} max={400} value={Math.round((c.speed ?? 1) * 100)} onChange={(e) => ed({ speed: +e.target.value / 100 }, "speed")} /><Num cls="mc-speedn" v={Math.round((c.speed ?? 1) * 100)} min={10} max={1000} set={(v) => ed({ speed: Math.max(0.1, v / 100) }, "speed")} /></div>
    <div className="ced-row"><button className="mini" data-mcw="rspeed" onClick={() => ed({ speed: 1 }, "reset speed")}>Reset Speed</button><span>Loops</span><Num cls="mc-loops" v={c.loop ?? 1} min={0.05} step={0.25} set={(v) => ed({ loop: Math.max(1 / Math.max(1, c.len), v) }, "loops")} /></div>
    <div className="ced-row" title="Time Warp (Cartoon Animator): the clip's own time runs on this curve - it starts and ends on the same frames, the middle goes faster or slower"><span>Time Warp</span><select className="mc-tw" value={c.tw ?? "linear"} onChange={(e) => ed({ tw: e.target.value === "linear" ? undefined : (e.target.value as MCurve) }, "time warp")}>{MCURVES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
    {["smooth", "accelerate", "decelerate", "pausemove"].includes(c.tw ?? "linear") ? <div className="ced-row"><span>Warp strength</span><input type="range" className="mc-tws" min={0} max={100} value={Math.round((c.tws ?? 0.5) * 100)} onChange={(e) => ed({ tws: +e.target.value / 100 }, "time warp strength")} /></div> : null}
    <h4 className="mc-h">Join with the clip before</h4>
    <div className="ced-row"><span>Blend in</span><input type="range" className="mc-blend" min={0} max={Math.min(48, mdur(c))} value={c.blendIn ?? 0} onChange={(e) => ed({ blendIn: +e.target.value || undefined }, "blend in")} /><span className="dim">{c.blendIn ?? 0} f</span></div>
    <div className="ced-row"><span>Curve</span><select className="mc-curve" value={c.curve ?? "smooth"} onChange={(e) => ed({ curve: e.target.value as MCurve }, "curve")}>{MCURVES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
    {["smooth", "accelerate", "decelerate", "pausemove"].includes(c.curve ?? "smooth") ? <div className="ced-row"><span>Strength</span><input type="range" className="mc-strength" min={0} max={100} value={Math.round((c.strength ?? 0.5) * 100)} onChange={(e) => ed({ strength: +e.target.value / 100 }, "curve strength")} /></div> : null}
    <div className="ced-row"><span>Align</span><span className="ced-seg mc-alignseg">{(["off", "feet", "hip"] as MAlign[]).map((a) => <button key={a} data-al={a} className={(c.align ?? "off") === a ? "on" : ""} onClick={() => ed({ align: a }, "align " + a)}>{a === "off" ? "Off" : a === "feet" ? "Feet" : "Hip"}</button>)}</span></div>
    {c.align === "feet" ? <div className="ced-row"><span>Planted foot</span><span className="ced-seg mc-footseg">{(["auto", "L", "R"] as const).map((a) => <button key={a} data-ft={a} className={(c.foot ?? "auto") === a ? "on" : ""} onClick={() => ed({ foot: a }, "planted foot " + a)}>{a === "auto" ? "Auto" : a === "L" ? "Left" : "Right"}</button>)}</span></div> : null}
    <ClipBlend key={"bl" + c.id} c={c} frame={frame} />
    <h4 className="mc-h">✎ Fixes on top (Motion layer keys)</h4>
    <p className="dim">{fixes.length ? `${fixes.length} fix key(s) in this clip. Pose the character at any frame inside it: the change rides on the clip.` : "Pose the character at a frame inside the clip: the change is a fix on top of it (red key on the ✎ Fixes row)."}</p>
    <div className="row"><button className="mini" data-mcw="back" disabled={!fixAll(scene, c.char).length} onClick={() => backToClip(c.char, frame)}>Back to the clip at {frame}</button></div>
    <ProjKeys c={c} frame={frame} />
    <h4 className="mc-h">Clip</h4>
    <div className="row wrap"><button className="mini" data-mcw="break" disabled={frame <= c.at || frame >= mend(c)} onClick={() => breakClip(c)}>✂ Break at playhead</button><button className="mini" data-mcw="flatten" onClick={() => flattenClip(c)}>⇩ Flatten to keys</button></div>
    <div className="row wrap"><button className="mini" data-mcw="copy" onClick={() => copyClip(c)}>⧉ Copy</button><button className="mini" data-mcw="paste" disabled={!MC().clip} onClick={() => void pasteClip(c.char, frame)}>Paste</button><button className="mini danger" data-mcw="del" onClick={() => removeClip(c)}>✕ Remove</button></div>
    <p className="dim">At {frame}: {frame >= c.at && frame < mend(c) ? `inside this clip${c.ax ? ` · aligned ${c.ax > 0 ? "+" : ""}${Math.round(c.ax)} px` : ""}` : "outside this clip"}{Number(valueAt(scene.anim?.tracks[c.char]?.["rig.m3cam"] ?? [], frame) ?? NaN) ? " · 3D camera keyed" : ""}</p>
    <SaveMine key={"sv" + c.id} c={c} />
  </div>;
}

// ---- 3D-9 the clip window's ◆ Projection (keys inside the clip) and ★ Save sections, the Multi-angle copies popup ----
function ProjKeys({ c, frame }: { c: MClip; frame: number }) {
  const ok = baked(c) && !!c.o, inside = frame >= c.at && frame < mend(c), lf = inside ? Math.round(ownAt(c, frame)![0]) : null, pk = c.o?.pk ?? [], on = lf !== null && pk.some((q) => q.f === lf), v = projAtClip(c, frame);
  const [val, setVal] = React.useState(v); React.useEffect(() => setVal(v), [v]);
  return <div className="mc-proj" data-mcproj={c.id}>
    <h4 className="mc-h"><GuideButton id="an-multiangle" />◆ Projection {pk.length ? <span className="ced-h-note">{pk.length} key(s): the character turns during the clip</span> : null}</h4>
    {ok ? <>
      <div className="ced-row"><span>At {frame}</span><input type="range" className="mc-projr" min={-180} max={180} value={Math.round(val)} disabled={!inside} onChange={(e) => setVal(+e.target.value)} onPointerUp={() => void setProjKey(c, frame, val, false)} onKeyUp={() => void setProjKey(c, frame, val, false)} /><span className="dim">{Math.round(val)}°</span></div>
      <div className="row wrap"><button className={"mini" + (on ? " on" : "")} data-mcw="pkey" disabled={!inside} title="A projection key at the playhead: the clip's projection blends between keys (the character turns while it moves)" onClick={() => void setProjKey(c, frame, val, true)}>◆ Projection key</button>
        <button className="mini" data-mcw="pkdel" disabled={!on} onClick={() => void setProjKey(c, frame, null)}>✕ Remove key</button>
        {pk.length ? <button className="mini" data-mcw="pkclear" onClick={async () => { const src = await clipSource(c); if (src && c.o) commitClips(rebakeClip(S().doc.scene, c, { ...c.o, pk: undefined }, src), c.char, "Clear projection keys"); }}>Clear all</button> : null}</div>
      {pk.length ? <p className="dim mc-pklist">{pk.map((q) => `${c.at + Math.round((q.f - c.off) / (c.speed ?? 1))}: ${Math.round(Number(q.v))}°`).join(" → ")}</p> : <p className="dim">One projection for the whole clip ({Math.round(c.o?.proj ?? 0)}°). Move the playhead, set the angle, ◆ = it turns from key to key.</p>}
    </> : <p className="dim">A saved / collected clip keeps the turns it was made with.</p>}
  </div>;
}
function SaveMine({ c }: { c: MClip }) {
  const [name, setName] = React.useState(c.name), [inc, setInc] = React.useState<MInc>(MINC_ALL), at = useMC((q) => q.saveAt), ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => { if (at) ref.current?.scrollIntoView({ block: "nearest" }); }, [at]);
  const L: [keyof MInc, string][] = [["body", "Body (bones, hips, root motion)"], ["head", "Head turn + face keys"], ["hands", "Hands (sprite / finger keys)"], ["layers", "Layer keys + locks"], ["cam", "Its 🎥 camera turn (projection keys)"]];
  return <div ref={ref} className={"mc-save" + (at && Date.now() - at < 5000 ? " hl" : "")} data-mcsave={c.id}>
    <h4 className="mc-h"><GuideButton id="an-mymotions" />★ Save to My 3D motions</h4>
    <div className="ced-row"><span>Name</span><input className="mc-savename" value={name} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => setName(e.target.value)} /></div>
    {L.map(([k, l]) => <label key={k} className="ced-check"><input type="checkbox" className={"mc-inc-" + k} checked={inc[k]} onChange={(e) => setInc({ ...inc, [k]: e.target.checked })} /> {l}</label>)}
    <div className="row wrap"><button className="mini pri" data-mcw="save" onClick={() => void saveMyMotion(c, name, inc)}>★ Save</button><button className="mini" data-mcw="export" onClick={() => void saveMyMotion(c, name, inc, true)}>⬇ Export file…</button></div>
    <p className="dim">{c.src.kind === "collect" ? "Collected clips (several joined) save as one motion. " : ""}Saved = a file in User Created, for every project and every character: Pose › Animation 3D › ★ My 3D motions (drop it on any character - retargeted to its legs and arms).</p>
  </div>;
}
const MA = [-135, -90, -45, 0, 45, 90, 135, 180];
export function MultiAnglePop() {
  const m = useMC((q) => q.multi), [sel, setSel] = React.useState<number[]>([-45, 45]), [flip, setFlip] = React.useState(false);
  if (!m) return null; const c = mclipsOf(S().doc.scene).find((q) => q.id === m.id); if (!c) return null; const own = Math.round(c.o?.proj ?? 0), close = () => useMC.setState({ multi: null });
  return <div className="tl-bonemenu mc-menu mc-multi" data-mcmulti={c.id} style={{ left: m.x, top: Math.max(8, m.y - 230) }}>
    <b>⧉ Multi-angle copies · {c.name}</b>
    <p className="dim">{S().doc.scene.nodes[c.char]?.name} stays at {own}°. A copy for each angle picked, side by side, the same clip at that projection:</p>
    <div className="mc-angles">{MA.map((a) => <label key={a} className={"ced-check" + (a === own ? " dim" : "")}><input type="checkbox" data-ma={a} disabled={a === own} checked={sel.includes(a) && a !== own} onChange={(e) => setSel(e.target.checked ? [...sel, a] : sel.filter((x) => x !== a))} /> {a}°</label>)}</div>
    <label className="ced-check"><input type="checkbox" data-ma="flip" checked={flip} onChange={(e) => setFlip(e.target.checked)} /> A flipped copy (mirrored, at {own}°)</label>
    <div className="row"><button className="mini pri" data-ma="go" disabled={!sel.filter((a) => a !== own).length && !flip} onClick={() => { close(); void multiAngleCopies(c, sel.filter((a) => a !== own), flip); }}>Make copies</button><button className="mini" onClick={close}>Cancel</button></div>
  </div>;
}

// ---- Phase 0.6: blending with every part (fade out, weight + keys, Replace / Add, turn blend, travel, reverse, mirror, body-part mask) ----
const seg = (cur: string, opts: [string, string, string?][], on: (v: string) => void, attr: string) => <span className="ced-seg">{opts.map(([v, l, t]) => <button key={v} data-v={v} {...{ [attr]: v }} title={t} className={cur === v ? "on" : ""} onClick={() => on(v)}>{l}</button>)}</span>;
async function mirrorClip(c: MClip) {
  const s = S().doc.scene;
  if (c.src.kind === "lib2d") { const lib = (await loadLib()).lib, mine = [...presetsOf<{ id: string }>("anim"), ...presetsOf<{ id: string }>("pose")].map((p) => ({ ...(p.data as object), id: p.id }) as never);
    const item = [...lib.anims, ...lib.poses, ...mine].find((q: { id: string }) => q.id === (c.src as { id: string }).id); if (!item) { S().say("The library item of this clip is gone"); return; }
    const n = remakeLibClip(s, c, item as never, { mirror: !c.lo?.mirror }); if (n) commitClips(setMClip(s, c.id, n), c.char, `Motion clip: mirror ${n.lo?.mirror ? "on" : "off"}`); return; }
  if (baked(c) && c.o) { const src = await clipSource(c); if (!src) return; commitClips(_rb(s, c, { ...c.o, flip: !c.o.flip }, src), c.char, "Motion clip: flip body"); return; }
  S().say(`"${c.name}" is collected / recorded: mirror its source clip before collecting`);
}
function ClipBlend({ c, frame }: { c: MClip; frame: number }) {
  const scene = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), r = rigOf(scene.nodes[c.char]);
  const ed = (p: Partial<MClip>, l: string) => editClip(c, { ex: 1, ...p }, l);
  const all = mclipsOf(scene, c.char).sort((a, b) => a.at - b.at), i = all.findIndex((q) => q.id === c.id), w = i >= 0 ? clipWeight(all, i, frame) : 0;
  const inside = frame >= c.at && frame < mend(c), lf = frame - c.at, wkOn = (c.wk ?? []).some((k) => k.f === lf);
  const keyW = () => { const v = c.wk?.length ? Number(valueAt(c.wk, lf) ?? 1) : c.weight ?? 1; const wk = [...(c.wk ?? []).filter((k) => k.f !== lf), { f: lf, v, i: "linear" as const, o: "linear" as const }].sort((a, b) => a.f - b.f); ed({ wk, weight: 1 }, `◆ weight key ${Math.round(v * 100)}% at ${frame}`); };
  const curW = c.wk?.length ? Number(valueAt(c.wk, lf) ?? 1) : c.weight ?? 1;
  const setW = (v: number) => { if (c.wk?.length && inside) { const wk = [...c.wk.filter((k) => k.f !== lf), { f: lf, v, i: "linear" as const, o: "linear" as const }].sort((a, b) => a.f - b.f); ed({ wk }, "weight key"); } else ed({ weight: v }, "weight"); };
  const pre = r ? presetOfMask(r, c.mask) : "full";
  const picked = r ? sel.filter((id) => r.parts.some((p) => p.node === id)) : [];
  const fromPicked = (keep: boolean) => { if (!r || !picked.length) { S().say("Click parts of the character on the canvas first (click = a part, Shift+click = add one), then press this"); return; }
    const m: Record<string, number> = keep ? {} : allMask(r); for (const id of picked) { for (const b of partBones(r, id)) { if (keep) m[b] = 1; else delete m[b]; } if (keep) m["@" + id] = 1; else delete m["@" + id]; }
    ed({ mask: m }, keep ? `body parts: ${picked.length} picked` : `remove motion of ${picked.length} part(s)`); };
  const partW = (node: string) => { if (!r) return 1; const pt = r.parts.find((p) => p.node === node); if (!pt) return 1; return c.mask ? c.mask[pt.bone] ?? 0 : 1; };
  const setPartW = (node: string, v: number) => { if (!r) return; const m = { ...(c.mask ?? allMask(r)) }; for (const b of [...partBones(r, node), "@" + node]) { if (v <= 0) delete m[b]; else m[b] = v; } ed({ mask: m }, "part weight"); };
  const setOff = (node: string, v: number) => { if (!r) return; const o = { ...(c.moff ?? {}) }; for (const b of [...partBones(r, node), "@" + node]) { if (v > 0) o[b] = v; else delete o[b]; } ed({ moff: Object.keys(o).length ? o : undefined }, "part fade offset"); };
  const parts = r ? r.parts.filter((p) => scene.nodes[p.node]?.parent === c.char) : [];
  return <div className="mc-blendsec" data-mcblend={c.id}>
    <h4 className="mc-h"><GuideButton id="an-blend" />Blend (Phase 0.6){c.ex ? null : <span className="ced-h-note">older clip: an overlap fades by itself until you change a setting here</span>}</h4>
    <div className="ced-row"><span>Fade out</span><input type="range" className="mc-fadeout" min={0} max={Math.min(48, mdur(c))} value={mfadeOut(c)} onChange={(e) => ed({ fadeOut: +e.target.value || undefined }, "fade out")} /><span className="dim">{mfadeOut(c)} f</span></div>
    <div className="ced-row"><span>Weight</span><input type="range" className="mc-weight" min={0} max={100} value={Math.round(curW * 100)} onChange={(e) => setW(+e.target.value / 100)} /><span className="dim">{Math.round(curW * 100)} %</span>
      <button className={"mini" + (wkOn ? " on" : "")} data-mcw="wkey" disabled={!inside} title="A weight key at the playhead: the clip's weight changes from key to key (a dotted line on its bar)" onClick={keyW}>◆</button>
      {c.wk?.length ? <button className="mini" data-mcw="wclear" title="Remove all weight keys" onClick={() => ed({ wk: undefined }, "clear weight keys")}>✕</button> : null}</div>
    <p className="dim mc-wnow">At {frame}: shows {Math.round(w * 100)} %{c.wk?.length ? ` · ${c.wk.length} weight key(s)` : ""}</p>
    <div className="ced-row"><span>Blend mode</span>{seg(c.mode ?? "replace", [["replace", "Replace", "The clip's pose replaces what is under it (by its weight)"], ["add", "Add on top", "The clip's change from its first frame is added to what is under it: a nod, a breath, a shrug over any motion"]], (v) => ed({ mode: v === "add" ? "add" : undefined }, "blend mode " + v), "data-mcmode")}</div>
    <div className="ced-row"><span>Turn blend</span>{seg(c.rb ?? "angle", [["angle", "Angle", "Turns mix by their numbers"], ["arc", "Arc", "Turns mix the shortest way round (no spin through the back)"], ["ik", "IK hands / feet", "During a fade each hand / foot moves in a straight line between the two motions and the arm / leg is fitted to it"]], (v) => ed({ rb: v as "angle" | "arc" | "ik" }, "turn blend " + v), "data-mcrb")}</div>
    <div className="ced-row"><span>Start</span>{seg(c.align ?? "off", [["off", "In place"], ["hip", "Continue from last clip"], ["feet", "Match foot"]], (v) => ed({ align: v as MAlign }, "start " + v), "data-mcstart")}</div>
    <div className="ced-row"><span>Travel</span>{seg(c.noTravel ? "no" : "keep", [["keep", "Keep the clip's travel"], ["no", "No travel"]], (v) => ed({ noTravel: v === "no" ? 1 : undefined }, "travel " + v), "data-mctravel")}</div>
    <div className="row wrap"><button className={"mini" + (c.rev ? " on" : "")} data-mcw="rev" onClick={() => ed({ rev: c.rev ? undefined : 1 }, c.rev ? "forwards" : "reverse")}>⇄ Reverse</button>
      <button className={"mini" + (c.lo?.mirror || c.o?.flip ? " on" : "")} data-mcw="mirror" title="Left and right exchanged (a library clip is made again mirrored; a 3D clip flips its body)" onClick={() => void mirrorClip(c)}>⇋ Mirror L↔R</button></div>
    <h4 className="mc-h">Body parts {pre === null ? <span className="ced-h-note">custom</span> : null}</h4>
    <div className="row wrap mc-masks">{r ? MASK_PRESETS.map(([id, l]) => <button key={id} className={"mini" + (pre === id ? " on" : "")} data-mcmask={id} onClick={() => ed({ mask: presetMask(r, id) }, "body parts " + l)}>{l}</button>) : null}</div>
    <div className="row wrap"><button className="mini" data-mcw="maskpick" title="Only the parts picked on the canvas take this clip" onClick={() => fromPicked(true)}>Use picked parts ({picked.length})</button>
      <button className="mini" data-mcw="maskremove" title="Remove motion of parts: the picked parts keep what is under the clip" onClick={() => fromPicked(false)}>Remove motion of picked parts</button></div>
    <div className="mc-parts">{parts.map((p) => { const nm = scene.nodes[p.node]?.name ?? p.node, pw = partW(p.node), po = c.moff?.[p.bone] ?? 0;
      return <div key={p.node} className="mc-part" data-mcpart={nm}><span title={nm}>{nm}</span><input type="range" className="mc-pw" min={0} max={100} value={Math.round(pw * 100)} onChange={(e) => setPartW(p.node, +e.target.value / 100)} /><em>{Math.round(pw * 100)}%</em>
        <input type="number" className="num mc-po" title="Its fades start this many frames later (follow-through: the hand after the shoulder)" min={0} max={24} value={po} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => setOff(p.node, Math.max(0, Math.round(+e.target.value || 0)))} /><em>+f</em></div>; })}</div>
  </div>;
}
void _eb;
