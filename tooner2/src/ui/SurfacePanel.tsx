// Surface lighting panels (round 9a / 9b): the scene switch + its key / ambient light (Look & Light), an object's surface (profile,
// depth, edge, rim, rim group, shine), how a light lights surfaces (blend, rim only, rim group, normals), and "light shape" buttons
// (any shape as an additive light or a multiply shadow, like the article's freeform / sprite lights and negative lights).
import type { Id, Light, LightSurf, Scene, ShapeNode } from "../core/types";
import { PROFILES, SURF_DEF, autoSurf, surfaceOf, type SurfSpec, type SurfaceScene } from "../core/surface";
import { setExtra } from "../core/masks";
import { updateNodes } from "../core/doc";
import { useApp } from "./store";
import { dayShadowAt, setDayKey, type DayKey } from "../core/dayshadow";
import { geomToPaths, toD } from "../core/paths";
import { clock } from "../core/sun";

const S = () => useApp.getState();
function Range({ label, k, value, min, max, step = 0.01, on }: { label: string; k: string; value: number; min: number; max: number; step?: number; on: (v: number) => void }) {
  return <label className="prop slider" data-k={k}><span>{label}</span><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => on(+e.target.value)} /><code>{Math.round(value * 100) / 100}</code></label>;
}
const setSurfScene = (p: Partial<SurfaceScene>, label: string) => { const sc = S().doc.scene; S().setScene({ ...sc, surface: { ...(sc.surface ?? {}), ...p } }, "Surface lighting: " + label, "surfscene:" + label); };

// Look & Light: the scene's surface lighting
export function SurfaceScenePanel() {
  const sc = useApp((s) => s.doc.scene), F = surfaceOf(sc);
  return <div className="surface-scene">
    <p className="dim">Every shape gets a surface map made from its outline (no painting): the side facing a light gets brighter, the far side darker, edges facing a light catch a rim. Pick each object's look in its Surface section.</p>
    <label className="prop chk"><input type="checkbox" className="surf-on" checked={F.on} onChange={(e) => setSurfScene({ on: e.target.checked }, e.target.checked ? "on" : "off")} /><span>Surface lighting (normal maps)</span></label>
    {F.on ? <>
      <Range k="surfElev" label="Key light height (°)" value={F.elev} min={5} max={85} step={1} on={(v) => setSurfScene({ elev: v }, "key height")} />
      <Range k="surfShade" label="Shade on the far side" value={F.shade} min={0} max={0.95} on={(v) => setSurfScene({ shade: v }, "shade")} />
      <Range k="surfRim" label="Rim from the key light" value={F.rim} min={0} max={2} on={(v) => setSurfScene({ rim: v }, "rim")} />
      <label className="prop"><span>Ambient tint</span><input type="color" className="surf-amb" value={F.ambient} onChange={(e) => setSurfScene({ ambient: e.target.value }, "ambient colour")} /></label>
      <Range k="surfAmb" label="Ambient amount" value={F.ambientAmt} min={0} max={1} on={(v) => setSurfScene({ ambientAmt: v }, "ambient")} />
      <label className="prop chk"><input type="checkbox" className="surf-auto" checked={F.auto} onChange={(e) => setSurfScene({ auto: e.target.checked }, "auto")} /><span>Generators get a surface by kind (trees round, rocks bevel, buildings flat…)</span></label>
      <p className="dim">The key light is the Sun &amp; time sun, else the key light, else top-left. Lights (Lights section) light surfaces too: their Surface settings pick add / negative light and rim lights.</p>
    </> : null}
  </div>;
}

// an object's / group's surface
const surfOf = (sc: Scene, id: Id) => (sc.nodes[id]?.extra as { surf?: SurfSpec } | undefined)?.surf ?? null;
export function SurfaceEditor({ ids }: { ids: Id[] }) {
  const sc = useApp((s) => s.doc.scene), F = surfaceOf(sc), n0 = sc.nodes[ids[0]], own = surfOf(sc, ids[0]);
  const auto = n0?.kind === "group" && n0.gen ? autoSurf(n0.gen.asset) : null, cur: SurfSpec = own ?? auto ?? SURF_DEF;
  const set = (p: Partial<SurfSpec> | null, label: string) => S().setScene(setExtra(S().doc.scene, ids, { surf: p === null ? undefined : { ...(surfOf(S().doc.scene, ids[0]) ?? cur), off: undefined, ...p } }), "Surface: " + label, "surf:" + label);
  return <div className="surface-editor">
    <h5>🌓 Surface</h5>
    {!F.on ? <p className="dim surf-off-note">Surface lighting is off for this scene. <button className="mini surf-turn-on" onClick={() => { setSurfScene({ on: true }, "on"); if (!own && !auto) set({}, "on"); }}>Turn it on</button></p> : null}
    <div className="row seg surf-mode">
      <button data-v="none" className={own?.off || (!own && !auto) ? "on" : ""} title="Flat: no surface map" onClick={() => set({ off: true }, "off")}>Flat</button>
      {auto ? <button data-v="auto" className={!own ? "on" : ""} title="By its kind (generator)" onClick={() => set(null, "auto")}>Auto</button> : null}
      <button data-v="own" className={own && !own.off ? "on" : ""} onClick={() => set({}, "own")}>Own</button>
    </div>
    {own && !own.off ? <>
      <div className="row seg surf-profile">{PROFILES.map((q) => <button key={q.v} data-v={q.v} className={cur.profile === q.v ? "on" : ""} onClick={() => set({ profile: q.v, edge: q.edge }, q.label)}>{q.label}</button>)}</div>
      <Range k="surfDepth" label="Depth" value={cur.depth} min={0} max={2} on={(v) => set({ depth: v }, "depth")} />
      {cur.profile !== "cone" ? <Range k="surfEdge" label="Edge width" value={cur.edge} min={0.03} max={1} on={(v) => set({ edge: v }, "edge")} /> : null}
      <Range k="surfRimO" label="Rim" value={cur.rim} min={0} max={2} on={(v) => set({ rim: v }, "rim")} />
      <div className="prop"><span>Rim lights</span><div className="seg surf-rimgroup">{([["prop", "Prop"], ["char", "Character"]] as const).map(([v, l]) => <button key={v} data-v={v} className={cur.rimGroup === v ? "on" : ""} title={v === "char" ? "Rim lights set to Characters light its edges" : "Rim lights set to Props light its edges"} onClick={() => set({ rimGroup: v }, l)}>{l}</button>)}</div></div>
      <Range k="surfShine" label="Shine" value={cur.shine} min={0} max={1} on={(v) => set({ shine: v }, "shine")} />
    </> : null}
    {!own && auto ? <p className="dim">Auto: {auto.profile}, depth {auto.depth}. Choose Own to change it.</p> : null}
    {ids.some((id) => sc.nodes[id]?.kind === "shape") ? <LightShapeButtons ids={ids} /> : null}
  </div>;
}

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
  const su = L.surf ?? {}, on = useApp((s) => surfaceOf(s.doc.scene).on);
  return <div className="light-surf">
    <h5>Surfaces</h5>
    {!on ? <p className="dim">Surface lighting is off for this scene (Surface lighting section).</p> : null}
    <div className="prop"><span>Blend</span><div className="seg lsurf-blend">{([["add", "Add (light)"], ["multiply", "Multiply (shadow)"], ["subtract", "Subtract"]] as const).map(([v, l]) => <button key={v} data-v={v} className={(su.blend ?? "add") === v ? "on" : ""} title={v === "multiply" ? "A negative light: darkens toward its colour (black = shadow)" : v === "subtract" ? "Takes light away" : "Adds light"} onClick={() => set({ blend: v })}>{l}</button>)}</div></div>
    <label className="prop chk"><input type="checkbox" className="lsurf-rimonly" checked={!!su.rimOnly} onChange={(e) => set({ rimOnly: e.target.checked })} /><span>Rim light only (lights just the edges facing it)</span></label>
    <Range k="lsurfRim" label="Rim strength" value={su.rim ?? 0.6} min={0} max={3} on={(v) => set({ rim: v })} />
    <div className="prop"><span>Rims of</span><div className="seg lsurf-group">{([["all", "All"], ["char", "Characters"], ["prop", "Props"]] as const).map(([v, l]) => <button key={v} data-v={v} className={(su.rimGroup ?? "all") === v ? "on" : ""} onClick={() => set({ rimGroup: v })}>{l}</button>)}</div></div>
    <label className="prop chk"><input type="checkbox" className="lsurf-normals" checked={su.normals !== false} onChange={(e) => set({ normals: e.target.checked })} /><span>Use the surface maps (off = flat light)</span></label>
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
