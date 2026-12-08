// Look & Light: light setups (premade from the reference images + my saved setups) and the lights editor
// (sun / point / spot, colour, intensity, radius, direction, rim, halo, light linking, auto lights from lamps / fires, depth sort).
import { useState } from "react";
import type { Light } from "../core/types";
import { LIGHT_SETUPS, SETUP_GROUPS, applySetup, newLight, setupFromScene, type LightSetup } from "../gen/lightsets";
import { savePreset, usePresetList } from "../ui/presetStore";
import { PresetActions, UserCreatedHead } from "../ui/presetUI";
import { useApp } from "../ui/store";
import { KeyBtn } from "../ui/Panels";
import { LightOccEditor, LightSurfEditor } from "../ui/SurfacePanel";
import { LITK } from "../core/anim";
import { shadowOfLight, type LightShadow } from "../core/shading";

const S = () => useApp.getState();
// kp = the light setting this slider keys (◇ / ◆ button: animate it on the timeline)
function Range({ label, k, value, min, max, step = 0.01, on, kp }: { label: string; k: string; value: number; min: number; max: number; step?: number; on: (v: number) => void; kp?: { id: string; p: string } }) {
  return <label className="prop slider" data-k={k}><span>{label}</span>{kp ? <KeyBtn id={kp.id} p={kp.p} /> : null}<input type="range" min={min} max={max} step={step} value={value} onChange={(e) => on(+e.target.value)} /><code>{Math.round(value * 100) / 100}</code></label>;
}
const swatch = (q: LightSetup) => q.pal ? `linear-gradient(180deg, ${q.pal.sky.join(",")})` : `radial-gradient(circle at 30% 20%, ${q.lights.find((l) => l.type !== "sun")?.color ?? "#fff"}, ${q.bg} 70%)`;

export function LightSetups() {
  const [grp, setGrp] = useState<string>("scene"), [recolour, setRecolour] = useState(true), presets = usePresetList<LightSetup>("light"), mine = presets.map((p) => ({ ...p.data, label: p.name, custom: true })), [name, setName] = useState("");
  const apply = (q: LightSetup) => { const s = S(); s.setScene(applySetup(s.doc.scene, q, recolour), "Light setup: " + q.label); useApp.setState({ lightSel: null }); };
  return (
    <>
      <p className="dim">Whole lighting moods read from the reference images: sky colours, key light and rim, glowing lights, lamp light, finish.</p>
      <label className="prop chk"><input type="checkbox" className="setup-recolour" checked={recolour} onChange={(e) => setRecolour(e.target.checked)} /><span>Recolour the scene (sky, mountains, plants, buildings)</span></label>
      {SETUP_GROUPS.map((g) => { const list = LIGHT_SETUPS.filter((q) => (q.group ?? "scene") === g.id); const open = grp === g.id;
        return <div key={g.id} className="setup-group" data-group={g.id}>
          <button className={"setup-group-h" + (open ? " on" : "")} onClick={() => setGrp(open ? "" : g.id)}>{open ? "▾" : "▸"} {g.label} <em className="dim">{list.length}</em></button>
          {open ? <div className="grid2 setups">{list.map((q) => <button key={q.id} data-setup={q.id} title={q.note} className="setup-card" onClick={() => apply(q)}><i style={{ background: swatch(q) }} />{q.label}</button>)}</div> : null}
        </div>; })}
      <UserCreatedHead kind="light" count={presets.length} />
      {presets.length ? <div className="my-setups">{presets.map((p, k) => <div key={p.id} className="row2 uc-row"><button data-mysetup={p.name} className="setup-card" onClick={() => apply(mine[k])}><i style={{ background: swatch(mine[k]) }} />{p.name}</button><PresetActions p={p} /></div>)}</div> : <p className="dim uc-empty">Save the scene's lights + look below (or import a setup): it shows here.</p>}
      <div className="row2"><input className="setup-name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="save-setup" onClick={() => { const nm = name.trim() || "My setup " + (presets.length + 1); void savePreset("light", nm, setupFromScene(S().doc.scene, nm)).then(() => S().say(`"${nm}" saved (User Created; a JSON file - ⬇ exports a copy)`)).catch((e) => S().say(String(e))); setName(""); }}>Save preset</button></div>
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
      <p className="dim">Light tool (L): click the canvas to add a point light, drag handles to move / resize / aim, Alt+click deletes. Up to 8 lights light the scene at once.</p>
      <div className="row3 add-lights">{(["sun", "point", "spot", "area"] as const).map((t) => <button key={t} className="add-light" data-type={t} onClick={() => add(t)}>+ {t === "sun" ? "Sun / key" : t === "point" ? "Point" : t === "spot" ? "Spot" : "Area"}</button>)}</div>
      <div className="light-list">{lights.map((q) => <div key={q.id} className={"light-row" + (q.id === sel ? " on" : "")} data-light={q.id} onClick={() => useApp.setState({ lightSel: q.id })}>
        <input type="checkbox" checked={q.on} title="On / off" onClick={(e) => e.stopPropagation()} onChange={(e) => upd(q.id, { on: e.target.checked }, "on")} />
        <i style={{ background: q.color }} /><span>{q.name}</span><em className="dim">{q.type}{q.link !== "all" ? " · " + q.link : ""}</em></div>)}
        {!lights.length ? <p className="dim">No lights yet: pick a setup above or add one.</p> : null}</div>
      {L ? <div className="light-edit" data-edit={L.id}>
        <h5>Basics</h5>
        <label className="prop"><span>Name</span><input className="light-name" value={L.name} onChange={(e) => upd(L.id, { name: e.target.value }, "name")} /></label>
        <label className="prop chk"><input type="checkbox" className="light-usek" checked={!!L.kelvin} onChange={(e) => upd(L.id, { kelvin: e.target.checked ? 4500 : null }, "temperature")} /><span>Colour from temperature</span></label>
        {L.kelvin ? <Range kp={{ id: LITK + L.id, p: "kelvin" }} k="lightK" label="Temperature (K)" value={L.kelvin} min={1500} max={12000} step={50} on={(v) => upd(L.id, { kelvin: v }, "kelvin")} /> : <label className="prop"><span>Colour</span><KeyBtn id={LITK + L.id} p="color" /><input type="color" className="light-color" value={L.color} onChange={(e) => upd(L.id, { color: e.target.value }, "color")} /></label>}
        {L.type !== "sun" ? <div className="row2 light-xy">{(["x", "y"] as const).map((a) => <label key={a} className="prop"><span>{a.toUpperCase()}</span><KeyBtn id={LITK + L.id} p={a} /><input type="number" className={"light-" + a} value={Math.round(L[a])} onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) upd(L.id, { [a]: v }, a); }} /></label>)}</div> : null}
        <Range kp={{ id: LITK + L.id, p: "intensity" }} k="lightI" label="Intensity" value={L.intensity} min={0} max={3} on={(v) => upd(L.id, { intensity: v }, "intensity")} />
        {L.type !== "sun" ? <>
          <h5>Range &amp; falloff</h5>
          <Range kp={{ id: LITK + L.id, p: "radius" }} k="lightR" label={L.type === "area" ? "Reach beyond the area" : "Range (radius)"} value={L.radius} min={20} max={4000} step={5} on={(v) => upd(L.id, { radius: v }, "radius")} />
          <Range kp={{ id: LITK + L.id, p: "near" }} k="lightNear" label="Full strength up to (near)" value={L.near ?? 0} min={0} max={0.95} on={(v) => upd(L.id, { near: v }, "near")} />
          <label className="prop"><span>Falloff</span><select className="light-falloff" value={L.falloff ?? "smooth"} onChange={(e) => upd(L.id, { falloff: e.target.value as Light["falloff"] }, "falloff")}>
            <option value="smooth">Smooth (quadratic)</option><option value="linear">Linear</option><option value="inverse">Inverse square (real)</option><option value="constant">Constant (hard edge)</option></select></label>
          {L.type !== "area" ? <Range kp={{ id: LITK + L.id, p: "aspect" }} k="lightAspect" label="Shape (round ↔ oval)" value={L.aspect ?? 1} min={0.2} max={5} on={(v) => upd(L.id, { aspect: v }, "aspect")} /> : null}
          <Range kp={{ id: LITK + L.id, p: "rot" }} k="lightRot" label="Rotation (°)" value={L.rot ?? 0} min={-180} max={180} step={1} on={(v) => upd(L.id, { rot: v }, "rotation")} />
        </> : null}
        {L.type === "area" ? <>
          <h5>Area</h5>
          <Range kp={{ id: LITK + L.id, p: "w" }} k="lightW" label="Width" value={L.w ?? 400} min={5} max={4000} step={5} on={(v) => upd(L.id, { w: v }, "width")} />
          <Range kp={{ id: LITK + L.id, p: "h" }} k="lightH" label="Height" value={L.h ?? 200} min={5} max={4000} step={5} on={(v) => upd(L.id, { h: v }, "height")} />
        </> : null}
        {L.type === "spot" || L.type === "sun" ? <>
          <h5>{L.type === "sun" ? "Direction" : "Spot cone"}</h5>
          <Range kp={{ id: LITK + L.id, p: "angle" }} k="lightA" label={L.type === "sun" ? "Comes from (°)" : "Aim (°)"} value={L.angle} min={-180} max={180} step={1} on={(v) => upd(L.id, { angle: v }, "angle")} />
          {L.type === "spot" ? <><Range kp={{ id: LITK + L.id, p: "spread" }} k="lightS" label="Cone (outer °)" value={L.spread} min={3} max={90} step={1} on={(v) => upd(L.id, { spread: v }, "spread")} />
            <Range kp={{ id: LITK + L.id, p: "inner" }} k="lightIn" label="Hotspot (inner °)" value={Math.min(L.inner ?? L.spread * 0.6, L.spread)} min={0} max={L.spread} step={1} on={(v) => upd(L.id, { inner: v }, "inner")} /></> : null}
        </> : null}
        <h5>{L.type === "sun" ? "Rim" : "Glow in the air"}</h5>
        {L.type === "sun" ? <Range kp={{ id: LITK + L.id, p: "rim" }} k="lightRim" label="Rim light" value={L.rim} min={0} max={1} on={(v) => upd(L.id, { rim: v }, "rim")} /> : <>
          <Range kp={{ id: LITK + L.id, p: "halo" }} k="lightHalo" label="Halo strength" value={L.halo} min={0} max={2} on={(v) => upd(L.id, { halo: v }, "halo")} />
          <Range kp={{ id: LITK + L.id, p: "haloSize" }} k="lightHaloS" label="Halo size" value={L.haloSize ?? 1} min={0.2} max={4} on={(v) => upd(L.id, { haloSize: v }, "halo size")} /></>}
        {L.type !== "sun" ? <LightOccEditor L={L} set={(p) => upd(L.id, { occ: { ...(L.occ ?? {}), ...p } }, "real shadows")} /> : null}
        {L.type !== "sun" ? <LightShadows L={L} set={(p) => upd(L.id, { shadow: { ...(L.shadow ?? {}), ...p } }, "shadows")} /> : null}
        {L.type !== "sun" ? <LightSurfEditor L={L} set={(p) => upd(L.id, { surf: { ...(L.surf ?? {}), ...p } }, "surfaces")} /> : null}
        <h5>Linking</h5>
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

// the shadows this light throws + the inner shade it gives (round 8a): objects with Cast shadow / Inner shade use these unless they tick
// "own settings". One shadow per object; nearer the light = sharper and darker, further = softer, longer, fainter.
function LightShadows({ L, set }: { L: Light; set: (p: Partial<LightShadow>) => void }) {
  const sh = shadowOfLight(L), top = useApp((s) => s.doc.scene.shadowView === "top");
  return <div className="light-shadows">
    <h5>Shadows</h5>
    <label className="prop chk"><input type="checkbox" className="lsh-on" checked={sh.on} onChange={(e) => set({ on: e.target.checked })} /><span>Throws shadows and shade</span></label>
    {sh.on ? <>
      <div className="row seg lsh-kind">{(["soft", "sharp"] as const).map((k) => <button key={k} data-v={k} className={sh.kind === k ? "on" : ""} onClick={() => set({ kind: k })}>{k === "soft" ? "Soft" : "Sharp"}</button>)}</div>
      {sh.kind === "soft" ? <Range k="lshSoft" label="Softness" value={sh.soft} min={0} max={2} on={(v) => set({ soft: v })} /> : null}
      <Range k="lshOp" label="Shadow strength" value={sh.op} min={0} max={1} on={(v) => set({ op: v })} />
      <Range k="lshLen" label="Shadow length" value={sh.len} min={0.2} max={3} on={(v) => set({ len: v })} />
      {top ? <Range k="lshH" label="Light height (top view)" value={sh.height} min={20} max={3000} step={5} on={(v) => set({ height: v })} /> : null}
      <label className="prop"><span>Shadow colour</span><input type="color" className="lsh-color" value={sh.color} onChange={(e) => set({ color: e.target.value })} /></label>
      <Range k="lshShade" label="Inner shade size" value={sh.shade} min={0.02} max={1} on={(v) => set({ shade: v })} />
      <Range k="lshShadeOp" label="Inner shade strength" value={sh.shadeOp} min={0} max={1} on={(v) => set({ shadeOp: v })} />
      <label className="prop"><span>Inner shade colour</span><input type="color" className="lsh-shade-color" value={sh.shadeColor} onChange={(e) => set({ shadeColor: e.target.value })} /></label>
      <p className="dim">Near the light the shadow is sharp and dark; further away it gets softer, longer and fainter.</p>
    </> : null}
  </div>;
}
