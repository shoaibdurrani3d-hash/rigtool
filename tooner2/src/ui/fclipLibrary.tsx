// F8 (owner 2026-12-13: "continue with clip copy / paste and a clip library"): facial clips copied / cut / pasted (also onto another
// character: core/fclipLib.ts carries them by part) and the 📚 Facial Clip Library window (Cartoon Animator's Content Manager › facial
// motions): Ready-made clips (the Face Puppet presets along a mouse path, made for the character they go on) and User Created ones (your
// takes, ★ To library: a JSON file each, ⬇ export / 📂 import - K5 presets). Double-click or ＋ = on the character at the playhead; drag
// onto a 🎬 Facial Clip row = that character at that frame, onto the canvas = the character under the pointer; ▶ = watch it on him first.
import { create } from "zustand";
import { useEffect, useMemo, useState } from "react";
import type { Id, Scene } from "../core/types";
import { useApp } from "./store";
import { clipParts, clipData, placeClip, readyData, READY_CLIPS, type FClipData } from "../core/fclipLib";
import { clipVals, durOf, fclipsOf, removeFClip, type FClip } from "../core/faceClips";
import { showVals } from "../core/faceKeys";
import { fxOf } from "../core/faceSetup";
import { charOf } from "../core/rig";
import { faceChar } from "./faceKeys";
import { savePreset, usePresetList, presetsOf } from "./presetStore";
import { PresetActions, UserCreatedHead } from "./presetUI";
import { GuideButton } from "./guideView";
import { dragStart, onDragDrop } from "./dragDrop";
import { hitTest } from "./hit";
import { wm } from "./editorWindows";

const S = () => useApp.getState(), say = (m: string) => S().say(m);
// the clip clipboard (what Ctrl+V / 📋 Paste puts down); at = when it was copied (the timeline's key clipboard competes by time)
export const useFCB = create<{ data: FClipData | null; at: number; from: string }>(() => ({ data: null, at: 0, from: "" }));
const nameOf = (sc: Scene, id: Id) => sc.nodes[id]?.name ?? "the character";
const commit = (before: Scene, after: Scene, label: string) => { S().preview(after); S().commitFrom(before, label); S().setFrame(S().frame); };

// ⧉ Copy / ✂ Cut a clip
export function copyFClip(id: string, cut = false): boolean {
  const sc = S().doc.scene, c = fclipsOf(sc).find((q) => q.id === id); if (!c) return false;
  useFCB.setState({ data: clipData(sc, c), at: Date.now(), from: nameOf(sc, c.char) });
  if (cut) commit(sc, removeFClip(sc, id), `Cut facial clip "${c.name}"`);
  say(`${cut ? "Cut" : "Copied"} "${c.name}" - Ctrl+V (timeline) or 📋 Paste puts it on the selected character at the playhead`); return true;
}
// put clip data on a character at a frame (one undo step); the new clip is picked
export function putClip(d: FClipData, char: Id, at: number, label: string): FClip | null {
  const sc = S().doc.scene, r = placeClip(sc, char, d, at);
  if (!r.clip) { say(`${nameOf(sc, char)} has none of the face values "${d.name}" moves (no expressions made? 🙂 Facial Animation Setup)`); return null; }
  commit(sc, r.scene, `${label} "${d.name}" on ${nameOf(sc, char)} at ${r.clip.at}`);
  void import("./facePuppet").then((m) => m.useFP.getState().set({ sel: r.clip!.id }));
  say(`"${d.name}" on ${nameOf(sc, char)}, frames ${r.clip.at} - ${r.clip.at + durOf(r.clip)}${r.dropped ? ` (${r.dropped} value${r.dropped > 1 ? "s" : ""} this face cannot show left out)` : ""}`);
  return r.clip;
}
// 📋 Paste (Ctrl+V): on the selected face character (else the clip's own) at the playhead
export function pasteFClip(char = faceChar(S().doc.scene), at = S().frame): boolean {
  const d = useFCB.getState().data; if (!d) { say("Nothing copied yet: ⧉ Copy a facial clip first"); return false; }
  if (!char) { say("Select the character to paste the clip on"); return false; }
  return !!putClip(d, char, at, "Paste facial clip");
}
// ★ To library: the clip as a User Created facial clip (the same name again replaces it)
export function saveFClip(id: string) {
  const sc = S().doc.scene, c = fclipsOf(sc).find((q) => q.id === id); if (!c) return;
  void savePreset("fclip", c.name, clipData(sc, c)).then(() => { say(`"${c.name}" saved in the 📚 Facial Clip Library (User Created; a JSON file - ⬇ exports a copy)`); }).catch((e) => say(String(e)));
}
// a library item -> data for this character ("r:<id>" ready-made, "u:<preset id>" yours)
export function libData(ref: string, char: Id): FClipData | null {
  const sc = S().doc.scene;
  if (ref.startsWith("r:")) { const r = READY_CLIPS.find((q) => q.id === ref.slice(2)); return r ? readyData(sc, char, r) : null; }
  return presetsOf<FClipData>("fclip").find((p) => p.id === ref.slice(2))?.data ?? null;
}
export function applyLib(ref: string, char: Id | null, at = S().frame) {
  if (!char) { say("Select the character first (a head made of your own layers, ▶ Examples › 18)"); return; }
  const d = libData(ref, char); if (!d) { say("This character has no facial expressions yet (🙂 Facial Animation Setup)"); return; }
  stopLibPreview(); putClip(d, char, at, "Facial clip from the library:");
}
// ▶ watch a clip on the character (nothing is changed; it plays once, from the scene as it is)
let pv = 0, pvEnd: (() => void) | null = null;
export const usePV = create<{ ref: string | null }>(() => ({ ref: null }));
export function stopLibPreview() { if (pv) cancelAnimationFrame(pv); pv = 0; const f = pvEnd; pvEnd = null; f?.(); usePV.setState({ ref: null }); }
function previewLib(ref: string, char: Id) {
  stopLibPreview(); const d = libData(ref, char); if (!d) return; const base = S().doc.scene, r = placeClip(base, char, d, 0); if (!r.clip) return;
  const c = r.clip, n = durOf(c), fps = base.anim?.fps ?? 24, t0 = performance.now(); usePV.setState({ ref });
  pvEnd = () => S().preview(base);
  const tick = (now: number) => { const i = Math.floor(((now - t0) / 1000) * fps); if (i >= n) { stopLibPreview(); return; } S().preview(showVals(base, char, clipVals([c], i, undefined))); pv = requestAnimationFrame(tick); };
  pv = requestAnimationFrame(tick);
}
// drag a library item: onto the canvas = the character under the pointer (else the selected one) at the playhead
onDragDrop({
  hover(d, a) { if (d.kind !== "fclip" || !a.canvas) return null; const ch = charAtDrop(a.wx, a.wy, a.zoom); return ch ? `→ on ${nameOf(S().doc.scene, ch)} at frame ${S().frame}` : null; },
  drop(d, a) { if (d.kind !== "fclip" || !a.canvas) return false; const ch = charAtDrop(a.wx, a.wy, a.zoom); if (ch) applyLib(d.ref, ch); return true; },
});
function charAtDrop(wx: number, wy: number, zoom: number): Id | null {
  const sc = S().doc.scene, hit = hitTest(sc, wx, wy, 4 / zoom), c = hit ? charOf(sc, hit)?.id ?? null : null;
  return c && fxOf(sc, c) ? c : faceChar(sc);
}

// a tiny picture of the clip: the head turn (blue) and the mouth (pink) over its length
function Spark({ d }: { d: FClipData }) {
  const W = 64, H = 20, line = (ps: string[], scale: number, off: number) => { if (!ps.length) return ""; const n = Math.max(2, d.len), pts: string[] = [];
    for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 32))) { let v = 0; for (const p of ps) { const ks = d.keys[p]; const k = ks.reduce((a, q) => (q.f <= i ? q : a), ks[0]); v += Number(k?.v ?? 0); } pts.push(`${((i / (n - 1)) * W).toFixed(1)},${(off - v * scale).toFixed(1)}`); }
    return "M" + pts.join("L"); };
  const head = Object.keys(d.keys).filter((p) => p === "rig.hx" || p === "rig.r.@head"), mouth = Object.keys(d.keys).filter((p) => p.startsWith("rig.e.mouth"));
  return <svg className="fcl-spark" viewBox={`0 0 ${W} ${H}`} width={W} height={H}><path d={line(head.filter((p) => p === "rig.hx").length ? ["rig.hx"] : head, head.includes("rig.hx") ? 8 : 0.8, 10)} stroke="#6fb6ff" /><path d={line(mouth, 9, 18)} stroke="#ff8fb3" /></svg>;
}
function Item({ r, name, d, tip, char, extra }: { r: string; name: string; d: FClipData | null; tip: string; char: Id | null; extra?: React.ReactNode }) {
  const pvRef = usePV((q) => q.ref), fps = S().doc.scene.anim?.fps ?? 24;
  return <div className="fcl-item" data-fcl={r} title={`${tip}\nDouble-click or ＋ = on the character at the playhead · drag onto a 🎬 Facial Clip row (that frame) or onto a character on the canvas`}
    onDoubleClick={() => applyLib(r, char)} onPointerDown={(e) => { if ((e.target as HTMLElement).closest("button, i, input")) return; dragStart(e, { kind: "fclip", ref: r }, name, "🎬"); }}>
    {d ? <Spark d={d} /> : <span className="fcl-spark" />}
    <div className="fcl-txt"><b>{name}</b><small>{d ? `${(d.len / fps).toFixed(1)} s · ${clipParts(d.keys).join(", ")}` : "—"}</small></div>
    <button className={"mini fcl-pv" + (pvRef === r ? " on" : "")} data-fclb="pv" disabled={!char || !d} title="Watch it on the character (nothing changes)" onClick={() => (pvRef === r ? stopLibPreview() : char && previewLib(r, char))}>{pvRef === r ? "■" : "▶"}</button>
    <button className="mini fcl-add" data-fclb="add" disabled={!char || !d} title="Put it on the character at the playhead" onClick={() => applyLib(r, char)}>＋</button>{extra}</div>;
}
export function FClipLibraryPanel() {
  const sc = useApp((s) => s.doc.scene), f = useApp((s) => s.frame), char = faceChar(sc), fx = char ? fxOf(sc, char) : null, [q, setQ] = useState(""), mine = usePresetList<FClipData>("fclip"), board = useFCB();
  useEffect(() => () => stopLibPreview(), []);
  const ready = useMemo(() => READY_CLIPS.map((r) => ({ r, d: char && fx ? readyData(S().doc.scene, char, r) : null })), [char, fx]);      // eslint-disable-line react-hooks/exhaustive-deps
  const hit = (n: string) => !q.trim() || n.toLowerCase().includes(q.trim().toLowerCase());
  return <div className="fcl">
    <h4><GuideButton id="an-fcliplib" />📚 Facial Clip Library</h4>
    <p className="dim fcl-for">{char ? <>For <b>{nameOf(sc, char)}</b> at frame <b>{f}</b>{fx ? "" : " - no expressions yet (🙂 Facial Animation Setup)"}</> : "Select a character whose head is made of your own layers (▶ Examples › 18)."}</p>
    <div className="row fcl-top"><input className="fcl-q" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
      <button className="mini" data-fclb="paste" disabled={!board.data || !char} title={board.data ? `Paste "${board.data.name}" (copied from ${board.from}) on the character at the playhead` : "⧉ Copy a clip first (Face Puppet clip list, or right-click a clip on the timeline)"} onClick={() => pasteFClip(char)}>📋 Paste{board.data ? ` "${board.data.name}"` : ""}</button></div>
    <div className="fcl-h">Ready-made <em>{READY_CLIPS.length}</em></div>
    <div className="fcl-list" data-fcl-sec="ready">{ready.filter(({ r }) => hit(r.name)).map(({ r, d }) => <Item key={r.id} r={"r:" + r.id} name={r.name} d={d} tip={r.tip} char={char} />)}</div>
    <UserCreatedHead kind="fclip" count={mine.length} />
    <div className="fcl-list" data-fcl-sec="user">{mine.length ? mine.filter((p) => hit(p.name)).map((p) => <Item key={p.id} r={"u:" + p.id} name={p.name} d={p.data} tip="Your clip" char={char} extra={<PresetActions p={p} />} />)
      : <p className="dim">None yet: ★ To library on a clip (🎎 Face Puppet's clip list, or right-click a clip on the timeline) keeps it here, for every project and character.</p>}</div>
    <p className="dim fcl-how">Double-click or ＋ = on the character at the playhead · drag onto a 🎬 Facial Clip row = at that frame · ▶ = watch it first.</p>
  </div>;
}
export const openFClipLib = () => wm.open("fclib");
