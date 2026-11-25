// Look & Light: light setups (premade from the reference images + my saved setups) and the lights editor
// (sun / point / spot, colour, intensity, radius, direction, rim, halo, light linking, auto lights from lamps / fires, depth sort).
import { useState } from "react";
import type { Light } from "../core/types";
import { LIGHT_SETUPS, applySetup, deleteMySetup, mySetups, newLight, saveMySetup, type LightSetup } from "../gen/lightsets";
import { useApp } from "../ui/store";

const S = () => useApp.getState();
function Range({ label, k, value, min, max, step = 0.01, on }: { label: string; k: string; value: number; min: number; max: number; step?: number; on: (v: number) => void }) {
  return <label className="prop slider" data-k={k}><span>{label}</span><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => on(+e.target.value)} /><code>{Math.round(value * 100) / 100}</code></label>;
}
const swatch = (q: LightSetup) => q.pal ? `linear-gradient(180deg, ${q.pal.sky.join(",")})` : `radial-gradient(circle at 30% 20%, ${q.lights.find((l) => l.type !== "sun")?.color ?? "#fff"}, ${q.bg} 70%)`;

export function LightSetups() {
  const [recolour, setRecolour] = useState(true), [mine, setMine] = useState<LightSetup[]>(() => mySetups()), [name, setName] = useState("");
  const apply = (q: LightSetup) => { const s = S(); s.setScene(applySetup(s.doc.scene, q, recolour), "Light setup: " + q.label); useApp.setState({ lightSel: null }); };
  return (
    <>
      <h4>Light setups</h4>
      <p className="dim">Whole lighting moods read from the reference images: sky colours, key light and rim, glowing lights, lamp light, finish.</p>
      <label className="prop chk"><input type="checkbox" className="setup-recolour" checked={recolour} onChange={(e) => setRecolour(e.target.checked)} /><span>Recolour the scene (sky, mountains, plants, buildings)</span></label>
      <div className="grid2 setups">{LIGHT_SETUPS.map((q) => <button key={q.id} data-setup={q.id} title={q.note} className="setup-card" onClick={() => apply(q)}><i style={{ background: swatch(q) }} />{q.label}</button>)}</div>
      {mine.length ? <><h5>My setups</h5><div className="my-setups">{mine.map((q) => <div key={q.id} className="row2"><button data-mysetup={q.label} className="setup-card" onClick={() => apply(q)}><i style={{ background: swatch(q) }} />{q.label}</button><button className="del-setup" title="Delete this setup" onClick={() => setMine(deleteMySetup(q.id))}>✕</button></div>)}</div></> : null}
      <div className="row2"><input className="setup-name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="save-setup" onClick={() => { setMine(saveMySetup(S().doc.scene, name.trim() || "My setup " + (mine.length + 1))); setName(""); S().say("Saved the lights + look as a setup"); }}>Save as my setup</button></div>
    </>
  );
}

export function LightsEditor() {
  const scene = useApp((s) => s.doc.scene), sel = useApp((s) => s.lightSel), selection = useApp((s) => s.selection);
  const lights = scene.lights ?? [], L = lights.find((q) => q.id === sel) ?? null;
  const setLights = (f: (ls: Light[]) => Light[], label: string, key?: string) => { const s = S(), sc = s.doc.scene; s.setScene({ ...sc, lights: f(sc.lights ?? []) }, label, key); };
  const upd = (id: string, patch: Partial<Light>, field: string) => setLights((ls) => ls.map((q) => (q.id === id ? { ...q, ...patch } : q)), "Light: " + field, "light:" + id + ":" + field);
  const add = (t: Light["type"]) => { const sc = S().doc.scene; if (t === "sun" && (sc.lights ?? []).some((q) => q.type === "sun")) { S().say("A scene has one key light (sun); edit the one there"); return; } const n = { ...newLight(t, sc.frame.w, sc.frame.h), name: t === "sun" ? "Key light" : (t === "spot" ? "Spot " : "Point light ") + ((sc.lights ?? []).length + 1) }; setLights((ls) => [...ls, n], "Add light"); useApp.setState({ lightSel: n.id }); };
  const flag = (k: "autoLights" | "depthSort", v: boolean, label: string) => { const s = S(); s.setScene({ ...s.doc.scene, [k]: v }, label); };
  return (
    <>
      <h4>Lights</h4>
      <p className="dim">Light tool (L): click the canvas to add a point light, drag handles to move / resize / aim, Alt+click deletes. Up to 8 lights light the scene at once.</p>
      <div className="row3 add-lights">{(["sun", "point", "spot"] as const).map((t) => <button key={t} className="add-light" data-type={t} onClick={() => add(t)}>+ {t === "sun" ? "Sun / key" : t === "point" ? "Point" : "Spot"}</button>)}</div>
      <div className="light-list">{lights.map((q) => <div key={q.id} className={"light-row" + (q.id === sel ? " on" : "")} data-light={q.id} onClick={() => useApp.setState({ lightSel: q.id })}>
        <input type="checkbox" checked={q.on} title="On / off" onClick={(e) => e.stopPropagation()} onChange={(e) => upd(q.id, { on: e.target.checked }, "on")} />
        <i style={{ background: q.color }} /><span>{q.name}</span><em className="dim">{q.type}{q.link !== "all" ? " · " + q.link : ""}</em></div>)}
        {!lights.length ? <p className="dim">No lights yet: pick a setup above or add one.</p> : null}</div>
      {L ? <div className="light-edit" data-edit={L.id}>
        <label className="prop"><span>Name</span><input className="light-name" value={L.name} onChange={(e) => upd(L.id, { name: e.target.value }, "name")} /></label>
        <label className="prop"><span>Colour</span><input type="color" className="light-color" value={L.color} onChange={(e) => upd(L.id, { color: e.target.value }, "color")} /></label>
        <Range k="lightI" label="Intensity" value={L.intensity} min={0} max={3} on={(v) => upd(L.id, { intensity: v }, "intensity")} />
        {L.type !== "sun" ? <Range k="lightR" label="Radius" value={L.radius} min={20} max={2400} step={5} on={(v) => upd(L.id, { radius: v }, "radius")} /> : null}
        {L.type !== "point" ? <Range k="lightA" label={L.type === "sun" ? "Comes from (°)" : "Aim (°)"} value={L.angle} min={-180} max={180} step={1} on={(v) => upd(L.id, { angle: v }, "angle")} /> : null}
        {L.type === "spot" ? <Range k="lightS" label="Cone angle" value={L.spread} min={3} max={90} step={1} on={(v) => upd(L.id, { spread: v }, "spread")} /> : null}
        {L.type === "sun" ? <Range k="lightRim" label="Rim light" value={L.rim} min={0} max={1} on={(v) => upd(L.id, { rim: v }, "rim")} /> : <Range k="lightHalo" label="Halo (glow in the air)" value={L.halo} min={0} max={2} on={(v) => upd(L.id, { halo: v }, "halo")} />}
        <div className="prop"><span>Lights</span><div className="seg light-link">{(["all", "only", "except"] as const).map((m) => <button key={m} data-v={m} className={L.link === m ? "on" : ""} title={m === "all" ? "Every object" : m === "only" ? "Only the selected objects (select them in the scene, then click)" : "Every object except the selected ones"}
          onClick={() => { if (m !== "all" && !selection.length) { S().say("Select the objects first, then choose Only / Except"); return; } upd(L.id, { link: m, ids: m === "all" ? [] : [...selection] }, "link"); }}>{m === "all" ? "All" : m === "only" ? "Only sel." : "All except sel."}</button>)}</div></div>
        {L.link !== "all" ? <p className="dim link-note">{L.link === "only" ? "Lights only" : "Skips"} {L.ids.length} selected object{L.ids.length === 1 ? "" : "s"}.</p> : null}
        <button className="del-light" onClick={() => { setLights((ls) => ls.filter((q) => q.id !== L.id), "Delete light"); useApp.setState({ lightSel: null }); }}>Delete light</button>
      </div> : null}
      <label className="prop chk"><input type="checkbox" className="auto-lights" checked={scene.autoLights !== false} onChange={(e) => flag("autoLights", e.target.checked, "Auto lights")} /><span>Lamps and fires light their surroundings</span></label>
      <label className="prop chk"><input type="checkbox" className="depth-sort" checked={scene.depthSort !== false} onChange={(e) => flag("depthSort", e.target.checked, "Depth sort")} /><span>Depth sort: nearer items (lower on screen) draw in front, across generators</span></label>
    </>
  );
}
