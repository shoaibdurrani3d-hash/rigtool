// Environment panel parts for Stage 2: nature library (thumbnails), generator editor (reroll / variation / colours / lock / bake),
// scene wind, quick scenes. Every change is one undo step; slider drags merge into one.
import { useEffect, useRef, useState } from "react";
import type { AssetId, GenSpec, GroupNode, ShadowSpec, Wind } from "../core/types";
import { useApp } from "../ui/store";
import { ASSET_LIST, ASSETS } from "./assets";
import { bake, buildVariant, DEFAULT_SHADOW, defaultSpec, genOf, lockItems, regenerate, reroll, rerollAll, unlockAll } from "./generate";
import { sym } from "./symbols";
import { quickScene, QUICK, type QuickId } from "./quick";
import { THEME_IDS, THEMES, themeColors, type ThemeId } from "./themes";
import { drawItem, lib } from "./tools";

function Thumb({ asset, theme }: { asset: AssetId; theme: ThemeId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, dpr = window.devicePixelRatio || 1, S = 46;
    c.width = S * dpr; c.height = S * dpr;
    const x = c.getContext("2d")!; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, S, S);
    const m = ASSETS[asset], sp = { ...defaultSpec(asset, "single", themeColors(asset, theme)), seed: 3 };
    if (m.kind === "layer") { const it = buildVariant(sp, 0, 200, 140, asset === "sky" ? 0 : 1, asset === "sky" ? 1 : 2); x.save(); x.beginPath(); x.rect(0, 0, S, S); x.clip(); drawItem(x, it, 0, S, S / 200); x.restore(); return; }
    const it = buildVariant(sp, 0), h = it.h || m.size, s = (S * 0.82) / Math.max(h, m.size * 0.6);
    drawItem(x, it, S / 2, asset === "moon" || asset === "stars" ? S / 2 + h * s / 2 : S - 4, asset === "stars" ? 3 : s);
  }, [asset, theme]);
  return <canvas ref={ref} style={{ width: 46, height: 46 }} />;
}

export function Library() {
  const [, tick] = useState(0), up = () => tick((x) => x + 1);
  const tool = useApp((s) => s.tool);
  return (
    <div className="lib">
      <div className="lib-grid">{ASSET_LIST.map((a) => (
        <button key={a.id} data-asset={a.id} className={"lib-item" + (lib.asset === a.id ? " on" : "")} title={a.label} onClick={() => { lib.asset = a.id; up(); if (!["place", "area", "brush", "path", "shift", "scrunch", "size", "spin", "screen"].includes(useApp.getState().tool)) useApp.setState({ tool: a.kind === "layer" ? "area" : "place" }); }}>
          <Thumb asset={a.id} theme={lib.theme} /><span>{a.label}</span>
        </button>))}</div>
      <label className="prop"><span>Colours</span><select className="lib-theme" value={lib.theme} onChange={(e) => { lib.theme = e.target.value as ThemeId; up(); }}>{THEME_IDS.map((t) => <option key={t} value={t}>{THEMES[t].label}</option>)}</select></label>
      <label className="prop"><span>Size</span><input type="range" min={0.3} max={3} step={0.05} value={lib.scale} onChange={(e) => { lib.scale = +e.target.value; up(); }} /><code>{lib.scale.toFixed(2)}×</code></label>
      {tool === "path" ? <>
        <div className="dim">Path scatter: where the items go</div>
        <Seg cls="path-mode" value={lib.pathMode} options={[["on", "On the path"], ["under", "Under"], ["above", "Above"], ["fill", "Fill shape"]]} onPick={(v) => { lib.pathMode = v; up(); }} />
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
  const g: GroupNode | null = sel.length ? genOf(scene, sel[0]) : null;
  if (!g || !g.gen) return null;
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
      <h4>Generator: {g.name}</h4>
      <div className="dim">{m.label} · {sp.mode} · {items} item{items === 1 ? "" : "s"}{lockedN ? ` · ${lockedN} locked` : ""}</div>
      <div className="row">
        <button className="gen-reroll" title="New random seed: a different result (locked items stay)" onClick={() => setScene(reroll(S().doc.scene, g.id), "Reroll " + g.name)}>🎲 Reroll</button>
        <label className="prop seed"><span>Seed</span><input type="number" value={sp.seed} onChange={(e) => set({ seed: Math.floor(+e.target.value) || 0 }, "seed")} /></label>
      </div>
      {m.kind === "item" ? range("size", "Size", Math.round(m.size * 0.2), Math.round(m.size * 4), 1, sp.size, (v) => ({ size: v })) : null}
      {m.kind === "item" ? range("variation", "Variation", 0, 1, 0.01, sp.variation, (v) => ({ variation: v })) : null}
      {sp.mode === "area" && m.kind === "item" ? <>
        {range("density", "Density", m.density * 0.1, m.density * 5, m.density / 50, sp.density ?? m.density, (v) => ({ density: v }))}
        {range("cluster", "Clusters", 0, 1, 0.01, sp.cluster ?? 0, (v) => ({ cluster: v }))}
        {!m.flat ? range("persp", "Far size", 0.2, 1, 0.01, Number(opt("persp", 0.5)), (v) => ({ opts: { ...sp.opts, persp: v } })) : null}
      </> : null}
      {m.kind === "layer" && sp.asset !== "sky" ? range("layers", "Layers", 1, 4, 1, Number(opt("layers", 1)), (v) => ({ opts: { ...sp.opts, layers: v } })) : null}
      {sp.asset === "hills" ? range("amp", "Roll", 0.05, 0.9, 0.01, Number(opt("amp", 0.55)), (v) => ({ opts: { ...sp.opts, amp: v } })) : null}
      {sp.asset === "pine" || sp.asset === "mountains" ? <label className="prop"><span>Snow</span><input type="checkbox" className="gen-snow" checked={!!opt("snow", sp.asset === "mountains")} onChange={(e) => set({ opts: { ...sp.opts, snow: e.target.checked } }, "snow")} /></label> : null}
      {sp.asset === "moon" ? <label className="prop"><span>Sun</span><input type="checkbox" checked={!!opt("sun", false)} onChange={(e) => set({ opts: { ...sp.opts, sun: e.target.checked } }, "sun")} /></label> : null}
      {sp.asset === "rock" ? <label className="prop"><span>Style</span><select value={String(opt("style", "mixed"))} onChange={(e) => set({ opts: { ...sp.opts, style: e.target.value } }, "style")}><option value="mixed">Mixed</option><option value="round">Round</option><option value="faceted">Faceted</option></select></label> : null}
      {m.kind === "item" ? <><div className="dim">Edges</div>
        <Seg cls="gen-edges" value={sp.edges ?? "smooth"} options={[["smooth", "Smooth"], ["rough", "Rough"], ["sharp", "Sharp"]]} onPick={(v) => set({ edges: v }, "edges")} />
        {sp.edges === "rough" || sp.edges === "sharp" ? range("edgeAmt", sp.edges === "rough" ? "Roughness" : "Facet size", 0, 1, 0.01, sp.edgeAmt ?? 0.5, (v) => ({ edgeAmt: v })) : null}
        {sp.edges === "rough" ? range("edgeDetail", "Detail", 0, 1, 0.01, sp.edgeDetail ?? 0.5, (v) => ({ edgeDetail: v })) : null}</> : null}
      {m.kind === "item" && !m.flat ? <ShadowEditor sh={sp.shadow ?? { ...DEFAULT_SHADOW, type: "off" }} onSet={(shadow, what) => set({ shadow }, what)} /> : null}
      {sp.edits && Object.keys(sp.edits).length ? <button className="gen-clear-edits" onClick={() => set({ edits: undefined }, "clear edits")}>Undo symbol edits ({Object.keys(sp.edits).length} items)</button> : null}
      <div className="dim">Colours</div>
      <div className="swatches">{sp.colors.map((c, i) => <input key={i} type="color" data-gc={i} value={c} title={c} onChange={(e) => { const colors = [...sp.colors]; colors[i] = e.target.value; set({ colors }, "colour " + i); }} />)}</div>
      <label className="prop"><span>Theme</span><select className="gen-theme" value="" onChange={(e) => { if (e.target.value) set({ colors: themeColors(sp.asset, e.target.value as ThemeId) }, "theme"); }}><option value="">apply…</option>{THEME_IDS.map((t) => <option key={t} value={t}>{THEMES[t].label}</option>)}</select></label>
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
      <button className="reroll-all" onClick={() => { const s = useApp.getState(); s.setScene(rerollAll(s.doc.scene), "Reroll everything"); }}>🎲 Reroll all generators</button>
      <p className="dim">Replaces the scene (Ctrl+Z brings it back). Every part stays a generator: select a tree to reroll, recolour or lock it.</p>
    </div>
  );
}
