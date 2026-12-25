// P6 🤸 Motion Key Editor (approved CTA plan; mockup docs/mockups/mockups-p6-motionkey.html; Cartoon Animator's 2D Motion Key Editor:
// "a bone tree; select a bone and turn or move it; an IK Constraints option, Lock Selected Bone, Reset and Reset All" + Layer keys).
// The Pose bones tool (P) with its own panel:
//  Pose  - FK / IK; Drag = Turn / Move / Stretch; the bone tree (click = select, ◆ = keyed at the playhead, 🔒 = locked); the selected
//          bone's exact values (every change = a key at the playhead); 🔒 Lock Selected Bone (it stays where it is while other bones are
//          moved - the bones between follow by IK: a planted foot while the hip moves); Reset / Reset All; ◆ Key bone / Key all;
//          IK Constraints: Chain (how many bones an IK drag turns), Stretch to reach, Keep bend direction.
//  Layer - the character's drawing order, keyable: moving a layer here = a layer order key at the playhead (hold keys of the group's
//          children order; the first key also keys frame 0 with the order before); chips = the keys.
import { useRef, useState } from "react";
import type { GroupNode, Id } from "../core/types";
import { ORDER, removeKeys, setKey } from "../core/anim";
import { updateNodes } from "../core/doc";
import { boneOrder, fbDef, isBoneChar, type FBone } from "../core/freeBones";
import { useApp } from "./store";
import { GuideButton } from "./guideView";
import { boneOps, fbMod, selectBone, targetOf, useBoneEd } from "./boneEditor";
import { RigGuiView } from "./fbHumanUI";
import { thumbOf } from "./layerManager";
import { wm } from "./editorWindows";
import { mkeChar } from "./rigKeyEditor";
import { RigPoseCard } from "./poseAny";

const S = () => useApp.getState(), BE = () => useBoneEd.getState();
const MODK = "mod:", KS = ["r_", "s_", "x_", "y_"] as const;

// a number field that keys on change (typing "12" must not key 1 then 12 as two undo steps: the store coalesces by key)
function Val({ label, v, step, set, cls }: { label: string; v: number; step: number; set: (v: number) => void; cls: string }) {
  return <label className="mk-val"><span>{label}</span><input className={cls} type="number" step={step} value={Math.round(v * 1000) / 1000} onChange={(e) => { const x = parseFloat(e.target.value); if (Number.isFinite(x)) set(x); }} /></label>;
}
// the layer order at the playhead becomes a key (the first key also keeps frame 0 as it was)
export function keyLayerOrder(charId: Id, children: Id[]) {
  let s = S().doc.scene; const g = s.nodes[charId]; if (!g || g.kind !== "group") return; const f = S().frame, had = !!s.anim?.tracks[charId]?.[ORDER]?.length;
  if (!had && f > 0) s = setKey(s, charId, ORDER, 0, g.children.join(","));
  s = setKey(s, charId, ORDER, f, children.join(",")); s = updateNodes(s, [charId], (n) => ({ ...n, children }) as GroupNode);
  S().setScene(s, "Layer order key"); S().say(`Layer order keyed at frame ${f}`);
}

export function MotionKeyPanel() {
  const sc = useApp((s) => s.doc.scene), sel = useApp((s) => s.selection), frame = useApp((s) => s.frame), be = useBoneEd(), listRef = useRef<HTMLDivElement>(null), [drop, setDrop] = useState<number | null>(null);
  const target = targetOf(sc, sel[0]), m = fbMod(sc, target), def = m ? fbDef(m.p) : null;
  const head = (name?: string) => <h4><GuideButton id="fb-pose" />🤸 Motion Key Editor{name ? <span className="dim"> · {name}</span> : null}</h4>;
  const rc = !m ? mkeChar(sc) : null; if (rc) return <RigPoseCard id={rc} />;      // a rigged character: its own bones (ui/poseAny)
  if (!target || !sc.nodes[target]) return <div className="bone-panel mk">{head()}<p className="dim">Click a character (or any object with bones) on the canvas. Bones are made in the 🦴 Bone Editor.</p></div>;
  const tn = sc.nodes[target], bones = def?.bones ?? [], selB = bones.find((b) => b.id === be.sel) ?? null, tr = sc.anim?.tracks[MODK + (m?.id ?? "")] ?? {};
  const keyedHere = (id: string) => KS.some((k) => tr["p." + k + id]?.some((q) => q.f === frame)), depth = (b: FBone) => { let d = 0, q: FBone | undefined = b; while (q?.par && d < 30) { d++; q = bones.find((x) => x.id === q!.par); } return d; };
  const val = (b: FBone, k: (typeof KS)[number]) => Number(m?.p[k + b.id] ?? (k === "s_" ? 1 : 0));
  // ---- Layer tab ----
  const group = tn.kind === "group" ? (tn as GroupNode) : null, layers = group ? [...group.children].reverse() : [], okeys = sc.anim?.tracks[target]?.[ORDER] ?? [];
  const moveTo = (id: Id, at: number) => {      // display rows are front -> back; `at` = the row it lands before
    if (!group) return; const disp = layers.filter((q) => q !== id), i = Math.max(0, Math.min(disp.length, at)); disp.splice(i, 0, id); const ch = [...disp].reverse();
    if (ch.every((q, k) => q === group.children[k])) return; keyLayerOrder(target, ch);
  };
  const down = (id: Id, e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return; const y0 = e.clientY; let at: number | null = null, dragging = false;
    const rows = () => [...(listRef.current?.querySelectorAll<HTMLElement>(".mk-lay") ?? [])];
    const move = (ev: PointerEvent) => { if (!dragging && Math.abs(ev.clientY - y0) < 5) return; dragging = true; const rs = rows(); at = rs.findIndex((r) => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; }); if (at < 0) at = rs.length; setDrop(at); };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); setDrop(null); if (dragging && at !== null) { const from = layers.indexOf(id); moveTo(id, at > from ? at - 1 : at); } };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  return <div className="bone-panel mk" data-mk-target={target}>
    {head(tn.name)}
    <div className="seg mk-tabs"><button className={be.mkTab === "pose" ? "on" : ""} data-mktab="pose" onClick={() => BE().set({ mkTab: "pose" })}>Pose</button><button className={be.mkTab === "layer" ? "on" : ""} data-mktab="layer" onClick={() => BE().set({ mkTab: "layer" })}>Layer</button></div>
    {be.mkTab === "pose" ? (!m || !bones.length ? <p className="dim">This object has no bones yet - add them in the <button className="linkish" onClick={() => S().setTool("fbones")}>🦴 Bone Editor</button>.</p> : <>
      <div className="row mk-modes">
        <div className="seg mk-fkik" title="FK: drag a bone = it turns. IK: drag a bone's tip = the chain above it turns so the tip reaches the pointer"><button className={!be.ik ? "on" : ""} data-mk="fk" onClick={() => BE().set({ ik: false })}>FK</button><button className={be.ik ? "on" : ""} data-mk="ik" onClick={() => BE().set({ ik: true })}>IK</button></div>
        <div className="seg mk-drag" title="What a drag on a bone does (Alt = Move and Shift = Stretch for one drag, whatever is picked here)">{(["turn", "move", "stretch"] as const).map((k) => <button key={k} className={be.dragKind === k ? "on" : ""} data-mkdrag={k} onClick={() => BE().set({ dragKind: k })}>{k === "turn" ? "Turn" : k === "move" ? "Move" : "Stretch"}</button>)}</div>
      </div>
      {isBoneChar(tn) ? <RigGuiView target={target} /> : null}
      <div className="mk-sec">Bones <span className="dim">click = select · ◆ keyed here · 🔒 locked</span></div>
      <div className="mk-tree">{boneOrder(bones).map((b) => { const k = keyedHere(b.id), lk = be.locks.includes(b.id);
        return <div key={b.id} className={"mk-bone" + (be.sel === b.id ? " on" : "") + (lk ? " locked" : "")} data-mkbone={b.id} style={{ paddingLeft: 8 + depth(b) * 12 }} onClick={() => selectBone(S().doc.scene, target, b.id)}>
          <span>🦴</span><span className="mk-bn">{b.n}</span>
          <span className={"mk-k" + (k ? " on" : "")} title={k ? "Keyed at this frame" : "No key at this frame"}>{k ? "◆" : "◇"}</span>
          <button className={"mk-lk" + (lk ? " on" : "")} data-mklock={b.id} title={lk ? "Locked: it stays where it is while you move other bones - click to unlock" : "Lock this bone: it stays where it is while you move other bones (a planted foot, a hand on a table)"} onClick={(e) => { e.stopPropagation(); boneOps.toggleLock(b.id); }}>{lk ? "🔒" : "🔓"}</button>
        </div>; })}</div>
      {selB ? <>
        <div className="mk-sec">{selB.n} <span className="dim">· frame {frame}</span></div>
        <div className="mk-vals">
          <Val label="Turn °" cls="mk-r" step={1} v={val(selB, "r_")} set={(v) => boneOps.setVal(selB.id, "r_", v)} />
          <Val label="Length %" cls="mk-s" step={1} v={val(selB, "s_") * 100} set={(v) => boneOps.setVal(selB.id, "s_", Math.max(0.05, v / 100))} />
          <Val label="Move X" cls="mk-x" step={1} v={val(selB, "x_")} set={(v) => boneOps.setVal(selB.id, "x_", v)} />
          <Val label="Move Y" cls="mk-y" step={1} v={val(selB, "y_")} set={(v) => boneOps.setVal(selB.id, "y_", v)} />
        </div>
      </> : <p className="dim mk-hint">Click a bone (here or on the canvas) for its exact values.</p>}
      <button className={"cta-wide mk-lockbtn" + (selB && be.locks.includes(selB.id) ? " on" : "")} disabled={!selB} title="Lock Selected Bone: it stays where it is (its joint and its direction) while you move other bones - the bones between follow by IK. Example: lock a foot, then move the hip" onClick={() => selB && boneOps.toggleLock(selB.id)}>{selB && be.locks.includes(selB.id) ? "🔓 Unlock Selected Bone" : "🔒 Lock Selected Bone"}</button>
      <div className="row"><button className="mk-reset" disabled={!selB} title="The selected bone back to its rest pose (a key at the playhead)" onClick={() => selB && boneOps.resetBones([selB.id])}>Reset</button><button className="mk-resetall" title="Every bone back to its rest pose (keys at the playhead)" onClick={() => boneOps.resetBones(null)}>Reset All</button></div>
      <div className="row"><button className="pri mk-key" disabled={!selB} title="Key the selected bone as it is now at the playhead (to hold a pose before the next move)" onClick={() => selB && boneOps.keyNow([selB.id])}>◆ Key bone</button><button className="pri mk-keyall" title="Key every bone as it is now at the playhead" onClick={() => boneOps.keyNow(null)}>◆ Key all</button></div>
      <div className="mk-sec">IK Constraints</div>
      <div className="row mk-chain" title="How many bones an IK drag turns, counted from the bone you drag up its parents (2 = forearm + upper arm; All = up to the root)"><span className="dim">Chain</span><div className="seg">{[2, 3, 4, 99].map((n) => <button key={n} className={be.ikChain === n ? "on" : ""} data-mkchain={n} onClick={() => BE().set({ ikChain: n })}>{n === 99 ? "All" : n}</button>)}</div></div>
      <label className="prop chk" title="When the pointer is farther than the chain can reach, its bones lengthen to reach it (rubber arms); they go back to their length when it is in reach again"><input className="mk-stretch" type="checkbox" checked={be.ikStretch} onChange={(e) => BE().set({ ikStretch: e.target.checked })} /><span>Stretch to reach</span></label>
      <label className="prop chk" title="An elbow or knee keeps bending to the side it bends to now - it never flips over while you drag"><input className="mk-keep" type="checkbox" checked={be.ikKeep} onChange={(e) => BE().set({ ikKeep: e.target.checked })} /><span>Keep bend direction</span></label>
      <p className="dim">Drag a bone on the canvas or type a value: every change is a key at the playhead. Double-click a bone = rest. Springs: the 🌀 Spring Editor.</p>
    </>) : (!group || layers.length < 2 ? <p className="dim">This object is one layer - there is no order to key. A bone character (🦴 Bone Editor › Make Bone Character) has a layer per part.</p> : <>
      <div className="mk-sec">Drawing order at frame {frame} <span className="dim">front at the top</span></div>
      <div className="mk-tree mk-layers" ref={listRef}>
        {layers.map((id, i) => <div key={id}>{drop === i ? <div className="lm-drop" /> : null}
          <div className="mk-lay" data-mklayer={id} onPointerDown={(e) => down(id, e)}>
            <img alt="" src={thumbOf(sc, id)} /><span className="mk-bn">{isBoneChar(tn) ? sc.nodes[id]?.name : sc.nodes[id]?.name ?? id}</span>
            <button data-mkup={id} disabled={i === 0} title="One step to the front (a layer order key at the playhead)" onClick={() => moveTo(id, i - 1)}>▲</button>
            <button data-mkdown={id} disabled={i === layers.length - 1} title="One step to the back (a layer order key at the playhead)" onClick={() => moveTo(id, i + 1)}>▼</button>
            <span className="mk-grip" title="Drag up / down">⠿</span>
          </div></div>)}
        {drop === layers.length ? <div className="lm-drop" /> : null}
      </div>
      <p className="dim">Move a layer here (drag, ▲ ▼) = a layer order key at the playhead: from this frame on it is drawn in that order. Earlier frames keep theirs.</p>
      <div className="mk-sec">Layer order keys <span className="dim">{okeys.length ? "" : "none: one order for the whole animation"}</span></div>
      {okeys.length ? <div className="spr-keys mk-okeys">{okeys.map((k) => <span key={k.f} className={"spr-k" + (k.f === frame ? " now" : "")} data-f={k.f}><button onClick={() => S().setFrame(k.f)}>frame {k.f}</button><button className="x" title="Delete this key" onClick={() => S().setScene(removeKeys(S().doc.scene, [{ id: target, p: ORDER, f: k.f }]), "Delete layer order key")}>×</button></span>)}</div> : null}
      <div className="row"><button className="pri mk-okey" title="Key the order as it is now at the playhead (to hold it until the next change)" onClick={() => keyLayerOrder(target, group.children)}>◆ Key the order here</button>
        <button className="mk-oclear" disabled={!okeys.length} title="Remove every layer order key: the order now stays for the whole animation" onClick={() => S().setScene(removeKeys(S().doc.scene, okeys.map((k) => ({ id: target, p: ORDER, f: k.f }))), "Remove layer order keys")}>Remove all keys</button></div>
      <p className="dim">The same order shows in the <button className="linkish" onClick={() => wm.open("lmgr", false)}>🗂 Layer Manager</button>; while keys exist, reordering there keys too.</p>
    </>)}
  </div>;
}
