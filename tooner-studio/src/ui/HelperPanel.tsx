// 12B: settings of a collider or force field object (placed in the viewport with the G / R / S gizmo)
import { usePanelStore } from "./store";
import { Check, Num } from "./controls";
import { TrackNum } from "./PartCard";
import { COLLIDER_SHAPES, FIELD_KINDS, FIELD_LABEL } from "../engine/helpers";
import type { Animated, HelperSpec, PropLayer } from "../engine/types";

export default function HelperPanel({ L }: { L: PropLayer }) {
  const s = usePanelStore();
  const H = L.helper!;
  const set = (fn: (h: HelperSpec) => void) => s.commit((p) => { const q = p.layers.find((l) => l.id === L.id); if (q && q.kind === "prop" && q.helper) fn(q.helper); });
  const A = L as unknown as Animated;
  return (
    <div className="helper-panel">
      <h4>{H.kind === "collider" ? "Collider" : "Force field"}</h4>
      <div className="hint">{H.kind === "collider" ? "An invisible solid for physics: things bounce and slide off it. Place it with G / R / S in the viewport." : "Pushes dynamic bodies during the bake (Jolt solver). Point it with R; S scales its reach."}</div>
      <div className="row">
        <TrackNum L={A} k="x" min={-20000} max={20000} label="X" />
        <TrackNum L={A} k="y" min={-20000} max={20000} label="Y" />
        <TrackNum L={A} k="z" min={-20000} max={20000} label="Z" />
      </div>
      <div className="row">
        <TrackNum L={A} k="rx" min={-360} max={360} label="Turn X" />
        <TrackNum L={A} k="ry" min={-360} max={360} label="Turn Y" />
        <TrackNum L={A} k="rot" min={-360} max={360} label="Turn Z" />
      </div>
      <TrackNum L={A} k="scale" min={0.05} max={20} step={0.05} label="Scale" />
      {H.kind === "collider" ? (
        <>
          <label className="prop">Shape <select className="helper-shape" value={H.shape} onChange={(e) => set((h) => { if (h.kind === "collider") h.shape = e.target.value as typeof h.shape; })}>{COLLIDER_SHAPES.map((k) => <option key={k} value={k}>{k}</option>)}</select></label>
          <div className="row">
            <Num label="Width m" value={H.size[0]} min={0.05} max={50} step={0.05} onChange={(v) => set((h) => { if (h.kind === "collider") h.size[0] = v; })} />
            {H.shape !== "plane" && H.shape !== "sphere" && <Num label="Height m" value={H.size[1]} min={0.05} max={50} step={0.05} onChange={(v) => set((h) => { if (h.kind === "collider") h.size[1] = v; })} />}
            {H.shape !== "sphere" && H.shape !== "capsule" && <Num label="Depth m" value={H.size[2]} min={0.05} max={50} step={0.05} onChange={(v) => set((h) => { if (h.kind === "collider") h.size[2] = v; })} />}
          </div>
          <Num label="Bounce" value={H.bounce} min={0} max={1} step={0.05} onChange={(v) => set((h) => { if (h.kind === "collider") h.bounce = v; })} />
          <Num label="Friction" value={H.friction} min={0} max={1} step={0.05} onChange={(v) => set((h) => { if (h.kind === "collider") h.friction = v; })} />
          <Check label="Animated (follows its keys and pushes things)" value={!!H.animated} onChange={(v) => set((h) => { if (h.kind === "collider") h.animated = v; })} />
        </>
      ) : (
        <>
          <label className="prop">Type <select className="helper-field" value={H.field} onChange={(e) => set((h) => { if (h.kind === "field") h.field = e.target.value as typeof h.field; })}>{FIELD_KINDS.map((k) => <option key={k} value={k}>{FIELD_LABEL[k]}</option>)}</select></label>
          <Num label={H.field === "drag" ? "Strength /s" : H.field === "point" ? "Strength m/s² (− repels)" : "Strength m/s²"} value={H.strength} min={H.field === "point" ? -50 : 0} max={50} step={0.1} onChange={(v) => set((h) => { if (h.kind === "field") h.strength = v; })} />
          <Num label="Reach m (0 = everywhere)" value={H.radius} min={0} max={100} step={0.1} onChange={(v) => set((h) => { if (h.kind === "field") h.radius = v; })} />
          <Num label="Falloff" value={H.falloff} min={0} max={1} step={0.05} onChange={(v) => set((h) => { if (h.kind === "field") h.falloff = v; })} />
          {(H.field === "wind" || H.field === "turbulence") && <Num label={H.field === "wind" ? "Gusts (Hz, 0 = steady)" : "Change speed (Hz)"} value={H.noise} min={0} max={10} step={0.1} onChange={(v) => set((h) => { if (h.kind === "field") h.noise = v; })} />}
          {H.field === "turbulence" && <Num label="Seed" value={H.seed} min={0} max={999} step={1} onChange={(v) => set((h) => { if (h.kind === "field") h.seed = v; })} />}
          <div className="row">
            <Num label="From s" value={H.t0 ?? 0} min={0} max={600} step={0.05} onChange={(v) => set((h) => { if (h.kind === "field") h.t0 = v || undefined; })} />
            <Num label="Until s (0 = end)" value={H.t1 ?? 0} min={0} max={600} step={0.05} onChange={(v) => set((h) => { if (h.kind === "field") h.t1 = v || undefined; })} />
          </div>
        </>
      )}
    </div>
  );
}
