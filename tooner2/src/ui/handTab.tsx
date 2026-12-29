// ✋ The Hand tab of the 3D motion window: how sprite hands follow a 3D motion (Auto Hand Flip, Palm Facing, Hand Flip).
import { useApp } from "./store";
import { rigOf } from "../core/rig";
import * as E from "../core/spriteEls";
import type { Id, Scene } from "../core/types";

const S = () => useApp.getState(), commit = (next: Scene, label: string) => S().setScene(next, label);
export function HandTab({ id }: { id: Id }) {
  const sc = useApp((s) => s.doc.scene), r = rigOf(sc.nodes[id]); if (!r) return null;
  const h = r.hand ?? {}, hands = E.handParts(sc, id), auto = h.auto !== false;
  if (!hands.length) return <p className="ced-p">This character has no hands.</p>;
  const set = (s: Scene, lbl: string) => commit(s, lbl);
  return <div className="m3-hand" data-m3hand="1">
    <p className="dim spr-note">{hands.some((p) => r.bh?.[p.node]) ? <>Bone hands: Auto Hand Flip picks the template (Palm Front / Up / Down) and the thumb's side from the 3D wrist.</> : <>{sc.nodes[id]?.name} has sprite hands: these work by switching the hand drawings.</>}</p>
    <label className="mke-ck m3-autohand"><input type="checkbox" data-m3ahf="1" checked={auto} onChange={(e) => set(E.setHand(S().doc.scene, id, (q) => ({ ...q, auto: e.target.checked })), e.target.checked ? "Auto Hand Flip on" : "Auto Hand Flip off")} />Auto Hand Flip <i className="dim">(default on)</i></label>
    <p className="dim spr-note">Follows the wrist in the 3D pose: palm toward the camera → <b>Palm</b>, back of the hand toward it → <b>Back</b>, edge on → the angle's drawing. No keys: a sprite key or a Hands Facing key still wins.</p>
    {hands.map((p) => { const o = h.p?.[p.node] ?? {}; return <div key={p.node} className="m3-handrow" data-m3hp={p.label}>
      <h5>{p.label}</h5>
      <div className="ced-row"><span>Palm Facing</span><span className="ced-seg"><button className={o.back ? "" : "on"} data-m3pf="front" onClick={() => set(E.setHandPart(S().doc.scene, id, p.node, "back", false), "Palm Facing: Front")}>Front (palm)</button><button className={o.back ? "on" : ""} data-m3pf="back" onClick={() => set(E.setHandPart(S().doc.scene, id, p.node, "back", true), "Palm Facing: Back")}>Back</button></span></div>
      <div className="ced-row"><span>Hand Flip</span><span className="ced-seg"><button className={o.flip ? "" : "on"} data-m3hf="down" onClick={() => set(E.setHandPart(S().doc.scene, id, p.node, "flip", false), "Hand Flip: fingers down")}>Fingers down</button><button className={o.flip ? "on" : ""} data-m3hf="up" onClick={() => set(E.setHandPart(S().doc.scene, id, p.node, "flip", true), "Hand Flip: fingers up")}>Fingers up</button></span></div>
    </div>; })}
    <p className="dim spr-note">Palm Facing Back = this hand's Palm and Back drawings trade places (art drawn the other way). Fingers up = the drawing mirrored about the wrist for the whole motion.</p>
  </div>;
}
