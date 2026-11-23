// Phase 14E: Inspector parts for shape / vector layers: keyable placement (⏱ stopwatch + ◆), parallax depth,
// light on/off, the clicked path's own look (SVG layers) and shape keys (morph targets).
import { useState } from "react";
import { AppearanceEditor } from "./AppearanceEditor";
import { Num } from "./controls";
import { usePanelStore } from "./store";
import {
  isShapeAnim, lookOfPath, saveShapeKey, setShapeVal, shapeKeyProblem, shapeKeyTrack, shapeKeyWeight, shapeVal, toggleShapeAnim, toggleShapeKeyAt, type ShapeChannel
} from "../engine/vectorLayers";
import { evalKeys, setKey } from "../engine/keys";
import type { GroupLayer, ShapeLayer } from "../engine/types";
import { childrenOf, descendants, groupVal, isGroup, isGroupAnim, setGroupVal, toggleGroupAnim, type GroupChannel } from "../engine/groups";
import { canMerge, canSplit, canSplitShapes, flattenGroup, mergeLayers, splitLayer } from "../engine/vectorSplit";
import { makeGroup } from "../engine/groups";
import { useStore } from "./store";

// split / merge, also used by the Outliner's context menu
export function splitSelected(id: string, mode: "parts" | "shapes" = "parts") {
  const st = useStore.getState();
  let ids: string[] = [], gid: string | null = null;
  // 14M: the parts come out as the children of one group named after the layer (one undo step), so the object still moves as one
  st.commit((p) => { const name = p.layers.find((l) => l.id === id)?.name; ids = splitLayer(p, id, mode); if (ids.length > 1) gid = makeGroup(p, ids, name); }, mode === "shapes" ? "Split into shapes" : "Split into parts");
  if (ids.length) { st.select(ids[0]); useStore.setState({ multi: ids.slice(1) }); }
  void gid;
}
export function flattenSelected(gid: string) {
  const st = useStore.getState();
  let id: string | null = null;
  st.commit((p) => { id = flattenGroup(p, gid, st.time); }, "Flatten group");
  if (id) st.select(id);
}
export function mergeSelected() {
  const st = useStore.getState();
  let id: string | null = null;
  st.commit((p) => { id = mergeLayers(p, [st.selection || "", ...st.multi]); }, "Merge layers");
  if (id) st.select(id);
}

export function PartsBox({ L }: { L: ShapeLayer }) {
  const multi = useStore((s) => s.multi), project = useStore((s) => s.project);
  const split = canSplit(L), splitSh = canSplitShapes(L), merge = canMerge(project.layers, [L.id, ...multi]);
  if (!split && !splitSh && !merge) return null;
  return (
    <>
      <h5>Parts</h5>
      {split && <div className="prop"><button title="One layer per part (sub-group) of the imported SVG layer, at the same place and in the same order; keyframes are copied to each part." onClick={() => splitSelected(L.id)}>Split into parts ({L.groupNames?.length || new Set(L.pathGroup).size})</button></div>}
      {splitSh && <div className="prop"><button title="Ungroup SVG into parts: every shape (path) of this layer becomes its own layer inside one group named after it. Undo puts it back." onClick={() => splitSelected(L.id, "shapes")}>Ungroup SVG into shapes ({L.paths.length})</button></div>}
      {merge && <div className="prop"><button title="Shift+click other vector layers, then merge them into one layer (at the place of the lowest). Each becomes a part, so it can be split again." onClick={() => mergeSelected()}>Merge selected layers ({1 + multi.length})</button></div>}
    </>
  );
}

function useUpd(L: ShapeLayer) {
  const s = usePanelStore();
  return (fn: (l: ShapeLayer) => void) => s.updateLayer(L.id, (l) => fn(l as ShapeLayer));
}
function ChanNum({ L, k, label, min, max, step = 1 }: { L: ShapeLayer; k: ShapeChannel; label: string; min: number; max: number; step?: number }) {
  const s = usePanelStore(), upd = useUpd(L), t = s.time, on = isShapeAnim(L, k);
  return <Num label={label} value={shapeVal(L, k, t)} min={min} max={max} step={step} onChange={(v) => upd((l) => setShapeVal(l, k, t, v))}
    anim={{ on, atKey: on && !!L.tracks?.[k]?.some((q) => Math.abs(q.t - t) < 1e-3), toggle: () => upd((l) => toggleShapeAnim(l, k, t)), toggleKey: () => upd((l) => toggleShapeKeyAt(l, k, t)) }} />;
}

export function ShapeChannels({ L }: { L: ShapeLayer }) {
  const upd = useUpd(L), s = usePanelStore();
  const hasDepth = L.depth !== undefined || isShapeAnim(L, "depth");
  return (
    <>
      <ChanNum L={L} k="x" label="X" min={-1000} max={3000} />
      <ChanNum L={L} k="y" label="Y" min={-1000} max={2000} />
      <ChanNum L={L} k="z" label="Depth (Z)" min={-1500} max={4000} />
      <ChanNum L={L} k="rot" label="Rotation°" min={-180} max={180} />
      <ChanNum L={L} k="scale" label="Scale" min={0.05} max={10} step={0.01} />
      <ChanNum L={L} k="opacity" label="Opacity" min={0} max={1} step={0.01} />
      <div className="prop"><label title="Parallax: how much of the camera's pan / zoom this layer follows. 1 = like the ground, 0.1 = far sky, 1.3 = foreground. At the camera's rest framing it looks the same at any depth.">
        <input type="checkbox" checked={hasDepth} onChange={(e) => upd((l) => { if (e.target.checked) l.depth = l.depth ?? 1; else { delete l.depth; if (l.tracks) delete l.tracks.depth; } })} /> Parallax depth</label></div>
      {hasDepth && <ChanNum L={L} k="depth" label="Parallax depth" min={0.05} max={2} step={0.01} />}
      <div className="prop"><label title="Off = No light (emissive): drawn exactly as drawn, the scene's lights do not touch it (sky, moon, flames, window glows)."><input type="checkbox" checked={!L.unlit} onChange={(e) => upd((l) => { l.unlit = !e.target.checked; })} /> Lit by the scene's lights</label></div>
      {!L.unlit && <>
        <div className="prop"><span className="lbl" title="Object: cel shading, rim light and a cast ground shadow, point lights fall off by its distance. Backdrop: ambient tint only (sky, far hills, ground).">Light as</span>
          <select value={L.litAs || "auto"} onChange={(e) => upd((l) => { l.litAs = e.target.value as ShapeLayer["litAs"]; })}><option value="auto">Auto (by size / depth)</option><option value="object">Object (shaded + shadow)</option><option value="backdrop">Backdrop (tint only)</option></select></div>
        <div className="prop"><label title="One smooth shade across the whole shape (roof, walls, doors) instead of a thin band on its edge."><input type="checkbox" checked={L.lightOne !== false} onChange={(e) => upd((l) => { l.lightOne = e.target.checked; })} /> Light as one object</label></div>
        <div className="prop"><label title="A ground shadow away from the sun, like a character's."><input type="checkbox" checked={!L.noCast} onChange={(e) => upd((l) => { l.noCast = !e.target.checked; })} /> Casts a shadow</label></div>
      </>}
      {(L.tracks && Object.keys(L.tracks).length > 0) && <div className="hint">⏱ on = changes at the playhead ({s.time.toFixed(2)}s) set keyframes (◆ on the timeline).</div>}
    </>
  );
}

// the look of the clicked path (Direct Select: click a shape or one of its points)
export function LookEditor({ L }: { L: ShapeLayer }) {
  const s = usePanelStore(), upd = useUpd(L);
  const [pick, setPick] = useState(0);
  const looks = L.looks || [];
  const fromSel = s.nodeSel.length ? lookOfPath(L, Number(s.nodeSel[0].split(":")[0])) : -1;
  const cur = Math.max(0, Math.min(looks.length - 1, fromSel >= 0 ? fromSel : pick));
  const sw = (i: number) => { const f = looks[i]?.items.find((q) => q.kind === "fill" && q.on) || looks[i]?.items[0]; return f ? (f.paint.type === "solid" ? f.paint.color : f.paint.type + " gradient") : ""; };
  if (!looks.length) return null;
  return (
    <>
      <h5>Appearance of the clicked shape</h5>
      <div className="prop"><span className="lbl">Shape</span>
        <select value={cur} onChange={(e) => { const i = Number(e.target.value); setPick(i); const keys: string[] = []; L.paths.forEach((q, pi) => { if (lookOfPath(L, pi) === i) q.nodes.forEach((_, ni) => keys.push(pi + ":" + ni)); }); s.setNodeSel(keys); }}>
          {looks.map((a, i) => <option key={i} value={i}>{"Shape " + (i + 1) + " · " + a.items.map((q) => q.kind).join(" + ") + " " + sw(i)}</option>)}
        </select>
      </div>
      <div className="hint">Direct Select (A): click a shape to pick it, drag its points; Pen (P) adds points.</div>
      <AppearanceEditor items={looks[cur].items} active={s.activeItem} setActive={s.setActiveItem} onChange={(items) => upd((l) => { if (l.looks?.[cur]) l.looks[cur] = { ...l.looks[cur], items }; })} />
    </>
  );
}

export function ShapeKeysBox({ L }: { L: ShapeLayer }) {
  const s = usePanelStore(), upd = useUpd(L), t = s.time;
  const keys = L.shapeKeys || [];
  const wCtl = (id: string) => {
    const k = shapeKeyTrack(id), tr = L.tracks?.[k], on = (L.trackAnim?.[k] ?? false) || (tr?.length || 0) > 1;
    return {
      on, atKey: on && !!tr?.some((q) => Math.abs(q.t - t) < 1e-3),
      toggle: () => upd((l) => { const v = evalKeys(l.tracks?.[k], t, 0); l.tracks = { ...(l.tracks || {}), [k]: [{ t: on ? 0 : t, v }] }; l.trackAnim = { ...(l.trackAnim || {}), [k]: !on }; }),
      toggleKey: () => upd((l) => { const cur = l.tracks?.[k] || []; const at = cur.some((q) => Math.abs(q.t - t) < 1e-3); l.tracks = { ...(l.tracks || {}), [k]: at && cur.length > 1 ? cur.filter((q) => Math.abs(q.t - t) >= 1e-3) : setKey(cur, t, evalKeys(cur, t, 0)) }; l.trackAnim = { ...(l.trackAnim || {}), [k]: true }; })
    };
  };
  const setW = (id: string, v: number) => upd((l) => { const k = shapeKeyTrack(id), cur = l.tracks?.[k] || [], on = (l.trackAnim?.[k] ?? false) || cur.length > 1; l.tracks = { ...(l.tracks || {}), [k]: on ? setKey(cur, t, v) : [{ t: 0, v }] }; });
  return (
    <>
      <h5>Shape keys (morph)</h5>
      <div className="hint">Save the current points as a key, then change the points: the key's weight (0…1, keyable) morphs between them. Keys need the same paths and point counts as the drawing.</div>
      <div className="presets"><button onClick={() => upd((l) => { saveShapeKey(l); })}>Save shape key</button></div>
      {keys.map((k) => {
        const problem = shapeKeyProblem(L.paths, k);
        return (
          <div key={k.id} className="shape-key">
            <div className="prop"><span className="lbl">Name</span><input value={k.name} onChange={(e) => upd((l) => { const q = l.shapeKeys?.find((x) => x.id === k.id); if (q) q.name = e.target.value; })} /></div>
            {problem ? <div className="hint warn">{problem}</div> : <Num label={k.name + " weight"} value={shapeKeyWeight(L, k.id, t)} min={0} max={1} step={0.01} onChange={(v) => setW(k.id, v)} anim={wCtl(k.id)} />}
            <div className="presets">
              <button title="Store the current points in this key" onClick={() => upd((l) => { const q = l.shapeKeys?.find((x) => x.id === k.id); if (q) q.paths = JSON.parse(JSON.stringify(l.paths)); })}>Set from current points</button>
              <button title="Swap the drawing and this key (to edit the key's points with Direct Select, then swap back)" onClick={() => upd((l) => { const q = l.shapeKeys?.find((x) => x.id === k.id); if (q) { const p0 = l.paths; l.paths = q.paths; q.paths = p0; } })}>Swap with drawing</button>
              <button onClick={() => upd((l) => { l.shapeKeys = (l.shapeKeys || []).filter((x) => x.id !== k.id); if (l.tracks) delete l.tracks[shapeKeyTrack(k.id)]; })}>Delete</button>
            </div>
          </div>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------- 14K groups --
function GroupNum({ G, k, label, min, max, step = 1 }: { G: GroupLayer; k: GroupChannel; label: string; min: number; max: number; step?: number }) {
  const s = usePanelStore(), t = s.time, on = isGroupAnim(G, k), upd = (fn: (g: GroupLayer) => void) => s.updateLayer(G.id, (l) => fn(l as GroupLayer));
  return <Num label={label} value={groupVal(G, k, t)} min={min} max={max} step={step} onChange={(v) => upd((g) => setGroupVal(g, k, t, v))}
    anim={{ on, atKey: on && !!G.tracks?.[k]?.some((q) => Math.abs(q.t - t) < 1e-3), toggle: () => upd((g) => toggleGroupAnim(g, k, t)), toggleKey: () => s.toggleTrackKeyAt(G.id, k) }} />;
}
export function GroupPanel({ G }: { G: GroupLayer }) {
  const s = usePanelStore(), project = useStore((x) => x.project), kids = childrenOf(project, G.id), n = descendants(project, G.id).length;
  const me = project.layers.find((l) => l.id === G.id)!;
  return (
    <>
      <h5>Group · {n} layer{n === 1 ? "" : "s"}{kids.some(isGroup) ? " (nested)" : ""}</h5>
      <GroupNum G={G} k="x" label="X" min={-3000} max={3000} />
      <GroupNum G={G} k="y" label="Y" min={-3000} max={3000} />
      <GroupNum G={G} k="rot" label="Rotation°" min={-360} max={360} />
      <GroupNum G={G} k="scale" label="Scale" min={0.05} max={10} step={0.01} />
      <GroupNum G={G} k="opacity" label="Opacity" min={0} max={1} step={0.01} />
      <div className="prop"><label><input type="checkbox" checked={!!me.locked} onChange={(e) => s.updateLayer(G.id, (l) => { l.locked = e.target.checked; })} /> Locked (members cannot be picked in the viewport)</label></div>
      <div className="prop">
        <button onClick={() => { useStore.getState().select(kids[0]?.id || G.id); useStore.setState({ multi: kids.slice(1).map((k) => k.id) }); }} disabled={!kids.length}>Select the members</button>{" "}
        <button onClick={() => useStore.getState().ungroupSelected()} title="Ctrl+Shift+G: the layers go back to where the group is (move / turn / size baked in)">Ungroup</button>{" "}
        <button onClick={() => flattenSelected(G.id)} title="Merge every vector layer in the group into ONE SVG layer (each stays a part, so it can be split again)">Flatten into one layer</button>
      </div>
      <div className="prop"><label title="The object layers of this group are drawn together and lit once: one shade across the whole group and one cast shadow, instead of each layer getting its own."><input type="checkbox" checked={me.kind === "group" ? me.lightOne !== false : true} onChange={(e) => s.updateLayer(G.id, (l) => { (l as GroupLayer).lightOne = e.target.checked; })} /> Light as one object</label></div>
      <div className="hint">Move / rotate / scale the group with the gizmo; its keys carry every layer inside, the layers keep their own keys. Vector layers follow the group; other layer kinds are only hidden / locked / soloed with it.</div>
    </>
  );
}
// shown on any layer that sits in a group: jump to the group
export function InGroupBar({ L }: { L: { id: string; parent?: string } }) {
  const project = useStore((x) => x.project), g = L.parent ? project.layers.find((l) => l.id === L.parent) : undefined;
  if (!g) return null;
  return <div className="prop"><span className="lbl">In group</span><button onClick={() => useStore.getState().select(g.id)} title="Select the whole group (double-click a layer in the Outliner does the same)">{g.name} ↗</button></div>;
}
