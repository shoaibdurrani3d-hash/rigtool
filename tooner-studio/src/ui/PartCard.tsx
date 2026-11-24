// Floating card next to the selected body part: its rotation / position / scale
// values with stopwatch + key buttons, IK pins and hand poses.
import { useState } from "react";
import type { CharHit } from "../engine/render";
import type { Animated, RigLayer, SkBone } from "../engine/types";
import { PART, partSeg } from "../engine/parts";
import { isTrackAnim, trackAt, trackLabel } from "../engine/tracks";
import { HAND_POSE_NAMES } from "../engine/handshapes";
import { Num, type KeyCtl } from "./controls";
import { usePanelStore, useStore } from "./store";

export function trackCtl(L: Animated, k: string): KeyCtl {
  const s = useStore.getState();
  const on = isTrackAnim(L, k);
  return { on, atKey: on && !!L.tracks?.[k]?.some((q) => Math.abs(q.t - s.time) < 1e-3), toggle: () => useStore.getState().toggleTrackAnim(L.id, k), toggleKey: () => useStore.getState().toggleTrackKeyAt(L.id, k) };
}
export function TrackNum({ L, k, min, max, step = 1, label }: { L: Animated; k: string; min: number; max: number; step?: number; label?: string }) {
  const s = usePanelStore();
  return <Num label={label || trackLabel(k)} value={trackAt(L, k, s.time)} min={min} max={max} step={step} onChange={(v) => s.setTrackValue(L.id, k, v)} anim={trackCtl(L, k)} />;
}

// where the card sits: opened next to the part once, then it stays put (drag the
// header to move it, or dock it in the corner) so it never jumps while posing
let docked = (() => { try { return localStorage.getItem("tooner.cardDock") === "1"; } catch { return false; } })();
export default function PartCard({ view, hits }: { view: { fit: number; zoom: number; ox: number; oy: number }; hits: CharHit[] }) {
  const s = usePanelStore();
  const [pos, setPos] = useState<{ x: number; y: number; part: string } | null>(null);
  const [dock, setDock] = useState(docked);
  const L = s.project.layers.find((l) => l.id === s.selection) as Animated | undefined;
  if (L && L.kind === "rig" && s.selPart?.startsWith("bone:")) return <BoneCard L={L} id={s.selPart.slice(5)} />;
  const def = s.selPart ? PART[s.selPart] : null;
  if (!L || !def || (L.kind !== "character" && L.kind !== "rig")) return null;
  const h = hits.find((x) => x.id === L.id);
  const sg = h && partSeg(def, h.joints, L.kind === "rig");
  const sc = view.fit * view.zoom;
  const ax = sg ? ((sg[0].x + sg[1].x) / 2) * sc + view.ox + 40 : 60, ay = sg ? ((sg[0].y + sg[1].y) / 2) * sc + view.oy - 20 : 60;
  if (!pos || pos.part !== def.id) setTimeout(() => setPos({ x: ax, y: ay, part: def.id }), 0);
  const x = pos && pos.part === def.id ? pos.x : ax, y = pos && pos.part === def.id ? pos.y : ay;
  function headDown(e: React.MouseEvent) {
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY, p0 = { x, y };
    const mv = (ev: MouseEvent) => setPos({ x: p0.x + ev.clientX - x0, y: p0.y + ev.clientY - y0, part: def!.id });
    const up = () => { window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up); };
    window.addEventListener("mousemove", mv); window.addEventListener("mouseup", up);
  }
  const lockable = def.id !== "hips" && !def.track.startsWith("hg");
  const limb = /^(arm|leg)[RL]/.exec(def.id)?.[0] || null;
  const locked = lockable && (L.locks || []).includes(def.track);
  const abs = !!L.keyMode;
  const rng = abs ? 360 : 180;
  const pinned = def.pin && (L.pins || []).includes(def.pin);
  return (
    <div className={"partcard" + (dock ? " docked" : "")} style={dock ? { right: 10, top: 10 } : { left: Math.max(8, x), top: Math.max(8, y) }} onMouseDown={(e) => e.stopPropagation()}>
      <div className="pc-head" onMouseDown={dock ? undefined : headDown} title={dock ? "" : "Drag to move the card"}>
        <b>{def.label}</b>
        <span className="pc-mode">{locked ? "🔒 locked" : def.ik ? "IK: drag to reach" : def.id === "hips" ? "drag to move" : "FK: drag to rotate"}</span>
        <button className={"mini" + (dock ? " on" : "")} title={dock ? "Undock (float next to the part)" : "Dock the card in the corner"} onClick={() => { docked = !dock; setDock(!dock); try { localStorage.setItem("tooner.cardDock", docked ? "1" : "0"); } catch { /* ignore */ } }}>📌</button>
        <button className="mini" title="Close (Esc)" onClick={() => s.setSelPart(null)}>×</button>
      </div>
      {lockable && (
        <div className="presets">
          <button className={locked ? "on" : ""} onClick={() => s.toggleLock(L.id, def.track)} title="Lock this joint: FK and IK leave its angle alone (IK swings the limb around it)">🔒 {locked ? "Joint locked" : "Lock joint"}</button>
          {/[al][13]/.test(def.track) && <label className="check" title="Knees bend forward only, elbows backward only (side poses)"><input type="checkbox" checked={L.limits !== false} onChange={(e) => s.updateLayer(L.id, (l) => { (l as Animated).limits = e.target.checked; })} />natural limits</label>}
        </div>
      )}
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
      {/* true 3D: open / close out of the pose plane, twists and lengths */}
      {limb && def.id.endsWith("_up") && <TrackNum L={L} k={"out." + limb} min={-120} max={120} label="Open / close" />}
      {limb && def.id.endsWith("_lo") && <TrackNum L={L} k={"tw." + limb} min={-120} max={120} label="Twist" />}
      {def.id === "torso" && <TrackNum L={L} k="twist" min={-90} max={90} label="Torso twist" />}
      {limb && (def.id.endsWith("_up") || def.id.endsWith("_lo")) && <TrackNum L={L} k={"len." + def.id} min={0.3} max={2.5} step={0.01} label="Length" />}
      {limb && L.kind === "character" && <TrackNum L={L} k={"size." + limb} min={0.2} max={4} step={0.05} label="Thickness" />}
      {(L.kind === "rig" || def.id === "head") && <TrackNum L={L} k={"scale." + def.bone} min={0.2} max={3} step={0.01} label="Scale" />}
      {def.bulge && <TrackNum L={L} k={"bulge." + def.bulge} min={0} max={2} step={0.05} label="Muscle bulge" />}
      {def.id.startsWith("arm") && (
        <>
          <TrackNum L={L} k={"flex." + def.id.slice(0, 4)} min={0} max={1.5} step={0.05} label="Flex 💪" />
          <label className="check" title="The bicep pops when the elbow bends"><input type="checkbox" checked={!!L.autoFlex} onChange={(e) => s.updateLayer(L.id, (l) => { (l as Animated).autoFlex = e.target.checked; })} />Auto flex from the elbow</label>
        </>
      )}
      {def.pin && (
        <div className="presets">
          <button className={pinned ? "on" : ""} onClick={() => s.togglePin(L.id, def.pin!)} title="Keep this hand / foot in place while the body moves">📍 {pinned ? "Pinned" : "Pin"}</button>
          {def.ik && <span className="hint">Drag the {def.id.startsWith("hand") ? "hand" : "foot"}: the {def.id.startsWith("hand") ? "elbow" : "knee"} follows.</span>}
        </div>
      )}
      <div className="hint">{abs ? "Keyframe mode: values are the pose." : "Adjusts the clip: values add on top of it."} ⏱ animate · ◆ key at playhead</div>
    </div>
  );
}

// custom skeleton bone: rotation / length tracks, IK chain, elastic, wave
function BoneCard({ L, id }: { L: RigLayer; id: string }) {
  const s = usePanelStore();
  const b = L.skeleton?.bones.find((q) => q.id === id);
  if (!b) return null;
  const set = (fn: (q: SkBone) => void) => s.updateLayer(L.id, (l) => { const q = (l as RigLayer).skeleton?.bones.find((x) => x.id === id); if (q) fn(q); });
  const depth = (() => { let n = 0, p = b.parent; while (p) { n++; p = L.skeleton!.bones.find((x) => x.id === p)?.parent || null; } return n; })();
  return (
    <div className="partcard docked" style={{ right: 10, top: 10 }} onMouseDown={(e) => e.stopPropagation()}>
      <div className="pc-head"><b>🦴 {b.name}</b><span className="pc-mode">{b.ik ? "IK: drag the tip" : !b.parent ? "root: drag to move" : "FK: drag to rotate"}</span><button className="mini" onClick={() => s.setSelPart(null)}>×</button></div>
      {!b.parent && <><TrackNum L={L} k="root.x" min={-1500} max={1500} label="Root X" /><TrackNum L={L} k="root.y" min={-1500} max={1500} label="Root Y" /><TrackNum L={L} k="root.rot" min={-180} max={180} label="Root turn" /></>}
      <TrackNum L={L} k={"rot." + id} min={-180} max={180} label="Rotate Z" />
      <TrackNum L={L} k={"rx." + id} min={-180} max={180} label="Rotate X (3D)" />
      <TrackNum L={L} k={"ry." + id} min={-180} max={180} label="Rotate Y (3D)" />
      <TrackNum L={L} k={"mx." + id} min={-600} max={600} label="Move X" />
      <TrackNum L={L} k={"my." + id} min={-600} max={600} label="Move Y" />
      <TrackNum L={L} k={"mz." + id} min={-600} max={600} label="Move Z (depth)" />
      <TrackNum L={L} k={"len." + id} min={0.2} max={3} step={0.01} label="Length" />
      <div className="prop"><span className="lbl">IK chain</span>
        <select value={b.ik || 0} onChange={(e) => set((q) => { q.ik = Number(e.target.value); })} title="Dragging this bone's tip bends this many bones (like a leg or a tail)">
          <option value={0}>Off (FK)</option>{Array.from({ length: Math.max(1, depth + 1) }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} bone{n > 1 ? "s" : ""}</option>)}
        </select>
      </div>
      <h5>Elastic follow-through</h5>
      <Num label="Amount" value={b.elastic || 0} min={0} max={1.5} step={0.05} onChange={(v) => set((q) => { q.elastic = v; })} />
      <Num label="Wobble speed" value={b.stiff || 2.2} min={0.3} max={8} step={0.1} onChange={(v) => set((q) => { q.stiff = v; })} />
      <h5>Wave (swim / wag)</h5>
      <Num label="Amplitude°" value={b.wave?.amp || 0} min={0} max={60} onChange={(v) => set((q) => { q.wave = { amp: v, speed: q.wave?.speed ?? 1, lag: q.wave?.lag ?? 0.15 }; })} />
      {b.wave && b.wave.amp > 0 && <>
        <Num label="Speed (Hz)" value={b.wave.speed} min={0.05} max={5} step={0.05} onChange={(v) => set((q) => { q.wave = { ...q.wave!, speed: v }; })} />
        <Num label="Lag per bone" value={b.wave.lag} min={0} max={0.5} step={0.01} onChange={(v) => set((q) => { q.wave = { ...q.wave!, lag: v }; })} />
      </>}
      <div className="hint">Elastic bones lag and wobble after their parent moves (tails, ears, antennae). Wave adds a travelling sway along the chain.</div>
    </div>
  );
}
