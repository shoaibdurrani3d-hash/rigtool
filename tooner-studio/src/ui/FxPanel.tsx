// Effect settings of an object: sprite-sheet playback, blending, and the particle editor
// (every value, presets, save to the library).
import type { PropLayer } from "../engine/types";
import { FX_PRESETS, type ParticleDef } from "../engine/particles";
import { Check, Num } from "./controls";
import { ColorPick } from "./ColorPick";
import { usePanelStore } from "./store";
import { assetId, saveAsset } from "./assetLib";

const SHAPES: ParticleDef["shape"][] = ["dot", "soft", "spark", "drop", "square", "star", "ring", "shard"];
export default function FxPanel({ L }: { L: PropLayer }) {
  const s = usePanelStore();
  const upd = (fn: (l: PropLayer) => void) => s.updateLayer(L.id, (l) => fn(l as PropLayer));
  const img = L.items.find((q) => q.kind === "image");
  const F = L.fx, S = L.sheet;
  const fx = (patch: Partial<ParticleDef>) => upd((l) => { if (l.fx) l.fx = { ...l.fx, ...patch }; });
  const n = (label: string, k: keyof ParticleDef, min: number, max: number, step = 1) => <Num label={label} value={F![k] as number} min={min} max={max} step={step} onChange={(v) => fx({ [k]: v } as Partial<ParticleDef>)} />;
  const setSheet = (patch: Partial<NonNullable<PropLayer["sheet"]>>) => upd((l) => {
    const it = l.items.find((q) => q.kind === "image"); if (!it || it.kind !== "image") return;
    const cur = l.sheet || { cols: 1, rows: 1, frames: 1, fps: 12, loop: true }, nx = { ...cur, ...patch };
    nx.cols = Math.max(1, Math.round(nx.cols)); nx.rows = Math.max(1, Math.round(nx.rows));
    if (patch.cols !== undefined || patch.rows !== undefined) nx.frames = nx.cols * nx.rows;
    nx.frames = Math.max(1, Math.min(nx.cols * nx.rows, Math.round(nx.frames)));
    l.sheet = nx; l.w = it.w / nx.cols; l.h = it.h / nx.rows;
  });
  async function toLibrary() {
    const name = L.name || "Effect";                     // saved under the object's name (rename it above first)
    let thumb: string | undefined;
    if (img && img.kind === "image" && !S) thumb = img.src.length < 400000 ? img.src : undefined;
    await saveAsset({ id: assetId(), name, kind: F ? "fx" : S ? "sheet" : "object", items: F ? [] : L.items, w: S ? L.w * S.cols : L.w, h: S ? L.h * S.rows : L.h, sheet: S, blend: L.blend, fx: F ? { ...F, name } : undefined, thumb });
    s.setLibTab("obj");
  }
  return (
    <>
      <h5>{F ? "Particle effect" : "Effect"}</h5>
      {(F || S) && <div className="prop"><span className="lbl">Starts at</span><b style={{ flex: 1 }}>f {Math.round((L.start || 0) * s.project.fps)}</b><button className="mini" onClick={() => upd((l) => { l.start = s.time; })} title="Start (or restart) the effect at the playhead">Start at playhead</button></div>}
      {!F && <div className="prop"><span className="lbl">Blend</span><select value={L.blend || "normal"} onChange={(e) => upd((l) => { l.blend = e.target.value as PropLayer["blend"]; })} title="Add / Screen make black backgrounds disappear (fire, flashes, stock explosions)"><option value="normal">Normal</option><option value="add">Add (glow)</option><option value="screen">Screen (black = clear)</option><option value="multiply">Multiply (white = clear)</option></select></div>}
      {!F && img && <>
        <Check label="Sprite sheet (animated frames)" value={!!S} onChange={(v) => { if (v) setSheet({}); else upd((l) => { const it = l.items.find((q) => q.kind === "image"); l.sheet = undefined; if (it && it.kind === "image") { l.w = it.w; l.h = it.h; } }); }} />
        {S && <>
          <Num label="Columns" value={S.cols} min={1} max={32} step={1} onChange={(v) => setSheet({ cols: v })} />
          <Num label="Rows" value={S.rows} min={1} max={32} step={1} onChange={(v) => setSheet({ rows: v })} />
          <Num label="Frames used" value={S.frames} min={1} max={S.cols * S.rows} step={1} onChange={(v) => setSheet({ frames: v })} />
          <Num label="Speed (fps)" value={S.fps} min={1} max={60} step={1} onChange={(v) => setSheet({ fps: v })} />
          <Check label="Loop (off = play once, then hide)" value={S.loop} onChange={(v) => setSheet({ loop: v })} />
        </>}
      </>}
      {F && <>
        <div className="prop"><span className="lbl">Preset</span><select value={FX_PRESETS.some((p) => p.name === F.name) ? F.name : ""} onChange={(e) => { const p = FX_PRESETS.find((q) => q.name === e.target.value); if (p) upd((l) => { l.fx = { ...p, seed: l.fx?.seed || 1 }; }); }}><option value="">(custom)</option>{FX_PRESETS.map((p) => <option key={p.name}>{p.name}</option>)}</select></div>
        <h5>Emit</h5>
        {n("Per second", "rate", 0, 300)}{n("Burst at start", "burst", 0, 300)}{n("Emit for (s, 0 = always)", "dur", 0, 10, 0.05)}{n("Area", "area", 0, 600)}
        {n("Direction°", "angle", -180, 180)}{n("Spread°", "spread", 0, 360)}{n("Speed", "speed", 0, 1500)}{n("Speed variation", "speedVar", 0, 1, 0.01)}
        <h5>Life and physics</h5>
        {n("Life (s)", "life", 0.05, 6, 0.05)}{n("Life variation", "lifeVar", 0, 1, 0.01)}{n("Gravity", "gravity", -1500, 2500, 10)}{n("Drag", "drag", 0, 8, 0.05)}{n("Wind", "wind", -600, 600, 5)}
        <Check label="Bounce on a floor" value={F.ground !== null} onChange={(v) => fx({ ground: v ? 100 : null })} />
        {F.ground !== null && <>{n("Floor height", "ground", -400, 800)}{n("Bounciness", "bounce", 0, 1, 0.01)}</>}
        <h5>Look</h5>
        <div className="prop"><span className="lbl">Shape</span><select value={F.shape} onChange={(e) => fx({ shape: e.target.value as ParticleDef["shape"] })}>{SHAPES.map((q) => <option key={q}>{q}</option>)}</select></div>
        {n("Size at birth", "size0", 0.5, 300, 0.5)}{n("Size at the end", "size1", 0.5, 300, 0.5)}{n("Size variation", "sizeVar", 0, 1, 0.01)}{n("Spin°/s", "spin", 0, 1080, 5)}
        <div className="prop"><span className="lbl">Colour</span><ColorPick value={F.color0} onChange={(e) => fx({ color0: e.target.value })} /><span>→</span><ColorPick value={F.color1} onChange={(e) => fx({ color1: e.target.value })} /></div>
        {n("Opacity at birth", "op0", 0, 1, 0.01)}{n("Opacity at the end", "op1", 0, 1, 0.01)}
        <div className="prop"><span className="lbl">Blend</span><select value={F.blend} onChange={(e) => fx({ blend: e.target.value as ParticleDef["blend"] })}><option value="normal">Normal</option><option value="add">Add (glow)</option><option value="screen">Screen</option><option value="multiply">Multiply</option></select></div>
        <div className="presets"><button onClick={() => fx({ seed: 1 + Math.floor(Math.random() * 999) })} title="A different random pattern">Shuffle</button></div>
      </>}
      <div className="presets"><button onClick={toLibrary} title="Keep this object / effect (with its settings) in your library for other projects">Save to library…</button></div>
    </>
  );
}
