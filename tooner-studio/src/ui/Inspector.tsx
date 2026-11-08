import { SR } from "../core/sr";
import { cameraStateAt, focalFor } from "../engine/camera";
import { evalKeys } from "../engine/keys";
import type { CameraState, CharacterLayer, Ease, ImageLayer, PartName, ShapeLayer } from "../engine/types";
import { partStrokes, PARTS } from "../engine/charart";
import { mergeShapes } from "../engine/shapes";
import { newStroke, type AppearanceItem, type StrokeStyle } from "../vector/stroke";
import type { BoolOp } from "../vector/boolean";
import { AppearanceEditor } from "./AppearanceEditor";
import { useStore } from "./store";
import { useState } from "react";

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
      <Num label="Line width" value={look.lineWidth} min={1} max={40} step={0.5} onChange={(v) => upd((l) => {
        const ps = partStrokes(l.look);
        for (const k of PARTS) if (ps[k][0] && Math.abs(ps[k][0].width - l.look.lineWidth) < 1e-6) ps[k][0].width = v;
        l.look.parts = ps; l.look.lineWidth = v;
      })} />
      <Color label="Line colour" value={look.lineColor} onChange={(v) => upd((l) => {
        // recolour every part's first stroke too
        const ps = partStrokes(l.look);
        for (const k of PARTS) if (ps[k][0] && ps[k][0].paint.type === "solid" && ps[k][0].paint.color === l.look.lineColor) ps[k][0].paint = { type: "solid", color: v };
        l.look.parts = ps; l.look.lineColor = v;
      })} />
      <Color label="Head fill" value={look.headFill} onChange={(v) => upd((l) => { l.look.headFill = v; })} />
      <Num label="Rubber hose" value={look.hose} min={0} max={1} step={0.05} onChange={(v) => upd((l) => { l.look.hose = v; })} />
      <Num label="Head size" value={look.headScale} min={0.5} max={2} step={0.05} onChange={(v) => upd((l) => { l.look.headScale = v; })} />
      <Num label="Shoulder width" value={look.shoulderWidth} min={0} max={60} onChange={(v) => upd((l) => { l.look.shoulderWidth = v; })} />
      <Num label="Hip width" value={look.hipWidth} min={0} max={40} onChange={(v) => upd((l) => { l.look.hipWidth = v; })} />
      <Check label="Face" value={look.face} onChange={(v) => upd((l) => { l.look.face = v; })} />
      <CharacterStrokes L={L} />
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

const HAND_STYLES = ["None (line end)", "Dot", "Cartoon Glove", "Solid Hand"];
const FOOT_STYLES = ["Line", "Oval Shoe", "Sneaker", "Boot", "Bare Foot", "High Heel", "None"];
// quick looks for all body parts at once
function looks(color: string, w: number): Record<string, () => StrokeStyle[]> {
  return {
    "Clean line": () => [newStroke(color, w)],
    "Ink taper": () => [newStroke(color, w * 1.3, { widths: [{ u: 0, l: 1, r: 1 }, { u: 0.55, l: 0.8, r: 0.8 }, { u: 1, l: 0.35, r: 0.35 }] })],
    "Sticker outline": () => [newStroke(color, w * 2.1), newStroke("#ffffff", w * 0.9)],
    "Calligraphic": () => [newStroke(color, w * 1.6, { brush: { type: "calligraphic", angle: 35, roundness: 0.28 } })],
    "Sketchy double": () => [newStroke(color, w * 0.55, { opacity: 0.85 }), newStroke(color, w * 0.45, { opacity: 0.6, dash: [40, 6], dashOffset: 7 })],
    "Neon": () => [newStroke("#ff3dbb", w * 2.6, { opacity: 0.35 }), newStroke("#ffffff", w * 0.7)],
    "Dashed": () => [newStroke(color, w, { dash: [14, 9], cap: "round" })]
  };
}

function CharacterStrokes({ L }: { L: CharacterLayer }) {
  const s = useStore();
  const [part, setPart] = useState<PartName | "all">("all");
  const [active, setActive] = useState(-1);
  const look = L.look;
  const ps = partStrokes(look);
  const upd = (fn: (l: CharacterLayer) => void) => s.updateLayer(L.id, (l) => fn(l as CharacterLayer));
  const items = (part === "all" ? ps.arms : ps[part]) as AppearanceItem[];
  const setItems = (it: AppearanceItem[]) => upd((l) => {
    const cur = partStrokes(l.look);
    const st = it as StrokeStyle[];
    if (part === "all") for (const k of PARTS) cur[k] = JSON.parse(JSON.stringify(st));
    else cur[part] = st;
    l.look.parts = cur;
  });
  const lk = looks(look.lineColor, look.lineWidth);
  return (
    <>
      <h5>Strokes (Illustrator-style)</h5>
      <div className="prop"><span className="lbl">Quick look</span>
        <select value="" onChange={(e) => { const f = lk[e.target.value]; if (f) upd((l) => { const cur = partStrokes(l.look); for (const k of PARTS) if (part === "all" || part === k) cur[k] = f(); l.look.parts = cur; }); }}>
          <option value="">Choose…</option>{Object.keys(lk).map((k) => <option key={k}>{k}</option>)}
        </select></div>
      <div className="seg wide">
        {(["all", ...PARTS] as const).map((p) => <button key={p} className={part === p ? "on" : ""} onClick={() => { setPart(p); setActive(-1); }}>{p === "all" ? "All parts" : p[0].toUpperCase() + p.slice(1)}</button>)}
      </div>
      <AppearanceEditor items={items} onChange={setItems} active={active} setActive={setActive} allowFill={false} />
      <h5>Body, hands & feet</h5>
      <Num label="Body style" value={look.bodyStyle || 0} min={0} max={3} step={0.05} onChange={(v) => upd((l) => { l.look.bodyStyle = v; })} />
      <div className="hint">0 Stick · 1 Bean · 2 Box · 3 Muscular (in-between values morph)</div>
      <Color label="Body fill" value={look.bodyFill || "#ffffff"} onChange={(v) => upd((l) => { l.look.bodyFill = v; })} />
      <div className="prop"><span className="lbl">Hands</span><select value={look.handStyle || 0} onChange={(e) => upd((l) => { l.look.handStyle = Number(e.target.value); })}>{HAND_STYLES.map((h, i) => <option key={h} value={i}>{h}</option>)}</select></div>
      {(look.handStyle || 0) === 2 && <Color label="Glove colour" value={look.handFill || "#ffffff"} onChange={(v) => upd((l) => { l.look.handFill = v; })} />}
      <div className="prop"><span className="lbl">Feet</span><select value={look.footStyle || 0} onChange={(e) => upd((l) => { l.look.footStyle = Number(e.target.value); })}>{FOOT_STYLES.map((h, i) => <option key={h} value={i}>{h}</option>)}</select></div>
      {[1, 2, 3, 5].includes(look.footStyle || 0) && <Color label="Shoe colour" value={look.shoeColor || look.lineColor} onChange={(v) => upd((l) => { l.look.shoeColor = v; })} />}
      <div className="hint">Hand gestures come from the poses (point, fist, thumbs up, peace…).</div>
    </>
  );
}

function ShapePanel({ L }: { L: ShapeLayer }) {
  const s = useStore();
  const upd = (fn: (l: ShapeLayer) => void) => s.updateLayer(L.id, (l) => fn(l as ShapeLayer));
  const others = s.multi.map((id) => s.project.layers.find((l) => l.id === id)).filter((l): l is ShapeLayer => !!l && l.kind === "shape");
  function boolean(op: BoolOp) {
    const ids = [L.id, ...others.map((o) => o.id)];
    const ordered = s.project.layers.filter((l): l is ShapeLayer => l.kind === "shape" && ids.includes(l.id));   // bottom -> top
    const merged = mergeShapes(op, ordered);
    let newId = "";
    s.commit((p) => {
      const at = p.layers.findIndex((l) => l.id === ordered[0].id);
      p.layers = p.layers.filter((l) => !ids.includes(l.id));
      p.layers.splice(Math.max(0, Math.min(at, p.layers.length)), 0, merged);
      newId = merged.id;
    });
    s.select(newId);
  }
  return (
    <>
      <h4>{L.name} <small>shape</small></h4>
      <div className="prop"><span className="lbl">Name</span><input value={L.name} onChange={(e) => upd((l) => { l.name = e.target.value; })} /></div>
      <Num label="X" value={L.x} min={-1000} max={3000} onChange={(v) => upd((l) => { l.x = v; })} />
      <Num label="Y" value={L.y} min={-1000} max={2000} onChange={(v) => upd((l) => { l.y = v; })} />
      <Num label="Depth (Z)" value={L.z} min={-1500} max={4000} onChange={(v) => upd((l) => { l.z = v; })} />
      <Num label="Rotation°" value={L.rotation} min={-180} max={180} onChange={(v) => upd((l) => { l.rotation = v; })} />
      <Num label="Scale" value={L.scale} min={0.05} max={10} step={0.01} onChange={(v) => upd((l) => { l.scale = v; })} />
      <h5>Pathfinder</h5>
      {others.length ? (
        <div className="presets">
          <button onClick={() => boolean("unite")}>Unite</button>
          <button onClick={() => boolean("subtract")}>Minus Front</button>
          <button onClick={() => boolean("intersect")}>Intersect</button>
          <button onClick={() => boolean("exclude")}>Exclude</button>
        </div>
      ) : <div className="hint">Shift+click other shapes (Select tool) to unite, subtract, intersect or exclude.</div>}
      <h5>Appearance</h5>
      <AppearanceEditor items={L.appearance.items} onChange={(it) => upd((l) => { l.appearance.items = it; })} active={s.activeItem} setActive={s.setActiveItem} />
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
      {layer && layer.kind === "shape" && <ShapePanel L={layer} />}
      {!layer && <ProjectPanel />}
    </div>
  );
}
