// Character views studio (owner 2026-12-02: "Add character view"): a workspace on the canvas to draw every view of a character. The strip
// on top shows the character in each view (click = go to that view, with how many parts are drawn there); the character's other parts
// show faint, the neighbouring views as coloured outlines (onion skin of the turn); per part: start from the nearest view (same points =
// it morphs pose to pose when turning), draw it new (pen / brush strokes go into the part, only in this view), hide it here, back to the
// in-between; a morph check slider turns toward the neighbours. Edits with Edit points / Liquify / Free transform stay in the view.
// Export: the view sheet as SVG.
import { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { useApp } from "./store";
import type { Id, Scene, SceneNode } from "../core/types";
import { SLOTS, VIEW_NAMES, nearestSlot, normView, rigOf, setRig, viewSide, type Slot } from "../core/rig";
import { adoptStrokes, clearIn, clipOf, ensureViews, hideIn, refNode, setClip, morphsBetween, partState, partsOf, shapesOf, startFromNearest, viewProgress, viewRefsOf, type PartState } from "../core/charViews";
import { subtree } from "../core/doc";
import { geomBox, worldAff } from "../core/geom";
import { geomToPaths, toD } from "../core/paths";
import { sceneToSVG } from "../gen/svgExport";
import { saveBinary } from "../platform";
import { BrushPanel } from "./brushTool";
import { LiquifyPanel } from "./liquifyTool";
import { VffdPanel } from "./viewFfd";
import { onlyChar, useCreate } from "./createState";

type St = { on: boolean; char: Id | null; part: Id | null; fade: number; onion: boolean };
export const useStudio = create<St & { set: (p: Partial<St>) => void }>((set) => ({ on: false, char: null, part: null, fade: 0.3, onion: true, set: (p) => { set(p); setTimeout(() => (window as unknown as { __t2redraw?: () => void }).__t2redraw?.(), 0); } }));
const S = () => useApp.getState();
const slotOf = (s: Scene, charId: Id): Slot => { const r = rigOf(s.nodes[charId]); return nearestSlot(viewSide(r?.view ?? 0).a); };

// ---- open / close ----
let known = new Set<Id>(), unsub: (() => void) | null = null;
export function openStudio(charId: Id) {
  const s0 = S().doc.scene, r = rigOf(s0.nodes[charId]); if (!r) return;
  const sl = slotOf(s0, charId);
  let s = ensureViews(s0, charId); s = setRig(s, charId, (q) => ({ ...q, view: sl, stage: q.stage ? { ...q.stage, face: false } : q.stage }));
  S().setScene(s, "Character views: " + VIEW_NAMES[sl]);
  known = new Set(Object.keys(S().doc.scene.nodes));
  useStudio.getState().set({ on: true, char: charId, part: null });
  S().select([charId]); S().setTool("direct");
  const check = () => setTimeout(adopt, 40);
  window.addEventListener("pointerup", check); window.addEventListener("keyup", check);
  const u2 = useApp.subscribe((a, b) => { if (a.mode !== b.mode) closeStudio(); });      // leaving Character mode closes it
  unsub = () => { window.removeEventListener("pointerup", check); window.removeEventListener("keyup", check); u2(); };
  S().say(`Character views: ${VIEW_NAMES[sl]} view. Pick a part, then edit it (Edit points / Liquify) or draw it new (Pen / Brush). The strip on top switches views.`);
}
export function closeStudio() { unsub?.(); unsub = null; if (S().tool === "viewffd") S().setTool("direct"); useStudio.getState().set({ on: false, char: null, part: null }); S().say("Character views closed - the views are saved in the character"); }
// strokes drawn while the studio is open go into the chosen part (or a new part on the nearest bone), drawn only in this view
function adopt() {
  const st = useStudio.getState(); if (!st.on || !st.char) return;
  const s = S().doc.scene; if (!s.nodes[st.char]) { closeStudio(); return; }
  const fresh = s.root.filter((id) => !known.has(id) && s.nodes[id]?.kind === "shape");
  if (fresh.length) {
    const sl = slotOf(s, st.char), r = adoptStrokes(s, st.char, st.part, fresh, sl);
    S().setScene(r.scene, `Drawing into ${r.part ? r.scene.nodes[r.part]?.name : "the character"} (${VIEW_NAMES[sl]})`);
    if (r.part !== st.part) useStudio.getState().set({ part: r.part });
    S().select(fresh.filter((id) => S().doc.scene.nodes[id])); S().say(`${fresh.length} stroke${fresh.length > 1 ? "s" : ""} added to ${r.part ? S().doc.scene.nodes[r.part]?.name : "the character"} - only in the ${VIEW_NAMES[sl]} view`);
  }
  known = new Set(Object.keys(S().doc.scene.nodes));
}

// ---- display: the other parts faint, everything that is not the character fainter ----
const FADE = new WeakMap<object, Map<number, SceneNode>>();
export const faded = (n: SceneNode, k: number): SceneNode => { let m = FADE.get(n); if (!m) FADE.set(n, (m = new Map())); let f = m.get(k); if (!f) m.set(k, (f = { ...n, opacity: n.opacity * k })); return f; };
let refMemo: { sc: Scene | null; out: Scene; bg: string | null; part: Id | null; fade: number } = { sc: null, out: null as unknown as Scene, bg: null, part: null, fade: 0 };
export function studioDisplay(sc: Scene): Scene {
  const st = useStudio.getState(); if (!st.on || !st.char || !sc.nodes[st.char]) return sc;
  if (useCreate.getState().views) {      // K3: inside the Character Editor - only the character (+ this view's reference picture behind it)
    if (refMemo.sc === sc && refMemo.bg === useCreate.getState().bg && refMemo.part === st.part && refMemo.fade === st.fade) return refMemo.out;
    const r = viewRefsOf(sc, st.char)[slotOf(sc, st.char)], base = onlyChar(sc, st.char, r && sc.textures?.[r.tex] ? refNode(r) : null), nodes = { ...base.nodes };
    if (st.part) for (const p of partsOf(sc, st.char)) if (p !== st.part) nodes[p] = faded(sc.nodes[p], st.fade);
    const out = { ...base, nodes }; refMemo = { sc, out, bg: useCreate.getState().bg, part: st.part, fade: st.fade }; return out;
  }
  const nodes = { ...sc.nodes };
  for (const id of sc.root) if (id !== st.char) nodes[id] = faded(sc.nodes[id], 0.15);
  if (st.part) for (const p of partsOf(sc, st.char)) if (p !== st.part) nodes[p] = faded(sc.nodes[p], st.fade);
  return { ...sc, nodes };
}
// ---- overlay: the neighbouring views as outlines (orange = the view before, green = the view after), the chosen part's outline ----
let onionCache: { sc: Scene | null; slot: number; out: { col: string; sc: Scene }[] } = { sc: null, slot: -1, out: [] };
export function studioOverlay(x: CanvasRenderingContext2D, px: number, sc: Scene) {
  const st = useStudio.getState(); if (!st.on || !st.char || !sc.nodes[st.char]) return;
  const sl = slotOf(sc, st.char), i = SLOTS.indexOf(sl);
  if (onionCache.sc !== sc || onionCache.slot !== sl) {
    const nb: { col: string; sc: Scene }[] = [];
    if (st.onion) { if (i > 0) nb.push({ col: "rgba(255,154,60,0.85)", sc: setRig(sc, st.char, (r) => ({ ...r, view: SLOTS[i - 1] })) }); if (i < SLOTS.length - 1) nb.push({ col: "rgba(60,209,122,0.85)", sc: setRig(sc, st.char, (r) => ({ ...r, view: SLOTS[i + 1] })) }); }
    onionCache = { sc, slot: sl, out: nb };
  }
  const draw = (s: Scene, col: string, w: number) => {
    const ids = st.part ? subtree(s, st.part, []) : subtree(s, st.char!, []);
    for (const id of ids) { const n = s.nodes[id]; if (!n || n.kind !== "shape" || !n.visible) continue; const d = toD(geomToPaths(n.geom)); if (!d) continue;
      const m = worldAff(s, n), k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1; x.save(); x.transform(m[0], m[1], m[2], m[3], m[4], m[5]); x.lineWidth = (w * px) / k; x.strokeStyle = col; x.stroke(new Path2D(d)); x.restore(); }
  };
  x.save(); x.setLineDash([6 * px, 4 * px]); for (const o of onionCache.out) draw(o.sc, o.col, 1.4); x.restore();
  if (st.part) draw(sc, "rgba(77,163,255,0.9)", 1.2);
}

// ---- SVG of the character in a view (the strip, the sheet) ----
export function charSVG(s: Scene, charId: Id, slot: Slot, pad = 12): { svg: string; inner: string; w: number; h: number } {
  const at = setRig(s, charId, (r) => ({ ...r, view: slot })), only: Scene = { ...at, root: [charId] };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const id of subtree(at, charId, [])) { const n = at.nodes[id]; if (!n || n.kind !== "shape" || !n.visible) continue; const b = geomBox(n.geom), W = worldAff(at, n, false), sw = (n.stroke?.width ?? 0) / 2;
    for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const px = W[0] * x + W[2] * y + W[4], py = W[1] * x + W[3] * y + W[5]; x0 = Math.min(x0, px - sw); y0 = Math.min(y0, py - sw); x1 = Math.max(x1, px + sw); y1 = Math.max(y1, py + sw); } }
  if (!(x1 > x0)) { x0 = 0; y0 = 0; x1 = 10; y1 = 10; }
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  const full = sceneToSVG(only, { hidden: false }).svg, inner = full.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/<!--[\s\S]*?-->/g, "");
  const w = x1 - x0, h = y1 - y0;
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${w} ${h}" width="${Math.round(w)}" height="${Math.round(h)}">${inner}</svg>`, inner: `<g transform="translate(${-x0} ${-y0})">${inner}</g>`, w, h };
}
export function viewSheetSVG(s: Scene, charId: Id): string {
  const cells = SLOTS.map((q) => ({ q, ...charSVG(s, charId, q, 24) })), H = Math.max(...cells.map((c) => c.h)) + 40;
  let x = 0; const body = cells.map((c) => { const g = `<g transform="translate(${x} ${H - 40 - c.h})">${c.inner}</g><text x="${x + c.w / 2}" y="${H - 12}" font-family="sans-serif" font-size="18" text-anchor="middle" fill="#555">${VIEW_NAMES[c.q]}</text>`; x += c.w + 30; return g; }).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(x)}" height="${Math.round(H)}" viewBox="0 0 ${x} ${H}">\n<rect width="100%" height="100%" fill="#ffffff"/>\n${body}\n</svg>\n`;
}

// ---- the bar ----
const STATE_ICON: Record<PartState, string> = { drawn: "✓", inherited: "~", hidden: "∅", mixed: "±", none: "" };
const STATE_TIP: Record<PartState, string> = { drawn: "drawn in this view", inherited: "not drawn here: the in-between of its neighbours", hidden: "hidden in this view", mixed: "some shapes drawn here", none: "" };
export function StudioBar({ embedded = false }: { embedded?: boolean } = {}) {
  const inEditor = useCreate((q) => q.views), st = useStudio(), sc = useApp((s) => s.doc.scene), tool = useApp((s) => s.tool), selection = useApp((s) => s.selection), [clipMode, setClipMode] = useState<"in" | "out">("out"), [morph, setMorph] = useState(0), [base, setBase] = useState<Scene | null>(null), baseRef = useRef<Scene | null>(null);
  const ch = st.char ? sc.nodes[st.char] : undefined, r = rigOf(ch);
  useEffect(() => { if (st.on && !r) closeStudio(); }, [st.on, r]);
  const thumbs = useMemo(() => (ch && r ? SLOTS.map((q) => { try { return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(charSVG(sc, ch.id, q).svg); } catch { return ""; } }) : []), [sc, ch?.id]);      // eslint-disable-line react-hooks/exhaustive-deps
  if (!st.on || !ch || !r || inEditor !== embedded) return null;      // K3: in the Character Editor the bar is inside it (not above the app's canvas)
  const sl = slotOf(base ?? sc, ch.id), i = SLOTS.indexOf(sl), prog = viewProgress(sc, ch.id), parts = partsOf(sc, ch.id), target = st.part ? [st.part] : parts;      // during the morph check: the view it started from
  const prev = i > 0 ? SLOTS[i - 1] : null, next = i < SLOTS.length - 1 ? SLOTS[i + 1] : null;
  const go = (q: Slot) => { S().setScene(setRig(S().doc.scene, ch.id, (x) => ({ ...x, view: q })), "View " + VIEW_NAMES[q]); S().say(`${VIEW_NAMES[q]} view: ${prog[q].drawn} of ${prog[q].total} parts drawn`); };
  const pick = (p: Id | null) => { st.set({ part: p }); if (p) { const ids = shapesOf(S().doc.scene, p).map((n) => n.id); S().select(S().tool === "viewffd" ? [] : ids.length ? ids : [p]); S().say(`${S().doc.scene.nodes[p]?.name}: edit it (Edit points / Liquify), or "Draw it new" and use the Pen / Brush`); } else { S().select([ch.id]); S().say("All parts: new strokes become a new part on the nearest bone"); } };
  const act = (f: (s: Scene) => Scene, label: string, msg: string) => { S().setScene(f(S().doc.scene), label); S().say(msg); };
  const who = st.part ? sc.nodes[st.part]?.name : "every part";
  // ✂ clip: the picked part, or only the shapes of it selected on the canvas (an eye cut by the head...)
  const partShapes = st.part ? shapesOf(sc, st.part).map((n) => n.id) : [], selIn = selection.filter((id) => partShapes.includes(id));
  const clipIds = st.part ? (selIn.length && selIn.length < partShapes.length ? selIn : [st.part]) : [], clipNow = clipIds.length ? clipOf(sc, ch.id, clipIds[0], sl) : null;
  const clipBy = st.part ? [...parts.filter((p) => p !== st.part).map((p) => ({ id: p, name: sc.nodes[p]?.name ?? p })), ...partShapes.filter((q) => !clipIds.includes(q)).map((q) => ({ id: q, name: `${sc.nodes[st.part!]?.name} › ${sc.nodes[q]?.name ?? q}` }))] : [];
  const clipWho = clipIds.length === 1 ? sc.nodes[clipIds[0]]?.name : `${clipIds.length} shapes`;
  const clipped = (p: Id) => [p, ...shapesOf(sc, p).map((n) => n.id)].some((q) => !!clipOf(sc, ch.id, q, sl));
  const doClip = (by: Id | null, out: boolean, slots: readonly Slot[]) => act((s) => setClip(s, ch.id, clipIds, slots, by, out), by ? "Clip in view" : "Remove clip", by ? `${clipWho}: shown only ${out ? "outside" : "inside"} ${sc.nodes[by]?.name} - ${slots.length > 1 ? "in every view" : "in the " + VIEW_NAMES[sl] + " view"}` : `${clipWho}: not clipped ${slots.length > 1 ? "in any view" : "in the " + VIEW_NAMES[sl] + " view"}`);
  const morphTo = (u: number) => {      // turn toward the neighbour views (preview only: let go = back)
    const b = baseRef.current ?? S().doc.scene; if (!baseRef.current) { baseRef.current = b; setBase(b); } setMorph(u);
    const to = u < 0 ? prev : next; if (to === null) return; S().preview(setRig(b, ch.id, (x) => ({ ...x, view: normView(sl + (to - sl) * Math.abs(u)) })));
  };
  const morphEnd = () => { if (baseRef.current) S().preview(baseRef.current); baseRef.current = null; setBase(null); setMorph(0); };
  const sheet = async () => { const svg = viewSheetSVG(S().doc.scene, ch.id), nm = await saveBinary((ch.name || "character").replace(/[^\w\- ]+/g, "") + " views.svg", new Blob([svg], { type: "image/svg+xml" }), { name: "SVG image", extensions: ["svg"] }); S().say(nm ? "View sheet saved: " + nm : "View sheet not saved"); };
  const T = (id: string, label: string, tip: string) => <button className={"mini studio-tool" + (tool === id ? " on" : "")} data-tool={id} title={tip} onClick={() => { if (id === "viewffd") S().select([]); else if (tool === "viewffd" && st.part) S().select(shapesOf(S().doc.scene, st.part).map((n) => n.id)); S().setTool(id); S().say(label + ": " + tip); }}>{label}</button>;
  const badge = (p: Id, other: Slot | null) => { if (other === null) return null; const k = morphsBetween(sc, p, sl, other); return k === "same" ? null : <span className={"studio-mb " + k} title={k === "morph" ? `morphs to ${VIEW_NAMES[other]} (same points)` : `swaps half way to ${VIEW_NAMES[other]} (different points: start this view from that one to morph)`}>{k === "morph" ? "⇄" : "⇥"}</span>; };
  return <div className="studio-bar" data-slot={sl}>
    <div className="studio-row">
      <b className="studio-title">✏ Character views · {ch.name}</b>
      <div className="studio-strip">{SLOTS.map((q, k) => <button key={q} data-slot={q} className={"studio-view" + (q === sl ? " on" : "")} title={`${VIEW_NAMES[q]}: ${prog[q].drawn} of ${prog[q].total} parts drawn - click to draw this view`} onClick={() => go(q)}>
        {thumbs[k] ? <img src={thumbs[k]} alt="" /> : null}<span>{VIEW_NAMES[q]}</span><em className={prog[q].drawn === prog[q].total ? "done" : ""}>{prog[q].drawn}/{prog[q].total}</em></button>)}</div>
      <div className="studio-side">
        <button className="mini studio-sheet" onClick={sheet} title="All views side by side in one SVG (model sheet)">⤓ View sheet (SVG)</button>
        {embedded ? null : <button className="mini on studio-done" onClick={closeStudio}>✓ Done</button>}
      </div>
    </div>
    <div className="studio-row">
      <span className="dim">Part:</span>
      <div className="studio-parts">
        <button className={"mini studio-part" + (!st.part ? " on" : "")} data-part="" onClick={() => pick(null)} title="Every part (new strokes: a new part on the nearest bone)">All</button>
        {parts.map((p) => { const ps = partState(sc, p, sl); return <button key={p} data-part={p} data-state={ps} className={"mini studio-part " + ps + (st.part === p ? " on" : "")} title={`${sc.nodes[p]?.name}: ${STATE_TIP[ps]}${clipped(p) ? " · clipped in this view" : ""}`} onClick={() => pick(p)}>{sc.nodes[p]?.name} <b>{STATE_ICON[ps]}</b>{badge(p, prev)}{badge(p, next)}{clipped(p) ? <span className="studio-clipb">✂</span> : null}</button>; })}
      </div>
    </div>
    <div className="studio-row">
      <button className="mini studio-start" disabled={prev === null && next === null} onClick={() => act((s) => startFromNearest(s, target, sl), "Start view from nearest", `${who}: started from the nearest drawn view (same points - it morphs when turning). Now edit its points / liquify it.`)} title="Copy the nearest drawn view's drawing into this view: the same points, so turning between them MORPHS (pose to pose)">⇄ Start from nearest view</button>
      <button className="mini studio-new" onClick={() => { act((s) => hideIn(s, target, sl), "Draw view new", `${who}: hidden in this view - draw it with the Pen / Brush (the strokes go into ${st.part ? "it" : "a new part"}, only in this view)`); S().setTool("pen"); }} title="Hide the present drawing in this view and draw it again with the Pen / Brush">✎ Draw it new</button>
      <button className="mini studio-hide" onClick={() => act((s) => hideIn(s, target, sl), "Hide in view", `${who}: hidden in the ${VIEW_NAMES[sl]} view`)} title="Not seen in this view (the far eye from the side...)">∅ Hide here</button>
      <button className="mini studio-clear" onClick={() => act((s) => clearIn(s, target, sl), "Clear view", `${who}: back to the in-between of its neighbours`)} title="Remove this view's own drawing: it shows the in-between of the neighbouring views again">↺ In-between</button>
      <span className="studio-sep" />
      {T("direct", "Edit points", "drag anchors / handles (D)")}{T("liquify", "Liquify", "push / twirl / bloat the selected part")}{T("xform", "Transform", "scale / rotate / warp the selected part")}{T("viewffd", "✥ Reshape", "an FFD lattice over the part in this view: drag points, FFD shape presets")}{T("curve", "Curvature", "draw / reshape like Illustrator's Curvature tool: drag a point = move it, drag an edge = a new point, double-click = corner / smooth")}{T("pen", "Pen", "draw new shapes (they go into the part)")}{T("paintbrush", "Brush", "paint strokes (they go into the part)")}{T("fitjoints", "Fit joints", "this view's joints to the art")}
      <span className="studio-sep" />
      <label className="prop chk studio-onion" title="The views before (orange) and after (green) as outlines"><input type="checkbox" checked={st.onion} onChange={(e) => { st.set({ onion: e.target.checked }); onionCache.sc = null; }} /><span>Neighbour views</span></label>
      <label className="studio-num" title="How faint the other parts are">Others <input type="range" className="studio-fade" min={0} max={1} step={0.05} value={st.fade} onChange={(e) => st.set({ fade: +e.target.value })} /></label>
      <label className="studio-num" title="Morph check: turn toward the view before (left) / after (right); let go = back">{prev !== null ? VIEW_NAMES[prev] : "-"} <input type="range" className="studio-morph" min={-1} max={1} step={0.02} value={morph} onChange={(e) => morphTo(+e.target.value)} onPointerUp={morphEnd} onBlur={morphEnd} /> {next !== null ? VIEW_NAMES[next] : "-"}</label>
    </div>
    {st.part ? <div className="studio-row studio-clip">
      <span className="dim" title="Cut the part (or the shapes of it selected on the canvas) by another part in this view: an arm cut where the body covers it, an eye kept inside the head">✂ Clip</span><b>{clipWho}</b>
      <select className="studio-clip-mode" value={clipNow ? (clipNow.out ? "out" : "in") : clipMode} onChange={(e) => { const m = e.target.value as "in" | "out"; setClipMode(m); if (clipNow) doClip(clipNow.by, m === "out", [sl]); }} title="Inside = only where the other part is; Outside = cut away where it covers it">
        <option value="in">only inside</option><option value="out">only outside</option></select>
      <select className="studio-clip-by" value={clipNow?.by ?? ""} onChange={(e) => doClip(e.target.value || null, clipNow ? !!clipNow.out : clipMode === "out", [sl])} title={`Clip it by this part in the ${VIEW_NAMES[sl]} view`}>
        <option value="">— not clipped —</option>{clipBy.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select>
      <span className="dim">in the {VIEW_NAMES[sl]} view</span>
      <button className="mini studio-clip-all" disabled={!clipNow} onClick={() => clipNow && doClip(clipNow.by, !!clipNow.out, SLOTS)} title="The same clip in every view">Use in all views</button>
      <button className="mini studio-clip-none" disabled={!SLOTS.some((q) => clipIds.some((id) => clipOf(sc, ch.id, id, q)))} onClick={() => doClip(null, false, SLOTS)} title="Remove its clip from every view">✕ All views</button>
    </div> : null}
    {tool === "paintbrush" ? <div className="studio-row studio-opts"><BrushPanel /></div> : tool === "liquify" ? <div className="studio-row studio-opts"><LiquifyPanel /></div> : tool === "viewffd" ? <div className="studio-row studio-opts"><VffdPanel /></div> : null}
    <div className="studio-hint dim">{VIEW_NAMES[sl]} view · ✓ drawn here · ~ in-between · ∅ hidden · ⇄ morphs / ⇥ swaps with the neighbour view · ✂ clipped here · the left-side views are the mirror (Part box: own drawings for the left side)</div>
  </div>;
}
