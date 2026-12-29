// K2a: the Character Editor's Create step draws on the REAL canvas (the same Viewport and tools), moved into the editor window while
// it is open (App shows no second one). This small module is shared by App, Viewport and the editor: is it on, which draft, which
// part new strokes go into; the display (only the draft, its live mirror, no environment) and the symmetry axis on the overlay.
import { rigOf } from "../core/rig";
import { create } from "zustand";
import { draftOf, withMirror } from "../core/charDraft";
import type { Id, Scene, ShapeNode } from "../core/types";

export const createHooks: { adopt: (() => void) | null } = { adopt: null };      // the Create step's "new strokes into the picked part" (async tools call it when their result lands)
export const useCreate = create<{ on: boolean; draft: Id | null; active: Id | null; views: boolean; char: Id | null; bg: string | null }>(() => ({ on: false, draft: null, active: null, views: false, char: null, bg: null }));      // views = K3: the Views step has the canvas (View Studio in the editor); bg = the page colour while drawing (not saved)
let memo: { sc: Scene | null; out: Scene; bg?: string | null } = { sc: null, out: null as unknown as Scene };
export function createDisplay(sc: Scene): Scene {
  const st = useCreate.getState(); if (!st.on || !st.draft) return sc;
  if (!sc.nodes[st.draft]) { const nodes = { ...sc.nodes }; for (const r of sc.root) if (nodes[r]) nodes[r] = { ...nodes[r], visible: false }; return { ...sc, nodes, lights: [], autoLights: false, ground: undefined, world: undefined, mods: undefined, sun: undefined }; }      // the draft undone away: still a clean slate, never the scene
  if (memo.sc === sc && memo.bg === st.bg) return memo.out;
  const nodes = { ...sc.nodes }; for (const r of sc.root) if (r !== st.draft && nodes[r]) nodes[r] = { ...nodes[r], visible: false };
  const out = withMirror({ ...sc, frame: st.bg ? { ...sc.frame, bg: st.bg } : sc.frame, nodes, lights: [], autoLights: false, ground: undefined, world: undefined, mods: undefined, sun: undefined, mapLight: undefined, lookBase: undefined }, st.draft);
  memo = { sc, out, bg: st.bg }; return out;
}
export function createOverlay(x: CanvasRenderingContext2D, px: number, sc: Scene, view: { cx: number; cy: number; zoom: number }, h: number) {
  const st = useCreate.getState(); if (!st.on || !st.draft) return; const d = draftOf(sc.nodes[st.draft]); if (!d?.sym) return;
  const y0 = view.cy - h / 2 / view.zoom, y1 = view.cy + h / 2 / view.zoom;
  x.save(); x.setLineDash([8 * px, 6 * px]); x.strokeStyle = "rgba(245,200,76,0.9)"; x.lineWidth = 1.5 * px; x.beginPath(); x.moveTo(d.axis, y0); x.lineTo(d.axis, y1); x.stroke(); x.restore();
}
// Delete / Cut while drawing: the draft and its part layers (Head, Body...) stay - only what was drawn inside them goes
export function deletable(sc: Scene, ids: Id[]): Id[] {
  const st = useCreate.getState(), top = st.on ? st.draft : st.views ? st.char : null;
  // the parts of a body of the Body Creator (and its head) are not deleted by a key press: without one of them the character is broken
  if (!top) return ids.filter((id) => { const p = sc.nodes[id]?.parent, r = p && (sc.nodes[p]?.extra as { body?: unknown } | undefined)?.body ? rigOf(sc.nodes[p]) : null; return !r || !r.parts.some((q) => q.node === id); });
  return ids.filter((id) => id !== top && !(sc.nodes[id]?.kind === "group" && sc.nodes[id]?.parent === top));
}
// clicks / box selection while Create is on: only the drawing (everything else is hidden there)
export function inCreate(s: Scene, id: Id): boolean {
  const st = useCreate.getState(), top = st.on ? st.draft : st.views ? st.char : null; if (!top) return true;
  for (let n = s.nodes[id]; n; n = n.parent ? s.nodes[n.parent] : (undefined as never)) if (n.id === top) return true;
  return false;
}
// K3: the Views step - only the character, the page colour chosen there, the view's reference picture behind it
export function onlyChar(sc: Scene, charId: Id, ref: ShapeNode | null): Scene {
  const st = useCreate.getState(), nodes = { ...sc.nodes }; for (const r of sc.root) if (r !== charId && nodes[r]) nodes[r] = { ...nodes[r], visible: false };
  if (ref) nodes[ref.id] = ref;
  return { ...sc, frame: st.bg ? { ...sc.frame, bg: st.bg } : sc.frame, nodes, root: ref ? [ref.id, ...sc.root] : sc.root, lights: [], autoLights: false, ground: undefined, world: undefined, mods: undefined, sun: undefined, mapLight: undefined, lookBase: undefined };
}
