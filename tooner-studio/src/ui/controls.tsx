import { useState } from "react";
import { ColorPick } from "./ColorPick";
// Shared inspector controls.
import { fastClone } from "../engine/clone";
import { SR } from "../core/sr";
import type { Animated, Ease } from "../engine/types";
import { isAnimProp, keyLists, usePanelStore, useStore } from "./store";
import { trackLabel } from "../engine/tracks";

// stopwatch (animate on/off) + key-at-playhead toggle, like After Effects
export interface KeyCtl { on: boolean; atKey: boolean; toggle: () => void; toggleKey: () => void }
// slider range multiplier (x1 / x2 / x5 / x10), remembered per slider label
const MULTS = [1, 2, 5, 10];
const multStore: Record<string, number> = (() => { try { return JSON.parse(localStorage.getItem("tooner.mult") || "{}"); } catch { return {}; } })();
function useMult(label: string): [number, () => void] {
  const [m, setM] = useState(multStore[label] || 1);
  return [m, () => { const n = MULTS[(MULTS.indexOf(m) + 1) % MULTS.length]; multStore[label] = n; setM(n); try { localStorage.setItem("tooner.mult", JSON.stringify(multStore)); } catch { /* ignore */ } }];
}
export function Num({ label, value, min, max, step = 1, onChange, onKey, keyed, anim }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; onKey?: () => void; keyed?: boolean; anim?: KeyCtl }) {
  const [m, cycle] = useMult(label);
  const lo = min < 0 && max > 0 ? min * m : min, hi = min < 0 && max > 0 ? max * m : min + (max - min) * m;
  return (
    <div className="prop">
      {anim && <button className={"watch" + (anim.on ? " on" : "")} title={anim.on ? "Stopwatch on: changes set keyframes. Click to remove all keyframes" : "Animate this property (stopwatch)"} onClick={anim.toggle}>⏱</button>}
      <span className="lbl">{label}</span>
      <input type="range" min={lo} max={hi} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <button className={"mult" + (m > 1 ? " on" : "")} title="Slider range multiplier: click for x2, x5, x10 (typing any value works too)" onClick={cycle}>×{m}</button>
      <input type="number" className="num" step={step} value={Math.round(value * 100) / 100} onChange={(e) => { const v = Number(e.target.value); if (!isNaN(v)) onChange(v); }} />
      {onKey && <button className={"key" + (keyed ? " on" : "")} title="Set keyframe at playhead" onClick={onKey}>◆</button>}
      {anim && <button className={"key" + (anim.atKey ? " on" : "")} title={anim.atKey ? "Remove the keyframe at the playhead" : "Add a keyframe at the playhead with the current value (also starts animating) — use it to hold a value before the next move"} onClick={anim.toggleKey}>◆</button>}
    </div>
  );
}
export function Color({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <div className="prop"><span className="lbl">{label}</span><ColorPick value={value || "#ffffff"} onChange={(e) => onChange(e.target.value)} /></div>;
}
export function Check({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return <label className="prop check"><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />{label}</label>;
}
export const EASES: Ease[] = ["smooth", "linear", "snappy", "overshoot", "bouncy", "elastic", "anticipate", "hold"];

// the selected clip of a character or rig
export function ClipPanel({ L }: { L: Animated }) {
  const s = usePanelStore();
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
          <div className="prop"><span className="lbl">Facing</span>
            <select className="clip-facing" value={clip.fv === undefined ? "" : clip.fv >= 0.75 ? "1" : clip.fv <= 0.25 ? "0" : "0.5"} onChange={(e) => s.updateClip(clip.id, { fv: e.target.value === "" ? undefined : Number(e.target.value) })} title="Turn this clip to face the camera, the side, or in between (its own facing = as authored)">
              <option value="">Its own</option><option value="1">Front</option><option value="0.5">Three-quarter</option><option value="0">Side</option>
            </select>
          </div>
          <Check label="Overlay (plays on top of the other clips)" value={!!clip.over} onChange={(v) => s.updateClip(clip.id, { over: v })} />
          {clip.over && <>
            <div className="prop"><span className="lbl">Blends by</span><div className="seg"><button className={clip.mix !== "mix" ? "on" : ""} onClick={() => s.updateClip(clip.id, { mix: "add" })} title="Adds its motion to what is underneath (walk + shiver, idle + wave)">Adding</button><button className={clip.mix === "mix" ? "on" : ""} onClick={() => s.updateClip(clip.id, { mix: "mix" })} title="Mixes towards this clip's pose by its strength">Mixing</button></div></div>
            <Num label="Strength" value={clip.weight ?? 1} min={0} max={2} step={0.01} onChange={(v) => s.updateClip(clip.id, { weight: v })} />
            <div className="hint">An overlay sits on the lower half of the row, over the same frames as the base clips. Blend in (s) fades it in and out.</div>
          </>}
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
// the selected keyframes (timeline diamonds): ease + delete
export function KeyPanel() {
  const s = usePanelStore();
  const refs = s.selKeys;
  if (!refs.length) return null;
  const k = refs[0];
  const lists = keyLists(s.project, k.owner, k.track);
  const key = lists.flat().find((q) => q && Math.abs(q.t - k.t) < 1e-3);
  const fps = s.project.fps;
  return (
    <div className="keypanel">
      <h5>{refs.length > 1 ? refs.length + " keyframes" : "Keyframe"} at frame {Math.round(k.t * fps)} ({k.t.toFixed(2)}s) {k.owner === "camera" ? "· camera" : ""}</h5>
      {refs.length === 1 && key && k.track && !k.track.startsWith("paint.") && (
        <>
          <div className="prop"><span className="lbl">{k.track.startsWith("pos.") ? "Position " + k.track.slice(4) : k.track.startsWith("cam.") ? "Camera " + k.track.slice(4) : trackLabel(k.track)}</span>
            <input type="number" className="num" step={0.5} value={Math.round(key.v * 100) / 100} onChange={(e) => { const v = Number(e.target.value); if (!isNaN(v)) s.setKeyValue(k, v); }} title="Exact value" />
          </div>
          <div className="prop"><span className="lbl">Frame</span>
            <input type="number" className="num" step={1} value={Math.round(k.t * fps)} onChange={(e) => { const f = Number(e.target.value); if (!isNaN(f) && f >= 0) { const st = useStore.getState(), base = st.project; st.moveSel(f / fps - k.t, base, st.selKeys); const fin = useStore.getState().project; useStore.setState({ project: base }); useStore.getState().commit((q) => { Object.assign(q, fastClone(fin)); }); useStore.setState({ time: f / fps }); } }} title="Move to this frame" />
          </div>
        </>
      )}
      <div className="ease-row">{EASES.map((x) => <button key={x} className={"mini" + ((key?.ease || "smooth") === x ? " on" : "")} onClick={() => s.setKeysEase(k.owner, k.t, x, k.track)} title={EASE_LABEL[x] + ": from this key to the next"}>{EASE_ICON[x]} {EASE_LABEL[x]}</button>)}</div>
      <div className="prop" style={{ display: "none" }}><span className="lbl">Ease out</span>
        <select value={key?.ease || "smooth"} onChange={(e) => s.setKeysEase(k.owner, k.t, e.target.value as Ease, k.track)}>{EASES.map((x) => <option key={x} value={x}>{EASE_LABEL[x]}</option>)}</select>
      </div>
      <div className="presets">
        <button onClick={() => s.deleteSel()}>Delete</button>
        <button onClick={() => s.copySel()} title="Ctrl+C">Copy</button>
        <button onClick={() => s.selectKey(null)}>Deselect</button>
      </div>
      <div className="hint">Drag diamonds to retime · Shift+click or drag a box to select more · Ctrl+V pastes at the playhead.</div>
    </div>
  );
}
export const EASE_ICON: Record<string, string> = { smooth: "◆", linear: "◇", snappy: "⬥", overshoot: "●", bouncy: "✦", elastic: "✺", anticipate: "◖", hold: "■" };
export const EASE_LABEL: Record<string, string> = { smooth: "Smooth", linear: "Linear", snappy: "Snappy", overshoot: "Overshoot", bouncy: "Bounce", elastic: "Elastic", anticipate: "Anticipate", hold: "Hold (instant)" };
// clips vs keyframes, smart transitions
export function AnimModePanel({ L }: { L: Animated }) {
  const s = usePanelStore();
  const upd = (fn: (l: Animated) => void) => s.updateLayer(L.id, (l) => fn(l as Animated));
  const nTracks = Object.keys(L.tracks || {}).filter((k) => (L.tracks![k] || []).length).length;
  return (
    <>
      <h5>Animation</h5>
      {L.keyMode ? (
        <>
          <div className="hint ok">Keyframe mode: every part has its own keys (twirl ▸ open the track in the timeline). Library items are added as keys at the playhead. Select keys and pick a style (Snappy, Elastic, Bounce…).</div>
          <div className="presets"><button onClick={() => s.simplify(L.id)} title="Remove in-between keys that a straight line already gives (styled keys stay)">Simplify keys</button></div>
        </>
      ) : (
        <>
          <Check label="Smart transitions (kneel in-between, overlapping parts)" value={L.smart !== false} onChange={(v) => upd((l) => { l.smart = v; })} />
          <div className="presets">
            <button onClick={() => { if (confirm("Convert the clips to keyframes on every body part? (Undo restores the clips)")) s.bake(L.id); }} disabled={!L.clips.length} title="Turn the library clips into editable keyframes for each body part, like After Effects">Convert to keyframes</button>
          </div>
          <div className="hint">{nTracks ? nTracks + " part adjustments on top of the clips." : "Click a body part of the selected character to adjust it on top of the clips."}</div>
        </>
      )}
    </>
  );
}
