// Illustrator-style Appearance panel: a stack of fills and strokes.
import { newFill, newStroke, PROFILES, type AppearanceItem, type ArrowType, type FillStyle, type Paint, type StrokeStyle } from "../vector/stroke";
import { ColorPick } from "./ColorPick";
import { paintAt, widthsAt, type PaintKey } from "../vector/animate";
import { usePanelStore, useStore } from "./store";

type Upd<T> = (fn: (x: T) => void) => void;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="prop"><span className="lbl">{label}</span>{children}</div>;
}
function NumIn({ value, min, max, step = 1, onChange }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  return (
    <>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <input type="number" className="num" step={step} value={Math.round(value * 100) / 100} onChange={(e) => { const v = Number(e.target.value); if (!isNaN(v)) onChange(v); }} />
    </>
  );
}
function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <div className="seg">{options.map(([v, l]) => <button key={v} className={value === v ? "on" : ""} title={v} onClick={() => onChange(v)}>{l}</button>)}</div>;
}

export function PaintEditor({ paint, onChange }: { paint: Paint; onChange: (p: Paint) => void }) {
  const kind = paint.type;
  const setKind = (k: Paint["type"]) => {
    if (k === kind) return;
    if (k === "solid") onChange({ type: "solid", color: paint.type === "solid" ? paint.color : paint.stops[0].c });
    else onChange({ type: k, angle: paint.type === "solid" ? 0 : paint.angle, stops: paint.type === "solid" ? [{ o: 0, c: paint.color }, { o: 1, c: "#ff7a3d" }] : paint.stops });
  };
  return (
    <>
      <Row label="Paint"><Seg value={kind} options={[["solid", "Solid"], ["linear", "Linear"], ["radial", "Radial"]]} onChange={setKind} /></Row>
      {paint.type === "solid" && <Row label="Colour"><ColorPick value={paint.color} onChange={(e) => onChange({ type: "solid", color: e.target.value })} /></Row>}
      {paint.type !== "solid" && (
        <>
          {paint.type === "linear" && <Row label="Angle°"><NumIn value={paint.angle} min={-180} max={180} onChange={(v) => onChange({ ...paint, angle: v })} /></Row>}
          {paint.stops.map((st, i) => (
            <Row key={i} label={"Stop " + (i + 1)}>
              <ColorPick value={st.c} onChange={(e) => onChange({ ...paint, stops: paint.stops.map((x, j) => (j === i ? { ...x, c: e.target.value } : x)) })} />
              <input type="range" min={0} max={1} step={0.01} value={st.o} onChange={(e) => onChange({ ...paint, stops: paint.stops.map((x, j) => (j === i ? { ...x, o: Number(e.target.value) } : x)) })} />
              {paint.stops.length > 2 && <button className="mini" onClick={() => onChange({ ...paint, stops: paint.stops.filter((_, j) => j !== i) })}>×</button>}
            </Row>
          ))}
          <button className="mini" onClick={() => onChange({ ...paint, stops: [...paint.stops, { o: 0.5, c: "#ffffff" }] })}>+ Stop</button>
        </>
      )}
    </>
  );
}

const ARROWS: ArrowType[] = ["none", "triangle", "open", "circle", "square", "bar"];

export function StrokeEditor({ st, upd }: { st: StrokeStyle; upd: Upd<StrokeStyle> }) {
  const prof = PROFILES.find((p) => JSON.stringify(p.pts) === JSON.stringify(st.widths));
  const dashes = st.dash.length ? st.dash : [];
  return (
    <div className="item-editor">
      <PaintEditor paint={st.paint} onChange={(p) => upd((x) => { x.paint = p; })} />
      {st.paint.type !== "solid" && <Row label="Gradient"><Seg value={st.gradientMode} options={[["within", "Within"], ["along", "Along"]]} onChange={(v) => upd((x) => { x.gradientMode = v; })} /></Row>}
      <Row label="Weight"><NumIn value={st.width} min={0} max={80} step={0.5} onChange={(v) => upd((x) => { x.width = v; })} /></Row>
      <Row label="Opacity"><NumIn value={st.opacity} min={0} max={1} step={0.01} onChange={(v) => upd((x) => { x.opacity = v; })} /></Row>
      <Row label="Cap"><Seg value={st.cap} options={[["butt", "▏Butt"], ["round", "◖Round"], ["square", "▮Square"]]} onChange={(v) => upd((x) => { x.cap = v; })} /></Row>
      <Row label="Corner"><Seg value={st.join} options={[["miter", "Miter"], ["round", "Round"], ["bevel", "Bevel"]]} onChange={(v) => upd((x) => { x.join = v; })} /></Row>
      {st.join === "miter" && <Row label="Miter limit"><NumIn value={st.miter} min={1} max={20} step={0.5} onChange={(v) => upd((x) => { x.miter = v; })} /></Row>}
      <Row label="Align"><Seg value={st.align} options={[["center", "Center"], ["inside", "Inside"], ["outside", "Outside"]]} onChange={(v) => upd((x) => { x.align = v; })} /></Row>
      <Row label="Profile">
        <select value={prof ? prof.name : "custom"} onChange={(e) => { const p = PROFILES.find((q) => q.name === e.target.value); if (p) upd((x) => { x.widths = p.pts.map((w) => ({ ...w })); }); }}>
          {PROFILES.map((p) => <option key={p.name}>{p.name}</option>)}
          {!prof && <option value="custom">Custom ({st.widths.length} width points)</option>}
        </select>
        <button className="mini" title="Flip profile" onClick={() => upd((x) => { x.widths = x.widths.map((w) => ({ u: 1 - w.u, l: w.r, r: w.l })); })}>⇄</button>
      </Row>
      <WidthAnim st={st} upd={upd} />
      {st.widths.length > 0 && (
        <div className="widthpts">
          {st.widths.slice().sort((a, b) => a.u - b.u).map((w, i) => (
            <span key={i} className="wp">{Math.round(w.u * 100)}%: {w.l.toFixed(2)}{w.l !== w.r ? "/" + w.r.toFixed(2) : ""}
              <button className="mini" title="Delete width point" onClick={() => upd((x) => { const idx = x.widths.findIndex((q) => q.u === w.u); if (idx >= 0) x.widths.splice(idx, 1); })}>×</button></span>
          ))}
        </div>
      )}
      <Row label="Brush"><Seg value={st.brush.type} options={[["basic", "Basic"], ["calligraphic", "Calligraphic"]]} onChange={(v) => upd((x) => { x.brush.type = v; })} /></Row>
      {st.brush.type === "calligraphic" && (
        <>
          <Row label="Nib angle°"><NumIn value={st.brush.angle} min={-90} max={90} onChange={(v) => upd((x) => { x.brush.angle = v; })} /></Row>
          <Row label="Roundness"><NumIn value={st.brush.roundness} min={0.05} max={1} step={0.01} onChange={(v) => upd((x) => { x.brush.roundness = v; })} /></Row>
        </>
      )}
      <Row label="Dashes">
        <label className="check"><input type="checkbox" checked={dashes.length > 0} onChange={(e) => upd((x) => { x.dash = e.target.checked ? [12, 8] : []; })} /> on</label>
        {dashes.length > 0 && <label className="check"><input type="checkbox" checked={st.dashAlign} onChange={(e) => upd((x) => { x.dashAlign = e.target.checked; })} /> align to corners</label>}
      </Row>
      {dashes.length > 0 && (
        <Row label="Dash / gap">
          {[0, 1, 2, 3].map((i) => (
            <input key={i} type="number" className="num tiny" placeholder={i % 2 ? "gap" : "dash"} value={dashes[i] ?? ""} onChange={(e) => upd((x) => {
              const d = x.dash.slice(); const v = Number(e.target.value);
              if (e.target.value === "" || isNaN(v)) d.length = Math.min(d.length, i); else d[i] = v;
              x.dash = d.filter((q) => q !== undefined);
            })} />
          ))}
        </Row>
      )}
      <Row label="Arrows">
        <select value={st.start.type} onChange={(e) => upd((x) => { x.start.type = e.target.value as ArrowType; })} title="Start">{ARROWS.map((a) => <option key={a}>{a}</option>)}</select>
        <select value={st.end.type} onChange={(e) => upd((x) => { x.end.type = e.target.value as ArrowType; })} title="End">{ARROWS.map((a) => <option key={a}>{a}</option>)}</select>
      </Row>
      {(st.start.type !== "none" || st.end.type !== "none") && <Row label="Arrow scale"><NumIn value={st.end.scale} min={0.3} max={4} step={0.05} onChange={(v) => upd((x) => { x.end.scale = v; x.start.scale = v; })} /></Row>}
    </div>
  );
}

// a paint with keyframes: shows / edits the paint at the playhead
export function AnimPaint({ paint, keys, onChange, label = "Colour anim" }: { paint: Paint; keys?: PaintKey[]; onChange: (p: Paint, keys: PaintKey[] | undefined) => void; label?: string }) {
  const t = usePanelStore().time;
  const on = !!keys?.length;
  const cur = paintAt(paint, keys, t);
  const at = keys?.find((k) => Math.abs(k.t - t) < 1e-3);
  const upsert = (p: Paint) => [...(keys || []).filter((k) => Math.abs(k.t - t) > 1e-3), { t, paint: p, ease: "smooth" as const }].sort((a, b) => a.t - b.t);
  return (
    <>
      <PaintEditor paint={cur} onChange={(p) => onChange(on ? paint : p, on ? upsert(p) : keys)} />
      <Row label={label}>
        <button className={"watch" + (on ? " on" : "")} title={on ? "Stop animating the colour (keeps the current one)" : "Animate the colour / gradient (e.g. solid skin to a blush gradient)"} onClick={() => onChange(cur, on ? undefined : [{ t, paint: cur, ease: "smooth" }])}>⏱</button>
        <button className={"key" + (at ? " on" : "")} title={at ? "Remove the colour key at the playhead" : "Key the current colour at the playhead"} onClick={() => { if (at) { const rest = (keys || []).filter((k) => k !== at); onChange(rest.length ? paint : cur, rest.length ? rest : undefined); } else onChange(paint, upsert(cur)); }}>◆</button>
        <span className="hint">{on ? keys!.length + " colour keys" : "off"}</span>
      </Row>
    </>
  );
}
export function FillEditor({ fl, upd }: { fl: FillStyle; upd: Upd<FillStyle> }) {
  return (
    <div className="item-editor">
      <AnimPaint paint={fl.paint} keys={fl.paintKeys} onChange={(p, k) => upd((x) => { x.paint = p; x.paintKeys = k; })} />
      <Row label="Opacity"><NumIn value={fl.opacity} min={0} max={1} step={0.01} onChange={(v) => upd((x) => { x.opacity = v; })} /></Row>
      <Row label="Rule"><Seg value={fl.rule} options={[["nonzero", "Non-zero"], ["evenodd", "Even-odd"]]} onChange={(v) => upd((x) => { x.rule = v; })} /></Row>
    </div>
  );
}

function label(it: AppearanceItem) {
  if (it.kind === "fill") return "Fill";
  return "Stroke " + it.width + "pt" + (it.widths.length ? " · width" : "") + (it.brush.type === "calligraphic" ? " · nib" : "") + (it.dash.length ? " · dashed" : "");
}
function swatch(p: Paint) { return p.type === "solid" ? p.color : `linear-gradient(90deg, ${p.stops.map((s) => s.c).join(",")})`; }

// The stack editor. Items are shown top-first like Illustrator.
export function AppearanceEditor({ items, onChange, active, setActive, allowFill = true }: { items: AppearanceItem[]; onChange: (items: AppearanceItem[]) => void; active: number; setActive: (i: number) => void; allowFill?: boolean }) {
  const cur = active >= 0 && active < items.length ? active : items.length - 1;
  const upd = (i: number, fn: (x: AppearanceItem) => void) => { const next = JSON.parse(JSON.stringify(items)) as AppearanceItem[]; fn(next[i]); onChange(next); };
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= items.length) return; const n = items.slice(); [n[i], n[j]] = [n[j], n[i]]; onChange(n); setActive(j); };
  const order = items.map((_, i) => i).reverse();
  return (
    <div className="appearance">
      <div className="ap-list">
        {order.map((i) => (
          <div key={i} className={"ap-item" + (i === cur ? " sel" : "")} onClick={() => setActive(i)}>
            <input type="checkbox" checked={items[i].on} onChange={(e) => upd(i, (x) => { x.on = e.target.checked; })} onClick={(e) => e.stopPropagation()} />
            <span className="sw" style={{ background: swatch(items[i].paint) }} />
            <span className="nm">{label(items[i])}</span>
            <button className="mini" title="Move up" onClick={(e) => { e.stopPropagation(); move(i, 1); }}>▲</button>
            <button className="mini" title="Move down" onClick={(e) => { e.stopPropagation(); move(i, -1); }}>▼</button>
            <button className="mini" title="Duplicate" onClick={(e) => { e.stopPropagation(); const n = items.slice(); n.splice(i + 1, 0, JSON.parse(JSON.stringify(items[i]))); onChange(n); setActive(i + 1); }}>⧉</button>
            <button className="mini" title="Delete" onClick={(e) => { e.stopPropagation(); onChange(items.filter((_, j) => j !== i)); setActive(-1); }}>×</button>
          </div>
        ))}
      </div>
      <div className="presets">
        <button onClick={() => { onChange([...items, newStroke("#141414", 6)]); setActive(items.length); }}>+ Stroke</button>
        {allowFill && <button onClick={() => { onChange([newFill("#ffffff"), ...items]); setActive(0); }}>+ Fill</button>}
      </div>
      {items[cur] && items[cur].kind === "stroke" && <StrokeEditor st={items[cur] as StrokeStyle} upd={(fn) => upd(cur, (x) => {
        // animated width points: edits go to the key at the playhead
        const st = x as StrokeStyle, anim = !!st.widthKeys?.length, now = useStore.getState().time;
        if (anim) st.widths = widthsAt(st, now);
        const before = JSON.stringify(st.widths);
        (fn as (x: AppearanceItem) => void)(st);
        if (anim && st.widthKeys?.length && JSON.stringify(st.widths) !== before) st.widthKeys = [...st.widthKeys.filter((k) => Math.abs(k.t - now) > 1e-3), { t: now, widths: st.widths.map((w) => ({ ...w })) }].sort((a, b) => a.t - b.t);
      })} />}
      {items[cur] && items[cur].kind === "fill" && <FillEditor fl={items[cur] as FillStyle} upd={(fn) => upd(cur, fn as (x: AppearanceItem) => void)} />}
    </div>
  );
}

// width points over time (stopwatch + key at playhead), e.g. a bicep pump
function WidthAnim({ st, upd }: { st: StrokeStyle; upd: Upd<StrokeStyle> }) {
  const t = usePanelStore().time;
  const keys = st.widthKeys || [];
  const on = keys.length > 0;
  const at = keys.find((k) => Math.abs(k.t - t) < 1e-3);
  return (
    <Row label="Width anim">
      <button className={"watch" + (on ? " on" : "")} title={on ? "Stop animating the width points (keeps the current shape)" : "Animate the width points: edit them at different times (Width tool or profiles)"}
        onClick={() => upd((x) => { if (x.widthKeys?.length) { x.widths = widthsAt(x, t); x.widthKeys = undefined; } else x.widthKeys = [{ t, widths: x.widths.map((w) => ({ ...w })) }]; })}>⏱</button>
      <button className={"key" + (at ? " on" : "")} title={at ? "Remove the width key at the playhead" : "Key the current width points at the playhead"}
        onClick={() => upd((x) => {
          const cur = widthsAt(x, t);
          if (at) { x.widthKeys = (x.widthKeys || []).filter((k) => Math.abs(k.t - t) > 1e-3); if (!x.widthKeys.length) { x.widthKeys = undefined; x.widths = cur; } }
          else { x.widthKeys = [...(x.widthKeys || []).filter((k) => Math.abs(k.t - t) > 1e-3), { t, widths: cur.map((w) => ({ ...w })) }].sort((a, b) => a.t - b.t); }
        })}>◆</button>
      <span className="hint">{on ? keys.length + " width keys · edit at the playhead" : "off"}</span>
    </Row>
  );
}
