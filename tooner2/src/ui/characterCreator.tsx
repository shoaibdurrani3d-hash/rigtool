// Character Creator window (Character › Body › 🧑 Character Creator), step C2: full screen over the app, like the Face Creator. The body is
// made with sliders (style preset, proportions, body, arms & legs, hands, shoes, top, bottom, line) and drawn live in the 5 key views.
// C3: ➕ New character = a stick person rig built from the body; ✔ Apply = the body on the picked character (a Face Creator head is kept).
// The body's sliders stay on the character, so opening the creator with it picked edits the same body.
import { useEffect, useRef } from "react";
import { create } from "zustand";
import type { BodyParams } from "../core/bodyCreator";
import type { FaceParams } from "../core/faceCreator";
import { CC_CSS, CC_HTML, mountCharacterCreator } from "./characterCreatorUI";
import { openGuide } from "./guideView";
import { useApp } from "./store";
import { PRESETS, addBodyChar, applyBody, bodyParamsOf } from "../core/bodyCreator";
import { openFaceFor, pickedChar } from "./faceCreator";
import { openComposer } from "./composerWindow";
import { faceOf } from "../core/composer";
import { setFace } from "../core/bodyCreator";
import { applyPose } from "../core/anim";
import { rigOf } from "../core/rig";

const S = () => useApp.getState();
function spot(): [number, number] { const s0 = S().doc.scene, n = Object.values(s0.nodes).filter((q) => rigOf(q) && !q.parent).length; return [s0.frame.w / 2 + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 260, s0.frame.h * 0.85]; }

export const useCharacterCreator = create<{ open: boolean; P: BodyParams | null }>(() => ({ open: false, P: null }));
/** Open the Character Creator (optionally on a body's slider values). */
export function openCharacterCreator(P: BodyParams | null = null) { useCharacterCreator.setState({ open: true, P }); }
export const closeCharacterCreator = () => useCharacterCreator.setState({ open: false });

let styled = false;
export function CharacterCreatorWindow() {
  const { open, P } = useCharacterCreator(), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || !box.current) return;
    // its own sealed style space (Shadow DOM), as the Face Creator: the app's panel styles cannot reach the window's controls
    if (!styled) { const st = document.createElement("style"); st.dataset.ccx = "1"; st.textContent = "[data-cc-window]{position:fixed;inset:0;z-index:950}body:has([data-cc-window]) .guide-bg{z-index:1000}"; document.head.appendChild(st); styled = true; }
    const sh = box.current.shadowRoot ?? box.current.attachShadow({ mode: "open" });
    sh.innerHTML = `<style>${CC_CSS}</style><div class="ccx">${CC_HTML}</div>`;
    const cid = pickedChar(), sc0 = S().doc.scene, name = cid ? sc0.nodes[cid]?.name ?? "" : "";
    const onNew = (B: BodyParams) => { const [x, y] = spot(), r = addBodyChar(S().doc.scene, x, y, B, B.name || "Character"); S().setScene(applyPose(r.scene, S().frame), "Character Creator: new character"); S().select([r.id]); S().say("New character " + (B.name || "") + ": rigged (library motions, 360 Turn)"); closeCharacterCreator(); };
    const onApply = (B: BodyParams) => { const s0 = S().doc.scene; if (!cid || !s0.nodes[cid]) return; S().setScene(applyPose(applyBody(s0, cid, B), S().frame), "Character Creator: body on " + name); S().select([cid]); S().say("New body on " + name); closeCharacterCreator(); };
    // the body this character has, with the face it wears now (it may have been changed in the Face Creator or the Composer since)
    const own = bodyParamsOf(sc0, cid), wears = cid ? faceOf(sc0, cid) : null, P0 = P ?? (own ? structuredClone({ ...PRESETS[own.preset], ...own, style: { ...PRESETS[own.preset].style, ...own.style } }) : null); if (P0 && !P && wears) setFace(P0, wears);
    return mountCharacterCreator(sh.querySelector(".ccx") as HTMLElement, { P: P0, openFace: (F: FaceParams | null, done: (F: FaceParams) => void) => openFaceFor(F, "✔ Use this face", done), onMode: () => { closeCharacterCreator(); openComposer(); }, onClose: closeCharacterCreator, guide: () => openGuide("ch-charcreator"), onNew, onApply, applyLabel: cid ? "✔ Apply to " + name : "", applyName: name });
  }, [open, P]);
  if (!open) return null;
  return <div ref={box} data-cc-window="1" />;
}
