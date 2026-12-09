// K3 (TOONER2_FEATURE_PLAN.md "K plan"): the Character Editor's 360 views step (optional - Next skips it): the View Studio runs INSIDE the
// editor on the real canvas (the strip of views, the parts, Curvature pen / Edit points / Liquify / Reshape FFD / Clip...). The side: the
// page colour, a reference picture per view (behind the character, kept with it), copy a view and paste it into another.
import { GuideButton } from "./guideView";
import { useEffect, useState } from "react";
import Viewport from "./Viewport";
import { useApp } from "./store";
import { fitFrame } from "./actions";
import { closeStudio, openStudio, StudioBar, useStudio } from "./viewStudio";
import { useCreate } from "./createState";
import { setCharMode, useCharMode } from "./charMode";
import { textureFromFile, withTexture } from "./textures";
import { copyView, partsOf, pasteView, setViewRef, shapesBox, shapesOf, viewRefsOf, type ViewCopy } from "../core/charViews";
import { nearestSlot, rigOf, setRig, SLOTS, viewSide, VIEW_NAMES, type Slot } from "../core/rig";
import type { Id } from "../core/types";

const S = () => useApp.getState();
const slotNow = (id: Id): Slot => nearestSlot(viewSide(rigOf(S().doc.scene.nodes[id])?.view ?? 0).a);
export const BG_CHOICES = ["#2f3542", "#ece6d8", "#ffffff", "#1d1d21"];
// the stage: the studio bar on top of the real canvas
export function ViewsStage({ id, prepare, part }: { id: Id; prepare?: (id: Id) => void; part?: Id | null }) {
  const bg = useCreate((q) => q.bg);
  useEffect(() => {
    const before = { tool: S().tool, cm: useCharMode.getState().mode };      // the studio's tools switch to Edit mode: put them back after
    prepare?.(id);      // nothing attached yet (an imported SVG): the skeleton fitted + the parts attached by their names, so the views turn with it
    useCreate.setState({ views: true, char: id }); openStudio(id); if (part && S().doc.scene.nodes[part]?.parent === id) useStudio.getState().set({ part });      // opened for one part (Edit mode 🧭 Its views…)
    const f = requestAnimationFrame(() => requestAnimationFrame(fitChar));
    return () => { cancelAnimationFrame(f); closeStudio(); useCreate.setState({ views: false, char: null }); S().setTool(before.tool); if (useCharMode.getState().mode !== before.cm) setCharMode(before.cm); const s0 = S().doc.scene; if (s0.nodes[id]) S().preview(setRig(s0, id, (r) => ({ ...r, view: 0, pitch: 0 }))); };      // the next steps start from the front
  }, [id]);
  const fitChar = () => { const s0 = S().doc.scene, b = shapesBox(s0, partsOf(s0, id).flatMap((p) => shapesOf(s0, p).map((n) => n.id))), el = document.querySelector(".cv-canvas .t2-viewport") as HTMLElement | null; if (!b || !el) { fitFrame(); return; } const z = Math.min((el.clientWidth - 80) / (b.x1 - b.x0), (el.clientHeight - 60) / (b.y1 - b.y0)); S().setView({ cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, zoom: Math.max(0.05, Math.min(4, z)) }); };
  return <div className="cv-stage" onPointerDown={(e) => e.stopPropagation()} onPointerMove={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
    <StudioBar embedded />
    <div className="cv-canvas" style={{ background: bg ?? "#2f3542" }}><button className="mini cv-fit" onClick={fitChar} title="The character fills the canvas">Fit</button><Viewport /></div>
  </div>;
}
let clip: ViewCopy | null = null;
// the side: page colour, reference picture (this view), copy / paste a view
export function ViewsSide({ id }: { id: Id }) {
  const sc = useApp((s) => s.doc.scene), bg = useCreate((q) => q.bg), part = useStudio((q) => q.part), [from, setFrom] = useState<Slot | "">(""), [, tick] = useState(0);
  const r = rigOf(sc.nodes[id]); if (!r) return null;
  const sl = nearestSlot(viewSide(r.view).a), ref = viewRefsOf(sc, id)[sl], targets = part ? [part] : partsOf(sc, id), who = part ? sc.nodes[part]?.name : "every part";
  const charBox = () => shapesBox(sc, partsOf(sc, id).flatMap((p) => shapesOf(sc, p).map((n) => n.id)));
  const upload = async (f?: File) => {
    if (!f) return; try { const t = await textureFromFile(f), b = charBox(), h = b ? (b.y1 - b.y0) * 1.05 : 600, w = (h * t.w) / t.h, cx = b ? (b.x0 + b.x1) / 2 : sc.frame.w / 2, cy = b ? (b.y0 + b.y1) / 2 : sc.frame.h / 2;
      S().setScene(setViewRef(withTexture(S().doc.scene, t), id, sl, { tex: t.id, x: cx - w / 2, y: cy - h / 2, w, h, op: 0.45 }), "Reference picture: " + VIEW_NAMES[sl]); S().say(`Reference picture behind the ${VIEW_NAMES[sl]} view (only while drawing views)`); } catch (e) { S().say("Could not read that picture: " + (e as Error).message); }
  };
  const setRef = (p: Partial<NonNullable<typeof ref>>, label: string) => { if (ref) S().setScene(setViewRef(S().doc.scene, id, sl, { ...ref, ...p }), label, "vref:" + id + sl + Object.keys(p).join()); };
  const scaleRef = (k: number) => { if (!ref) return; const cx = ref.x + ref.w / 2, cy = ref.y + ref.h / 2, w = ref.w * k, h = ref.h * k; setRef({ x: cx - w / 2, y: cy - h / 2, w, h }, "Reference size"); };
  const doCopy = (q: Slot) => { clip = copyView(S().doc.scene, targets, q, slotNow(id)); setFrom(q); tick((v) => v + 1); S().say(`Copied the ${VIEW_NAMES[q]} view of ${who} (${Object.keys(clip.shapes).length} shapes) - pick a view, then Paste into this view`); };
  const doPaste = () => { if (!clip) return; const r2 = pasteView(S().doc.scene, clip, sl, part ? [part] : undefined); if (!r2.n) { S().say("Nothing copied for these parts"); return; } S().setScene(r2.scene, `Paste the ${VIEW_NAMES[clip.slot]} view into ${VIEW_NAMES[sl]}`); S().say(`${r2.n} shapes: the ${VIEW_NAMES[clip.slot]} drawing is now this view's own (same points: turning between them morphs) - edit it here`); };
  return <>
    <div className="ced-card cv-bg"><h4><GuideButton id="ced-views" />Background</h4><div className="ced-btns">{BG_CHOICES.map((c) => <button key={c} className={"cv-sw" + ((bg ?? BG_CHOICES[0]) === c ? " on" : "")} style={{ background: c }} title="The page colour while you draw (not saved, not in the character)" onClick={() => useCreate.setState({ bg: c })} />)}<input type="color" className="cv-bg-pick" value={bg ?? BG_CHOICES[0]} onChange={(e) => useCreate.setState({ bg: e.target.value })} /></div></div>
    <div className="ced-card cv-ref"><h4><GuideButton id="ced-views" />Reference picture <span className="ced-h-note">{VIEW_NAMES[sl]} view</span></h4>
      <label className="cv-upload"><input type="file" accept="image/*" className="cv-ref-file" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void upload(f); }} /><span className="btn">🖼 {ref ? "Replace picture…" : "Import picture…"}</span></label>
      {ref ? <>
        <label className="ced-row"><span>Opacity</span><span className="ced-sv"><input type="range" className="cv-ref-op" min={0.05} max={1} step={0.05} value={ref.op} onChange={(e) => setRef({ op: +e.target.value }, "Reference opacity")} /><em>{Math.round(ref.op * 100)}%</em></span></label>
        <div className="ced-btns"><button onClick={() => scaleRef(1 / 1.1)}>－ Smaller</button><button onClick={() => scaleRef(1.1)}>＋ Bigger</button><button onClick={() => setRef({ x: ref.x - 10 }, "Reference")}>◀</button><button onClick={() => setRef({ x: ref.x + 10 }, "Reference")}>▶</button><button onClick={() => setRef({ y: ref.y - 10 }, "Reference")}>▲</button><button onClick={() => setRef({ y: ref.y + 10 }, "Reference")}>▼</button></div>
        <div className="ced-btns"><button className="cv-ref-fit" onClick={() => { const b = charBox(); if (!b) return; const h = (b.y1 - b.y0) * 1.05, w = (h * ref.w) / ref.h; setRef({ x: (b.x0 + b.x1) / 2 - w / 2, y: (b.y0 + b.y1) / 2 - h / 2, w, h }, "Reference fit"); }}>Fit to the character</button><button className="cv-ref-del danger" onClick={() => S().setScene(setViewRef(S().doc.scene, id, sl, null), "Remove reference")}>🗑 Remove</button></div>
      </> : <p className="ced-p">A picture of the character from this side (a turnaround sheet cut per view): it sits behind your drawing in this view only, sized to the character.</p>}</div>
    <div className="ced-card cv-copy"><h4><GuideButton id="ced-views" />Copy a view <span className="ced-h-note">{who}</span></h4>
      <label className="ced-row"><span>Copy from</span><select className="cv-copy-from" value={from} onChange={(e) => e.target.value !== "" && doCopy(+e.target.value as Slot)}><option value="">— pick a view —</option>{SLOTS.map((q) => <option key={q} value={q}>{VIEW_NAMES[q]}{q === sl ? " (this one)" : ""}</option>)}</select></label>
      <div className="ced-btns"><button className="pri cv-paste" disabled={!clip} onClick={doPaste}>📋 Paste into this view ({VIEW_NAMES[sl]})</button></div>
      <p className="ced-p">{clip ? `Copied: the ${VIEW_NAMES[clip.slot]} view (${Object.keys(clip.shapes).length} shapes).` : "Copy the drawing of any view (pick a part in the bar to copy only it), go to another view, paste: the same points, so turning between them morphs."}</p></div>
  </>;
}
