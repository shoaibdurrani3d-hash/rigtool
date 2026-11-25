// Global actions (every one has a customisable shortcut). Mode tools are registered by App when a mode loads (scope = that mode).
import { deleteSelection, duplicateNodes, newDoc, drawOrder, isLocked, reorder, type Order } from "../core/doc";
import { fromJSON, toJSON } from "../core/serialize";
import { openText, saveText, isDesktop } from "../platform";
import { MODES } from "../modes/registry";
import { register } from "./shortcuts";
import { useApp, vp } from "./store";

const S = () => useApp.getState();
export function fitFrame() {
  const s = S(), f = s.doc.scene.frame, z = Math.min((vp.w - 60) / f.w, (vp.h - 60) / f.h);
  s.setView({ cx: f.w / 2, cy: f.h / 2, zoom: Math.max(0.02, z) });
}
export function zoomBy(f: number) { const s = S(); s.setView({ zoom: Math.min(64, Math.max(0.02, s.view.zoom * f)) }); }

export async function saveDoc() {
  const s = S(), name = (s.doc.meta.name || "scene").replace(/[^\w.-]+/g, "_") + ".t2.json";
  const got = await saveText(name, toJSON(s.doc), isDesktop() ? s.fileName : null);
  if (got) useApp.setState({ dirty: false, fileName: got, message: "Saved " + got });
}
export async function openDoc() {
  const f = await openText();
  if (!f) return;
  try { const { doc, warnings } = fromJSON(f.text); S().loadDoc(doc, f.name); S().say("Opened " + f.name + (warnings.length ? ` (${warnings.length} warning(s): ${warnings[0]})` : "")); requestAnimationFrame(fitFrame); }
  catch (e) { S().say("Could not open: " + (e as Error).message); }
}

export function registerGlobalActions() {
  const g = (id: string, label: string, defaults: string[], run: () => void) => register({ id, label, scope: "global", defaults, run });
  g("undo", "Undo", ["Ctrl+Z"], () => S().undo());
  g("redo", "Redo", ["Ctrl+Shift+Z", "Ctrl+Y"], () => S().redo());
  g("save", "Save scene", ["Ctrl+S"], () => void saveDoc());
  g("open", "Open scene", ["Ctrl+O"], () => void openDoc());
  g("new", "New scene", ["Ctrl+Alt+N"], () => { if (!S().dirty || confirm("Discard the unsaved changes?")) { S().loadDoc(newDoc()); fitFrame(); } });
  g("delete", "Delete selected", ["Delete", "Backspace", "X"], () => { const s = S(); if (s.selection.length) s.setScene(deleteSelection(s.doc.scene, s.selection), "Delete"); });
  g("duplicate", "Duplicate selected", ["Ctrl+D"], () => { const s = S(); if (!s.selection.length) return; const r = duplicateNodes(s.doc.scene, s.selection); s.setScene(r.scene, "Duplicate"); s.select(r.ids); });
  g("selectAll", "Select all", ["Ctrl+A", "A"], () => { const s = S(); s.select(drawOrder(s.doc.scene).filter((n) => !isLocked(s.doc.scene, n.id)).map((n) => n.id)); });
  const order = (how: Order, label: string) => () => { const s = S(); if (!s.selection.length) return; const next = reorder(s.doc.scene, s.selection, how); if (next === s.doc.scene) { s.say("Locked layers do not move"); return; } s.setScene(next, label); s.say(label); };
  g("forward", "Bring forward (layer order)", ["Ctrl+]"], order("forward", "Bring forward"));
  g("backward", "Send backward (layer order)", ["Ctrl+["], order("backward", "Send backward"));
  g("front", "Bring to front", ["Ctrl+Shift+]"], order("front", "Bring to front"));
  g("back", "Send to back", ["Ctrl+Shift+["], order("back", "Send to back"));
  g("deselect", "Deselect / select tool", ["Escape"], () => { const s = S(); s.select([]); s.setTool("select"); });
  g("play", "Play / pause motion (wind, drift, twinkle)", ["K"], () => useApp.setState((s) => ({ playing: !s.playing })));
  g("frameAll", "Fit the frame in the view", ["Home"], fitFrame);
  g("zoomIn", "Zoom in", ["=", "+"], () => zoomBy(1.25));
  g("zoomOut", "Zoom out", ["-"], () => zoomBy(0.8));
  g("shortcuts", "Keyboard shortcuts…", ["Shift+?", "F1"], () => useApp.setState({ dialog: "shortcuts" }));
  MODES.forEach((m, i) => g("mode." + m.id, "Mode: " + m.label, ["Ctrl+" + (i + 1)], () => useApp.setState({ mode: m.id })));
}
