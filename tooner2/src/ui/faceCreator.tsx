// Face Creator window (Character › Face › 🙂 Face Creator): full screen over the app; the face is made with sliders (Human or Creature
// mode), bent per part with FFD, then ✔ Apply puts it on the character as named head layers (360-ready), or ➕ New character makes a
// stick person with it. The face's sliders stay on the head, so opening it on that character again edits the same face.
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import type { Id } from "../core/types";
import { useApp } from "./store";
import { rigOf } from "../core/rig";
import { addFaceCreatorChar, addFaceObject, attachFace, faceParamsFor, fcFaceIn, fcHeadOf, targetOf, type FaceWhat } from "../core/faceCreator/toScene";
import { hasPutFace, putFace } from "../core/composer";
import type { FaceParams } from "../core/faceCreator";
import type { FcTurn } from "../core/faceCreator/turn";
import { setKey } from "../core/anim";
import { FC_CSS, FC_HTML, mountFaceCreator } from "./faceCreatorUI";
import { TURN_CSS } from "./faceTurnUI";
import { openGuide } from "./guideView";
import { FaceMaker } from "./faceMaker";

export const useFaceCreator = create<{ open: boolean; charId: Id | null; view?: "edit" | "turn"; face?: FaceParams; give?: { P: FaceParams | null; label: string; done: (P: FaceParams) => void } }>(() => ({ open: false, charId: null }));
/** Open the Face Creator for this object / character (its own face if it was made here), or with nothing picked. */
export function openFaceCreator(charId: Id | null = null, view: "edit" | "turn" = "edit") { useFaceCreator.setState({ open: true, charId, view, give: undefined, face: undefined }); }
/** Opened from the Composer: the face goes back to it, nothing on the canvas changes. */
export function openFaceFor(P: FaceParams | null, label: string, done: (P: FaceParams) => void) { useFaceCreator.setState({ open: true, charId: null, view: "edit", face: undefined, give: { P, label, done } }); }
export const closeFaceCreator = () => useFaceCreator.setState({ open: false });
const S = () => useApp.getState();

/** The character the Face Creator works on: the selected rigged character (or the one a selected part belongs to). */
function spot(): [number, number] { const s0 = S().doc.scene, n = Object.values(s0.nodes).filter((q) => rigOf(q) && !q.parent).length; return [s0.frame.w / 2 + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 260, s0.frame.h * 0.85]; }

/** Everything the window does with a face, for the character / object it was opened on. */
function jobs(charId: Id | null) {
  const sc = S().doc.scene, tg = targetOf(sc, charId), P0 = faceParamsFor(sc, charId);
  const had = tg.id ? (tg.kind === "object" ? fcFaceIn(sc, tg.id) : fcHeadOf(sc, tg.id) ?? fcFaceIn(sc, tg.id)) : null;
  const what0: FaceWhat = ((had && (sc.nodes[had].extra as { fcWhat?: FaceWhat }).fcWhat) || (tg.kind === "object" ? "features" : "head")) as FaceWhat;
  const newChar = (P: FaceParams) => { const s0 = S().doc.scene, [x, y] = spot(), r = addFaceCreatorChar(s0, x, y, P, P.kind === "creature" ? "Creature" : "Face Creator character"); S().setScene(r.scene, "Face Creator: new character"); S().select([r.id]); S().say("New character with this face"); closeFaceCreator(); };
  const apply = (P: FaceParams, what: FaceWhat) => {
    const s0 = S().doc.scene;
    if (tg.id && s0.nodes[tg.id]) {
      const fit = what === "head" && (tg.kind === "rig" || (tg.kind === "replace" && hasPutFace(s0, tg.id))), fs = fit ? putFace(s0, tg.id, P) : null, r = fs ? { scene: fs, face: fcHeadOf(fs, tg.id) } : attachFace(s0, tg.id, P, what); if (!r.face) { S().say("Could not put the face on " + tg.name + " (it has no visible shapes)"); return; }
      let sc = r.scene; const tk = (P.turn as FcTurn | undefined)?.take;
      if (tk && tk.hx.length > 1 && what === "head" && (tg.kind === "replace" || tg.kind === "rig")) {      // ● Record: the mouse turn as Head keys from the playhead
        const fps = sc.anim?.fps ?? 24, f0 = S().frame, n = Math.round((tk.hx.length / tk.fps) * fps);
        for (let i = 0; i <= n; i += 2) { const j = Math.min(tk.hx.length - 1, Math.round((i / fps) * tk.fps)); sc = setKey(setKey(sc, tg.id, "rig.hx", f0 + i, tk.hx[j]), tg.id, "rig.hy", f0 + i, tk.hy[j]); }
      }
      S().setScene(sc, "Face Creator: face on " + tg.name); S().select([r.face]); S().say("Face on " + tg.name + (what === "head" ? " (whole head)" : " (face only)") + ": named layers, it moves with it");
    } else { const v = S().view, r = addFaceObject(s0, v.cx, v.cy, P, what); S().setScene(r.scene, "Face Creator: face"); S().select([r.id]); S().say("The face is an object of its own: drag it onto anything, or pick an object and Apply again"); }
    closeFaceCreator();
  };
  return { tg, P0, what0, newChar, apply, label: tg.id ? "✔ Put on " + tg.name : "✔ Make face object" };
}
export function FaceCreatorWindow() { const { open, view } = useFaceCreator(); return !open ? null : view === "turn" ? <TurnWin /> : <EditWin />; }
/** the editor: the same screen as the bodies (ui/faceMaker.tsx) */
function EditWin() {
  const { charId, give, face } = useFaceCreator(), J = useRef(give ? null : jobs(charId)).current, [what, setWhat] = useState<FaceWhat>(J?.what0 ?? "head");
  if (give) return <FaceMaker P={give.P} label={give.label} onApply={(P) => { closeFaceCreator(); give.done(P); }} onClose={closeFaceCreator} />;
  return <FaceMaker P={face ?? J!.P0} name={J!.tg.name} label={J!.label} what={what} onWhat={setWhat} onApply={(P) => J!.apply(P, what)} onNew={J!.newChar} onTurn={(P) => useFaceCreator.setState({ view: "turn", face: P })} onClose={closeFaceCreator} />;
}
let styled = false;
/** 🔄 360 Turn of the face: its own page */
function TurnWin() {
  const { charId, face } = useFaceCreator(), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!box.current) return;
    // its own sealed style space (Shadow DOM): the app's panel styles (.row, .sw, .seg, buttons...) cannot reach the window's controls
    if (!styled) { const st = document.createElement("style"); st.dataset.fcx = "1"; st.textContent = "[data-fc-window]{position:fixed;inset:0;z-index:950}body:has([data-fc-window]) .guide-bg{z-index:1000}"; document.head.appendChild(st); styled = true; }
    const sh = box.current.shadowRoot ?? box.current.attachShadow({ mode: "open" }), J = jobs(charId);
    sh.innerHTML = `<style>${FC_CSS}${TURN_CSS}</style><div class="fcx">${FC_HTML}</div>`;
    return mountFaceCreator(sh.querySelector(".fcx") as HTMLElement, { P: face ?? J.P0, what: J.what0, onApply: J.apply, applyLabel: J.label, onNew: J.newChar, onClose: closeFaceCreator, guide: () => openGuide("ch-facecreator"), view: "turn", onEdit: (P: FaceParams) => useFaceCreator.setState({ view: "edit", face: P }) });
  }, [charId, face]);
  return <div ref={box} data-fc-window="1" />;
}
