// Phase 0.5 step 6 (owner 2026-12-20 "select any part of any object at any moment and move / scale it"; approved mockup panel 2):
//   * click on a character = the PART under the mouse (hand_R, head...) - also on a posed / animated character, in every step, 2D and 3D;
//   * Alt+click = the whole character; Ctrl+click = the single shape (as before); other objects: their top group (as before);
//   * Tab = one level up (shape -> its part -> the part of the parent bone ... -> the character), Shift+Tab = back down;
//   * hover = the outline of what a click would pick (blue), drawn by the canvas overlay (Viewport) and the 3D view.
// What is picked is an ordinary selection: G / R / S, the Properties tab and the tools work on it (core/rigEdit keeps part edits).
import { create } from "zustand";
import { useApp } from "./store";
import { clickTarget } from "../core/doc";
import { charOf, partOf, rigOf } from "../core/rig";
import type { Id, Scene } from "../core/types";

export const usePick = create<{ hover: Id[] }>(() => ({ hover: [] }));
export const setHover = (ids: Id[]) => { const h = usePick.getState().hover; if (h.length === ids.length && h.every((q, i) => q === ids[i])) return false; usePick.setState({ hover: ids }); return true; };

let lastHit: Id | null = null;      // the shape last clicked (Shift+Tab from the character goes back down to its part)
// what a click on shape `hit` picks
export function pickIds(sc: Scene, hit: Id, o: { alt?: boolean; deep?: boolean }): Id[] {
  lastHit = hit;
  if (o.deep) return clickTarget(sc, hit, true);
  const ch = charOf(sc, hit);
  if (ch) { if (o.alt) return [ch.id]; const p = partOf(sc, hit); return [p?.id ?? ch.id]; }
  return clickTarget(sc, hit, false);
}
// one level up: a shape -> its part; a part -> the part on the parent bone (hand -> forearm -> upper arm -> body) -> the character;
// not in a character: the group it is in. null = at the top
export function levelUp(sc: Scene, id: Id): Id | null {
  const n = sc.nodes[id]; if (!n) return null;
  const ch = charOf(sc, id);
  if (!ch) return n.parent && sc.nodes[n.parent] ? n.parent : null;
  if (ch.id === id) return null;
  const part = partOf(sc, id); if (part && part.id !== id) return part.id;
  const r = rigOf(ch)!, rp = r.parts.find((p) => p.node === id); let b = rp ? r.bones.find((x) => x.id === rp.bone) : undefined;
  for (let d = 0; b?.parent && d < 64; d++) {
    const pb = r.bones.find((x) => x.id === b!.parent); if (!pb) break;
    const pp = r.parts.find((p) => p.bone === pb.id && p.node !== id && sc.nodes[p.node]?.parent === ch.id); if (pp) return pp.node;
    b = pb;
  }
  return ch.id;
}
const nameOf = (sc: Scene, id: Id) => sc.nodes[id]?.name || id;
const down: { from: Id; to: Id }[] = [];      // the Tab steps taken (Shift+Tab walks them back)
export function stepUp(): boolean {
  const s = useApp.getState(), sc = s.doc.scene, cur = s.selection[0]; if (s.selection.length !== 1 || !cur) return false;
  const up = levelUp(sc, cur); if (!up) return false;
  down.push({ from: cur, to: up }); if (down.length > 64) down.shift();
  s.select([up]); s.say(`Picked ${nameOf(sc, up)} (Tab = one level up, Shift+Tab = back down)`); return true;
}
export function stepDown(): boolean {
  const s = useApp.getState(), sc = s.doc.scene, cur = s.selection[0]; if (s.selection.length !== 1 || !cur) return false;
  while (down.length && down[down.length - 1].to !== cur) down.pop();
  let to: Id | null = down.pop()?.from ?? null;
  if (!to && lastHit && sc.nodes[lastHit]) {      // no steps to walk back: from the character / a part down toward the shape last clicked
    const chain: Id[] = []; for (let q: Id | null = lastHit; q; q = levelUp(sc, q)) { if (q === cur) break; chain.push(q); if (chain.length > 64) break; }
    if (chain.length && levelUp(sc, chain[chain.length - 1]) === cur) to = chain[chain.length - 1];
  }
  if (!to || !sc.nodes[to]) return false;
  s.select([to]); s.say(`Picked ${nameOf(sc, to)} (Shift+Tab = down, Tab = up)`); return true;
}
// Tab / Shift+Tab on the canvas (capture: before the Character mode's Tab = Object / Edit switch, which still works at the character level)
if (typeof window !== "undefined") window.addEventListener("keydown", (e) => {
  if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey) return;
  const t = e.target as HTMLElement | null, typing = !!t && (t.tagName === "TEXTAREA" || t.isContentEditable || (t.tagName === "INPUT" && !/^(range|checkbox|radio|button|color|file)$/.test((t as HTMLInputElement).type)));
  if (typing || document.querySelector(".ced-bg")) return;
  const s = useApp.getState(), cur = s.selection[0]; if (!cur || s.selection.length !== 1) return;
  const sc = s.doc.scene, ch = charOf(sc, cur); if (!ch) return;
  if (e.shiftKey ? stepDown() : ch.id !== cur && stepUp()) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
