// Outliner + context-sensitive Inspector (nothing selected = scene, shapes = transform / shape / appearance / depth).
import { useState } from "react";
import { updateNodes } from "../core/doc";
import type { Blend, Geom, Id, Paint, SceneNode, ShapeNode, Stop } from "../core/types";
import { geomBox } from "../core/geom";
import { useApp } from "./store";

export function Outliner() {
  const scene = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), select = useApp((s) => s.select), setScene = useApp((s) => s.setScene);
  const [edit, setEdit] = useState<Id | null>(null);
  // groups fold: generators start folded (a forest has thousands of parts), plain groups start open
  const [fold, setFold] = useState<Record<Id, boolean>>({});
  const isOpen = (n: SceneNode) => fold[n.id] ?? !(n.kind === "group" && n.gen);
  const selSet = new Set(sel);
  const rows: { n: SceneNode; depth: number; count?: number; inSel?: boolean }[] = [];
  const walk = (ids: Id[], d: number) => { for (let i = ids.length - 1; i >= 0; i--) { const n = scene.nodes[ids[i]]; if (!n) continue;
    if (n.kind === "group") { const items = n.gen ? new Set(n.children.map((c) => (scene.nodes[c] as { gi?: number })?.gi)).size : n.children.length; rows.push({ n, depth: d, count: items, inSel: n.children.some((c) => selSet.has(c)) }); if (isOpen(n)) walk(n.children, d + 1); }
    else rows.push({ n, depth: d }); } };
  walk(scene.root, 0);
  const toggle = (id: Id, k: "visible" | "locked") => setScene(updateNodes(scene, [id], (n) => ({ ...n, [k]: !n[k] })), k === "visible" ? "Show / hide" : "Lock / unlock");
  return (
    <div className="t2-outliner">
      <h4>Scene <span className="dim">({rows.length})</span></h4>
      <div className="list">
        {rows.slice(0, 400).map(({ n, depth, count, inSel }) => (
          <div key={n.id} className={"row" + (selSet.has(n.id) ? " sel" : inSel ? " has-sel" : "")} style={{ paddingLeft: 6 + depth * 12 }} data-id={n.id}
            onClick={(e) => select([n.id], e.shiftKey ? "add" : e.ctrlKey || e.metaKey ? "toggle" : "set")} onDoubleClick={() => setEdit(n.id)}>
            <button className="mini" title="Show / hide" onClick={(e) => { e.stopPropagation(); toggle(n.id, "visible"); }}>{n.visible ? "◉" : "○"}</button>
            <button className="mini" title="Lock" onClick={(e) => { e.stopPropagation(); toggle(n.id, "locked"); }}>{n.locked ? "🔒" : "·"}</button>
            {n.kind === "group" ? <button className="mini fold" title={isOpen(n) ? "Fold" : "Unfold"} onClick={(e) => { e.stopPropagation(); setFold((f) => ({ ...f, [n.id]: !isOpen(n) })); }}>{isOpen(n) ? "▾" : "▸"}</button> : null}
            {edit === n.id ? <input autoFocus defaultValue={n.name} onBlur={(e) => { setEdit(null); if (e.target.value && e.target.value !== n.name) setScene(updateNodes(scene, [n.id], (q) => ({ ...q, name: e.target.value })), "Rename"); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEdit(null); }} />
              : <span className="nm">{n.name}{count !== undefined ? <span className="dim"> ({count})</span> : null}</span>}
          </div>
        ))}
        {rows.length > 400 ? <div className="dim">… {rows.length - 400} more</div> : null}
      </div>
    </div>
  );
}

// a number field: every change is one undo step, quick repeated changes of the same field merge (coalesce key)
function Num({ label, value, step = 1, min, max, onSet, mixed }: { label: string; value: number; step?: number; min?: number; max?: number; mixed?: boolean; onSet: (v: number) => void }) {
  return (
    <label className="prop"><span>{label}</span>
      <input type="number" step={step} min={min} max={max} value={mixed ? "" : Math.round(value * 100) / 100} placeholder={mixed ? "mixed" : undefined}
        onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) onSet(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v))); }} />
    </label>
  );
}
function Color({ label, value, onSet }: { label: string; value: string; onSet: (v: string) => void }) {
  return <label className="prop"><span>{label}</span><input type="color" value={value} onChange={(e) => onSet(e.target.value)} /><code>{value}</code></label>;
}

export function Inspector() {
  const scene = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), setScene = useApp((s) => s.setScene);
  const shapes = sel.map((id) => scene.nodes[id]).filter((n): n is ShapeNode => !!n && n.kind === "shape");
  const edit = (field: string, f: (n: ShapeNode) => ShapeNode) => setScene(updateNodes(scene, shapes.map((n) => n.id), (n) => (n.kind === "shape" ? f(n) : n)), "Edit " + field, "edit:" + field + ":" + sel.join(","));
  const grp = sel.length === 1 ? scene.nodes[sel[0]] : null;
  if (!shapes.length && grp && grp.kind === "group") {
    return (
      <div className="t2-inspector" data-context="group">
        <h4>{grp.name}</h4>
        <div className="dim">{grp.gen ? "Generator: its settings (reroll, size, shadow, edges, colours...) are in the Environment panel on the left." : "Group"} · {grp.children.length} shapes</div>
        <Num label="Opacity %" min={0} max={100} value={grp.opacity * 100} onSet={(v) => setScene(updateNodes(scene, [grp.id], (n) => ({ ...n, opacity: v / 100 })), "Group opacity", "gop:" + grp.id)} />
        <p className="dim">Delete removes the whole group.</p>
      </div>
    );
  }
  if (!shapes.length) {
    const f = scene.frame, setF = (p: Partial<typeof f>, k: string) => setScene({ ...scene, frame: { ...f, ...p } }, "Scene " + k, "frame:" + k);
    return (
      <div className="t2-inspector" data-context="scene">
        <h4>Scene</h4>
        <Num label="Width" value={f.w} min={16} max={8192} onSet={(w) => setF({ w }, "w")} />
        <Num label="Height" value={f.h} min={16} max={8192} onSet={(h) => setF({ h }, "h")} />
        <Color label="Background" value={f.bg} onSet={(bg) => setF({ bg }, "bg")} />
        <p className="dim">Select a shape to edit it. Shape tools: R rectangle, E ellipse, P polygon, S star (Environment mode).</p>
      </div>
    );
  }
  const a = shapes[0], all = <T,>(g: (n: ShapeNode) => T) => shapes.every((n) => g(n) === g(a));
  const t = (k: keyof ShapeNode["t"], label: string, step = 1) => <Num label={label} step={step} value={a.t[k]} mixed={!all((n) => n.t[k])} onSet={(v) => edit(label, (n) => ({ ...n, t: { ...n.t, [k]: v } }))} />;
  const g = a.geom, sameGeom = all((n) => n.geom.type);
  const gNum = (k: string, label: string, min = 0) => <Num label={label} min={min} value={(g as unknown as Record<string, number>)[k] ?? 0} mixed={!all((n) => (n.geom as unknown as Record<string, number>)[k])} onSet={(v) => edit(label, (n) => ({ ...n, geom: { ...n.geom, [k]: v } as Geom }))} />;
  return (
    <div className="t2-inspector" data-context="shape">
      <h4>{shapes.length === 1 ? a.name : shapes.length + " shapes"}</h4>
      {shapes.length === 1 ? <label className="prop"><span>Name</span><input value={a.name} onChange={(e) => edit("name", (n) => ({ ...n, name: e.target.value }))} /></label> : null}
      <h5>Transform</h5>
      {t("x", "X")}{t("y", "Y")}{t("rot", "Rotation")}{t("sx", "Scale X", 0.05)}{t("sy", "Scale Y", 0.05)}
      {sameGeom ? <><h5>Shape ({g.type})</h5>
        {g.type === "rect" ? <>{gNum("w", "Width")}{gNum("h", "Height")}{gNum("r", "Corner")}</> : null}
        {g.type === "ellipse" ? <>{gNum("rx", "Radius X")}{gNum("ry", "Radius Y")}</> : null}
        {g.type === "polygon" ? <>{gNum("sides", "Sides", 3)}{gNum("radius", "Radius")}{gNum("star", "Star inner", 0)}</> : null}
      </> : null}
      <h5>Fill</h5>
      <FillEditor shapes={shapes} edit={edit} />
      <h5>Stroke</h5>
      <label className="prop"><span>Stroke</span><input type="checkbox" checked={!!a.stroke} onChange={(e) => edit("stroke", (n) => ({ ...n, stroke: e.target.checked ? { color: n.stroke?.color || "#101018", width: n.stroke?.width || 4 } : null }))} /></label>
      {a.stroke ? <><Color label="Stroke colour" value={a.stroke.color} onSet={(c) => edit("stroke colour", (n) => ({ ...n, stroke: { width: n.stroke?.width ?? 4, color: c } }))} />
        <Num label="Stroke width" min={0} value={a.stroke.width} onSet={(w) => edit("stroke width", (n) => ({ ...n, stroke: { color: n.stroke?.color ?? "#101018", width: w } }))} /></> : null}
      <h5>Look</h5>
      <label className="prop"><span>Blend</span><select className="blend-sel" value={a.blend ?? "normal"} onChange={(e) => edit("blend", (n) => ({ ...n, blend: e.target.value === "normal" ? undefined : (e.target.value as Blend) }))}>
        {["normal", "multiply", "screen", "overlay", "add", "color"].map((m) => <option key={m} value={m}>{m}</option>)}</select></label>
      <label className="prop"><span>Glow</span><input type="checkbox" className="glow-on" checked={!!a.glow} onChange={(e) => edit("glow", (n) => ({ ...n, glow: e.target.checked ? { color: n.glow?.color ?? "#ffb050", size: n.glow?.size ?? 30, strength: n.glow?.strength ?? 1 } : null }))} /></label>
      {a.glow ? <><Color label="Glow colour" value={a.glow.color} onSet={(c) => edit("glow colour", (n) => ({ ...n, glow: { ...(n.glow ?? { size: 30, strength: 1 }), color: c } }))} />
        <Num label="Glow size" min={1} max={400} value={a.glow.size} onSet={(v) => edit("glow size", (n) => ({ ...n, glow: { ...(n.glow ?? { color: "#ffb050", strength: 1 }), size: v } }))} />
        <Num label="Glow strength" min={0} max={3} step={0.05} value={a.glow.strength} onSet={(v) => edit("glow strength", (n) => ({ ...n, glow: { ...(n.glow ?? { color: "#ffb050", size: 30 }), strength: v } }))} /></> : null}
      <Num label="Soft edge" min={0} max={200} value={a.blur ?? 0} mixed={!all((n) => n.blur ?? 0)} onSet={(v) => edit("soft edge", (n) => { const { blur: _b, ...rest } = n; return v > 0 ? { ...rest, blur: v } : rest; })} />
      <Num label="Opacity %" min={0} max={100} value={a.opacity * 100} mixed={!all((n) => n.opacity)} onSet={(v) => edit("opacity", (n) => ({ ...n, opacity: v / 100 }))} />
      <label className="prop depth-slider" title="0 = backdrop (fixed to the frame, no haze), 1 = main plane, above 1 = foreground (moves more with the camera)"><span>Depth</span>
        <input type="range" min={0} max={1.5} step={0.01} value={a.depth} onChange={(e) => edit("depth", (n) => ({ ...n, depth: +e.target.value }))} /><code>{a.depth.toFixed(2)}</code></label>
    </div>
  );
}

// fill editor: type (none / solid / linear / radial / freeform / pattern), colours, gradient stops, pattern settings. Handles: Gradient tool (G).
function FillEditor({ shapes, edit }: { shapes: ShapeNode[]; edit: (field: string, f: (n: ShapeNode) => ShapeNode) => void }) {
  const a = shapes[0], f = a.fill, type = f ? f.type : "none";
  const make = (t: string, n: ShapeNode): Paint | null => {
    const b = geomBox(n.geom), c0 = n.fill?.type === "solid" ? n.fill.color : "#4a7bc0", c1 = "#e9f0ff";
    const stops: Stop[] = n.fill && "stops" in n.fill ? n.fill.stops : [{ at: 0, color: c0 }, { at: 1, color: c1 }];
    if (t === "none") return null;
    if (t === "solid") return { type: "solid", color: stops[0]?.color ?? c0 };
    if (t === "linear") return { type: "linear", x0: 0, y0: b.y0, x1: 0, y1: b.y1, stops };
    if (t === "radial") return { type: "radial", cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, r: Math.max(b.x1 - b.x0, b.y1 - b.y0) / 2, stops };
    if (t === "freeform") return { type: "freeform", smooth: 0.5, points: [{ x: b.x0, y: b.y0, color: stops[0]?.color ?? c0 }, { x: b.x1, y: b.y0, color: c1 }, { x: (b.x0 + b.x1) / 2, y: b.y1, color: stops[stops.length - 1]?.color ?? "#f6c35b" }] };
    return { type: "pattern", kind: "dots", color: c1, bg: c0, scale: Math.max(4, (b.x1 - b.x0) / 12), angle: 0, size: 0.4 };
  };
  const setF = (label: string, g: (p: Paint) => Paint) => edit(label, (n) => (n.fill ? { ...n, fill: g(n.fill) } : n));
  return (
    <>
      <label className="prop"><span>Type</span><select className="fill-type" value={type} onChange={(e) => edit("fill type", (n) => ({ ...n, fill: make(e.target.value, n) }))}>
        {["none", "solid", "linear", "radial", "freeform", "pattern"].map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
      {f?.type === "solid" ? <Color label="Colour" value={f.color} onSet={(c) => setF("fill colour", () => ({ type: "solid", color: c }))} /> : null}
      {f && (f.type === "linear" || f.type === "radial") ? <div className="stops">
        {f.stops.map((s, i) => (
          <div className="stop" key={i}>
            <input type="color" value={s.color} onChange={(e) => setF("stop colour", (p) => ("stops" in p ? { ...p, stops: p.stops.map((q, k) => (k === i ? { ...q, color: e.target.value } : q)) } : p))} />
            <input type="number" min={0} max={100} value={Math.round(s.at * 100)} onChange={(e) => setF("stop position", (p) => ("stops" in p ? { ...p, stops: p.stops.map((q, k) => (k === i ? { ...q, at: Math.max(0, Math.min(100, +e.target.value)) / 100 } : q)) } : p))} />%
            {f.stops.length > 2 ? <button className="mini" onClick={() => setF("remove stop", (p) => ("stops" in p ? { ...p, stops: p.stops.filter((_, k) => k !== i) } : p))}>×</button> : null}
          </div>
        ))}
        <button className="add-stop" onClick={() => setF("add stop", (p) => ("stops" in p ? { ...p, stops: [...p.stops, { at: 0.5, color: p.stops[0]?.color ?? "#ffffff" }].sort((x, y) => x.at - y.at) } : p))}>+ stop</button>
        <p className="dim">Drag the handles with the Gradient tool (G).</p>
      </div> : null}
      {f?.type === "freeform" ? <><Num label="Smoothness" min={0} max={2} step={0.1} value={f.smooth ?? 0.5} onSet={(v) => setF("smoothness", (p) => (p.type === "freeform" ? { ...p, smooth: v } : p))} />
        <p className="dim">{f.points.length} colour points. Gradient tool (G): click in the shape to add a point with the current colour, drag to move, Alt+click removes.</p></> : null}
      {f?.type === "pattern" ? <>
        <label className="prop"><span>Pattern</span><select value={f.kind} onChange={(e) => setF("pattern", (p) => (p.type === "pattern" ? { ...p, kind: e.target.value as typeof p.kind } : p))}>{["dots", "stripes", "hatch", "grid", "checker"].map((k) => <option key={k}>{k}</option>)}</select></label>
        <Color label="Ink" value={f.color} onSet={(c) => setF("pattern ink", (p) => (p.type === "pattern" ? { ...p, color: c } : p))} />
        <Color label="Paper" value={f.bg ?? "#000000"} onSet={(c) => setF("pattern paper", (p) => (p.type === "pattern" ? { ...p, bg: c } : p))} />
        <Num label="Scale" min={0.5} max={500} value={f.scale} onSet={(v) => setF("pattern scale", (p) => (p.type === "pattern" ? { ...p, scale: v } : p))} />
        <Num label="Angle" value={f.angle} onSet={(v) => setF("pattern angle", (p) => (p.type === "pattern" ? { ...p, angle: v } : p))} />
        <Num label="Size %" min={2} max={100} value={f.size * 100} onSet={(v) => setF("pattern size", (p) => (p.type === "pattern" ? { ...p, size: v / 100 } : p))} />
      </> : null}
    </>
  );
}
