// P2 Layer Manager (Cartoon Animator's Layer Manager; owner-approved mockup p2_mock: "right dock"). A window (not a canvas tool) that
// lists the character the Bone Editor works on: columns Image | Layer | Condition; each layer (front at the top) with a thumbnail, its
// name (double-click = rename), 👁 show / hide, 🔒 lock - and its bones nested under it (▸ / ▾), each with its own 🔒. Click a layer =
// select that part on the canvas (Shift / Ctrl = add / take away); click a bone = select it. Drag layers up / down = drawing order
// (several selected = together). ▾ menu: List Collapse / Expand, Hide Selected / Unselected, Unhide All, Invert Selected, Thumbnail
// Size. ✕ deletes the selected layers (their bones too; bones of other layers that hung from them hang from the bone above). P3: ⧉
// Duplicate Layer, ＋ Add Image, 🖼 Launch (edit the picture in an outside app; saving there updates it here), ◉ active bones (+ ▾ Auto
// Active Bone) and ◇ Stretch Bind.
import { create } from "zustand";
import { useEffect, useRef, useState } from "react";
import type { Id, Scene } from "../core/types";
import { useApp } from "./store";
import { autoActOn, boneOrder, fbDef, isBoneChar, sbOf, type FBone } from "../core/freeBones";
import { bonesOfLayer, deleteLayers, layersOf, moveLayers } from "../core/boneChar";
import { deleteSelection } from "../core/doc";
import { ORDER, setKey } from "../core/anim";
import { pictureOf } from "../core/charMask";
import { charThumb } from "../core/myChars";
import { boneOps, curLayer, fbMod, fbTarget, selectBone, useBoneEd } from "./boneEditor";
import { duplicateLayerAndMask, openAddImage } from "./layerMask";
import { appName, chooseApp, launchApp, launchable, launchLayer, pickEdited, useDefaultApp, useLaunch } from "./launch";
import { isDesktop } from "../platform";
import { dragStart } from "./dragDrop";
import { charOf as rigCharOf } from "../core/rig";
import { HeadLayersPanel } from "./headLayers";

type Size = "s" | "m" | "l";
interface LM { fold: Record<string, boolean>; size: Size; menu: boolean; lmenu: boolean; set: (p: Partial<LM>) => void }      // lmenu = right-click 🖼 (Launch) menu
export const useLM = create<LM>((set) => ({ fold: {}, size: "m", menu: false, lmenu: false, set: (p) => set(p) }));
const S = () => useApp.getState();
const PX: Record<Size, number> = { s: 22, m: 34, l: 52 };

// a layer's picture: a picture's own image, else its shapes drawn small (cached per scene nodes)
const thumbs = new WeakMap<object, Map<Id, string>>();
export function thumbOf(sc: Scene, id: Id): string {
  let m = thumbs.get(sc.nodes); if (!m) thumbs.set(sc.nodes, (m = new Map())); const hit = m.get(id); if (hit !== undefined) return hit;
  const n = sc.nodes[id], pic = pictureOf(sc, id) ?? (n?.kind === "group" && n.children.length === 1 ? pictureOf(sc, n.children[0]) : null), s2 = n && !n.visible ? { ...sc, nodes: { ...sc.nodes, [id]: { ...n, visible: true } } } : sc;      // a hidden layer still shows its picture
  const v = pic ? pic.tex.data : "data:image/svg+xml;utf8," + encodeURIComponent(charThumb(s2, id)); m.set(id, v); return v;
}
const setNode = (id: Id, patch: Record<string, unknown>, label: string) => { const sc = S().doc.scene, n = sc.nodes[id]; if (n) S().setScene({ ...sc, nodes: { ...sc.nodes, [id]: { ...n, ...patch } as typeof n } }, label); };
function setNodes(ids: Id[], f: (id: Id) => Record<string, unknown> | null, label: string) {
  const sc = S().doc.scene, nodes = { ...sc.nodes }; let any = false;
  for (const id of ids) { const p = f(id), n = nodes[id]; if (p && n) { nodes[id] = { ...n, ...p } as typeof n; any = true; } }
  if (any) S().setScene({ ...sc, nodes }, label);
}

export function Name({ v, set, cls }: { v: string; set: (v: string) => void; cls: string }) {
  const [ed, setEd] = useState(false), [t, setT] = useState(v);
  if (!ed) return <span className={cls} title="Double-click = rename" onDoubleClick={(e) => { e.stopPropagation(); setT(v); setEd(true); }}>{v}</span>;
  const done = () => { setEd(false); if (t.trim() && t !== v) set(t.trim()); };
  return <input className={cls + " lm-edit"} autoFocus value={t} onPointerDown={(e) => e.stopPropagation()} onChange={(e) => setT(e.target.value)} onBlur={done} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") done(); if (e.key === "Escape") setEd(false); }} />;
}

// F1: a rigged character selected (its head's layers + masks) or a bone character / object with bones (below) - one window, two views
export function LayerManagerPanel() {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection[0]), rc = rigCharOf(sc, sel), t = fbTarget(sc);
  return rc && !(t && fbMod(sc, t)) ? <HeadLayersPanel charId={rc.id} /> : <BoneLayerManager />;
}
function BoneLayerManager() {
  const sc = useApp((s) => s.doc.scene), selection = useApp((s) => s.selection), lm = useLM(), be = useBoneEd(), lstate = useLaunch();
  const target = fbTarget(sc), listRef = useRef<HTMLDivElement>(null), [drop, setDrop] = useState<number | null>(null);
  const cur0 = target ? curLayer(sc, target) : null;
  useEffect(() => { if (cur0 && useLM.getState().fold[cur0] === undefined) useLM.getState().set({ fold: { ...useLM.getState().fold, [cur0]: true } }); }, [cur0]);      // the picked layer shows its bones
  useEffect(() => { if (!lm.lmenu) return; const c = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest(".lm-lmenu")) useLM.getState().set({ lmenu: false }); }; window.addEventListener("pointerdown", c); return () => window.removeEventListener("pointerdown", c); }, [lm.lmenu]);
  useEffect(() => { if (!lm.menu) return; const c = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest(".lm-menu, .lm-menubtn")) useLM.getState().set({ menu: false }); }; window.addEventListener("pointerdown", c); return () => window.removeEventListener("pointerdown", c); }, [lm.menu]);
  const head = <div className="lm-head"><span className="lm-hint dim">Click and drag to arrange layer order.</span><button className={"lm-menubtn" + (lm.menu ? " on" : "")} title="Layer Manager menu" onClick={() => lm.set({ menu: !lm.menu })}>▾</button></div>;
  if (!target || !sc.nodes[target]) return <div className="lm">{head}<p className="dim">Select a character (or any object with bones) on the canvas. A group becomes a bone character in the 🦴 Bone Editor (Make Bone Character).</p></div>;
  const tn = sc.nodes[target], isChar = isBoneChar(tn), m = fbMod(sc, target), bones = m ? fbDef(m.p).bones : [], layers = [...layersOf(sc, target)].reverse(), auto = !m || autoActOn(m.p), sb = m ? sbOf(m.p) : [];
  const selLayers = isChar ? layers.filter((id) => selection.includes(id)) : selection.includes(target) ? [target] : [];
  const boneHere = !!be.sel && bones.some((b) => b.id === be.sel);      // CTA: ⧉ / ＋ need a bone selected; 🖼 / ✕ a layer
  const launchId = !isChar ? target : boneHere ? bones.find((b) => b.id === be.sel)?.l ?? null : selLayers.length === 1 ? selLayers[0] : null, canLaunch = !!launchable(sc, launchId);      // 🖼: the picked layer (a picked bone = its layer)
  const pendingHere = !!launchId && lstate.pending.includes(launchId), watchingHere = !!launchId && lstate.watching.includes(launchId);
  const expanded = (id: Id) => lm.fold[id] ?? !isChar;      // a picked layer opens (others stay as they are: the rows above never jump)
  const pickLayer = (id: Id, add: boolean) => { if (add && isChar) S().select([id], "toggle"); else S().select([id]); if (useBoneEd.getState().sel && !bonesOfLayer(S().doc.scene, target, bones, id).some((b) => b.id === useBoneEd.getState().sel)) useBoneEd.getState().set({ sel: null }); };
  // a layer row pressed: a click selects it; a drag moves the selected layers (or this one) up / down
  const down = (id: Id, e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button, input, .lm-fold")) return;
    const y0 = e.clientY, add = e.shiftKey || e.ctrlKey || e.metaKey, moving = isChar && selLayers.includes(id) && !add ? selLayers : [id]; let dragging = false, at: number | null = null;
    const rows = () => [...(listRef.current?.querySelectorAll<HTMLElement>(".lm-row.layer") ?? [])];
    const move = (ev: PointerEvent) => { if (!isChar) return; if (!dragging && Math.abs(ev.clientY - y0) < 5) return; dragging = true; const rs = rows(); at = rs.findIndex((r) => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; }); if (at < 0) at = rs.length; setDrop(at); };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); setDrop(null);
      if (dragging && at !== null) { let s2 = moveLayers(S().doc.scene, target, moving, at); if (s2 !== S().doc.scene) { const g = s2.nodes[target];
          if (g.kind === "group" && s2.anim?.tracks[target]?.[ORDER]?.length) s2 = setKey(s2, target, ORDER, S().frame, g.children.join(","));      // P6: the order is keyed = this is a key at the playhead
          S().setScene(s2, "Layer order"); } } else pickLayer(id, add); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  const act = (f: () => void) => () => { f(); lm.set({ menu: false }); };
  const menu = lm.menu ? <div className="lm-menu" role="menu">
    <button data-lm="collapse" onClick={act(() => lm.set({ fold: Object.fromEntries(layers.map((id) => [id, false])) }))}>List Collapse</button>
    <button data-lm="expand" onClick={act(() => lm.set({ fold: Object.fromEntries(layers.map((id) => [id, true])) }))}>List Expand</button><hr />
    <button data-lm="hide-sel" disabled={!selLayers.length} onClick={act(() => setNodes(selLayers, () => ({ visible: false }), "Hide selected layers"))}>Hide Selected</button>
    <button data-lm="hide-unsel" disabled={!isChar} onClick={act(() => setNodes(layers, (id) => (selLayers.includes(id) ? null : { visible: false }), "Hide unselected layers"))}>Hide Unselected</button>
    <button data-lm="unhide" onClick={act(() => setNodes(layers, (id) => (sc.nodes[id]?.visible === false ? { visible: true } : null), "Unhide all layers"))}>Unhide All</button>
    <button data-lm="invert" disabled={!isChar} onClick={act(() => { const inv = layers.filter((id) => !selLayers.includes(id)); S().select(inv.length ? inv : [target]); })}>Invert Selected</button><hr />
    <div className="lm-sizes"><span>Thumbnail Size</span>{(["s", "m", "l"] as Size[]).map((z) => <button key={z} data-lm={"size-" + z} className={lm.size === z ? "on" : ""} onClick={act(() => lm.set({ size: z }))}>{{ s: "Small", m: "Medium", l: "Large" }[z]}</button>)}</div>
    <button data-lm="autoact" disabled={!m} className={auto ? "on" : ""} title="On: a bone that is not on its layer's art is made inactive (gray: it does not bend the picture) as bones are drawn and moved. Off: turn bones on / off by hand with their ◉" onClick={act(() => boneOps.autoAct(!auto))}>{auto ? "☑" : "☐"} Auto Active Bone</button>
  </div> : null;
  const px = PX[lm.size], boneRows = (id: Id) => { const own = bonesOfLayer(sc, target, bones, id), ids = new Set(own.map((b) => b.id)), depth = (b: FBone) => { let d = 0, q: FBone | undefined = b; while (q?.par && ids.has(q.par) && d < 30) { d++; q = own.find((x) => x.id === q!.par); } return d; };
    return boneOrder(own).map((b) => <div key={b.id} className={"lm-row bone" + (be.sel === b.id ? " on" : "") + (b.k ? " locked" : "") + (b.ia ? " inactive" : "")} data-bone={b.id} onPointerDown={(e) => dragStart(e, { kind: "bone", target, bone: b.id }, b.n, "🦴")} onClick={() => selectBone(S().doc.scene, target, b.id)}>
      <div className="lm-th" style={{ width: px + 12 }} /><div className="lm-nm" style={{ paddingLeft: 18 + depth(b) * 12 }}><span>🦴</span><Name cls="lm-name" v={b.n} set={(v) => boneOps.rename(b.id, v)} /></div>
      <div className="lm-cd"><span className="lm-sp" /><button data-act="block" className={b.k ? "on" : ""} title={b.k ? "Locked: it cannot be picked or moved on the canvas - click to unlock" : "Lock this bone"} onClick={(e) => { e.stopPropagation(); boneOps.lock(b.id, !b.k); }}>{b.k ? "🔒" : "🔓"}</button><button data-act="bact" className={b.ia ? "" : "on"} title={(b.ia ? "Inactive: it does not bend the picture (its child bones still follow it) - click to make it active" : "Active: it bends its layer's picture - click to make it inactive") + (auto ? " (turns Auto Active Bone off)" : "")} onClick={(e) => { e.stopPropagation(); boneOps.active([b.id], !!b.ia); }}>{b.ia ? "○" : "◉"}</button></div>
    </div>); };
  return <div className="lm" data-lm-target={target}>
    {head}{menu}
    <div className="lm-cols"><div style={{ width: px + 12 }}>Image</div><div>Layer</div><div>Condition</div></div>
    <div className="lm-list" ref={listRef}>
      {layers.map((id, i) => { const n = sc.nodes[id], own = bonesOfLayer(sc, target, bones, id), ex = expanded(id), on = selLayers.includes(id), nAct = own.filter((b) => !b.ia).length;
        const canSb = isChar && own.some((b) => { const P = b.par ? bones.find((q) => q.id === b.par) : undefined; return !!P && P.l !== id; }), sbOn = canSb && sb.includes(id);
        return <div key={id} className="lm-layer">
          {drop === i ? <div className="lm-drop" /> : null}
          <div className={"lm-row layer" + (on ? " on" : "") + (n.visible === false ? " hidden" : "") + (n.locked ? " locked" : "")} data-layer={id} onPointerDown={(e) => down(id, e)}>
            <div className="lm-th" style={{ width: px + 12 }}><img alt="" src={thumbOf(sc, id)} style={{ width: px, height: px }} /></div>
            <div className="lm-nm"><span className="lm-fold" title={own.length ? (ex ? "Hide its bones" : "Show its bones") : "No bones"} onClick={() => lm.set({ fold: { ...lm.fold, [id]: !ex } })}>{own.length ? (ex ? "▾" : "▸") : "·"}</span>{isChar ? <Name cls="lm-name" v={n.name} set={(v) => setNode(id, { name: v }, "Rename layer")} /> : <span className="lm-name" title={"The picture's layer (Cartoon Animator: Root) - " + n.name}>Root</span>}</div>
            <div className="lm-cd">
              <button data-act="vis" className={n.visible === false ? "" : "on"} title={n.visible === false ? "Hidden - click to show" : "Shown - click to hide"} onClick={() => setNode(id, { visible: n.visible === false }, n.visible === false ? "Show layer" : "Hide layer")}>{n.visible === false ? "◌" : "👁"}</button>
              <button data-act="lock" className={n.locked ? "on" : ""} title={n.locked ? "Locked - click to unlock" : "Lock this layer (its art and bones cannot be picked)"} onClick={() => setNode(id, { locked: !n.locked }, n.locked ? "Unlock layer" : "Lock layer")}>{n.locked ? "🔒" : "🔓"}</button>
              <button data-act="lact" disabled={!own.length} className={nAct === own.length && own.length ? "on" : nAct ? "half" : ""} title={!own.length ? "No bones in this layer" : (nAct === own.length ? "Every bone of this layer is active - click to make them all inactive" : nAct ? "Half active: some of its bones are inactive - click to make them all active" : "Its bones are all inactive (it moves stiffly with its top bone) - click to make them active") + (auto ? " (turns Auto Active Bone off)" : "")} onClick={() => boneOps.active(own.map((b) => b.id), nAct !== own.length)}>{!own.length ? "·" : nAct === own.length ? "◉" : nAct ? "◐" : "○"}</button>
              <button data-act="sbind" disabled={!canSb} className={sbOn ? "on sb" : ""} title={!canSb ? "Stretch Bind: this layer's bones need to hang from a bone of another layer" : sbOn ? "Stretch Bind on: moved away from the bone above, this picture stretches back to it - click to turn off" : "Stretch Bind: moved away from the bone above, this picture stretches back to it (off: it just moves out)"} onClick={() => boneOps.stretch(id, !sbOn)}>{sbOn ? "◈" : "◇"}</button>
            </div>
          </div>
          {ex ? boneRows(id) : null}
        </div>; })}
      {drop === layers.length ? <div className="lm-drop" /> : null}
    </div>
    {lm.lmenu ? <div className="lm-lmenu" role="menu">
      <div className="dim">🖼 Launch opens pictures in <b>{appName()}</b></div>
      {isDesktop() ? <><button data-lm="launch-app" onClick={() => { lm.set({ lmenu: false }); void chooseApp(); }}>Pick the picture app… (Photoshop, Krita, GIMP)</button>
        <button data-lm="launch-default" disabled={!launchApp()} onClick={() => { lm.set({ lmenu: false }); useDefaultApp(); }}>Use the default picture app</button></> : null}
      <button data-lm="launch-back" disabled={!canLaunch} onClick={() => { lm.set({ lmenu: false }); if (launchId) void pickEdited(launchId); }}>Bring back an edited file…</button>
    </div> : null}
    <div className="lm-btns">
      <button data-lm="launch" disabled={!canLaunch} className={pendingHere || watchingHere ? "on" : ""} title={!canLaunch ? "🖼 Launch: pick a picture layer (PNG / JPG) - its picture opens in your picture app" : pendingHere ? "⟳ Bring back the edited picture (pick the saved file)" : (isDesktop() ? `🖼 Launch: open this layer's picture in ${appName()} - every save there updates it here` : "🖼 Launch: download this layer's picture to edit it anywhere; then ⟳ brings the saved file back") + " (right-click: pick the picture app)"} onClick={() => launchId && launchLayer(launchId)} onContextMenu={(e) => { e.preventDefault(); lm.set({ lmenu: !lm.lmenu }); }}>{pendingHere ? "⟳" : "🖼"}</button>
      <button data-lm="duplayer" disabled={!boneHere} title="Duplicate Layer (a bone selected): its layer's picture becomes a new layer with this bone and the bones below it - the Mask Editor opens on it (L)" onClick={duplicateLayerAndMask}>⧉</button>
      <button data-lm="addimg" disabled={!boneHere} title="Add Image to the selected bone: a new layer at the top with this bone and the bones below it (Keep Parent Transform) - or drop a PNG / SVG on the bone" onClick={openAddImage}>＋</button>
      <button data-lm="delete" disabled={!isChar || boneHere || !selLayers.length || selLayers.length >= layers.length} title="Delete the selected layers (and their bones)" onClick={() => { useBoneEd.getState().set({ sel: null }); S().setScene(deleteLayers(S().doc.scene, target, selLayers, deleteSelection), "Delete layer"); S().select([target]); }}>✕</button>
    </div>
  </div>;
}
