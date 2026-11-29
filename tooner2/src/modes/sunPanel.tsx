// Sun & time panel (Look & Light): one clock for the whole scene - time of day (keyable), warmth (colour temperature shift), clouds,
// strength, horizon, which way the sun travels, sky colour on / off, shadows follow the sun on / off, and a timelapse button that keys the
// time from one hour to another over the timeline.
import { useState } from "react";
import { SUNK, newAnim } from "../core/anim";
import { SUN_PROPS, clock, defaultSun, skyAt, sunState, type SunTime } from "../core/sun";
import { KeyBtn } from "../ui/Panels";
import { useApp } from "../ui/store";

const S = () => useApp.getState();
const hex = (c: [number, number, number]) => "#" + c.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
export function SunPanel() {
  const scene = useApp((s) => s.doc.scene), sun = scene.sun, [from, setFrom] = useState(6), [to, setTo] = useState(18);
  const set = (p: Partial<SunTime>, label: string) => { const sc = S().doc.scene; S().setScene({ ...sc, sun: { ...(sc.sun ?? defaultSun()), ...p } }, "Sun: " + label, "sun:" + label); };
  if (!sun) return <div className="sun-panel"><h4>☀ Sun &amp; time of day</h4>
    <p className="dim">One clock for the whole scene: the sun's place, its colour temperature, sky colour, light, colour grade and every cast shadow follow the time. Key the time for a timelapse.</p>
    <button className="sun-on primary" onClick={() => set({}, "on")}>☀ Use Sun &amp; time</button></div>;
  const st = sunState(sun, scene.frame.w, scene.frame.h), strip = Array.from({ length: 25 }, (_, h) => hex(skyAt(h))).join(",");
  const timelapse = () => {
    let sc = S().doc.scene; const A = sc.anim ?? newAnim(), tr = { ...A.tracks };
    tr[SUNK] = { ...(tr[SUNK] ?? {}), time: [{ f: 0, v: from, i: "linear", o: "linear" }, { f: A.frames, v: to, i: "linear", o: "linear" }] };
    sc = { ...sc, anim: { ...A, tracks: tr }, sun: { ...(sc.sun ?? defaultSun()), on: true } };
    S().setScene(sc, `Timelapse ${clock(from)} -> ${clock(to)}`, null, true); S().setFrame(S().frame);
    if (!S().timeline) useApp.setState({ timeline: true });
  };
  return <div className="sun-panel">
    <h4>☀ Sun &amp; time of day</h4>
    <label className="prop chk"><input type="checkbox" className="sun-enable" checked={sun.on} onChange={(e) => set({ on: e.target.checked }, "on / off")} /><span>On (drives the whole scene)</span></label>
    <div className="sun-strip" style={{ background: `linear-gradient(90deg, ${strip})` }} title="Sky colour through the day"><span className="sun-mark" style={{ left: `${(sun.time / 24) * 100}%` }} /></div>
    {SUN_PROPS.map((p) => <label key={p.id} className="prop slider" data-k={"sun-" + p.id}><span>{p.label}</span><KeyBtn id={SUNK} p={p.id} />
      <input type="range" className={"sun-" + p.id} min={p.min} max={p.max} step={p.step} value={Number(sun[p.id])} onChange={(e) => set({ [p.id]: +e.target.value } as Partial<SunTime>, p.id)} />
      <code>{p.id === "time" ? clock(sun.time) : Math.round(Number(sun[p.id]) * 100) / 100}</code></label>)}
    <p className="dim sun-info">{st.moon ? "🌙 Night (moonlight)" : st.elev < 0.2 ? "🌅 Low sun" : "☀ Day"} · {Math.round(st.K)} K <span className="sun-swatch" style={{ background: st.color }} /> · light {Math.round(st.level * 100)}%</p>
    <label className="prop slider" data-k="sun-horizon"><span>Horizon</span><input type="range" className="sun-horizon" min={0.2} max={0.95} step={0.01} value={sun.horizon} onChange={(e) => set({ horizon: +e.target.value }, "horizon")} /><code>{Math.round(sun.horizon * 100)}%</code></label>
    <label className="prop"><span>Sun travels</span><select className="sun-dir" value={sun.dir} onChange={(e) => set({ dir: +e.target.value === -1 ? -1 : 1 }, "direction")}><option value={1}>left → right</option><option value={-1}>right → left</option></select></label>
    <label className="prop chk"><input type="checkbox" className="sun-sky" checked={sun.sky} onChange={(e) => set({ sky: e.target.checked }, "sky colour")} /><span>Sky colour follows the time</span></label>
    <label className="prop chk"><input type="checkbox" className="sun-shadows" checked={sun.shadows} onChange={(e) => set({ shadows: e.target.checked }, "shadows")} /><span>Cast shadows follow the sun</span></label>
    <div className="sun-lapse">
      <b>Timelapse</b>
      <label>from <input type="number" className="sun-from" min={0} max={24} step={0.5} value={from} onChange={(e) => setFrom(+e.target.value)} /> h</label>
      <label>to <input type="number" className="sun-to" min={0} max={48} step={0.5} value={to} onChange={(e) => setTo(+e.target.value)} /> h</label>
      <button className="sun-lapse-go" title="Key the time from 'from' at the first frame to 'to' at the last frame of the timeline" onClick={timelapse}>Animate over the timeline</button>
    </div>
  </div>;
}
