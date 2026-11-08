// Shared inspector controls.
import { SR } from "../core/sr";
import type { Animated, Ease } from "../engine/types";
import { useStore } from "./store";

export function Num({ label, value, min, max, step = 1, onChange, onKey, keyed }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; onKey?: () => void; keyed?: boolean }) {
  return (
    <div className="prop">
      <span className="lbl">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <input type="number" className="num" step={step} value={Math.round(value * 100) / 100} onChange={(e) => { const v = Number(e.target.value); if (!isNaN(v)) onChange(v); }} />
      {onKey && <button className={"key" + (keyed ? " on" : "")} title="Set keyframe at playhead" onClick={onKey}>◆</button>}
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
