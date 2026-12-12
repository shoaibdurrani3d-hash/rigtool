// F4 (face mockup sheet F4): the 🎭 Face Puppet window (Cartoon Animator's Face Puppet, Stage). Face Animation Profile -> Full Face Control
// presets (each = a held expression + the features that follow the mouse, with weights); Clear Selection; Puppet Head; Solo Feature
// Selection; Advanced (a weight per feature); Blend data on next recording; Preview (Space: the mouse anywhere on the screen drives the
// face live); Record (Ctrl+Enter, or Record then Space): the timeline plays from the playhead and the face is keyed every frame (thinned
// after), one undo per take. Space / Esc stops.
import { create } from "zustand";
import { useEffect } from "react";
import type { Id } from "../core/types";
import { useApp } from "./store";
import { blendVals, keyMany, PF_LABEL, PFEATS, PROFILES, puppetVals, showVals, type PF } from "../core/faceKeys";
import { ensureFx, fxOf } from "../core/faceSetup";
import { reduceKeys } from "../core/motion3d";
import { faceChar } from "./faceKeys";
import type { ToolHandler } from "./tools";

interface FPUI { profile: string; preset: string | null; feats: PF[]; w: Partial<Record<PF, number>>; base: Record<string, number>; blend: boolean; adv: boolean; state: "" | "preview" | "armed" | "rec"; set: (p: Partial<FPUI>) => void }
const P0 = PROFILES.Comic[0];
export const useFP = create<FPUI>((set) => ({ profile: "Comic", preset: P0.name, feats: [...P0.feats], w: { ...(P0.w ?? {}) }, base: { ...P0.base }, blend: false, adv: false, state: "", set: (p) => set(p) }));
const S = () => useApp.getState(), U = () => useFP.getState();

// the mouse anywhere on the screen: -1..1 from the middle (y + = up) and how fast it moves (screens per second, smoothed)
export const mouse = { x: 0, y: 0, speed: 0, at: 0 };
if (typeof window !== "undefined") window.addEventListener("pointermove", (e) => {
  const W = window.innerWidth / 2 || 1, H = window.innerHeight / 2 || 1, x = Math.max(-1, Math.min(1, (e.clientX - W) / W)), y = Math.max(-1, Math.min(1, -(e.clientY - H) / H)), now = performance.now(), dt = Math.max(1, now - (mouse.at || now - 16)) / 1000;
  const v = Math.hypot(x - mouse.x, y - mouse.y) / 2 / dt; mouse.speed = mouse.speed * 0.8 + Math.min(4, v) * 0.2; mouse.x = x; mouse.y = y; mouse.at = now;
}, { passive: true });
const inp = (t: number) => { const idle = (performance.now() - mouse.at) / 1000; return { x: mouse.x, y: mouse.y, speed: idle > 0.12 ? mouse.speed * Math.max(0, 1 - (idle - 0.12) * 4) : mouse.speed, t }; };      // a still mouse stops talking

let raf = 0, stopFn: (() => void) | null = null;
export const puppetBusy = () => U().state !== "";
export function stopPuppet() { const f = stopFn; stopFn = null; if (raf) cancelAnimationFrame(raf); raf = 0; if (f) f(); U().set({ state: "" }); }
// ▶ Preview: the face follows the mouse; nothing is keyed (the scene comes back when it stops)
export function startPreview(charId: Id) {
  stopPuppet(); const base = S().doc.scene, t0 = performance.now(); U().set({ state: "preview" });
  const tick = (now: number) => { const u = U(); S().preview(showVals(base, charId, puppetVals(base, charId, u.feats, u.w, u.base, inp((now - t0) / 1000)))); raf = requestAnimationFrame(tick); };
  stopFn = () => S().preview(base); raf = requestAnimationFrame(tick);
  S().say("🎭 Preview: move the mouse anywhere - Space or Esc stops");
}
// ● Record: the timeline plays from the playhead; every frame the puppet's values are keyed (Blend: on top of the keys there)
export function startRecord(charId: Id) {
  stopPuppet(); const before = S().doc.scene, A = before.anim, fps = A?.fps ?? 24, f0 = S().frame, f1 = Math.max(f0 + 1, A?.frames ?? f0 + 48), touched = new Set<string>();
  let cur = f0, last = 0, acc = 0; const t0 = performance.now(); U().set({ state: "rec" });
  const step = () => {
    const u = U(), s = S().doc.scene; let v = puppetVals(s, charId, u.feats, u.w, u.base, inp((performance.now() - t0) / 1000)); if (u.blend) v = blendVals(before, charId, cur, v);
    Object.keys(v).forEach((p) => touched.add(p)); S().preview(keyMany(s, charId, cur, v));
    if (++cur > f1) return false; S().setFrame(cur); return true;
  };
  const tick = (now: number) => { if (!last) last = now; acc = Math.min(2, acc + ((now - last) / 1000) * fps); last = now; while (acc >= 1) { acc -= 1; if (!step()) { stopPuppet(); return; } } raf = requestAnimationFrame(tick); };
  stopFn = () => { const end = Math.min(cur, f1); if (!touched.size) return; const s = reduceKeys(S().doc.scene, charId, [...touched], f0, end, 0.02); S().preview(s); S().commitFrom(before, `Face Puppet: take, frames ${f0} - ${end}`); S().say(`● Recorded frames ${f0} - ${end} (${touched.size} face values): ▶ play to watch it`); };
  raf = requestAnimationFrame(tick); S().say("● Recording from frame " + f0 + ": move the mouse - Space or Esc stops");
}
// Space / Ctrl+Enter / Esc while the 🎭 tool is on (capture: before the timeline's Space = play)
if (typeof window !== "undefined") window.addEventListener("keydown", (e) => {
  if (S().tool !== "fpup") return; const t = e.target as HTMLElement | null; if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
  const id = faceChar(S().doc.scene), st = U().state, rec = (e.ctrlKey || e.metaKey) && e.key === "Enter";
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
  if (!charId) return <div className="fp"><p className="dim">Select a character whose head is made of your own layers (▶ Examples › 18).</p></div>;
  if (!fxOf(sc, charId)) return <div className="fp"><p className="ced-p">The face has no expressions yet (🙂 Facial Animation Setup).</p><button className="mini fk-start" onClick={() => { const e = ensureFx(S().doc.scene, charId); if (!e.ok) S().say(e.why ?? ""); else S().setScene(e.scene, "Facial Animation Setup"); }}>🙂 Make the expressions</button></div>;
  const tog = (k: PF) => U().set({ preset: null, feats: ui.feats.includes(k) ? ui.feats.filter((q) => q !== k) : [...ui.feats, k] });
  return <div className="fp" data-fp-char={charId}>
    <label className="h3-q"><span>Profile</span><select data-fp="profile" value={ui.profile} onChange={(e) => { U().set({ profile: e.target.value }); pickPreset(e.target.value, PROFILES[e.target.value][0].name); }}>{Object.keys(PROFILES).map((k) => <option key={k}>{k}</option>)}</select></label>
    <div className="fp-h">Full Face Control</div>
    <div className="fk-tpls">{(PROFILES[ui.profile] ?? []).map((p) => <button key={p.name} data-preset={p.name} className={"fk-tpl" + (ui.preset === p.name ? " on" : "")} onClick={() => pickPreset(ui.profile, p.name)}>{p.name}</button>)}</div>
    <div className="fp-h">Solo Feature Selection <button className="mini" data-fpb="clear" onClick={() => U().set({ preset: null, feats: [], base: {} })}>✕ Clear Selection</button></div>
    <div className="row wrap fp-feats">{PFEATS.map((k) => <button key={k} data-pf={k} className={"mini fp-feat" + (ui.feats.includes(k) ? " on" : "")} onClick={() => tog(k)}>{k === "head" ? "🗣 Puppet Head" : PF_LABEL[k]}</button>)}</div>
    <details className="fp-adv" open={ui.adv} onToggle={(e) => U().set({ adv: (e.target as HTMLDetailsElement).open })}><summary>Advanced (weights)</summary>
      {ui.feats.map((k) => <label key={k} className="h3-q"><span>{PF_LABEL[k]}</span><input type="range" min={0} max={200} data-fpw={k} value={Math.round((ui.w[k] ?? 1) * 100)} onChange={(e) => U().set({ preset: null, w: { ...ui.w, [k]: +e.target.value / 100 } })} /><b>{Math.round((ui.w[k] ?? 1) * 100)}%</b></label>)}
    </details>
    <label className="h3-chk"><input type="checkbox" data-fp="blend" checked={ui.blend} onChange={(e) => U().set({ blend: e.target.checked })} /> Blend data on next recording</label>
    <div className="row wrap fp-go">
      <button className={"mini" + (ui.state === "preview" ? " on" : "")} data-fpb="preview" onClick={() => (ui.state === "preview" ? stopPuppet() : startPreview(charId))}>{ui.state === "preview" ? "■ Stop" : "▶ Preview (Space)"}</button>
      <button className={"mini fp-rec" + (ui.state === "rec" || ui.state === "armed" ? " on" : "")} data-fpb="record" onClick={() => { if (ui.state === "rec") stopPuppet(); else { stopPuppet(); U().set({ state: "armed" }); S().setTool("fpup"); S().say("● Record armed: press Space to start (Ctrl+Enter starts at once)"); } }}>{ui.state === "rec" ? "■ Stop recording" : ui.state === "armed" ? "● Press Space…" : "● Record (Ctrl+Enter)"}</button>
    </div>
    <p className="dim">{ui.state === "rec" ? "Recording: move the mouse anywhere. Space / Esc stops." : "The mouse anywhere on the screen drives the face: left / right, up / down; moving it fast = talking. Record keys every frame from the playhead (Head / Face / Eye rows)."}</p>
  </div>;
}
export function facePuppetTool(): ToolHandler {
  return { down() {}, move() {}, up() {}, overlay() {}, busy: () => U().state === "rec", cancel() { if (U().state) stopPuppet(); }, hint: () => (U().state === "rec" ? "● Recording the face: move the mouse · Space / Esc stops" : U().state === "preview" ? "🎭 Preview: move the mouse · Space / Esc stops" : "🎭 Face Puppet: Space = preview, Ctrl+Enter = record (the mouse drives the face)") };
}
