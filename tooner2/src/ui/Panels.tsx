// Outliner + context-sensitive Inspector (nothing selected = scene, shapes = transform / shape / appearance / depth).
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { forgetTexture, myTextures, patternFromShapes, rememberTexture, textureFromFile, withTexture } from "./textures";
import { paintShape } from "../core/geom";
import { isLocked, updateNodes } from "../core/doc";
import type { Blend, Geom, Id, Paint, SceneNode, ShapeNode, Stop, Texture } from "../core/types";
import { geomBox } from "../core/geom";
import { angleOf, gradientAcross } from "../core/gradients";
import { CasterToggle, DayShapeEditor, LightShapeButtons } from "./SurfacePanel";
import { MapsEditor } from "./MapsPanel";
import { charOf } from "../core/rig";
import { FX_FIELDS, FX_ICON, FX_LABEL, baseStops, fxOf, fxVal, setFx } from "../core/layerfx";
import { GradientBar } from "./GradientBar";
import { TextMotionEditor } from "./TextMotionPanel";
import { CardEditor } from "./CardPanel";
import { CaptionEditor } from "./CaptionPanel";
import { captionsOf } from "../core/captions";
import { cardOf } from "../core/cards";
import { tmOf } from "../core/textmotion";
import { SHADE_TYPES, defaultShade, lightSources, type ShadeSpec } from "../core/shading";
import { bumpOf, castOf, defaultBump, defaultCast, isMaskSrc, makeMask, maskOf, releaseMask, setExtra, type BumpSpec, type CastSpec, type MaskSpec } from "../core/masks";
import { OntoPick } from "../gen/panel";
import { openTrace, traceable } from "./traceWindow";
import { useApp } from "./store";
import { activeMode } from "../modes/registry";
import { drawOrder } from "../core/doc";
import { FXK, removeKeys, setKey, toggleTrack } from "../core/anim";
import { ModifiersPanel } from "./ModifiersPanel";
import { groupSel, ungroupSel } from "./actions";
import { GuideButton } from "./guideView";
import { isLinkHolder, linkInfo, linkTargets, linkTo, unlink } from "../core/link";
import { fbDef, isBoneChar } from "../core/freeBones";
import { objectToBone } from "../core/layerMask";
import { MotionClipPanel, useMC } from "./motionClipUI";
import { mclipsOf } from "../core/motionClips";
import { worldAff } from "../core/geom";
import { rigOf } from "../core/rig";

export function Outliner() {
  const scene = useDeferredValue(useApp((s) => s.doc.scene)), sel = useApp((s) => s.selection), select = useApp((s) => s.select), setScene = useApp((s) => s.setScene);      // deferred: dragging never waits for the list
  const [edit, setEdit] = useState<Id | null>(null), [olFold, setOlFold] = useState(false);
  // groups fold: generators start folded (a forest has thousands of parts), plain groups start open
  const [fold, setFold] = useState<Record<Id, boolean>>({});
  const isOpen = (n: SceneNode) => fold[n.id] ?? !(n.kind === "group" && (n.gen || tmOf(n) || cardOf(n) || captionsOf(n)));      // generators and Text motion blocks start folded
  const selSet = new Set(sel);
  // UI4 (owner mockup 2026-12-20): a character lists its PARTS (Head, Torso, Arm L...), not every raw shape; a tick shows the shapes again
  const [raw, setRaw] = useState(() => { try { return localStorage.getItem("t2.ol.raw") === "1"; } catch { return false; } });
  const setRawLS = (v: boolean) => { setRaw(v); try { localStorage.setItem("t2.ol.raw", v ? "1" : "0"); } catch { /* fine */ } };
  const rows: { n: SceneNode; depth: number; count?: number; inSel?: boolean }[] = [];
  let hidden = 0;
  const countIn = (id: Id): number => { const n = scene.nodes[id]; return !n ? 0 : n.kind === "group" ? n.children.reduce((a, c) => a + countIn(c), 0) : 1; };
  const under = (id: Id): boolean => !!scene.nodes[id]?.parent;
  const walk = (ids: Id[], d: number, inPart = false) => { for (let i = ids.length - 1; i >= 0; i--) { const n = scene.nodes[ids[i]]; if (!n) continue;
    const isPart = !raw && !!n.parent && !!rigOf(scene.nodes[n.parent]);
    if (n.kind === "group") { const items = n.gen ? new Set(n.children.map((c) => (scene.nodes[c] as { gi?: number })?.gi)).size : n.children.length;
      if (isPart) { const k = countIn(n.id); hidden += k; rows.push({ n, depth: d, inSel: !selSet.has(n.id) && sel.some((x) => under(x) && partOfRow(x) === n.id) }); continue; }
      rows.push({ n, depth: d, count: items, inSel: n.children.some((c) => selSet.has(c)) }); if (isOpen(n)) walk(n.children, d + 1, inPart); }
    else rows.push({ n, depth: d }); } };
  const partOfRow = (id: Id): Id | null => { for (let q: SceneNode | undefined = scene.nodes[id]; q; q = q.parent ? scene.nodes[q.parent] : undefined) if (q.parent && rigOf(scene.nodes[q.parent])) return q.id; return null; };
  walk(scene.root, 0);
  const toggle = (id: Id, k: "visible" | "locked") => setScene(updateNodes(useApp.getState().doc.scene, [id], (n) => ({ ...n, [k]: !n[k] })), k === "visible" ? "Show / hide" : "Lock / unlock");
  return (
    <div className={"t2-outliner" + (olFold ? " folded" : "")}>
      <h4><button className="mini ol-fold" title="Fold / unfold the Scene list" onClick={() => setOlFold(!olFold)}>{olFold ? "▸" : "▾"}</button>Scene <span className="dim">({rows.length})</span><span className="ol-acts"><button className="mini ol-group" title="Group the selection (Ctrl+G)" onClick={groupSel}>Group</button><button className="mini ol-ungroup" title="Ungroup (Ctrl+Shift+G)" onClick={ungroupSel}>Ungroup</button></span></h4>
      <div className="list">
        {rows.slice(0, 400).map(({ n, depth, count, inSel }) => (
          <div key={n.id} className={"row" + (selSet.has(n.id) ? " sel" : inSel ? " has-sel" : "") + (isLocked(scene, n.id) ? " locked" : "")} style={{ paddingLeft: 6 + depth * 12 }} data-id={n.id}
            onClick={(e) => { if (isLocked(scene, n.id)) { useApp.getState().say("Locked: unlock it (or the group it is in) to select it"); return; } select([n.id], e.shiftKey ? "add" : e.ctrlKey || e.metaKey ? "toggle" : "set"); }} onDoubleClick={() => setEdit(n.id)}>
            <button className="mini" title="Show / hide" onClick={(e) => { e.stopPropagation(); toggle(n.id, "visible"); }}>{n.visible ? "◉" : "○"}</button>
            <button className={"mini lock" + (!n.locked && isLocked(scene, n.id) ? " inherited" : "")} title={n.locked ? "Unlock" : isLocked(scene, n.id) ? "Locked by its group" : "Lock (a group locks everything inside it)"} onClick={(e) => { e.stopPropagation(); toggle(n.id, "locked"); }}>{isLocked(scene, n.id) ? "🔒" : "·"}</button>
            {n.kind === "group" && !(!raw && n.parent && rigOf(scene.nodes[n.parent])) ? <button className="mini fold" title={isOpen(n) ? "Fold" : "Unfold"} onClick={(e) => { e.stopPropagation(); setFold((f) => ({ ...f, [n.id]: !isOpen(n) })); }}>{isOpen(n) ? "▾" : "▸"}</button> : null}
            {edit === n.id ? <input autoFocus defaultValue={n.name} onBlur={(e) => { setEdit(null); if (e.target.value && e.target.value !== n.name) setScene(updateNodes(useApp.getState().doc.scene, [n.id], (q) => ({ ...q, name: e.target.value })), "Rename"); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEdit(null); }} />
              : <span className="nm">{n.name}{count !== undefined ? <span className="dim"> ({count})</span> : null}</span>}
          </div>
        ))}
        {rows.length > 400 ? <div className="dim">… {rows.length - 400} more</div> : null}
      </div>
      {hidden || raw ? <label className="chk ol-raw" title="Characters list their parts (Head, Torso, Arms...). Tick to list every shape the drawing is made of."><input type="checkbox" checked={raw} onChange={(e) => setRawLS(e.target.checked)} /> Show the drawing's shapes{!raw ? <span className="dim"> (hidden: {hidden} shapes)</span> : null}</label> : null}
    </div>
  );
}

// the keyframe button next to an animatable field: ◇ = not animated (click: animate, a key at the playhead), ◆ yellow = a key here
// (click: remove it), ◆ grey = animated, no key here (click: add one)
export function KeyBtn({ id, p }: { id: string; p: string }) {
  const scene = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame);
  const keys = scene.anim?.tracks[id]?.[p] ?? [], at = keys.some((k) => k.f === frame), on = keys.length > 0;
  const click = (e: React.MouseEvent) => { e.preventDefault(); const s = useApp.getState(), sc = s.doc.scene, f = s.frame; s.setScene(!on ? toggleTrack(sc, id, p, f) : at ? removeKeys(sc, [{ id, p, f }]) : setKey(sc, id, p, f), !on ? "Animate" : at ? "Remove key" : "Add key"); };
  return <button className={"keybtn" + (at ? " at" : on ? " on" : "")} data-keybtn={p} title={!on ? "Animate (a key at the playhead)" : at ? "Remove the key at the playhead" : "Add a key at the playhead"} onClick={click}>{on ? "◆" : "◇"}</button>;
}
// a number field: every change is one undo step, quick repeated changes of the same field merge (coalesce key)
function Num({ label, value, step = 1, min, max, onSet, mixed, kp }: { label: string; value: number; step?: number; min?: number; max?: number; mixed?: boolean; onSet: (v: number) => void; kp?: { id: string; p: string } }) {
  return (
    <label className="prop"><span>{label}</span>{kp ? <KeyBtn id={kp.id} p={kp.p} /> : null}
      <input type="number" step={step} min={min} max={max} value={mixed ? "" : Math.round(value * 100) / 100} placeholder={mixed ? "mixed" : undefined}
        onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) onSet(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v))); }} />
    </label>
  );
}
function Color({ label, value, onSet, kp }: { label: string; value: string; onSet: (v: string) => void; kp?: { id: string; p: string } }) {
  return <label className="prop"><span>{label}</span>{kp ? <KeyBtn id={kp.id} p={kp.p} /> : null}<input type="color" value={value} onChange={(e) => onSet(e.target.value)} /><code>{value}</code></label>;
}

// owner 2026-12-10: parent / child links - this object follows another one's moves (core/link.ts); onto a bone character's bone = it joins
// that bone (a prop in a hand)
export function LinkEditor({ id }: { id: Id }) {
  const scene = useApp((s) => s.doc.scene); useApp((s) => s.frame); const n = scene.nodes[id]; if (!n) return null; const S = useApp.getState, li = linkInfo(scene, id);
  const par = n.parent ? scene.nodes[n.parent] : undefined, top = !par || !!li || (isLinkHolder(par) && !par.parent); if (!top) return null;      // (a keyed child unlinked keeps its holder)
  if (li?.role === "child") return <div className="link-box" data-link="child"><span>🔗 Follows <b>{scene.nodes[li.parent]?.name}</b></span><button className="link-un" title="It stays where it is now and stops following" onClick={() => S().setScene(unlink(S().doc.scene, id, S().frame), "Unlink " + n.name)}>Unlink</button></div>;
  if (li) return <div className="link-box" data-link="group"><span>🔗 <b>{scene.nodes[li.parent]?.name}</b> leads: {li.children.map((c) => scene.nodes[c]?.name).join(", ")} follow it</span>
    {li.children.map((c) => <button key={c} className="link-un" data-unlink={c} title={`${scene.nodes[c]?.name} stays where it is now and stops following`} onClick={() => S().setScene(unlink(S().doc.scene, c, S().frame), "Unlink " + scene.nodes[c]?.name)}>Unlink {scene.nodes[c]?.name}</button>)}</div>;
  const targets = linkTargets(scene, id), hasBones = (scene.mods ?? []).some((m) => m.type === "bones" && m.targets[0] === id) || isBoneChar(n);
  const pick = (v: string) => { if (!v) return; const [pid, bone] = v.split("|"), sc = S().doc.scene, f = S().frame;
    if (bone) { const r = objectToBone(sc, pid, bone, id, (s2, q) => worldAff(s2, s2.nodes[q], false)); if (r) { S().setScene(r.scene, `${n.name} onto a bone`); S().select([r.layer]); S().say(`${n.name} is on the bone now (a layer of ${sc.nodes[pid]?.name})`); } return; }
    const r = linkTo(sc, id, pid, f); if (r) { S().setScene(r, `Link ${n.name} to ${sc.nodes[pid]?.name}`); S().select([id]); S().say(`${n.name} follows ${sc.nodes[pid]?.name} now: animate ${sc.nodes[pid]?.name} (click it = its 🔗 group) and ${n.name} goes along`); } };
  return <label className="prop link-to" title="Parent / child: this object follows the one you pick (its moves, turns, scaling) from where it is now; its own bones / springs / keys keep working. A bone character's bone: it joins that bone (a prop in a hand)"><span><GuideButton id="link" />🔗 Link to</span>
    <select className="link-sel" value="" onChange={(e) => pick(e.target.value)}><option value="">(follow another object…)</option>
      {targets.map((t) => { const tn = scene.nodes[t.id], m = (scene.mods ?? []).find((q) => q.type === "bones" && q.targets[0] === t.id);
        return isBoneChar(tn) && m && !hasBones ? <optgroup key={t.id} label={t.name}><option value={t.id}>{t.name} (all of it)</option>{fbDef(m.p).bones.map((b) => <option key={b.id} value={t.id + "|" + b.id}>{t.name} › {b.n}</option>)}</optgroup> : <option key={t.id} value={t.id}>{t.name}</option>; })}
    </select></label>;
}
export function Inspector({ sceneOnly = false }: { sceneOnly?: boolean } = {}) {
  const scene = useApp((s) => s.doc.scene),      // live: typed values must show at once (a deferred copy resets the field while typing)
    sel = useApp((s) => s.selection), setScene = useApp((s) => s.setScene);
  const shapes = sel.map((id) => scene.nodes[id]).filter((n): n is ShapeNode => !!n && n.kind === "shape");
  const edit = (field: string, f: (n: ShapeNode) => ShapeNode) => setScene(updateNodes(useApp.getState().doc.scene, shapes.map((n) => n.id), (n) => (n.kind === "shape" ? f(n) : n)), "Edit " + field, "edit:" + field + ":" + sel.join(","));
  const grp = sel.length === 1 ? scene.nodes[sel[0]] : null;
  if (!sceneOnly && !shapes.length && grp && grp.kind === "group") {
    return (
      <div className="t2-inspector" data-context="group">
        <h4>{grp.name} <button className="mini recolor-open" title="Recolor: all the colours of the selection on a colour wheel (like Illustrator)" onClick={() => useApp.setState({ dialog: "recolor" })}>🎨 Recolor…</button></h4>
        <div className="dim">{grp.gen ? "Generator: its settings are in the 🌲 Generator tab" : "Group"} · {grp.children.length} shapes</div>
        <LinkEditor id={grp.id} />
        <Num label="Opacity %" min={0} max={100} value={grp.opacity * 100} onSet={(v) => setScene(updateNodes(useApp.getState().doc.scene, [grp.id], (n) => ({ ...n, opacity: v / 100 })), "Group opacity", "gop:" + grp.id)} />
        {fxOf(grp) ? <FxEditor id={grp.id} /> : null}
        {tmOf(grp) ? <TextMotionEditor id={grp.id} /> : null}
        {cardOf(grp) ? <CardEditor id={grp.id} /> : null}
        {captionsOf(grp) ? <CaptionEditor id={grp.id} /> : null}
        <MaskEditor ids={[grp.id]} />
        {!grp.gen && !fxOf(grp) && !captionsOf(grp) ? <LightShadow ids={[grp.id]} /> : null}
        {!fxOf(grp) && !captionsOf(grp) ? <><CasterToggle ids={[grp.id]} />{charOf(scene, grp.id) ? null : <MapsEditor ids={[grp.id]} />}</> : null}
        <p className="dim">Delete removes the whole group.</p>
      </div>
    );
  }
  if (sceneOnly || !shapes.length) {
    const f = scene.frame, setF = (p: Partial<typeof f>, k: string) => setScene({ ...useApp.getState().doc.scene, frame: { ...useApp.getState().doc.scene.frame, ...p } }, "Scene " + k, "frame:" + k);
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
  const t = (k: "x" | "y" | "z" | "rot" | "sx" | "sy", label: string, step = 1) => <Num label={label} step={step} value={a.t[k] ?? 0} mixed={!all((n) => n.t[k] ?? 0)} onSet={(v) => edit(label, (n) => ({ ...n, t: { ...n.t, [k]: v } }))} kp={shapes.length === 1 ? { id: a.id, p: "t." + k } : undefined} />;
  const g = a.geom, sameGeom = all((n) => n.geom.type);
  const gNum = (k: string, label: string, min = 0) => <Num label={label} min={min} value={(g as unknown as Record<string, number>)[k] ?? 0} mixed={!all((n) => (n.geom as unknown as Record<string, number>)[k])} onSet={(v) => edit(label, (n) => ({ ...n, geom: { ...n.geom, [k]: v } as Geom }))} />;
  return (
    <div className="t2-inspector" data-context="shape">
      <h4>{shapes.length === 1 ? a.name : shapes.length + " shapes"} <button className="mini recolor-open" title="Recolor: all the colours of the selection on a colour wheel (like Illustrator)" onClick={() => useApp.setState({ dialog: "recolor" })}>🎨 Recolor…</button></h4>
      {shapes.length === 1 ? <label className="prop"><span>Name</span><input value={a.name} onChange={(e) => edit("name", (n) => ({ ...n, name: e.target.value }))} /></label> : null}
      {shapes.length === 1 ? <LinkEditor id={a.id} /> : null}
      <h5>Transform</h5>
      {t("x", "X")}{t("y", "Y")}{t("z", "Z (nearer +)")}{t("rot", "Rotation")}{t("sx", "Scale X", 0.05)}{t("sy", "Scale Y", 0.05)}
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
        <Num label="Stroke width" min={0} value={a.stroke.width} onSet={(w) => edit("stroke width", (n) => ({ ...n, stroke: { ...(n.stroke ?? { color: "#101018" }), color: n.stroke?.color ?? "#101018", width: w } }))} />
        <Num label="Dashes (0 = solid)" min={0} max={500} value={a.stroke.dash ?? 0} onSet={(v) => edit("dashes", (n) => ({ ...n, stroke: n.stroke ? { ...n.stroke, dash: v > 0 ? v : undefined } : n.stroke }))} /></> : null}
      <DrawOnEditor ids={sel} />
      <h5>Look</h5>
      <label className="prop"><span>Blend</span><select className="blend-sel" value={a.blend ?? "normal"} onChange={(e) => edit("blend", (n) => ({ ...n, blend: e.target.value === "normal" ? undefined : (e.target.value as Blend) }))}>
        {["normal", "multiply", "screen", "overlay", "add", "color"].map((m) => <option key={m} value={m}>{m}</option>)}</select></label>
      <label className="prop"><span>Glow</span><input type="checkbox" className="glow-on" checked={!!a.glow} onChange={(e) => edit("glow", (n) => ({ ...n, glow: e.target.checked ? { color: n.glow?.color ?? "#ffb050", size: n.glow?.size ?? 30, strength: n.glow?.strength ?? 1 } : null }))} /></label>
      {a.glow ? <><Color label="Glow colour" value={a.glow.color} onSet={(c) => edit("glow colour", (n) => ({ ...n, glow: { ...(n.glow ?? { size: 30, strength: 1 }), color: c } }))} />
        <Num label="Glow size" min={1} max={400} value={a.glow.size} onSet={(v) => edit("glow size", (n) => ({ ...n, glow: { ...(n.glow ?? { color: "#ffb050", strength: 1 }), size: v } }))} />
        <Num label="Glow strength" min={0} max={3} step={0.05} value={a.glow.strength} onSet={(v) => edit("glow strength", (n) => ({ ...n, glow: { ...(n.glow ?? { color: "#ffb050", size: 30 }), strength: v } }))} /></> : null}
      <Num label="Soft edge" min={0} max={200} value={a.blur ?? 0} mixed={!all((n) => n.blur ?? 0)} onSet={(v) => edit("soft edge", (n) => { const { blur: _b, ...rest } = n; return v > 0 ? { ...rest, blur: v } : rest; })} />
      <Num label="Opacity %" min={0} max={100} value={a.opacity * 100} mixed={!all((n) => n.opacity)} onSet={(v) => edit("opacity", (n) => ({ ...n, opacity: v / 100 }))} kp={shapes.length === 1 ? { id: a.id, p: "opacity" } : undefined} />
      <MaskEditor ids={sel} />
      <BumpEditor shapes={shapes} />
      <LightShadow ids={sel} />
      <CasterToggle ids={sel} />
      {charOf(scene, sel[0]) ? null : <MapsEditor ids={sel} />}
      <LightShapeButtons ids={sel} />
      <DayShapeEditor ids={sel} />
      <label className="prop depth-slider" title="0 = backdrop (fixed to the frame, no haze), 1 = main plane, above 1 = foreground (moves more with the camera)"><span>Depth</span>
        <input type="range" min={0} max={1.5} step={0.01} value={a.depth} onChange={(e) => edit("depth", (n) => ({ ...n, depth: +e.target.value }))} /><code>{a.depth.toFixed(2)}</code></label>
    </div>
  );
}

// a texture thumbnail (picture, or the vector tile drawn)
function TexThumb({ t }: { t: Texture }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c || t.kind !== "vector") return;
    const x = c.getContext("2d")!, k = Math.min(40 / t.w, 40 / t.h); x.clearRect(0, 0, 40, 40);
    for (const sh of t.shapes) { x.save(); x.translate(sh.t.x * k, sh.t.y * k); x.rotate((sh.t.rot * Math.PI) / 180); x.scale(sh.t.sx * k, sh.t.sy * k); paintShape(x, sh.geom, sh.fill, sh.stroke); x.restore(); }
  }, [t]);
  return t.kind === "image" ? <img src={t.data} alt={t.name} /> : <canvas ref={ref} width={40} height={40} />;
}
// texture fill: pick / upload a picture, make a pattern from the selected shapes, tile size / angle / offset, background + tint
function TextureEditor({ f, setF }: { f: Extract<Paint, { type: "texture" }>; setF: (label: string, g: (p: Paint) => Paint) => void }) {
  const scene = useApp((s) => s.doc.scene), file = useRef<HTMLInputElement>(null), [mine, setMine] = useState(() => myTextures()), [gap, setGap] = useState(0);
  const inScene = Object.values(scene.textures ?? {}), all = [...inScene, ...mine.filter((m) => !scene.textures?.[m.id])];
  const T = <K extends keyof typeof f>(k: K, v: (typeof f)[K], label: string) => setF(label, (p) => (p.type === "texture" ? { ...p, [k]: v } : p));
  const use = (t: Texture, label: string) => { const s = useApp.getState(), ids = s.selection; s.setScene(updateNodes(withTexture(s.doc.scene, t), ids, (n) => (n.kind === "shape" && n.fill?.type === "texture" ? { ...n, fill: { ...n.fill, tex: t.id } } : n)), label); };
  const pic = useApp((s) => traceable(s.doc.scene, s.selection.length === 1 ? s.selection[0] : undefined)?.layer);
  return <div className="tex-edit">
    {pic ? <button className="tex-trace primary" title="The picture becomes flat vector shapes: recolour them, bend them, edit their points" onClick={() => { const q = traceable(useApp.getState().doc.scene, pic); if (q) openTrace(q); }}>✨ Make shapes of this picture…</button> : null}
    <div className="tex-grid">{all.map((t) => <button key={t.id} data-tex={t.id} title={t.name + (t.kind === "vector" ? " (vector pattern)" : " (picture)")} className={"tex-thumb" + (f.tex === t.id ? " on" : "")} onClick={() => use(t, "Texture: " + t.name)}><TexThumb t={t} />
      {!scene.textures?.[t.id] ? <span className="tex-del" title="Remove from My textures" onClick={(e) => { e.stopPropagation(); forgetTexture(t.id); setMine(myTextures()); }}>×</span> : null}</button>)}
      {!all.length ? <p className="dim">No textures yet: upload a picture or make a pattern from shapes.</p> : null}</div>
    <div className="row2"><button className="tex-upload" onClick={() => file.current?.click()}>Upload picture…</button>
      <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => { const fl = e.target.files?.[0]; e.target.value = ""; if (!fl) return; try { const t = await textureFromFile(fl); rememberTexture(t); setMine(myTextures()); use(t, "Upload texture"); } catch (err) { useApp.getState().say("Could not read the picture: " + (err as Error).message); } }} /></div>
    <div className="row2"><button className="tex-from-sel" title="Select the shapes that make one tile (they can be any shapes), click, then pick the pattern for the shape you want to fill" onClick={() => { const s = useApp.getState(), t = patternFromShapes(s.doc.scene, s.selection, gap); if (!t) { s.say("Select the shapes for the pattern tile first"); return; } rememberTexture(t); setMine(myTextures()); s.setScene(withTexture(s.doc.scene, t), "Make pattern"); s.say("Pattern made: select a shape, set its fill to texture and pick it"); }}>Make pattern from selection</button>
      <input type="number" className="tex-gap" title="Space around the tile" min={0} value={gap} onChange={(e) => setGap(Math.max(0, +e.target.value || 0))} /></div>
    <Num label="Tile size" min={1} max={5000} value={f.scale} onSet={(v) => T("scale", v, "texture size")} />
    <Num label="Angle" value={f.angle} onSet={(v) => T("angle", v, "texture angle")} />
    <Num label="Offset X" value={f.ox} onSet={(v) => T("ox", v, "texture offset")} />
    <Num label="Offset Y" value={f.oy} onSet={(v) => T("oy", v, "texture offset")} />
    <label className="prop"><span>Background</span><input type="checkbox" checked={!!f.bg} onChange={(e) => T("bg", e.target.checked ? "#ffffff" : null, "texture background")} />{f.bg ? <input type="color" value={f.bg} onChange={(e) => T("bg", e.target.value, "texture background")} /> : null}</label>
    <Color label="Tint" value={f.tint} onSet={(c) => T("tint", c, "texture tint")} />
    <Num label="Tint %" min={0} max={100} value={Math.round(f.tintAmount * 100)} onSet={(v) => T("tintAmount", v / 100, "texture tint")} />
  </div>;
}
// fill editor: type (none / solid / linear / radial / freeform / pattern), colours, gradient stops, pattern settings. Handles: Gradient tool (G).
export function FillEditor({ shapes, edit }: { shapes: ShapeNode[]; edit: (field: string, f: (n: ShapeNode) => ShapeNode) => void }) {
  const a = shapes[0], f = a.fill, type = f ? f.type : "none";
  const make = (t: string, n: ShapeNode): Paint | null => {
    const b = geomBox(n.geom), c0 = n.fill?.type === "solid" ? n.fill.color : "#4a7bc0", c1 = "#e9f0ff";
    const stops: Stop[] = n.fill && "stops" in n.fill ? n.fill.stops : [{ at: 0, color: c0 }, { at: 1, color: c1 }];
    if (t === "none") return null;
    if (t === "solid") return { type: "solid", color: stops[0]?.color ?? c0 };
    if (t === "linear") return { type: "linear", x0: 0, y0: b.y0, x1: 0, y1: b.y1, stops };
    if (t === "radial") return { type: "radial", cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, r: Math.max(b.x1 - b.x0, b.y1 - b.y0) / 2, stops };
    if (t === "freeform") return { type: "freeform", smooth: 0.5, points: [{ x: b.x0, y: b.y0, color: stops[0]?.color ?? c0 }, { x: b.x1, y: b.y0, color: c1 }, { x: (b.x0 + b.x1) / 2, y: b.y1, color: stops[stops.length - 1]?.color ?? "#f6c35b" }] };
    if (t === "texture") { const tx = Object.keys(useApp.getState().doc.scene.textures ?? {})[0] ?? ""; return { type: "texture", tex: tx, scale: Math.max(10, (b.x1 - b.x0) / 3), angle: 0, ox: b.x0, oy: b.y0, bg: null, tint: c0, tintAmount: 0 }; }
    return { type: "pattern", kind: "dots", color: c1, bg: c0, scale: Math.max(4, (b.x1 - b.x0) / 12), angle: 0, size: 0.4 };
  };
  const setF = (label: string, g: (p: Paint) => Paint) => edit(label, (n) => (n.fill ? { ...n, fill: g(n.fill) } : n));
  return (
    <>
      <label className="prop"><span>Type</span><select className="fill-type" value={type} onChange={(e) => edit("fill type", (n) => ({ ...n, fill: make(e.target.value, n) }))}>
        {["none", "solid", "linear", "radial", "freeform", "pattern", "texture"].map((t) => <option key={t} value={t}>{t === "texture" ? "texture / my pattern" : t}</option>)}</select></label>
      {f?.type === "solid" ? <Color label="Colour" value={f.color} onSet={(c) => setF("fill colour", () => ({ type: "solid", color: c }))} /> : null}
      {f && (f.type === "linear" || f.type === "radial") ? <div className="stops">
        <GradientBar stops={f.stops} onChange={(st, label) => setF(label, (p) => ("stops" in p ? { ...p, stops: st } : p))} />
        {f.stops.map((s, i) => (
          <div className="stop" key={i}>
            <input type="color" value={s.color} onChange={(e) => setF("stop colour", (p) => ("stops" in p ? { ...p, stops: p.stops.map((q, k) => (k === i ? { ...q, color: e.target.value } : q)) } : p))} />
            <input type="number" min={0} max={100} value={Math.round(s.at * 100)} onChange={(e) => setF("stop position", (p) => ("stops" in p ? { ...p, stops: p.stops.map((q, k) => (k === i ? { ...q, at: Math.max(0, Math.min(100, +e.target.value)) / 100 } : q)) } : p))} />%
            {f.stops.length > 2 ? <button className="mini" onClick={() => setF("remove stop", (p) => ("stops" in p ? { ...p, stops: p.stops.filter((_, k) => k !== i) } : p))}>×</button> : null}
          </div>
        ))}
        <button className="add-stop" onClick={() => setF("add stop", (p) => ("stops" in p ? { ...p, stops: [...p.stops, { at: 0.5, color: p.stops[0]?.color ?? "#ffffff" }].sort((x, y) => x.at - y.at) } : p))}>+ stop</button>
        <p className="dim">Drag the handles with the Gradient tool (G).</p>
        <GradSpread shapes={shapes} />
      </div> : null}
      {f?.type === "freeform" ? <><Num label="Smoothness" min={0} max={2} step={0.1} value={f.smooth ?? 0.5} onSet={(v) => setF("smoothness", (p) => (p.type === "freeform" ? { ...p, smooth: v } : p))} />
        <p className="dim">{f.points.length} colour points. Gradient tool (G): click in the shape to add a point with the current colour, drag to move, Alt+click removes.</p>
        {f.points.map((q, i) => { const put = (o: Partial<typeof q>) => setF("free gradient point", (p) => (p.type === "freeform" ? { ...p, points: p.points.map((z, k) => (k === i ? { ...z, ...o } : z)) } : p)); return <div className="ff-pt" key={i}><Color label={`Colour ${i + 1}`} value={q.color} onSet={(c) => put({ color: c })} /><Num label="X radius" min={0.1} max={6} step={0.1} value={q.rx ?? 1} onSet={(v) => put({ rx: v })} /><Num label="Y radius" min={0.1} max={6} step={0.1} value={q.ry ?? 1} onSet={(v) => put({ ry: v })} /><Num label="Turn" min={-90} max={90} step={1} value={q.rot ?? 0} onSet={(v) => put({ rot: v })} /></div>; })}</> : null}
      {f?.type === "pattern" ? <>
        <label className="prop"><span>Pattern</span><select value={f.kind} onChange={(e) => setF("pattern", (p) => (p.type === "pattern" ? { ...p, kind: e.target.value as typeof p.kind } : p))}>{["dots", "stripes", "hatch", "grid", "checker"].map((k) => <option key={k}>{k}</option>)}</select></label>
        <Color label="Ink" value={f.color} onSet={(c) => setF("pattern ink", (p) => (p.type === "pattern" ? { ...p, color: c } : p))} />
        <Color label="Paper" value={f.bg ?? "#000000"} onSet={(c) => setF("pattern paper", (p) => (p.type === "pattern" ? { ...p, bg: c } : p))} />
        <Num label="Scale" min={0.5} max={500} value={f.scale} onSet={(v) => setF("pattern scale", (p) => (p.type === "pattern" ? { ...p, scale: v } : p))} />
        <Num label="Angle" value={f.angle} onSet={(v) => setF("pattern angle", (p) => (p.type === "pattern" ? { ...p, angle: v } : p))} />
        <Num label="Size %" min={2} max={100} value={f.size * 100} onSet={(v) => setF("pattern size", (p) => (p.type === "pattern" ? { ...p, size: v / 100 } : p))} />
      </> : null}
      {f?.type === "texture" ? <TextureEditor f={f} setF={setF} /> : null}
    </>
  );
}

// masks: Make mask (the topmost selected object cuts the others), mode alpha / brightness, invert, release; a mask object can be shown again
function MaskEditor({ ids }: { ids: Id[] }) {
  const sc = useApp((st) => st.doc.scene), [mode, setMode] = useState<MaskSpec["mode"]>("alpha");
  const S = () => useApp.getState(), nodes = ids.map((id) => sc.nodes[id]).filter(Boolean), masked = nodes.filter((n) => maskOf(n)), srcs = nodes.filter((n) => isMaskSrc(n));
  const m0 = masked[0] ? maskOf(masked[0])! : null;
  const setM = (p: Partial<MaskSpec>, label: string) => S().setScene(nodes.reduce((acc, n) => { const m = maskOf(acc.nodes[n.id]); return m ? setExtra(acc, [n.id], { mask: { ...m, ...p } }) : acc; }, S().doc.scene), "Mask: " + label);
  return <div className="mask-editor">
    <h5>Mask</h5>
    {nodes.length >= 2 ? <div className="row"><select className="mask-mode-new" value={mode} onChange={(e) => setMode(e.target.value as MaskSpec["mode"])}><option value="alpha">by shape (alpha)</option><option value="luma">by brightness (luma)</option></select>
      <button className="mask-make" title="The topmost selected object becomes the mask of the others (it is hidden but stays editable)" onClick={() => { const r = makeMask(S().doc.scene, ids, mode); if (r.mask) { S().setScene(r.scene, "Make mask"); S().say("Mask made: " + (r.scene.nodes[r.mask]?.name ?? "") + " cuts the other objects (it is hidden; select it in the Scene list to edit / animate it)"); } }}>✂ Make mask</button></div> : null}
    {m0 ? <>
      <label className="prop"><span>Masked by</span><code className="mask-src">{sc.nodes[m0.id]?.name ?? "(gone)"}</code></label>
      <label className="prop"><span>Mode</span><select className="mask-mode" value={m0.mode} onChange={(e) => setM({ mode: e.target.value as MaskSpec["mode"] }, "mode")}><option value="alpha">by shape (alpha)</option><option value="luma">by brightness (luma)</option></select></label>
      <label className="prop chk"><input type="checkbox" className="mask-invert" checked={m0.invert} onChange={(e) => setM({ invert: e.target.checked }, "invert")} /><span>Invert (cut a hole)</span></label>
      <div className="row"><button className="mask-select" onClick={() => S().select([m0.id])}>Select the mask</button><button className="mask-release" onClick={() => S().setScene(releaseMask(S().doc.scene, masked.map((n) => n.id)), "Release mask")}>Release</button></div>
    </> : null}
    {srcs.length ? <p className="dim mask-is-src">This object is a mask (hidden in the picture). <button className="mini mask-show" onClick={() => S().setScene(setExtra(S().doc.scene, srcs.map((n) => n.id), { isMask: undefined }), "Show mask object")}>Show it</button></p> : null}
    {!m0 && !srcs.length && nodes.length < 2 ? <p className="dim">Select the object(s) to cut and the mask shape on top of them, then ✂ Make mask.</p> : null}
  </div>;
}
// bump: a height map (noise / texture / other shapes) shades the surface from a light angle (or the key light)
function BumpEditor({ shapes }: { shapes: ShapeNode[] }) {
  const sc = useApp((st) => st.doc.scene), S = () => useApp.getState(), b = bumpOf(shapes[0]);
  const set = (p: Partial<BumpSpec> | null, label: string) => S().setScene(setExtra(S().doc.scene, shapes.map((n) => n.id), { bump: p === null ? undefined : { ...(bumpOf(S().doc.scene.nodes[shapes[0].id]) ?? defaultBump()), ...p } }), "Bump: " + label, "bump:" + label);
  const texs = Object.values(sc.textures ?? {});
  return <div className="bump-editor">
    <label className="prop chk"><input type="checkbox" className="bump-on" checked={!!b} onChange={(e) => set(e.target.checked ? {} : null, "on / off")} /><span>Bump (surface detail)</span></label>
    {b ? <>
      <label className="prop"><span>Height from</span><select className="bump-src" value={b.src} onChange={(e) => set({ src: e.target.value as BumpSpec["src"] }, "source")}><option value="noise">noise</option><option value="texture" disabled={!texs.length}>texture</option><option value="shapes">another object</option></select></label>
      {b.src === "texture" ? <label className="prop"><span>Texture</span><select className="bump-tex" value={b.tex ?? ""} onChange={(e) => set({ tex: e.target.value }, "texture")}><option value="">pick…</option>{texs.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label> : null}
      {b.src === "shapes" ? <label className="prop"><span>Object</span><select className="bump-node" value={b.node ?? ""} onChange={(e) => set({ node: e.target.value }, "object")}><option value="">pick…</option>{Object.values(sc.nodes).filter((n) => !shapes.some((q) => q.id === n.id)).slice(0, 400).map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select></label> : null}
      <Num label="Scale" min={1} max={2000} value={b.scale} onSet={(v) => set({ scale: v }, "scale")} />
      <Num label="Strength" min={0} max={3} step={0.05} value={b.strength} onSet={(v) => set({ strength: v }, "strength")} />
      <label className="prop chk"><input type="checkbox" className="bump-sun" checked={!!b.sun} onChange={(e) => set({ sun: e.target.checked }, "follow light")} /><span>Light from the key light / sun</span></label>
      {!b.sun ? <Num label="Light angle°" min={-180} max={180} value={b.angle} onSet={(v) => set({ angle: v }, "angle")} /> : null}
    </> : null}
  </div>;
}
// cast shadow for any object (phase 5): from its base onto the ground (or only onto another object), follows the sun when Sun & time is on
function CastEditor({ ids }: { ids: Id[] }) {
  const sc = useApp((st) => st.doc.scene), S = () => useApp.getState(), c = castOf(sc.nodes[ids[0]]), lit = lightSources(sc).length > 0;
  const set = (p: Partial<CastSpec> | null, label: string) => S().setScene(setExtra(S().doc.scene, ids, { cast: p === null ? undefined : { ...(castOf(S().doc.scene.nodes[ids[0]]) ?? defaultCast()), ...p } }), "Cast shadow: " + label, "cast:" + label);
  const fromLights = !!c && !(sc.sun?.on && c.sun !== false) && lit && c.lights !== false;
  return <div className="cast-editor">
    <label className="prop chk"><input type="checkbox" className="cast-on" checked={!!c} onChange={(e) => set(e.target.checked ? {} : null, "on / off")} /><span>Cast shadow</span></label>
    {c ? <>
      <div className="prop"><span>Scene view</span><div className="seg shadow-view">{([["side", "Side / 3/4"], ["top", "Top (from above)"]] as const).map(([v, l]) => <button key={v} data-v={v} className={(sc.shadowView ?? "side") === v ? "on" : ""} title={v === "top" ? "Seen from above: shadows fall away from each light, longer the taller the object and the lower the light (whole scene)" : "Seen from the side: shadows lie on the ground below the objects (whole scene)"} onClick={() => S().setScene({ ...S().doc.scene, shadowView: v }, "Shadows: " + l)}>{l}</button>)}</div></div>
      {sc.shadowView === "top" ? <>
        <Num label="Height (top view)" min={1} max={5000} value={c.height ?? 0} onSet={(v) => set({ height: v > 0 ? v : undefined }, "height")} />
        <p className="dim">{c.height ? "" : "0 = automatic (from its size). "}Taller objects and lower lights give longer shadows.</p>
      </> : null}
      <div className="prop"><span>Style</span><div className="seg cast-style">{([["shape", "Silhouette"], ["blob", "Blob"]] as const).map(([v, l]) => <button key={v} data-v={v} className={(c.style ?? "shape") === v ? "on" : ""} title={v === "blob" ? "A soft ellipse under it (under each item of a generator), turned and stretched away from the sun or the nearest lamp - longer when the sun is low" : "Its outline casts the shadow"} onClick={() => set({ style: v }, l)}>{l}</button>)}</div></div>
      {c.style !== "blob" ? <div className="prop"><span>Casts from</span><div className="seg cast-caster">{([["shape", "Whole shape"], ["feet", "Feet only"], ["custom", "Outline"]] as const).map(([v, l]) => <button key={v} data-v={v} className={(c.caster ?? "shape") === v ? "on" : ""} title={v === "feet" ? "Only a small footprint casts (characters seen from above)" : v === "custom" ? "Another shape (hidden) casts for it: select this object and the outline shape, then Use outline" : "The whole outline casts"} onClick={() => set({ caster: v }, l)}>{l}</button>)}</div></div> : null}
      {c.style !== "blob" && c.caster === "custom" ? <CasterPick ids={ids} /> : null}
      <label className="prop chk"><input type="checkbox" className="cast-sun" checked={c.sun !== false} onChange={(e) => set({ sun: e.target.checked }, "follow the sun")} /><span>Follow the sun (Sun &amp; time)</span></label>
      {lit ? <label className="prop chk"><input type="checkbox" className="cast-lights" checked={c.lights !== false} onChange={(e) => set({ lights: e.target.checked }, "from lights")} /><span>Shadows from nearby lights</span></label> : null}
      {fromLights ? <label className="prop chk"><input type="checkbox" className="cast-own" checked={!!c.own} onChange={(e) => set({ own: e.target.checked }, "own settings")} /><span>Own settings (else each light's shadow settings)</span></label> : null}
      {fromLights && !c.own ? <p className="dim cast-from-lights">One shadow per light. Sharp / soft, strength, colour and length are set on each light (Look &amp; Light → Lights → Shadows); a near light gives a sharper, darker shadow, a far one a softer, longer one.</p> : <>
        <div className="row seg cast-kind">{(["soft", "sharp"] as const).map((k) => <button key={k} data-v={k} className={(c.kind ?? "soft") === k ? "on" : ""} onClick={() => set({ kind: k }, k)}>{k === "soft" ? "Soft" : "Sharp"}</button>)}</div>
        {(c.sun === false || !sc.sun?.on) && !fromLights ? <><Num label="Direction°" min={-180} max={180} value={c.angle ?? 30} onSet={(v) => set({ angle: v }, "direction")} /><Num label="Length" min={0.05} max={3} step={0.05} value={c.length ?? 0.8} onSet={(v) => set({ length: v }, "length")} /></> : null}
        <Num label="Opacity" min={0} max={1} step={0.05} value={c.opacity ?? 0.45} onSet={(v) => set({ opacity: v }, "opacity")} />
        {c.kind !== "sharp" ? <Num label="Softness" min={0} max={100} value={c.blur ?? 6} onSet={(v) => set({ blur: v }, "softness")} /> : null}
        <Color label="Colour" value={c.color ?? "#0a1420"} onSet={(v) => set({ color: v }, "colour")} />
      </>}
      <OntoPick value={c.onto} below onPick={(v) => set({ onto: v || undefined }, "falls on")} />
    </> : null}
  </div>;
}
// custom caster outline (9c): of two selected objects, the one on top becomes the hidden outline that casts for the other one
function CasterPick({ ids }: { ids: Id[] }) {
  const sc = useApp((st) => st.doc.scene), sel = useApp((st) => st.selection), S = () => useApp.getState(), c = castOf(sc.nodes[ids[0]]);
  const use = () => {
    const s0 = S().doc.scene, two = S().selection.filter((id) => s0.nodes[id]); if (two.length !== 2) { S().say("Select the object and the outline shape (2 objects), then Use outline"); return; }
    const order = drawOrder(s0).map((n) => n.id), [obj, cas] = [...two].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    let next = setExtra(s0, [cas], { isCaster: true, cast: undefined });
    next = setExtra(next, [obj], { cast: { ...(castOf(next.nodes[obj]) ?? defaultCast()), caster: "custom", casterId: cas } });
    S().setScene(next, "Shadow outline"); S().select([obj]);
  };
  const cur = c?.casterId ? sc.nodes[c.casterId] : undefined;
  return <div className="caster-pick">
    <p className="dim">{cur ? `Outline: ${cur.name} (hidden, it only casts; it moves with the object)` : "No outline yet: draw a simple shape for the shadow (e.g. the legs only), select it together with this object, then Use outline."}</p>
    <div className="row"><button className="caster-use" disabled={sel.length !== 2} onClick={use}>Use outline (the top one of 2 selected)</button>
      {cur ? <button className="caster-show" onClick={() => { S().setScene(setExtra(S().doc.scene, [cur.id], { isCaster: undefined }), "Show outline"); S().select([cur.id]); }}>Show / edit it</button> : null}</div>
  </div>;
}
// inner shade: the side away from the light darker (soft ramp / one hard edge / edge + a light-coloured rim / the object's own colours toned)
function ShadeEditor({ ids }: { ids: Id[] }) {
  const sc = useApp((st) => st.doc.scene), S = () => useApp.getState(), sh = (sc.nodes[ids[0]]?.extra as { shade?: ShadeSpec } | undefined)?.shade ?? null;
  const set = (p: Partial<ShadeSpec> | null, label: string) => S().setScene(setExtra(S().doc.scene, ids, { shade: p === null ? undefined : { ...((S().doc.scene.nodes[ids[0]]?.extra as { shade?: ShadeSpec } | undefined)?.shade ?? defaultShade()), ...p } }), "Shade: " + label, "shade:" + label);
  const fromLight = !!sh && sh.light !== "angle" && !sc.sun?.on && lightSources(sc).length > 0;
  return <div className="shade-editor">
    <label className="prop chk"><input type="checkbox" className="shade-on" checked={!!sh} onChange={(e) => set(e.target.checked ? {} : null, "on / off")} /><span>Inner shade</span></label>
    {sh ? <>
      <div className="row seg shade-type">{SHADE_TYPES.map((t) => <button key={t.v} data-v={t.v} className={sh.type === t.v ? "on" : ""} onClick={() => set({ type: t.v }, t.label)}>{t.label}</button>)}</div>
      {fromLight ? <label className="prop chk"><input type="checkbox" className="shade-own" checked={!!sh.own} onChange={(e) => set({ own: e.target.checked }, "own settings")} /><span>Own settings (else the light's shade settings)</span></label> : null}
      {fromLight && !sh.own ? <p className="dim shade-from-light">Shade size, strength and colour come from the light that lights it (Look &amp; Light → Lights → Shadows).</p> : null}
      {fromLight && !sh.own ? (sh.type === "tone" ? <Num label="Darker / lighter %" min={5} max={40} value={Math.round(sh.tone * 100)} onSet={(v) => set({ tone: v / 100 }, "tone")} /> : null) : <><Num label="Shade size" min={0.02} max={1} step={0.01} value={sh.amount} onSet={(v) => set({ amount: v }, "size")} />
      {sh.type === "tone" ? <Num label="Darker / lighter %" min={5} max={40} value={Math.round(sh.tone * 100)} onSet={(v) => set({ tone: v / 100 }, "tone")} />
        : <><Num label="Opacity" min={0} max={1} step={0.05} value={sh.opacity} onSet={(v) => set({ opacity: v }, "opacity")} /><Color label="Shade colour" value={sh.color} onSet={(v) => set({ color: v }, "colour")} /></>}
      </>}
      {sh.type === "duo" ? <Color label="Rim colour (lit side)" value={sh.hi} onSet={(v) => set({ hi: v }, "rim colour")} /> : null}
      <label className="prop"><span>Light from</span><select className="shade-light" value={sh.light} onChange={(e) => set({ light: e.target.value as ShadeSpec["light"] }, "light")}><option value="auto">the lights / sun (auto)</option><option value="angle">a set angle</option></select></label>
      {sh.light === "angle" ? <Num label="Light angle°" min={-180} max={180} value={sh.angle} onSet={(v) => set({ angle: v }, "angle")} /> : null}
    </> : null}
  </div>;
}
// Light & shadow (round 7): inner shade + cast shadow, on every object, group and imported SVG
function LightShadow({ ids }: { ids: Id[] }) {
  return <div className="light-shadow"><h5>☀ Light &amp; shadow</h5><ShadeEditor ids={ids} /><CastEditor ids={ids} /></div>;
}
// an FX layer's settings (gradient layer / point / area / portal light): every change rebuilds its shapes
function FxEditor({ id }: { id: Id }) {
  const sc = useApp((st) => st.doc.scene), fx = fxOf(sc.nodes[id]); if (!fx) return null;
  const set = (k: string, v: number | string) => useApp.getState().setScene(setFx(useApp.getState().doc.scene, id, { [k]: v }), FX_LABEL[fx.kind] + ": " + k, "fx:" + id + k);
  return <div className="fx-editor" data-fx={fx.kind}>
    <h5>{FX_ICON[fx.kind]} {FX_LABEL[fx.kind]}</h5>
    {FX_FIELDS[fx.kind].filter((f) => !(fx.p.stops && ["c0", "a0", "c1", "a1"].includes(f.k))).map((f) => f.type === "color" ? <Color key={f.k} label={f.label} value={String(fx.p[f.k]).slice(0, 7)} onSet={(v) => set(f.k, v)} kp={{ id: FXK + id, p: "p." + f.k }} />
      : f.type === "mode" ? <div key={f.k}><label className="prop"><span>{f.label}</span><select className="fx-mode" value={String(fx.p.mode ?? "linear")} onChange={(e) => set("mode", e.target.value)}><option value="linear">Linear</option><option value="radial">Radial</option></select></label>
          <GradientBar stops={baseStops(fx.p)} onChange={(st, label, key) => useApp.getState().setScene(setFx(useApp.getState().doc.scene, id, { stops: JSON.stringify(st) }), FX_LABEL[fx.kind] + ": " + label, key ? "fx:" + id + key : null)} />
          <p className="dim">Custom gradient: click the bar to add colour points. On the canvas (Select tool) drag the pin to move it, the square to set {fx.p.mode === "radial" ? "the radius" : "the angle and length"}.</p></div>
      : f.type === "blend" ? <label key={f.k} className="prop"><span>{f.label}</span><select className="fx-blend" value={String(fx.p[f.k] ?? "normal")} onChange={(e) => set(f.k, e.target.value)}>{["normal", "multiply", "screen", "overlay", "add", "color"].map((m) => <option key={m}>{m}</option>)}</select></label>
      : <Num key={f.k} label={f.label} min={f.min} max={f.max} step={f.step ?? 1} value={Number(fxVal(fx.p, fx.kind, f.k, sc.frame.w, sc.frame.h)) || 0} onSet={(v) => set(f.k, v)} kp={{ id: FXK + id, p: "p." + f.k }} />)}
    <p className="dim">◇ next to a setting animates it (a key at the playhead); its keys show on this layer's row in the timeline.</p>
    <p className="dim">Depth {sc.nodes[id].depth.toFixed(2)}: layers in front of it cover it, layers behind get its {fx.kind === "gradient" ? "gradient" : "light"}. Drag its card in the Depth view to move it.</p>
  </div>;
}
// gradient direction + spread over several shapes: one gradient ACROSS the selection, or the same one on EACH object
function GradSpread({ shapes }: { shapes: ShapeNode[] }) {
  const sc = useApp((st) => st.doc.scene), a0 = angleOf(sc, shapes[0]) ?? 90, kind = shapes[0].fill?.type === "radial" ? "radial" : "linear";
  const [mode, setMode] = useState<"all" | "each">("all");
  const go = (angle: number, m: "all" | "each", label: string) => useApp.getState().setScene(gradientAcross(useApp.getState().doc.scene, shapes.map((q) => q.id), angle, shapes.length > 1 ? m : "each", kind), label, "gradspread:" + label);
  return <div className="grad-spread">
    {kind === "linear" ? <label className="prop slider" data-k="gradAngle"><span>Angle°</span><input type="range" className="grad-angle" min={0} max={359} value={a0} onChange={(e) => go(+e.target.value, mode, "Gradient angle")} /><code>{a0}</code></label> : null}
    {shapes.length > 1 ? <div className="row grad-mode">
      <button className={"grad-all" + (mode === "all" ? " on" : "")} title="One gradient across all the selected shapes (each shows its part)" onClick={() => { setMode("all"); go(a0, "all", "Gradient across the selection"); }}>Across the selection</button>
      <button className={"grad-each" + (mode === "each" ? " on" : "")} title="The same gradient on each shape" onClick={() => { setMode("each"); go(a0, "each", "Gradient on each object"); }}>Each object</button>
    </div> : null}
  </div>;
}

// Properties (right, under the Scene list): tabs like Blender's - Object (only while something is selected), the mode's tabs that fit the
// selection (Generator...), Scene (always). Deselecting hides the object tabs.
// UI4: the right side = two tabs, Layers (the scene / character parts) | Properties (only what applies to the picked thing)
// Phase 0.6: a clip picked on the Motion row asks for its tab (remembered: the panel may not be showing yet)
let clipAsk = 0; if (typeof window !== "undefined") window.addEventListener("t2-showclip", () => { clipAsk = Date.now(); });
export function RightTabs() {
  const [tab, setTab] = useState<"layers" | "props">(() => { if (Date.now() - clipAsk < 2000) return "props"; try { return localStorage.getItem("t2.rtab") === "props" ? "props" : "layers"; } catch { return "layers"; } });
  const go = (t: "layers" | "props") => { setTab(t); try { localStorage.setItem("t2.rtab", t); } catch { /* fine */ } };
  useEffect(() => { const f = () => go("props"); window.addEventListener("t2-showclip", f); return () => window.removeEventListener("t2-showclip", f); }, []);      // Phase 0.6: a clip clicked on the Motion row = its settings here
  return <div className="t2-rtabs" data-rtab={tab}>
    <div className="rt-head"><button className={"rt-tab" + (tab === "layers" ? " on" : "")} data-rt="layers" onClick={() => go("layers")}>Layers</button><button className={"rt-tab" + (tab === "props" ? " on" : "")} data-rt="props" onClick={() => go("props")}>Properties</button></div>
    {tab === "layers" ? <Outliner /> : <Properties />}
  </div>;
}
export function Properties() {
  const scene = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), ready = useApp((s) => s.modeReady), mode = useApp((s) => s.mode), clipSel = useMC((q) => q.sel);
  const m = ready ? activeMode() : null;
  const tabs: { id: string; icon: string; title: string; body: JSX.Element }[] = [];
  if (sel.length) tabs.push({ id: "object", icon: "◆", title: "Object: transform, shape, fill, look", body: <Inspector /> });
  for (const t of m?.tabs ?? []) if (t.show(scene, sel)) tabs.push({ id: t.id, icon: t.icon, title: t.title, body: <t.Body /> });
  if (clipSel && mclipsOf(scene).some((c) => c.id === clipSel)) tabs.push({ id: "clip", icon: "🎥", title: "Motion clip: time, blend, fades, weight, body parts (Phase 0.6)", body: <MotionClipPanel /> });
  tabs.push({ id: "mods", icon: "🧩", title: "Modifiers: wiggle, wave, orbit, path follow, stagger, flicker, blink, wind (with affect lists)", body: <ModifiersPanel /> });
  tabs.push({ id: "scene", icon: "🎬", title: "Scene: frame, background, wind, samples", body: <><Inspector sceneOnly />{m?.ScenePanel ? <m.ScenePanel /> : null}</> });
  const [want, setWant] = useState<string>(() => (Date.now() - clipAsk < 2000 ? "clip" : "object"));
  useEffect(() => { const f = () => setWant("clip"); window.addEventListener("t2-showclip", f); return () => window.removeEventListener("t2-showclip", f); }, []);
  const prefer = sel.length && tabs.some((t) => t.id === "generator") && want === "object" && !(scene.nodes[sel[0]]?.kind === "shape" && (scene.nodes[sel[0]] as ShapeNode).gi === undefined) ? "generator" : want;      // a generator selected: its settings first
  const cur = tabs.find((t) => t.id === prefer) ?? tabs.find((t) => t.id === want) ?? tabs.find((t) => t.id === (sel.length ? "object" : "scene")) ?? tabs[0];      // a tab that is gone (deselect) falls back to Scene
  return (
    <div className="t2-props" data-mode={mode} data-tab={cur.id}>
      <div className="ptabs">{tabs.map((t) => <button key={t.id} data-ptab={t.id} className={t.id === cur.id ? "on" : ""} title={t.title} onClick={() => setWant(t.id)}>{t.icon}</button>)}</div>
      <div className="pbody">{cur.body}</div>
    </div>
  );
}

// draw-on (round 7): the outline grows from its start over some frames - routes on maps, underlines, scribbles
function DrawOnEditor({ ids }: { ids: Id[] }) {
  const sc = useApp((st) => st.doc.scene), d = (sc.nodes[ids[0]]?.extra as { drawOn?: { at: number; dur: number; reverse?: boolean } } | undefined)?.drawOn;
  const set = (p: { at?: number; dur?: number; reverse?: boolean } | null, label: string) => { const S = useApp.getState(); S.setScene(setExtra(S.doc.scene, ids, { drawOn: p === null ? undefined : { ...(d ?? { at: S.frame, dur: 24 }), ...p } }), "Draw on: " + label, "drawon:" + label); };
  return <div className="drawon-editor">
    <label className="prop chk"><input type="checkbox" className="drawon-on" checked={!!d} onChange={(e) => set(e.target.checked ? {} : null, "on / off")} /><span>Draw on (the line grows)</span></label>
    {d ? <><Num label="Starts at frame" min={0} value={d.at} onSet={(v) => set({ at: v }, "start")} /><Num label="Frames to draw" min={0} max={2000} value={d.dur} onSet={(v) => set({ dur: v }, "length")} />
      <label className="prop chk"><input type="checkbox" checked={!!d.reverse} onChange={(e) => set({ reverse: e.target.checked }, "reverse")} /><span>From the other end</span></label></> : null}
  </div>;
}
