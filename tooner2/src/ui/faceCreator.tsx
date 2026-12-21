// Face Creator window (Character › Face › 🙂 Face Creator): full screen over the app; the face is made with sliders (Human or Creature
// mode), bent per part with FFD, then ✔ Apply puts it on the character as named head layers (360-ready), or ➕ New character makes a
// stick person with it. The face's sliders stay on the head, so opening it on that character again edits the same face.
import { useEffect, useRef } from "react";
import { create } from "zustand";
import type { Id } from "../core/types";
import { useApp } from "./store";
import { rigOf } from "../core/rig";
import { addFaceCreatorChar, applyFace, canTakeFace, faceParamsOf } from "../core/faceCreator/toScene";
import type { FaceParams } from "../core/faceCreator";
import { FC_CSS, FC_HTML, mountFaceCreator } from "./faceCreatorUI";
import { openGuide } from "./guideView";

export const useFaceCreator = create<{ open: boolean; charId: Id | null }>(() => ({ open: false, charId: null }));
/** Open the Face Creator for this character (its own face if it was made here), or for a new character. */
export function openFaceCreator(charId: Id | null = null) { useFaceCreator.setState({ open: true, charId }); }
export const closeFaceCreator = () => useFaceCreator.setState({ open: false });
const S = () => useApp.getState();

/** The character the Face Creator works on: the selected rigged character (or the one a selected part belongs to). */
export function pickedChar(): Id | null {
  const s = S().doc.scene;
  for (let id of S().selection) { while (id) { const n = s.nodes[id]; if (!n) break; if (rigOf(n)) return id; id = n.parent as Id; } }
  return null;
}
function spot(): [number, number] { const s0 = S().doc.scene, n = Object.values(s0.nodes).filter((q) => rigOf(q) && !q.parent).length; return [s0.frame.w / 2 + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 260, s0.frame.h * 0.85]; }

let styled = false;
export function FaceCreatorWindow() {
  const { open, charId } = useFaceCreator(), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || !box.current) return;
    if (!styled) { const st = document.createElement("style"); st.dataset.fcx = "1"; st.textContent = FC_CSS; document.head.appendChild(st); styled = true; }
    const root = box.current; root.innerHTML = FC_HTML;
    const sc = S().doc.scene, target = charId && sc.nodes[charId] && canTakeFace(sc, charId) ? charId : null;
    const P0 = target ? faceParamsOf(sc, target) : null;
    const apply = (P: FaceParams) => {
      const s0 = S().doc.scene;
      if (target && s0.nodes[target]) { S().setScene(applyFace(s0, target, P), "Face Creator: apply face"); S().select([target]); S().say("Face on " + s0.nodes[target].name + ": named head layers, ready to turn (Face › 360 Head Creator)"); }
      else { const [x, y] = spot(), r = addFaceCreatorChar(s0, x, y, P, P.kind === "creature" ? "Creature" : "Face Creator character"); S().setScene(r.scene, "Face Creator: new character"); S().select([r.id]); S().say("New character with this face"); }
      closeFaceCreator();
    };
    const off = mountFaceCreator(root, {
      P: P0, onApply: apply, applyLabel: target ? "✔ Apply to " + sc.nodes[target].name : "✔ Make character",
      onNew: (P: FaceParams) => { const s0 = S().doc.scene, [x, y] = spot(), r = addFaceCreatorChar(s0, x, y, P, P.kind === "creature" ? "Creature" : "Face Creator character"); S().setScene(r.scene, "Face Creator: new character"); S().select([r.id]); S().say("New character with this face"); closeFaceCreator(); },
      onClose: closeFaceCreator, guide: () => openGuide("ch-facecreator"),
    });
    return off;
  }, [open, charId]);
  if (!open) return null;
  return <div className="fcx" ref={box} data-fc-window="1" />;
}
