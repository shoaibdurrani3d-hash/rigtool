// F1 (face mockup sheet F1): the Layer Manager for a rigged character's HEAD (Cartoon Animator: a head from your own layers + the Layer
// Manager's mask switch). The same 🗂 window as for bone characters: it shows this view when the selection is a rigged character.
// Rows = the head's parts and their layers (front at the top), each with its thumbnail, its name (double-click = rename; the feature it
// is found as by its name), 👁 show, 🔒 lock, ● rides the Head bone, ✂ masked by the Face (in every view), ▦ how many drawings.
// Drag rows = draw order. ✂ Auto mask = the eyes and brows clipped by the Face. ▾ menu: Show all, Hide others, Invert selection, Unmask all.
import { useEffect, useRef, useState } from "react";
import type { Id } from "../core/types";
import { useApp } from "./store";
import { autoMask, bindToHead, faceLayer, FEATURE_LABEL, headBone, headLayers, maskState, orderHead, setMasked, type HeadLayer } from "../core/headLayers";
import { Name, thumbOf, useLM } from "./layerManager";
import { ptName, useH360 } from "./head360";
import { h360Of, setPointOrder } from "../core/head360Edit";
import { pkey } from "../core/head360";

const S = () => useApp.getState();
const PX = { s: 22, m: 34, l: 52 } as const;
function setNodes(ids: Id[], f: (id: Id) => Record<string, unknown> | null, label: string) {
  const sc = S().doc.scene, nodes = { ...sc.nodes }; let any = false;
  for (const id of ids) { const p = f(id), n = nodes[id]; if (p && n) { nodes[id] = { ...n, ...p } as typeof n; any = true; } }
  if (any) S().setScene({ ...sc, nodes }, label);
}
const tagOf = (q: HeadLayer, face: Id | null) => (q.id === face ? "Face · mask shape" : q.feature && !q.kids ? FEATURE_LABEL[q.feature] + (q.side ? " " + q.side : "") : q.kids ? q.kids + " layers" : "");

export function HeadLayersPanel({ charId }: { charId: Id }) {
  const sc = useApp((s) => s.doc.scene), selection = useApp((s) => s.selection), size = useLM((q) => q.size), ptNow = useH360((q) => q.pt), [menu, setMenu] = useState(false), listRef = useRef<HTMLDivElement>(null);
  const [drop, setDrop] = useState<{ id: Id; after: boolean } | null>(null);
  useEffect(() => { if (!menu) return; const c = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest(".hl-menu, .lm-menubtn")) setMenu(false); }; window.addEventListener("pointerdown", c); return () => window.removeEventListener("pointerdown", c); }, [menu]);
  const rows = headLayers(sc, charId), face = faceLayer(sc, charId, rows), px = PX[size], hb = headBone(sc, charId);
  const faceRow = rows.find((q) => q.id === face), sel = rows.filter((q) => selection.includes(q.id)).map((q) => q.id);
  const keep = new Set(rows.filter((q) => sel.includes(q.id) || sel.includes(q.part) || rows.some((r) => sel.includes(r.id) && r.part === q.id)).map((q) => q.id));      // Hide Others keeps the picked rows, their part and their own layers
  const head = <div className="lm-head"><span className="lm-hint dim">Drag rows = draw order (top = front).</span><button className={"lm-menubtn" + (menu ? " on" : "")} title="Layer Manager menu" onClick={() => setMenu(!menu)}>▾</button></div>;
  if (!hb) return <div className="lm hl">{head}<p className="dim">This character has no Head bone, so it has no head layers.</p></div>;
  if (!rows.length) return <div className="lm hl">{head}<p className="dim hl-empty">No head layers yet. Attach the head's parts to the Head bone (Edit › Part), or import an SVG whose head group holds groups named Face, Eye L, Eye R, Brow L, Brow R, Nose, Mouth, Ear L / R, Hair front / back.</p></div>;
  const container = (q: HeadLayer) => (q.depth === 0 ? charId : q.part);
  const siblings = (q: HeadLayer) => rows.filter((r) => r.depth === q.depth && container(r) === container(q));
  const canMask = (q: HeadLayer) => !!face && q.id !== face && !(faceRow && faceRow.part === q.id);      // the face's own part holds it: it cannot be cut by its child
  const act = (f: () => void) => () => { f(); setMenu(false); };
  // a row pressed: click = select it (Shift / Ctrl = add / take away); drag = move it among the rows of its own part (or the head's parts)
  const down = (q: HeadLayer, e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button, input")) return;
    const y0 = e.clientY, add = e.shiftKey || e.ctrlKey || e.metaKey, sib = siblings(q); let dragging = false, at: { id: Id; after: boolean } | null = null;
    const move = (ev: PointerEvent) => {
      if (!dragging && Math.abs(ev.clientY - y0) < 5) return; dragging = true; at = null;
      for (const r of sib) { const el = listRef.current?.querySelector<HTMLElement>(`[data-hl="${r.id}"]`); if (!el) continue; const b = el.getBoundingClientRect(); if (ev.clientY >= b.top && ev.clientY < b.bottom) { at = { id: r.id, after: ev.clientY > b.top + b.height / 2 }; break; } }
      setDrop(at);
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); setDrop(null);
      if (!dragging) { S().select([q.id], add ? "toggle" : undefined); return; }
      if (!at || at.id === q.id) return; const ids = sib.map((r) => r.id).filter((x) => x !== q.id), i = ids.indexOf(at.id); ids.splice(at.after ? i + 1 : i, 0, q.id);
      const pt = useH360.getState().pt, h = h360Of(S().doc.scene, charId);
      if (h && pt && pt !== pkey(0, 0)) { S().setScene(setPointOrder(S().doc.scene, charId, pt, container(q), [...ids].reverse()), "Head layer order at a point"); return; }      // F2: a 360 point picked = this point's order
      const s2 = orderHead(S().doc.scene, charId, container(q), ids); if (s2 !== S().doc.scene) S().setScene(s2, "Head layer order"); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  const mask = (q: HeadLayer) => { const st = maskState(sc, charId, q.id, face), ids = sel.includes(q.id) ? sel : [q.id]; S().setScene(setMasked(S().doc.scene, charId, ids, st !== "on", face), st === "on" ? "Unmask layer" : "Mask layer by the Face"); };
  const pt3 = h360Of(sc, charId) ? ptNow : null;
  return <div className="lm hl" data-hl-char={charId}>
    {head}
    {pt3 && pt3 !== pkey(0, 0) ? <p className="hl-pt" data-hl-pt={pt3}>🔄 Order at the 360 point <b>{ptName(pt3)}</b>: dragging rows sets this point's order.</p> : null}
    {menu ? <div className="lm-menu hl-menu" role="menu">
      <button data-hlm="showall" onClick={act(() => setNodes(rows.map((q) => q.id), (id) => (sc.nodes[id]?.visible === false ? { visible: true } : null), "Show all head layers"))}>Show All</button>
      <button data-hlm="hideothers" disabled={!sel.length} onClick={act(() => setNodes(rows.filter((q) => !keep.has(q.id)).map((q) => q.id), () => ({ visible: false }), "Hide other head layers"))}>Hide Others</button>
      <button data-hlm="invert" onClick={act(() => { const inv = rows.filter((q) => !sel.includes(q.id)).map((q) => q.id); if (inv.length) S().select(inv); })}>Invert Selected</button><hr />
      <button data-hlm="unmask" disabled={!face} onClick={act(() => S().setScene(setMasked(S().doc.scene, charId, rows.map((q) => q.id), false, face), "Unmask all head layers"))}>Unmask All</button><hr />
      <div className="lm-sizes"><span>Thumbnail Size</span>{(["s", "m", "l"] as const).map((z) => <button key={z} data-lm={"size-" + z} className={size === z ? "on" : ""} onClick={act(() => useLM.getState().set({ size: z }))}>{{ s: "Small", m: "Medium", l: "Large" }[z]}</button>)}</div>
    </div> : null}
    <div className="lm-cols hl-cols"><div style={{ width: px + 12 }}>Image</div><div>Layer</div><div className="hl-cicons" title="👁 show · 🔒 lock · ● on the Head bone · ✂ masked by the Face · ▦ drawings">👁 🔒 ● ✂ ▦</div></div>
    <div className="lm-list" ref={listRef}>
      {rows.map((q) => { const n = sc.nodes[q.id], st = maskState(sc, charId, q.id, face), on = selection.includes(q.id);
        return <div key={q.id} className="hl-wrap">
          {drop?.id === q.id && !drop.after ? <div className="lm-drop" /> : null}
          <div className={"lm-row layer hl-row d" + q.depth + (on ? " on" : "") + (n.visible === false ? " hidden" : "") + (n.locked ? " locked" : "") + (q.id === face ? " face" : "")} data-hl={q.id} data-feature={q.feature ?? ""} onPointerDown={(e) => down(q, e)}>
            <div className="lm-th" style={{ width: px + 12 }}><img alt="" src={thumbOf(sc, q.id)} style={{ width: px, height: px }} /></div>
            <div className="lm-nm" style={{ paddingLeft: q.depth * 14 }}><Name cls="lm-name" v={n.name} set={(v) => setNodes([q.id], () => ({ name: v }), "Rename layer")} />{tagOf(q, face) ? <span className="hl-tag">{tagOf(q, face)}</span> : null}</div>
            <div className="lm-cd">
              <button data-act="vis" className={n.visible === false ? "" : "on"} title={n.visible === false ? "Hidden - click to show" : "Shown - click to hide"} onClick={() => setNodes([q.id], () => ({ visible: n.visible === false }), n.visible === false ? "Show layer" : "Hide layer")}>{n.visible === false ? "🙈" : "👁"}</button>
              <button data-act="lock" className={n.locked ? "on" : ""} title={n.locked ? "Locked - click to unlock" : "Lock (it cannot be picked on the canvas)"} onClick={() => setNodes([q.id], () => ({ locked: !n.locked }), n.locked ? "Unlock layer" : "Lock layer")}>{n.locked ? "🔒" : "🔓"}</button>
              <button data-act="bind" className={q.bound ? "on" : ""} disabled={q.bound || q.depth === 1} title={q.depth === 1 ? "Rides its part" : q.bound ? "Rides the Head bone (turns and moves with the head)" : "Not on the Head bone - click: it rides the Head from now on"} onClick={() => S().setScene(bindToHead(S().doc.scene, charId, q.id), "Attach to the head")}>{q.bound || q.depth === 1 ? "●" : "○"}</button>
              <button data-act="mask" className={"hl-mask " + st} disabled={!canMask(q)} title={!face ? "No mask shape: name the face's own layer Face" : q.id === face ? "This is the mask shape (the Face)" : !canMask(q) ? "It holds the Face: mask its layers one by one" : st === "on" ? "Masked by the Face in every view: it vanishes at the face's edge - click to unmask" : st === "part" ? "Masked in some views only (set in the Views studio) - click: masked in every view" : "Not masked - click: clipped by the Face in every view (selected rows: all of them)"} onClick={() => mask(q)}>✂</button>
              <span className="hl-count" title={q.count + " drawing(s) in this layer"}>{q.count}</span>
            </div>
          </div>
          {drop?.id === q.id && drop.after ? <div className="lm-drop" /> : null}
        </div>; })}
    </div>
    <p className="dim hl-face">{face ? <>Mask shape: <b>{sc.nodes[face]?.name}</b>{faceRow?.feature === "face" ? "" : " (the biggest plain layer - name a layer Face to choose it)"}</> : "No mask shape: name the face's own layer Face."}</p>
    <div className="lm-btns">
      <button data-hl-btn="automask" disabled={!face} title="✂ Auto mask: the eyes and brows are clipped by the Face in every view (they slide round the head and vanish at its edge)" onClick={() => { const r = autoMask(S().doc.scene, charId); if (r.ids.length) { S().setScene(r.scene, "Auto mask"); S().say("Masked by " + (S().doc.scene.nodes[r.face!]?.name ?? "the Face") + ": " + r.ids.map((q) => S().doc.scene.nodes[q]?.name).join(", ")); } else S().say("No eye or brow layers found (name them Eye L, Brow R...)"); }}>✂ Auto mask (eyes, brows)</button>
    </div>
  </div>;
}
