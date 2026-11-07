import { SR } from "../core/sr";
import { cameraStateAt, focalFor } from "../engine/camera";
import { evalKeys } from "../engine/keys";
import type { CameraState, CharacterLayer, Ease, ImageLayer } from "../engine/types";
import { useStore } from "./store";

function Num({ label, value, min, max, step = 1, onChange, onKey, keyed }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; onKey?: () => void; keyed?: boolean }) {
  return (
    <div className="prop">
      <span className="lbl">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <input type="number" className="num" step={step} value={Math.round(value * 100) / 100} onChange={(e) => { const v = Number(e.target.value); if (!isNaN(v)) onChange(v); }} />
      {onKey && <button className={"key" + (keyed ? " on" : "")} title="Set keyframe at playhead" onClick={onKey}>◆</button>}
    </div>
  );
}
function Color({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <div className="prop"><span className="lbl">{label}</span><input type="color" value={value || "#ffffff"} onChange={(e) => onChange(e.target.value)} /></div>;
}
function Check({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return <label className="prop check"><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />{label}</label>;
}
const EASES: Ease[] = ["smooth", "linear", "snappy", "overshoot", "bouncy", "elastic", "anticipate"];

function CharacterPanel({ L }: { L: CharacterLayer }) {
  const s = useStore();
  const t = s.time;
  const upd = (fn: (l: CharacterLayer) => void) => s.updateLayer(L.id, (l) => fn(l as CharacterLayer));
  const look = L.look;
  const yaw = evalKeys(L.yaw, t, 0);
  const clip = L.clips.find((c) => c.id === s.selectedClip);
  return (
    <>
      <h4>{L.name} <small>{SR.CHAR_TYPES[L.charType]?.label}</small></h4>
      <div className="prop"><span className="lbl">Name</span><input value={L.name} onChange={(e) => upd((l) => { l.name = e.target.value; })} /></div>
      <h5>Placement & 3D facing</h5>
      <Num label="X" value={evalKeys(L.x, t, 960)} min={-1000} max={3000} onChange={(v) => s.keyCharacter(L.id, "x", v)} keyed={L.x.length > 1} onKey={() => s.keyCharacter(L.id, "x", evalKeys(L.x, t, 960))} />
      <Num label="Depth (Z)" value={evalKeys(L.z, t, 0)} min={-1500} max={3000} onChange={(v) => s.keyCharacter(L.id, "z", v)} keyed={L.z.length > 1} onKey={() => s.keyCharacter(L.id, "z", evalKeys(L.z, t, 0))} />
      <Num label="Facing°" value={yaw} min={-180} max={360} onChange={(v) => s.keyCharacter(L.id, "yaw", v)} keyed={L.yaw.length > 1} onKey={() => s.keyCharacter(L.id, "yaw", yaw)} />
      <div className="presets">
        {[["Right", 0], ["¾ Right", 45], ["Camera", 90], ["¾ Left", 135], ["Left", 180], ["Away", 270]].map(([n, v]) => (
          <button key={n} onClick={() => s.keyCharacter(L.id, "yaw", v as number)}>{n}</button>
        ))}
      </div>
      <Num label="Scale" value={L.scale} min={0.2} max={3} step={0.01} onChange={(v) => upd((l) => { l.scale = v; })} />
      <h5>Look</h5>
      <Num label="Line width" value={look.lineWidth} min={1} max={40} step={0.5} onChange={(v) => upd((l) => { l.look.lineWidth = v; })} />
      <Color label="Line colour" value={look.lineColor} onChange={(v) => upd((l) => { l.look.lineColor = v; })} />
      <Color label="Head fill" value={look.headFill} onChange={(v) => upd((l) => { l.look.headFill = v; })} />
      <Num label="Rubber hose" value={look.hose} min={0} max={1} step={0.05} onChange={(v) => upd((l) => { l.look.hose = v; })} />
      <Num label="Head size" value={look.headScale} min={0.5} max={2} step={0.05} onChange={(v) => upd((l) => { l.look.headScale = v; })} />
      <Num label="Shoulder width" value={look.shoulderWidth} min={0} max={60} onChange={(v) => upd((l) => { l.look.shoulderWidth = v; })} />
      <Num label="Hip width" value={look.hipWidth} min={0} max={40} onChange={(v) => upd((l) => { l.look.hipWidth = v; })} />
      <Check label="Face" value={look.face} onChange={(v) => upd((l) => { l.look.face = v; })} />
      <Check label="Auto blink" value={look.autoBlink} onChange={(v) => upd((l) => { l.look.autoBlink = v; })} />
      <h5>Transitions between clips</h5>
      <div className="prop"><span className="lbl">Style</span>
        <select value={L.transition.style} onChange={(e) => upd((l) => { l.transition.style = e.target.value as Ease; })}>{EASES.map((x) => <option key={x}>{x}</option>)}</select>
      </div>
      <Num label="Strength" value={L.transition.strength} min={0} max={1} step={0.05} onChange={(v) => upd((l) => { l.transition.strength = v; })} />
      {clip && (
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
      )}
    </>
  );
}

function ImagePanel({ L }: { L: ImageLayer }) {
  const s = useStore();
  const upd = (fn: (l: ImageLayer) => void) => s.updateLayer(L.id, (l) => fn(l as ImageLayer));
  return (
    <>
      <h4>{L.name} <small>image</small></h4>
      <Num label="Depth (Z)" value={L.z} min={-500} max={5000} onChange={(v) => upd((l) => { l.z = v; })} />
      <Num label="Scale" value={L.scale} min={0.05} max={10} step={0.01} onChange={(v) => upd((l) => { l.scale = v; })} />
      <Num label="X" value={L.x} min={-2000} max={4000} onChange={(v) => upd((l) => { l.x = v; })} />
      <Num label="Y" value={L.y} min={-2000} max={4000} onChange={(v) => upd((l) => { l.y = v; })} />
      <div className="hint">Deeper layers move less when the camera moves (parallax).</div>
    </>
  );
}

function ProjectPanel() {
  const s = useStore();
  const p = s.project;
  const cs = cameraStateAt(p.camera, s.time);
  const camNum = (label: string, k: keyof CameraState, min: number, max: number, step = 1) => (
    <Num label={label} value={cs[k]} min={min} max={max} step={step} onChange={(v) => s.setCameraBase({ [k]: v })} keyed={!!p.camera.keys[k]?.length} onKey={() => s.keyCamera(k, cs[k])} />
  );
  function preset(kind: string) {
    const t = s.time, b = cameraStateAt(p.camera, t);
    s.commit((q) => {
      const K = q.camera.keys;
      const add = (k: keyof CameraState, list: [number, number][]) => { K[k] = list.map(([dt, v]) => ({ t: t + dt, v, ease: "smooth" as Ease })); };
      if (kind === "orbit") add("yaw", [[0, b.yaw], [4, b.yaw + 360]]);
      if (kind === "swing") add("yaw", [[0, b.yaw - 25], [3, b.yaw + 25]]);
      if (kind === "dolly") add("dist", [[0, b.dist], [2, b.dist * 0.55]]);
      if (kind === "pullback") add("dist", [[0, b.dist * 0.55], [2, b.dist]]);
      if (kind === "crane") { add("pitch", [[0, b.pitch], [3, b.pitch + 25]]); add("ty", [[0, b.ty], [3, b.ty - 120]]); }
      if (kind === "clear") q.camera.keys = {};
    });
  }
  return (
    <>
      <h4>Project</h4>
      <div className="prop"><span className="lbl">Name</span><input value={p.name} onChange={(e) => s.commit((q) => { q.name = e.target.value; })} /></div>
      <div className="prop"><span className="lbl">Size</span>
        <select value={p.width + "x" + p.height} onChange={(e) => { const [w, h] = e.target.value.split("x").map(Number); s.commit((q) => { q.width = w; q.height = h; q.groundY = Math.round(h * 0.85); q.camera.base.tx = w / 2; q.camera.base.ty = h / 2; q.camera.base.dist = focalFor(q.camera.base.fov, h); }); }}>
          <option value="1920x1080">1920×1080 (YouTube)</option><option value="3840x2160">3840×2160 (4K)</option>
          <option value="1080x1920">1080×1920 (Shorts)</option><option value="1080x1080">1080×1080 (Square)</option><option value="1280x720">1280×720</option>
        </select></div>
      <div className="prop"><span className="lbl">FPS</span><select value={p.fps} onChange={(e) => s.commit((q) => { q.fps = Number(e.target.value); })}>{[24, 25, 30, 60].map((f) => <option key={f}>{f}</option>)}</select></div>
      <Num label="Duration (s)" value={p.duration} min={1} max={300} step={0.5} onChange={(v) => s.commit((q) => { q.duration = v; })} />
      <Color label="Background" value={p.background} onChange={(v) => s.commit((q) => { q.background = v; })} />
      <Check label="Transparent background" value={!p.background} onChange={(v) => s.commit((q) => { q.background = v ? "" : "#ffffff"; })} />
      <Num label="Ground line" value={p.groundY} min={0} max={p.height} onChange={(v) => s.commit((q) => { q.groundY = v; })} />
      <h4>3D Camera</h4>
      {camNum("Orbit°", "yaw", -180, 180)}
      {camNum("Tilt°", "pitch", -80, 80)}
      {camNum("Roll°", "roll", -45, 45)}
      {camNum("Distance", "dist", 200, 6000)}
      {camNum("Field of view", "fov", 10, 100)}
      {camNum("Target X", "tx", -1000, 3000)}
      {camNum("Target Y", "ty", -1000, 2000)}
      {camNum("Target Z", "tz", -2000, 3000)}
      <Num label="Shake" value={p.camera.shake} min={0} max={40} onChange={(v) => s.commit((q) => { q.camera.shake = v; })} />
      <div className="presets">
        <button onClick={() => preset("orbit")}>Orbit 360°</button>
        <button onClick={() => preset("swing")}>Swing</button>
        <button onClick={() => preset("dolly")}>Dolly In</button>
        <button onClick={() => preset("pullback")}>Pull Back</button>
        <button onClick={() => preset("crane")}>Crane Up</button>
        <button onClick={() => preset("clear")}>Clear Moves</button>
      </div>
      <div className="hint">Presets start at the playhead. Press C for camera mode to orbit/pan/dolly in the viewport.</div>
    </>
  );
}

export default function Inspector() {
  const layer = useStore((s) => s.project.layers.find((l) => l.id === s.selection));
  useStore((s) => s.time);
  useStore((s) => s.project);
  return (
    <div className="inspector panel">
      {layer && layer.kind === "character" && <CharacterPanel L={layer} />}
      {layer && layer.kind === "image" && <ImagePanel L={layer} />}
      {!layer && <ProjectPanel />}
    </div>
  );
}
