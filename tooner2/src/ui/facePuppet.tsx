// F4 (face mockup sheet F4): the 🎭 Face Puppet window (Cartoon Animator's Face Puppet, Stage). Face Animation Profile -> Full Face Control
// presets (each = a held expression + the features that follow the mouse, with weights); Clear Selection; Puppet Head; Solo Feature
// Selection; Advanced (a weight per feature); Blend data on next recording; Preview (Space: the mouse anywhere on the screen drives the
// face live); Record (Ctrl+Enter, or Record then Space): the timeline plays from the playhead and the face is keyed every frame (thinned
// after), one undo per take. Space / Esc stops.
import { create } from "zustand";
import { useEffect, useState } from "react";
import type { Id } from "../core/types";
import { useApp } from "./store";
import { blendVals, keyMany, PF_LABEL, PFEATS, PROFILES, puppetVals, showVals, type PF } from "../core/faceKeys";
import { ensureFx, fxOf } from "../core/faceSetup";
import { reduceKeys } from "../core/motion3d";
import { addFClip, blendIntoNext, breakFClip, clipFromFrames, durOf, endOf, fadeIn, fclipsOf, flattenFClip, removeFClip, setFClip } from "../core/faceClips";
import { faceChar } from "./faceKeys";
import { copyFClip, openFClipLib, pasteFClip, saveFClip, useFCB } from "./fclipLibrary";
import type { ToolHandler } from "./tools";

interface FPUI { profile: string; preset: string | null; feats: PF[]; w: Partial<Record<PF, number>>; base: Record<string, number>; blend: boolean; adv: boolean; state: "" | "preview" | "armed" | "rec"; asClip: boolean; sel: string | null; set: (p: Partial<FPUI>) => void }      // asClip = record a facial clip (F6), sel = the picked clip
const P0 = PROFILES.Comic[0];
export const useFP = create<FPUI>((set) => ({ profile: "Comic", preset: P0.name, feats: [...P0.feats], w: { ...(P0.w ?? {}) }, base: { ...P0.base }, blend: false, adv: false, state: "", asClip: true, sel: null, set: (p) => set(p) }));
const S = () => useApp.getState(), U = () => useFP.getState();

// the mouse anywhere on the screen: -1..1 from the middle (y + = up) and how fast it moves (screens per second, smoothed)
export const mouse = { x: 0, y: 0, speed: 0, at: 0, down: false };
if (typeof window !== "undefined") window.addEventListener("pointermove", (e) => {
  const W = window.innerWidth / 2 || 1, H = window.innerHeight / 2 || 1, x = Math.max(-1, Math.min(1, (e.clientX - W) / W)), y = Math.max(-1, Math.min(1, -(e.clientY - H) / H)), now = performance.now(), dt = Math.max(1, now - (mouse.at || now - 16)) / 1000;
  const v = Math.hypot(x - mouse.x, y - mouse.y) / 2 / dt; mouse.speed = mouse.speed * 0.8 + Math.min(4, v) * 0.2; mouse.x = x; mouse.y = y; mouse.at = now;
}, { passive: true });
// the left button = a blink while the puppet runs (Cartoon Animator); it clicks nothing else then
if (typeof window !== "undefined") for (const [ev, on] of [["pointerdown", true], ["pointerup", false]] as const) window.addEventListener(ev, (e) => { if (e.button !== 0) return; const run = S().tool === "fpup" && (U().state === "preview" || U().state === "rec"), btn = (e.target as HTMLElement | null)?.closest?.("[data-fpb],[data-preset]"); mouse.down = on && run && !btn; if (run && on && !btn) { e.preventDefault(); e.stopPropagation(); } }, true);
const inp = (t: number) => { const idle = (performance.now() - mouse.at) / 1000; return { x: mouse.x, y: mouse.y, blink: mouse.down, speed: idle > 0.12 ? mouse.speed * Math.max(0, 1 - (idle - 0.12) * 4) : mouse.speed, t }; };      // a still mouse stops talking

let raf = 0, stopFn: (() => void) | null = null;
export function stopPuppet() { const f = stopFn; stopFn = null; if (raf) cancelAnimationFrame(raf); raf = 0; if (f) f(); U().set({ state: "" }); }
// ▶ Preview: the face follows the mouse; nothing is keyed (the scene comes back when it stops)
export function startPreview(charId: Id) {
  stopPuppet(); const base = S().doc.scene, t0 = performance.now(); U().set({ state: "preview" });
  const tick = (now: number) => { const u = U(); S().preview(showVals(base, charId, puppetVals(base, charId, u.feats, u.w, u.base, inp((now - t0) / 1000)))); raf = requestAnimationFrame(tick); };
  stopFn = () => S().preview(base); raf = requestAnimationFrame(tick);
  S().say("🎭 Preview: move the mouse anywhere - Space or Esc stops");
}
// ● Record: the timeline plays from the playhead; every frame the puppet's values are taken (Blend: on top of the keys there) - as ONE
// facial clip on the character's Facial Clip row (F6, Cartoon Animator), or (Record as a clip off) as keys on its Head / Face / Eye rows
export function startRecord(charId: Id) {
  stopPuppet(); const before = S().doc.scene, A = before.anim, fps = A?.fps ?? 24, f0 = S().frame, f1 = Math.max(f0 + 1, A?.frames ?? f0 + 48), touched = new Set<string>(), asClip = U().asClip, frames: Record<string, number>[] = [];
  let cur = f0, last = 0, acc = 0; const t0 = performance.now(); U().set({ state: "rec" });
  const sample = () => {      // the values for the frame now, shown at once (and kept)
    const u = U(), s = S().doc.scene; let v = puppetVals(s, charId, u.feats, u.w, u.base, inp((performance.now() - t0) / 1000)); if (u.blend) v = blendVals(before, charId, cur, v);
    Object.keys(v).forEach((p) => touched.add(p));
    if (asClip) { frames.push(v); S().preview(showVals(s, charId, v)); } else S().preview(keyMany(s, charId, cur, v, true));
  };
  const step = () => { if (++cur > f1) return false; S().setFrame(cur); sample(); return true; };
  const tick = (now: number) => { if (!last) last = now; acc = Math.min(2, acc + ((now - last) / 1000) * fps); last = now; while (acc >= 1) { acc -= 1; if (!step()) { stopPuppet(); return; } } raf = requestAnimationFrame(tick); };
  stopFn = () => {
    const end = Math.min(cur, f1); if (!touched.size) return;
    if (asClip) { const n = fclipsOf(before, charId).length + 1, c = clipFromFrames(charId, "Puppet take " + n, f0, frames); S().preview(addFClip(before, c)); S().commitFrom(before, `Face Puppet: clip "${c.name}", frames ${f0} - ${f0 + c.len}`); U().set({ sel: c.id }); S().setFrame(S().frame);
      S().say(`● "${c.name}" recorded as one clip (frames ${f0} - ${f0 + c.len}) on the 🎬 Facial Clip row: move / loop / speed it there, ▶ play to watch it`); return; }
    const s = reduceKeys(S().doc.scene, charId, [...touched], f0, end, 0.02); S().preview(s); S().commitFrom(before, `Face Puppet: take, frames ${f0} - ${end}`); S().say(`● Recorded frames ${f0} - ${end} (${touched.size} face values): ▶ play to watch it`);
  };
  sample(); raf = requestAnimationFrame(tick); S().say("● Recording from frame " + f0 + ": move the mouse - Space or Esc stops");
}
// Space / Ctrl+Enter / Esc while the 🎭 tool is on (capture: before the timeline's Space = play)
if (typeof window !== "undefined") window.addEventListener("keydown", (e) => {
  if (S().tool !== "fpup") return; const t = e.target as HTMLElement | null; if (t && ((t.tagName === "INPUT" && !["checkbox", "radio", "range", "button"].includes((t as HTMLInputElement).type)) || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;      // (a ticked checkbox keeps the keys working)
  const id = faceChar(S().doc.scene), st = U().state, rec = (e.ctrlKey || e.metaKey) && e.key === "Enter";
  if (st && /^[1-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { const p = PROFILES[U().profile]?.[+e.key - 1]; if (p) { e.preventDefault(); e.stopImmediatePropagation(); pickPreset(U().profile, p.name); S().say(`🎎 ${e.key} · ${p.name}`); } return; }      // 1, 2, 3...: another preset while it runs
  if (e.code !== "Space" && !rec && !(e.key === "Escape" && st)) return;
  e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return;
  if (e.key === "Escape" || (st && st !== "armed")) { stopPuppet(); return; }
  if (!id) { S().say("Select the character first"); return; }
  if (rec || st === "armed") startRecord(id); else startPreview(id);
}, true);

const pickPreset = (profile: string, name: string) => { const p = PROFILES[profile]?.find((q) => q.name === name); if (p) U().set({ preset: name, feats: [...p.feats], w: { ...(p.w ?? {}) }, base: { ...p.base } }); };
export function FacePuppetPanel() {
  const sc = useApp((s) => s.doc.scene), ui = useFP(), charId = faceChar(sc);
  useEffect(() => () => { if (U().state) stopPuppet(); }, []);
  if (!charId) return <div className="fp"><p className="dim">Click a character first: every head from the Face Creator has its expressions ready.</p></div>;
  if (!fxOf(sc, charId)) return <div className="fp"><p className="ced-p">The face has no expressions yet (🙂 Facial Animation Setup).</p><button className="mini fk-start" onClick={() => { const e = ensureFx(S().doc.scene, charId); if (!e.ok) S().say(e.why ?? ""); else S().setScene(e.scene, "Facial Animation Setup"); }}>🙂 Make the expressions</button></div>;
  const tog = (k: PF) => U().set({ preset: null, feats: ui.feats.includes(k) ? ui.feats.filter((q) => q !== k) : [...ui.feats, k] });
  return <div className="fp" data-fp-char={charId}>
    <label className="h3-q"><span>Profile</span><select data-fp="profile" value={ui.profile} onChange={(e) => { U().set({ profile: e.target.value }); pickPreset(e.target.value, PROFILES[e.target.value][0].name); }}>{Object.keys(PROFILES).map((k) => <option key={k}>{k}</option>)}</select></label>
    <div className="fp-h">Full Face Control</div>
    <div className="fk-tpls">{(PROFILES[ui.profile] ?? []).map((p, i) => <button key={p.name} title={`Key ${i + 1} while the puppet runs`} data-preset={p.name} className={"fk-tpl" + (ui.preset === p.name ? " on" : "")} onClick={() => pickPreset(ui.profile, p.name)}>{p.name}</button>)}</div>
    <div className="fp-h">Solo Feature Selection <button className="mini" data-fpb="clear" onClick={() => U().set({ preset: null, feats: [], base: {} })}>✕ Clear Selection</button></div>
    <div className="row wrap fp-feats">{PFEATS.map((k) => <button key={k} data-pf={k} className={"mini fp-feat" + (ui.feats.includes(k) ? " on" : "")} onClick={() => tog(k)}>{k === "head" ? "🗣 Puppet Head" : PF_LABEL[k]}</button>)}</div>
    <details className="fp-adv" open={ui.adv} onToggle={(e) => U().set({ adv: (e.target as HTMLDetailsElement).open })}><summary>Advanced (weights)</summary>
      {ui.feats.map((k) => <label key={k} className="h3-q"><span>{PF_LABEL[k]}</span><input type="range" min={0} max={200} data-fpw={k} value={Math.round((ui.w[k] ?? 1) * 100)} onChange={(e) => U().set({ preset: null, w: { ...ui.w, [k]: +e.target.value / 100 } })} /><b>{Math.round((ui.w[k] ?? 1) * 100)}%</b></label>)}
    </details>
    <label className="h3-chk"><input type="checkbox" data-fp="blend" checked={ui.blend} onChange={(e) => U().set({ blend: e.target.checked })} /> Blend data on next recording</label>
    <label className="h3-chk"><input type="checkbox" data-fp="asclip" checked={ui.asClip} onChange={(e) => U().set({ asClip: e.target.checked })} /> Record as a clip (🎬 Facial Clip row; off = keys on the Head / Face / Eye rows)</label>
    <div className="row wrap fp-go">
      <button className={"mini" + (ui.state === "preview" ? " on" : "")} data-fpb="preview" onClick={() => (ui.state === "preview" ? stopPuppet() : startPreview(charId))}>{ui.state === "preview" ? "■ Stop" : "▶ Preview (Space)"}</button>
      <button className={"mini fp-rec" + (ui.state === "rec" || ui.state === "armed" ? " on" : "")} data-fpb="record" onClick={() => { if (ui.state === "rec") stopPuppet(); else { stopPuppet(); U().set({ state: "armed" }); S().setTool("fpup"); S().say("● Record armed: press Space to start (Ctrl+Enter starts at once)"); } }}>{ui.state === "rec" ? "■ Stop recording" : ui.state === "armed" ? "● Press Space…" : "● Record (Ctrl+Enter)"}</button>
    </div>
    <FacialClips charId={charId} />
    <p className="dim">{ui.state === "rec" ? "Recording: move the mouse anywhere. Space / Esc stops." : "The mouse anywhere on the screen drives the face: left / right, up / down; moving it fast = talking, click = blink, 1 2 3… = another preset. Record keeps the take from the playhead as one clip on the 🎬 Facial Clip row (or keys, with Record as a clip off)."}</p>
  </div>;
}
export function facePuppetTool(): ToolHandler {
  return { down() {}, move() {}, up() {}, overlay() {}, busy: () => U().state === "rec", cancel() { if (U().state) stopPuppet(); }, hint: () => (U().state === "rec" ? "● Recording the face: move the mouse · Space / Esc stops" : U().state === "preview" ? "🎭 Preview: move the mouse · Space / Esc stops" : "🎭 Face Puppet: Space = preview, Ctrl+Enter = record (the mouse drives the face)") };
}

// 🎬 the character's facial clips: pick one (it lights up on the timeline), rename, speed, loops, Break at the playhead, Flatten, Delete
const editC = (f: (s: import("../core/types").Scene) => import("../core/types").Scene, label: string) => { const s0 = S().doc.scene, s1 = f(s0); if (s1 !== s0) { S().setScene(s1, label); S().setFrame(S().frame); } };
function FacialClips({ charId }: { charId: Id }) {
  const sc = useApp((s) => s.doc.scene), f = useApp((s) => s.frame), sel = useFP((q) => q.sel), list = fclipsOf(sc, charId), [into, setInto] = useState(6), board = useFCB((q) => q.data);
  const head = <div className="fp-h">🎬 Facial clips {list.length ? <span className="dim">({list.length})</span> : null}
    <button className="mini" data-fcb="paste" disabled={!board} title={board ? `Paste "${board.name}" on this character at the playhead (Ctrl+V on the timeline)` : "⧉ Copy a clip first"} onClick={() => pasteFClip(charId)}>📋 Paste</button>
    <button className="mini" data-fcb="lib" title="📚 Facial Clip Library: ready-made clips and the ones you saved - double-click / drag one onto the character" onClick={openFClipLib}>📚 Library</button></div>;
  if (!list.length) return <div className="fp-clips">{head}<p className="dim">None yet: ● Record makes one (a take = one clip you can move, loop and speed up on the timeline), or take one from the 📚 Library.</p></div>;
  return <div className="fp-clips">{head}
    {list.map((c) => <div key={c.id} className={"fp-clip" + (c.id === sel ? " on" : "")} data-fclip={c.id} onClick={() => U().set({ sel: c.id })}>
      <div className="row"><input className="fp-cname" data-fc="name" value={c.name} onChange={(e) => editC((s) => setFClip(s, c.id, { name: e.target.value }), "Clip: rename")} onKeyDown={(e) => e.stopPropagation()} /><span className="dim">{c.at} - {endOf(c)}</span></div>
      <div className="row wrap fp-cnums">
        <label>Speed <input type="number" data-fc="speed" min={10} max={400} step={10} value={Math.round((c.speed ?? 1) * 100)} onChange={(e) => { const v = Math.max(10, Math.min(400, +e.target.value || 100)); editC((s) => setFClip(s, c.id, { speed: v / 100 }), "Clip: speed"); }} onKeyDown={(e) => e.stopPropagation()} />%</label>
        <label>Loops <input type="number" data-fc="loop" min={1} max={20} step={1} value={c.loop ?? 1} onChange={(e) => { const v = Math.max(1, Math.min(20, Math.round(+e.target.value || 1))); editC((s) => setFClip(s, c.id, { loop: v }), "Clip: loops"); }} onKeyDown={(e) => e.stopPropagation()} /></label>
        <span className="dim">{durOf(c)} frames</span></div>
      <div className="row wrap fp-cnums fp-blend">
        <label title="Frames it fades in from what is under it (an older clip, the clip just before it, the keys, neutral); an overlap with an older clip crossfades by itself">Blend in <input type="number" data-fc="bin" min={0} max={120} value={c.blendIn ?? 0} onChange={(e) => editC((s) => setFClip(s, c.id, { blendIn: Math.max(0, Math.min(120, Math.round(+e.target.value || 0))) || undefined }), "Clip: blend in")} onKeyDown={(e) => e.stopPropagation()} /></label>
        <label title="Frames it fades out to what is under it / after it">Blend out <input type="number" data-fc="bout" min={0} max={120} value={c.blendOut ?? 0} onChange={(e) => editC((s) => setFClip(s, c.id, { blendOut: Math.max(0, Math.min(120, Math.round(+e.target.value || 0))) || undefined }), "Clip: blend out")} onKeyDown={(e) => e.stopPropagation()} /></label>
        <select data-fc="curve" value={c.curve ?? "ease"} title="Ease = slow-fast-slow (soft), Linear = even" onChange={(e) => editC((s) => setFClip(s, c.id, { curve: e.target.value === "linear" ? "linear" : undefined }), "Clip: blend curve")}><option value="ease">Ease</option><option value="linear">Linear</option></select>
        {(() => { const all = fclipsOf(sc), i = all.findIndex((q) => q.id === c.id), fi = i >= 0 ? fadeIn(all, i) : 0; return fi > (c.blendIn ?? 0) ? <span className="dim">crossfades {fi} f (overlap)</span> : null; })()}</div>
      <div className="row wrap"><label className="fp-into">↔ Blend into the next over <input type="number" data-fc="into" min={1} max={60} value={into} onChange={(e) => setInto(Math.max(1, Math.min(60, Math.round(+e.target.value || 6))))} onKeyDown={(e) => e.stopPropagation()} /> f</label>
        <button className="mini" data-fcb="into" disabled={!list.some((q) => q.at > c.at)} title="The clip that starts next joins this one (a gap closes) and fades in over these frames" onClick={() => editC((s) => blendIntoNext(s, c.id, into), "Clip: blend into the next")}>↔ Blend</button></div>
      <div className="row wrap"><button className="mini" data-fcb="move" title="Move the clip to start at the playhead" onClick={() => editC((s) => setFClip(s, c.id, { at: f }), "Clip: move")}>⇥ To playhead</button>
        <button className="mini" data-fcb="break" disabled={f <= c.at || f >= endOf(c)} title="Two clips, cut at the playhead" onClick={() => editC((s) => breakFClip(s, c.id, f), "Clip: break")}>✂ Break</button>
        <button className="mini" data-fcb="flatten" title="The clip becomes ordinary keys on the Head / Face / Eye rows (thinned)" onClick={() => editC((s) => flattenFClip(s, c.id, (q, ch, ps, a, b) => reduceKeys(q, ch, ps, a, b, 0.02)), "Clip: flatten to keys")}>⇣ Flatten to keys</button>
        <button className="mini" data-fcb="del" onClick={() => editC((s) => removeFClip(s, c.id), "Clip: delete")}>✕ Delete</button></div>
      <div className="row wrap"><button className="mini" data-fcb="copy" title="Copy the clip (Ctrl+C with it picked on the timeline): 📋 Paste puts it on any character at the playhead" onClick={() => copyFClip(c.id)}>⧉ Copy</button>
        <button className="mini" data-fcb="save" title="Keep it in the 📚 Facial Clip Library (User Created) for every project and character - the same name replaces it" onClick={() => saveFClip(c.id)}>★ To library</button></div>
    </div>)}
  </div>;
}
