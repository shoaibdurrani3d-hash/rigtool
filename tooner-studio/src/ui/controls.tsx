// Shared inspector controls.
import { SR } from "../core/sr";
import type { Animated, Ease } from "../engine/types";
import { isAnimProp, useStore } from "./store";

// stopwatch (animate on/off) + key-at-playhead toggle, like After Effects
export interface KeyCtl { on: boolean; atKey: boolean; toggle: () => void; toggleKey: () => void }
export function Num({ label, value, min, max, step = 1, onChange, onKey, keyed, anim }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; onKey?: () => void; keyed?: boolean; anim?: KeyCtl }) {
  return (
    <div className="prop">
      {anim && <button className={"watch" + (anim.on ? " on" : "")} title={anim.on ? "Stopwatch on: changes set keyframes. Click to remove all keyframes" : "Animate this property (stopwatch)"} onClick={anim.toggle}>⏱</button>}
      <span className="lbl">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <input type="number" className="num" step={step} value={Math.round(value * 100) / 100} onChange={(e) => { const v = Number(e.target.value); if (!isNaN(v)) onChange(v); }} />
      {onKey && <button className={"key" + (keyed ? " on" : "")} title="Set keyframe at playhead" onClick={onKey}>◆</button>}
      {anim && anim.on && <button className={"key" + (anim.atKey ? " on" : "")} title={anim.atKey ? "Remove the keyframe at the playhead" : "Add a keyframe at the playhead"} onClick={anim.toggleKey}>◆</button>}
    </div>
  );
}
export function Color({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <div className="prop"><span className="lbl">{label}</span><input type="color" value={value || "#ffffff"} onChange={(e) => onChange(e.target.value)} /></div>;
}
export function Check({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return <label className="prop check"><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />{label}</label>;
}
export const EASES: Ease[] = ["smooth", "linear", "snappy", "overshoot", "bouncy", "elastic", "anticipate"];

// the selected clip of a character or rig
export function ClipPanel({ L }: { L: Animated }) {
  const s = useStore();
  const clip = L.clips.find((c) => c.id === s.selectedClip);
  if (!clip) return null;
  return (
        <>
          <h5>Clip: {clip.kind === "anim" ? SR.ANIMS[clip.ref]?.n || (clip.data as { n?: string })?.n : SR.POSES[clip.ref]?.n || "Pose"}</h5>
          <Num label="Start (s)" value={clip.start} min={0} max={Math.max(30, clip.start + 5)} step={0.01} onChange={(v) => s.updateClip(clip.id, { start: Math.max(0, v) })} />
          <Num label="Length (s)" value={clip.dur} min={0.1} max={30} step={0.01} onChange={(v) => s.updateClip(clip.id, { dur: Math.max(0.05, v) })} />
          {clip.kind === "anim" && <Num label="Speed" value={clip.speed} min={0.1} max={4} step={0.05} onChange={(v) => s.updateClip(clip.id, { speed: v })} />}
          <Num label="Blend in (s)" value={clip.blend} min={0} max={2} step={0.05} onChange={(v) => s.updateClip(clip.id, { blend: v })} />
          {clip.kind === "anim" && <Check label="Move forward (travel)" value={clip.travel} onChange={(v) => s.updateClip(clip.id, { travel: v })} />}
          <Check label="Mirror" value={!!clip.mirror} onChange={(v) => s.updateClip(clip.id, { mirror: v })} />
          <button onClick={() => s.deleteClip(clip.id)}>Delete clip</button>
        </>
      
  );
}

// stopwatch controls for a character/rig placement property
export function placeAnim(L: Animated, k: "x" | "z" | "yaw"): KeyCtl {
  const s = useStore.getState();
  const on = isAnimProp(L, k);
  return { on, atKey: on && L[k].some((q) => Math.abs(q.t - s.time) < 1e-3), toggle: () => useStore.getState().toggleAnim(L.id, k), toggleKey: () => useStore.getState().toggleKeyAt(L.id, k) };
}
// the selected keyframe (timeline diamond): ease + delete
export function KeyPanel() {
  const s = useStore();
  const k = s.selectedKey;
  if (!k) return null;
  const lists: { t: number; ease?: Ease }[][] = k.owner === "camera" ? (Object.values(s.project.camera.keys) as { t: number; ease?: Ease }[][]) : (() => { const l = s.project.layers.find((x) => x.id === k.owner) as Animated | undefined; return l ? [l.x, l.z, l.yaw] : []; })();
  const key = lists.flat().find((q) => q && Math.abs(q.t - k.t) < 1e-3);
  if (!key) return null;
  return (
    <div className="keypanel">
      <h5>Keyframe at {k.t.toFixed(2)}s {k.owner === "camera" ? "(camera)" : ""}</h5>
      <div className="prop"><span className="lbl">Ease out</span>
        <select value={key.ease || "smooth"} onChange={(e) => s.setKeysEase(k.owner, k.t, e.target.value as Ease)}>{EASES.map((x) => <option key={x}>{x}</option>)}</select>
      </div>
      <div className="presets">
        <button onClick={() => s.deleteKeysAt(k.owner, k.t)}>Delete keyframe</button>
        <button onClick={() => s.selectKey(null)}>Deselect</button>
      </div>
      <div className="hint">Drag diamonds on the timeline to retime · Delete key removes the selected keyframe.</div>
    </div>
  );
}
