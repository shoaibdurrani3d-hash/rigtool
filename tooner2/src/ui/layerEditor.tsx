// 3D-8 ⧉ Layer Editor (Alt+L; mockup tests/browser/mockups-3d8-layers.html; Cartoon Animator's Layer Editor): the rigged character's
// parts in the order they are drawn at the playhead (front at the top), "auto" or held by a layer key; Send to Front / Back, Move to Top /
// Bottom, Release, Release All, drag a row = exactly there. Every change is a layer key ("rig.lay", core/layerKeys.ts); Move the whole limb
// (on) moves an arm with its hand, a leg with its foot.
import { useState } from "react";
import { create } from "zustand";
import { useApp } from "./store";
import { rigOf } from "../core/rig";
import { describeLay, heldBy, keyLay, layerMove, limbParts, placeValue, type LayOp } from "../core/layerKeys";
import type { Id, Scene, SceneNode } from "../core/types";
import { GuideButton } from "./guideView";
import { register } from "./shortcuts";
import { wm } from "./editorWindows";
import { mkeChar } from "./rigKeyEditor";

const S = () => useApp.getState();
export const useLAY = create<{ whole: boolean }>(() => ({ whole: (() => { try { return localStorage.getItem("t2.layWhole") !== "0"; } catch { return true; } })() }));
const colorOf = (s: Scene, id: Id): string => { const w = (q: SceneNode | undefined): string | null => { if (!q) return null; if (q.kind === "shape") { const f = q.fill; return f && f.type === "solid" && q.visible ? f.color : null; } if (q.kind === "group") for (const c of q.children) { const v = w(s.nodes[c]); if (v) return v; } return null; }; return w(s.nodes[id]) ?? "#888"; };
const opName = (s: Scene, op: string) => (op === "top" ? "⤒ Top" : op === "bottom" ? "⤓ Bottom" : op.startsWith("above=") ? "▲ in front of " + (s.nodes[op.slice(6)]?.name ?? "?") : op.startsWith("below=") ? "▼ behind " + (s.nodes[op.slice(6)]?.name ?? "?") : op);
export function LayerEditorPanel() {
  const sc = useApp((s) => s.doc.scene), frame = useApp((s) => s.frame), sel = useApp((s) => s.selection), whole = useLAY((q) => q.whole), [drag, setDrag] = useState<Id | null>(null);
  const char = mkeChar(sc), r = char ? rigOf(sc.nodes[char]) : null, n = char ? sc.nodes[char] : null;
  if (!char || !r || !n || n.kind !== "group") return <div className="lay-win"><p className="ced-p">Select a character (or one of its parts) to key its drawing order.</p></div>;
  const kids = n.children, front = [...kids].reverse(), picked = sel.find((q) => kids.includes(q)) ?? null, grp = picked ? (whole ? limbParts(r, picked) : [picked]) : [];
  const tr = sc.anim?.tracks[char]?.["rig.lay"] ?? [], here = tr.find((k) => k.f === frame), next = tr.find((k) => k.f > frame);
  const act = (op: LayOp) => { if (!picked) { S().say("Pick a part first (click its row or the part on the canvas)"); return; } const o = layerMove(S().doc.scene, char, picked, op, S().frame, whole); if (o.err) { S().say(o.err); return; } S().setScene(o.scene, `Layer key: ${sc.nodes[picked]?.name} ${op} at ${S().frame}`); };
  const drop = (target: Id) => { const p = drag; setDrag(null); if (!p || p === target) return; const g = whole ? limbParts(r, p) : [p], order = kids.filter((k) => !g.includes(k)), at = order.indexOf(target) + 1;      // dropped on a row = just in front of it
    S().setScene(keyLay(S().doc.scene, char, S().frame, placeValue(S().doc.scene, char, p, at, whole)), `Layer key: ${sc.nodes[p]?.name} placed at ${S().frame}`); S().select([p]); };
  return <div className="lay-win" data-lay={char}>
    <div className="row"><p className="dim lay-note">Top of the list = in front. Pick a part (here or on the canvas), then a button = a <b>layer key</b> at the playhead.</p><GuideButton id="ch-layer" /></div>
    <div className="lay-list" onPointerLeave={() => setDrag(null)}>{front.map((id) => { const h = heldBy(r, id), on = grp.includes(id);
      return <div key={id} className={"lay-row" + (on ? " on" : "") + (drag && drag !== id ? " drop" : "")} data-layrow={sc.nodes[id]?.name} title={h ? "Held by a layer key: " + opName(sc, h) : "auto: Tooner's own order"}
        onPointerDown={(e) => { if (e.button !== 0) return; S().select([id]); setDrag(id); }} onPointerUp={() => (drag && drag !== id ? drop(id) : setDrag(null))}>
        <span className="lay-grip">⠿</span><span className="lay-sw" style={{ background: colorOf(sc, id) }} />{sc.nodes[id]?.name}<span className={"lay-st" + (h ? " k" : "")}>{h ? opName(sc, h) : "auto"}</span></div>; })}</div>
    <div className="lay-btns">
      <button className="mini" data-layb="front" onClick={() => act("front")}>▲ Send to Front</button><button className="mini" data-layb="back" onClick={() => act("back")}>▼ Send to Back</button>
      <button className="mini" data-layb="top" onClick={() => act("top")}>⤒ Move to Top</button><button className="mini" data-layb="bottom" onClick={() => act("bottom")}>⤓ Move to Bottom</button>
      <button className="mini" data-layb="release" onClick={() => act("release")}>↺ Release</button><button className="mini" data-layb="releaseall" onClick={() => S().setScene(keyLay(S().doc.scene, char, S().frame, ""), `Layer keys: Release All at ${S().frame}`)}>↺ Release All</button>
    </div>
    <label className="mke-ck lay-whole"><input type="checkbox" data-lay="whole" checked={whole} onChange={(e) => { useLAY.setState({ whole: e.target.checked }); try { localStorage.setItem("t2.layWhole", e.target.checked ? "1" : "0"); } catch { /* */ } }} />Move the whole limb <i className="dim">(arm + hand, leg + foot together)</i></label>
    <p className="dim lay-note">Drag a row onto another = just in front of it (a key). <b>auto</b> = the order Tooner works out by itself (the view's order + limbs swinging in front / behind + 360 points). A key holds until the next layer key; Release = back to auto.</p>
    <p className="dim lay-foot">Frame {frame}: {here ? "a layer key - " : ""}{r.lay ? describeLay(sc, r.lay) : "all auto"}{next ? ` · next layer key at ${next.f}` : ""}</p>
  </div>;
}
export const openLayers = () => wm.open("lay", false);
for (const m of ["character", "animate"]) register({ id: "lay." + m, label: "Layer Editor (layer keys)", scope: m, defaults: ["Alt+L"], run: openLayers });
