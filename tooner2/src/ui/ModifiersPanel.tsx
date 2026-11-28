// Modifiers tab (A3): the scene's modifier stack. Add a modifier (it starts with the selected objects in its affect list), switch it on / off,
// rename, reorder, delete; edit its affect list (add / set from the selection, select them, remove one) and its settings - every number has a
// keyframe button (◇ / ◆), so a modifier can grow, calm down or change speed over time.
import type { Id, Scene } from "../core/types";
import { DEFORM, MOD_TYPES, PHYS, STROKE, STYLE, modMeta, newMod, type ModType, type Modifier } from "../core/mods";
import { MODK, newAnim } from "../core/anim";
import { bakePhysics } from "../core/physics";
import { cage } from "./cageTool";
import { useApp } from "./store";
import { KeyBtn } from "./Panels";

const S = () => useApp.getState();
const setMods = (sc: Scene, mods: Modifier[], label: string) => S().setScene({ ...sc, mods }, label);
const edit = (id: string, f: (m: Modifier) => Modifier, label: string, key?: string) => { const sc = S().doc.scene; S().setScene({ ...sc, mods: (sc.mods ?? []).map((m) => (m.id === id ? f(m) : m)) }, label, key); };
const tops = (sc: Scene, ids: Id[]) => [...new Set(ids.map((id) => { const n = sc.nodes[id]; if (n?.kind === "shape" && n.gi !== undefined && n.parent) return n.parent; return id; }))].filter((id) => sc.nodes[id]);      // a generated part -> its whole generator

export function ModifiersPanel() {
  const scene = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), mods = scene.mods ?? [];
  const add = (type: ModType) => {
    const sc = S().doc.scene, m = newMod(type, tops(sc, S().selection)), F = sc.frame;
    if (type === "collide") m.p.floor = F.h; if (type === "buoyancy") m.p.surface = Math.round(F.h * 0.65); if (type === "attract" || type === "vortex") { m.p.cx = F.w / 2; m.p.cy = F.h / 2; }      // start where it makes sense in this frame
    const next = { ...sc, mods: [...(sc.mods ?? []), m], ...(PHYS.includes(type) && !sc.anim ? { anim: newAnim() } : {}) };
    S().setScene(next, "Add modifier: " + m.name);
    if (PHYS.includes(type) && !S().timeline) useApp.setState({ timeline: true });      // physics plays on the timeline
  };
  return <div className="t2-mods">
    <h4>Modifiers <span className="dim">({mods.length})</span></h4>
    <label className="prop"><span>Add</span><select className="mod-add" value="" onChange={(e) => { if (e.target.value) add(e.target.value as ModType); }}>
      <option value="">+ add a modifier…</option>
      <optgroup label="Motion">{MOD_TYPES.filter((t) => !PHYS.includes(t.type) && !DEFORM.includes(t.type) && !STROKE.includes(t.type) && !STYLE.includes(t.type)).map((t) => <option key={t.type} value={t.type}>{t.icon} {t.label}</option>)}</optgroup>
      <optgroup label="Deform">{MOD_TYPES.filter((t) => DEFORM.includes(t.type) && !STROKE.includes(t.type)).map((t) => <option key={t.type} value={t.type}>{t.icon} {t.label}</option>)}</optgroup>
      <optgroup label="Stroke & copies">{MOD_TYPES.filter((t) => STROKE.includes(t.type)).map((t) => <option key={t.type} value={t.type}>{t.icon} {t.label}</option>)}</optgroup>
      <optgroup label="Time & style">{MOD_TYPES.filter((t) => STYLE.includes(t.type)).map((t) => <option key={t.type} value={t.type}>{t.icon} {t.label}</option>)}</optgroup>
      <optgroup label="Physics & forces">{MOD_TYPES.filter((t) => PHYS.includes(t.type)).map((t) => <option key={t.type} value={t.type}>{t.icon} {t.label}</option>)}</optgroup></select></label>
    {mods.some((m) => PHYS.includes(m.type) && m.on) ? <div className="row phys-bar"><span className="dim">Physics plays on the timeline (cached)</span><button className="phys-bake" title="Write the simulation as position / rotation keys and switch the physics modifiers off (Undo brings them back)" onClick={() => { const sc = S().doc.scene; S().setScene(bakePhysics(sc, 1), "Bake physics to keys"); S().setFrame(S().frame); }}>Bake to keys</button></div> : null}
    {!mods.length ? <p className="dim always">Select objects, then add a modifier: it moves only the objects in its list (Wiggle, Wave, Orbit, Path follow, Stagger, Flicker, Blink, Wind). Play with K or the timeline.</p> : null}
    {mods.map((m, i) => <ModCard key={m.id} m={m} i={i} n={mods.length} scene={scene} sel={sel} />)}
  </div>;
}
function ModCard({ m, i, n, scene, sel }: { m: Modifier; i: number; n: number; scene: Scene; sel: Id[] }) {
  const meta = modMeta(m.type), hit = m.targets.some((id) => sel.includes(id));
  const move = (d: number) => { const sc = S().doc.scene, list = [...(sc.mods ?? [])], j = i + d; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; setMods(sc, list, "Move modifier"); };
  const shapes = Object.values(scene.nodes).filter((q) => q.kind === "shape" && q.gi === undefined);
  return <div className={"modcard" + (m.on ? "" : " off") + (hit ? " hit" : "")} data-mod={m.id} data-modtype={m.type}>
    <div className="mod-head">
      <input type="checkbox" className="mod-on" title="On / off" checked={m.on} onChange={(e) => edit(m.id, (q) => ({ ...q, on: e.target.checked }), "Modifier on / off")} />
      <span className="ic">{meta.icon}</span>
      <input className="mod-name" value={m.name} onChange={(e) => edit(m.id, (q) => ({ ...q, name: e.target.value }), "Rename modifier", "modname:" + m.id)} />
      <button className="mini" title="Up" disabled={i === 0} onClick={() => move(-1)}>▲</button><button className="mini" title="Down" disabled={i === n - 1} onClick={() => move(1)}>▼</button>
      <button className="mini mod-del" title="Delete the modifier" onClick={() => { const sc = S().doc.scene; setMods(sc, (sc.mods ?? []).filter((q) => q.id !== m.id), "Delete modifier"); }}>🗑</button>
    </div>
    <p className="dim">{meta.note}</p>
    {m.type === "lattice" ? <div className="row"><button className="mod-cage" title="Drag the cage points on the canvas" onClick={() => { cage.mod = m.id; if (!m.targets.length) { S().say("Put an object in its list first (+ Add selected)"); return; } useApp.setState({ tool: "cage" }); }}>▦ Edit cage on canvas</button><button className="mod-cage-reset" onClick={() => edit(m.id, (q) => ({ ...q, p: { ...q.p, pts: "" } }), "Reset cage")}>Reset</button></div> : null}
    <div className="mod-aff">
      <span className="dim">Affects:</span>
      {m.targets.length ? m.targets.map((id) => <span key={id} className="chip">{scene.nodes[id]?.name ?? "(gone)"}<button title="Remove from the list" onClick={() => edit(m.id, (q) => ({ ...q, targets: q.targets.filter((t) => t !== id) }), "Modifier: remove object")}>×</button></span>) : <span className="dim mod-whole">{m.type === "posterize" || m.type === "pixelate" || m.type === "chroma" ? "Affects: the whole scene" : "nothing yet"}</span>}
    </div>
    <div className="row mod-aff-btns">
      <button className="mod-addsel" disabled={!sel.length} onClick={() => edit(m.id, (q) => ({ ...q, targets: [...new Set([...q.targets, ...tops(S().doc.scene, S().selection)])] }), "Modifier: add the selection")}>+ Add selected</button>
      <button className="mod-setsel" disabled={!sel.length} onClick={() => edit(m.id, (q) => ({ ...q, targets: tops(S().doc.scene, S().selection) }), "Modifier: set to the selection")}>Set to selected</button>
      <button className="mod-selthem" disabled={!m.targets.length} onClick={() => S().select(m.targets.filter((id) => S().doc.scene.nodes[id]))}>Select them</button>
    </div>
    {meta.params.map((pp) => {
      const v = m.p[pp.k];
      if (pp.options) return <label key={pp.k} className="prop"><span>{pp.label}</span><select data-mp={pp.k} value={String(v)} onChange={(e) => edit(m.id, (q) => ({ ...q, p: { ...q.p, [pp.k]: isNaN(+e.target.value) ? e.target.value : +e.target.value } }), pp.label)}>{pp.options.map(([o, l]) => <option key={o} value={o}>{l}</option>)}</select></label>;
      if (pp.bool) return <label key={pp.k} className="prop chk"><input type="checkbox" data-mp={pp.k} checked={!!v} onChange={(e) => edit(m.id, (q) => ({ ...q, p: { ...q.p, [pp.k]: e.target.checked } }), pp.label)} /><span>{pp.label}</span></label>;
      if (pp.node) return <label key={pp.k} className="prop"><span>{pp.label}</span><select data-mp={pp.k} value={String(v || "")} onChange={(e) => edit(m.id, (q) => ({ ...q, p: { ...q.p, [pp.k]: e.target.value } }), "Path")}><option value="">(pick a shape)</option>{shapes.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select>
        <button className="mini" title="Use the selected shape as the path" disabled={sel.length !== 1} onClick={() => { const id = S().selection[0]; edit(m.id, (q) => ({ ...q, p: { ...q.p, [pp.k]: id }, targets: q.targets.filter((t) => t !== id) }), "Path = selection"); }}>⇐ sel</button></label>;
      const x = typeof v === "number" ? v : +v || 0;
      if (pp.center) return <label key={pp.k} className="prop"><span>{pp.label}</span><KeyBtn id={MODK + m.id} p={"p." + pp.k} /><input type="number" data-mp={pp.k} value={Math.round(x)} onChange={(e) => edit(m.id, (q) => ({ ...q, p: { ...q.p, [pp.k]: +e.target.value || 0 } }), pp.label, "mp:" + m.id + pp.k)} />
        <button className="mini mod-center" title="Put the centre on the selected object" disabled={!sel.length} onClick={() => { const sc = S().doc.scene, n = sc.nodes[S().selection[0]]; if (!n) return; edit(m.id, (q) => ({ ...q, p: { ...q.p, cx: Math.round(n.t.x), cy: Math.round(n.t.y) } }), "Centre = selection"); }}>⇐ sel</button></label>;
      return <label key={pp.k} className="prop slider"><span>{pp.label}</span><KeyBtn id={MODK + m.id} p={"p." + pp.k} />
        <input type="range" data-mp={pp.k} min={pp.min ?? 0} max={pp.max ?? 100} step={pp.step ?? 1} value={x} onChange={(e) => edit(m.id, (q) => ({ ...q, p: { ...q.p, [pp.k]: +e.target.value, ...(q.type === "lattice" && (pp.k === "nx" || pp.k === "ny") && +e.target.value !== x ? { pts: "" } : {}) } }), m.name + ": " + pp.label, "mp:" + m.id + pp.k)} /><code>{Math.round(x * 100) / 100}</code></label>;
    })}
  </div>;
}
