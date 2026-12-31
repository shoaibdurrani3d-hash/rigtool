// H3 Camera mode: the camera tool on the canvas (drag = move, wheel = zoom), the sizes for a picked character, saved shots (keys 1-9, also
// while it plays), ready moves and Follow. The camera itself: core/camera.ts.
import { create } from "zustand";
import { useState } from "react";
import { addShot, applyMove, CAM_PROPS, camAt, camKeys, clearCam, editShot, follow, FOLLOW, frameCam, goShot, keyCam, MOVES, resetCam, setCam, SIZES, type Cam, type CamMove, type FollowOpts, type SizeId } from "../core/camera";
import type { CamShot, Id, Scene } from "../core/types";
import { hitTest } from "./hit";
import { pickIds } from "./pick";
import { GuideButton } from "./guideView";
import { Section } from "./Section";
import { register } from "./shortcuts";
import { useApp } from "./store";
import type { ToolHandler } from "./tools";

const S = () => useApp.getState();
interface CamUI { auto: boolean; glide: number; thirds: boolean; safe: boolean; side: number; amount: number; sec: Record<string, number>; fo: FollowOpts; whole: boolean }
export const useCam = create<CamUI>(() => ({ auto: true, glide: 0, thirds: true, safe: false, side: 0, amount: 1, sec: {}, fo: FOLLOW, whole: true }));
const U = () => useCam.getState(), setU = (p: Partial<CamUI>) => { useCam.setState(p); (window as unknown as { __t2overlay?: () => void }).__t2overlay?.(); };
const done = (s: Scene, label: string, key: string | null = null) => S().setScene(s, label, key, true);
const move = (p: Partial<Cam>, label = "Camera", key: string | null = null) => done(setCam(S().doc.scene, p, S().frame, U().auto), label, key);

// what the camera works on: the picked objects (a part = its whole character)
function targets(): Id[] { const s = S(), sc = s.doc.scene, out = new Set<Id>(); for (const q of s.selection) { let n = sc.nodes[q]; while (n?.parent && sc.nodes[n.parent]) n = sc.nodes[n.parent]; if (n) out.add(n.id); } return [...out]; }
const people = (sc: Scene): Id[] => sc.root.filter((q) => !!(sc.nodes[q]?.extra as { rig?: unknown } | undefined)?.rig);
function aimed(): Id[] | null { const t = targets(); if (t.length) return t; const p = people(S().doc.scene); if (p.length === 1) return p; S().say(p.length ? "Pick who the camera is for (Shift+click = more than one)" : "Pick a character or an object first"); return null; }

/** go to a view at the playhead: a cut, or a glide over the frames set in Shots */
export function goTo(c: Partial<Cam>, what: string) { const s = S(), g = U().glide; done(goShot(s.doc.scene, c, s.frame, g), (g ? "Glide to " : "Cut to ") + what); s.say(`${g ? `Glides to ${what} from frame ${s.frame} to ${s.frame + g}` : s.frame ? `Cut to ${what} at frame ${s.frame}` : `The camera starts on ${what}`}`); }
export function goShotN(n: number) { const q = S().doc.scene.shots?.[n]; if (q) goTo({ x: q.x, y: q.y, zoom: q.zoom, dolly: q.dolly ?? 0 }, q.name); }
for (let i = 0; i < 9; i++) register({ id: "cam.shot" + (i + 1), label: `Camera: shot ${i + 1}`, scope: "camera", defaults: [String(i + 1)], run: () => goShotN(i) });
register({ id: "cam.key", label: "Camera: key here", scope: "camera", defaults: ["Shift+K"], run: () => done(keyCam(S().doc.scene, S().frame), "Camera key") });

// ---------------- the canvas tool ----------------
export function cameraTool(): ToolHandler {
  let d: { base: Scene; c: Cam; x: number; y: number; zoom: boolean; now: Partial<Cam> } | null = null, far = false;
  return {
    down(p) { if (S().playing) useApp.setState({ playing: false }); const b = S().doc.scene; far = false; d = { base: b, c: camAt(b, S().frame), x: p.wx, y: p.wy, zoom: p.alt || !!p.ctrl, now: {} }; },
    move(p) { if (!d || !p.buttons) return; const dx = p.wx - d.x, dy = p.wy - d.y; if (!far && Math.hypot(dx, dy) * p.zoom < 4) return; far = true; d.now = d.zoom ? { zoom: d.c.zoom * Math.exp(-dy / 300) } : { x: d.c.x - (p.shift && Math.abs(dy) > Math.abs(dx) ? 0 : dx) / d.c.zoom, y: d.c.y - (p.shift && Math.abs(dx) >= Math.abs(dy) ? 0 : dy) / d.c.zoom }; S().preview(setCam(d.base, d.now, S().frame, U().auto)); },
    up() { if (!d) return; const q = d; d = null; if (!Object.keys(q.now).length) { const s = S(), h = hitTest(s.doc.scene, q.x, q.y, 4 / s.view.zoom); s.select(h ? pickIds(s.doc.scene, h, { alt: true }) : []); return; } S().preview(q.base); done(setCam(q.base, q.now, S().frame, U().auto), "Move the camera"); },
    wheel(p, dy) { const sc = S().doc.scene, c = camAt(sc, S().frame), z = Math.min(40, Math.max(0.1, c.zoom * Math.pow(1.0012, -dy))), { w, h } = sc.frame;      // the point under the pointer stays there
      const ox = p.wx - w / 2, oy = p.wy - h / 2; move({ zoom: z, x: c.x + ox / c.zoom - ox / z, y: c.y + oy / c.zoom - oy / z }, "Camera zoom", "camwheel"); return true; },
    overlay(x, px) {
      const sc = S().doc.scene, { w, h } = sc.frame, u = U(); x.save(); x.strokeStyle = "#ffd24a"; x.lineWidth = 2.5 * px; x.strokeRect(0, 0, w, h); x.lineWidth = px; x.strokeStyle = "rgba(255,255,255,0.35)";
      if (u.thirds) { x.beginPath(); for (const k of [1 / 3, 2 / 3]) { x.moveTo(w * k, 0); x.lineTo(w * k, h); x.moveTo(0, h * k); x.lineTo(w, h * k); } x.stroke(); }
      if (u.safe) { x.setLineDash([8 * px, 6 * px]); x.strokeRect(w * 0.05, h * 0.05, w * 0.9, h * 0.9); x.strokeRect(w * 0.1, h * 0.1, w * 0.8, h * 0.8); x.setLineDash([]); }
      x.restore();
    },
    busy: () => true, hint: () => "Camera: click = pick who it is for · drag = move it · wheel or Alt+drag = zoom · Shift = straight · Ctrl+wheel = zoom the canvas view · 1-9 = saved shots · Shift+K = key",
    cancel() { if (d) { S().preview(d.base); d = null; } },
  };
}

// ---------------- the panel ----------------
function Row({ p, c }: { p: (typeof CAM_PROPS)[number]; c: Cam }) {
  const R = { x: [-1500, 1500], y: [-900, 900], zoom: [0.3, 6], dolly: [-0.5, 1.5] }[p.id], keyed = camKeys(useApp.getState().doc.scene, p.id).length > 0;
  return <label className="prop slider" data-k={"cam-" + p.id}><span>{keyed ? <i className="cam-keyed" title="It has keys: a change here is a key at the playhead">◆</i> : null}{p.label}</span><input type="range" min={R[0]} max={R[1]} step={p.step} value={c[p.id]} onChange={(e) => move({ [p.id]: +e.target.value }, "Camera " + p.label.toLowerCase(), "cam:" + p.id)} /><input type="number" step={p.step} value={p.step < 1 ? +c[p.id].toFixed(2) : Math.round(c[p.id])} onChange={(e) => move({ [p.id]: +e.target.value }, "Camera " + p.label.toLowerCase(), "cam:" + p.id)} /></label>;
}
const secs = (m: CamMove, u: CamUI) => u.sec[m.id] ?? m.sec;
export function CameraPanel() {
  const scene = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame), u = useCam(), c = camAt(scene, frame), shots = scene.shots ?? [], fps = scene.anim?.fps ?? 24, last = scene.anim?.frames ?? 120, [ren, setRen] = useState<string | null>(null), [pick, setPick] = useState<string>("push");
  const sel = useApp((s) => s.selection); void sel; const T = targets(), names = T.map((q) => scene.nodes[q]?.name).join(", "), ppl = people(scene), who = names || (ppl.length === 1 ? scene.nodes[ppl[0]].name : "");
  const m = MOVES.find((q) => q.id === pick)!, anyKeys = CAM_PROPS.some((p) => camKeys(scene, p.id).length);
  const size = (id: SizeId, n: string) => { const t = aimed(); if (!t) return; const v = frameCam(S().doc.scene, t, id, U().side); if (v) goTo({ ...v, dolly: c.dolly }, `${n}, ${t.map((q) => scene.nodes[q]?.name).join(" + ")}`); };
  const run = (id: string) => { const q = MOVES.find((z) => z.id === id)!, n = Math.round(secs(q, U()) * fps); setPick(id); done(applyMove(S().doc.scene, id, S().frame, n, U().amount), q.n); S().say(`${q.n}: frame ${S().frame} to ${S().frame + n}. ▶ to see it, Ctrl+Z to undo`); if (!S().timeline) useApp.setState({ timeline: true }); };
  const doFollow = () => { const t = aimed(); if (!t) return; const f0 = u.whole ? 0 : S().frame; S().say("Following…"); setTimeout(() => { done(follow(S().doc.scene, t, f0, last, U().fo), "Camera follows"); S().say(`The camera follows ${t.map((q) => scene.nodes[q]?.name).join(" + ")}, frame ${f0} to ${last}`); }, 20); };
  return <div className="cam-panel">
    <Section id="cam-view" title="Camera" defaultOpen note={anyKeys ? "keyed" : "stands still"}>
      {CAM_PROPS.map((p) => <Row key={p.id} p={p} c={c} />)}
      <div className="row"><button className="cam-keynow" title="Key everything the camera shows now (Shift+K)" onClick={() => done(keyCam(scene, frame), "Camera key")}>◆ Key here</button><button className="cam-reset" title="The whole picture again, without camera keys" onClick={() => done(resetCam(scene), "Camera reset")}>Reset</button><button className="cam-clear" disabled={!anyKeys} title="Remove every camera key; the camera stays where it is now" onClick={() => done(clearCam(scene, -Infinity, Infinity, frame), "Camera keys removed")}>No keys</button></div>
      <label className="chk"><input type="checkbox" data-k="cam-auto" checked={u.auto} onChange={(e) => setU({ auto: e.target.checked })} />Auto-key: moving it later than frame 0 makes a key</label>
      <div className="row"><label className="chk"><input type="checkbox" data-k="cam-thirds" checked={u.thirds} onChange={(e) => setU({ thirds: e.target.checked })} />Thirds</label><label className="chk"><input type="checkbox" data-k="cam-safe" checked={u.safe} onChange={(e) => setU({ safe: e.target.checked })} />Safe area</label></div>
    </Section>
    <Section id="cam-frame" title="Frame a character" defaultOpen note={who || "pick one"}>
      <div className="cam-grid s5">{SIZES.map((q) => <button key={q.id} data-size={q.id} title={q.t} onClick={() => size(q.id, q.n)}><SizePic id={q.id} />{q.n}</button>)}</div>
      <div className="prop"><span>Stands</span><div className="seg cam-side">{([[-1, "Left"], [0, "Middle"], [1, "Right"]] as const).map(([k, n]) => <button key={k} className={u.side === k ? "on" : ""} onClick={() => setU({ side: k })}>{n}</button>)}</div></div>
    </Section>
    <Section id="cam-shots" title="Shots" defaultOpen note={shots.length ? "keys 1 - 9" : undefined}>
      <div className="prop"><span>Going there</span><div className="seg cam-glide">{([[0, "Cut"], [Math.round(fps / 2), "½ s"], [fps, "1 s"], [fps * 2, "2 s"]] as const).map(([k, n]) => <button key={n} className={u.glide === k ? "on" : ""} title={k ? "The camera glides there" : "The picture changes at once"} onClick={() => setU({ glide: k })}>{n}</button>)}</div></div>
      {shots.map((q, i) => <div key={q.id} className="cam-shot" data-shot={q.id}><button className="go" title={`Go to this shot at the playhead (${i < 9 ? "key " + (i + 1) : "click"}); it also works while the timeline plays`} onClick={() => goShotN(i)}><b>{i + 1}</b>{ren === q.id ? null : <span onDoubleClick={() => setRen(q.id)}>{q.name}</span>}<i>{q.zoom.toFixed(1)}×</i></button>
        {ren === q.id ? <input autoFocus defaultValue={q.name} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== q.name) done(editShot(S().doc.scene, q.id, { name: v }), "Rename the shot"); setRen(null); }} /> : null}
        <button className="mini" title="This shot = what the camera shows now" onClick={() => { const n: Partial<CamShot> = { x: Math.round(c.x), y: Math.round(c.y), zoom: +c.zoom.toFixed(3), dolly: c.dolly || undefined }; done(editShot(S().doc.scene, q.id, n), "Change the shot"); }}>⟳</button><button className="mini" title="Rename" onClick={() => setRen(q.id)}>✎</button><button className="mini" title="Delete the shot (its keys stay)" onClick={() => done(editShot(S().doc.scene, q.id, null), "Delete the shot")}>✕</button></div>)}
      <button className="cam-addshot primary" onClick={() => { const r = addShot(scene, frame, who && T.length ? undefined : undefined); done(r.scene, "Save the shot"); S().say(`Saved: Shot ${shots.length + 1}. Press ${shots.length + 1} to come back to it at any frame`); }}>＋ Save this view</button>
    </Section>
    <Section id="cam-moves" title="Moves" defaultOpen note="from the playhead on">
      {["Zoom", "Pan", "Life"].map((g) => <div key={g} className="cam-grid">{MOVES.filter((q) => q.g === g).map((q) => <button key={q.id} data-move={q.id} className={pick === q.id ? "on" : ""} title={q.t} onClick={() => run(q.id)}>{q.n}</button>)}</div>)}
      <label className="prop slider" data-k="cam-sec"><span>{m.n}: seconds</span><input type="range" min={0.2} max={10} step={0.1} value={secs(m, u)} onChange={(e) => setU({ sec: { ...u.sec, [m.id]: +e.target.value } })} /><code>{secs(m, u).toFixed(1)}</code></label>
      <label className="prop slider" data-k="cam-amount"><span>Strength</span><input type="range" min={0.2} max={2} step={0.05} value={u.amount} onChange={(e) => setU({ amount: +e.target.value })} /><code>{Math.round(u.amount * 100)}%</code></label>
      <button className="cam-again" title="Undo the last move and make it again with these settings" onClick={() => { const h = S().history.past; if ((h[h.length - 1] as { label?: string } | undefined)?.label === m.n) S().undo(); run(m.id); }}>↻ Again with these settings</button>
    </Section>
    <Section id="cam-follow" title="Follow" defaultOpen note={who || "pick one"}>
      <div className="prop"><span>Looks at</span><div className="seg cam-aim">{([["body", "Body"], ["head", "Head"]] as const).map(([k, n]) => <button key={k} className={u.fo.aim === k ? "on" : ""} onClick={() => setU({ fo: { ...u.fo, aim: k } })}>{n}</button>)}</div></div>
      <div className="prop"><span>Moves</span><div className="seg cam-axis">{([["x", "Sideways"], ["xy", "All ways"]] as const).map(([k, n]) => <button key={k} className={u.fo.axis === k ? "on" : ""} onClick={() => setU({ fo: { ...u.fo, axis: k } })}>{n}</button>)}</div></div>
      <div className="prop"><span>How</span><div className="seg cam-how">{([["smooth", "Smooth"], ["chase", "Chase"]] as const).map(([k, n]) => <button key={k} className={u.fo.how === k ? "on" : ""} title={k === "smooth" ? "Always with the target, without its small shakes" : "It lags behind and catches up"} onClick={() => setU({ fo: { ...u.fo, how: k } })}>{n}</button>)}</div></div>
      <label className="prop slider" data-k="cam-smooth"><span>Softness</span><input type="range" min={0} max={2} step={0.05} value={u.fo.smooth} onChange={(e) => setU({ fo: { ...u.fo, smooth: +e.target.value } })} /><code>{u.fo.smooth.toFixed(2)} s</code></label>
      <label className="prop slider" data-k="cam-lead"><span>Looks ahead</span><input type="range" min={0} max={1} step={0.05} value={u.fo.lead} onChange={(e) => setU({ fo: { ...u.fo, lead: +e.target.value } })} /><code>{Math.round(u.fo.lead * 100)}%</code></label>
      <label className="chk"><input type="checkbox" data-k="cam-keep" checked={u.fo.keep} onChange={(e) => setU({ fo: { ...u.fo, keep: e.target.checked } })} />Stays where it is in the picture (off: the middle)</label>
      <label className="chk"><input type="checkbox" data-k="cam-samesize" checked={u.fo.size} onChange={(e) => setU({ fo: { ...u.fo, size: e.target.checked } })} />Stays the same size (walks toward or away)</label>
      <label className="chk"><input type="checkbox" data-k="cam-whole" checked={u.whole} onChange={(e) => setU({ whole: e.target.checked })} />The whole timeline (off: from the playhead on)</label>
      <button className="cam-follow primary" onClick={doFollow}>🎯 Follow{who ? " " + who : ""}</button>
    </Section>
    <p className="dim cam-foot"><GuideButton id="cam-view" />Things further away (Depth under 1) move less than near ones. Depth 0 stays fixed to the picture.</p>
  </div>;
}
function SizePic({ id }: { id: SizeId }) { const [cy, k] = { wide: [15, 0.55], full: [15, 1.1], medium: [21, 1.9], close: [28, 3.3], eyes: [35, 5.6] }[id]; return <svg viewBox="0 0 48 30" aria-hidden="true"><rect x="0.5" y="0.5" width="47" height="29" rx="2" fill="#1a2233" stroke="#4a5670" /><g transform={`translate(24 ${cy}) scale(${k})`} fill="#ffd27a"><circle cx="0" cy="-8.5" r="2.6" /><path d="M-3 -5.4h6l0.6 7h-1.4l-0.5 9.4h-3.4l-0.5-9.4h-1.4z" /></g><rect x="0.5" y="0.5" width="47" height="29" rx="2" fill="none" stroke="#4a5670" /></svg>; }
