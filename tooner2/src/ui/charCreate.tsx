// K2a (TOONER2_FEATURE_PLAN.md "K plan", mockup m15 B): the Character Editor's first step, Create. The real canvas (Viewport) sits in the
// editor with the drawing tools on its left; the right side: tool options, Layers (the parts: order, Alt+drag = copy, rename), Symmetry,
// a live preview. Strokes go into the chosen part. Next = the draft becomes a rigged character (step Skeleton).
import { useEffect, useMemo, useRef, useState } from "react";
import Viewport from "./Viewport";
import { useApp } from "./store";
import { fitFrame } from "./actions";
import { penOptions } from "./tools";
import { FillEditor } from "./Panels";
import { toggleBrushWin } from "./brushSettings";
import { BrushBar } from "./brushPanel";
import { GuideButton } from "./guideView";
import { brush } from "./brushTool";
import { widthOpts } from "./widthTool";
import { xform } from "./transformTool";
import { TransformPanel } from "./TransformPanel";
import { LiquifyPanel } from "./liquifyTool";
import { VffdPanel } from "./viewFfd";
import { applyProfile, canWidth, ribbonOf, toRibbon, withRibbon, type Profile } from "../core/widthProfile";
import { updateNodes } from "../core/doc";
import { createHooks, useCreate } from "./createState";
import { setCharMode, useCharMode, type CharMode } from "./charMode";
import { copyNodes, deleteNodes, pasteNodes, subtree, uid } from "../core/doc";
import { draftOf, draftParts, draftToParts, freshShapes, makeMirrorReal, moveInto, newDraft, NEEDED, partStatus, setDraft, withMirror } from "../core/charDraft";
import { charThumb } from "../core/myChars";
import type { GroupNode, Id, Scene, ShapeNode } from "../core/types";

const S = () => useApp.getState();
let startRoot = new Set<Id>(), unsub: (() => void) | null = null, before: { tool: string; cm: CharMode } | null = null;      // the tool / Character mode to go back to (drawing tools switch to Edit mode)
export let selectionAtOpen: Id[] = [];
// open / close the Create session (the draft stays in the scene until Next makes it a character, or Cancel restores the scene)
export function startCreate() {
  if (useCreate.getState().on) return;
  selectionAtOpen = S().selection.slice(); before = { tool: S().tool, cm: useCharMode.getState().mode };
  const s0 = S().doc.scene, r = newDraft(s0, s0.frame.w / 2); S().setScene(r.scene, "New character: draw it");
  const body = draftParts(r.scene, r.id).find((c) => r.scene.nodes[c].name === "Body") ?? null;
  startRoot = new Set(s0.root);
  useCreate.setState({ on: true, draft: r.id, active: body }); S().select([]); S().setTool("curve");
  const check = () => setTimeout(adopt, 30); createHooks.adopt = adopt;
  window.addEventListener("pointerup", check); window.addEventListener("keyup", check);
  unsub = () => { window.removeEventListener("pointerup", check); window.removeEventListener("keyup", check); };
}
export function endCreate() { unsub?.(); unsub = null; useCreate.setState({ on: false, draft: null, active: null }); if (before) { const b = before; before = null; S().setTool(b.tool); if (useCharMode.getState().mode !== b.cm) setCharMode(b.cm); } }
// new strokes (made at the top level by the tools) -> into the chosen part, in the same step of the history as the stroke itself
function adopt() {
  const st = useCreate.getState(); if (!st.on || !st.draft) return;
  const s = S().doc.scene; if (!s.nodes[st.draft]) return;
  const fresh = freshShapes(s, startRoot); if (!fresh.length) return;
  const part = st.active && s.nodes[st.active] ? st.active : draftParts(s, st.draft)[0]; if (!part) return;
  S().preview(moveInto(s, fresh, part)); S().select(fresh);
}
// Next: the draft -> a rigged character (null when nothing is drawn)
export function finishDraft(rig: (s: Scene, ids: Id[], template: string) => { scene: Scene; id: Id | null }): Id | null {
  const st = useCreate.getState(), s = S().doc.scene; if (!st.draft || !s.nodes[st.draft]) return null;
  if (!subtree(s, st.draft, []).some((q) => s.nodes[q]?.kind === "shape")) { S().say("Draw the character first (pick a part on the right, then draw)"); return null; }
  const r = draftToParts(s, st.draft), c = rig(r.scene, r.parts, "biped"); if (!c.id) return null;
  endCreate(); S().setScene({ ...c.scene, nodes: { ...c.scene.nodes, [c.id]: { ...c.scene.nodes[c.id], name: s.nodes[st.draft].name === "New character" ? "Character" : s.nodes[st.draft].name } } }, "New character: rigged"); S().select([c.id]); return c.id;
}
export function dropDraft() { const st = useCreate.getState(); if (st.draft && S().doc.scene.nodes[st.draft]) S().preview(deleteNodes(S().doc.scene, [st.draft])); endCreate(); }

// ---- the stage: the drawing tools + the real canvas ----
const TOOLS: [string, string, string][] = [["select", "➤", "Select / move (Alt+drag = a copy)"], ["direct", "◇", "Edit points"], ["pen", "✒", "Pen: click = corner, drag = curve"], ["curve", "∿", "Curvature pen: click = smooth points (Alt = corner); on a shape: drag a point = move it, drag an edge = a new point, double-click a point = corner / smooth"], ["freehand", "✎", "Freehand (Smooth on the right)"], ["rect", "▭", "Rectangle"], ["ellipse", "◯", "Ellipse"], ["polygon", "⬠", "Polygon"],
  ["|", "", "Paint"], ["paintbrush", "🖌", "Brush: paint strokes (Brush Settings on the right)"], ["eraser", "⌫", "Eraser: clears pixels of Paint layers (Brush > Output: Raster) with the brush"], ["width", "⟛", "Width: press on a line, drag away = thicker there, toward it = thinner"], ["gradient", "◐", "Gradient: drag on the selected shape (its fill type in Paint on the right)"],
  ["|", "", "Deform"], ["xform", "⌇", "Warp / transform: the box handles; Warp bends the selection (style + bend on the right)"], ["liquify", "≋", "Liquify: brush over the selected shapes (push, twirl, pucker, bloat…)"], ["viewffd", "▦", "FFD: a lattice over the selection (or the picked part): drag points, shape presets on the right"]];
const pickTool = (id: string) => { if (id === "xform") xform.mode = "warp"; S().setTool(id); };
export function CreateStage() {
  const tool = useApp((s) => s.tool), bg = useCreate((q) => q.bg) ?? "#2f3542", setBg = (c: string) => useCreate.setState({ bg: c });      // the page colour while drawing (K3: shared with the Views step)
  useEffect(() => { const id = requestAnimationFrame(() => requestAnimationFrame(fitFrame)); return () => cancelAnimationFrame(id); }, []);
  return <div className="cc-stage">
    <div className="cc-tools">{TOOLS.map(([id, ic, tip], i) => id === "|" ? <i key={"s" + i} className="cc-tsep" title={tip} /> : <button key={id} data-ctool={id} className={tool === id ? "on" : ""} title={tip} onClick={() => pickTool(id)}>{ic}</button>)}</div>
    <div className="cc-canvas" style={{ background: bg }}>
      <div className="cc-bar"><button className={"cc-sym-btn" + (useSym() ? " on" : "")} onClick={toggleSym}>◧ Symmetry: {useSym() ? "on" : "off"}</button>{["#2f3542", "#ece6d8", "#ffffff", "#1d1d21"].map((c) => <button key={c} className={"cc-bg" + (bg === c ? " on" : "")} style={{ background: c }} title="Canvas background (not part of the character)" onClick={() => setBg(c)} />)}<button onClick={fitFrame}>Fit</button></div>
      {tool === "paintbrush" || tool === "eraser" ? <BrushBar /> : null}
      <Viewport />
    </div>
  </div>;
}
const useSym = () => useApp((s) => { const d = useCreate.getState().draft; return !!(d && draftOf(s.doc.scene.nodes[d])?.sym); });
const toggleSym = () => { const d = useCreate.getState().draft; if (!d) return; const on = !draftOf(S().doc.scene.nodes[d])?.sym; S().setScene(setDraft(S().doc.scene, d, (q) => ({ ...q, sym: on })), on ? "Symmetry on" : "Symmetry off"); };

// ---- the side: tool options, layers, symmetry, preview ----
export function CreateSide() {
  const sc = useApp((s) => s.doc.scene), draft = useCreate((q) => q.draft), active = useCreate((q) => q.active), tool = useApp((s) => s.tool), fill = useApp((s) => s.fillColor);
  const [open, setOpen] = useState<Set<Id>>(new Set()), [ren, setRen] = useState<{ id: Id; name: string } | null>(null), [smooth, setSmooth] = useState(penOptions.smooth), drag = useRef<Id | null>(null), [over, setOver] = useState<Id | null>(null);
  const d = draft ? draftOf(sc.nodes[draft]) : null, sel = useApp((q) => q.selection);
  const selShapes = [...new Set(sel.flatMap((q) => subtree(sc, q, [])))].map((q) => sc.nodes[q]).filter((n): n is ShapeNode => n?.kind === "shape");
  const preview = useMemo(() => (draft && sc.nodes[draft] ? charThumb(withMirror(sc, draft, 1), draft) : ""), [sc, draft]);
  if (!draft || !d) return null;
  const parts = draftParts(sc, draft).slice().reverse(), st = partStatus(sc, draft), missing = st.filter((q) => !q.id).map((q) => q.name);      // top of the list = in front
  const pick = (id: Id) => { useCreate.setState({ active: id }); S().select([id]); };
  const shapesIn = (p: Id) => subtree(sc, p, []).filter((q) => sc.nodes[q]?.kind === "shape");
  // drop `src` on the row of `tgt`: in front of it (a part among the parts, a shape into that part / in front of that shape); Alt = a copy
  const drop = (src: Id, tgt: Id, copy: boolean) => {
    const s0 = S().doc.scene, T = s0.nodes[tgt], isPart = (q: Id) => s0.nodes[q]?.parent === draft; if (!T || src === tgt) return;
    let s1 = s0, moving = src;
    if (copy) { const c = copyNodes(s0, [src]); if (!c) return; const r = pasteNodes(s0, c); s1 = r.scene; moving = r.ids[0]; if (isPart(src)) s1 = { ...s1, nodes: { ...s1.nodes, [moving]: { ...s1.nodes[moving], name: s0.nodes[src].name + " copy" } } }; }
    if (isPart(src)) { const kids = (s1.nodes[draft] as GroupNode).children.filter((c) => c !== moving), at = isPart(tgt) ? kids.indexOf(tgt) + 1 : kids.length; s1 = moveInto(s1, [moving], draft, at); }
    else { const parent = isPart(tgt) ? tgt : s0.nodes[tgt].parent!, kids = (s1.nodes[parent] as GroupNode).children.filter((c) => c !== moving), at = isPart(tgt) ? kids.length : kids.indexOf(tgt) + 1; s1 = moveInto(s1, [moving], parent, at); }
    S().setScene(s1, copy ? "Copy (Alt+drag)" : "Layer order"); if (copy) S().select([moving]);
  };
  const row = (id: Id, depth: number) => {
    const n = sc.nodes[id], isPart = depth === 0, kids = isPart ? shapesIn(id) : [], need = isPart && NEEDED.some((q) => q.toLowerCase() === n.name.toLowerCase());
    return <div key={id}>
      <div className={"cc-row" + (isPart && active === id ? " on" : "") + (over === id ? " over" : "") + (isPart ? " part" : " shape")} data-layer={n.name} data-id={id} draggable
        onDragStart={(e) => { drag.current = id; e.dataTransfer.effectAllowed = "copyMove"; }} onDragOver={(e) => { e.preventDefault(); setOver(id); }} onDragLeave={() => setOver(null)}
        onDrop={(e) => { e.preventDefault(); setOver(null); if (drag.current) drop(drag.current, id, e.altKey); drag.current = null; }}
        onClick={() => (isPart ? pick(id) : S().select([id]))} onDoubleClick={() => setRen({ id, name: n.name })}>
        {isPart ? <i className="cc-tw" onClick={(e) => { e.stopPropagation(); const o = new Set(open); if (o.has(id)) o.delete(id); else o.add(id); setOpen(o); }}>{open.has(id) ? "▾" : "▸"}</i> : <i className="cc-tw" />}
        {isPart ? "📁 " : ""}{ren?.id === id ? <input className="cc-ren" autoFocus value={ren.name} onClick={(e) => e.stopPropagation()} onChange={(e) => setRen({ id, name: e.target.value })} onBlur={() => { if (ren.name.trim()) S().setScene({ ...S().doc.scene, nodes: { ...S().doc.scene.nodes, [id]: { ...S().doc.scene.nodes[id], name: ren.name.trim() } } }, "Rename"); setRen(null); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setRen(null); }} /> : <b>{n.name}</b>}
        {isPart ? <span className={"cc-cnt" + (kids.length ? " ok" : "")}>{kids.length ? (need ? "✓ " : "") + kids.length : need ? "empty" : "0"}</span> : null}
        <i className={"cc-eye" + (n.visible ? "" : " off")} title="Show / hide while drawing" onClick={(e) => { e.stopPropagation(); S().setScene({ ...S().doc.scene, nodes: { ...S().doc.scene.nodes, [id]: { ...n, visible: !n.visible } } }, n.visible ? "Hide" : "Show"); }}>👁</i>
      </div>
      {isPart && open.has(id) ? kids.slice().reverse().map((k) => row(k, 1)) : null}
    </div>;
  };
  const addPart = () => { const g: GroupNode = { id: uid("g"), kind: "group", name: "part " + (parts.length + 1), parent: draft, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: [] }; const s0 = S().doc.scene, D = s0.nodes[draft] as GroupNode; S().setScene({ ...s0, nodes: { ...s0.nodes, [g.id]: g, [draft]: { ...D, children: [...D.children, g.id] } } }, "Add part"); pick(g.id); setRen({ id: g.id, name: g.name }); };
  const delPart = () => { if (!active) return; S().setScene(deleteNodes(S().doc.scene, [active]), "Delete part"); useCreate.setState({ active: draftParts(S().doc.scene, draft)[0] ?? null }); };
  return <>
    <div className="ced-card cc-opts" data-tool={tool}><h4><GuideButton id={"tool-" + tool} />{TOOLS.find((q) => q[0] === tool)?.[2].split(":")[0] ?? "Tool"}</h4>
      {["select", "direct", "pen", "curve", "freehand", "rect", "ellipse", "polygon"].includes(tool) ? <label className="ced-row"><span>Fill colour</span><input type="color" className="cc-fill" value={fill} onChange={(e) => useApp.setState({ fillColor: e.target.value })} /></label> : null}
      {tool === "freehand" ? <label className="ced-row"><span>Smooth</span><span className="ced-sv"><input type="range" className="cc-smooth" min={0} max={1} step={0.05} value={smooth} onChange={(e) => { penOptions.smooth = +e.target.value; setSmooth(+e.target.value); }} /><em>{Math.round(smooth * 100)}%</em></span></label> : null}
      {tool === "pen" || tool === "curve" || tool === "freehand" ? <label className="ced-row"><span>Line width</span><span className="ced-sv"><input type="range" className="cc-width" min={1} max={40} value={penOptions.width} onChange={(e) => { penOptions.width = +e.target.value; setSmooth(penOptions.smooth + 0); }} /><em>{penOptions.width}px</em></span></label> : null}
      {tool === "paintbrush" || tool === "eraser" ? <><label className="ced-row"><span>Colour</span><input type="color" className="cc-fill" value={fill} onChange={(e) => useApp.setState({ fillColor: e.target.value })} /></label>
        <label className="ced-row"><span>Size</span><span className="ced-sv"><input type="range" className="cc-bsize" min={0.5} max={300} step={0.5} value={brush.size} onChange={(e) => { brush.size = +e.target.value; setSmooth(penOptions.smooth + 0); }} /><em>{brush.size.toFixed(1)}</em></span></label>
        <div className="ced-btns"><button className="cc-brush-settings" onClick={() => toggleBrushWin()}>▦ Brush Settings… (F5)</button></div></> : null}
      {tool === "width" ? <><label className="ced-row"><span>Spread</span><span className="ced-sv"><input type="range" className="cc-wsize" min={0.05} max={1} step={0.05} value={widthOpts.size} onChange={(e) => { widthOpts.size = +e.target.value; setSmooth(penOptions.smooth + 0); }} /><em>{Math.round(widthOpts.size * 100)}%</em></span></label><p className="ced-p">How far along the line a change blends. Profiles for whole lines: Paint › Line weight.</p></> : null}
      {tool === "gradient" ? <p className="ced-p">Select a shape, set its fill to linear / radial / freeform in Paint below, then drag on it to place the gradient.</p> : null}
      {tool === "xform" ? <TransformPanel /> : null}
      {tool === "liquify" ? <LiquifyPanel noAnim /> : null}
      {tool === "viewffd" ? <><VffdPanel /><p className="ced-p">The lattice covers the selected shapes, or the picked part when nothing is selected.</p></> : null}
      <p className="ced-p">New shapes go into <b>{active && sc.nodes[active] ? sc.nodes[active].name : "—"}</b> (pick a part below). Head and body only here: the face is made in Face mode.</p></div>
    {selShapes.length ? <PaintCard shapes={selShapes} /> : null}
    <div className="ced-card cc-layers"><h4><GuideButton id="create-layers" />Layers <span className="ced-h-note">drag = order · Alt+drag = copy · double-click = rename</span></h4>
      <div className="cc-list">{parts.map((p) => row(p, 0))}</div>
      <div className="ced-btns"><button className="cc-add-part" onClick={addPart}>＋ Part</button><button className="cc-del-part danger" disabled={!active} onClick={delPart}>🗑 Part</button></div>
      {missing.length ? <p className="ced-p cc-missing">Not there (rename a part to one of these, so it binds to its bone): {missing.join(", ")}</p> : <p className="ced-p">Every body part is named: Next binds them to the bones.</p>}</div>
    <div className="ced-card cc-symm"><h4><GuideButton id="create-symmetry" />Symmetry</h4>
      <label className="ced-check ced-fin-check"><input type="checkbox" className="cc-sym" checked={d.sym} onChange={toggleSym} /> Draw the left half: the right half follows (lighter); arm_L → arm_R</label>
      <div className="ced-btns"><button className="cc-make-real" disabled={!d.sym} title="The mirrored half becomes its own shapes (to change it separately)" onClick={() => S().setScene(makeMirrorReal(S().doc.scene, draft), "Make the mirror real")}>Make real</button><button className="cc-axis" title="The symmetry line through the middle of the selection" disabled={!S().selection.length} onClick={() => { const s0 = S().doc.scene, xs: number[] = []; for (const q of S().selection) for (const id of subtree(s0, q, [])) { const n = s0.nodes[id]; if (n?.kind === "shape") xs.push(n.t.x); } if (xs.length) S().setScene(setDraft(s0, draft, (q) => ({ ...q, axis: (Math.min(...xs) + Math.max(...xs)) / 2 })), "Symmetry line"); }}>Line here</button></div></div>
    <div className="ced-card cc-prev"><h4>Preview</h4>{preview ? <img src={"data:image/svg+xml;utf8," + encodeURIComponent(preview)} width={120} height={120} alt="" /> : null}<p className="ced-p">As it will look (front view, the mirror included). The turn views come after the skeleton.</p></div>
  </>;
}
// the selected shapes' paint: fill (solid, linear / radial gradient, freeform gradient, pattern, picture / my pattern with tile size,
// angle, tint), outline, and the line weight profile of lines
function PaintCard({ shapes }: { shapes: ShapeNode[] }) {
  const ids = shapes.map((n) => n.id), a = shapes[0];
  const edit = (field: string, f: (n: ShapeNode) => ShapeNode) => S().setScene(updateNodes(S().doc.scene, ids, (n) => (n.kind === "shape" ? f(n) : n)), "Edit " + field, "edit:" + field + ":" + ids.join(","));
  const lines = shapes.filter((n) => canWidth(n)), w0 = lines.length ? Math.max(...(ribbonOf(lines[0])?.w ?? [lines[0].stroke?.width ?? 6])) : 6;
  const prof = (p: Profile) => S().setScene(updateNodes(S().doc.scene, lines.map((n) => n.id), (n) => { if (n.kind !== "shape") return n; const r = toRibbon(n); const rb = r ? ribbonOf(r) : null; return r && rb ? withRibbon(r, applyProfile(rb, p, w0)) : n; }), "Line weight: " + p);
  return <div className="ced-card cc-paint"><h4>Paint <span className="ced-h-note">{shapes.length} shape{shapes.length > 1 ? "s" : ""}</span></h4>
    <FillEditor shapes={shapes} edit={edit} />
    {!ribbonOf(a) ? <><label className="prop"><span>Outline</span><input type="checkbox" className="cc-stroke-on" checked={!!a.stroke} onChange={(e) => edit("stroke", (n) => ({ ...n, stroke: e.target.checked ? { color: n.stroke?.color || "#101018", width: n.stroke?.width || 4 } : null }))} /></label>
      {a.stroke ? <><label className="prop"><span>Outline colour</span><input type="color" value={a.stroke.color} onChange={(e) => edit("stroke colour", (n) => ({ ...n, stroke: { width: n.stroke?.width ?? 4, color: e.target.value } }))} /></label>
        <label className="prop slider"><span>Weight</span><input type="range" className="cc-sweight" min={0.5} max={60} step={0.5} value={a.stroke.width} onChange={(e) => edit("stroke width", (n) => ({ ...n, stroke: { color: n.stroke?.color ?? "#101018", width: +e.target.value } }))} /><code>{a.stroke.width}</code></label></> : null}</> : null}
    {lines.length ? <><div className="dim">Line weight (profile)</div><div className="ced-btns cc-profiles">{([["even", "▬ Even"], ["taper", "◆ Taper"], ["start", "◀ Start thin"], ["end", "▶ End thin"]] as [Profile, string][]).map(([p, l]) => <button key={p} data-prof={p} onClick={() => prof(p)}>{l}</button>)}</div><p className="ced-p">Or the Width tool (⟛): drag on the line where it should be thicker / thinner.</p></> : null}
  </div>;
}
