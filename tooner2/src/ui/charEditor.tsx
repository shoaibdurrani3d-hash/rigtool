// 🦴 Character Editor (owner 2026-12-05, TOONER2_FEATURE_PLAN.md sections 8 + 9 / V1): a popup like Cartoon Animator's that makes a
// character in 6 clear steps - ① Import (an SVG, art from the canvas or the stick person) · ② Skeleton (template cards, fit the joints,
// add / delete bones, auto-fit to named parts) · ③ Attach parts (drag the part slots onto bones; box / Ctrl select several and attach them
// together) · ④ IK / FK (bone settings, several bones at once) · ⑤ Bend & mesh (V3) · ⑥ 360 views (V4: each part per view, core/views.ts).
import { GuideButton } from "./guideView";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { askUser } from "./actions";
import { useApp } from "./store";
import { boneLines, fitJoint } from "./boneTool";
import { hitTest } from "./hit";
import { Renderer } from "../render/renderer";
import { affApply, affInv, geomBox, worldAff } from "../core/geom";
import { geomToPaths, mapPaths, parseD, toD } from "../core/paths";
import { subtree } from "../core/doc";
import { addStickPerson } from "../core/stickPerson";
import { BEND_PRESETS, bendOpts, bendPreset, chainOf, zoneLengths, type BendMesh, type BendOpts, type BendShape } from "../core/bend";
import type { Skin } from "../core/skin";
import { drawMeshGrids, meshView, setMeshView } from "./Viewport";
import { fitPart, rigHeight, type PartFit } from "../core/rig";
import { normView, addBone, boneTip, charOf, clampRig, ikChain, isIkEnd, mirrorPose, moveRoot, nameHint, partOf, pinFrom, pinPoint, poseBones, removeBone, restAt, rigOf, ROLES, setPartBend, setPartSkin, setRig, skinNeighbours, solveIK2, turnBone, twoAngles, TEMPLATES, VIEW_NAMES, nearestSlot, viewSide, type Bone, type Rig, type Role, type Side } from "../core/rig";
import GUIDE from "../data/characterGuide.md?raw";
import { mirrorTurn, offsetAt, parseKey, resetOff, setKeys, setOff, copyToNeighbours, mirrorView, vkey, type VOff } from "../core/views";
import { ROW_NAME, rowOf, TURN_NAME, TurnGrid } from "./turnGrid";
import { namesByPicture, attachAtJoint, attachParts, attachRest, attachTo, autoAttachByNames, bendParts, detachAll, detachPart, isAttached, limbPair, moveInOrder, partOrder, setPartOrder } from "../core/charImport";
import type { Id, Scene } from "../core/types";
import { charThumb, packCharacter } from "../core/myChars";
import { saveMyChar } from "./myCharStore";
import { saveText } from "../platform";
import { CreateSide, CreateStage, endCreate, finishDraft, selectionAtOpen, startCreate } from "./charCreate";
import { useCreate } from "./createState";
import { ViewsSide, ViewsStage } from "./viewsStep";
import { useStudio } from "./viewStudio";

const S = () => useApp.getState();
export type Step = "import" | "skeleton" | "attach" | "bones" | "bend" | "views" | "finish";
type Tool = "attach" | "pose" | "addbone" | "fit" | "delete" | "pin" | "zone" | "vmove" | "vhide";
const firstTool = (st: Step): Tool => (st === "skeleton" ? "fit" : st === "bones" ? "pose" : st === "bend" ? "zone" : st === "views" ? "vmove" : "attach");
// open = the popup is shown; id = the character (null = a new one, step ① only); sel / sels = the selected part(s); bone / bones = bone(s)
export const useCharEditor = create<{ open: boolean; id: Id | null; step: Step; before: Scene | null; file: string; sel: Id | null; sels: Id[]; fit: boolean; tool: Tool; bone: string | null; bones: string[]; joint: string | null }>(() => ({ open: false, id: null, step: "attach", before: null, file: "", sel: null, sels: [], fit: false, tool: "attach", bone: null, bones: [], joint: null }));      // joint = ⑤: the joint being set (its lower bone)
const fresh = { sel: null, sels: [], fit: false, bone: null, bones: [], joint: null };
let toolBefore = "";      // the canvas tool when the editor opened (Cancel puts it back: making the stick person picks the Pose tool)
let guard: ((id: Id) => boolean) | null = null;
/** characters that have an editor of their own (a builder): the guard opens that one and says true */
export const setEditorGuard = (f: (id: Id) => boolean) => { guard = f; };
export const openCharEditor = (id: Id, file = "", step: Step = "attach") => { if (guard?.(id)) return; toolBefore = S().tool; useCharEditor.setState({ ...fresh, open: true, id, step, before: S().doc.scene, file, tool: firstTool(step) }); };
export const openNewCharacter = () => { toolBefore = S().tool; useCharEditor.setState({ ...fresh, open: true, id: null, step: "import", before: S().doc.scene, file: "", tool: "attach" }); };
const toolBack = () => { if (toolBefore && S().tool !== toolBefore) S().setTool(toolBefore); };
if (typeof window !== "undefined") (window as unknown as { __t2openCharEditor?: (id: Id) => void }).__t2openCharEditor = (id: Id) => openCharEditor(id);      // the viewport's double-click (Select tool, Character mode)
const close = () => useCharEditor.setState({ ...fresh, open: false, id: null, before: null });
// owner 2026-12-08: what is made in the editor reaches the scene only with Save / Done; leaving any other way asks first
const changed = () => { const b = useCharEditor.getState().before; return !!b && b !== S().doc.scene; };
async function askLeave(save: () => void, discard: () => void) {
  if (!changed()) { discard(); return; }
  const a = await askUser("Save the character?", "You changed this character in the editor. Save puts it in the scene; Don't save leaves the scene as it was before you opened the editor.", ["Save", "Don't save", "Keep editing"]);
  if (a === "Save") save(); else if (a === "Don't save") discard();
}

// making characters lives in modes/character.tsx (it imports this file): it hands its functions over here
export type CharMakers = {
  fit: (s: Scene, charId: Id, template: string) => Scene;      // a template's skeleton fitted to the art (every part detached)
  importSvg: (s: Scene, text: string, template: string) => { scene: Scene; id: Id | null; warnings: string[] };
  rigSel: (s: Scene, ids: Id[], template: string) => { scene: Scene; id: Id | null };
  partViews?: (p: { id: Id; rig: Rig; part: Id; onView: (v: number) => void }) => React.ReactElement | null;      // V4 ⑥: the part's drawing per view
  studio?: (charId: Id) => void;      // the Views studio (on the canvas)
};
let fitTemplateFn: CharMakers["fit"] | null = null, importFn: CharMakers["importSvg"] | null = null, rigSelFn: CharMakers["rigSel"] | null = null;
let makers: CharMakers | null = null;
export const setCharMakers = (m: CharMakers) => { fitTemplateFn = m.fit; importFn = m.importSvg; rigSelFn = m.rigSel; makers = m; };
type Hot = { kind: "bone"; bone: string; name: string } | { kind: "joint"; upper: string; lower: string; name: string };
const COL: Record<string, string> = { R: "#ff7a45", L: "#3d9bff", C: "#ffd23f" };
function segD(px: number, py: number, h: [number, number], t: [number, number]) {
  const vx = t[0] - h[0], vy = t[1] - h[1], L2 = vx * vx + vy * vy || 1e-9, u = Math.max(0, Math.min(1, ((px - h[0]) * vx + (py - h[1]) * vy) / L2));
  return Math.hypot(px - h[0] - vx * u, py - h[1] - vy * u);
}
// the joints of a character: where a bone starts at its parent's tip (elbow, knee, neck...)
function jointsOf(sc: Scene, id: Id) {
  const L = boneLines(sc, id), by = new Map(L.map((q) => [q.id, q])), r = rigOf(sc.nodes[id])!;
  const out: { upper: string; lower: string; at: [number, number]; name: string }[] = [];
  for (const b of r.bones) { if (!b.parent) continue; const c = by.get(b.id), p = by.get(b.parent); if (!c || !p) continue; if (Math.hypot(c.h[0] - p.t[0], c.h[1] - p.t[1]) < 2) out.push({ upper: p.id, lower: c.id, at: c.h, name: `${p.name} + ${c.name}` }); }
  return out;
}
// what is under a world point: a joint (within 9 px) first, else a bone (within 10 px)
function hotAt(sc: Scene, id: Id, x: number, y: number, zoom: number): Hot | null {
  let best: Hot | null = null, bd = 9 / zoom;
  for (const j of jointsOf(sc, id)) { const d = Math.hypot(j.at[0] - x, j.at[1] - y); if (d < bd) { bd = d; best = { kind: "joint", upper: j.upper, lower: j.lower, name: j.name }; } }
  if (best) return best; bd = 10 / zoom;
  for (const L of boneLines(sc, id)) { const d = segD(x, y, L.h, L.t); if (d < bd) { bd = d; best = { kind: "bone", bone: L.id, name: L.name }; } }
  return best;
}
// a part's outline as a small SVG (the slot thumbnails)
function thumbOf(sc: Scene, pid: Id): { vb: string; paths: { d: string; fill: string; stroke: string; w: number }[] } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const paths: { d: string; fill: string; stroke: string; w: number }[] = [];
  for (const q of subtree(sc, pid, [])) {
    const n = sc.nodes[q]; if (!n || n.kind !== "shape" || !n.visible || n.geom.type === "text") continue;
    const W = worldAff(sc, n, false), sp = mapPaths(n.geom.type === "path" ? parseD(n.geom.d) : geomToPaths(n.geom), (x, y) => affApply(W, x, y) as [number, number]);
    for (const p of sp) for (const v of p.nodes) { x0 = Math.min(x0, v.x); y0 = Math.min(y0, v.y); x1 = Math.max(x1, v.x); y1 = Math.max(y1, v.y); }
    const fill = n.fill?.type === "solid" ? n.fill.color : n.fill ? "#9a9aa6" : "none";
    paths.push({ d: toD(sp), fill, stroke: n.stroke?.color ?? "none", w: (n.stroke?.width ?? 0) * Math.hypot(W[0], W[1]) });
  }
  const pad = Math.max(4, (x1 - x0 + y1 - y0) * 0.06);
  return { vb: x1 > x0 ? `${x0 - pad} ${y0 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}` : "0 0 1 1", paths };
}
function charBox(sc: Scene, id: Id) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of subtree(sc, id, [])) { const n = sc.nodes[q]; if (!n || n.kind !== "shape") continue; const b = geomBox(n.geom), W = worldAff(sc, n, false); for (const [a, c] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [x, y] = affApply(W, a, c); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } }
  for (const L of boneLines(sc, id)) for (const p of [L.h, L.t]) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  return x1 > x0 ? { x0, y0, x1, y1 } : { x0: 0, y0: 0, x1: 100, y1: 100 };
}


export function CharacterEditor() {
  const open = useCharEditor((q) => q.open), id = useCharEditor((q) => q.id); if (!open) return null;
  return createPortal(id ? <EditorWindow key={id} id={id} /> : <NewWindow />, document.body);
}
// the tools of each step (left strip on the stage)
const STEP_TOOLS: Partial<Record<Step, [Tool, string, string][]>> = {
  skeleton: [["fit", "✥", "Fit joints: drag a joint or a bone end onto your art (the art stays where it is)"], ["addbone", "➕", "Add bone: drag from a joint (it snaps) or anywhere; drag again from its end to chain"], ["delete", "🗑", "Delete bone: click a bone (its parts and child bones go to its parent)"]],
  attach: [["attach", "⬚", "Select / attach: drag part slots onto bones or joints; click a part, Ctrl+click or drag a box to select several"], ["pose", "🦴", "Test pose: drag a bone - the attached parts follow (not saved)"]],
  bend: [["zone", "⇕", "Bend zones: drag a yellow bar along its bone (where the bend starts / ends); click a joint ● to pick it; click a part to pick it"], ["pose", "🦴", "Test pose: drag a bone - the bends follow (not saved)"]],
  views: [["vmove", "⤢", "Move a part in THIS view: drag it (the other views blend from their neighbours)"], ["vhide", "👁", "Hide / show a part in this view: click it (hidden ones: click their slot at the top)"], ["pose", "🦴", "Test pose: drag a bone - check the views with a pose (not saved)"]],
  bones: [["pose", "✋", "Pose: drag a bone = turn it (FK); drag a ○ = the limb reaches (IK); □ = move the body; click a bone = its settings; drag a box = several bones"], ["pin", "📍", "Pin: click a ○ hand / foot handle - it stays put while the body moves (test)"]],
};
const HINTS: Record<string, string> = {
  "skeleton:fit": "Drag a joint or a bone end onto your art - the art never moves. Snap catches other joints and a grid.",
  "skeleton:addbone": "Drag from a joint (it snaps) to where the new bone ends; drag again from its end to chain bones.",
  "skeleton:delete": "Click a bone to delete it. Its parts and child bones go to its parent.",
  "attach:attach": "Drag a part from the top onto a bone (it lights up) · onto a joint ● = it bends · click / Ctrl+click / drag a box = select parts.",
  "attach:pose": "Test pose: drag any bone - the attached parts follow. ↺ Reset pose or another tool puts it back; nothing is saved.",
  "bend:zone": "Pick a part at the top · drag a yellow bar along the bone = where the bend starts / ends (outside: rigid) · click a joint ● to pick it · Test bend on top.",
  "bend:pose": "Test pose: drag any bone - the bends follow. ↺ puts it back; nothing is saved.",
  "views:vmove": "Pick a view on the right · drag a part = move it in this view only · its card: scale, turn, hide · the dashed outline = the front view.",
  "views:vhide": "Click a part = hide / show it in this view (a hand behind the body in the side view...). Hidden parts: click their slot at the top.",
  "views:pose": "Test pose: drag any bone - check the view with a pose. ↺ / another step puts it back; nothing is saved.",
  "bones:pose": "Drag a bone = turn it (FK) · drag a ○ = the limb reaches (IK) · drag □ = move the body · click a bone = its settings · drag a box = several bones.",
  "bones:pin": "Click a ○ hand / foot handle to pin it (red dot), then drag the □ body handle with ✋: pinned hands / feet stay put.",
};
const STEPS: [Step, string, string][] = [["import", "Create", "Draw the character (or import an SVG): head and body, one group per part"], ["views", "360 views", "Optional: draw the character from the other sides (Next skips it)"], ["skeleton", "Skeleton + IK/FK", "Fit the bones to the art; IK / FK and bone settings"], ["attach", "Attach parts", ""], ["bend", "Bend & mesh", ""], ["finish", "Finish", "Name it, save it to My characters (listed under ＋ New character…), export it"]];
const READY: Step[] = ["import", "views", "skeleton", "attach", "bend", "finish"];
const barStep = (st: Step): Step => (st === "bones" ? "skeleton" : st);      // K3: Skeleton and IK / FK are one step (two tabs)
type Disp = { bones: boolean; ik: boolean; pins: boolean; color: "side" | "one"; one: string; size: number; op: number };
const DISP0: Disp = { bones: true, ik: true, pins: true, color: "side", one: "#ffd23f", size: 1, op: 0.9 };
const lsGet = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* */ } };
const BGS = ["#ece6d8", "#ffffff", "#7a7a80", "#1d1d21"];
type PoseSnap = Pick<Rig, "pose" | "fw" | "z" | "root" | "pins" | "view" | "pitch">;
type Box = { x0: number; y0: number; x1: number; y1: number };
const norm = (b: Box): Box => ({ x0: Math.min(b.x0, b.x1), y0: Math.min(b.y0, b.y1), x1: Math.max(b.x0, b.x1), y1: Math.max(b.y0, b.y1) });

// the step bar: big bold steps, the current one filled, done ones ✓; click any ready step
function StepBar({ step, has, go }: { step: Step; has: boolean; go: (s: Step) => void }) {
  const cur = STEPS.findIndex((q) => q[0] === barStep(step));
  return <div className="ced-steps">{STEPS.map(([k, l, tip], i) => {
    const ready = READY.includes(k) && (has || k === "import"), done = has && i < cur;
    return <div key={k} className="ced-stepwrap">{i ? <span className={"ced-join" + (done || (has && i <= cur) ? " done" : "")} /> : null}
      <button data-tab={k} data-step={k} className={"ced-step ced-tab" + (k === barStep(step) ? " on" : "") + (done ? " done" : "")} disabled={!ready} title={tip || l} onClick={() => go(k)}><span className="n">{done ? "✓" : i + 1}</span>{l}{k === "views" ? <em className="ced-opt">optional</em> : null}</button></div>;
  })}</div>;
}
function Title({ sub, onGuide, onClose }: { sub: React.ReactNode; onGuide: () => void; onClose: () => void }) {
  return <div className="ced-title"><b>🦴 Character Editor</b><span className="sub">{sub}</span><span className="ced-r"><button className="ced-guide-btn" onClick={onGuide}>? Guide</button><button className="ced-x" title="Close (asks to save your changes)" onClick={onClose}>✕</button></span></div>;
}
// ① Import: the three ways to start (an SVG, art from the canvas, the stick person); after that, the parts that came in
function ImportPanel({ id, onMade, compact }: { id: Id | null; onMade: (id: Id, file: string) => void; compact?: boolean }) {
  const sc = useApp((s) => s.doc.scene), sel0 = useApp((s) => s.selection), sel = compact ? selectionAtOpen : sel0, file = useRef<HTMLInputElement>(null), [over, setOver] = useState(false);
  const loose = sel.filter((q) => sc.nodes[q] && !charOf(sc, q)), shapes = loose.reduce((a, q) => a + subtree(sc, q, []).filter((x) => sc.nodes[x]?.kind === "shape").length, 0);
  const fromSvg = async (f?: File) => {
    if (!f || !importFn) return;
    try { const r = importFn(S().doc.scene, await f.text(), "biped"); if (!r.id) { S().say("No parts found in that SVG" + (r.warnings.length ? ": " + r.warnings[0] : "")); return; } S().setScene(r.scene, "Import character SVG"); S().select([r.id]); onMade(r.id, f.name); }
    catch (e) { S().say("Could not read the SVG: " + (e as Error).message); }
  };
  const fromArt = () => { if (!rigSelFn || !loose.length) { S().say("Select the pieces you drew on the canvas first, then open ＋ New character"); return; } const r = rigSelFn(S().doc.scene, loose, "biped"); if (!r.id) return; S().setScene(detachAll(r.scene, r.id), "Character from the canvas art"); S().select([r.id]); onMade(r.id, ""); };
  const stick = () => { const s0 = S().doc.scene, n = Object.values(s0.nodes).filter((q) => rigOf(q) && !q.parent).length, x = s0.frame.w / 2 + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 220, r = addStickPerson(s0, x, s0.frame.h * 0.85); S().setScene(r.scene, "Add stick person"); S().select([r.id]); S().setTool("bones"); onMade(r.id, ""); };
  const parts = id ? partOrder(sc, id) : [];
  if (compact) return <div className="ced-card cc-start"><h4><GuideButton id="ced-start" />Or start from</h4><div className="ced-btns">
    <button className="ced-import-svg" title="A complete SVG character: groups named Head, Body, arm_L…" onClick={() => file.current?.click()}>📥 Import SVG…</button>
    <button className="ced-use-sel" disabled={!loose.length} title="The pieces that were selected on the canvas when the editor opened" onClick={fromArt}>{loose.length ? `Canvas art (${shapes})` : "Canvas art (none selected)"}</button>
    <button className="ced-stick char-add-stick" onClick={stick}>☺ Stick person</button></div>
    <input ref={file} type="file" accept=".svg,image/svg+xml" hidden className="ced-svg-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void fromSvg(f); }} /></div>;
  return <div className="ced-import">
    {!id ? <div className="ced-start">
      <div className={"ced-card ced-drop" + (over ? " over" : "")} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void fromSvg(e.dataTransfer.files?.[0]); }}>
        <div className="big">📥</div><h4><GuideButton id="ced-start" />Import an SVG</h4><p>Drop the file here or pick it. Groups named head, torso, arm_l, hand_r… become parts.</p>
        <button className="pri ced-import-svg" onClick={() => file.current?.click()}>Choose SVG file…</button>
        <input ref={file} type="file" accept=".svg,image/svg+xml" hidden className="ced-svg-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void fromSvg(f); }} /></div>
      <div className="ced-card"><div className="big">🖌</div><h4>Use art from the canvas</h4><p>Select the pieces you drew on the canvas first.</p><button className="ced-use-sel" disabled={!loose.length} onClick={fromArt}>{loose.length ? `Use selected art (${shapes} shape${shapes === 1 ? "" : "s"})` : "Nothing selected"}</button></div>
      <div className="ced-card"><div className="big">☺</div><h4>Start from the stick person</h4><p>A ready character with every view drawn.</p><button className="ced-stick char-add-stick" onClick={stick}>Add stick person</button></div>
    </div> : null}
    {id ? <div className="ced-card ced-parts-found"><h4>{parts.length} parts{useCharEditor.getState().file ? ` from ${useCharEditor.getState().file}` : ""}</h4>
      <div className="ced-found">{parts.map((q) => { const th = thumbOf(sc, q), named = nameHint(sc.nodes[q]?.name ?? ""); return <div key={q} className="ced-found-item"><svg viewBox={th.vb} width="52" height="44">{th.paths.map((p, i) => <path key={i} d={p.d} fill={p.fill} stroke={p.stroke} strokeWidth={p.w} fillRule="evenodd" />)}</svg><b>{sc.nodes[q]?.name}</b><i className={named ? "ok" : "warn"}>{named ? "✓ named" : "? unnamed"}</i></div>; })}</div>
      {parts.some((q) => !nameHint(sc.nodes[q]?.name ?? "")) ? <p className="note">Parts marked "? unnamed" have no body-part name: you drag them onto a bone in step 3.</p> : null}
    </div> : null}
  </div>;
}
function CharacterCard({ id }: { id: Id }) {
  const n = useApp((s) => s.doc.scene.nodes[id]), [nm, setNm] = useState(n?.name ?? ""); useEffect(() => setNm(n?.name ?? ""), [n?.name]); if (!n) return null;
  const size = Math.round(Math.abs(n.t.sy) * 100);
  return <div className="ced-card"><h4><GuideButton id="ced-character" />Character</h4>
    <label className="ced-row"><span>Name</span><input className="ced-char-name" value={nm} onChange={(e) => setNm(e.target.value)} onBlur={() => nm.trim() && nm !== n.name && S().setScene({ ...S().doc.scene, nodes: { ...S().doc.scene.nodes, [id]: { ...n, name: nm.trim() } } }, "Rename character")} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /></label>
    <label className="ced-row"><span>Size</span><span className="ced-sv"><input type="range" className="ced-char-size" min={10} max={300} value={size} onChange={(e) => { const k = Number(e.target.value) / 100, c = S().doc.scene.nodes[id]; S().setScene({ ...S().doc.scene, nodes: { ...S().doc.scene.nodes, [id]: { ...c, t: { ...c.t, sx: Math.sign(c.t.sx || 1) * k, sy: k } } } }, "Character size", "csize:" + id); }} /><em>{size}%</em></span></label>
  </div>;
}
function HowCard() { return <div className="ced-card"><h4>How it works</h4><p className="ced-p">① Import your art · ② pick or draw the skeleton · ③ drag each part onto its bone · ④ IK / FK · ⑤ smooth the bends · ⑥ each part in the turn views (move / hide it per view) · ⑦ Finish: name it, save it to My characters. Click any step at the top to go back.</p></div>; }
// a new character: step ① Create (K2a) - draw it on the real canvas inside the editor, or start from an SVG / canvas art / the stick person
function NewWindow() {
  const [guide, setGuide] = useState(false);
  useEffect(() => { startCreate(); return () => { if (useCreate.getState().on) endCreate(); }; }, []);
  const made = (id: Id, file: string) => useCharEditor.setState({ id, file, step: "import" });
  const fromOther = (id: Id, file: string) => { const st = useCreate.getState(), s0 = S().doc.scene; if (st.draft && s0.nodes[st.draft]) S().preview(deleteNodesOf(s0, st.draft)); endCreate(); made(id, file); };
  const cancel = () => { endCreate(); const b = useCharEditor.getState().before; if (b && b !== S().doc.scene) S().setScene(b, "Cancel new character"); toolBack(); close(); };
  const next = () => { if (!rigSelFn) return; const id = finishDraft(rigSelFn); if (id) useCharEditor.setState({ id, file: "", step: "views", tool: "vmove" }); };      // K3: the views come next (optional)
  const saveNew = () => { if (!rigSelFn) return; const id = finishDraft(rigSelFn); if (!id) { useApp.getState().say("Draw something first"); return; } toolBack(); close(); useApp.getState().select([id]); useApp.getState().say("Character saved into the scene"); };
  const leave = () => void askLeave(saveNew, cancel);
  return <div className="ced-bg" onPointerDown={(e) => e.stopPropagation()}>
    <div className="ced-win step-import step-create new">
      <Title sub="New character · draw it (head and body, no face)" onGuide={() => setGuide(true)} onClose={leave} />
      <StepBar step="import" has={false} go={() => {}} />
      <div className="ced-slots" />
      <div className="ced-stage plain cc-host"><CreateStage /></div>
      <div className="ced-side"><CreateSide /><ImportPanel id={null} onMade={fromOther} compact /></div>
      <div className="ced-foot"><span className="dim">Step 1 of {STEPS.length} · draw each part into its layer, then Next</span><span className="ced-r"><button className="ced-cancel" onClick={leave}>Cancel</button><button className="ced-savenew" onClick={saveNew} title="Put the character in the scene now (the other steps can be done later: double-click it)">Save ✓</button><button className="pri ced-next cc-next" onClick={next}>Next ▶</button></span></div>
    </div>
    {guide ? <GuideBox onClose={() => setGuide(false)} /> : null}
  </div>;
}
const deleteNodesOf = (s: Scene, id: Id): Scene => { const gone = new Set(subtree(s, id, [])), nodes = Object.fromEntries(Object.entries(s.nodes).filter(([k]) => !gone.has(k))); return { ...s, nodes, root: s.root.filter((r) => !gone.has(r)) }; };
// small skeleton pictures for the template cards
function templatePic(tid: string): React.ReactNode {
  const T = TEMPLATES.find((q) => q.id === tid); if (!T) return null;
  const bones = T.bones(100), r: Rig = { bones, parts: [], view: 0, pose: {}, template: tid }, M = poseBones(r, 0);
  const L = bones.map((b) => { const m = M.get(b.id)!, t = boneTip(m, restAt(b, 0).len); return [m[4], m[5], t[0], t[1], b.side] as [number, number, number, number, string]; });
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [a, b, c, d] of L) { x0 = Math.min(x0, a, c); y0 = Math.min(y0, b, d); x1 = Math.max(x1, a, c); y1 = Math.max(y1, b, d); }
  const pad = Math.max(x1 - x0, y1 - y0) * 0.12 + 2, w = Math.max(x1 - x0, 10), h = Math.max(y1 - y0, 10), sw = Math.max(w, h) / 30;
  return <svg viewBox={`${x0 - pad} ${y0 - pad} ${w + 2 * pad} ${h + 2 * pad}`} width="112" height="78">{L.map(([a, b, c, d, sd], i) => <g key={i}><line x1={a} y1={b} x2={c} y2={d} stroke={COL[sd] ?? COL.C} strokeWidth={sw * 1.4} strokeLinecap="round" /><circle cx={a} cy={b} r={sw * 1.1} fill="#1c1c24" stroke={COL[sd] ?? COL.C} strokeWidth={sw * 0.5} /></g>)}</svg>;
}
const AUTO_NAMES = ["Character", "Person", "Animal", "Bird", "Insect", "Fish", "Rigged drawing"];
const TPL_LABEL: Record<string, string> = { biped: "Person", quadruped: "Animal (4 legs)", bird: "Bird", insect: "Insect", chain: "Snake / fish", custom: "Draw my own" };

function EditorWindow({ id }: { id: Id }) {
  const sc = useApp((s) => s.doc.scene), ed = useCharEditor(), ch = sc.nodes[id], rig = rigOf(ch), step = ed.step;
  const stageRef = useRef<HTMLDivElement>(null), glRef = useRef<HTMLDivElement>(null), ovRef = useRef<HTMLCanvasElement>(null), rdRef = useRef<Renderer | null>(null);
  const [hot, setHot] = useState<Hot | null>(null), [drag, setDrag] = useState<{ parts: Id[]; lead: Id; x: number; y: number } | null>(null), [size, setSize] = useState({ w: 800, h: 600 });
  const [zoomK, setZoomK] = useState(1), [pan, setPan] = useState<[number, number]>([0, 0]), [bg, setBg] = useState(() => lsGet("t2.cedBg", BGS[0])), [snap, setSnap] = useState(() => lsGet("t2.cedSnap", "1") === "1");
  const [line, setLine] = useState<[number, number, number, number] | null>(null), [moving, setMoving] = useState(false), [guide, setGuide] = useState(false), [box, setBox] = useState<Box | null>(null);
  const snapRef = useRef<PoseSnap | null>(null), motionRef = useRef(0), spaceRef = useRef(false), [tb, setTb] = useState(0);
  const [disp, setDisp0] = useState<Disp>(() => { try { return { ...DISP0, ...JSON.parse(lsGet("t2.cedDisp", "{}")) }; } catch { return DISP0; } }), setDisp = (d: Partial<Disp>) => { const n = { ...disp, ...d }; setDisp0(n); lsSet("t2.cedDisp", JSON.stringify(n)); };
  const bonesTab = step === "bones", fade = step === "bones" ? 0.3 : step === "skeleton" ? 0.45 : 1;
  const bendSel = step === "bend" && ed.sel && sc.nodes[ed.sel]?.parent === id ? ed.sel : null;
  const viewSel = step === "views" && ed.sel && sc.nodes[ed.sel]?.parent === id ? ed.sel : null, [ghostOn, setGhostOn] = useState(() => lsGet("t2.cedGhost", "1") === "1");
  const ghost = useMemo(() => { if (step !== "views" || !ghostOn || !ch) return null; const s1 = setRig(sc, id, (r) => ({ ...r, view: 0, pitch: 0 })); return partOrder(s1, id).flatMap((q) => thumbOf(s1, q).paths.map((p) => p.d)); }, [step === "views", ghostOn, sc, id]);      // eslint-disable-line react-hooks/exhaustive-deps
  const cbox = useMemo(() => { if (!ch) return null; const pb = bendSel ? thumbBox(sc, bendSel) : null; if (!pb) return charBox(sc, id); const m = Math.max(pb.x1 - pb.x0, pb.y1 - pb.y0) * 0.35; return { x0: pb.x0 - m, y0: pb.y0 - m, x1: pb.x1 + m, y1: pb.y1 + m }; }, [ch ? id : null, size.w, size.h, step === "skeleton", bendSel]);      // eslint-disable-line react-hooks/exhaustive-deps
  const base = useMemo(() => { if (!cbox) return { cx: 0, cy: 0, zoom: 1 }; const bw = cbox.x1 - cbox.x0, bh = cbox.y1 - cbox.y0; return { cx: (cbox.x0 + cbox.x1) / 2, cy: (cbox.y0 + cbox.y1) / 2, zoom: Math.min(size.w / (bw * 1.25), size.h / (bh * 1.22)) }; }, [cbox, size.w, size.h]);
  const view = { cx: base.cx + pan[0], cy: base.cy + pan[1], zoom: base.zoom * zoomK };
  const toWorld = (cx: number, cy: number): [number, number] => { const r = stageRef.current!.getBoundingClientRect(); return [view.cx + (cx - r.left - r.width / 2) / view.zoom, view.cy + (cy - r.top - r.height / 2) / view.zoom]; };
  const toLocal = (wx: number, wy: number): [number, number] => { const s0 = S().doc.scene; return affApply(affInv(worldAff(s0, s0.nodes[id])), wx, wy) as [number, number]; };
  // only this character is shown in the editor (faded in Skeleton / IK steps)
  const only = useMemo(() => { const nodes = { ...sc.nodes }; for (const r of sc.root) if (r !== id && nodes[r]) nodes[r] = { ...nodes[r], visible: false }; return { ...sc, nodes, lights: [], autoLights: false, ground: undefined, world: undefined, mods: undefined, sun: undefined, mapLight: undefined, lookBase: undefined }; }, [sc, id]);      // K1: only the character - no environment (other layers, lights, ground, 3D world, scene modifiers, sun)
  const shown0 = useMemo(() => (fade < 1 && only.nodes[id] ? { ...only, nodes: { ...only.nodes, [id]: { ...only.nodes[id], opacity: (only.nodes[id].opacity ?? 1) * fade } } } : only), [only, fade, id]);
  const shown = useMemo(() => { const c = shown0.nodes[id]; if (!bendSel || !c || c.kind !== "group") return shown0; const nodes = { ...shown0.nodes }; for (const q of c.children) if (q !== bendSel && nodes[q]) nodes[q] = { ...nodes[q], opacity: nodes[q].opacity * 0.35 }; return { ...shown0, nodes }; }, [shown0, bendSel, id]);      // ⑤: the other parts faded
  useEffect(() => { const el = stageRef.current!, ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight }); return () => ro.disconnect(); }, []);
  // the editor's own GPU canvas: a fresh one per open, its WebGL context RELEASED on close (browsers keep ~16 contexts and then drop the
  // oldest one - the main canvas)
  useEffect(() => {
    const c = document.createElement("canvas"); c.className = "ced-gl"; glRef.current!.appendChild(c);
    try { rdRef.current = new Renderer(c); } catch { rdRef.current = null; }
    return () => { rdRef.current?.dispose(); rdRef.current = null; (c.getContext("webgl2") as WebGL2RenderingContext | null)?.getExtension("WEBGL_lose_context")?.loseContext(); c.remove(); };
  }, []);
  useEffect(() => { const k = (e: KeyboardEvent, on: boolean) => { if (e.code === "Space") { spaceRef.current = on; if (on && !(e.target instanceof HTMLInputElement)) e.preventDefault(); } }, d = (e: KeyboardEvent) => k(e, true), u = (e: KeyboardEvent) => k(e, false); window.addEventListener("keydown", d); window.addEventListener("keyup", u); return () => { window.removeEventListener("keydown", d); window.removeEventListener("keyup", u); }; }, []);
  // test pose / test motion: the rig's pose is changed WITHOUT history and always put back (Reset, another tool / step, Done, Cancel)
  const testSet = (f: (r: Rig) => Partial<Rig>) => { const s0 = S().doc.scene, r = rigOf(s0.nodes[id]); if (!r) return; if (!snapRef.current) snapRef.current = { pose: r.pose, fw: r.fw, z: r.z, root: r.root, pins: r.pins, view: r.view, pitch: r.pitch }; S().preview(setRig(s0, id, (q) => ({ ...q, ...f(q) }))); };
  const stopMotion = () => { if (motionRef.current) cancelAnimationFrame(motionRef.current); motionRef.current = 0; setMoving(false); };
  const resetPose = () => { stopMotion(); setTb(0); const p = snapRef.current; snapRef.current = null; if (p) S().preview(setRig(S().doc.scene, id, (q) => ({ ...q, ...p }))); };
  const startMotion = () => {
    if (motionRef.current) { resetPose(); return; } setMoving(true); const t0 = performance.now(), r = rigOf(S().doc.scene.nodes[id])!;
    const amp: Record<string, number> = { upperArm: 35, forearm: 35, thigh: 18, shin: 25, hand: 15, head: 10, neck: 6, spine: 5, tail: 25, wing: 30, ear: 15 };
    const tick = () => { const t = (performance.now() - t0) / 1000, pose: Record<string, number> = {};
      r.bones.forEach((b, i) => { if (!b.parent) return; const a = amp[b.role] ?? 15, sgn = b.side === "L" ? -1 : 1, ph = b.side === "L" ? Math.PI : 0; pose[b.id] = sgn * a * Math.sin(t * 3 + ph + (b.role === "forearm" || b.role === "shin" ? 0.7 : 0) + (b.side === "C" ? i * 0.6 : 0)) + (b.role === "forearm" ? sgn * -20 : b.role === "shin" ? sgn * 15 : 0); });
      testSet(() => ({ pose })); motionRef.current = requestAnimationFrame(tick); };
    tick();
  };
  useEffect(() => () => { if (motionRef.current) cancelAnimationFrame(motionRef.current); }, []);
  const setTool = (t: Tool) => { if (t !== "pose" && !(bonesTab && t === "pin") && step !== "views") resetPose(); setLine(null); setBox(null); useCharEditor.setState({ tool: t, fit: t === "fit" }); };
  const go = (st: Step) => { resetPose(); setLine(null); setHot(null); setBox(null); useCharEditor.setState({ step: st, tool: (STEP_TOOLS[st]?.[0]?.[0] ?? "attach"), joint: null }); };
  // snapping (Add bone / Fit joints): to the bone ends nearby, else a grid of 10 units
  const ends = (except?: string) => boneLines(S().doc.scene, id).flatMap((L) => (L.id === except ? [] : [{ bone: L.id, at: L.t, tip: true }, { bone: L.id, at: L.h, tip: false }]));
  const snapPt = (wx: number, wy: number, except?: string): { p: [number, number]; end: { bone: string; tip: boolean } | null } => {
    if (!snap) return { p: [wx, wy], end: null };
    let best: { bone: string; at: [number, number]; tip: boolean } | null = null, bd = 12 / view.zoom; for (const e of ends(except)) { const d = Math.hypot(e.at[0] - wx, e.at[1] - wy); if (d < bd) { bd = d; best = e; } }
    if (best) return { p: [best.at[0], best.at[1]], end: { bone: best.bone, tip: best.tip } };
    return { p: [Math.round(wx / 10) * 10, Math.round(wy / 10) * 10], end: null };
  };
  // ④ IK / FK overlay: bones (display settings), joints, IK handles ○ (red dot = pinned), the body handle □, the selected bones white
  const drawBonesTab = (x: CanvasRenderingContext2D, px: number) => {
    const r = rigOf(only.nodes[id]); if (!r) return; const L = boneLines(only, id), byId = new Map(r.bones.map((b) => [b.id, b])), selB = new Set(ed.bones);
    if (line) { x.beginPath(); x.moveTo(line[0], line[1]); x.lineTo(line[2], line[3]); x.strokeStyle = "#5fd36f"; x.lineWidth = 5 * px; x.lineCap = "round"; x.stroke(); }
    if (disp.bones) for (const q of L) {
      const on = selB.has(q.id), hv = hot?.kind === "bone" && hot.bone === q.id, col = disp.color === "one" ? disp.one : COL[q.side] ?? COL.C;
      x.globalAlpha = on || hv ? 1 : disp.op; x.beginPath(); x.moveTo(q.h[0], q.h[1]); x.lineTo(q.t[0], q.t[1]); x.lineCap = "round"; x.strokeStyle = on ? "#ffffff" : col; x.lineWidth = (on || hv ? 8 : 5) * disp.size * px; x.stroke(); x.globalAlpha = 1;
      x.beginPath(); x.arc(q.h[0], q.h[1], 4.5 * disp.size * px, 0, Math.PI * 2); x.fillStyle = "#1c1c24"; x.fill(); x.lineWidth = 2 * px; x.strokeStyle = col; x.stroke();
      if (byId.get(q.id)?.lock) { x.fillStyle = "#9aa3b5"; x.fillRect((q.h[0] + q.t[0]) / 2 - 4 * px, (q.h[1] + q.t[1]) / 2 - 4 * px, 8 * px, 8 * px); }
    }
    for (const q of L) {
      const b = byId.get(q.id); if (!b) continue; const col = COL[q.side] ?? COL.C;
      if (!b.parent) { x.lineWidth = 2.5 * px; x.fillStyle = "rgba(255,255,255,0.85)"; x.fillRect(q.h[0] - 7 * px, q.h[1] - 7 * px, 14 * px, 14 * px); x.strokeStyle = "#1c1c24"; x.strokeRect(q.h[0] - 7 * px, q.h[1] - 7 * px, 14 * px, 14 * px); }
      if (disp.ik && isIkEnd(r, b)) { x.beginPath(); x.arc(q.t[0], q.t[1], 9 * px, 0, Math.PI * 2); x.lineWidth = 3 * px; x.strokeStyle = col; x.stroke(); }
      if (disp.pins && r.pins?.[b.id]) { x.beginPath(); x.arc(q.t[0], q.t[1], 4.5 * px, 0, Math.PI * 2); x.fillStyle = "#e03030"; x.fill(); }
    }
  };
  // ⑤ Bend & mesh overlay: the chosen part's mesh (bright in the bend zones), its bones, the yellow zone bars, the joints
  const drawBendTab = (x: CanvasRenderingContext2D, px: number) => {
    const bi = bendSel ? bendInfo(only, id, bendSel) : null, chainIds = new Set(bi?.order ?? []);
    if (bendSel) drawMeshGrids(x, px, only, (nid) => { for (let q: string | null = nid; q; q = only.nodes[q]?.parent ?? null) if (q === bendSel) return true; return false; });
    for (const L of boneLines(only, id)) { const on = chainIds.has(L.id); x.beginPath(); x.moveTo(L.h[0], L.h[1]); x.lineTo(L.t[0], L.t[1]); x.lineCap = "round"; x.strokeStyle = COL[L.side] ?? COL.C; x.globalAlpha = on ? 0.95 : 0.3; x.lineWidth = (on ? 4 : 2.5) * px; x.stroke(); x.globalAlpha = 1; }
    for (const j of bi?.joints ?? []) {
      const cur = (ed.joint ?? bi!.joints[0].lower) === j.lower, half = 30 * px;
      for (const [P, d] of [[j.A, j.du], [j.B, j.dl]] as const) { x.beginPath(); x.moveTo(P[0] - d[1] * half, P[1] + d[0] * half); x.lineTo(P[0] + d[1] * half, P[1] - d[0] * half); x.strokeStyle = "#ffd23f"; x.lineWidth = (cur ? 5 : 3) * px; x.lineCap = "round"; x.globalAlpha = cur ? 1 : 0.6; x.stroke(); x.globalAlpha = 1; }
      x.beginPath(); x.arc(j.J[0], j.J[1], (cur ? 7 : 5) * px, 0, Math.PI * 2); x.fillStyle = cur ? "#ffffff" : "#1c1c24"; x.fill(); x.lineWidth = 2.5 * px; x.strokeStyle = "#ffd23f"; x.stroke();
    }
    if (line) { x.beginPath(); x.moveTo(line[0], line[1]); x.lineTo(line[2], line[3]); x.strokeStyle = "#5fd36f"; x.lineWidth = 5 * px; x.lineCap = "round"; x.stroke(); }
  };
  // draw: the art (GPU renderer) + bones / joints / the hot target / selection / tool guides (overlay)
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = 0; const dpr = window.devicePixelRatio || 1, rd = rdRef.current;
      if (rd) { rd.onDirty = () => { if (!raf) raf = requestAnimationFrame(draw); }; rd.render({ ...shown, frame: { ...shown.frame, bg } }, view, size.w, size.h, dpr, undefined, 0); }
      const c = ovRef.current!; c.width = Math.round(size.w * dpr); c.height = Math.round(size.h * dpr); const x = c.getContext("2d")!;
      x.setTransform(dpr * view.zoom, 0, 0, dpr * view.zoom, dpr * (size.w / 2 - view.cx * view.zoom), dpr * (size.h / 2 - view.cy * view.zoom)); const px = 1 / view.zoom;
      if (snap && (ed.tool === "addbone" || ed.tool === "fit")) { const g = 10, x0 = view.cx - size.w / 2 / view.zoom, y0 = view.cy - size.h / 2 / view.zoom, x1 = view.cx + size.w / 2 / view.zoom, y1 = view.cy + size.h / 2 / view.zoom, st = g * Math.max(1, Math.ceil(6 / (g * view.zoom))); x.fillStyle = "rgba(120,120,140,0.35)"; for (let gx = Math.floor(x0 / st) * st; gx < x1; gx += st) for (let gy = Math.floor(y0 / st) * st; gy < y1; gy += st) x.fillRect(gx - px, gy - px, 2 * px, 2 * px); }
      if (bonesTab) drawBonesTab(x, px);
      else if (step === "bend") drawBendTab(x, px);
      else if (step === "views") {      // ⑥: the front view as a dashed outline behind, the picked part's box
        if (ghost) { x.setLineDash([5 * px, 4 * px]); x.strokeStyle = "rgba(90,90,110,0.75)"; x.lineWidth = 1.6 * px; for (const d of ghost) x.stroke(new Path2D(d)); x.setLineDash([]); }
        const tb = viewSel ? thumbBox(only, viewSel) : null; if (tb) { x.setLineDash([6 * px, 4 * px]); x.strokeStyle = "#4c9dff"; x.lineWidth = 2 * px; x.strokeRect(tb.x0, tb.y0, tb.x1 - tb.x0, tb.y1 - tb.y0); x.setLineDash([]); }
      }
      else {
        const rr = rigOf(only.nodes[id]), selBones = new Set<string>(); for (const q of ed.sels) { const sp = rr?.parts.find((p) => p.node === q); if (sp) for (const b of [sp.bone, ...(sp.skin?.bones ?? [])]) selBones.add(b); }
        for (const L of boneLines(only, id)) {
          const on = (hot?.kind === "bone" && hot.bone === L.id) || (hot?.kind === "joint" && (hot.upper === L.id || hot.lower === L.id)), mine = selBones.has(L.id), del = ed.tool === "delete" && on;
          x.beginPath(); x.moveTo(L.h[0], L.h[1]); x.lineTo(L.t[0], L.t[1]); x.lineCap = "round"; x.strokeStyle = del ? "#ff4d4d" : on ? "#ffffff" : mine ? "#5fd36f" : COL[L.side] ?? COL.C; x.lineWidth = (on ? 9 : mine ? 7 : 5) * px; x.globalAlpha = on || mine ? 1 : 0.9; x.stroke(); x.globalAlpha = 1;
        }
        for (const j of jointsOf(only, id)) { const on = hot?.kind === "joint" && hot.upper === j.upper && hot.lower === j.lower; x.beginPath(); x.arc(j.at[0], j.at[1], (on ? 8 : 5) * px, 0, Math.PI * 2); x.fillStyle = on ? "#ffffff" : "#1c1c24"; x.fill(); x.lineWidth = 2 * px; x.strokeStyle = "#ffd23f"; x.stroke(); }
        if (ed.tool === "fit" || ed.tool === "addbone") for (const L of boneLines(only, id)) for (const p of [L.h, L.t]) { x.beginPath(); x.arc(p[0], p[1], 6 * px, 0, Math.PI * 2); x.strokeStyle = "#5fd36f"; x.lineWidth = 2 * px; x.stroke(); }
        if (line) { x.beginPath(); x.moveTo(line[0], line[1]); x.lineTo(line[2], line[3]); x.strokeStyle = "#5fd36f"; x.lineWidth = 5 * px; x.lineCap = "round"; x.stroke(); }
        if (step === "attach" && ed.tool === "attach") for (const q of ed.sels) { const tb = only.nodes[q] ? thumbBox(only, q) : null; if (tb) { x.setLineDash([6 * px, 4 * px]); x.strokeStyle = "#4c9dff"; x.lineWidth = 2 * px; x.strokeRect(tb.x0, tb.y0, tb.x1 - tb.x0, tb.y1 - tb.y0); x.setLineDash([]); } }
      }
      if (box) { const b = norm(box); x.fillStyle = "rgba(76,157,255,0.14)"; x.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); x.setLineDash([5 * px, 4 * px]); x.strokeStyle = "#4c9dff"; x.lineWidth = 1.5 * px; x.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); x.setLineDash([]); }
    };
    draw(); return () => { if (raf) cancelAnimationFrame(raf); };
  }, [only, shown, view.cx, view.cy, view.zoom, size, hot, ed.sels, ed.tool, ed.bones, step, id, bg, snap, line, disp, box, ghost, viewSel]);      // eslint-disable-line react-hooks/exhaustive-deps
  // test hook: where a bone's middle / end / a joint is on screen
  useEffect(() => { const w = window as unknown as { __t2ced?: unknown }, scr = (x: number, y: number) => { const r = stageRef.current!.getBoundingClientRect(); return [r.left + r.width / 2 + (x - view.cx) * view.zoom, r.top + r.height / 2 + (y - view.cy) * view.zoom]; };
    w.__t2ced = { bone: (b: string, at = 0.5) => { const L = boneLines(S().doc.scene, id).find((q) => q.id === b); return L ? scr(L.h[0] + (L.t[0] - L.h[0]) * at, L.h[1] + (L.t[1] - L.h[1]) * at) : null; },
      joint: (lower: string) => { const j = jointsOf(S().doc.scene, id).find((q) => q.lower === lower); return j ? scr(j.at[0], j.at[1]) : null; }, world: scr, zoom: () => view.zoom,
      part: (nm: string) => { const sc0 = S().doc.scene, q = partOrder(sc0, id).find((p) => sc0.nodes[p]?.name === nm), tb = q ? thumbBox(sc0, q) : null; return tb ? scr((tb.x0 + tb.x1) / 2, (tb.y0 + tb.y1) / 2) : null; },
      bend: () => { const bi = bendInfo(S().doc.scene, id, useCharEditor.getState().sel); return bi ? bi.joints.map((j) => ({ lower: j.lower, A: scr(j.A[0], j.A[1]), B: scr(j.B[0], j.B[1]), J: scr(j.J[0], j.J[1]), du: j.du, dl: j.dl })) : null; } };
    return () => { delete w.__t2ced; }; }, [view.cx, view.cy, view.zoom, id]);      // eslint-disable-line react-hooks/exhaustive-deps
  if (!ch || !rig) { close(); return null; }
  const order = partOrder(sc, id), attached = order.filter((q) => isAttached(sc, id, q)).length;
  const drag2 = (move: (ev: PointerEvent) => void, up?: (ev: PointerEvent) => void) => { const u = (ev: PointerEvent) => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", u); up?.(ev); }; window.addEventListener("pointermove", move); window.addEventListener("pointerup", u); };
  const pickParts = (ids: Id[], mode: "set" | "toggle" | "add") => { const cur = useCharEditor.getState().sels, next = mode === "set" ? ids : mode === "add" ? [...new Set([...cur, ...ids])] : ids.reduce((a, q) => (a.includes(q) ? a.filter((x) => x !== q) : [...a, q]), cur); useCharEditor.setState({ sels: next, sel: next[next.length - 1] ?? null }); };
  const pickBones = (ids: string[], mode: "set" | "toggle" | "add") => { const cur = useCharEditor.getState().bones, next = mode === "set" ? ids : mode === "add" ? [...new Set([...cur, ...ids])] : ids.reduce((a, q) => (a.includes(q) ? a.filter((x) => x !== q) : [...a, q]), cur); useCharEditor.setState({ bones: next, bone: next[next.length - 1] ?? null }); };
  // dragging a slot onto a bone / joint (several selected slots: all of them go)
  const slotDown = (e: React.PointerEvent, part: Id) => {
    if (e.button !== 0) return; e.preventDefault(); if (ed.tool !== "attach") setTool("attach"); const x0 = e.clientX, y0 = e.clientY, multi = e.ctrlKey || e.metaKey || e.shiftKey; let moved = false, target: Hot | null = null;
    const cur = useCharEditor.getState().sels, parts = cur.length > 1 && cur.includes(part) && !multi ? cur : [part];
    drag2((ev) => {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 5) moved = true; if (!moved) return;
      setDrag({ parts, lead: part, x: ev.clientX, y: ev.clientY }); const r = stageRef.current!.getBoundingClientRect();
      target = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom ? hotAt(S().doc.scene, id, ...toWorld(ev.clientX, ev.clientY), view.zoom) : null; setHot(target);
    }, () => {
      setDrag(null); setHot(null);
      if (!moved) { pickParts([part], multi ? "toggle" : "set"); return; }
      pickParts(parts, "set"); if (!target) { S().say("Drop the part ON a bone (it lights up) or a joint ●"); return; }
      let s0 = S().doc.scene; const t = target, names = parts.map((q) => s0.nodes[q]?.name).join(", ");
      for (const q of parts) {
        if (t.kind === "joint") s0 = attachAtJoint(s0, id, q, t.upper, t.lower);
        else { if (isAttached(s0, id, q) && rigOf(s0.nodes[id])!.parts.find((p) => p.node === q)?.skin) s0 = setPartSkin(s0, id, q, false); s0 = attachTo(s0, id, q, t.bone); }
      }
      S().setScene(s0, parts.length > 1 ? `Attach ${parts.length} parts` : t.kind === "joint" ? "Attach (bend)" : "Attach");
      S().say(t.kind === "joint" ? `"${names}" bend${parts.length > 1 ? "" : "s"} over ${t.name} - try 🦴 Test pose or ▶ Test motion` : `"${names}" ${parts.length > 1 ? "are" : "is"} on ${t.name}`);
    });
  };
  const nearBone = (wx: number, wy: number) => { let best: { id: string; name: string; h: [number, number]; t: [number, number]; parent: boolean } | null = null, bd = 10 / view.zoom; for (const L of boneLines(S().doc.scene, id)) { const d = segD(wx, wy, L.h, L.t); if (d < bd) { bd = d; best = { id: L.id, name: L.name, h: L.h, t: L.t, parent: !L.root }; } } return best; };
  // a box dragged on empty stage: parts (Attach) or bones (IK / FK) inside it are selected
  const marquee = (wx: number, wy: number, add: boolean, done: (b: Box | null) => void) => {
    const b0: Box = { x0: wx, y0: wy, x1: wx, y1: wy }; let cur = b0; setBox(b0);
    drag2((ev) => { const [x, y] = toWorld(ev.clientX, ev.clientY); cur = { ...b0, x1: x, y1: y }; setBox(cur); }, () => { setBox(null); const n = norm(cur); done((n.x1 - n.x0) * view.zoom < 4 && (n.y1 - n.y0) * view.zoom < 4 ? null : n); void add; });
  };
  const stageDown = (e: React.PointerEvent) => {
    // pan: middle button or Space + drag
    if (e.button === 1 || (e.button === 0 && spaceRef.current)) { e.preventDefault(); const x0 = e.clientX, y0 = e.clientY, p0 = pan, z = view.zoom; drag2((ev) => setPan([p0[0] - (ev.clientX - x0) / z, p0[1] - (ev.clientY - y0) / z])); return; }
    if (e.button !== 0 || step === "import") return; const [wx, wy] = toWorld(e.clientX, e.clientY), multi = e.ctrlKey || e.metaKey || e.shiftKey;
    if (bonesTab && (ed.tool === "pose" || ed.tool === "pin")) { bonesDown(wx, wy, multi); return; }
    if (ed.tool === "pose") {
      const b = nearBone(wx, wy); if (!b) return; const r0 = rigOf(S().doc.scene.nodes[id])!, a0 = Math.atan2(wy - b.h[1], wx - b.h[0]), base0 = r0.pose[b.id] ?? 0;
      drag2((ev) => { const [mx, my] = toWorld(ev.clientX, ev.clientY), a1 = Math.atan2(my - b.h[1], mx - b.h[0]); let d = ((a1 - a0) * 180) / Math.PI; d = ((d + 540) % 360) - 180; testSet((q) => ({ pose: { ...q.pose, [b.id]: base0 + d } })); });
      return;
    }
    if (ed.tool === "fit") {
      let best: { bone: string; what: "head" | "tip" } | null = null, bd = 10 / view.zoom;
      for (const L of boneLines(S().doc.scene, id)) for (const [p, what] of [[L.h, "head"], [L.t, "tip"]] as const) { const d = Math.hypot(p[0] - wx, p[1] - wy); if (d < bd) { bd = d; best = { bone: L.id, what }; } }
      if (!best) return; const b = best;
      drag2((ev) => { const s0 = S().doc.scene, [mx, my] = toWorld(ev.clientX, ev.clientY), sp = snapPt(mx, my, b.bone), [lx, ly] = toLocal(sp.p[0], sp.p[1]); S().setScene(fitJoint(s0, id, b.bone, b.what, lx, ly), "Fit skeleton", "fit:" + id + b.bone + b.what); });
      return;
    }
    if (ed.tool === "addbone") {
      const st = snapPt(wx, wy), r0 = rigOf(S().doc.scene.nodes[id])!, rootId = r0.bones.find((q) => !q.parent)?.id ?? null;
      const parent = st.end ? (st.end.tip ? st.end.bone : (r0.bones.find((q) => q.id === st.end!.bone)?.parent ?? st.end.bone)) : rootId;
      let end = st.p; setLine([st.p[0], st.p[1], st.p[0], st.p[1]]);
      drag2((ev) => { const [mx, my] = toWorld(ev.clientX, ev.clientY); end = snapPt(mx, my).p; setLine([st.p[0], st.p[1], end[0], end[1]]); }, () => {
        setLine(null); if (Math.hypot(end[0] - st.p[0], end[1] - st.p[1]) * view.zoom < 8) { S().say("Drag to draw a bone (from a joint, or anywhere)"); return; }
        const s0 = S().doc.scene, r = rigOf(s0.nodes[id])!, [x0, y0] = toLocal(st.p[0], st.p[1]), [x1, y1] = toLocal(end[0], end[1]), nr = addBone(r, parent, x0, y0, x1, y1, viewSide(r.view).a), nb = nr.bones[nr.bones.length - 1];
        S().setScene(setRig(s0, id, () => nr), "Add bone"); S().say(`${nb.name} added (from ${r.bones.find((q) => q.id === parent)?.name ?? "nothing"}) - drag from its end to chain another`);
      });
      return;
    }
    if (ed.tool === "delete") {
      const b = nearBone(wx, wy); if (!b) return; if (!b.parent) { S().say("The root bone can't be deleted (everything hangs from it)"); return; }
      S().setScene(removeBone(S().doc.scene, id, b.id), "Delete bone"); S().say(`${b.name} deleted - its parts went to its parent bone`); setHot(null); return;
    }
    if (step === "views") {      // ⑥: drag a part = move it in this view; 👁 click = hide it here
      const solo = (q: Id) => { const keep = new Set(subtree(only, q, [])), nodes = { ...only.nodes }; for (const k in nodes) if (nodes[k].kind === "shape" && !keep.has(k)) nodes[k] = { ...nodes[k], visible: false }; return { ...only, nodes }; };
      const h = viewSel && hitTest(solo(viewSel), wx, wy, 2) ? viewSel : hitTest(only, wx, wy, 2), p = h ? partOf(only, h) : null; if (!p || p.parent !== id) { pickParts([], "set"); return; }      // the picked part first (even under another part)
      pickParts([p.id], "set"); const r0 = rigOf(S().doc.scene.nodes[id])!, key = vkey(normView(r0.view), rowOf(r0.pitch ?? 0)), cur = r0.vt?.[key]?.[p.id] ?? {}, nm = p.name;
      if (ed.tool === "vhide") { S().setScene(setRig(S().doc.scene, id, (q) => ({ ...q, vt: setOff(q.vt, key, p.id, { h: cur.h ? 0 : 1 }) })), cur.h ? "Show in view" : "Hide in view"); S().say(`${nm} ${cur.h ? "shown" : "hidden"} in ${viewName(key)} (click its slot at the top to show it again)`); return; }
      const [lx0, ly0] = toLocal(wx, wy), x0 = cur.x ?? 0, y0 = cur.y ?? 0;
      drag2((ev) => { const [lx, ly] = toLocal(...toWorld(ev.clientX, ev.clientY)); S().setScene(setRig(S().doc.scene, id, (q) => ({ ...q, vt: setOff(q.vt, key, p.id, { x: Math.round((x0 + lx - lx0) * 10) / 10, y: Math.round((y0 + ly - ly0) * 10) / 10 }) })), "Move in view", "voff:" + p.id + key); },
        () => S().say(`${nm} moved in ${viewName(key)} only - the views next to it blend`));
      return;
    }
    if (step === "bend") {      // ⑤: drag a yellow bar = the zone; click a joint = pick it; click a part = pick it
      const bi = bendSel ? bendInfo(S().doc.scene, id, bendSel) : null, tol = 14 / view.zoom;
      for (const j of bi?.joints ?? []) for (const which of ["a", "b"] as const) {
        const P = which === "a" ? j.A : j.B; if (Math.hypot(P[0] - wx, P[1] - wy) > tol) continue;
        const lower = j.lower, part = bendSel!; useCharEditor.setState({ joint: lower });
        drag2((ev) => {
          const [mx, my] = toWorld(ev.clientX, ev.clientY), s0 = S().doc.scene, b2 = bendInfo(s0, id, part), jj = b2?.joints.find((q) => q.lower === lower); if (!b2 || !jj) return;
          const dist = which === "a" ? (jj.J[0] - mx) * jj.du[0] + (jj.J[1] - my) * jj.du[1] : (mx - jj.J[0]) * jj.dl[0] + (my - jj.J[1]) * jj.dl[1];
          const fr = Math.round(Math.max(0.02, Math.min(0.95, dist / (which === "a" ? jj.lenU : jj.lenW))) * 100) / 100, cur = b2.o.zones[lower];
          if (Math.abs(cur[which] - fr) < 1e-6) return;
          S().setScene(setPartBend(s0, id, part, { shape: "custom", zones: { ...b2.o.zones, [lower]: { ...cur, [which]: fr } } }), "Bend zone", "bendzone:" + part + lower + which);
        });
        return;
      }
      for (const j of bi?.joints ?? []) if (Math.hypot(j.J[0] - wx, j.J[1] - wy) < tol) { useCharEditor.setState({ joint: j.lower }); return; }
      const h = hitTest(only, wx, wy, 2), p = h ? partOf(only, h) : null; if (p && p.parent === id) { pickParts([p.id], "set"); useCharEditor.setState({ joint: null }); }
      return;
    }
    // Attach step: click a part = select (Ctrl / Shift = add / remove); on empty stage = a selection box
    const h = hitTest(only, wx, wy, 2), p = h ? partOf(only, h) : null;
    if (p && p.parent === id) { pickParts([p.id], multi ? "toggle" : "set"); return; }
    marquee(wx, wy, multi, (b) => { if (!b) { if (!multi) pickParts([], "set"); return; } const inside = partOrder(S().doc.scene, id).filter((q) => { const tb = thumbBox(S().doc.scene, q); return tb && tb.x1 >= b.x0 && tb.x0 <= b.x1 && tb.y1 >= b.y0 && tb.y0 <= b.y1; }); pickParts(inside, multi ? "add" : "set"); if (inside.length) S().say(`${inside.length} part${inside.length > 1 ? "s" : ""} selected`); });
  };
  // ④ IK / FK: what is under the pointer - an IK handle ○ (a tip), the body handle □, a bone
  const bonesHit = (wx: number, wy: number): { kind: "ik" | "root" | "bone"; bone: string; name: string } | null => {
    const r = rigOf(S().doc.scene.nodes[id])!, L = boneLines(S().doc.scene, id), byId = new Map(r.bones.map((b) => [b.id, b])), tol = 11 / view.zoom;
    for (const q of L) { const b = byId.get(q.id); if (b && isIkEnd(r, b) && Math.hypot(q.t[0] - wx, q.t[1] - wy) < tol) return { kind: "ik", bone: q.id, name: q.name }; }
    for (const q of L) if (q.root && Math.hypot(q.h[0] - wx, q.h[1] - wy) < tol) return { kind: "root", bone: q.id, name: "Body (move)" };
    const b = nearBone(wx, wy); return b ? { kind: "bone", bone: b.id, name: b.name } : null;
  };
  const bonesDown = (wx: number, wy: number, multi: boolean) => {
    const h = bonesHit(wx, wy), r0 = rigOf(S().doc.scene.nodes[id])!, { a, mirror } = viewSide(r0.view);
    if (ed.tool === "pin") {
      if (!h || h.kind !== "ik") { S().say("Click a ○ hand / foot handle to pin it"); return; }
      const pins = { ...(r0.pins ?? {}) }; if (pins[h.bone]) delete pins[h.bone]; else { const q = pinPoint(r0, h.bone); if (q) pins[h.bone] = q; }
      testSet(() => ({ pins })); S().say(pins[h.bone] ? `${h.name} pinned - drag the □ body handle (✋) to see it stay` : `${h.name} unpinned`); return;
    }
    if (!h) { marquee(wx, wy, multi, (b) => { if (!b) { if (!multi) pickBones([], "set"); return; } const inside = boneLines(S().doc.scene, id).filter((L) => { const mx = (L.h[0] + L.t[0]) / 2, my = (L.h[1] + L.t[1]) / 2; return mx >= b.x0 && mx <= b.x1 && my >= b.y0 && my <= b.y1; }).map((L) => L.id); pickBones(inside, multi ? "add" : "set"); if (inside.length) S().say(`${inside.length} bone${inside.length > 1 ? "s" : ""} selected`); }); return; }
    const bid = h.kind === "root" ? (r0.bones.find((b) => !b.parent)?.id ?? h.bone) : h.bone;
    if (multi) { pickBones([bid], "toggle"); return; }
    pickBones([bid], "set");
    if (mirror && h.kind !== "bone") { S().say("Test IK / body moves in a view facing right (0-180°)"); return; }
    if (h.kind === "ik") {
      const c = ikChain(r0, h.bone); if (!c) return;
      drag2((ev) => { const [x, y] = toLocal(...toWorld(ev.clientX, ev.clientY)); testSet((q) => { const pins = q.pins?.[h.bone] ? { ...q.pins, [h.bone]: pinFrom(q, h.bone, x, y, a) } : q.pins, t = solveIK2({ ...q, pins: undefined }, c[0], c[1], x, y, a); return { pose: t.pose, fw: t.fw, pins }; }); });
      return;
    }
    if (h.kind === "root") {
      const [x0, y0] = toLocal(wx, wy);
      drag2((ev) => { const [x, y] = toLocal(...toWorld(ev.clientX, ev.clientY)), m = moveRoot(r0, x - x0, y - y0, a); testSet(() => ({ root: m.root, pose: m.pose, fw: m.fw, pins: m.pins })); });
      return;
    }
    const b = r0.bones.find((q) => q.id === h.bone); if (b?.lock) { S().say(`${b.name} is locked (untick Lock bone to turn it)`); return; }
    const L = boneLines(S().doc.scene, id).find((q) => q.id === h.bone)!, a0 = Math.atan2(wy - L.h[1], wx - L.h[0]);
    drag2((ev) => { const [mx, my] = toWorld(ev.clientX, ev.clientY); let d = ((Math.atan2(my - L.h[1], mx - L.h[0]) - a0) * 180) / Math.PI; d = ((d + 540) % 360) - 180; const t = clampRig(turnBone(r0, h.bone, mirror ? -d : d, a)); testSet(() => ({ pose: t.pose, fw: t.fw })); });
  };
  const stageMove = (e: React.PointerEvent) => {
    if (drag || e.buttons || step === "import") return; const [wx, wy] = toWorld(e.clientX, e.clientY);
    if (bonesTab && (ed.tool === "pose" || ed.tool === "pin")) { const q = bonesHit(wx, wy), hh = q ? ({ kind: "bone", bone: q.bone, name: q.kind === "ik" ? q.name + " · IK handle" : q.name } as Hot) : null; if ((hh?.name ?? null) !== (hot?.name ?? null)) setHot(hh); return; }
    const h = ed.tool === "attach" ? hotAt(S().doc.scene, id, wx, wy, view.zoom) : ed.tool === "pose" || ed.tool === "delete" ? (() => { const b = nearBone(wx, wy); return b ? ({ kind: "bone", bone: b.id, name: b.name } as Hot) : null; })() : null;
    if ((h?.name ?? null) !== (hot?.name ?? null)) setHot(h);
  };
  const wheel = (e: React.WheelEvent) => { if (step === "import") return; const [wx, wy] = toWorld(e.clientX, e.clientY), k = Math.max(0.2, Math.min(8, zoomK * Math.exp(-e.deltaY * 0.0015))), z1 = base.zoom * k, r = stageRef.current!.getBoundingClientRect(); setZoomK(k); setPan([wx - (e.clientX - r.left - r.width / 2) / z1 - base.cx, wy - (e.clientY - r.top - r.height / 2) / z1 - base.cy]); };
  const zoomBy = (f: number) => setZoomK(Math.max(0.2, Math.min(8, zoomK * f)));
  const [fin, setFin] = useState<{ name: string; save: boolean }>(() => ({ name: ch?.name ?? "Character", save: true }));
  const saveNow = async () => { const s0 = S().doc.scene, c0 = s0.nodes[id], sid = (c0?.extra as { myChar?: string } | undefined)?.myChar, c = packCharacter(s0, id, fin.name, sid && sid !== "base" ? sid : undefined); if (!c || !c0) return;
    try { await saveMyChar(c); const s1 = S().doc.scene, n = s1.nodes[id]; if (n) S().setScene({ ...s1, nodes: { ...s1.nodes, [id]: { ...n, name: c.name, extra: { ...n.extra, myChar: c.id } } } }, "Save to My characters"); S().say(`"${c.name}" saved in My characters (under ＋ New character…)`); } catch (e) { S().say((e as Error).message); } };
  const done = () => { resetPose(); if (step === "finish" && fin.save) void saveNow(); close(); };
  const cancel = () => { resetPose(); const b = ed.before; if (b) S().setScene(b, "Cancel character editor"); toolBack(); close(); };
  const leave = () => void askLeave(done, cancel);
  const idx = READY.indexOf(barStep(step)), prev = idx > 0 ? READY[idx - 1] : null, next = idx >= 0 && idx < READY.length - 1 ? READY[idx + 1] : null;
  const tools = STEP_TOOLS[step] ?? [], hint = HINTS[step + ":" + ed.tool] ?? "";
  const tplLabel = TPL_LABEL[rig.template ?? "custom"] ?? "Your own bones";
  const pickTemplate = (t: string) => {
    if (!fitTemplateFn || t === (rig.template ?? "custom")) return; resetPose();
    let s1 = fitTemplateFn(S().doc.scene, id, t); const c1 = s1.nodes[id];
    if (c1 && AUTO_NAMES.includes(c1.name)) s1 = { ...s1, nodes: { ...s1.nodes, [id]: { ...c1, name: t === "custom" ? "Rigged drawing" : (TEMPLATES.find((q) => q.id === t)?.label ?? t).split(" ")[0] } } };      // an automatic name follows the skeleton
    S().setScene(s1, "Skeleton: " + (TPL_LABEL[t] ?? t)); useCharEditor.setState({ tool: t === "custom" ? "addbone" : "fit", sels: [], sel: null, bones: [], bone: null });
    S().say(t === "custom" ? "Your own bones: drag from the root (or anywhere) with ➕ to draw bones" : `${TPL_LABEL[t]} skeleton fitted to the art${attached ? " - parts were detached: attach them again in step 3" : ""}`);
  };
  return <div className="ced-bg" onPointerDown={(e) => e.stopPropagation()}>
    <div className={"ced-win step-" + step + " tab-" + (bonesTab ? "bones" : step)} data-char={id}>
      <Title sub={<>{ed.file || ch.name} · {tplLabel} · <span className="ced-count">{attached} of {order.length} parts attached</span></>} onGuide={() => setGuide(true)} onClose={leave} />
      <StepBar step={step} has go={go} />
      <div className="ced-slots">{step === "views" ? (() => { const key = vkey(normView(rig.view), rowOf(rig.pitch ?? 0)); return <><span className="ced-hd">PARTS</span>{order.map((q) => { const th = thumbOf(sc, q), own = rig.vt?.[key]?.[q], o = offsetAt(rig.vt, q, rig.view, rig.pitch ?? 0), hid = o.h > 0.5, st = hid ? "hidden" : own ? "own" : o.x || o.y || o.s !== 1 || o.r ? "blend" : "same";
        return <div key={q} className={"ced-slot v-" + st + (ed.sel === q ? " on" : "")} data-part={q} title={hid ? "Hidden in this view - click, then Show here" : own ? "Has its own settings in this view" : st === "blend" ? "Blends from the views next to it" : "As in the front view"} onPointerDown={(e) => { if (e.button === 0) pickParts([q], "set"); }}>
          <svg viewBox={th.vb} width="58" height="52">{th.paths.map((p, i) => <path key={i} d={p.d} fill={p.fill} stroke={p.stroke} strokeWidth={p.w} fillRule="evenodd" />)}</svg>
          <b>{sc.nodes[q]?.name}</b><i>{hid ? "hidden here" : own ? "✓ set here" : st === "blend" ? "blends" : "as front"}</i></div>; })}</>; })() : null}{step === "bend" ? <><span className="ced-hd">PARTS</span>{order.map((q) => { const th = thumbOf(sc, q), at = rig.parts.find((p) => p.node === q), bends = !!at?.skin;
        return <div key={q} className={"ced-slot " + (bends ? "bends" : "rigid") + (ed.sel === q ? " on" : "")} data-part={q} title={!at ? "Not attached (step ③)" : bends ? "Bends with its joints - click to set its bend and mesh" : "Rigid (moves with one bone) - click, then Bends"} onPointerDown={(e) => { if (e.button === 0) { pickParts([q], "set"); useCharEditor.setState({ joint: null }); } }}>
          <svg viewBox={th.vb} width="58" height="52">{th.paths.map((p, i) => <path key={i} d={p.d} fill={p.fill} stroke={p.stroke} strokeWidth={p.w} fillRule="evenodd" />)}</svg>
          <b>{sc.nodes[q]?.name}</b><i>{!at ? "not attached" : bends ? "✓ bends" : "rigid"}</i></div>; })}</> : null}{step === "attach" ? <><span className="ced-hd">PARTS</span>{order.map((q) => { const th = thumbOf(sc, q), at = rig.parts.find((p) => p.node === q), bn = (b: string) => rig.bones.find((x) => x.id === b)?.name ?? b, label = at ? (at.skin ? [...new Set([at.bone, ...at.skin.bones])].map(bn).join(" + ") : bn(at.bone)) : null;
        return <div key={q} className={"ced-slot" + (at ? " attached" : "") + (ed.sels.includes(q) ? " on" : "") + (drag?.parts.includes(q) ? " dragging" : "")} data-part={q} title={at ? `On ${label} - drag onto another bone to change` : "Drag onto a bone (or a joint ● to bend) · Ctrl+click = select several"} onPointerDown={(e) => slotDown(e, q)}>
          <svg viewBox={th.vb} width="58" height="52">{th.paths.map((p, i) => <path key={i} d={p.d} fill={p.fill} stroke={p.stroke} strokeWidth={p.w} fillRule="evenodd" />)}</svg>
          <b>{sc.nodes[q]?.name}</b><i>{label ? "✓ " + label : "drag onto a bone"}</i></div>; })}</> : null}</div>
      <div className={"ced-stage tool-" + ed.tool + (step === "import" ? " plain" : "")} ref={stageRef} style={{ background: step === "import" ? undefined : bg }} onPointerDown={stageDown} onPointerMove={stageMove} onPointerLeave={() => !drag && setHot(null)} onWheel={wheel} onAuxClick={(e) => e.preventDefault()}>
        <div ref={glRef} className="ced-glbox" /><canvas ref={ovRef} className="ced-ov" />
        {step === "views" ? <ViewsStage id={id} prepare={prepareViews} part={ed.sel} /> : null}
        {step === "import" ? <ImportPanel id={id} onMade={() => {}} /> : <>
          <div className="ced-tools" onPointerDown={(e) => e.stopPropagation()}>{tools.map(([t, ic, tip]) => <button key={t} data-tool={t} className={"ced-tool" + (ed.tool === t ? " on" : "")} title={tip} onClick={() => setTool(t)}>{ic}</button>)}</div>
          <div className="ced-viewbar" onPointerDown={(e) => e.stopPropagation()}>
            <button className="ced-zoom-out" onClick={() => zoomBy(1 / 1.25)}>−</button><span className="ced-zoom">{Math.round(view.zoom * 100)}%</span><button className="ced-zoom-in" onClick={() => zoomBy(1.25)}>+</button><button className="ced-zoom-fit" onClick={() => { setZoomK(1); setPan([0, 0]); }}>⤢ Fit</button>
            <button className={"ced-snap" + (snap ? " on" : "")} title="Add bone / Fit joints snap to bone ends and a grid" onClick={() => { setSnap(!snap); lsSet("t2.cedSnap", snap ? "0" : "1"); }}>🧲 Snap</button>
            <span className="dim">BG</span>{BGS.map((c) => <button key={c} className={"ced-swatch" + (bg === c ? " on" : "")} style={{ background: c }} title={c} onClick={() => { setBg(c); lsSet("t2.cedBg", c); }} />)}<input type="color" className="ced-bg-pick" title="Any colour" value={bg} onChange={(e) => { setBg(e.target.value); lsSet("t2.cedBg", e.target.value); }} />
          </div>
          {hot ? <div className="ced-tip">{ed.tool === "delete" ? `Delete ${hot.name}` : hot.kind === "joint" ? `${hot.name} · joint: bends over both bones` : hot.name}</div> : null}
          {step === "bend" ? (() => { const bi = bendSel ? bendInfo(sc, id, bendSel) : null, jt = bi?.joints.find((q) => q.lower === ed.joint) ?? bi?.joints[0];
            const bend = (v: number) => { if (!jt) return; setTb(v); const base = snapRef.current?.pose ?? rigOf(S().doc.scene.nodes[id])!.pose; testSet(() => ({ pose: { ...base, [jt.lower]: (base[jt.lower] ?? 0) + v } })); };
            const wave = () => { if (motionRef.current) { resetPose(); return; } if (!jt) return; setMoving(true); const t0 = performance.now(), tick = () => { bend(Math.round(Math.sin(((performance.now() - t0) / 1000) * 2.4) * 80)); motionRef.current = requestAnimationFrame(tick); }; tick(); };
            return <div className="ced-testbar ced-bendbar" onPointerDown={(e) => e.stopPropagation()}><b>Test bend</b><input type="range" className="ced-testbend" min={-150} max={150} step={1} value={tb} disabled={!jt} onChange={(e) => { stopMotion(); bend(+e.target.value); }} /><em>{tb}°</em><button className={"ced-wave" + (moving ? " on" : "")} disabled={!jt} onClick={wave}>{moving ? "⏹ Stop" : "▶ Wave"}</button><button className="ced-bend-reset" title="Back to the pose it had (the test is not saved)" onClick={resetPose}>↺</button></div>; })() : null}
          {step === "attach" ? <div className="ced-testbar" onPointerDown={(e) => e.stopPropagation()}><button className={"ced-motion" + (moving ? " on" : "")} title="Plays a short wave so you can check every part follows (not saved)" onClick={startMotion}>{moving ? "⏹ Stop" : "▶ Test motion"}</button><button className="ced-reset" onClick={resetPose}>↺ Reset pose</button></div> : null}
          <div className="ced-hint">{hint}</div>
        </>}
      </div>
      <div className="ced-side">
        {step === "import" ? <><HowCard /><CharacterCard id={id} /></> : null}
        {step === "skeleton" || step === "bones" ? <div className="ced-card ced-skel-tabs"><div className="ced-btns"><button data-sub="skeleton" className={step === "skeleton" ? "on" : ""} onClick={() => go("skeleton")}>🦴 Bones</button><button data-sub="bones" className={step === "bones" ? "on" : ""} onClick={() => go("bones")}>✋ IK / FK</button></div></div> : null}
        {step === "skeleton" ? <>
          <div className="ced-card"><h4><GuideButton id="ced-skeleton" />Skeleton</h4><div className="ced-tpls">{TEMPLATES.map((t) => <button key={t.id} data-tpl={t.id} className={"ced-tpl" + ((rig.template ?? "custom") === t.id ? " on" : "")} title={t.label} onClick={() => pickTemplate(t.id)}>{t.id === "custom" ? <span className="plus">➕</span> : templatePic(t.id)}<b>{TPL_LABEL[t.id] ?? t.label}</b></button>)}</div></div>
          <div className="ced-card"><h4><GuideButton id="ced-skeleton" />Fit it to the art</h4><p className="ced-p">✥ drag joints onto your art · ➕ add bones (drag from a joint) · 🗑 delete. Snap catches joints and a grid.</p>
            {rig.template === "biped" ? <button className="pri ced-autofit" title="Moves the arm, leg, spine and head joints onto the parts named arm_*, leg_*, torso, head, hand_* (front view)" onClick={() => { const out = autoFitPerson(S().doc.scene, id); if (out === S().doc.scene) { S().say("Auto-fit needs parts named torso, head, arm_l / arm_r, leg_l / leg_r (see ? Guide)"); return; } S().setScene(out, "Auto-fit skeleton"); S().say("Joints moved onto the named parts - check them and drag any that are off"); }}>Auto-fit to the parts' shapes</button> : null}</div>
        </> : null}
        {step === "attach" ? <>{ed.sels.length > 1 ? <MultiPartPanel id={id} rig={rig} /> : <PartPanel id={id} rig={rig} />}<OrderPanel id={id} rig={rig} /></> : null}
        {step === "bend" ? <BendPanel id={id} rig={rig} /> : null}
        {step === "finish" ? <FinishPanel id={id} rig={rig} fin={fin} setFin={setFin} /> : null}
        {step === "views" ? <><ViewsSide id={id} /><ViewsPanel id={id} rig={rig} ghost={ghostOn} setGhost={(on) => { setGhostOn(on); lsSet("t2.cedGhost", on ? "1" : "0"); }} test={(v, p) => S().setScene(setRig(S().doc.scene, id, (q) => ({ ...q, view: v, pitch: p || undefined })), "View")} done={done} embedded /></> : null}
        {step === "bones" ? <>{ed.bones.length > 1 ? <MultiBonePanel id={id} rig={rig} /> : <BonePanel id={id} rig={rig} />}
          <div className="ced-card"><h4><GuideButton id="ced-skeleton" />Bone helpers</h4>
            <div className="ced-btns"><button className={"ced-d-bones" + (disp.bones ? " on" : "")} onClick={() => setDisp({ bones: !disp.bones })}>Show bones</button><button className={"ced-d-ik" + (disp.ik ? " on" : "")} onClick={() => setDisp({ ik: !disp.ik })}>IK handles</button><button className={"ced-d-pins" + (disp.pins ? " on" : "")} onClick={() => setDisp({ pins: !disp.pins })}>Pins</button></div>
            <div className="ced-row"><span>Colour</span><span className="ced-btns"><button className={disp.color === "side" ? "on" : ""} onClick={() => setDisp({ color: "side" })}>by side</button><button className={"ced-d-one" + (disp.color === "one" ? " on" : "")} onClick={() => setDisp({ color: "one" })}>one</button><input type="color" value={disp.one} onChange={(e) => setDisp({ color: "one", one: e.target.value })} /></span></div>
            <label className="ced-row"><span>Size</span><input type="range" className="ced-d-size" min={0.4} max={2.5} step={0.1} value={disp.size} onChange={(e) => setDisp({ size: Number(e.target.value) })} /></label>
            <label className="ced-row"><span>Opacity</span><input type="range" min={0.2} max={1} step={0.05} value={disp.op} onChange={(e) => setDisp({ op: Number(e.target.value) })} /></label></div>
          <div className="ced-card"><h4><GuideButton id="ced-skeleton" />Test pose</h4><div className="ced-btns"><button className="ced-rest" title="Every bone back to its rest angle, the body back in place, no pins (a test: Done / Cancel restore the pose it had)" onClick={() => { stopMotion(); testSet(() => ({ pose: {}, fw: {}, z: {}, root: undefined, pins: undefined })); }}>↺ Rest pose</button><button className="ced-mirror" title="The pose seen in a mirror (left <-> right)" onClick={() => testSet((q) => mirrorPose(q))}>⇋ Mirror</button><button className={"ced-motion" + (moving ? " on" : "")} onClick={startMotion}>{moving ? "⏹ Stop" : "▶ Test motion"}</button></div></div>
        </> : null}
      </div>
      <div className="ced-foot">
        {step === "attach" ? <>
          <button className="ced-auto" title="Attach every part whose name says where it goes (head, arm_l, hand_r, leg_l, foot_r, tail...)" onClick={() => { resetPose(); const r = autoAttachByNames(S().doc.scene, id); S().setScene(r.scene, "Auto-attach by names"); S().say(r.done.length ? `${r.done.length} parts attached by their names` : "No part names matched a bone (see ? Guide)"); }}>Auto-attach by names</button>
          <button className="ced-nearest" title="Every part not attached yet goes to the bone nearest to it (or the one its name says)" onClick={() => { resetPose(); const r = attachRest(S().doc.scene, id); S().setScene(r.scene, "Attach the rest"); S().say(r.done.length ? `${r.done.length} more parts attached` : "Every part is attached already"); }}>Attach the rest (nearest bones)</button>
          <button className="ced-detach-all" onClick={() => { resetPose(); S().setScene(detachAll(S().doc.scene, id), "Detach all"); }}>Detach all</button>
        </> : step === "views" ? <span className="dim ced-views-info">Optional: draw the other sides here, or Next ▶ to skip to the skeleton</span> : step === "bend" ? <span className="dim ced-bend-info">{(() => { const bi = bendSel ? bendInfo(sc, id, bendSel) : null, nm = (b: string) => rig.bones.find((q) => q.id === b)?.name ?? b; return !bendSel ? "Pick a part at the top" : !bi ? `${sc.nodes[bendSel]?.name} · rigid` : `${sc.nodes[bendSel]?.name} · bends over ${(bi.order ?? bi.ids).map(nm).join(" + ")}`; })()}</span> : <span className="dim">Step {STEPS.findIndex((q) => q[0] === barStep(step)) + 1} of {STEPS.length}</span>}
        <span className="ced-r"><button className="ced-cancel" onClick={leave}>Cancel</button>{prev ? <button className="ced-back" onClick={() => go(prev)}>◀ Back</button> : null}{next ? <button className="pri ced-next" onClick={() => go(next)}>Next ▶</button> : null}<button className={"ced-done" + (next ? "" : " pri")} onClick={done}>Done ✓</button></span>
      </div>
    </div>
    {drag ? (() => { const th = thumbOf(sc, drag.lead); return <div className="ced-ghost" style={{ left: drag.x - 30, top: drag.y - 30 }}><svg viewBox={th.vb} width="58" height="52">{th.paths.map((p, i) => <path key={i} d={p.d} fill={p.fill} stroke={p.stroke} strokeWidth={p.w} />)}</svg><b>{sc.nodes[drag.lead]?.name}{drag.parts.length > 1 ? ` +${drag.parts.length - 1}` : ""}</b></div>; })() : null}
    {guide ? <GuideBox onClose={() => setGuide(false)} /> : null}
  </div>;
}
// ② Auto-fit (person skeleton, front view): the joints onto the parts named torso, head, arm_*, hand_*, leg_* (each part's long axis)
function partPoints(s: Scene, charId: Id, partId: Id): [number, number][] {
  const Pi = affInv(worldAff(s, s.nodes[charId], false)), out: [number, number][] = [];
  for (const q of subtree(s, partId, [])) { const n = s.nodes[q]; if (!n || n.kind !== "shape" || n.geom.type === "text") continue; const W = worldAff(s, n, false); for (const p of n.geom.type === "path" ? parseD(n.geom.d) : geomToPaths(n.geom)) for (const v of p.nodes) out.push(affApply(Pi, ...(affApply(W, v.x, v.y) as [number, number])) as [number, number]); }
  return out;
}
// a cloud of outline points -> its long axis (the two ends): a = the end nearest `ref` (shoulder / hip), else the top end
function axisOf(P: [number, number][], ref?: [number, number] | null): { a: [number, number]; b: [number, number] } | null {
  if (P.length < 2) return null; const mx = P.reduce((s, p) => s + p[0], 0) / P.length, my = P.reduce((s, p) => s + p[1], 0) / P.length;
  let sxx = 0, syy = 0, sxy = 0; for (const [x, y] of P) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), ux = Math.cos(th), uy = Math.sin(th); let t0 = Infinity, t1 = -Infinity;
  for (const [x, y] of P) { const t = (x - mx) * ux + (y - my) * uy; t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
  let a: [number, number] = [mx + ux * t0, my + uy * t0], b: [number, number] = [mx + ux * t1, my + uy * t1];
  if (ref ? Math.hypot(a[0] - ref[0], a[1] - ref[1]) > Math.hypot(b[0] - ref[0], b[1] - ref[1]) : a[1] > b[1]) [a, b] = [b, a];
  return { a, b };
}
const lerp2 = (a: [number, number], b: [number, number], u: number): [number, number] => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
// works in the front view, for the person skeleton; parts that are not there are skipped (returns the same scene when nothing matched)
export function autoFitPerson(s: Scene, charId: Id): Scene {
  const ch = s.nodes[charId], r = rigOf(ch); if (!ch || ch.kind !== "group" || !r || r.template !== "biped") return s;
  const side = (nm: string): "L" | "R" | null => (/(^|[\s_.-])(l|left)([\s_.-]|$)/i.test(nm) ? "L" : /(^|[\s_.-])(r|right)([\s_.-]|$)/i.test(nm) ? "R" : null);      // as the auto-attach reads names
  const find = (re: RegExp, not: RegExp | null, sd: "L" | "R" | null) => ch.children.filter((q) => { const nm = s.nodes[q]?.name ?? ""; return re.test(nm) && !(not && not.test(nm)) && (!sd || side(nm) === sd); });
  const pts = (ids: Id[]) => ids.flatMap((q) => partPoints(s, charId, q)), has = (id: string) => r.bones.some((b) => b.id === id);
  const box = (P: [number, number][]) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of P) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x0, y0, x1, y1 }; };
  let out = s; const F = (bone: string, what: "head" | "tip", p: [number, number]) => { if (has(bone)) out = fitJoint(out, charId, bone, what, p[0], p[1]); };
  const torso = pts(find(/torso|chest|body|shirt|belly/i, null, null)), head = pts(find(/head/i, null, null)), tb = torso.length ? box(torso) : null;
  if (tb) { const cx = (tb.x0 + tb.x1) / 2, h = tb.y1 - tb.y0; F("hips", "head", [cx, tb.y1 - h * 0.06]); F("hips", "tip", [cx, tb.y1 - h * 0.2]); F("chest", "tip", [cx, tb.y0 + h * 0.04]); }
  if (head.length) { const b = box(head), cx = (b.x0 + b.x1) / 2; F("neck", "tip", [cx, b.y1 - (b.y1 - b.y0) * 0.06]); F("head", "tip", [cx, b.y0]); }
  const neckRef: [number, number] | null = tb ? [(tb.x0 + tb.x1) / 2, tb.y0] : null, hipRef: [number, number] | null = tb ? [(tb.x0 + tb.x1) / 2, tb.y1] : null;
  // the end bone (hand / foot) moves WITH its wrist / ankle (its tip too), unless its own part sets it: a foot never stretches to its old toe
  const front = (id: string) => { const b = rigOf(out.nodes[charId])?.bones.find((q) => q.id === id), q = b?.rest[0]; return q ? { h: [q.x, q.y] as [number, number], t: [q.x + Math.cos((q.ang * Math.PI) / 180) * q.len, q.y + Math.sin((q.ang * Math.PI) / 180) * q.len] as [number, number] } : null; };
  const carryEnd = (end: string, before: { h: [number, number]; t: [number, number] } | null) => { const now = front(end); if (before && now) F(end, "tip", [before.t[0] + now.h[0] - before.h[0], before.t[1] + now.h[1] - before.h[1]]); };
  const swap = namesByPicture(s, charId), nm = (sd: "L" | "R"): "L" | "R" => (swap ? (sd === "L" ? "R" : "L") : sd);      // arm_L on the picture's left = the character's RIGHT arm (charImport.namesByPicture)
  for (const sd of ["R", "L"] as const) {
    const arm = axisOf(pts(find(/arm|sleeve/i, /hand|fist|palm/i, nm(sd))), neckRef), ha0 = front("ha" + sd);
    if (arm) { F("ua" + sd, "head", lerp2(arm.a, arm.b, 0.05)); F("ua" + sd, "tip", lerp2(arm.a, arm.b, 0.5)); F("fa" + sd, "tip", lerp2(arm.a, arm.b, 0.95)); }
    const hand = axisOf(pts(find(/hand|fist|palm/i, null, nm(sd))), arm ? arm.b : null);
    if (hand) F("ha" + sd, "tip", lerp2(hand.a, hand.b, 0.85)); else if (arm) carryEnd("ha" + sd, ha0);
    const leg = axisOf(pts(find(/leg|thigh|shin|pant|trouser/i, /foot|shoe|boot/i, nm(sd))), hipRef), ft0 = front("ft" + sd);
    if (leg) { F("th" + sd, "head", lerp2(leg.a, leg.b, 0.04)); F("th" + sd, "tip", lerp2(leg.a, leg.b, 0.5)); F("sh" + sd, "tip", lerp2(leg.a, leg.b, 0.97)); carryEnd("ft" + sd, ft0); }
  }
  return out;
}
// ③ several parts selected: attach them all (each by its name, or to one bone), rigid / bending, detach
function MultiPartPanel({ id, rig }: { id: Id; rig: Rig }) {
  const sc = useApp((s) => s.doc.scene), sels = useCharEditor((q) => q.sels).filter((q) => sc.nodes[q]?.parent === id), [to, setTo] = useState("byname"), [bend, setBend] = useState(false);
  return <div className="ced-card ced-multi"><h4><GuideButton id="ced-attach" />{sels.length} parts selected</h4><p className="ced-p">{sels.map((q) => sc.nodes[q]?.name).join(", ")}</p>
    <label className="ced-row"><span>Attach to</span><select className="ced-multi-to" value={to} onChange={(e) => setTo(e.target.value)}><option value="byname">each by its name (or nearest)</option>{rig.bones.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
    <div className="ced-row"><span>Bend</span><span className="ced-seg"><button className={!bend ? "on" : ""} onClick={() => setBend(false)}>Rigid</button><button className={"ced-multi-bend" + (bend ? " on" : "")} onClick={() => setBend(true)}>Bend</button></span></div>
    <div className="ced-btns"><button className="pri ced-multi-attach" onClick={() => { const s1 = attachParts(S().doc.scene, id, sels, to === "byname" ? undefined : to); S().setScene(bendParts(s1, id, sels, bend), `Attach ${sels.length} parts`); S().say(`${sels.length} parts attached${bend ? " (bending)" : ""}`); }}>Attach</button><button className="ced-multi-detach" onClick={() => { let s1 = S().doc.scene; for (const q of sels) s1 = detachPart(s1, id, q); S().setScene(s1, `Detach ${sels.length} parts`); }}>Detach</button></div>
  </div>;
}
// ④ several bones selected: lock / unlock, FK / IK, remove limits
function MultiBonePanel({ id, rig }: { id: Id; rig: Rig }) {
  const ids = useCharEditor((q) => q.bones).filter((b) => rig.bones.some((x) => x.id === b)), all = (patch: Partial<Bone>, label: string) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, bones: r.bones.map((b) => (ids.includes(b.id) ? { ...b, ...patch } : b)) })), label);
  const ikAble = ids.filter((b) => ikChain(rig, b));
  return <div className="ced-card ced-multi-bones"><h4>{ids.length} bones selected</h4><p className="ced-p">{ids.map((b) => rig.bones.find((x) => x.id === b)?.name).join(", ")}</p>
    <div className="ced-row"><span>Lock</span><span className="ced-btns"><button className="ced-mb-lock" onClick={() => all({ lock: true }, "Lock bones")}>Lock all</button><button onClick={() => all({ lock: undefined }, "Unlock bones")}>Unlock all</button></span></div>
    {ikAble.length ? <div className="ced-row"><span>Mode</span><span className="ced-btns"><button onClick={() => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, bones: r.bones.map((b) => (ikAble.includes(b.id) ? { ...b, ik: false } : b)) })), "FK")}>FK</button><button onClick={() => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, bones: r.bones.map((b) => (ikAble.includes(b.id) ? { ...b, ik: true } : b)) })), "IK")}>IK</button></span></div> : null}
    <div className="ced-row"><span>Limits</span><button onClick={() => all({ min: undefined, max: undefined, fwMin: undefined, fwMax: undefined }, "Remove limits")}>Remove limits</button></div>
  </div>;
}

// the SVG naming guide (src/data/characterGuide.md; the same text as TOONER2_CHARACTER_SVG_GUIDE.md at the repo root)
function inline(t: string): React.ReactNode[] { return t.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((q, i) => (q.startsWith("`") ? <code key={i}>{q.slice(1, -1)}</code> : q.startsWith("**") ? <b key={i}>{q.slice(2, -2)}</b> : q)); }
export function GuideBox({ onClose, jump }: { onClose: () => void; jump?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!jump) return; const h = [...(box.current?.querySelectorAll("h4") ?? [])].find((e) => (e.textContent ?? "").startsWith(jump)); h?.scrollIntoView({ block: "start" }); }, [jump]);
  const out: React.ReactNode[] = []; const lines = GUIDE.split("\n"); let i = 0;
  while (i < lines.length) {
    const L = lines[i];
    if (L.startsWith("|")) { const rows: string[][] = []; while (i < lines.length && lines[i].startsWith("|")) { const c = lines[i].split("|").slice(1, -1).map((q) => q.trim()); if (!c.every((q) => /^-+$/.test(q))) rows.push(c); i++; } out.push(<table key={i}><tbody>{rows.map((r, k) => <tr key={k}>{r.map((c, j) => (k === 0 ? <th key={j}>{inline(c)}</th> : <td key={j}>{inline(c)}</td>))}</tr>)}</tbody></table>); continue; }
    if (L.startsWith("# ")) out.push(<h3 key={i}>{inline(L.slice(2))}</h3>); else if (L.startsWith("## ")) out.push(<h4 key={i}>{inline(L.slice(3))}</h4>);
    else if (/^(-|\d+\.) /.test(L)) { let t = L.replace(/^(-|\d+\.) /, ""); while (i + 1 < lines.length && /^ {2,}\S/.test(lines[i + 1])) t += " " + lines[++i].trim(); out.push(<p key={i} className="li">{/^\d/.test(L) ? L.split(" ")[0] + " " : "• "}{inline(t)}</p>); }
    else if (L.trim()) out.push(<p key={i}>{inline(L)}</p>);
    i++;
  }
  return <div className="ced-guide-bg" onClick={onClose}><div className="ced-guide" ref={box} onClick={(e) => e.stopPropagation()}><button className="mini ced-guide-x" onClick={onClose}>✕</button>{out}</div></div>;
}
const thumbBox = (sc: Scene, pid: Id) => { const t = thumbOf(sc, pid); if (t.vb === "0 0 1 1") return null; const [x, y, w, h] = t.vb.split(" ").map(Number); return { x0: x, y0: y, x1: x + w, y1: y + h }; };

// ④ IK / FK: the selected bone's settings (saved with the character): name, role / side, FK / IK, bend direction, limits, lock, remove
const setBone = (id: Id, bone: string, patch: Partial<Bone>, label: string, key?: string) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, bones: r.bones.map((b) => (b.id === bone ? { ...b, ...patch } : b)) })), label, key ?? null);
const ROLE_LABEL: Partial<Record<Role, string>> = { root: "root (hips)", upperArm: "upper arm", forearm: "forearm", thigh: "thigh", shin: "shin" };
function BonePanel({ id, rig }: { id: Id; rig: Rig }) {
  const bid = useCharEditor((q) => q.bone), b = bid ? rig.bones.find((q) => q.id === bid) : null, [nm, setNm] = useState(b?.name ?? "");
  useEffect(() => setNm(b?.name ?? ""), [bid, b?.name]);
  if (!b) return <div className="ced-card"><h4><GuideButton id="ced-skeleton" />Selected bone</h4><p className="ced-p">Click a bone (✋ Pose) to see its settings · drag a box on empty space to select several.</p></div>;
  const name = (q: string) => rig.bones.find((x) => x.id === q)?.name ?? q, chain = ikChain(rig, b.id), ik = isIkEnd(rig, b), lower = chain ? rig.bones.find((q) => q.id === chain[1]) : null;
  const lim = b.min !== undefined || b.max !== undefined, two = twoAngles(rig) && !!b.parent, fwLim = b.fwMin !== undefined || b.fwMax !== undefined;
  const num = (v: string, d: number) => (Number.isFinite(Number(v)) && v.trim() !== "" ? Number(v) : d);
  return <div className="ced-card ced-bone" data-bone={b.id}><h4><GuideButton id="ced-skeleton" />Selected bone</h4>
    <label className="ced-row"><span>Name</span><input className="ced-bone-name" value={nm} onChange={(e) => setNm(e.target.value)} onBlur={() => nm.trim() && nm !== b.name && setBone(id, b.id, { name: nm.trim() }, "Rename bone")} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /></label>
    <label className="ced-row" title="What the bone is: the pose / animation library and the auto-attach use it"><span>Role</span><select className="ced-role" value={b.role} onChange={(e) => setBone(id, b.id, { role: e.target.value as Role }, "Bone role")}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r] ?? r}</option>)}</select></label>
    <div className="ced-row"><span>Side</span><span className="ced-seg">{(["R", "C", "L"] as Side[]).map((sd) => <button key={sd} data-side={sd} className={"ced-side-btn" + (b.side === sd ? " on" : "")} onClick={() => setBone(id, b.id, { side: sd }, "Bone side")}>{sd === "C" ? "middle" : sd === "L" ? "left" : "right"}</button>)}</span></div>
    {chain ? <>
      <div className="ced-row"><span>Mode</span><span className="ced-seg"><button className={"ced-fk" + (!ik ? " on" : "")} onClick={() => setBone(id, b.id, { ik: false }, "FK")}>FK</button><button className={"ced-ik" + (ik ? " on" : "")} onClick={() => setBone(id, b.id, { ik: true }, "IK")}>IK</button></span></div>
      {ik ? <>
        <p className="ced-p ced-chain">IK chain: {name(chain[0])} → {name(chain[1])} → {b.name}</p>
        <div className="ced-row"><span>Bend</span><span className="ced-seg"><button className={"ced-bend-cw" + (lower?.bend === 1 ? " on" : "")} title="The middle joint bends this way" onClick={() => setBone(id, chain[1], { bend: 1 }, "Bend direction")}>↻</button><button className={"ced-bend-ccw" + (lower?.bend === -1 ? " on" : "")} title="The middle joint bends this way" onClick={() => setBone(id, chain[1], { bend: -1 }, "Bend direction")}>↺</button><button className={!lower?.bend ? "on" : ""} title="Keeps the way it bends now" onClick={() => setBone(id, chain[1], { bend: undefined }, "Bend direction")}>auto</button></span></div>
      </> : <p className="ced-p">FK: turn each bone by itself. IK: drag the ○ at its end and {name(chain[0])} + {name(chain[1])} follow.</p>}
    </> : <p className="ced-p">No IK here (IK needs two bones above this one).</p>}
    <label className="ced-check"><input type="checkbox" className="ced-lim" checked={lim} onChange={(e) => setBone(id, b.id, e.target.checked ? { min: b.min ?? -90, max: b.max ?? 90 } : { min: undefined, max: undefined }, "Limits")} /> Limit the turn</label>
    {lim ? <div className="ced-row"><span>Turn</span><span className="ced-nums">min <input className="ced-min num" defaultValue={b.min ?? -90} key={"mn" + b.id + b.min} onBlur={(e) => setBone(id, b.id, { min: num(e.target.value, -90) }, "Limits")} />° max <input className="ced-max num" defaultValue={b.max ?? 90} key={"mx" + b.id + b.max} onBlur={(e) => setBone(id, b.id, { max: num(e.target.value, 90) }, "Limits")} />°</span></div> : null}
    {two ? <><label className="ced-check"><input type="checkbox" checked={fwLim} onChange={(e) => setBone(id, b.id, e.target.checked ? { fwMin: b.fwMin ?? -90, fwMax: b.fwMax ?? 90 } : { fwMin: undefined, fwMax: undefined }, "Limits")} /> Limit the forward / back swing</label>
      {fwLim ? <div className="ced-row"><span>Swing</span><span className="ced-nums">back <input className="num" defaultValue={b.fwMin ?? -90} key={"fn" + b.id + b.fwMin} onBlur={(e) => setBone(id, b.id, { fwMin: num(e.target.value, -90) }, "Limits")} />° fwd <input className="num" defaultValue={b.fwMax ?? 90} key={"fx" + b.id + b.fwMax} onBlur={(e) => setBone(id, b.id, { fwMax: num(e.target.value, 90) }, "Limits")} />°</span></div> : null}</> : null}
    <label className="ced-check"><input type="checkbox" className="ced-lock" checked={!!b.lock} onChange={(e) => setBone(id, b.id, { lock: e.target.checked || undefined }, e.target.checked ? "Lock bone" : "Unlock bone")} /> Lock bone (it does not turn)</label>
    <div className="ced-btns"><button className="ced-remove-bone danger" disabled={!b.parent} title={b.parent ? "Its parts and child bones go to its parent" : "The root bone can't be removed"} onClick={() => { S().setScene(removeBone(S().doc.scene, id, b.id), "Delete bone"); useCharEditor.setState({ bone: null, bones: [] }); }}>Remove bone</button></div>
  </div>;
}
// ③ the selected part: its bone, bending, detach
function PartPanel({ id, rig }: { id: Id; rig: Rig }) {
  const sc = useApp((s) => s.doc.scene), sel = useCharEditor((q) => q.sel), n = sel ? sc.nodes[sel] : null;
  if (!sel || !n || n.parent !== id) return <div className="ced-card"><h4><GuideButton id="ced-attach" />Selected part</h4><p className="ced-p">Click a part (a slot or on the art) to see its settings · Ctrl+click or drag a box to select several.</p></div>;
  const pr = rig.parts.find((q) => q.node === sel);
  const bend = (on: boolean) => { if (!pr) return; const bl = pr.skin ? pr.skin.bones : limbPair(rig, pr.bone) ?? skinNeighbours(rig, pr.bone); S().setScene(setPartSkin(S().doc.scene, id, sel, on, 0.5, on ? bl : undefined), on ? "Bend with joints" : "Rigid part"); };      // V3: a new bend starts Round (step ⑤ sets it)
  return <div className="ced-card ced-part" data-part={sel}><h4><GuideButton id="ced-attach" />Selected part · <span className="ced-part-name">{n.name}</span></h4>
    {!pr ? <p className="ced-p ced-free">Not attached: drag its slot onto a bone.</p> : <>
      <label className="ced-row"><span>Bone</span><select className="ced-bone" value={pr.bone} onChange={(e) => S().setScene(attachTo(S().doc.scene, id, sel, e.target.value), "Attach")}>{rig.bones.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      <label className="ced-check"><input type="checkbox" className="ced-bend" checked={!!pr.skin} onChange={(e) => bend(e.target.checked)} /> Bend with joints</label>
      {pr.skin ? <div className="ced-btns"><button className="ced-bend-settings" title="Where it bends, how round, the mesh points (step ⑤)" onClick={() => useCharEditor.setState({ step: "bend", tool: "zone", sel, sels: [sel], joint: null })}>Bend settings ▸</button></div> : null}
      <FitPart id={id} rig={rig} part={sel} />
      <div className="ced-btns"><button className="ced-detach" onClick={() => S().setScene(detachPart(S().doc.scene, id, sel), "Detach")}>Detach</button></div>
    </>}
  </div>;
}
// S1: fit an attached part to its bone - move / turn / size it round its joint (tuck a shoe under the trouser cuff, a hand into the sleeve).
// Every view and pose keeps it; the values show; Reset = as attached.
function FitPart({ id, rig, part }: { id: Id; rig: Rig; part: Id }) {
  const p = rig.parts.find((q) => q.node === part); if (!p) return null;
  const f: PartFit = p.fit ?? { x: 0, y: 0, r: 0, s: 1 }, H = rigHeight(rig), span = Math.round(H * 0.12);
  const set = (patch: Partial<PartFit>, key: string) => S().setScene(fitPart(S().doc.scene, id, part, { ...f, ...patch }), "Fit part to its bone", "fit" + part + key);
  const row = (k: keyof PartFit, label: string, min: number, max: number, step: number, shown: (v: number) => number, toV: (n: number) => number, unit: string) =>
    <label className="ced-fit-row" key={k}><span>{label}</span>
      <button className="mini" title={`- ${step}`} onClick={() => set({ [k]: Math.max(min, f[k] - step) } as Partial<PartFit>, k)}>−</button>
      <input type="range" className={"ced-fit-" + k} min={min} max={max} step={step / 4} value={f[k]} onChange={(e) => set({ [k]: +e.target.value } as Partial<PartFit>, k)} />
      <button className="mini" title={`+ ${step}`} onClick={() => set({ [k]: Math.min(max, f[k] + step) } as Partial<PartFit>, k)}>+</button>
      <input type="number" className="ced-fit-num" value={shown(f[k])} step={1} onChange={(e) => set({ [k]: toV(+e.target.value || 0) } as Partial<PartFit>, k)} /><i>{unit}</i></label>;
  return <div className="ced-fit"><div className="ced-fit-hd"><b>Fit to its bone</b>{p.fit ? <button className="mini ced-fit-reset" onClick={() => S().setScene(fitPart(S().doc.scene, id, part, null), "Reset fit")}>Reset</button> : null}</div>
    <p className="ced-p dim">Move / turn / size it round its joint - e.g. tuck a shoe under the trouser cuff. Every view and pose keeps it.</p>
    {row("x", "Move X", -span, span, 1, (v) => Math.round(v * 10) / 10, (n) => n, "")}
    {row("y", "Move Y", -span, span, 1, (v) => Math.round(v * 10) / 10, (n) => n, "")}
    {row("r", "Rotate", -180, 180, 1, (v) => Math.round(v), (n) => n, "°")}
    {row("s", "Scale", 0.5, 2, 0.02, (v) => Math.round(v * 100), (n) => n / 100, "%")}
  </div>;
}
// ⑤ the chosen part's bend: its chain, the joints' zone ends on the canvas (posed, world)
type V2 = [number, number];
function bendInfo(sc: Scene, id: Id, part: Id | null): { ids: string[]; order: string[] | null; o: BendOpts; joints: { upper: string; lower: string; J: V2; A: V2; B: V2; du: V2; dl: V2; lenU: number; lenW: number }[] } | null {
  const r = rigOf(sc.nodes[id]), p = part ? r?.parts.find((q) => q.node === part) : undefined; if (!r || !p?.skin) return null;
  const ids = [...new Set([p.bone, ...p.skin.bones])], order = chainOf(r.bones, ids), o = bendOpts(p.skin);
  if (!order) return { ids, order: null, o, joints: [] };
  const L = new Map(boneLines(sc, id).map((q) => [q.id, q])), a = viewSide(r.view).a, lens = order.map((b) => restAt(r.bones.find((q) => q.id === b)!, a).len), z = zoneLengths(lens, order.slice(1).map((q) => o.zones[q]));
  const joints = order.slice(1).flatMap((lower, j) => {
    const U = L.get(order[j]), W = L.get(lower); if (!U || !W) return [];
    const lenU = Math.hypot(U.t[0] - U.h[0], U.t[1] - U.h[1]) || 1, lenW = Math.hypot(W.t[0] - W.h[0], W.t[1] - W.h[1]) || 1, du: V2 = [(U.t[0] - U.h[0]) / lenU, (U.t[1] - U.h[1]) / lenU], dl: V2 = [(W.t[0] - W.h[0]) / lenW, (W.t[1] - W.h[1]) / lenW];
    const ka = lenU / (lens[j] || 1), kb = lenW / (lens[j + 1] || 1), J: V2 = [U.t[0], U.t[1]];
    return [{ upper: order[j], lower, J, A: [J[0] - du[0] * z[2 * j] * ka, J[1] - du[1] * z[2 * j] * ka] as V2, B: [W.h[0] + dl[0] * z[2 * j + 1] * kb, W.h[1] + dl[1] * z[2 * j + 1] * kb] as V2, du, dl, lenU, lenW }];
  });
  return { ids, order, o, joints };
}
const presetPatch = (shape: BendShape, bones: string[]): Partial<Skin> => bendPreset(shape, bones);
const SHAPE_ICON: Record<BendShape, [string, string]> = { elbow: ["M14 6 L14 34 L60 34", "miter"], round: ["M14 6 L14 22 Q14 36 28 36 L60 36", "round"], rubber: ["M12 6 Q12 40 60 38", "round"] };
// ⑥ 360 views: the view grid (a test: Done / Cancel put the view back), the picked part in this view, its drawing, its layer
const viewName = (key: string) => { const [t, r] = parseKey(key); return `${TURN_NAME[t] ?? t + "°"} · ${ROW_NAME[r]}`; };
// K3: the views come before Skeleton / Attach: a character with nothing attached yet gets the skeleton fitted and its parts attached by
// their names first (one undo step; steps 3 and 4 can change it)
function prepareViews(id: Id) {
  const s0 = S().doc.scene, r = rigOf(s0.nodes[id]); if (!r || r.parts.length) return;
  let s1 = r.template === "biped" ? autoFitPerson(s0, id) : s0; s1 = autoAttachByNames(s1, id).scene;
  if (s1 !== s0) { S().setScene(s1, "Skeleton fitted + parts attached by names (for the views)"); S().say("The skeleton is fitted and the parts attached by their names, so the views turn with it - change them in Skeleton / Attach"); }
}
// the last step: the front-view picture, the name, save to My characters (Done saves when ticked), export a copy
function FinishPanel({ id, rig, fin, setFin }: { id: Id; rig: Rig; fin: { name: string; save: boolean }; setFin: (f: { name: string; save: boolean }) => void }) {
  const sc = useApp((s) => s.doc.scene), thumb = useMemo(() => charThumb(sc, id), [sc, id]), sid = (sc.nodes[id]?.extra as { myChar?: string } | undefined)?.myChar;
  const views = Object.keys(rig.vt ?? {}).length, bends = rig.parts.filter((p) => p.skin).length, unattached = partOrder(sc, id).filter((q) => !rig.parts.some((p) => p.node === q)).length;
  const exp = () => { const c = packCharacter(S().doc.scene, id, fin.name); if (c) void saveText(c.name.replace(/[^\w\- ]+/g, "_") + ".t2char.json", JSON.stringify(c, null, 1)).then((p) => p && S().say("Exported: " + p)); };
  return <div className="ced-card ced-finish"><h4><GuideButton id="ced-finish" />Your character is ready</h4>
    <div className="ced-fin-pic"><img src={"data:image/svg+xml;utf8," + encodeURIComponent(thumb)} width={100} height={100} alt="" /><span className="dim">front view, 100 × 100</span></div>
    <label className="ced-row"><span>Name</span><input className="ced-fin-name" value={fin.name} onChange={(e) => setFin({ ...fin, name: e.target.value })} /></label>
    <label className="ced-check ced-fin-check"><input type="checkbox" className="ced-fin-save" checked={fin.save} onChange={(e) => setFin({ ...fin, save: e.target.checked })} /> Save to My characters{sid && sid !== "base" ? " (updates the saved one)" : ""} (listed under ＋ New character…)</label>
    <div className="ced-btns"><button className="ced-fin-export" onClick={exp}>⬇ Export JSON (backup)</button></div>
    <p className="ced-p">{rig.parts.length} parts attached{unattached ? ` (${unattached} not attached)` : ""} · {rig.bones.length} bones · {views} view settings · {bends} parts bend. <b>Done ✓</b> = it goes on the stage{fin.save ? " and into My characters" : ""}; the face is made in Face mode.</p>
  </div>;
}
function ViewsPanel({ id, rig, ghost, setGhost, test, done, embedded }: { id: Id; rig: Rig; ghost: boolean; setGhost: (on: boolean) => void; test: (view: number, pitch: number) => void; done: () => void; embedded?: boolean }) {
  const sc = useApp((s) => s.doc.scene), ed = useCharEditor(), stPart = useStudio((q) => q.part), part = embedded ? (stPart && sc.nodes[stPart]?.parent === id ? stPart : null) : ed.sel && sc.nodes[ed.sel]?.parent === id ? ed.sel : null;
  const key = vkey(normView(rig.view), rowOf(rig.pitch ?? 0)), [t, row] = parseKey(key), mk = vkey(mirrorTurn(t), row), o: VOff = part ? rig.vt?.[key]?.[part] ?? {} : {}, eff = part ? offsetAt(rig.vt, part, rig.view, rig.pitch ?? 0) : null;
  const write = (f: (vt: Rig["vt"]) => Rig["vt"], label: string, merge?: string) => S().setScene(setRig(S().doc.scene, id, (q) => ({ ...q, vt: f(q.vt) })), label, merge ?? null);
  const set = (patch: VOff, label: string, merge?: string) => { if (part) write((vt) => setOff(vt, key, part, patch), label, merge); };
  const num = (k: "x" | "y") => <input type="number" className={"num ced-num ced-v-" + k} step={1} value={Math.round((o[k] ?? 0) * 10) / 10} onChange={(e) => set({ [k]: +e.target.value || 0 }, "Move in view", "voff:" + part + key + k)} />;
  const order = partOrder(sc, id), layer = (front: boolean) => { if (!part) return; const next = moveInOrder(order, [part], front ? null : order.find((q) => q !== part) ?? null); if (next.join() !== order.join()) S().setScene(setPartOrder(S().doc.scene, id, next), front ? "To front (this view)" : "To back (this view)"); };
  const PV = makers?.partViews;
  return <>
    <div className="ced-card ced-vcard"><h4><GuideButton id="ced-views" />Body view <span className="ced-h-note">{viewName(key)}</span></h4>
      <TurnGrid view={rig.view} pitch={rig.pitch ?? 0} owned={setKeys(rig.vt)} snap className="ced-vgrid" dotClass="ced-vdot" onSet={(v, p) => test(v, p)} />
      <div className="ced-btns"><button className="ced-v-mirror" disabled={mk === key} title="This view's settings onto its mirror view (left <-> right), every part" onClick={() => { write((vt) => mirrorView(vt, key), "Mirror view"); S().say(`${viewName(key)} copied mirrored to ${viewName(mk)}`); }}>⇋ Mirror to {TURN_NAME[mirrorTurn(t)]}</button>
        <button className="ced-v-copy" title="This view's settings onto the two views next to it (same row), every part" onClick={() => { write((vt) => copyToNeighbours(vt, key), "Copy to neighbours"); S().say(`${viewName(key)} copied to the views next to it`); }}>→ Copy to neighbours</button></div>
      <p className="ced-p">Yellow = this view · blue = has its own settings · grey = blends from its neighbours. The left side uses the right side mirrored until you set it.</p>
      {embedded ? null : <label className="ced-check"><input type="checkbox" className="ced-ghost-base" checked={ghost} onChange={(e) => setGhost(e.target.checked)} /> Front view as a dashed outline</label>}</div>
    {part && eff ? <div className="ced-card ced-vpart"><h4>{sc.nodes[part]?.name} <span className="ced-h-note">in {viewName(key)}</span></h4>
      <div className="ced-row"><span>Move</span><span className="ced-nums">x {num("x")} y {num("y")}</span></div>
      <label className="ced-row"><span>Scale</span><span className="ced-sv"><input type="range" className="ced-v-s" min={0.3} max={2} step={0.01} value={o.s ?? 1} onChange={(e) => set({ s: +e.target.value }, "Scale in view", "voff:" + part + key + "s")} /><em>{Math.round((o.s ?? 1) * 100)}%</em></span></label>
      <label className="ced-row"><span>Turn</span><span className="ced-sv"><input type="range" className="ced-v-r" min={-180} max={180} step={1} value={o.r ?? 0} onChange={(e) => set({ r: +e.target.value }, "Turn in view", "voff:" + part + key + "r")} /><em>{Math.round(o.r ?? 0)}°</em></span></label>
      <div className="ced-btns"><button className={"ced-v-hide" + (eff.h > 0.5 ? " on" : "")} onClick={() => set({ h: eff.h > 0.5 ? 0 : 1 }, eff.h > 0.5 ? "Show in view" : "Hide in view")}>{eff.h > 0.5 ? "👁 Show here" : "👁 Hide here"}</button><button className="ced-v-reset" disabled={!rig.vt?.[key]?.[part]} onClick={() => write((vt) => resetOff(vt, key, part), "Reset view")}>↺ Reset this view</button></div>
      {!rig.vt?.[key]?.[part] && (eff.x || eff.y || eff.s !== 1 || eff.r) ? <p className="ced-p">Now blended from the views next to it - move it to give it its own setting here.</p> : null}</div>
      : <div className="ced-card"><h4><GuideButton id="ced-views" />Part</h4><p className="ced-p">Click a part on the stage (or its slot on top). Drag it to move it in this view; its scale, turn and hide are here.</p></div>}
    {<div className="ced-card ced-vdraw"><h4><GuideButton id="ced-views" />Drawing in this view</h4>{part && PV ? <PV id={id} rig={rig} part={part} onView={(v) => test(v, rig.pitch ?? 0)} /> : <p className="ced-p">Pick a part for its own drawing per view (a profile nose, a hand seen from the side...).</p>}
      {embedded ? null : <div className="ced-btns"><button className="ced-studio" title="Draw this character's views on the canvas: the strip of views on top, the other parts faint (closes the editor, keeps your work)" onClick={() => { const f = makers?.studio; done(); f?.(id); }}>🎨 Views studio…</button></div>}</div>}
    {part ? <div className="ced-card"><h4><GuideButton id="ced-views" />Layer in this view <span className="ced-h-note">{VIEW_NAMES[nearestSlot(viewSide(rig.view).a)]}</span></h4><div className="ced-btns"><button className="ced-v-front" onClick={() => layer(true)}>▲ To front</button><button className="ced-v-back" onClick={() => layer(false)}>▼ To back</button></div></div> : null}
  </>;
}
function BendPanel({ id, rig }: { id: Id; rig: Rig }) {
  const sc = useApp((s) => s.doc.scene), sel = useCharEditor((q) => q.sel), joint = useCharEditor((q) => q.joint), [mesh, setMesh] = useState(meshView.on);
  const n = sel ? sc.nodes[sel] : null, p = sel ? rig.parts.find((q) => q.node === sel) : undefined, name = (b: string) => rig.bones.find((q) => q.id === b)?.name ?? b;
  if (!sel || !n || n.parent !== id) return <div className="ced-card"><h4><GuideButton id="ced-bend" />Bend &amp; mesh</h4><p className="ced-p">Pick a part at the top: ✓ = it bends with its joints, rigid = it moves with one bone.</p></div>;
  if (!p) return <div className="ced-card"><h4>{n.name}</h4><p className="ced-p">Not attached yet: attach it in step ③ first.</p></div>;
  const set = (patch: Partial<Skin>, label: string, key?: string) => S().setScene(setPartBend(S().doc.scene, id, sel, patch), label, key ?? null);
  const turn = (on: boolean) => { if (on === !!p.skin) return; S().setScene(setPartSkin(S().doc.scene, id, sel, on, 0.5, on ? limbPair(rig, p.bone) ?? skinNeighbours(rig, p.bone) : undefined), on ? "Bend with joints" : "Rigid part"); };
  const head = <div className="ced-card ced-bend-part" data-part={sel}><h4>{n.name} <span className="ced-h-note">{p.skin ? [...new Set([p.bone, ...p.skin.bones])].map(name).join(" ● ") : name(p.bone)}</span></h4>
    <div className="ced-row"><span>Joints</span><span className="ced-seg"><button className={"ced-bends" + (p.skin ? " on" : "")} onClick={() => turn(true)}>Bends</button><button className={"ced-rigid" + (!p.skin ? " on" : "")} onClick={() => turn(false)}>Rigid</button></span></div></div>;
  if (!p.skin) return <>{head}<div className="ced-card"><p className="ced-p">Rigid: it moves with {name(p.bone)} only. Bends = it bends over its joints (an arm, a leg, a tail: drawn as one shape).</p></div></>;
  const ids = [...new Set([p.bone, ...p.skin.bones])], order = chainOf(rig.bones, ids), o = bendOpts(p.skin);
  if (!order) return <>{head}<div className="ced-card"><h4><GuideButton id="ced-bend" />Bend</h4><p className="ced-p">Its bones are not one chain (e.g. a body over the spine and both arms): it bends the simple way.</p>
    <label className="ced-row"><span>Smoothness</span><span className="ced-sv"><input type="range" className="ced-soft" min={0} max={1} step={0.05} value={p.skin.soft} onChange={(e) => set({ soft: +e.target.value }, "Bend smoothness", "soft:" + sel)} /><em>{p.skin.soft.toFixed(2)}</em></span></label></div></>;
  const jl = order.slice(1), cur = jl.includes(joint ?? "") ? joint! : jl[0], up = order[order.indexOf(cur) - 1], z = o.zones[cur];
  const zoneSet = (k: "a" | "b", v: number) => set({ shape: "custom", zones: { ...o.zones, [cur]: { ...z, [k]: v } } }, "Bend zone", "bendzone:" + sel + cur + k);
  const meshSet = (k: keyof BendMesh, v: number) => set({ mesh: { ...o.mesh, [k]: v } }, "Mesh points", "mesh:" + sel + k);
  const copyAll = () => {
    let s1 = S().doc.scene; const r1 = rigOf(s1.nodes[id])!, fr = jl.map((q) => o.zones[q]); let k = 0;
    for (const q of r1.parts) { if (q.node === sel || !q.skin) continue; const oo = chainOf(r1.bones, [...new Set([q.bone, ...q.skin.bones])]); if (!oo) continue; k++;
      s1 = setPartBend(s1, id, q.node, { shape: o.shape, smooth: o.smooth, keep: o.keep, mesh: o.mesh, zones: Object.fromEntries(oo.slice(1).map((b, i) => [b, { ...(fr[i] ?? fr[fr.length - 1]) }])) }); }
    S().setScene(s1, "Bend settings to every bending part"); S().say(k ? `The bend settings of ${n.name} copied to ${k} more bending part${k > 1 ? "s" : ""}` : "No other part bends yet");
  };
  return <>{head}
    <div className="ced-card"><h4><GuideButton id="ced-bend" />Bend shape</h4><div className="ced-shapes">{(["elbow", "round", "rubber"] as BendShape[]).map((k) => <button key={k} data-shape={k} className={"ced-shape" + (o.shape === k ? " on" : "")} title={k === "elbow" ? "A short, tight bend (a real elbow / knee)" : k === "round" ? "A round bend, a bit of the bones on both sides" : "The whole limb curves like a rubber hose"} onClick={() => set(presetPatch(k, ids), "Bend shape: " + BEND_PRESETS[k].label)}><svg width="62" height="42" viewBox="0 0 70 46"><path d={SHAPE_ICON[k][0]} fill="none" stroke="#e0574f" strokeWidth="9" strokeLinecap="round" strokeLinejoin={SHAPE_ICON[k][1] as "round" | "miter"} /></svg><b>{BEND_PRESETS[k].label}</b></button>)}</div>{o.shape === "custom" ? <p className="ced-p">Your own settings (the zone / smoothness were changed).</p> : null}</div>
    <div className="ced-card"><h4><GuideButton id="ced-bend" />Bend zone <span className="ced-h-note">{name(up)} ● {name(cur)}</span></h4>
      {jl.length > 1 ? <div className="ced-chips">{jl.map((q) => <button key={q} data-j={q} className={"ced-joint" + (q === cur ? " on" : "")} onClick={() => useCharEditor.setState({ joint: q })}>{name(order[order.indexOf(q) - 1])} ● {name(q)}</button>)}</div> : null}
      <label className="ced-row"><span>Above joint</span><span className="ced-sv"><input type="range" className="ced-zone-a" min={2} max={95} step={1} value={Math.round(z.a * 100)} onChange={(e) => zoneSet("a", +e.target.value / 100)} /><em>{Math.round(z.a * 100)}%</em></span></label>
      <label className="ced-row"><span>Below joint</span><span className="ced-sv"><input type="range" className="ced-zone-b" min={2} max={95} step={1} value={Math.round(z.b * 100)} onChange={(e) => zoneSet("b", +e.target.value / 100)} /><em>{Math.round(z.b * 100)}%</em></span></label>
      <label className="ced-row" title="How round the curve is (0 = a tight corner, 1 = a wide round curve)"><span>Smoothness</span><span className="ced-sv"><input type="range" className="ced-smooth ced-soft" min={0} max={1} step={0.05} value={o.smooth} onChange={(e) => set({ shape: "custom", smooth: +e.target.value }, "Bend smoothness", "smooth:" + sel)} /><em>{o.smooth.toFixed(2)}</em></span></label>
      <label className="ced-row" title="100 % = the part keeps its width all through the bend; lower = the inside of a sharp bend squashes instead of folding over"><span>Keep thickness</span><span className="ced-sv"><input type="range" className="ced-keep" min={0} max={100} step={1} value={Math.round(o.keep * 100)} onChange={(e) => set({ keep: +e.target.value / 100 }, "Keep thickness", "keep:" + sel)} /><em>{Math.round(o.keep * 100)}%</em></span></label></div>
    <div className="ced-card"><h4><GuideButton id="ced-bend" />Mesh points</h4>
      <label className="ced-row" title="Rows of mesh points in each bend zone (more = a smoother curve)"><span>In the bend</span><span className="ced-sv"><input type="range" className="ced-mesh-bend" min={2} max={16} step={1} value={o.mesh.bend} onChange={(e) => meshSet("bend", +e.target.value)} /><em>{o.mesh.bend}</em></span></label>
      <label className="ced-row" title="Rows outside the bend zones (they stay rigid: few are enough)"><span>Elsewhere</span><span className="ced-sv"><input type="range" className="ced-mesh-rest" min={1} max={8} step={1} value={o.mesh.rest} onChange={(e) => meshSet("rest", +e.target.value)} /><em>{o.mesh.rest}</em></span></label>
      <label className="ced-row" title="Columns across the part"><span>Across</span><span className="ced-sv"><input type="range" className="ced-mesh-across" min={1} max={12} step={1} value={o.mesh.across} onChange={(e) => meshSet("across", +e.target.value)} /><em>{o.mesh.across}</em></span></label>
      <label className="ced-check"><input type="checkbox" className="ced-mesh-canvas" checked={mesh} onChange={(e) => { setMeshView(e.target.checked); setMesh(e.target.checked); }} /> Show the mesh on the canvas too</label>
      <div className="ced-btns"><button className="ced-mesh-copy" onClick={copyAll}>Copy to every bending part</button></div></div>
  </>;
}
// layer order of the parts for the current view (back at the top); pointer drag, Ctrl+click several
function OrderPanel({ id, rig }: { id: Id; rig: Rig }) {
  const sc = useApp((s) => s.doc.scene), order = partOrder(sc, id), [pick, setPick] = useState<Id[]>([]), [over, setOver] = useState<Id | "end" | null>(null);
  const write = (ids: Id[], all = false) => S().setScene(setPartOrder(S().doc.scene, id, ids, all), all ? "Layer order: all views" : "Layer order");
  const down = (e: React.PointerEvent, q: Id) => {
    if (e.button !== 0) return; const y0 = e.clientY, multi = e.ctrlKey || e.metaKey, mv = pick.includes(q) && !multi ? pick : [q]; let moved = false, tgt: Id | "end" | null = null;
    const at = (ev: PointerEvent): Id | "end" | null => { const el = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest("[data-order]") as HTMLElement | null; return el ? (el.dataset.order as Id | "end") : null; };
    const move = (ev: PointerEvent) => { if (Math.abs(ev.clientY - y0) > 4) moved = true; if (moved) { tgt = at(ev); setOver(tgt); } };
    const up = () => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); setOver(null);
      if (!moved) { if (multi) setPick(pick.includes(q) ? pick.filter((x) => x !== q) : [...pick, q]); else { setPick([q]); useCharEditor.setState({ sel: q, sels: [q] }); } return; }
      if (!tgt || mv.includes(tgt as Id)) return; const next = moveInOrder(partOrder(S().doc.scene, id), mv, tgt === "end" ? null : tgt); if (next.join() !== order.join()) write(next);
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  return <div className="ced-card"><h4><GuideButton id="ced-order" />Layer order <span className="ced-h-note">{VIEW_NAMES[nearestSlot(viewSide(rig.view).a)]} view</span></h4>
    <div className="ced-order">{order.map((q) => <div key={q} data-order={q} className={"ced-order-row" + (pick.includes(q) ? " on" : "") + (over === q ? " over" : "")} onPointerDown={(e) => down(e, q)}>≡ {sc.nodes[q]?.name}</div>)}
      <div data-order="end" className={"ced-order-end" + (over === "end" ? " over" : "")}>(drop here = in front)</div></div>
    <p className="ced-p">Top = at the back. Drag a row onto another to put it behind that one; Ctrl+click several to move them together.</p>
    <div className="ced-btns"><button className="ced-order-all" onClick={() => write(order, true)}>Copy to all views</button></div>
  </div>;
}
