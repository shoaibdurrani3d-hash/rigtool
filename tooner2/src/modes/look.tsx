// Look & Light mode: moods, cartoon render presets, style kits, depth haze, fog, bloom, light rays, grain, vignette, colour grade, palette tools.
import { useState } from "react";
import { HARMONIES, KITS, MOODS, RENDER_PRESETS, applyKit, applyPatch, extractPalette, harmony, lookFromMood, swapPalette } from "../core/looks";
import type { Look } from "../core/types";
import { gradientTool } from "../ui/tools";
import { useApp } from "../ui/store";
import type { ModeModule } from "./registry";
import { LightSetups, LightsEditor } from "./lights";
import { lightTool } from "../ui/lightTool";
import { SunPanel } from "./sunPanel";

function Slider({ label, value, min, max, step = 0.01, on, k }: { label: string; value: number; min: number; max: number; step?: number; on: (v: number) => void; k: string }) {
  return <label className="prop slider" data-k={k}><span>{label}</span><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => on(+e.target.value)} /><code>{Math.round(value * 100) / 100}</code></label>;
}
function Panel() {
  const scene = useApp((s) => s.doc.scene), setScene = useApp((s) => s.setScene), L = scene.look;
  const [base, setBase] = useState("#4a7bc0"), [scheme, setScheme] = useState<(typeof HARMONIES)[number]>("analogous");
  const set = (k: string, patch: Partial<Look> | ((l: Look) => Look)) => { const s = useApp.getState(), cur = s.doc.scene.look; s.setScene({ ...s.doc.scene, look: typeof patch === "function" ? patch(cur) : { ...cur, ...patch } }, "Look: " + k, "look:" + k); };
  const sub = <K extends keyof Look>(key: K, field: string, v: unknown) => set(key + "." + field, (l) => ({ ...l, [key]: { ...(l[key] as object), [field]: v } }));
  const palette = (p: string[], label: string) => { const s = useApp.getState(); s.setScene({ ...s.doc.scene, palette: p }, label); if (p[0]) useApp.setState({ fillColor: p[Math.min(p.length - 1, 3)] }); };
  return (
    <>
      <SunPanel />
      <LightSetups />
      <LightsEditor />
      <h4>Moods</h4>
      <div className="grid2">{MOODS.map((m) => <button key={m.id} data-mood={m.id} style={{ background: `linear-gradient(90deg, ${m.palette.slice(0, 4).join(",")})` }} onClick={() => { const s = useApp.getState(); s.setScene({ ...s.doc.scene, look: lookFromMood(m, s.doc.scene.look.kit), frame: { ...s.doc.scene.frame, bg: m.bg }, palette: [...m.palette] }, "Mood: " + m.label); }}>{m.label}</button>)}</div>
      <h4>Cartoon render</h4>
      <div className="grid2">{RENDER_PRESETS.map((p) => <button key={p.id} data-preset={p.id} onClick={() => set("preset " + p.id, (l) => applyPatch(l, p.look))}>{p.label}</button>)}</div>
      <label className="prop"><span>Style kit</span><select className="kit-sel" value={L.kit} onChange={(e) => { const s = useApp.getState(); s.setScene(applyKit(s.doc.scene, e.target.value), "Style kit: " + e.target.value); }}>{KITS.map((k) => <option key={k.id} value={k.id} title={k.note}>{k.label}</option>)}</select></label>
      <p className="dim kit-note">{KITS.find((k) => k.id === L.kit)?.note} - applied to the whole scene (outlines, corners, grain).</p>
      <h5>Depth haze</h5>
      <label className="prop"><span>Colour</span><input type="color" value={L.haze.color} onChange={(e) => sub("haze", "color", e.target.value)} /></label>
      <Slider k="haze" label="Strength" value={L.haze.strength} min={0} max={1} on={(v) => sub("haze", "strength", v)} />
      <h5>Fog (ground mist)</h5>
      <label className="prop"><span>Colour</span><input type="color" value={L.fog.color} onChange={(e) => sub("fog", "color", e.target.value)} /></label>
      <Slider k="fog" label="Density" value={L.fog.density} min={0} max={1} on={(v) => sub("fog", "density", v)} />
      <Slider k="fogTop" label="Starts at" value={L.fog.top} min={0} max={1} on={(v) => sub("fog", "top", v)} />
      <h5>Bloom / glow</h5>
      <Slider k="bloom" label="Strength" value={L.bloom.strength} min={0} max={2} on={(v) => sub("bloom", "strength", v)} />
      <Slider k="bloomTh" label="Threshold" value={L.bloom.threshold} min={0.2} max={1} on={(v) => sub("bloom", "threshold", v)} />
      <Slider k="bloomR" label="Radius" value={L.bloom.radius} min={4} max={120} step={1} on={(v) => sub("bloom", "radius", v)} />
      <h5>Light rays</h5>
      <Slider k="rays" label="Strength" value={L.rays.strength} min={0} max={2} on={(v) => sub("rays", "strength", v)} />
      <Slider k="raysX" label="Light X" value={L.rays.x} min={0} max={1} on={(v) => sub("rays", "x", v)} />
      <Slider k="raysY" label="Light Y" value={L.rays.y} min={0} max={1} on={(v) => sub("rays", "y", v)} />
      <Slider k="raysL" label="Length" value={L.rays.length} min={0.05} max={1} on={(v) => sub("rays", "length", v)} />
      <label className="prop"><span>Colour</span><input type="color" value={L.rays.color} onChange={(e) => sub("rays", "color", e.target.value)} /></label>
      <h5>Finish</h5>
      <Slider k="grain" label="Grain" value={L.grain.amount} min={0} max={1} on={(v) => sub("grain", "amount", v)} />
      <Slider k="grainSize" label="Grain size" value={L.grain.size} min={0.5} max={8} on={(v) => sub("grain", "size", v)} />
      <Slider k="vignette" label="Vignette" value={L.vignette} min={0} max={1} on={(v) => set("vignette", { vignette: v })} />
      <Slider k="exposure" label="Exposure" value={L.grade.exposure} min={-1.5} max={1.5} on={(v) => sub("grade", "exposure", v)} />
      <Slider k="contrast" label="Contrast" value={L.grade.contrast} min={-0.5} max={0.5} on={(v) => sub("grade", "contrast", v)} />
      <Slider k="saturation" label="Saturation" value={L.grade.saturation} min={-1} max={1} on={(v) => sub("grade", "saturation", v)} />
      <label className="prop"><span>Tint</span><input type="color" value={L.grade.tint} onChange={(e) => sub("grade", "tint", e.target.value)} /></label>
      <Slider k="tint" label="Tint amount" value={L.grade.tintAmount} min={0} max={1} on={(v) => sub("grade", "tintAmount", v)} />
      <h4>Palette</h4>
      <div className="swatches pal">{scene.palette.map((c, i) => <button key={c + i} className="sw" style={{ background: c }} title={c} onClick={() => useApp.setState({ fillColor: c })} />)}</div>
      <div className="row2"><input type="color" value={base} onChange={(e) => setBase(e.target.value)} title="Base colour" />
        <select className="harmony-sel" value={scheme} onChange={(e) => setScheme(e.target.value as typeof scheme)}>{HARMONIES.map((h) => <option key={h}>{h}</option>)}</select>
        <button className="make-harmony" onClick={() => palette(harmony(base, scheme), "Palette: " + scheme)}>Make</button></div>
      <button className="extract" onClick={() => palette(extractPalette(scene, 8), "Palette from the scene")}>Extract palette from the scene</button>
      <button className="swap" onClick={() => setScene(swapPalette(scene, scene.palette), "Apply palette to the scene")}>Apply palette to the scene (swap colours)</button>
    </>
  );
}

const mode: ModeModule = {
  id: "look",
  tools: [
    { id: "select", label: "Select", key: "V", hint: "Select and move shapes" },
    { id: "gradient", label: "Gradient", key: "G", hint: "Edit the selected shape's gradient on the canvas", handler: gradientTool },
    { id: "light", label: "Light", key: "L", hint: "Click to add a point light, drag handles to move / resize / aim, Alt+click deletes", handler: lightTool },
  ],
  Panel,
};
export default mode;
