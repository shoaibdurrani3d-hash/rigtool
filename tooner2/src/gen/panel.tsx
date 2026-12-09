// Environment panel parts for Stage 2: nature library (thumbnails), generator editor (reroll / variation / colours / lock / bake),
// scene wind, quick scenes. Every change is one undo step; slider drags merge into one.
import { GuideButton } from "../ui/guideView";
import { defaultGrad, type GenGrad } from "../core/gradients";
import { useEffect, useRef, useState } from "react";
import type { AssetId, GenSpec, GroupNode, ShadowSpec, Wind } from "../core/types";
import { useApp } from "../ui/store";
import { ASSETS } from "./assets";
import { bake, buildVariant, DEFAULT_SHADOW, defaultSpec, genOf, isChunk, lockItems, regenerate, reroll, rerollAll, unlockAll } from "./generate";
import { sym } from "./symbols";
import { addSource, assetFromShapes, assetFromSVG, ensureLib, exportLib, importLib, layerNames, layerState, myLib, register, saveLib, STD_H } from "./library";
import { saveText } from "../platform";
import type { ShapeNode, UserAsset } from "../core/types";
import { quickScene, QUICK, type QuickId } from "./quick";
import { TEMPLATES } from "./templates";
import { ASSET_TEMPLATES, buildAssetTemplate } from "./assetTemplates";
import { saveSVG } from "./svgExport";
import { CasterToggle, GenBlobToggle } from "../ui/SurfacePanel";
import { MapsEditor } from "../ui/MapsPanel";
import { THEME_IDS, THEMES, themeColors, type ThemeId } from "./themes";
import { drawItem, lib, pathFromSelection } from "./tools";
import { CATEGORIES, CAT_LABEL, MYART, catOf, kindColors, riverPolygon, userCat, type Kind } from "./categories";

function Thumb({ asset, theme, kind }: { asset: AssetId; theme: ThemeId; kind?: Kind }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, dpr = window.devicePixelRatio || 1, S = 46;
    c.width = S * dpr; c.height = S * dpr;
    const x = c.getContext("2d")!; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, S, S);
    const m = ASSETS[asset], sp = { ...defaultSpec(asset, "single", (kind && kindColors(kind, theme)) ?? themeColors(asset, theme)), seed: 3 };
    if (kind?.opts) sp.opts = { ...sp.opts, ...kind.opts };
    if (m.kind === "layer" && kind?.piece) { sp.size = 100; const it = buildVariant({ ...sp, opts: { ...sp.opts, chunk: true } }, 0, 100 * (m.chunk?.w ?? 1.6), 100), k = (S * 0.9) / (100 * (m.chunk?.w ?? 1.6)); drawItem(x, it, S * 0.05, S * 0.75, k); return; }
    if (m.band) { const it = buildVariant({ ...sp, opts: { ...sp.opts, width: 34, far: 0.25 } }, 0, 0, 0, 0, 1, [[30, 2], [14, 18], [30, 32], [22, 46]]); x.save(); x.beginPath(); x.rect(0, 0, S, S); x.clip(); x.fillStyle = "#6fa04a"; x.fillRect(0, 0, S, S); drawItem(x, it, 0, 0, 1); x.restore(); return; }
    if (m.kind === "layer" && kind?.river) { const it = buildVariant(sp, 0, 0, 0, 0, 1, riverPolygon([[100, 10], [70, 60], [120, 110], [90, 150]], 70).map(([a, b]) => [a - 40, b - 160] as [number, number])); x.save(); x.beginPath(); x.rect(0, 0, S, S); x.clip(); drawItem(x, it, 0, S, S / 200); x.restore(); return; }
    if (m.kind === "layer") { const it = buildVariant(sp, 0, 200, 140, asset === "sky" ? 0 : 1, asset === "sky" ? 1 : 2); x.save(); x.beginPath(); x.rect(0, 0, S, S); x.clip(); drawItem(x, it, 0, S, S / 200); x.restore(); return; }
    const it = buildVariant(sp, 0), h = it.h || m.size, uw = asset.startsWith("u:") ? (myLib().find((q) => q.id === asset)?.w ?? h) * (h / STD_H) : 0, s = (S * 0.82) / Math.max(h, m.size * 0.6, uw);
    drawItem(x, it, S / 2, asset === "moon" || asset === "stars" ? S / 2 + h * s / 2 : S - 4, asset === "stars" ? 3 : s);
  }, [asset, theme, kind]);
  return <canvas ref={ref} style={{ width: 46, height: 46 }} />;
}

// My library: your own art (SVG import / save the selection), with automatic variations
function MyArt({ onChange, cat }: { onChange: () => void; cat: string }) {
  const [, tick] = useState(0), up = () => { tick((x) => x + 1); onChange(); };
  const scene = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection);
  ensureLib(scene);
  const list = myLib(), inScene = Object.values(scene.lib ?? {}).filter((a) => !list.some((q) => q.id === a.id));
  const file = useRef<HTMLInputElement>(null), more = useRef<HTMLInputElement>(null), libf = useRef<HTMLInputElement>(null);
  const cur = [...list, ...inScene].find((a) => a.id === lib.asset);
  const say = (m: string) => useApp.getState().say(m);
  const pick = (id: string) => { lib.asset = id as AssetId; lib.kind = null; const ua = [...myLib(), ...Object.values(useApp.getState().doc.scene.lib ?? {})].find((q) => q.id === id); if (ua) lib.cat = userCat(ua); if (!["place", "area", "brush", "path", "shift", "scrunch", "size", "spin", "screen"].includes(useApp.getState().tool)) useApp.setState({ tool: "place" }); up(); };
  const importSVGs = async (files: FileList | null) => {
    if (!files?.length) return;
    const add: UserAsset[] = [], warn: string[] = [];
    for (const f of [...files]) {
      try { const r = assetFromSVG(f.name.replace(/\.svg$/i, ""), await f.text()); add.push({ ...r.asset, cat: r.asset.cat && CAT_LABEL[r.asset.cat] ? r.asset.cat : cat }); warn.push(...r.warnings); }
      catch (e) { warn.push(f.name + ": " + (e as Error).message); }
    }
    if (add.length) { saveLib([...myLib(), ...add]); pick(add[add.length - 1].id); }
    say(`Imported ${add.length} asset${add.length === 1 ? "" : "s"} into My library (${[...new Set(add.map((a) => CAT_LABEL[a.cat ?? cat] ?? a.cat ?? cat))].join(", ")})` + (warn.length ? " · " + [...new Set(warn)].slice(0, 2).join(" · ") : ""));
  };
  const update = (a: UserAsset) => {
    const inLib = myLib().some((q) => q.id === a.id);
    if (inLib) saveLib(myLib().map((q) => (q.id === a.id ? a : q)));
    register(a);
    const s = useApp.getState(), sc = s.doc.scene;
    if (sc.lib?.[a.id]) {      // the scene uses it: refresh its generators
      let next: typeof sc = { ...sc, lib: { ...sc.lib, [a.id]: a } };
      const mo = ASSETS[a.id]?.motion ?? null;      // kind changed: plant = sway, solid = still, sky = drift
      for (const g of Object.values(next.nodes)) if (g.kind === "group" && g.gen?.asset === a.id) next = regenerate(next, g.id, (g.gen.motion?.type ?? null) !== (mo?.type ?? null) ? { motion: mo ? { ...mo } : null } : {});
      s.setScene(next, "My library: " + a.name);
    }
    up();
  };
  return (
    <div className="myart">
      {cat === MYART ? <><div className="dim">My art {list.length + inScene.length ? `(${list.length + inScene.length})` : ""} · every asset you imported</div>
      {list.length + inScene.length ? <div className="lib-grid">{[...list, ...inScene].map((a) => (
        <button key={a.id} data-asset={a.id} className={"lib-item mine" + (lib.asset === a.id ? " on" : "")} title={a.name + " (your art)"} onClick={() => pick(a.id)}>
          <Thumb asset={a.id} theme={lib.theme} /><span>{a.name}</span>
        </button>))}</div> : <p className="dim">Import your own SVG art (Illustrator: File, Export As, SVG; convert text to outlines). One drawing is enough: variations are made automatically.</p>}</> : null}
      <div className="row">
        <button className="lib-import" title="Your SVG goes into the open category (change it below any time)" onClick={() => file.current?.click()}>Import SVG into {CAT_LABEL[cat] ?? cat}…</button>
        <button className="lib-from-sel" disabled={!sel.length} title="Turn the selected shapes into a library asset" onClick={() => {
          const s = useApp.getState(), shapes = s.selection.map((id) => s.doc.scene.nodes[id]).filter((n): n is ShapeNode => !!n && n.kind === "shape");
          try { const a = { ...assetFromShapes("My asset " + (myLib().length + 1), s.doc.scene, shapes), cat }; saveLib([...myLib(), a]); pick(a.id); say(`Saved ${shapes.length} shapes as "${a.name}" in My library`); } catch (e) { say((e as Error).message); }
        }}>Save selection as asset</button>
      </div>
      <input ref={file} type="file" accept=".svg,image/svg+xml" multiple hidden className="lib-file" onChange={(e) => { void importSVGs(e.target.files); e.target.value = ""; }} />
      {cur ? <div className="asset-ed" data-asset-ed={cur.id}>
        <label className="prop"><span>Name</span><input className="asset-name" value={cur.name} onChange={(e) => update({ ...cur, name: e.target.value })} /></label>
        <label className="prop"><span>Category</span><select className="asset-cat" value={userCat(cur)} onChange={(e) => { update({ ...cur, cat: e.target.value }); lib.cat = e.target.value; up(); }}>{[...CATEGORIES.map((c) => c.id), MYART].map((c) => <option key={c} value={c}>{CAT_LABEL[c]}</option>)}</select></label>
        <div className="dim">What it is</div>
        <Seg cls="asset-kind" value={cur.kind} options={[["plant", "Plant (sways)"], ["solid", "Solid"], ["sky", "Sky (drifts)"]]} onPick={(v) => update({ ...cur, kind: v })} />
        <label className="prop"><span>Mirror copies</span><input type="checkbox" className="asset-flip" checked={cur.flip} onChange={(e) => update({ ...cur, flip: e.target.checked })} /></label>
        <div className="dim">{cur.sources.length} drawing{cur.sources.length === 1 ? "" : "s"} · {[...new Set(cur.sources.flatMap((q) => q.parts.map((p) => p.layer)))].length} layers · {cur.slots.length} colours</div>
        <div className="row">
          <button className="asset-more" title="Another drawing of the same kind: layers with the same names are mixed between drawings" onClick={() => more.current?.click()}>Add another drawing…</button>
          <button className="asset-del" onClick={() => { if (!confirm(`Remove "${cur.name}" from My library? (scenes that use it keep their copy)`)) return; saveLib(myLib().filter((q) => q.id !== cur.id)); lib.asset = "pine"; up(); }}>Remove</button>
        </div>
        <input ref={more} type="file" accept=".svg,image/svg+xml" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; try { update(addSource(cur, f.name, await f.text())); say("Added a drawing to " + cur.name); } catch (er) { say((er as Error).message); } }} />
      </div> : null}
      <div className="row">
        <button className="lib-export" disabled={!list.length} onClick={() => void saveText("my-library.t2lib.json", exportLib())}>Export library</button>
        <button className="lib-import-file" onClick={() => libf.current?.click()}>Import library file…</button>
        <input ref={libf} type="file" accept=".json" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; try { say(`Added ${importLib(await f.text())} assets from ${f.name}`); up(); } catch (er) { say((er as Error).message); } }} />
      </div>
    </div>
  );
}

const TOOLS = ["place", "area", "brush", "path", "shift", "scrunch", "size", "spin", "screen"];
// open the category of an asset (tests / other panels): the library shows it
export const libBus = { up: () => {} };
export function showAsset(a: string) { const ua = [...myLib()].find((q) => q.id === a); lib.cat = catOf(a as AssetId, ua); libBus.up(); }
export function Library() {
  const [, tick] = useState(0), up = () => tick((x) => x + 1);
  libBus.up = up;
  const tool = useApp((s) => s.tool), scene = useApp((s) => s.doc.scene);
  const userIn = (cat: string) => { const l = myLib(); return [...l, ...Object.values(scene.lib ?? {}).filter((a) => !l.some((q) => q.id === a.id))].filter((a) => userCat(a) === cat); };
  const pickKind = (k: Kind) => {
    lib.asset = k.asset; lib.kind = k.id; up();
    const m = ASSETS[k.asset], t = useApp.getState().tool;
    if (k.river || ASSETS[k.asset].band) useApp.setState({ tool: "path" });      // roads / paths / rivers are drawn
    else if (!TOOLS.includes(t) || (m.kind === "layer" && !k.piece && t === "brush")) useApp.setState({ tool: m.kind === "layer" && !k.piece ? "area" : "place" });
  };
  return (
    <div className="lib">
      <div className="cat-bar">{[...CATEGORIES.map((c) => ({ id: c.id, k: c.kinds[0] as Kind | undefined })), { id: MYART, k: undefined }].map((c) => (
        <button key={c.id} data-cat={c.id} className={"cat-item" + (lib.cat === c.id ? " on" : "")} title={CAT_LABEL[c.id]} onClick={() => { lib.cat = c.id; up(); }}>
          {c.k ? <Thumb asset={c.k.asset} theme={lib.theme} /> : <span className="cat-ico">✎</span>}<span>{CAT_LABEL[c.id]}</span></button>))}</div>
      {lib.cat !== MYART ? <div className="kind-panel" data-open-cat={lib.cat}>
        <div className="dim kind-title">{CAT_LABEL[lib.cat]} ▸ pick a kind</div>
        <div className="lib-grid">{(CATEGORIES.find((c) => c.id === lib.cat)?.kinds ?? []).map((k) => {
          const plain = !k.opts && !k.colors && !k.piece && !k.river && !k.size && catOf(k.asset) === lib.cat, on = lib.asset === k.asset && (lib.kind === k.id || (plain && !lib.kind));
          return <button key={k.id} data-kind={k.id} {...(plain ? { "data-asset": k.asset } : {})} className={"lib-item" + (on ? " on" : "")} title={k.label + (k.note ? " - " + k.note : "")} onClick={() => pickKind(k)}>
            <Thumb asset={k.asset} theme={lib.theme} kind={plain ? undefined : k} /><span>{k.label}</span></button>;
        })}
        {userIn(lib.cat).map((a) => <button key={a.id} data-asset={a.id} className={"lib-item mine" + (lib.asset === a.id ? " on" : "")} title={a.name + " (your art)"} onClick={() => { lib.asset = a.id; lib.kind = null; up(); if (!TOOLS.includes(useApp.getState().tool)) useApp.setState({ tool: "place" }); }}>
          <Thumb asset={a.id} theme={lib.theme} /><span>{a.name}</span></button>)}</div>
      </div> : null}
      <MyArt onChange={up} cat={lib.cat} />
      <label className="prop"><span>Colours</span><select className="lib-theme" value={lib.theme} onChange={(e) => { lib.theme = e.target.value as ThemeId; up(); }}>{THEME_IDS.map((t) => <option key={t} value={t}>{THEMES[t].label}</option>)}</select></label>
      <label className="prop"><span>Size</span><input type="range" min={0.3} max={3} step={0.05} value={lib.scale} onChange={(e) => { lib.scale = +e.target.value; up(); }} /><code>{lib.scale.toFixed(2)}×</code></label>
      {tool === "path" ? <>
        <div className="dim">Path scatter: draw the path</div>
        <Seg cls="path-input" value={lib.pathInput} options={[["draw", "Freehand"], ["pen", "Pen (corners / curves)"]]} onPick={(v) => { lib.pathInput = v; up(); }} />
        {lib.pathInput === "draw" ? <label className="prop"><span>Smooth</span><input type="range" className="path-smooth" min={0} max={1} step={0.05} value={lib.pathSmooth} onChange={(e) => { lib.pathSmooth = +e.target.value; up(); }} /><code>{lib.pathSmooth.toFixed(2)}</code></label>
          : <p className="dim">Pen: click = sharp corner, drag = smooth curve (Alt = break the handle), click the first point = closed shape, Enter / double-click = finish, Backspace = undo a point.</p>}
        <button className="path-from-sel" onClick={pathFromSelection} title="The selected shape or pen path becomes the path of the library item">Use selected path</button>
        <div className="dim">Where the items go</div>
        <Seg cls="path-mode" value={lib.pathMode} options={[["on", "On the path"], ["under", "Under"], ["above", "Above"], ["fill", "Fill shape"]]} onPick={(v) => { lib.pathMode = v; up(); }} />
        {lib.pathMode === "on" ? <><div className="dim">Direction</div><Seg cls="path-align" value={lib.pathAlign} options={[["up", "Upright"], ["follow", "Follow the path"], ["flip", "Follow, hanging"]]} onPick={(v) => { lib.pathAlign = v; up(); }} /></> : null}
        {lib.pathMode === "under" || lib.pathMode === "above" ? <label className="prop"><span>Band</span><input type="range" min={20} max={800} step={10} value={lib.band} onChange={(e) => { lib.band = +e.target.value; up(); }} /><code>{lib.band}</code></label> : null}
      </> : null}
      {["shift", "scrunch", "size", "spin", "screen"].includes(tool) ? <>
        <label className="prop"><span>Brush size</span><input type="range" min={10} max={400} step={5} value={lib.brushRadius} onChange={(e) => { lib.brushRadius = +e.target.value; up(); }} /><code>{lib.brushRadius}</code></label>
        <label className="prop"><span>Intensity</span><input type="range" className="sym-intensity" min={0.05} max={1} step={0.05} value={sym.intensity} onChange={(e) => { sym.intensity = +e.target.value; up(); }} /><code>{sym.intensity.toFixed(2)}</code></label>
        <p className="dim">Works on the selected generator, or on every generator when none is selected. Items in the brush show a blue outline.</p>
      </> : null}
      {tool === "area" || tool === "brush" || tool === "path" ? <>
        <label className="prop"><span>Density</span><input type="range" className="lib-density" min={0.1} max={4} step={0.05} value={lib.density} onChange={(e) => { lib.density = +e.target.value; up(); }} /><code>{lib.density.toFixed(2)}×</code></label>
        {tool === "area" ? <label className="prop"><span>Clusters</span><input type="range" min={0} max={1} step={0.05} value={lib.cluster} onChange={(e) => { lib.cluster = +e.target.value; up(); }} /><code>{lib.cluster.toFixed(2)}</code></label> : null}
        {tool === "brush" ? <label className="prop"><span>Brush size</span><input type="range" min={10} max={300} step={5} value={lib.brushRadius} onChange={(e) => { lib.brushRadius = +e.target.value; up(); }} /><code>{lib.brushRadius}</code></label> : null}
      </> : null}
      <label className="prop"><span>Moves in wind</span><input type="checkbox" checked={lib.motion} onChange={(e) => { lib.motion = e.target.checked; up(); }} /></label>
      <p className="dim">{tool === "path" ? "Draw a path with the mouse or pen; release to fill it." : tool === "place" ? "Click to place (drag up = size). With an item of the same kind selected, new ones join its generator." : tool === "area" ? "Drag a box: filled with blue noise; the top edge is far away (smaller, hazier)." : tool === "brush" ? "Paint items; pen pressure = size. Paint again with the generator selected to add more." : "Pick an asset, then Place (T), Area fill (F) or Scatter brush (B)."}</p>
    </div>
  );
}

// a row of choice buttons (clear active / hover states)
export function Seg<T extends string>({ value, options, onPick, cls }: { value: T; options: [T, string][]; onPick: (v: T) => void; cls?: string }) {
  return <div className={"seg " + (cls ?? "")}>{options.map(([v, l]) => <button key={v} data-v={v} className={value === v ? "on" : ""} onClick={() => onPick(v)}>{l}</button>)}</div>;
}

// the selected generator (selection = the group or any of its items)
export function GenEditor() {
  const scene = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), setScene = useApp((s) => s.setScene);
  ensureLib(scene);
  const g: GroupNode | null = sel.length ? genOf(scene, sel[0]) : null;
  if (!g || !g.gen || !ASSETS[g.gen.asset]) return null;
  const sp = g.gen, m = ASSETS[sp.asset], S = () => useApp.getState();
  const set = (patch: Partial<GenSpec>, what: string) => setScene(regenerate(S().doc.scene, g.id, patch), "Generator: " + what, "gen:" + g.id + ":" + what);
  const range = (k: keyof GenSpec | string, label: string, min: number, max: number, step: number, v: number, f: (x: number) => Partial<GenSpec>) => (
    <label className="prop"><span>{label}</span><input type="range" data-gen={k} min={min} max={max} step={step} value={v} onChange={(e) => set(f(+e.target.value), label)} /><code>{Math.round(v * 100) / 100}</code></label>);
  const opt = (k: string, d: number | boolean | string) => (sp.opts?.[k] ?? d);
  const items = new Set(g.children.map((c) => scene.nodes[c]).filter((n) => n?.kind === "shape").map((n) => (n as { gi?: number }).gi)).size;
  const lockedN = new Set(g.children.map((c) => scene.nodes[c]).filter((n) => n?.locked).map((n) => (n as { gi?: number }).gi)).size;
  const itemSel = sel.some((id) => scene.nodes[id]?.parent === g.id);
  const mo = sp.motion;
  return (
    <div className="gen-editor" data-gen-id={g.id}>
      <h4><GuideButton id="gen-editor" />Generator: {g.name}</h4>
      <div className="dim">{m.label} · {sp.mode} · {items} item{items === 1 ? "" : "s"}{lockedN ? ` · ${lockedN} locked` : ""}</div>
      <div className="row">
        <button className="gen-reroll" title="New random seed: a different result (locked items stay)" onClick={() => setScene(reroll(S().doc.scene, g.id), "Reroll " + g.name)}>🎲 Reroll</button>
        <label className="prop seed"><span>Seed</span><input type="number" value={sp.seed} onChange={(e) => set({ seed: Math.floor(+e.target.value) || 0 }, "seed")} /></label>
      </div>
      {m.kind === "item" || isChunk(sp) ? range("size", "Size", Math.round(m.size * 0.2), Math.round(m.size * 4), 1, sp.size, (v) => ({ size: v })) : null}
      {m.kind === "item" || isChunk(sp) ? range("variation", "Variation", 0, 1, 0.01, sp.variation, (v) => ({ variation: v })) : null}
      {sp.mode === "area" && m.kind === "item" ? <>
        {range("density", "Density", m.density * 0.1, m.density * 5, m.density / 50, sp.density ?? m.density, (v) => ({ density: v }))}
        {range("cluster", "Clusters", 0, 1, 0.01, sp.cluster ?? 0, (v) => ({ cluster: v }))}
        {!m.flat ? range("persp", "Far size", 0.2, 1, 0.01, Number(opt("persp", 0.5)), (v) => ({ opts: { ...sp.opts, persp: v } })) : null}
        {!m.flat ? range("nearSize", "Near size", 0.3, 2.5, 0.01, Number(opt("nearSize", 1)), (v) => ({ opts: { ...sp.opts, nearSize: v } })) : null}
        {range("depthFar", "Far depth", 0, 1.5, 0.01, sp.depthFar ?? 0.75, (v) => ({ depthFar: v }))}
        {range("depthNear", "Near depth", 0, 2, 0.01, sp.depthNear ?? 1, (v) => ({ depthNear: v }))}
      </> : null}
      {sp.mode !== "area" && m.kind === "item" && !m.flat && !sp.ground ? <>
        <label className="prop"><span>Far / near</span><input type="checkbox" className="gen-farnear" checked={opt("farNear", false) === true} onChange={(e) => set({ opts: { ...sp.opts, farNear: e.target.checked } }, "far / near")} /></label>
        {opt("farNear", false) === true ? <>
          {range("persp", "Far size", 0.1, 1.5, 0.01, Number(opt("persp", 0.5)), (v) => ({ opts: { ...sp.opts, persp: v } }))}
          {range("nearSize", "Near size", 0.3, 2.5, 0.01, Number(opt("nearSize", 1)), (v) => ({ opts: { ...sp.opts, nearSize: v } }))}
          {range("depthFar", "Far depth", 0, 1.5, 0.01, sp.depthFar ?? 0.75, (v) => ({ depthFar: v }))}
          {range("depthNear", "Near depth", 0, 2, 0.01, sp.depthNear ?? 1, (v) => ({ depthNear: v }))}
          <p className="dim">Higher on screen = far: smaller and deeper (parallax, haze).</p>
        </> : null}
      </> : null}
      {sp.mode === "path" && m.kind === "item" ? <>
        {range("density", "Density", m.density * 0.1, m.density * 5, m.density / 50, sp.density ?? m.density, (v) => ({ density: v }))}
        {range("cluster", "Clusters", 0, 1, 0.01, sp.cluster ?? 0, (v) => ({ cluster: v }))}
      </> : null}
      {(() => { const ua = sp.asset.startsWith("u:") ? myLib().find((q) => q.id === sp.asset) ?? scene.lib?.[sp.asset as `u:${string}`] : undefined, names = ua ? layerNames(ua) : [];
        return ua && names.length > 1 ? <div className="gen-layers"><div className="dim">Layers of the drawing (On / Off / Mix = on for about half the items)</div>
          {names.map((L) => <div key={L} className="prop gen-layer" data-layer={L}><span>{L}</span><Seg value={layerState(ua, sp.opts, L)} options={[["on", "On"], ["off", "Off"], ["mix", "Mix"]]} onPick={(v) => set({ opts: { ...sp.opts, ["lay:" + L]: v } }, "layer " + L)} /></div>)}</div> : null; })()}
      {m.kind === "layer" && sp.asset !== "sky" && sp.mode === "area" ? range("layers", "Layers", 1, 4, 1, Number(opt("layers", 1)), (v) => ({ opts: { ...sp.opts, layers: v } })) : null}
      {m.band ? <>
        {range("width", "Width (near)", 30, 1400, 5, Number(opt("width", 300)), (v) => ({ opts: { ...sp.opts, width: v } }))}
        {range("far", "Width far away", 0.03, 1, 0.01, Number(opt("far", 0.1)), (v) => ({ opts: { ...sp.opts, far: v } }))}
        {sp.asset === "dirtpath" ? range("detail", "Stones + grass", 0, 3, 0.05, Number(opt("detail", 1)), (v) => ({ opts: { ...sp.opts, detail: v } })) : null}
        {sp.asset === "road" ? <><label className="prop"><span>Lines</span><input type="checkbox" checked={opt("lines", true) !== false} onChange={(e) => set({ opts: { ...sp.opts, lines: e.target.checked } }, "road lines")} /></label>
          <label className="prop"><span>Sidewalks</span><input type="checkbox" checked={opt("sidewalk", false) === true} onChange={(e) => set({ opts: { ...sp.opts, sidewalk: e.target.checked } }, "sidewalks")} /></label></> : null}
        <p className="dim">Drawn from far to near: thin at the far end (higher on screen, or near the horizon of the 3/4 ground), wide toward you; the details follow the path. Edit points (D) reshapes it.</p>
      </> : null}
      {sp.asset === "mountains" ? <Seg cls="mtn-style" value={String(opt("style", "alps")) as "alps"} options={[["alps", "Snowy peaks"], ["fuji", "Volcano"], ["crags", "Crags"]] as never} onPick={(v) => set({ opts: { ...sp.opts, style: v } }, "mountain style")} /> : null}
      {sp.asset === "hills" ? range("amp", "Roll", 0.05, 0.9, 0.01, Number(opt("amp", 0.55)), (v) => ({ opts: { ...sp.opts, amp: v } })) : null}
      {sp.asset === "pine" || sp.asset === "mountains" ? <label className="prop"><span>Snow</span><input type="checkbox" className="gen-snow" checked={!!opt("snow", sp.asset === "mountains")} onChange={(e) => set({ opts: { ...sp.opts, snow: e.target.checked } }, "snow")} /></label> : null}
      {sp.asset === "moon" ? <label className="prop"><span>Sun</span><input type="checkbox" checked={!!opt("sun", false)} onChange={(e) => set({ opts: { ...sp.opts, sun: e.target.checked } }, "sun")} /></label> : null}
      {sp.asset === "water" ? <>
        {range("reflect", "Reflection", 0, 1, 0.01, Number(opt("reflect", 0.6)), (v) => ({ opts: { ...sp.opts, reflect: v } }))}
        {range("ripple", "Ripples", 0, 24, 0.5, Number(opt("ripple", 6)), (v) => ({ opts: { ...sp.opts, ripple: v } }))}
        {range("glints", "Glints", 0, 2.5, 0.05, Number(opt("glints", 1)), (v) => ({ opts: { ...sp.opts, glints: v } }))}
        {sp.mode === "path" ? <><div className="dim">Glints / streaks</div><Seg cls="water-flow" value={String(opt("flow", "flat")) as "flat"} options={[["flat", "Level (still lake)"], ["path", "Follow the shape (river)"]] as never} onPick={(v) => set({ opts: { ...sp.opts, flow: v } }, "water flow")} /></> : null}
        <p className="dim">The water mirrors everything drawn before it (sky, mountains, the far shore). Draw a lake shape with Path scatter (M).</p>
      </> : null}
      {sp.asset === "building" ? <>
        <div className="dim">Style</div>
        <Seg cls="bld-style" value={String(opt("style", "mixed")) as "mixed"} options={[["mixed", "Mixed"], ["house", "Houses"], ["apartment", "Apartments"], ["tower", "Towers"], ["town", "Town"], ["city", "City"]] as never} onPick={(v) => set({ opts: { ...sp.opts, style: v } }, "building style")} />
        {range("lit", "Lit windows", 0, 1, 0.01, Number(opt("lit", 0.45)), (v) => ({ opts: { ...sp.opts, lit: v } }))}
        <label className="prop"><span>Roof details</span><input type="checkbox" checked={opt("roof", true) !== false} onChange={(e) => set({ opts: { ...sp.opts, roof: e.target.checked } }, "roof details")} /></label>
        <p className="dim">Colour 0 / 8+ are wall colours (each building picks one), 2 roof, 3 glass, 6 lit windows.</p>
      </> : null}
      {sp.asset === "skyline" ? range("lit", "Lit windows", 0, 1, 0.01, Number(opt("lit", 0.25)), (v) => ({ opts: { ...sp.opts, lit: v } })) : null}
      {sp.asset === "lamp" ? <>
        <Seg cls="lamp-style" value={String(opt("style", "classic")) as "classic"} options={[["classic", "Classic"], ["double", "Double"], ["modern", "Modern"]] as never} onPick={(v) => set({ opts: { ...sp.opts, style: v } }, "lamp style")} />
        {range("cone", "Light cone", 0, 1, 0.01, Number(opt("cone", 0.5)), (v) => ({ opts: { ...sp.opts, cone: v } }))}
      </> : null}
      {sp.asset === "fence" ? <Seg cls="fence-style" value={String(opt("style", "iron")) as "iron"} options={[["iron", "Iron"], ["picket", "Picket"]] as never} onPick={(v) => set({ opts: { ...sp.opts, style: v } }, "fence style")} /> : null}
      {sp.asset === "tent" ? <label className="prop"><span>Lit inside</span><input type="checkbox" checked={opt("lit", true) !== false} onChange={(e) => set({ opts: { ...sp.opts, lit: e.target.checked } }, "tent light")} /></label> : null}
      {sp.asset === "fire" ? <>
        <Seg cls="fire-style" value={String(opt("style", "campfire")) as "campfire"} options={[["campfire", "Campfire"], ["bonfire", "Bonfire"], ["torch", "Torch"], ["candle", "Candle"], ["flame", "Flame only"]] as never} onPick={(v) => set({ opts: { ...sp.opts, style: v } }, "fire style")} />
        {range("flicker", "Flicker", 0, 1.5, 0.01, Number(opt("flicker", 0.6)), (v) => ({ opts: { ...sp.opts, flicker: v } }))}
        {range("embers", "Embers", 0, 16, 1, Number(opt("embers", opt("style", "campfire") === "flame" ? 3 : 7)), (v) => ({ opts: { ...sp.opts, embers: v } }))}
        {["campfire", "bonfire"].includes(String(opt("style", "campfire"))) ? <label className="prop"><span>Stone ring</span><input type="checkbox" checked={opt("stones", true) !== false} onChange={(e) => set({ opts: { ...sp.opts, stones: e.target.checked } }, "stones")} /></label> : null}
      </> : null}
      {sp.asset === "rock" ? <label className="prop"><span>Style</span><select value={String(opt("style", "mixed"))} onChange={(e) => set({ opts: { ...sp.opts, style: e.target.value } }, "style")}><option value="mixed">Mixed</option><option value="round">Round</option><option value="faceted">Faceted</option></select></label> : null}
      {sp.asset !== "sky" ? <><div className="dim">Edges</div>
        <Seg cls="gen-edges" value={sp.edges ?? "smooth"} options={[["smooth", "Smooth"], ["rough", "Rough"], ["sharp", "Sharp"]]} onPick={(v) => set({ edges: v }, "edges")} />
        {sp.edges === "rough" || sp.edges === "sharp" ? range("edgeAmt", sp.edges === "rough" ? "Roughness" : "Facet size", 0, 1, 0.01, sp.edgeAmt ?? 0.5, (v) => ({ edgeAmt: v })) : null}
        {sp.edges === "rough" ? range("edgeDetail", "Detail", 0, 1, 0.01, sp.edgeDetail ?? 0.5, (v) => ({ edgeDetail: v })) : null}</> : null}
      {m.kind === "item" && !m.flat ? <ShadowEditor sh={sp.shadow ?? { ...DEFAULT_SHADOW, type: "off" }} onSet={(shadow, what) => set({ shadow }, what)} /> : null}
      {sp.edits && Object.keys(sp.edits).length ? <button className="gen-clear-edits" onClick={() => set({ edits: undefined }, "clear edits")}>Undo symbol edits ({Object.keys(sp.edits).length} items)</button> : null}
      <div className="dim">Colours</div>
      <div className="swatches">{sp.colors.map((c, i) => <input key={i} type="color" data-gc={i} value={c} title={c} onChange={(e) => { const colors = [...sp.colors]; colors[i] = e.target.value; set({ colors }, "colour " + i); }} />)}</div>
      <label className="prop"><span>Theme</span><select className="gen-theme" value="" onChange={(e) => { if (e.target.value) set({ colors: themeColors(sp.asset, e.target.value as ThemeId) }, "theme"); }}><option value="">apply…</option>{THEME_IDS.map((t) => <option key={t} value={t}>{THEMES[t].label}</option>)}</select></label>
      <GradTint g={sp.grad} set={(grad, what) => set({ grad }, what)} />
      {mo?.type === "sway" ? range("sway", "Wind sway", 0, 2, 0.01, mo.strength, (v) => ({ motion: { ...mo, strength: v } })) : null}
      {mo?.type === "sway" ? range("flutter", "Flutter", 0, 2, 0.01, mo.flutter, (v) => ({ motion: { ...mo, flutter: v } })) : null}
      {mo?.type === "drift" ? range("drift", "Drift speed", -80, 80, 1, mo.speed, (v) => ({ motion: { ...mo, speed: v } })) : null}
      {mo?.type === "twinkle" ? range("twinkle", "Twinkle", 0, 1, 0.01, mo.amount, (v) => ({ motion: { ...mo, amount: v } })) : null}
      {!mo && m.motion ? <button className="gen-motion-on" onClick={() => set({ motion: { ...m.motion! } }, "motion")}>Add motion</button> : null}
      <div className="row">
        <button className="gen-lock" disabled={!itemSel} title="Selected items are kept when you reroll / change the generator" onClick={() => setScene(lockItems(S().doc.scene, S().selection, true), "Lock items")}>🔒 Lock selected</button>
        <button className="gen-unlock" disabled={!lockedN} onClick={() => setScene(unlockAll(S().doc.scene, g.id), "Unlock items")}>Unlock all</button>
        <button className="gen-bake" title="Turn the items into ordinary shapes (no more regenerate)" onClick={() => setScene(bake(S().doc.scene, g.id), "Bake " + g.name)}>Bake to shapes</button>
      </div>
      <GenBlobToggle id={g.id} />
      <CasterToggle ids={[g.id]} />
      <MapsEditor ids={[g.id]} />
    </div>
  );
}

// cast shadow: off / sharp / soft, direction (or from the scene light), length, colour, opacity, fade, multiply
function ShadowEditor({ sh, onSet }: { sh: ShadowSpec; onSet: (s: ShadowSpec, what: string) => void }) {
  const p = (patch: Partial<ShadowSpec>, what: string) => onSet({ ...sh, ...patch }, "shadow " + what);
  const r = (k: keyof ShadowSpec, label: string, min: number, max: number, step: number) => <label className="prop"><span>{label}</span><input type="range" data-shadow={k} min={min} max={max} step={step} value={sh[k] as number} onChange={(e) => p({ [k]: +e.target.value }, k)} /><code>{Math.round((sh[k] as number) * 100) / 100}</code></label>;
  return (
    <div className="shadow-ed">
      <div className="dim">Cast shadow</div>
      <Seg cls="gen-shadow" value={sh.type} options={[["off", "Off"], ["sharp", "Sharp"], ["soft", "Soft"]]} onPick={(v) => p({ type: v }, "type")} />
      {sh.type !== "off" ? <>
        <label className="prop"><span>From light</span><input type="checkbox" className="shadow-light" checked={sh.fromLight} onChange={(e) => p({ fromLight: e.target.checked }, "light")} /></label>
        {!sh.fromLight ? <>{r("angle", "Direction", -180, 180, 1)}{r("length", "Length", 0.05, 2, 0.01)}</> : <p className="dim">Direction and length follow the scene light (Look & Light: light rays position).</p>}
        <label className="prop"><span>Colour</span><input type="color" value={sh.color} onChange={(e) => p({ color: e.target.value }, "colour")} /></label>
        {r("opacity", "Opacity", 0, 1, 0.01)}
        <label className="prop"><span>Size</span><input type="range" data-shadow="size" min={0.2} max={3} step={0.01} value={sh.size ?? 1} onChange={(e) => p({ size: +e.target.value }, "size")} /><code>{(sh.size ?? 1).toFixed(2)}</code></label>
        <OntoPick value={sh.onto} onPick={(v) => p({ onto: v || undefined }, "falls on")} />
        <label className="prop"><span>Fade out</span><input type="checkbox" checked={sh.fade} onChange={(e) => p({ fade: e.target.checked }, "fade")} /></label>
        <label className="prop"><span>Multiply</span><input type="checkbox" checked={sh.multiply} onChange={(e) => p({ multiply: e.target.checked }, "multiply")} /></label>
      </> : null}
    </div>
  );
}

export function WindPanel() {
  const w = useApp((s) => s.doc.scene.wind), setScene = useApp((s) => s.setScene), playing = useApp((s) => s.playing);
  const set = (p: Partial<Wind>, k: string) => { const sc = useApp.getState().doc.scene; setScene({ ...sc, wind: { ...sc.wind, ...p } }, "Wind " + k, "wind:" + k); };
  const r = (k: keyof Wind, label: string, min: number, max: number, step: number) => <label className="prop"><span>{label}</span><input type="range" data-wind={k} min={min} max={max} step={step} value={w[k]} onChange={(e) => set({ [k]: +e.target.value }, k)} /><code>{w[k]}</code></label>;
  return (
    <div className="wind">
      {r("strength", "Strength", 0, 2, 0.01)}{r("direction", "Direction", -1, 1, 0.1)}{r("gustSize", "Gust size", 100, 2000, 10)}{r("gustSpeed", "Gust speed", 0, 500, 5)}
      <button className="play-wind" onClick={() => useApp.setState({ playing: !playing })}>{playing ? "⏸ Pause" : "▶ Play wind (K)"}</button>
    </div>
  );
}

export function QuickScenes() {
  const [theme, setTheme] = useState<ThemeId | "random">("random");
  const make = (id: QuickId) => {
    const s = useApp.getState(), t: ThemeId = theme === "random" ? THEME_IDS[Math.floor(Math.random() * THEME_IDS.length)] : theme;
    const T0 = performance.now(), next = quickScene(id, t, s.doc.scene);
    s.setScene(next, `Quick scene: ${id} (${THEMES[t].label})`); s.select([]);
    s.say(`${QUICK.find((q) => q.id === id)!.label}, ${THEMES[t].label}: ${Object.keys(next.nodes).length} shapes generated in ${Math.round(performance.now() - T0)} ms`);
  };
  return (
    <div className="quick">
      <label className="prop"><span>Time of day</span><select className="quick-theme" value={theme} onChange={(e) => setTheme(e.target.value as ThemeId | "random")}><option value="random">Random</option>{THEME_IDS.map((t) => <option key={t} value={t}>{THEMES[t].label}</option>)}</select></label>
      <div className="row">{QUICK.map((q) => <button key={q.id} data-quick={q.id} onClick={() => make(q.id)}>{q.label}</button>)}</div>
      <div className="dim">Templates (generators + light setup; Campsite uses the 3/4 ground)</div>
      <div className="grid2 templates">{TEMPLATES.map((t) => <button key={t.id} data-template={t.id} title={t.note} onClick={() => { const s = useApp.getState(), T0 = performance.now(), next = t.build(s.doc.scene); s.setScene(next, "Template: " + t.label); s.select([]); s.say(`${t.label}: ${Object.keys(next.nodes).length} shapes in ${Math.round(performance.now() - T0)} ms`); }}>{t.label}</button>)}</div>
      <button className="reroll-all" onClick={() => { const s = useApp.getState(); s.setScene(rerollAll(s.doc.scene), "Reroll everything"); }}>🎲 Reroll all generators</button>
      <div className="dim">Asset templates: draw your own house, road, mountain… in ready layers (opens in a new tab), ⤓ Save as SVG, then import it into the library (Generators → its category → Import SVG): each layer can be switched On / Off / Mix</div>
      <div className="grid2 asset-templates">{ASSET_TEMPLATES.map((t) => <button key={t.id} data-asset-template={t.id} title={t.note} onClick={() => openAssetTemplate(t.id)}>📐 {t.label}</button>)}</div>
      <button className="svg-save" title="Save this document as an SVG: each layer becomes an SVG group (hidden layers kept, marked), guides left out" onClick={() => void saveSVG()}>⤓ Save as SVG (layers)</button>
      <p className="dim">Replaces the scene (Ctrl+Z brings it back). Every part stays a generator: select a tree to reroll, recolour or lock it.</p>
    </div>
  );
}
if (typeof window !== "undefined") (window as unknown as { __t2showAsset?: (a: string) => void }).__t2showAsset = showAsset;      // test hook: open the category of an asset

// gradient tint over the generator's items (phase 3): across the whole generator or within each item, at an angle, mixed by an amount
function GradTint({ g, set }: { g: GenGrad | undefined; set: (g: GenGrad | undefined, what: string) => void }) {
  const G = g ?? { ...defaultGrad(), on: false };
  const up = (p: Partial<GenGrad>, what: string) => set({ ...G, ...p }, what);
  return <div className="gen-grad">
    <label className="prop chk"><input type="checkbox" className="gen-grad-on" checked={G.on} onChange={(e) => up({ on: e.target.checked }, "gradient tint")} /><span>Gradient tint</span></label>
    {G.on ? <>
      <div className="row gen-grad-mode"><button className={"gen-grad-all" + (G.mode === "all" ? " on" : "")} title="One gradient across all the items (e.g. warm in front, cool far away)" onClick={() => up({ mode: "all" }, "gradient across all")}>Across all</button>
        <button className={"gen-grad-each" + (G.mode === "each" ? " on" : "")} title="The gradient inside each item (e.g. light tops, dark bases)" onClick={() => up({ mode: "each" }, "gradient each")}>Each item</button></div>
      <label className="prop slider"><span>Angle°</span><input type="range" className="gen-grad-angle" min={0} max={359} value={G.angle} onChange={(e) => up({ angle: +e.target.value }, "gradient angle")} /><code>{G.angle}</code></label>
      <label className="prop slider"><span>Amount</span><input type="range" className="gen-grad-amt" min={0} max={1} step={0.01} value={G.amount} onChange={(e) => up({ amount: +e.target.value }, "gradient amount")} /><code>{G.amount.toFixed(2)}</code></label>
      <div className="row">{G.stops.map((st, i) => <input key={i} type="color" className="gen-grad-c" data-i={i} value={st.color.slice(0, 7)} onChange={(e) => up({ stops: G.stops.map((q, k) => (k === i ? { ...q, color: e.target.value } : q)) }, "gradient colour")} />)}</div>
    </> : null}
  </div>;
}
// "falls on": the shadow only shows on that object (a chair, a table, the floor) - clipped to its shape
export function OntoPick({ value, onPick, below }: { value?: string; onPick: (id: string) => void; below?: boolean }) {
  const sc = useApp((st) => st.doc.scene), opts = Object.values(sc.nodes).filter((n) => !n.parent || sc.root.includes(n.parent)).filter((n) => !(n.kind === "shape" && n.name.endsWith("cast shadow"))).slice(0, 300);
  return <label className="prop" title="The shadow only falls on this object (clipped to its shape) - e.g. a cup's shadow on the table, not on the floor"><span>Falls on</span>
    <select className="shadow-onto" value={value ?? ""} onChange={(e) => onPick(e.target.value)}><option value="">everything (ground)</option>{below ? <option value="@below">the object below it (auto)</option> : null}{opts.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select></label>;
}

// round 8f: open a category template in a new tab, save the current document as an SVG with its layers
export function openAssetTemplate(id: string) {
  const t = ASSET_TEMPLATES.find((q) => q.id === id); if (!t) return;
  const s = useApp.getState(), d = buildAssetTemplate(t, Math.floor(Math.random() * 1e6) + 1);
  s.newTab(d); s.select([]);
  requestAnimationFrame(() => { const vp = document.querySelector(".t2-viewport") as HTMLElement | null, W = vp?.clientWidth ?? 1200, H = vp?.clientHeight ?? 700; useApp.getState().setView({ cx: t.w / 2, cy: t.h / 2, zoom: Math.max(0.05, Math.min((W - 60) / t.w, (H - 60) / t.h)) }); });
  s.say(`${t.label} template: ${t.layers().length} layers (see the Scene list; hidden ones are variants). Draw in them, then ⤓ Save as SVG and import it`);
}
