// 🙂 Face Creator window: the editor (ui/faceMaker.tsx) and, one click away, the 360 Turn of the face being made. ✔ puts the face on the
// character as named head layers; opened on that character again it edits the same face.
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import type { Id } from "../core/types";
import { useApp } from "./store";
import { rigOf } from "../core/rig";
import { addFaceCreatorChar, addFaceObject, attachFace, faceParamsFor, fcFaceIn, fcHeadOf, targetOf, type FaceWhat } from "../core/faceCreator/toScene";
import { hasPutFace, putFace } from "../core/composer";
import { HUMAN_STARTS, type FaceParams } from "../core/faceCreator";
import type { FcTurn } from "../core/faceCreator/turn";
import { setKey } from "../core/anim";
import { FC_CSS, mountTurn, TURN_CSS } from "./faceTurnUI";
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
      S().setScene(sc, "Face Creator: face on " + tg.name, null, true); S().select([r.face]); S().say("Face on " + tg.name + (what === "head" ? " (whole head)" : " (face only)") + ": named layers, it moves with it");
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
const TURN_HEAD = `<div id="fc-top"><h1>🔄 360 Turn <small>of this face</small></h1><button data-tw="undo" title="Undo (Ctrl+Z)">↶</button><button data-tw="redo" title="Redo (Ctrl+Y)">↷</button><span style="flex:1"></span><button data-tw="edit" title="Back to the face: draw, sliders">🙂 Edit face</button><button class="on" data-tw="put" title="The face with its turn onto the character"></button><button data-tw="close" title="Close (Esc)">✕</button></div><div id="fc-main" style="display:none"></div>`;
/** 🔄 360 Turn of a face that is being made: its own page (the same window as Create › 🔄 Head 360, working on the face's settings) */
function TurnWin() {
  const { charId, face } = useFaceCreator(), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = box.current; if (!host) return; const sh = host.shadowRoot ?? host.attachShadow({ mode: "open" }), J = jobs(charId);      // its own sealed style space: the app's panel styles cannot reach it
    sh.innerHTML = `<style>${FC_CSS}${TURN_CSS}</style><div class="fcx">${TURN_HEAD}</div>`; const root = sh.querySelector(".fcx") as HTMLElement;
    let P: FaceParams = structuredClone(face ?? J.P0 ?? HUMAN_STARTS[0].p); const back: string[] = [], fwd: string[] = [], ui = mountTurn(root, { get: () => P, set: (q: FaceParams) => { P = q; }, push: () => { back.push(JSON.stringify(P)); fwd.length = 0; }, guide: () => openGuide("ch-turn360") });
    const step = (from: string[], to: string[]) => { const q = from.pop(); if (q) { to.push(JSON.stringify(P)); P = JSON.parse(q); ui.redraw(); } };
    const act: Record<string, () => void> = { undo: () => step(back, fwd), redo: () => step(fwd, back), edit: () => useFaceCreator.setState({ view: "edit", face: P }), put: () => J.apply(P, J.what0), close: closeFaceCreator };
    root.querySelectorAll<HTMLElement>("[data-tw]").forEach((b) => { b.onclick = () => act[b.dataset.tw!](); }); root.querySelector("[data-tw=put]")!.textContent = J.label; ui.show(true);
    const keys = (e: KeyboardEvent) => { const t = (e.composedPath()[0] ?? e.target) as HTMLElement, typing = t?.tagName === "INPUT" && !/^(range|checkbox)$/.test((t as HTMLInputElement).type); if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); act[e.key.toLowerCase() === "y" || e.shiftKey ? "redo" : "undo"](); return; } if (ui.key(e, typing)) { e.stopImmediatePropagation(); return; } if (e.key === "Escape") { e.stopImmediatePropagation(); closeFaceCreator(); return; } if (!typing) e.stopImmediatePropagation(); };
    window.addEventListener("keydown", keys, true); const ro = new ResizeObserver(() => ui.redraw()); ro.observe(root); (window as unknown as { __fcTurn?: unknown }).__fcTurn = () => ui.api;
    return () => { window.removeEventListener("keydown", keys, true); ro.disconnect(); ui.show(false); sh.innerHTML = ""; };
  }, [charId, face]);
  return <div ref={box} data-fc-window="1" style={{ position: "fixed", inset: 0, zIndex: 950 }} />;
}
