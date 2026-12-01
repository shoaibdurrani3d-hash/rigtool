// Light panels kept from round 9: "light shape" buttons (any shape as an additive light or a multiply shadow), a light's Blend,
// day-shaped shadows and the generator blob toggle (9c). The 9a outline-surface panels were removed (object maps replace them).
import type { Id, Light, LightSurf, ShapeNode } from "../core/types";
import { setExtra } from "../core/masks";
import { updateNodes } from "../core/doc";
import { useApp } from "./store";
import { dayShadowAt, setDayKey, type DayKey } from "../core/dayshadow";
import { geomToPaths, toD } from "../core/paths";
import { clock } from "../core/sun";

const S = () => useApp.getState();
// make the selected shapes a light shape (adds light, soft edge) or a shadow shape (multiplies, darkens): drawn lights / negative lights
export function LightShapeButtons({ ids }: { ids: Id[] }) {
  const make = (kind: "light" | "shadow") => {
    const sc = S().doc.scene, shapes = ids.filter((id) => sc.nodes[id]?.kind === "shape");
    if (!shapes.length) return;
    S().setScene(updateNodes(sc, shapes, (n) => {
      const sn = n as ShapeNode, base = sn.name.replace(/ (light|shadow) shape$/, "");
      return { ...sn, name: base + (kind === "light" ? " light shape" : " shadow shape"), blend: kind === "light" ? "add" : "multiply", blur: Math.max(sn.blur ?? 0, 24), stroke: null,
        fill: { type: "solid", color: kind === "light" ? "#ffd27a" : "#3a3550" }, opacity: kind === "light" ? 0.7 : 0.8 } as ShapeNode;
    }), kind === "light" ? "Make light shape" : "Make shadow shape");
  };
  return <div className="row light-shape-btns">
    <button className="make-light-shape" title="This shape becomes light: added on top, soft edge (a drawn light: window light, god rays, a lava glow)" onClick={() => make("light")}>✦ Light shape</button>
    <button className="make-shadow-shape" title="This shape becomes a negative light: it darkens what is under it, soft edge (painted building / tree shadows)" onClick={() => make("shadow")}>◐ Shadow shape</button>
  </div>;
}

// a light's surface settings
export function LightSurfEditor({ L, set }: { L: Light; set: (p: Partial<LightSurf>) => void }) {
  const su = L.surf ?? {};
  return <div className="light-surf">
    <div className="prop"><span>Blend</span><div className="seg lsurf-blend">{([["add", "Add (light)"], ["multiply", "Multiply (shadow)"], ["subtract", "Subtract"]] as const).map(([v, l]) => <button key={v} data-v={v} className={(su.blend ?? "add") === v ? "on" : ""} title={v === "multiply" ? "A negative light: darkens toward its colour (black = shadow)" : v === "subtract" ? "Takes light away" : "Adds light"} onClick={() => set({ blend: v })}>{l}</button>)}</div></div>
    <h5>On objects with Maps</h5>
    <label className="prop slider" data-k="lsurfRim"><span>Rim light</span><input type="range" min={0} max={3} step={0.01} value={su.rim ?? 1} onChange={(e) => set({ rim: +e.target.value })} /><code>{Math.round((su.rim ?? 1) * 100) / 100}</code></label>
    <label className="prop chk"><input type="checkbox" className="lsurf-rimonly" checked={!!su.rimOnly} onChange={(e) => set({ rimOnly: e.target.checked })} /><span>Rim light only (just the edges facing it)</span></label>
    <label className="prop slider" data-k="lsurfH" title="How high the light is above the art (Unity: Distance). Low = light from the side: strong form; high = from above: soft"><span>Height above the art</span><input type="range" min={20} max={1500} step={10} value={su.height ?? L.shadow?.height ?? 400} onChange={(e) => set({ height: +e.target.value })} /><code>{Math.round(su.height ?? L.shadow?.height ?? 400)}</code></label>
  </div>;
}

// day-shaped shadow (9c): a shape keeps its outline for several hours; with Sun & time on, the shape morphs between them as the time
// changes (draw the noon shadow, keep it, move the time to evening, reshape it with the same points (A), keep it again...)
export function DayShapeEditor({ ids }: { ids: Id[] }) {
  const sc = useApp((s) => s.doc.scene), n = sc.nodes[ids[0]], keys = ((n?.extra as { day?: DayKey[] } | undefined)?.day ?? []), sun = sc.sun?.on ? sc.sun : null;
  if (!n || n.kind !== "shape" || ids.length !== 1) return null;
  const keep = () => {
    const s0 = S().doc.scene, q = s0.nodes[ids[0]] as ShapeNode, t = s0.sun?.time ?? 12;
    const geom = q.geom.type === "path" ? q.geom : { type: "path" as const, d: toD(geomToPaths(q.geom)) };
    const next = updateNodes(s0, [q.id], (x) => ({ ...(x as ShapeNode), geom, extra: { ...(x.extra ?? {}), day: setDayKey(keys, t, geom.d) } }) as ShapeNode);
    S().setScene(next, `Day shape at ${clock(t)}`);
  };
  const drop = (t: number) => { const s0 = S().doc.scene; S().setScene(setExtra(s0, ids, { day: keys.filter((k) => k.t !== t).length ? keys.filter((k) => k.t !== t) : undefined }), "Remove day shape"); };
  const go = (t: number) => { const s0 = S().doc.scene; if (s0.sun) S().setScene({ ...s0, sun: { ...s0.sun, time: t } }, "Sun time", "suntime"); };
  return <div className="day-shapes">
    <h5>☀ Day shapes</h5>
    {!sun ? <p className="dim">Turn on Sun &amp; time (Look &amp; Light) to shape this shadow through the day.</p> : <>
      <p className="dim">Keep this outline for the sun's time ({clock(sun.time)}); move the time, reshape it with the same points (A = edit points), keep again. Between kept times it morphs; at night it fades.</p>
      <div className="row"><button className="day-edit" disabled={keys.length < 2} title="Start reshaping from the outline you see now (the morph at this time)" onClick={() => { const s0 = S().doc.scene, q = s0.nodes[ids[0]] as ShapeNode, d = dayShadowAt(keys, s0.sun?.time ?? 12); if (d && q.geom.type === "path") S().setScene(updateNodes(s0, [q.id], (x) => ({ ...(x as ShapeNode), geom: { type: "path", d } }) as ShapeNode), "Reshape at this time"); }}>✎ Edit at this time</button>
        <button className="day-keep" onClick={keep}>◆ Keep this outline for {clock(sun.time)}</button></div>
      {keys.length ? <div className="day-keys">{keys.map((k) => <span key={k.t} className="chip day-key" data-t={k.t}><button className="mini" title="Go to this time" onClick={() => go(k.t)}>{clock(k.t)}</button><button title="Remove" onClick={() => drop(k.t)}>×</button></span>)}</div> : null}
      {keys.length === 1 ? <p className="dim">Keep at least one more time to make it move.</p> : null}
    </>}
  </div>;
}
// a generator: blob shadows under each item (on / off)
export function GenBlobToggle({ id }: { id: Id }) {
  const sc = useApp((s) => s.doc.scene), c = (sc.nodes[id]?.extra as { cast?: { on?: boolean; style?: string } } | undefined)?.cast, on = !!c && c.on !== false && c.style === "blob";
  return <label className="prop chk"><input type="checkbox" className="gen-blob" checked={on} onChange={(e) => S().setScene(setExtra(S().doc.scene, [id], { cast: e.target.checked ? { on: true, style: "blob", lights: true, sun: true, opacity: 0.4 } : undefined }), e.target.checked ? "Blob shadows" : "No blob shadows")} /><span>Blob shadows under each item (turn with the sun / lamps)</span></label>;
}
