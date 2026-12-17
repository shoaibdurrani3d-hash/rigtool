// MP-1 🕹 Motion Pilot window (Cartoon Animator 5.2's Motion Pilot; owner 2026-12-17 "Build MP-1", mockup tests/browser/mockups-mp1.html):
// puppet the selected character or object with the mouse. ① Transform ② Wave ③ Motion ④ Flock + ⚙ Puppet Settings, 8 templates + 💾 your
// own. 👁 Preview / ● Record arm it, Space starts and stops, Esc / right-click cancels. A recorded take = ONE "🕹 Pilot take N" clip on each
// piloted object's 🎥 Motion row (core/pilot.ts + core/pilotRun.ts).
import { create } from "zustand";
import { useEffect, useState } from "react";
import type { Id, Scene } from "../core/types";
import { useApp } from "./store";
import { applyPose, newAnim } from "../core/anim";
import { PILOT_DEFAULT, PILOT_TEMPLATES, PUPPET_DEFAULT, type PilotOpts, type PIn, type PuppetSet } from "../core/pilot";
import { finishSession, pilotTarget, showSession, startSession, stepSession, type PKind, type PSession, type PSource } from "../core/pilotRun";
import { toLib3D } from "../core/lib3d";
import type { LibAnim } from "../core/motionLib";
import { CLIPS } from "../core/ffdLib";
import { loadLib } from "./motion3dPanel";
import { savePreset, usePresetList, deletePreset } from "./presetStore";
import { GuideButton } from "./guideView";
import type { ToolHandler } from "./tools";

type MPState = "" | "armP" | "armR" | "preview" | "rec";
interface MPUI { o: PilotOpts; set: PuppetSet; tpl: string; state: MPState; showSet: boolean; lib: LibAnim[]; frames: number; put: (p: Partial<MPUI>) => void }
export const useMP = create<MPUI>((set) => ({ o: { ...PILOT_DEFAULT }, set: { ...PUPPET_DEFAULT }, tpl: "", state: "", showSet: false, lib: [], frames: 0, put: (p) => set(p) }));
const S = () => useApp.getState(), U = () => useMP.getState();
const setO = (p: Partial<PilotOpts>) => U().put({ o: { ...U().o, ...p }, tpl: "" });
const setS = (p: Partial<PuppetSet>) => U().put({ set: { ...U().set, ...p } });
let libP: Promise<LibAnim[]> | null = null;
const libReady = () => (libP ??= loadLib().then((c) => { const a = toLib3D(c.lib).anims; U().put({ lib: a }); return a; }));

// the cursor anywhere over the canvas (world units), the wheel notches while piloting, a click on the canvas
const cur = { x: 0, y: 0, ok: false };
let wheel = 0, click = false;
const toWorld = (cx: number, cy: number): [number, number] | null => { const el = document.querySelector(".t2-viewport"); if (!el) return null; const r = el.getBoundingClientRect(), v = S().view; return [v.cx + (cx - r.left - r.width / 2) / v.zoom, v.cy + (cy - r.top - r.height / 2) / v.zoom]; };
const running = () => U().state === "preview" || U().state === "rec";
if (typeof window !== "undefined") {
  window.addEventListener("pointermove", (e) => { const w = toWorld(e.clientX, e.clientY); if (w) { cur.x = w[0]; cur.y = w[1]; cur.ok = true; } }, { passive: true });
  window.addEventListener("wheel", (e) => { if (!running() || !U().o.moveZ) return; e.preventDefault(); e.stopPropagation(); wheel += e.deltaY < 0 ? 1 : -1; }, { capture: true, passive: false });      // Move Z: the wheel sizes it (the view does not zoom meanwhile)
}

// what is piloted: the selection's character / object, or the flock (leader first)
function targetsNow(s: Scene, o: PilotOpts): Id[] {
  const sel = S().selection.map((id) => pilotTarget(s, id)?.id).filter((x): x is Id => !!x);
  if (!o.flock) return sel.slice(0, 1);
  const lead = o.leader && s.nodes[o.leader] ? o.leader : sel[0]; if (!lead) return [];
  return [lead, ...o.members.filter((m) => m !== lead && s.nodes[m])];
}
const kindLabel: Record<PKind, string> = { rig: "character", fb: "free-bone character", obj: "object" };
async function sourceOf(o: PilotOpts): Promise<PSource> {
  if (!o.motion || !o.mId) return null;
  if (o.mKind === "ffd") return { kind: "ffd", id: o.mId };
  const a = (await libReady()).find((q) => q.id === o.mId); return a ? { kind: "lib", src: { kind: "lib", anim: a }, id: a.id, name: a.n } : null;
}

let raf = 0, sess: PSession | null = null, before: Scene | null = null, f0 = 0, at = 0;
const input = (): PIn => { const c = click; click = false; return { x: cur.x, y: cur.y, wheel, click: c }; };
// ▶ start piloting (Preview: nothing is kept; Record: the timeline runs from the playhead and every frame is kept)
export async function startPilot(rec: boolean) {
  stopPilot(false); const o = U().o, set = U().set, s0 = S().doc.scene, ids = targetsNow(s0, o);
  if (!ids.length) { S().say("🕹 Select a character or an object to pilot (with ④ Flock: the leader and its followers)"); U().put({ state: "" }); return; }
  const src = await sourceOf(o); if (o.motion && o.mId && !src) S().say("🕹 The motion in ③ could not be loaded: piloting without it");
  if (!cur.ok) { const n = s0.nodes[ids[0]]; cur.x = n?.t.x ?? 0; cur.y = n?.t.y ?? 0; }
  const A = s0.anim ?? newAnim(), fps = A.fps ?? 24; f0 = S().frame; at = f0; wheel = 0; click = false; before = s0;
  const ext: Scene = rec ? { ...s0, anim: { ...A, frames: Math.max(A.frames, f0 + fps * 120) } } : s0, v = S().view;
  sess = startSession(ext, ids, o, set, src, [cur.x, cur.y], [v.cx, v.cy]);
  U().put({ state: rec ? "rec" : "preview", frames: 0 });
  let last = 0, acc = 0;
  const tick = (now: number) => {
    if (!sess) return; if (!last) last = now; const dt = Math.min(0.25, (now - last) / 1000); last = now;
    acc += dt * fps * (rec && set.half ? 0.5 : 1); let stepped = false;
    while (acc >= 1) { acc -= 1; stepSession(sess, input(), rec); stepped = true; if (rec) at++; }
    if (stepped) {
      if (rec) { useApp.setState({ frame: at, time: at / fps }); S().preview(showSession(sess, applyPose(sess.base, at), at)); U().put({ frames: at - f0 }); }
      else S().preview(showSession(sess, sess.base, f0));
    }
    raf = requestAnimationFrame(tick);
  };
  S().preview(sess.base); raf = requestAnimationFrame(tick);
  S().say(rec ? `● Recording from frame ${f0}: move the mouse - Space stops (keeps the take), Esc cancels` : "👁 Preview: move the mouse - Space or Esc stops (nothing is kept)");
}
// ■ stop: keep = a recorded take becomes clips (one undo step); otherwise everything goes back as it was
export function stopPilot(keep: boolean) {
  if (raf) cancelAnimationFrame(raf); raf = 0; const s = sess, b = before, st = U().state; sess = null; before = null;
  if (st === "preview" || st === "rec" || st === "armP" || st === "armR") U().put({ state: "" });
  if (!s || !b) return;
  if (st === "rec" && keep && s.n > 0) {
    const r = finishSession(s, b, f0), n = s.n; S().preview(applyPose(r.scene, f0)); S().commitFrom(b, `Motion Pilot: ${r.clips.length} take clip(s), frames ${f0} - ${f0 + n}`); S().setFrame(f0);
    S().say(`🕹 Recorded frames ${f0} - ${f0 + n}: ${r.clips.length > 1 ? r.clips.length + " take clips (one per object)" : "one take clip"} on the 🎥 Motion row - ▶ play to watch, drag / loop / Flatten it there`); return;
  }
  S().preview(b); S().setFrame(f0); if (st === "rec") S().say("🕹 Take cancelled - nothing was recorded");
}
// Space / Esc while the 🕹 tool is on or piloting (capture: before the timeline's Space = play)
if (typeof window !== "undefined") window.addEventListener("keydown", (e) => {
  if (S().tool !== "pilot" && !U().state) return; const t = e.target as HTMLElement | null;
  if (t && ((t.tagName === "INPUT" && !["checkbox", "radio", "range", "button"].includes((t as HTMLInputElement).type)) || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
  const st = U().state;
  if (e.code === "Space") { e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return; if (st === "preview" || st === "rec") stopPilot(true); else void startPilot(st === "armR"); return; }
  if (e.key === "Escape" && st) { e.preventDefault(); e.stopImmediatePropagation(); stopPilot(false); }
}, true);
export function motionPilotTool(): ToolHandler {
  return { down() { if (running()) click = true; }, move() {}, up() {}, overlay() {}, busy: () => running(),
    cancel() { if (U().state) stopPilot(false); }, finish() { if (!U().state) return false; stopPilot(false); return true; },
    hint: () => (U().state === "rec" ? `● Recording (${U().frames} frames): move the mouse · click = ③ Motion click trigger · Space keeps it · Esc cancels` : U().state === "preview" ? "👁 Preview: move the mouse · Space / Esc stops" : U().state === "armR" ? "● Record armed: press Space to start" : "🕹 Motion Pilot: Space = preview · ● Record then Space = record a take") };
}

// ---------------- the window ----------------
const Tog = ({ on, set, k, children, title }: { on: boolean; set: (v: boolean) => void; k: string; children: React.ReactNode; title?: string }) => <button className={"mini mp-tog" + (on ? " on" : "")} data-mp={k} title={title} onClick={() => set(!on)}>{children}</button>;
const Seg = <T extends string>({ v, opts, set, k }: { v: T; opts: [T, string][]; set: (v: T) => void; k: string }) => <span className="ced-seg mp-seg" data-mp={k}>{opts.map(([id, l]) => <button key={id} className={"mini" + (v === id ? " on" : "")} data-v={id} onClick={() => set(id)}>{l}</button>)}</span>;
const Rng = ({ label, v, min, max, set, k, unit = "" }: { label: string; v: number; min: number; max: number; set: (v: number) => void; k: string; unit?: string }) => <label className="h3-q mp-rng"><span>{label}</span><input type="range" data-mp={k} min={min} max={max} value={v} onChange={(e) => set(+e.target.value)} /><b>{v}{unit}</b></label>;
const Num = ({ v, set, k, min, max }: { v: number; set: (v: number) => void; k: string; min: number; max: number }) => <input type="number" className="mp-num" data-mp={k} value={v} min={min} max={max} onChange={(e) => set(Math.max(min, Math.min(max, +e.target.value || 0)))} onKeyDown={(e) => e.stopPropagation()} />;
function Sec({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(id !== "flock");
  return <div className="mp-sec" data-mpsec={id}><div className="mp-sh" onClick={() => setOpen(!open)}>{open ? "▾" : "▸"} {title}</div>{open ? <div className="mp-sb">{children}</div> : null}</div>;
}
function applyTemplate(v: string, kind: PKind | null) {
  const mine = v.startsWith("u:"), u = U();
  if (mine) { return; }
  const t = PILOT_TEMPLATES.find((q) => q.id === v); if (!t) return;
  const keep = { leader: u.o.leader, members: u.o.members };
  let o: PilotOpts = { ...PILOT_DEFAULT, ...t.o, ...keep, ...(t.o.flock ? {} : { flock: u.o.flock }) };
  if (t.motion) { if (kind === "obj") { o = { ...o, motion: false }; S().say(`🕹 "${t.name}": its ${t.motion[1]} motion is for characters - an object takes an FFD clip in ③ Motion`); } else o = { ...o, mKind: "lib", mId: t.motion[0], mName: t.motion[1] }; }
  U().put({ o: withFlock(o), set: { ...u.set, ...(t.set ?? {}) }, tpl: v });
}
// Flock on with nobody in it yet: the selection is the flock (its first = the leader)
function withFlock(o: PilotOpts): PilotOpts {
  if (!o.flock || o.members.length) return o;
  const s0 = S().doc.scene, sl = S().selection.map((id) => pilotTarget(s0, id)?.id).filter((x, i, a): x is Id => !!x && a.indexOf(x) === i);
  return { ...o, leader: o.leader && s0.nodes[o.leader] ? o.leader : sl[0] ?? null, members: sl.filter((x) => x !== (o.leader ?? sl[0])) };
}
export function MotionPilotPanel() {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), ui = useMP(), o = ui.o, st = ui.set, [name, setName] = useState<string | null>(null);
  const mine = usePresetList<{ o: PilotOpts; set: PuppetSet }>("pilot");
  useEffect(() => { void libReady(); return () => { if (U().state) stopPilot(false); }; }, []);
  const tg = pilotTarget(sc, sel[0]), tn = tg ? sc.nodes[tg.id] : null, ids = targetsNow(sc, o), kind = tg?.kind ?? null, busy = ui.state === "preview" || ui.state === "rec";
  const pickTpl = (v: string) => { if (v.startsWith("u:")) { const p = mine.find((q) => q.id === v.slice(2)); if (p) U().put({ o: withFlock({ ...PILOT_DEFAULT, ...p.data.o, leader: o.leader, members: o.members }), set: { ...PUPPET_DEFAULT, ...p.data.set }, tpl: v }); } else applyTemplate(v, kind); };
  const ffdList = kind === "obj" || o.mKind === "ffd", motions = ffdList ? CLIPS.map((c) => ({ id: c.id, n: c.name, cat: c.sub })) : ui.lib.map((a) => ({ id: a.id, n: a.n, cat: a.cat }));
  const arm = (r: boolean) => { if (busy) { stopPilot(true); return; } U().put({ state: r ? "armR" : "armP" }); S().setTool("pilot"); S().say(r ? "● Record armed: put the mouse where you want to start, press Space" : "👁 Preview armed: press Space, move the mouse"); };
  return <div className="mp" data-mp-target={tg?.id ?? ""}>
    <div className="mp-who">{tn ? <>🕹 <b>{tn.name}</b> <span className="dim">({kindLabel[tg!.kind]}{o.flock && ids.length > 1 ? ` · flock of ${ids.length}` : ""})</span></> : <span className="dim">Select a character or any object to pilot.</span>}</div>
    <div className="row wrap mp-go">
      <button className={"mini" + (ui.state === "preview" || ui.state === "armP" ? " on" : "")} data-mpb="preview" onClick={() => arm(false)}>{ui.state === "preview" ? "■ Stop" : "👁 Preview"}</button>
      <button className={"mini mp-rec" + (ui.state === "rec" || ui.state === "armR" ? " on" : "")} data-mpb="record" onClick={() => arm(true)}>{ui.state === "rec" ? `■ Stop (${ui.frames} f)` : "● Record"}</button>
      <button className={"mini" + (ui.showSet ? " on" : "")} data-mpb="settings" onClick={() => U().put({ showSet: !ui.showSet })}>⚙ Puppet Settings</button>
    </div>
    <p className="dim mp-tip">{ui.state === "armR" ? "● Armed: press Space to start recording." : ui.state === "armP" ? "👁 Armed: press Space to start." : busy ? "Space stops · Esc / right-click cancels." : "Click Preview or Record, then Space starts; Space again stops. Esc / right-click = cancel."}</p>
    {ui.showSet ? <div className="mp-set" data-mpset="1"><div className="mp-sh">⚙ Puppet Settings</div>
      <Rng label="Lazy Mouse" k="lazy" v={st.lazy} min={0} max={100} set={(v) => setS({ lazy: v })} />
      <p className="dim">0 = glued to the cursor · 100 = slow, floaty follow (10 for a quick fly, 60 for a heavy balloon).</p>
      <div className="mp-row"><span>Cursor start</span><Seg k="start" v={st.start} opts={[["object", "Object"], ["center", "Viewport center"]]} set={(v) => setS({ start: v })} /></div>
      <label className="h3-chk"><input type="checkbox" data-mp="blend" checked={st.blend} onChange={(e) => setS({ blend: e.target.checked })} /> Blend with current motion <span className="dim">(off: the take replaces the clips under it)</span></label>
      <div className="mp-row"><span>Key optimization</span><Seg k="opt" v={st.opt} opts={[["off", "Off"], ["smooth", "Smooth"], ["strong", "Strong"]]} set={(v) => setS({ opt: v })} /></div>
      <div className="mp-row"><span>Record</span><Seg k="half" v={st.half ? "half" : "real"} opts={[["real", "Real time"], ["half", "½ speed"]]} set={(v) => setS({ half: v === "half" })} /></div>
    </div> : null}
    <div className="mp-row"><span>Template</span><select data-mp="tpl" value={ui.tpl} onChange={(e) => pickTpl(e.target.value)}><option value="">(your settings)</option>
      {PILOT_TEMPLATES.map((t) => <option key={t.id} value={t.id} title={t.note}>{t.name}</option>)}
      {mine.length ? <optgroup label="User Created">{mine.map((p) => <option key={p.id} value={"u:" + p.id}>★ {p.name}</option>)}</optgroup> : null}</select>
      <button className="mini" data-mpb="save" title="💾 Save these settings as your own template (User Created)" onClick={() => setName("")}>💾</button>
      {ui.tpl.startsWith("u:") ? <button className="mini" data-mpb="deltpl" title="Delete this template" onClick={() => { void deletePreset("pilot", ui.tpl.slice(2)); U().put({ tpl: "" }); }}>🗑</button> : null}</div>
    {name !== null ? <div className="mp-row"><input autoFocus className="mp-name" placeholder="Template name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" && name.trim()) { const { leader: _l, members: _m, ...rest } = o; void savePreset("pilot", name.trim(), { o: { ...rest, leader: null, members: [] }, set: st }).then((p) => U().put({ tpl: "u:" + p.id })); setName(null); } if (e.key === "Escape") setName(null); }} /><button className="mini" onClick={() => setName(null)}>✕</button></div> : null}
    <Sec id="tr" title="① Transform">
      <div className="row wrap"><Tog k="moveX" on={o.moveX} set={(v) => setO({ moveX: v })}>Move X</Tog><Tog k="moveY" on={o.moveY} set={(v) => setO({ moveY: v })}>Move Y</Tog><Tog k="moveZ" on={o.moveZ} set={(v) => setO({ moveZ: v })} title="The mouse wheel makes it bigger / smaller (nearer / further) while piloting">Move Z (wheel)</Tog></div>
      <Rng label="Move strength" k="strength" v={o.strength} min={0} max={200} unit="%" set={(v) => setO({ strength: v })} />
      <label className="h3-chk"><input type="checkbox" data-mp="rot" checked={o.rot} onChange={(e) => setO({ rot: e.target.checked })} /> Rotate: follow the cursor's direction</label>
      {o.rot ? <Rng label="Angle limit" k="rotLimit" v={o.rotLimit} min={0} max={180} unit="°" set={(v) => setO({ rotLimit: v })} /> : null}
      <label className="h3-chk"><input type="checkbox" data-mp="spd" checked={o.spd} onChange={(e) => setO({ spd: e.target.checked })} /> Scale by cursor speed</label>
      {o.spd ? <div className="mp-row"><span>min / max %</span><Num k="spdMin" v={o.spdMin} min={10} max={400} set={(v) => setO({ spdMin: v })} /><Num k="spdMax" v={o.spdMax} min={10} max={400} set={(v) => setO({ spdMax: v })} /></div> : null}
      <div className="mp-row"><span>Face direction</span><Seg k="face" v={o.face} opts={[["off", "Off"], ["flip", "Flip"], ["turn", "Turn"]]} set={(v) => setO({ face: v })} /></div>
      {kind !== "rig" ? <label className="h3-chk"><input type="checkbox" data-mp="faceLeft" checked={o.faceLeft} onChange={(e) => setO({ faceLeft: e.target.checked })} /> The drawing faces left</label> : null}
      <p className="dim">Flip = mirrored when the cursor goes the other way. Turn = a character turns through the front to its other side over a few frames (an object flips).</p>
    </Sec>
    <Sec id="wave" title="② Wave (on top)">
      <div className="mp-row"><label className="h3-chk"><input type="checkbox" data-mp="wY" checked={o.wY} onChange={(e) => setO({ wY: e.target.checked })} /> Move Y</label><Num k="wY0" v={o.wY0} min={-400} max={400} set={(v) => setO({ wY0: v })} /><Num k="wY1" v={o.wY1} min={-400} max={400} set={(v) => setO({ wY1: v })} /><span className="dim">px</span></div>
      <div className="mp-row"><label className="h3-chk"><input type="checkbox" data-mp="wR" checked={o.wR} onChange={(e) => setO({ wR: e.target.checked })} /> Rotate</label><Num k="wR0" v={o.wR0} min={-180} max={180} set={(v) => setO({ wR0: v })} /><Num k="wR1" v={o.wR1} min={-180} max={180} set={(v) => setO({ wR1: v })} /><span className="dim">°</span></div>
      <div className="mp-row"><label className="h3-chk"><input type="checkbox" data-mp="wS" checked={o.wS} onChange={(e) => setO({ wS: e.target.checked })} /> Scale</label><Num k="wS0" v={o.wS0} min={10} max={400} set={(v) => setO({ wS0: v })} /><Num k="wS1" v={o.wS1} min={10} max={400} set={(v) => setO({ wS1: v })} /><span className="dim">%</span></div>
      <Rng label="Wave length" k="wLen" v={o.wLen} min={2} max={120} unit=" f" set={(v) => setO({ wLen: v })} />
      <label className="h3-chk"><input type="checkbox" data-mp="wSpeed" checked={o.wSpeed} onChange={(e) => setO({ wSpeed: e.target.checked })} /> Speed follows the mouse <span className="dim">(faster flutter when it moves fast)</span></label>
    </Sec>
    <Sec id="motion" title="③ Motion">
      <div className="row wrap"><label className="h3-chk"><input type="checkbox" data-mp="motion" checked={o.motion} onChange={(e) => setO({ motion: e.target.checked })} /> Blend Motion</label>
        <label className="h3-chk" title="On: the motion stays where it is and the pilot moves it. Off: a clicked motion carries its own travel too (a leap forward)"><input type="checkbox" data-mp="inPlace" checked={o.inPlace} onChange={(e) => setO({ inPlace: e.target.checked })} /> Move in Place</label></div>
      <div className="mp-row"><span>{ffdList ? "▦ FFD clip" : "🎥 Motion"}</span><select data-mp="mId" value={o.mId ?? ""} onChange={(e) => { const m = motions.find((q) => q.id === e.target.value); setO({ mId: m?.id ?? null, mName: m?.n ?? "", mKind: kind === "obj" ? "ffd" : "lib", motion: !!m }); }}>
        <option value="">(none)</option>{motions.map((m) => <option key={m.id} value={m.id}>{m.n} · {m.cat}</option>)}</select>
        <button className="mini" data-mpb="mclear" title="No motion" onClick={() => setO({ mId: null, mName: "", motion: false })}>🗑</button></div>
      {kind === "obj" ? <p className="dim">Objects take an FFD clip (the 🎞 FFD library): it lands on a new FFD layer, its frames driven like a motion.</p> : null}
      <div className="mp-row"><span>Trigger</span><Seg k="trig" v={o.trig} opts={[["move", "Use Mouse Movement"], ["click", "Use Mouse Click"]]} set={(v) => setO({ trig: v })} /></div>
      {o.trig === "click" ? <div className="mp-row"><span>Click</span><Seg k="click" v={o.click} opts={[["play", "Click to Play"], ["loop", "Click to Loop"]]} set={(v) => setO({ click: v })} /></div> : null}
      <Rng label="Speed" k="mSpeed" v={o.mSpeed} min={1} max={10} set={(v) => setO({ mSpeed: v })} />
      <label className="h3-chk"><input type="checkbox" data-mp="reverse" checked={o.reverse} onChange={(e) => setO({ reverse: e.target.checked })} /> Reverse</label>
      <p className="dim">Mouse Movement: the motion's frames go on while the mouse moves (Speed 3 = the feet keep up with the ground when it walks along X), it eases back when the mouse stops. Mouse Click: a click on the canvas plays it once / starts and stops a loop.</p>
    </Sec>
    <Sec id="flock" title="④ Flock">
      <label className="h3-chk"><input type="checkbox" data-mp="flock" checked={o.flock} onChange={(e) => { const on = e.target.checked; U().put({ o: withFlock({ ...o, flock: on }), tpl: "" }); }} /> Flock <span className="dim">(the others follow the leader's path)</span></label>
      {o.flock ? <>
        <div className="mp-row"><span>Leader</span><select data-mp="leader" value={o.leader ?? ""} onChange={(e) => setO({ leader: e.target.value || null })}>{[o.leader, ...o.members].filter((x, i, a): x is Id => !!x && !!sc.nodes[x] && a.indexOf(x) === i).map((id) => <option key={id} value={id}>{sc.nodes[id].name}</option>)}</select>
          <button className="mini" data-mpb="addsel" title="Put the selected objects in the flock" onClick={() => { const s0 = S().doc.scene, add = S().selection.map((id) => pilotTarget(s0, id)?.id).filter((x): x is Id => !!x && x !== o.leader); setO({ leader: o.leader ?? add[0] ?? null, members: [...new Set([...o.members, ...add])].filter((m) => m !== (o.leader ?? add[0])) }); }}>＋ Add selected</button></div>
        <div className="mp-flock">{o.members.filter((m) => sc.nodes[m]).map((m) => <span key={m} className="mp-mem" data-mpmem={m}>{sc.nodes[m].name}<button className="mini" onClick={() => setO({ members: o.members.filter((q) => q !== m) })}>✕</button></span>)}{!o.members.length ? <span className="dim">No followers yet: select them, ＋ Add selected.</span> : null}</div>
        <div className="mp-row"><span>Follow delay</span><Seg k="delay" v={o.delay} opts={[["none", "None"], ["uniform", "Uniform"], ["random", "Random"]]} set={(v) => setO({ delay: v })} />{o.delay !== "none" ? <><Num k="delayF" v={o.delayF} min={1} max={60} set={(v) => setO({ delayF: v })} /><span className="dim">f</span></> : null}</div>
        <p className="dim">Uniform = each one that many frames behind the one before (a line); Random = each its own delay, half to twice that (a loose flock). Each one gets its own take clip.</p>
      </> : null}
    </Sec>
    <div className="mp-foot"><GuideButton id="an-pilot" /> <span className="dim">Each take = one "🕹 Pilot take N" clip on the 🎥 Motion row: move / trim / loop / blend / Flatten it like any motion clip.</span></div>
  </div>;
}
