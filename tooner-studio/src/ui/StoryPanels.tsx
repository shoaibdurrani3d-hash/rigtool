// Shot settings (framing, targets, move, angle, transition, timing) and caption settings (style,
// cues with their words) for the inspector (Phase 9).
import type { CaptionLayer } from "../engine/types";
import { ANGLES, FRAMINGS, MOVES, TRANSITIONS, type Shot } from "../engine/transitions";
import { CAPTION_PRESETS, newCaptionStyle, type CaptionStyle } from "../engine/captions";
import { newShot } from "../engine/shots";
import { applyShots } from "../engine/shots";
import { Check, Color, Num } from "./controls";
import { usePanelStore } from "./store";

export function ShotPanel({ id }: { id: string }) {
  const s = usePanelStore();
  const shots = (s.project.shots || []).slice().sort((a, b) => a.t0 - b.t0);
  const S = shots.find((q) => q.id === id);
  if (!S) return <div className="hint">This shot was removed.</div>;
  const up = (fn: (x: Shot) => void) => s.updateShot(id, fn);
  const cast = s.project.layers.filter((l) => l.kind === "character" || l.kind === "rig");
  const i = shots.indexOf(S), fps = s.project.fps;
  return (
    <>
      <h4>{S.name || "Shot " + (i + 1)} <small>shot</small></h4>
      <div className="prop"><span className="lbl">Name</span><input value={S.name || ""} placeholder={"Shot " + (i + 1)} onChange={(e) => up((x) => { x.name = e.target.value; })} /></div>
      <div className="prop"><span className="lbl">Framing</span><select className="shot-framing" value={S.framing} onChange={(e) => up((x) => { x.framing = e.target.value as Shot["framing"]; })}>{FRAMINGS.map((f) => <option key={f.v} value={f.v}>{f.label}</option>)}</select></div>
      <h5>On</h5>
      {cast.map((c) => <Check key={c.id} label={c.name} value={S.targets.includes(c.id)} onChange={(v) => up((x) => { x.targets = v ? [...x.targets, c.id] : x.targets.filter((q) => q !== c.id); })} />)}
      {!S.targets.length && <div className="hint">None ticked: the shot frames everyone.</div>}
      <div className="prop"><span className="lbl">Move</span><select className="shot-move" value={S.move} onChange={(e) => up((x) => { x.move = e.target.value as Shot["move"]; })}>{MOVES.map((f) => <option key={f.v} value={f.v}>{f.label}</option>)}</select></div>
      <Num label="Move strength" value={S.amount ?? 1} min={0} max={3} step={0.05} onChange={(v) => up((x) => { x.amount = v; })} />
      <div className="prop"><span className="lbl">Angle</span><select value={S.angle} onChange={(e) => up((x) => { x.angle = e.target.value as Shot["angle"]; })}>{ANGLES.map((f) => <option key={f.v} value={f.v}>{f.label}</option>)}</select></div>
      <Num label="Side (turn round)" value={S.side || 0} min={-180} max={180} step={1} onChange={(v) => up((x) => { x.side = v; })} />
      <h5>Starts with</h5>
      <div className="prop"><span className="lbl">Transition</span><select className="shot-trans" value={S.in.kind} onChange={(e) => up((x) => { const k = e.target.value as Shot["in"]["kind"]; x.in = { kind: k, dur: k === "cut" ? 0 : x.in.dur || (k === "fade" ? 0.8 : 0.4) }; })}>{TRANSITIONS.map((f) => <option key={f.v} value={f.v}>{f.label}</option>)}</select></div>
      {S.in.kind !== "cut" && <Num label="Length (s)" value={S.in.dur} min={0.05} max={3} step={0.05} onChange={(v) => up((x) => { x.in = { ...x.in, dur: v }; })} />}
      <h5>Time</h5>
      <Num label={"Start (f " + Math.round(S.t0 * fps) + ")"} value={Math.round(S.t0 * 100) / 100} min={0} max={s.project.duration} step={1 / fps} onChange={(v) => up((x) => { x.t0 = Math.max(0, Math.min(x.t1 - 0.1, v)); })} />
      <Num label={"End (f " + Math.round(S.t1 * fps) + ")"} value={Math.round(S.t1 * 100) / 100} min={0} max={s.project.duration + 10} step={1 / fps} onChange={(v) => up((x) => { x.t1 = Math.max(x.t0 + 0.1, v); })} />
      <div className="presets">
        <button onClick={() => s.setTime(S.t0)}>Go to start</button>
        <button className="shot-split" disabled={s.time <= S.t0 + 0.1 || s.time >= S.t1 - 0.1} onClick={() => s.commit((p) => { const X = p.shots!.find((q) => q.id === id)!; const n = newShot(p, s.time, X.t1, { ...X, id: undefined as never, name: undefined, in: { kind: "cut", dur: 0 } }); n.id = "shot_" + Date.now().toString(36); X.t1 = s.time; p.shots!.push(n); applyShots(p); })} title="Two shots from here: the second starts at the playhead">Split at playhead</button>
        <button className="danger" onClick={() => s.deleteClip("shot:" + id)}>Delete shot</button>
      </div>
      <div className="hint">Shots set the camera (its keys are rewritten from the shots). Delete all shots to key the camera by hand again.</div>
    </>
  );
}
// "Shots" in the project panel: add one at the playhead
export function ShotsBox() {
  const s = usePanelStore();
  const n = s.project.shots?.length || 0;
  return (
    <>
      <h5>Shots</h5>
      <div className="presets">
        <button className="add-shot" onClick={() => s.commit((p) => {
          const list = (p.shots = p.shots || []), t = s.time, cur = list.find((q) => t >= q.t0 && t < q.t1);
          if (cur) { const nx = newShot(p, t, cur.t1, { framing: cur.framing === "wide" ? "medium" : "wide" }); cur.t1 = t; list.push(nx); }
          else { const after = list.filter((q) => q.t0 > t).sort((a, b) => a.t0 - b.t0)[0]; list.push(newShot(p, t, after ? after.t0 : Math.max(t + 2, p.duration), { framing: list.length ? "medium" : "wide" })); }
          applyShots(p);
        })}>+ Shot at playhead</button>
        {n > 0 && <button onClick={() => { if (confirm("Remove all shots? The camera keeps its current keys.")) s.commit((p) => { p.shots = undefined; }); }}>Remove shots</button>}
      </div>
      <div className="hint">{n ? n + " shots (🎬 row in the timeline: click one to set it up)." : "A shot frames characters (wide, close-up, two-shot…), moves the camera and cuts or dissolves to the next."}</div>
    </>
  );
}
export function CaptionPanel({ L }: { L: CaptionLayer }) {
  const s = usePanelStore();
  const up = (fn: (x: CaptionLayer) => void) => s.updateLayer(L.id, (l) => fn(l as CaptionLayer));
  const st = (patch: Partial<CaptionStyle>) => up((x) => { x.style = { ...x.style, ...patch }; });
  const S = L.style, fps = s.project.fps;
  const cur = L.cues.find((c) => s.time >= c.t0 && s.time < c.t1);
  return (
    <>
      <h4>{L.name} <small>captions</small></h4>
      <div className="prop"><span className="lbl">Style</span><select className="cap-preset" value={S.preset} onChange={(e) => { const pr = e.target.value as CaptionStyle["preset"]; up((x) => { x.style = { ...newCaptionStyle(pr), speaker: x.style.speaker }; }); }}>
        {Object.keys(CAPTION_PRESETS).map((k) => <option key={k} value={k}>{({ subtitle: "Subtitles", karaoke: "Karaoke (word lights up)", pop: "One big word", bold: "Bold shorts" } as Record<string, string>)[k]}</option>)}
      </select></div>
      <Num label="Size" value={S.size} min={12} max={200} step={1} onChange={(v) => st({ size: v })} />
      <Num label="Height on screen" value={S.y} min={0.05} max={0.95} step={0.01} onChange={(v) => st({ y: v })} />
      {S.preset !== "subtitle" && <Num label="Words at once" value={S.maxWords} min={1} max={12} step={1} onChange={(v) => st({ maxWords: v })} />}
      <Color label="Text" value={S.color} onChange={(v) => st({ color: v })} />
      <Color label="Highlight" value={S.highlight} onChange={(v) => st({ highlight: v })} />
      <Color label="Outline" value={S.outline} onChange={(v) => st({ outline: v })} />
      <Num label="Outline width" value={S.outlineWidth} min={0} max={30} step={1} onChange={(v) => st({ outlineWidth: v })} />
      <Check label="Box behind the text" value={!!S.box} onChange={(v) => st({ box: v ? "rgba(0,0,0,0.55)" : "" })} />
      <Check label="CAPITALS" value={S.upper} onChange={(v) => st({ upper: v })} />
      <Check label="Speaker name" value={S.speaker} onChange={(v) => st({ speaker: v })} />
      <div className="prop"><span className="lbl">Font</span><select value={S.font} onChange={(e) => st({ font: e.target.value })}>
        {["Arial Black, Segoe UI Black, Arial, sans-serif", "Segoe UI, Arial, sans-serif", "Impact, Arial Black, sans-serif", "Comic Sans MS, Comic Neue, cursive", "Georgia, serif", "Courier New, monospace"].map((f) => <option key={f} value={f}>{f.split(",")[0]}</option>)}
      </select></div>
      <h5>Lines ({L.cues.length})</h5>
      <div className="cue-list">{L.cues.map((c) => (
        <div key={c.id} className={"cue" + (cur === c ? " on" : "")}>
          <button className="mini" title="Go there" onClick={() => s.setTime(c.t0 + 0.001)}>f {Math.round(c.t0 * fps)}</button>
          <input value={c.text} onChange={(e) => up((x) => { const q = x.cues.find((k) => k.id === c.id)!; q.text = e.target.value; const ws = e.target.value.split(/\s+/).filter(Boolean); if (q.words && q.words.length !== ws.length) q.words = undefined; else if (q.words) q.words = q.words.map((w, i) => ({ ...w, w: ws[i] })); })} />
          <button className="mini" title="Remove" onClick={() => s.deleteClip("cue:" + L.id + ":" + c.id)}>×</button>
        </div>))}</div>
      {cur?.words && <><h5>Words of this line (start, s)</h5><div className="word-times">{cur.words.map((w, i) => (
        <label key={i}>{w.w}<input type="number" step={1 / fps} value={Math.round(w.t0 * 1000) / 1000} onChange={(e) => up((x) => { const q = x.cues.find((k) => k.id === cur.id)!; const ws = q.words!.slice(); ws[i] = { ...ws[i], t0: Number(e.target.value) }; if (i > 0) ws[i - 1] = { ...ws[i - 1], t1: Number(e.target.value) }; q.words = ws; })} /></label>))}</div></>}
      <div className="presets"><button onClick={() => up((x) => { const t = s.time; x.cues = [...x.cues, { id: "cue" + Date.now().toString(36), t0: t, t1: t + 2, text: "New line" }].sort((a, b) => a.t0 - b.t0); })}>+ Line at playhead</button></div>
    </>
  );
}
