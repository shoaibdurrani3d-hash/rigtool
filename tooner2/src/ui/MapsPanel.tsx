// Object maps (round 9d) panels: an object's Maps section (shape / group / generator / imported drawing), the scene's map lighting
// (Look & Light: key light shade + tint + rim, maps by kind on every object) and the map view (Colour / Normal / Mask).
import { useState } from "react";
import type { Id, Scene } from "../core/types";
import { MAP_DEF, MAP_LIGHT_DEF, autoMaps, mapLightOf, type MapLight, type MapSpec } from "../core/objmaps";
import { setExtra } from "../core/masks";
import { useApp } from "./store";
import { renderer } from "./Viewport";
import { textureFromFile, withTexture } from "./textures";
import { openPainter } from "./MapPainter";

const S = () => useApp.getState();
function Range({ label, k, value, min, max, step = 0.01, on, title }: { label: string; k: string; value: number; min: number; max: number; step?: number; on: (v: number) => void; title?: string }) {
  return <label className="prop slider" data-k={k} title={title}><span>{label}</span><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => on(+e.target.value)} /><code>{Math.round(value * 1000) / 1000}</code></label>;
}
// the map view (shared by all objects): lit colour, the normal maps, the masks
export function MapView() {
  const [v, setV] = useState(renderer?.mapView ?? 0);
  const pick = (n: number) => { if (renderer) { renderer.mapView = n; renderer.onDirty(); } setV(n); };
  return <div className="prop"><span>View</span><div className="seg maps-view">{(["Colour", "Normal", "Mask"] as const).map((l, i) => <button key={l} data-v={i} className={v === i ? "on" : ""} onClick={() => pick(i)}>{l}</button>)}</div></div>;
}

const rawOf = (sc: Scene, id: Id) => (sc.nodes[id]?.extra as { maps?: Partial<MapSpec> } | undefined)?.maps;
export function MapsEditor({ ids }: { ids: Id[] }) {
  const sc = useApp((s) => s.doc.scene), n0 = sc.nodes[ids[0]], raw = rawOf(sc, ids[0]);
  if (!n0) return null;
  const auto = sc.mapLight?.auto && n0.kind === "group" && n0.gen ? autoMaps(n0.gen.asset) : null;
  const on = raw ? raw.on !== false : !!auto, cur: MapSpec = { ...MAP_DEF, ...(auto ?? {}), ...(raw ?? {}) };
  const set = (p: Partial<MapSpec> | null, label: string) => {
    const s0 = S().doc.scene;
    S().setScene(setExtra(s0, ids, { maps: p === null ? undefined : { ...(rawOf(s0, ids[0]) ?? (auto ? { ...auto } : {})), on: true, ...p } }), "Maps: " + label, "maps:" + label);
  };
  const pic = async (f: File | undefined, which: "normalTex" | "maskTex") => {
    if (!f) return;
    try { const t = await textureFromFile(f); S().setScene(setExtra(withTexture(S().doc.scene, t), ids, { maps: { ...(rawOf(S().doc.scene, ids[0]) ?? {}), on: true, [which]: t.id } }), which === "normalTex" ? "Import normal map" : "Import mask map"); }
    catch (e) { S().say("Could not read the picture: " + (e as Error).message); }
  };
  const nTex = cur.normalTex ? sc.textures?.[cur.normalTex] : undefined, mTex = cur.maskTex ? sc.textures?.[cur.maskTex] : undefined;
  return <div className="maps-editor">
    <h5>🌗 Maps (light reads the form)</h5>
    <label className="prop chk" title="One normal map (the object's form) + one mask (rim strip) for the whole object: lights shade the side away from them and put a rim on the edges facing them">
      <input type="checkbox" className="maps-on" checked={on} onChange={(e) => set(e.target.checked ? {} : { on: false }, e.target.checked ? "on" : "off")} /><span>Object maps{auto && !raw ? " (auto by kind)" : ""}</span></label>
    {on ? <>
      <MapView />
      <div className="row"><button className="mini maps-paint-n" title="Paint which way parts face: brush, pen, gradient, dome" onClick={() => openPainter(ids[0], "normal")}>🖌 Draw normal map</button><button className="mini maps-paint-m" title="Paint where lights put a rim / highlight" onClick={() => openPainter(ids[0], "light")}>🖌 Draw light map</button></div>
      <Range k="mapDepth" label="Form depth" value={cur.depth} min={0} max={2} on={(v) => set({ depth: v }, "form depth")} title="How round the object reads (0 = flat)" />
      <Range k="mapDetail" label="Part detail" value={cur.detail} min={0} max={1} on={(v) => set({ detail: v }, "part detail")} title="Grooves where colour parts meet (planks, bands, leaf clumps)" />
      <Range k="mapSharp" label="Soft ↔ Sharp" value={cur.sharp} min={0} max={1} on={(v) => set({ sharp: v }, "sharpness")} title="0 = soft painted shading, 1 = sharp toon edge between light and shadow" />
      <Range k="mapRimW" label="Rim width" value={cur.rimW} min={0.004} max={0.08} step={0.001} on={(v) => set({ rimW: v }, "rim width")} title="The rim strip along the outline (part of the object's size)" />
      <Range k="mapRim" label="Rim strength" value={cur.rim} min={0} max={2} on={(v) => set({ rim: v }, "rim strength")} />
      <label className="prop chk" title="Faces painted lighter lean toward the artist's light, darker ones away: the shadows follow the art's own facets. Off = only the outline's form"><input type="checkbox" className="maps-painted" checked={cur.painted !== false} onChange={(e) => set({ painted: e.target.checked }, "read painted light")} /><span>Read form from the painted light / dark</span></label>
      <Range k="mapInner" label="Inner rims" value={cur.inner} min={0} max={1} on={(v) => set({ inner: v }, "inner rims")} title="Thin rims along the seams inside the object" />
      <div className="prop"><span>Normal map</span><div className="row">
        <label className="mini-btn"><input type="file" accept="image/*" hidden className="maps-normal-file" onChange={(e) => { void pic(e.target.files?.[0], "normalTex"); e.target.value = ""; }} />{nTex ? "✓ " + nTex.name : "Import PNG…"}</label>
        {nTex ? <button className="mini maps-normal-clear" onClick={() => set({ normalTex: undefined }, "auto normal map")}>Auto</button> : <span className="dim">auto</span>}
      </div></div>
      {nTex ? <label className="prop chk"><input type="checkbox" className="maps-flipg" checked={!!cur.flipG} onChange={(e) => set({ flipG: e.target.checked }, "flip green")} /><span>Flip green (DirectX map)</span></label> : null}
      <div className="prop"><span>Mask map</span><div className="row">
        <label className="mini-btn"><input type="file" accept="image/*" hidden className="maps-mask-file" onChange={(e) => { void pic(e.target.files?.[0], "maskTex"); e.target.value = ""; }} />{mTex ? "✓ " + mTex.name : "Import PNG…"}</label>
        {mTex ? <button className="mini maps-mask-clear" onClick={() => set({ maskTex: undefined }, "auto mask")}>Auto</button> : <span className="dim">auto</span>}
      </div></div>
      <p className="dim">Imported maps stretch over the object's box. Mask: red = rim, green = inner rims.</p>
      {raw && auto ? <button className="mini maps-auto" onClick={() => set(null, "auto by kind")}>Back to auto by kind</button> : null}
    </> : null}
  </div>;
}

// Look & Light: the scene's map lighting
const setML = (p: Partial<MapLight>, label: string) => { const sc = S().doc.scene; S().setScene({ ...sc, mapLight: { ...(sc.mapLight ?? {}), ...p } }, "Map lighting: " + label, "maplight:" + label); };
export function MapLightPanel() {
  const sc = useApp((s) => s.doc.scene), M = mapLightOf(sc);
  return <div className="map-light">
    <p className="dim">Objects with Maps are lit per pixel like Unity 2D: the key light (Sun &amp; time sun / moon, a sun light, else top-left) shades the side away from it, every lamp lights the side facing it and paints a rim in its colour. Night is the global light: lamps add on top.</p>
    <label className="prop chk"><input type="checkbox" className="maplight-auto" checked={!!M.auto} onChange={(e) => setML({ auto: e.target.checked }, e.target.checked ? "auto on" : "auto off")} /><span>Maps on every object by its kind (trees, rocks, buildings, props, your library art)</span></label>
    <MapView />
    <Range k="mlShade" label="Shade (side away from the key)" value={M.shade} min={0} max={0.95} on={(v) => setML({ shade: v }, "shade")} />
    <label className="prop"><span>Shadow tint</span><input type="color" className="maplight-tint" value={M.tint} onChange={(e) => setML({ tint: e.target.value }, "shadow tint")} /></label>
    <Range k="mlRim" label="Rim from the key light" value={M.rim} min={0} max={2} on={(v) => setML({ rim: v }, "key rim")} />
    <Range k="mlElev" label="Key light height (°)" value={M.elev} min={5} max={85} step={1} on={(v) => setML({ elev: v }, "key height")} />
    <button className="mini maplight-reset" onClick={() => { const sc0 = S().doc.scene; S().setScene({ ...sc0, mapLight: { ...MAP_LIGHT_DEF, auto: sc0.mapLight?.auto } }, "Map lighting: reset"); }}>Reset</button>
  </div>;
}
