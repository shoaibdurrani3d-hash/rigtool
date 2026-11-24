// Light settings: type, presets (time of day), colours, shadow style and the keyable values.
// The dial sets the sun: around = direction, distance from the middle = height (middle = overhead).
import { useRef } from "react";
import type { LightLayer } from "../engine/types";
import { applyLightPreset, LIGHT_LABEL, LIGHT_PRESETS, lightVal } from "../engine/lighting";
import { setTrack } from "../engine/tracks";
import { Check, Color } from "./controls";
import { TrackNum } from "./PartCard";
import { usePanelStore, useStore } from "./store";

function SunDial({ L }: { L: LightLayer }) {
  const t = usePanelStore().time;
  const ref = useRef<HTMLDivElement>(null);
  const a = lightVal(L, "angle", t), h = lightVal(L, "height", t);
  const r = (1 - Math.max(0, Math.min(90, h)) / 90) * 0.5;
  const ar = (a * Math.PI) / 180;
  const fx = 0.5 + Math.cos(ar) * r, fy = 0.5 + Math.sin(ar) * r;      // 90° (from the camera) = bottom of the dial
  const set = (e: PointerEvent | React.PointerEvent) => {
    const b = ref.current!.getBoundingClientRect();
    const dx = (e.clientX - b.left) / b.width - 0.5, dy = (e.clientY - b.top) / b.height - 0.5;
    const ang = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360, hh = Math.max(2, Math.min(90, (1 - Math.min(0.5, Math.hypot(dx, dy)) / 0.5) * 90));
    const st = useStore.getState();
    st.commit((p) => { const l = p.layers.find((q) => q.id === L.id) as LightLayer | undefined; if (l) { setTrack(l, "angle", st.time, Math.round(ang)); setTrack(l, "height", st.time, Math.round(hh)); } });
  };
  return (
    <div className="sundial-wrap">
      <div ref={ref} className="sundial" title="Drag the sun: around = direction (bottom = from the camera, top = from behind), middle = straight above"
        onPointerDown={(e) => { e.preventDefault(); set(e); const mv = (ev: PointerEvent) => set(ev); const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); }; window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); }}>
        <div className="sd-ring" /><div className="sd-char">🧍</div>
        <div className="sd-sun" style={{ left: fx * 100 + "%", top: fy * 100 + "%", background: L.color }} />
      </div>
      <div className="hint">Behind ↑ · Camera ↓ · {Math.round(a)}° · height {Math.round(h)}°</div>
    </div>
  );
}

export default function LightPanel({ L }: { L: LightLayer }) {
  const s = usePanelStore();
  const upd = (fn: (l: LightLayer) => void) => s.updateLayer(L.id, (l) => fn(l as LightLayer));
  const tn = (k: string, min: number, max: number, step = 0.01) => <TrackNum L={L as never} k={k} label={LIGHT_LABEL[k]} min={min} max={max} step={step} />;
  return (
    <>
      <h4>{L.name} <small>light</small></h4>
      <div className="prop"><span className="lbl">Name</span><input value={L.name} onChange={(e) => upd((l) => { l.name = e.target.value; })} /></div>
      <div className="prop"><span className="lbl">Type</span>
        <select className="light-type" value={L.type} onChange={(e) => upd((l) => { l.type = e.target.value as LightLayer["type"]; })}>
          <option value="sun">Sun (direction, ground shadows)</option>
          <option value="point">Point light (lamp, fire, glow)</option>
          <option value="ambient">Ambient only (overall level)</option>
        </select>
      </div>
      <div className="prop"><span className="lbl">Preset</span>
        <select className="light-preset" value="" onChange={(e) => { const v = e.target.value; e.target.value = ""; if (v) upd((l) => applyLightPreset(l, v, s.time)); }} title="Time of day and mood. Animated values get a key at the playhead, so you can key a whole day">
          <option value="">Choose…</option>
          {LIGHT_PRESETS.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
        </select>
      </div>
      <Color label="Light colour" value={L.color} onChange={(v) => upd((l) => { l.color = v; })} />
      <Color label="Shadow colour" value={L.shadow} onChange={(v) => upd((l) => { l.shadow = v; })} />
      {L.type !== "ambient" && <div className="prop"><span className="lbl">Shading</span>
        <select value={L.style} onChange={(e) => upd((l) => { l.style = e.target.value as LightLayer["style"]; })}>
          <option value="cel">Cel (hard edge)</option>
          <option value="bands">Two bands</option>
          <option value="soft">Soft</option>
        </select>
      </div>}
      {L.type === "sun" && <><h5>Sun</h5><SunDial L={L} />{tn("angle", 0, 360, 1)}{tn("height", 1, 90, 1)}</>}
      {L.type === "point" && <><h5>Position</h5>{tn("x", -2000, 4000, 1)}{tn("y", -1500, 300, 1)}{tn("z", -2000, 2000, 1)}{tn("radius", 20, 3000, 1)}{tn("glow", 0, 1)}</>}
      <h5>Amount</h5>
      {L.type !== "ambient" && tn("strength", 0, 1.5)}
      {tn("ambient", 0, 1.5)}
      {tn("scene", 0, 1)}
      {L.type !== "ambient" && <>{tn("band", 0, 1)}{tn("shade", 0, 1)}{tn("rim", 0, 1)}</>}
      {L.type === "sun" && <>
        <Check label="Ground shadows" value={L.cast} onChange={(v) => upd((l) => { l.cast = v; })} />
        {L.cast && <>{tn("castOp", 0, 1)}{tn("castLen", 0.1, 4)}</>}
      </>}
      <div className="hint">Characters and objects get a shadow side, a rim of light and (sun) a shadow on the ground. Click ⏱ to animate a value — e.g. key the sun from Morning to Sunset.</div>
    </>
  );
}
