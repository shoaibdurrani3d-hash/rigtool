// Floating card next to the selected body part: its rotation / position / scale
// values with stopwatch + key buttons, IK pins and hand poses.
import type { CharHit } from "../engine/render";
import type { Animated } from "../engine/types";
import { PART, partSeg } from "../engine/parts";
import { isTrackAnim, trackAt, trackLabel } from "../engine/tracks";
import { HAND_POSE_NAMES } from "../engine/handshapes";
import { Num, type KeyCtl } from "./controls";
import { useStore } from "./store";

export function trackCtl(L: Animated, k: string): KeyCtl {
  const s = useStore.getState();
  const on = isTrackAnim(L, k);
  return { on, atKey: on && !!L.tracks?.[k]?.some((q) => Math.abs(q.t - s.time) < 1e-3), toggle: () => useStore.getState().toggleTrackAnim(L.id, k), toggleKey: () => useStore.getState().toggleTrackKeyAt(L.id, k) };
}
export function TrackNum({ L, k, min, max, step = 1, label }: { L: Animated; k: string; min: number; max: number; step?: number; label?: string }) {
  const s = useStore();
  return <Num label={label || trackLabel(k)} value={trackAt(L, k, s.time)} min={min} max={max} step={step} onChange={(v) => s.setTrackValue(L.id, k, v)} anim={trackCtl(L, k)} />;
}

export default function PartCard({ view, hits }: { view: { fit: number; zoom: number; ox: number; oy: number }; hits: CharHit[] }) {
  const s = useStore();
  const L = s.project.layers.find((l) => l.id === s.selection) as Animated | undefined;
  const def = s.selPart ? PART[s.selPart] : null;
  if (!L || !def || (L.kind !== "character" && L.kind !== "rig")) return null;
  const h = hits.find((x) => x.id === L.id);
  const sg = h && partSeg(def, h.joints, L.kind === "rig");
  const sc = view.fit * view.zoom;
  const x = sg ? ((sg[0].x + sg[1].x) / 2) * sc + view.ox + 40 : 60, y = sg ? ((sg[0].y + sg[1].y) / 2) * sc + view.oy - 20 : 60;
  const abs = !!L.keyMode;
  const rng = abs ? 360 : 180;
  const pinned = def.pin && (L.pins || []).includes(def.pin);
  return (
    <div className="partcard" style={{ left: Math.max(8, x), top: Math.max(8, y) }} onMouseDown={(e) => e.stopPropagation()}>
      <div className="pc-head">
        <b>{def.label}</b>
        <span className="pc-mode">{def.ik ? "IK: drag to reach" : def.id === "hips" ? "drag to move" : "FK: drag to rotate"}</span>
        <button className="mini" title="Close (Esc)" onClick={() => s.setSelPart(null)}>×</button>
      </div>
      {def.id === "hips" ? (
        <>
          <TrackNum L={L} k="x" min={-300} max={300} />
          <TrackNum L={L} k="lift" min={-150} max={300} />
          <TrackNum L={L} k="b" min={-rng} max={rng} label="Body lean" />
          <div className="hint">Pin the feet to crouch when the hips go down.</div>
        </>
      ) : def.track.startsWith("hg") ? (
        <div className="prop"><span className="lbl">Hand pose</span>
          <select value={Math.round(trackAt(L, def.track, s.time))} onChange={(e) => s.setTrackValue(L.id, def.track, Number(e.target.value))}>
            {HAND_POSE_NAMES.map((n, i) => <option key={n} value={i}>{n}</option>)}
          </select>
          <button className={"watch" + (isTrackAnim(L, def.track) ? " on" : "")} onClick={() => s.toggleTrackAnim(L.id, def.track)} title="Animate hand pose">⏱</button>
          <button className="key" onClick={() => s.toggleTrackKeyAt(L.id, def.track)} title="Key hand pose at playhead">◆</button>
        </div>
      ) : (
        <TrackNum L={L} k={def.track} min={-rng} max={rng} label={abs ? "Rotation" : "Rotation +"} />
      )}
      {def.id === "head" && <TrackNum L={L} k="t" min={-100} max={100} label="Head turn" />}
      {(L.kind === "rig" || def.id === "head") && <TrackNum L={L} k={"scale." + def.bone} min={0.2} max={3} step={0.01} label="Scale" />}
      {def.bulge && <TrackNum L={L} k={"bulge." + def.bulge} min={0} max={2} step={0.05} label="Muscle bulge" />}
      {def.pin && (
        <div className="presets">
          <button className={pinned ? "on" : ""} onClick={() => s.togglePin(L.id, def.pin!)} title="Keep this hand / foot in place while the body moves">📌 {pinned ? "Pinned" : "Pin"}</button>
          {def.ik && <span className="hint">Drag the {def.id.startsWith("hand") ? "hand" : "foot"}: the {def.id.startsWith("hand") ? "elbow" : "knee"} follows.</span>}
        </div>
      )}
      <div className="hint">{abs ? "Keyframe mode: values are the pose." : "Adjusts the clip: values add on top of it."} ⏱ animate · ◆ key at playhead</div>
    </div>
  );
}
