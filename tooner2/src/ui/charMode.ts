// V2 (owner 2026-12-05, TOONER2_FEATURE_PLAN.md section 9 / V2): Character mode's canvas modes, like Blender.
//   Object = the whole character, no bones (move, size, turn, props) · Edit = one part at a time: the other parts of that character fade,
//   and shapes drawn while a part is chosen go INTO it (this view) · Pose = bones, IK handles, keys, the library · Face = the face rig.
// Each mode shows only its own tools (ToolDef.sub) and its own cards. Tab = Object <-> Edit, Ctrl+Tab = Pose. A tool key of another mode
// switches to that mode.
import { create } from "zustand";
import { useApp } from "./store";
import { activeMode } from "../modes/registry";
import type { ToolDef } from "../modes/registry";
import { charOf, nearestSlot, partOf, rigOf, viewSide } from "../core/rig";
import { adoptStrokes } from "../core/charViews";
import { faded, useStudio } from "./viewStudio";
import type { Id, Scene } from "../core/types";

export type CharMode = "object" | "edit" | "pose" | "face";
export const CHAR_MODES: [CharMode, string, string, string][] = [
  ["object", "⬚", "Object", "Object mode (Tab): the whole character - move, size, turn, props. No bones."],
  ["edit", "✎", "Edit", "Edit mode (Tab): one part at a time - its points, colours, details drawn on it. The other parts fade."],
  ["pose", "🦴", "Pose", "Pose mode (Ctrl+Tab): bones, IK handles, keys, the pose & animation library, the 3D stage."],
];
export const MAIN_TOOL: Record<CharMode, string> = { object: "select", edit: "direct", pose: "bones", face: "select" };
const LS = "t2.charMode";
const load = (): CharMode => { try { const v = localStorage.getItem(LS); return v === "edit" || v === "pose" || v === "face" ? v : "object"; } catch { return "object"; } };
// mode; char / part = the part being edited in Edit mode (stays chosen while you draw into it)
export const useCharMode = create<{ mode: CharMode; char: Id | null; part: Id | null }>(() => ({ mode: load(), char: null, part: null }));
const redraw = () => (window as unknown as { __t2redraw?: () => void }).__t2redraw?.();

// the tools a mode shows (tools without `sub` show in every mode)
export const toolsFor = (tools: ToolDef[], m: CharMode): ToolDef[] => tools.filter((t) => (!t.sub || t.sub.includes(m)) && (!t.studio || useStudio.getState().on));      // studio = only while the Character views studio is open
const subOf = (tool: string): string[] | null => activeMode()?.tools.find((t) => t.id === tool)?.sub ?? null;

export function setCharMode(m: CharMode) {
  const s = useApp.getState();
  useCharMode.setState({ mode: m, ...(m === "edit" ? pickPart(s.doc.scene, s.selection, null) : {}) }); try { localStorage.setItem(LS, m); } catch { /* */ }
  if (s.mode === "character" && s.tool !== MAIN_TOOL[m]) s.setTool(MAIN_TOOL[m]);      // the mode's main tool (Select / Edit points / Pose)
  redraw();
}
// Edit mode: the chosen part follows the selection (a part, or anything inside one); a new loose shape (just drawn) keeps the choice
function pickPart(sc: Scene, sel: Id[], keep: { char: Id | null; part: Id | null } | null): { char: Id | null; part: Id | null } {
  const id = sel[0], p = partOf(sc, id), c = charOf(sc, id);
  if (p && c) return { char: c.id, part: p.id };
  if (c) return { char: c.id, part: null };      // the whole character
  return keep ?? { char: null, part: null };
}
// what the canvas shows in Edit mode: the other parts of the chosen part's character at 25 %
export function editFade(sc: Scene, charId: Id | null, partId: Id | null, k = 0.25): Scene {
  const ch = charId ? sc.nodes[charId] : undefined; if (!ch || ch.kind !== "group" || !partId || !ch.children.includes(partId)) return sc;
  const nodes = { ...sc.nodes }; for (const c of ch.children) if (c !== partId && nodes[c]) nodes[c] = faded(nodes[c], k);
  return { ...sc, nodes };
}
export function charModeDisplay(sc: Scene): Scene {
  const cm = useCharMode.getState(); if (cm.mode !== "edit" || useApp.getState().mode !== "character" || useStudio.getState().on) return sc;
  return editFade(sc, cm.char, cm.part);
}

// ---- wiring (once, when Character mode loads) ----
const DRAW = new Set(["pen", "curve", "freehand", "paintbrush", "rect", "ellipse"]);
let wired = false, known: Set<Id> | null = null;
function adoptCheck() {      // shapes drawn while a part is chosen go into that part, only in this view (like the views studio)
  const s = useApp.getState(), cm = useCharMode.getState();
  if (s.mode !== "character" || cm.mode !== "edit" || useStudio.getState().on || !known) return;
  const sc = s.doc.scene, fresh = sc.root.filter((id) => !known!.has(id) && sc.nodes[id]?.kind === "shape");
  if (!fresh.length || !cm.part || !cm.char || !sc.nodes[cm.part] || !DRAW.has(s.tool)) return;
  const r = rigOf(sc.nodes[cm.char]); if (!r) return;
  const slot = nearestSlot(viewSide(r.view).a), out = adoptStrokes(sc, cm.char, cm.part, fresh, slot), nm = out.part ? out.scene.nodes[out.part]?.name : "the character";
  s.setScene(out.scene, `Drawing into ${nm}`); if (out.part !== cm.part) useCharMode.setState({ part: out.part });
  s.say(`${fresh.length} shape${fresh.length > 1 ? "s" : ""} added to ${nm} (they move with it; drawn in this view)`);
  known = new Set(Object.keys(useApp.getState().doc.scene.nodes));
}
export function wireCharMode() {
  if (wired || typeof window === "undefined") return; wired = true;
  const fit = () => { const s = useApp.getState(); if (s.mode !== "character" || !s.modeReady) return; const sub = subOf(s.tool), m = useCharMode.getState().mode; if (sub && !sub.includes(m)) s.setTool(MAIN_TOOL[m]); };
  fit();
  useApp.subscribe((a, b) => {
    if (a.mode !== "character") return;
    if (a.modeReady && (!b.modeReady || b.mode !== "character")) { fit(); return; }
    if (a.tool !== b.tool) { const sub = subOf(a.tool), m = useCharMode.getState().mode; if (sub && !sub.includes(m)) { useCharMode.setState({ mode: sub[0] as CharMode }); try { localStorage.setItem(LS, sub[0]); } catch { /* */ } redraw(); } }
    if (a.selection !== b.selection && useCharMode.getState().mode === "edit") {
      const cm = useCharMode.getState(), nx = pickPart(a.doc.scene, a.selection, cm);
      if (nx.part !== cm.part || nx.char !== cm.char) { useCharMode.setState(nx); redraw(); }
    }
  });
  window.addEventListener("pointerdown", () => { if (useCharMode.getState().mode === "edit") known = new Set(Object.keys(useApp.getState().doc.scene.nodes)); }, true);
  const later = () => setTimeout(adoptCheck, 40);
  window.addEventListener("pointerup", later); window.addEventListener("keyup", later);
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || e.altKey) return; const s = useApp.getState(); if (s.mode !== "character" || !s.modeReady) return;
    const t = e.target as HTMLElement | null, typing = !!t && (t.tagName === "TEXTAREA" || t.isContentEditable || (t.tagName === "INPUT" && !/^(range|checkbox|radio|button|color|file)$/.test((t as HTMLInputElement).type)));
    if (typing || document.querySelector(".ced-bg")) return;      // typing in a text box / the Character Editor open: Tab is not the mode switch
    e.preventDefault(); const m = useCharMode.getState().mode;
    setCharMode(e.ctrlKey || e.metaKey ? (m === "pose" ? "object" : "pose") : m === "edit" ? "object" : "edit");
  });
}

/** the character of the first picked thing */
export const charNow = (sc: Scene): Id | null => charOf(sc, useApp.getState().selection[0])?.id ?? null;
