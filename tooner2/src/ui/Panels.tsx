// Outliner + context-sensitive Inspector (nothing selected = scene, shapes = transform / shape / appearance / depth).
import { useState } from "react";
import { updateNodes } from "../core/doc";
import type { Geom, Id, SceneNode, ShapeNode } from "../core/types";
import { useApp } from "./store";

export function Outliner() {
  const scene = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), select = useApp((s) => s.select), setScene = useApp((s) => s.setScene);
  const [edit, setEdit] = useState<Id | null>(null);
  const rows: { n: SceneNode; depth: number }[] = [];
  const walk = (ids: Id[], d: number) => { for (let i = ids.length - 1; i >= 0; i--) { const n = scene.nodes[ids[i]]; if (!n) continue; rows.push({ n, depth: d }); if (n.kind === "group") walk(n.children, d + 1); } };
  walk(scene.root, 0);
  const toggle = (id: Id, k: "visible" | "locked") => setScene(updateNodes(scene, [id], (n) => ({ ...n, [k]: !n[k] })), k === "visible" ? "Show / hide" : "Lock / unlock");
  return (
    <div className="t2-outliner">
      <h4>Scene <span className="dim">({rows.length})</span></h4>
      <div className="list">
        {rows.slice(0, 400).map(({ n, depth }) => (
          <div key={n.id} className={"row" + (sel.includes(n.id) ? " sel" : "")} style={{ paddingLeft: 6 + depth * 12 }} data-id={n.id}
            onClick={(e) => select([n.id], e.shiftKey ? "add" : e.ctrlKey || e.metaKey ? "toggle" : "set")} onDoubleClick={() => setEdit(n.id)}>
            <button className="mini" title="Show / hide" onClick={(e) => { e.stopPropagation(); toggle(n.id, "visible"); }}>{n.visible ? "◉" : "○"}</button>
            <button className="mini" title="Lock" onClick={(e) => { e.stopPropagation(); toggle(n.id, "locked"); }}>{n.locked ? "🔒" : "·"}</button>
            {edit === n.id ? <input autoFocus defaultValue={n.name} onBlur={(e) => { setEdit(null); if (e.target.value && e.target.value !== n.name) setScene(updateNodes(scene, [n.id], (q) => ({ ...q, name: e.target.value })), "Rename"); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEdit(null); }} />
              : <span className="nm">{n.name}</span>}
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
      <h5>Appearance</h5>
      <label className="prop"><span>Fill</span><input type="checkbox" checked={!!a.fill} onChange={(e) => edit("fill", (n) => ({ ...n, fill: e.target.checked ? { type: "solid", color: n.fill?.color || "#e0e0e0" } : null }))} /></label>
      {a.fill ? <Color label="Fill colour" value={a.fill.color} onSet={(c) => edit("fill colour", (n) => ({ ...n, fill: { type: "solid", color: c } }))} /> : null}
      <label className="prop"><span>Stroke</span><input type="checkbox" checked={!!a.stroke} onChange={(e) => edit("stroke", (n) => ({ ...n, stroke: e.target.checked ? { color: n.stroke?.color || "#101018", width: n.stroke?.width || 4 } : null }))} /></label>
      {a.stroke ? <><Color label="Stroke colour" value={a.stroke.color} onSet={(c) => edit("stroke colour", (n) => ({ ...n, stroke: { width: n.stroke?.width ?? 4, color: c } }))} />
        <Num label="Stroke width" min={0} value={a.stroke.width} onSet={(w) => edit("stroke width", (n) => ({ ...n, stroke: { color: n.stroke?.color ?? "#101018", width: w } }))} /></> : null}
      <Num label="Opacity %" min={0} max={100} value={a.opacity * 100} mixed={!all((n) => n.opacity)} onSet={(v) => edit("opacity", (n) => ({ ...n, opacity: v / 100 }))} />
      <Num label="Depth" step={0.05} value={a.depth} mixed={!all((n) => n.depth)} onSet={(v) => edit("depth", (n) => ({ ...n, depth: v }))} />
    </div>
  );
}
