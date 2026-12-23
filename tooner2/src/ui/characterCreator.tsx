// Character Creator window (Character › Body › 🧑 Character Creator), step C2: full screen over the app, like the Face Creator. The body is
// made with sliders (style preset, proportions, body, arms & legs, hands, shoes, top, bottom, line) and drawn live in the 5 key views.
// ✔ Apply / ➕ New character come with the rig in C3; until then 💾 Save keeps the body (its slider values) as a file.
import { useEffect, useRef } from "react";
import { create } from "zustand";
import type { BodyParams } from "../core/bodyCreator";
import { CC_CSS, CC_HTML, mountCharacterCreator } from "./characterCreatorUI";
import { openGuide } from "./guideView";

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
    return mountCharacterCreator(sh.querySelector(".ccx") as HTMLElement, { P, onClose: closeCharacterCreator, guide: () => openGuide("ch-charcreator") });
  }, [open, P]);
  if (!open) return null;
  return <div ref={box} data-cc-window="1" />;
}
