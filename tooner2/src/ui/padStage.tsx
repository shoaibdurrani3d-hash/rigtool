// E8 🎛 Puppet Stage (Animate › Windows): pads on keys of the keyboard. The acting itself: core/pads.ts. While "Keys on" is lit, the pads' keys
// come before every shortcut. ● Record plays the timeline once from the playhead; the take is one undo step.
import { create } from "zustand";
import { useEffect, useState } from "react";
import { applyPose } from "../core/anim";
import { addPad, allFaces, freeKey, KEYROW, lookNow, padsOf, press, release, setPad, starter, type Held, type Look, type Pad, type PadMode } from "../core/pads";
import { ownList } from "../core/faceExpr";
import { fxOf } from "../core/faceSetup";
import { mclipsOf } from "../core/motionClips";
import { SFX } from "../core/sfx";
import type { Id, Scene } from "../core/types";
import { charOf, rigOf } from "../core/rig";
import { preview } from "./audioPlayer";
import { shotCam } from "../core/camera";
import { useApp } from "./store";

const S = () => useApp.getState();
interface PU { live: boolean; rec: boolean; edit: string | null; adding: boolean; down: Record<string, Held>; pop: Record<string, number> }
export const usePads = create<PU>(() => ({ live: false, rec: false, edit: null, adding: false, down: {}, pop: {} }));
const U = () => usePads.getState(), set = (p: Partial<PU>) => usePads.setState(p);
const icons: Record<string, string> = { Smile: "🙂", Happy: "😄", Laugh: "😆", Sad: "😢", Cry: "😭", Angry: "😠", Surprise: "😮", Scared: "😨", Evil: "😈", Smug: "😏", Blink: "😑", Neutral: "😐", Disgust: "🤢", Shy: "😊", Sleepy: "😴", Thinking: "🤔" };

// ---------------- acting ----------------
let before: Scene | null = null, offPlay: (() => void) | null = null;
const write = (next: Scene, label: string) => { if (next === S().doc.scene) return; const posed = applyPose(next, S().frame); if (U().rec) S().preview(posed); else S().setScene(posed, label, null, true); };
export function padDown(p: Pad) {
  const s = S().doc.scene, f = S().frame, was = U().down[p.id]; if (p.char && !s.nodes[p.char]) { S().say(`${p.n}: its character is gone`); return; }
  if (was && p.mode === "hold") return;
  if (was && p.mode === "switch") { write(release(s, p, f, was), p.n + " off"); const d = { ...U().down }; delete d[p.id]; set({ down: d }); return; }
  const r = press(s, p, f); set({ pop: { ...U().pop, [p.id]: Date.now() }, down: p.mode === "stay" ? U().down : { ...U().down, [p.id]: r.held } }); write(r.scene, "Stage: " + p.n);
  if (p.sfx) preview(S().doc.scene, "sfx:" + p.sfx);
}
export function padUp(p: Pad) { const h = U().down[p.id]; if (!h || p.mode !== "hold") return; const d = { ...U().down }; delete d[p.id]; set({ down: d }); write(release(S().doc.scene, p, S().playing ? S().frame : S().frame + Math.max(1, p.ease) + 2, h), p.n + " off"); }
export function startTake() {
  const s = S(), A = s.doc.scene.anim, last = A?.frames ?? 120; if (!padsOf(s.doc.scene).length) { s.say("Add a pad first"); return; }
  if (s.frame >= last - 1) s.setFrame(0); if (!A) s.setScene({ ...S().doc.scene, anim: { fps: 24, frames: 120, tracks: {} } }, "Timeline"); before = S().doc.scene; set({ rec: true, live: true, down: {} }); useApp.setState({ timeline: true, playing: true }); let f0 = S().frame;
  offPlay = useApp.subscribe((q) => { if (!U().rec) return; if (!q.playing || q.frame < f0 - 2 || q.frame >= last) { stopTake(); return; } f0 = q.frame; }); S().say("● Recording: press the pads. Space or Esc stops");
}
export function stopTake() {
  offPlay?.(); offPlay = null; const b = before; before = null; if (!b) return; const f = Math.min(S().frame, S().doc.scene.anim?.frames ?? 120); let sc = S().doc.scene; for (const [id, h] of Object.entries(U().down)) { const p = padsOf(sc).find((q) => q.id === id); if (p?.mode === "hold") sc = release(sc, p, f, h); }
  set({ rec: false, down: {} }); useApp.setState({ playing: false }); if (sc === b || sc.anim === b.anim && sc.audio === b.audio) { S().say("Nothing was pressed"); return; }
  S().preview(b); S().setScene(applyPose({ ...sc, pads: b.pads }, f), "Stage: take", null, true); S().say("● The take is on the timeline. ▶ to watch it, Ctrl+Z takes all of it back");
}
const typing = (t: EventTarget | null) => { const el = t as HTMLElement | null; return !!el && (el.tagName === "TEXTAREA" || el.isContentEditable || (el.tagName === "INPUT" && !["checkbox", "radio", "range", "button"].includes((el as HTMLInputElement).type))); };
const keyOf = (e: KeyboardEvent) => (e.ctrlKey || e.metaKey || e.altKey ? "" : /^Digit\d$/.test(e.code) ? e.code.slice(5) : e.key.length === 1 ? e.key.toUpperCase() : "");
if (typeof window !== "undefined") {
  window.addEventListener("keydown", (e) => { const u = U(); if (!u.live || typing(e.target) || S().mode !== "animate") return; if (u.rec && (e.code === "Space" || e.key === "Escape")) { e.preventDefault(); e.stopImmediatePropagation(); stopTake(); return; }
    const p = keyOf(e) ? padsOf(S().doc.scene).find((q) => q.key === keyOf(e)) : undefined; if (!p) return; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) padDown(p); }, true);
  window.addEventListener("keyup", (e) => { const k = e.key.length === 1 ? e.key.toUpperCase() : "", d = /^Digit\d$/.test(e.code) ? e.code.slice(5) : k; if (!d) return; for (const p of padsOf(S().doc.scene)) if (p.key === d && U().down[p.id]) padUp(p); }, true);
  window.addEventListener("blur", () => { for (const p of padsOf(S().doc.scene)) if (p.mode === "hold" && U().down[p.id]) padUp(p); });
}

// ---------------- the window ----------------
const people = (s: Scene): Id[] => s.root.filter((q) => !!rigOf(s.nodes[q]));
const MODES: [PadMode, string][] = [["stay", "Stays"], ["hold", "While held"], ["switch", "On / off"]];
export function PadStage() {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), u = usePads(), pads = padsOf(sc), [who, setWho] = useState<Id | null>(null), [ask, setAsk] = useState<string | null>(null);
  const ppl = people(sc), picked = charOf(sc, sel[0])?.id ?? null, char = picked ?? (who && sc.nodes[who] ? who : ppl[0] ?? null), n = char ? sc.nodes[char]?.name : "", face = !!char && !!fxOf(sc, char), ed = pads.find((p) => p.id === u.edit) ?? null;
  useEffect(() => { if (picked) setWho(picked); }, [picked]); useEffect(() => () => { set({ live: false, adding: false, edit: null }); if (U().rec) stopTake(); }, []);
  useEffect(() => { if (!ask) return; const k = (e: KeyboardEvent) => { e.preventDefault(); e.stopImmediatePropagation(); const c = keyOf(e); if (e.key === "Escape") { setAsk(null); return; } if (!c || !KEYROW.includes(c)) return; S().setScene(setPad(S().doc.scene, ask, { key: c }), "Pad key", null, true); setAsk(null); }; window.addEventListener("keydown", k, true); return () => window.removeEventListener("keydown", k, true); }, [ask]);
  const add = (p: Parameters<typeof addPad>[1]) => { if (!freeKey(sc)) { S().say("All 35 keys are taken"); return; } const q = addPad(S().doc.scene, p); S().setScene(q, "Add a pad", null, true); set({ adding: false }); const l = padsOf(q); S().say(`${p.n} is on the key ${l[l.length - 1].key}`); };
  const chg = (id: string, p: Partial<Pad> | null, label = "Change the pad") => S().setScene(setPad(S().doc.scene, id, p), label, p && "n" in p ? "padname" : null, true);
  const clips = char ? [...new Map(mclipsOf(sc, char).map((c) => [c.name, c])).values()] : [], obj = sel.length === 1 && !picked ? sel[0] : null, objN = obj ? sc.nodes[obj]?.name : "";
  const look = (w: Look, name: string, icon: string) => { if (!char) return; const v = lookNow(sc, char, w); if (!Object.keys(v).length) { S().say(`${n} has nothing to keep for ${name.toLowerCase()} yet`); return; } add({ n: name + " " + (pads.filter((q) => q.what === w).length + 1), icon, mode: "stay", ease: w === "pose" ? 6 : 4, char, vals: v, what: w }); };
  return <div className="pads" data-live={u.live ? 1 : 0}>
    <div className="row pads-top"><button className={"pads-rec" + (u.rec ? " on" : "")} onClick={() => (u.rec ? stopTake() : startTake())} title="Plays from the playhead and writes what you press (Space or Esc stops)">{u.rec ? "■ Stop" : "● Record"}</button><button className={"pads-live" + (u.live ? " on" : "")} onClick={() => set({ live: !u.live })} title="The keys of the pads act; off = the keys are the normal shortcuts">⌨ Keys {u.live ? "on" : "off"}</button></div>
    {!pads.length ? <p className="dim">Pads are keys of the keyboard that act: a face, a pose, a motion, a camera cut, a sound.</p> : null}
    <div className="pad-grid">{pads.map((p) => <div key={p.id + (u.pop[p.id] ?? "")} className={"pad" + (u.down[p.id] ? " held" : "") + (u.pop[p.id] && Date.now() - u.pop[p.id] < 400 ? " pop" : "") + (u.edit === p.id ? " ed" : "")} data-pad={p.key} title={`${p.n}${p.char && sc.nodes[p.char] ? " · " + sc.nodes[p.char].name : ""} · ${MODES.find((m) => m[0] === p.mode)![1]}`} onPointerDown={(e) => { if ((e.target as HTMLElement).closest(".pad-ed")) return; e.currentTarget.setPointerCapture(e.pointerId); padDown(p); }} onPointerUp={() => padUp(p)}>
      <kbd>{p.key || "–"}</kbd><span className="ic">{p.icon}</span><span className="nm">{p.n}</span><button className="pad-ed" title="Key, name, how it works" onClick={() => set({ edit: u.edit === p.id ? null : p.id, adding: false })}>✎</button></div>)}
      <button className="pad add" onClick={() => set({ adding: !u.adding, edit: null })}><span className="ic">＋</span><span className="nm">Add</span></button></div>
    {ed ? <div className="pads-box" data-padedit={ed.id}><div className="prop"><span>Key</span><button className={"pads-key" + (ask === ed.id ? " on" : "")} onClick={() => setAsk(ask === ed.id ? null : ed.id)}>{ask === ed.id ? "press a key…" : ed.key || "none"}</button></div>
      <div className="prop"><span>Name</span><input value={ed.n} onChange={(e) => chg(ed.id, { n: e.target.value })} /></div>
      {ed.sfx ? <label className="prop slider"><span>Loud</span><input type="range" min={0.1} max={2} step={0.05} value={ed.k ?? 1} onChange={(e) => chg(ed.id, { k: +e.target.value })} /><code>{Math.round((ed.k ?? 1) * 100)}%</code></label> : <>
        <div className="prop"><span>It</span><div className="seg pads-mode">{MODES.map(([m, l]) => <button key={m} className={ed.mode === m ? "on" : ""} onClick={() => chg(ed.id, { mode: m })}>{l}</button>)}</div></div>
        {ed.show ? null : <label className="prop slider" data-k="pad-ease"><span>Soft: frames</span><input type="range" min={0} max={36} step={1} value={ed.ease} onChange={(e) => chg(ed.id, { ease: +e.target.value })} /><code>{ed.ease}</code></label>}
        {ed.expr ? <label className="prop slider"><span>Strength</span><input type="range" min={0.2} max={1.5} step={0.05} value={ed.k ?? 1} onChange={(e) => chg(ed.id, { k: +e.target.value })} /><code>{Math.round((ed.k ?? 1) * 100)}%</code></label> : null}</>}
      {ed.vals && ed.char && ed.what ? <button className="mini" onClick={() => chg(ed.id, { vals: lookNow(sc, ed.char!, ed.what!) }, "Pad: as it is now")}>⟳ As it is now</button> : null}
      <button className="mini pads-del" onClick={() => { chg(ed.id, null, "Delete the pad"); set({ edit: null }); }}>🗑 Delete the pad</button></div> : null}
    {u.adding || !pads.length ? <div className="pads-box">
      {ppl.length > 1 ? <div className="prop"><span>Who</span><select value={char ?? ""} onChange={(e) => { setWho(e.target.value); S().select([e.target.value]); }}>{ppl.map((q) => <option key={q} value={q}>{sc.nodes[q].name}</option>)}</select></div> : null}
      {face && !pads.some((p) => p.expr && p.char === char) ? <button className="primary pads-start" onClick={() => { const q = starter(S().doc.scene, char!); S().setScene(q, "Starter faces", null, true); set({ adding: false, live: true }); S().say("Eight faces are on the keys. Press 1, 2, 3…"); }}>＋ Starter faces for {n} (keys {[...KEYROW].filter((k) => !pads.some((p) => p.key === k)).slice(0, 8).join(" ")})</button> : null}
      {face ? <><h5>Face</h5><div className="pads-list">{[...ownList(sc, char!).map((q) => q.n), ...allFaces()].map((q, i) => <button key={q + i} data-face={q} onClick={() => add({ n: q, icon: icons[q] ?? "🙂", mode: q === "Blink" ? "hold" : "stay", ease: q === "Blink" ? 2 : 4, char: char!, expr: q, k: 1 })}>{icons[q] ?? "★"} {q}</button>)}</div></> : null}
      {char ? <><h5>As {n} is now</h5><div className="pads-list"><button data-look="face" onClick={() => look("face", "Face", "🙂")}>🙂 Face</button><button data-look="hands" onClick={() => look("hands", "Hands", "✋")}>✋ Hands</button><button data-look="pose" onClick={() => look("pose", "Pose", "🕺")}>🕺 Pose</button></div>
        <h5>Motion</h5><div className="pads-list">{clips.map((c) => <button key={c.id} data-motion={c.name} onClick={() => add({ n: c.name.slice(0, 22), icon: "🏃", mode: "stay", ease: 8, char: char!, clip: { ...c, weight: undefined, wk: undefined, mask: c.mask } })}>🏃 {c.name}</button>)}{!clips.length ? <span className="dim">Put a motion on {n} first (Character › 3D Motion); then it can be a pad.</span> : null}</div></> : <p className="dim">Add a character for faces, poses and motions.</p>}
      <h5>Scene</h5><div className="pads-list">{obj ? <button data-show onClick={() => add({ n: objN.slice(0, 22), icon: "👁", mode: "switch", ease: 0, show: obj })}>👁 Show / hide {objN}</button> : <span className="dim">Pick an object to show and hide it with a key.</span>}{(sc.shots ?? []).map((q) => <button key={q.id} data-padshot={q.name} onClick={() => add({ n: q.name, icon: "🎥", mode: "stay", ease: 0, shot: shotCam(q) })}>🎥 {q.name}</button>)}</div>
      <h5>Sound</h5><div className="pads-list">{SFX.map((q) => <button key={q.id} data-sfx={q.id} onClick={() => add({ n: q.label, icon: "🔊", mode: "stay", ease: 0, sfx: q.id, k: 1 })}>🔊 {q.label}</button>)}</div>
    </div> : null}
  </div>;
}
