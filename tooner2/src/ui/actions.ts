// Global actions (every one has a customisable shortcut). Mode tools are registered by App when a mode loads (scope = that mode).
import { copyNodes, groupNodes, ungroupNodes, deleteSelection, duplicateNodes, newDoc, drawOrder, isLocked, pasteNodes, reorder, type Clip, type Order } from "../core/doc";
import { fromJSON, toJSON } from "../core/serialize";
import { openTexts, saveText, isDesktop } from "../platform";
import { MODES } from "../modes/registry";
import { detachItems } from "../gen/generate";
import { setSnap, snapOpts } from "./snap";
import { tl } from "./Timeline";
import { easeKeys, keyFrames, removeKeys } from "../core/anim";
import { register } from "./shortcuts";
import { useApp, vp } from "./store";
import { worldBox } from "./hit";
import { deletable } from "./createState";
import { partOwner } from "../core/charParts";
// the editor tools: Esc does not leave them (their own Esc only cancels what is in progress: a chain, a drag, a lasso)
export const EDITOR_TOOLS = new Set(["ffd", "fbones", "fpose", "spring", "cmask"]);

const S = () => useApp.getState();
export function fitFrame() {
  const s = S(), f = s.doc.scene.frame, z = Math.min((vp.w - 60) / f.w, (vp.h - 60) / f.h);
  s.setView({ cx: f.w / 2, cy: f.h / 2, zoom: Math.max(0.02, z) });
}
/** the view on these objects (the selection when none are given): they fill the canvas with a margin. false = nothing to fit */
export function fitNodes(ids: string[] = S().selection, maxZoom = 3): boolean {
  const s = S(), sc = s.doc.scene; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (id: string, d = 0) => { const n = sc.nodes[id]; if (!n || !n.visible || d > 40) return; if (n.kind === "shape") { const b = worldBox(sc, n); if (Number.isFinite(b.x0 + b.x1 + b.y0 + b.y1)) { x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); } } else if (n.kind === "group") n.children.forEach((c) => walk(c, d + 1)); };
  ids.forEach((q) => walk(q)); if (!(x1 > x0) || !(y1 > y0)) return false;
  const z = Math.min((vp.w * 0.84) / (x1 - x0), (vp.h * 0.84) / (y1 - y0), maxZoom); s.setView({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, zoom: Math.max(0.02, z) }); return true;
}
/** a new character on a canvas that holds only characters: the view goes to them (it was a small figure in a big empty frame) */
export function viewOnChars() { const sc = S().doc.scene, tops = sc.root.filter((q) => sc.nodes[q]); if (!tops.length || !tops.every((q) => !!(sc.nodes[q].extra as { rig?: unknown } | undefined)?.rig)) return; requestAnimationFrame(() => fitNodes(tops, 1.6)); }
export function zoomBy(f: number) { const s = S(); s.setView({ zoom: Math.min(64, Math.max(0.02, s.view.zoom * f)) }); }

// ---- files: several open at once (tabs); copy / paste works between them
export async function saveDoc(as = false): Promise<boolean> {
  const s = S(), name = (s.doc.meta.name || "scene").replace(/[^\w.-]+/g, "_") + ".t2.json";
  const got = await saveText(name, toJSON(s.doc), isDesktop() && !as ? s.fileName : null);
  if (got) { const nm = got.split(/[\\/]/).pop()!.replace(/\.t2\.json$|\.json$/, ""); useApp.setState((st) => ({ dirty: false, fileName: got, doc: { ...st.doc, meta: { ...st.doc.meta, name: nm } }, message: "Saved " + got })); }
  return !!got;
}
/** a copy of the open work under a name you pick (from the error card of a panel): never over the file itself */
export async function saveCopy(): Promise<void> { const s = S(), got = await saveText((s.doc.meta.name || "scene").replace(/[^\w.-]+/g, "_") + "_rescued.t2.json", toJSON(s.doc), null); if (got) s.say("Saved a copy: " + got); }
// ask with buttons (a small dialog); resolves with the button's label
export const askUser = (title: string, text: string, buttons: string[]) => new Promise<string>((resolve) => useApp.setState({ ask: { title, text, buttons, resolve: (b) => { useApp.setState({ ask: null }); resolve(b); } } }));
const blank = () => { const s = S(); return !s.dirty && !s.fileName && !s.doc.scene.root.length; };
export function newFile() { S().newTab(newDoc("Untitled " + (S().tabs.length + 1))); requestAnimationFrame(fitFrame); }
export async function openDoc() {
  const files = await openTexts(true);
  for (const f of files) {
    try {
      const { doc, warnings } = fromJSON(f.text), nm = f.name.split(/[\\/]/).pop()!.replace(/\.t2\.json$|\.json$/, "");
      const older = Object.values(doc.scene.nodes).some((n) => n.name === "head_back" || !!(n.extra as { faceCreator?: object } | undefined)?.faceCreator);      // (heads made before 2026-12-31: one drawing that turns, in place of a front, a side and two backs)
      const d = { ...doc, ...(older ? { scene: await import("../core/composer").then((C) => C.irisLayersToo(C.drawnFacesToo(C.sideHeadsToo(doc.scene)))) } : {}), meta: { ...doc.meta, name: nm || doc.meta.name } };
      if (Object.values(d.scene.nodes).some((n) => { const q = n.extra as { dexter?: unknown; body?: unknown } | undefined; return q?.dexter !== undefined || !!q?.body; })) d.scene = (await import("../core/dexter/toRig")).joinOld(d.scene);      // (bodies made before 2026-12-31: the neck and the shirt bend with the bones next to them)
      const open = S().snapTabs().findIndex((t) => t.fileName === f.name && isDesktop());
      if (open >= 0) { S().switchTab(open); continue; }      // already open: just show it
      if (blank()) S().loadDoc(d, f.name); else S().newTab(d, f.name);
      S().say("Opened " + nm + (warnings.length ? ` (${warnings.length} warning(s): ${warnings[0]})` : ""));
    } catch (e) { S().say("Could not open " + f.name + ": " + (e as Error).message); }
  }
  if (files.length) requestAnimationFrame(fitFrame);
}
// close a tab; unsaved changes: Save / Don't save / Cancel. Returns false when cancelled.
export async function closeFile(i = S().active): Promise<boolean> {
  const t = S().snapTabs()[i]; if (!t) return true;
  if (t.dirty) {
    S().switchTab(i);
    const a = await askUser("Save changes?", `"${t.doc.meta.name}" has unsaved changes.`, ["Save", "Don't save", "Cancel"]);
    if (a === "Cancel") return false;
    if (a === "Save" && !(await saveDoc())) return false;
  }
  S().closeTab(S().snapTabs().findIndex((q) => q.id === t.id));
  return true;
}
// before the app closes: every unsaved file asks (true = go ahead and close)
export async function confirmQuit(): Promise<boolean> {
  const { dropWork } = await import("./recover"), dirty = S().snapTabs().filter((t) => t.dirty);      // closed the normal way: no copy is kept for the next start
  if (!dirty.length) { await dropWork(); return true; }
  const a = await askUser("Save changes before closing?", dirty.length === 1 ? `"${dirty[0].doc.meta.name}" has unsaved changes.` : `${dirty.length} files have unsaved changes: ${dirty.map((t) => t.doc.meta.name).join(", ")}.`, ["Save all", "Don't save", "Cancel"]);
  if (a === "Cancel") return false;
  if (a === "Don't save") { await dropWork(); return true; }
  for (const t of dirty) { const i = S().snapTabs().findIndex((q) => q.id === t.id); S().switchTab(i); if (!(await saveDoc())) return false; }
  await dropWork(); return true;
}
// Group (Ctrl+G): generated items in the selection become plain shapes first (a generator can be grouped whole)
export function groupSel() {
  const s = S(); if (!s.selection.length) { s.say("Select what to group"); return; }
  if (s.selection.some((id) => partOwner(s.doc.scene, id))) { s.say("Parts of a character stay on their bones, so they are not grouped. Shift+click picks several to move together"); return; }
  let sc = s.doc.scene; const ids: string[] = [], byGen = new Map<string, Set<number>>();
  for (const id of s.selection) { const n = sc.nodes[id]; if (n?.kind === "shape" && n.gi !== undefined && n.parent) { if (!byGen.has(n.parent)) byGen.set(n.parent, new Set()); byGen.get(n.parent)!.add(n.gi); } else if (n) ids.push(id); }
  for (const [gid, gis] of byGen) { const r = detachItems(sc, gid, gis); sc = r.scene; ids.push(...r.groups); }
  const r = groupNodes(sc, ids); if (!r.id) { s.say("Nothing to group (locked?)"); return; }
  s.setScene(r.scene, "Group"); s.select([r.id]); s.say(`Grouped ${ids.length} item(s) (Ctrl+Shift+G ungroups)`);
}
// Ungroup (Ctrl+Shift+G): the selected groups (or the groups of the selected shapes) open up; a generator becomes plain shapes
export function ungroupSel() {
  const s = S(), sc = s.doc.scene, gs = new Set<string>();
  if (s.selection.some((id) => partOwner(sc, id))) { s.say("This is a part of a character: ungrouping would take its drawing off the bone. Double-click it to change its shapes"); return; }
  for (const id of s.selection) { const n = sc.nodes[id]; if (n?.kind === "group") gs.add(id); else if (n?.parent && sc.nodes[n.parent]?.kind === "group") gs.add(n.parent); }
  if (!gs.size) { s.say("Select a group to ungroup"); return; }
  const r = ungroupNodes(sc, [...gs]); if (r.scene === sc) { s.say("Nothing to ungroup (locked?)"); return; }
  s.setScene(r.scene, "Ungroup"); s.select(r.ids);
}
let clip: Clip | null = null, clipAt = 0, backAt = 0; if (typeof window !== "undefined") window.addEventListener("focus", () => { backAt = Date.now(); });
export function copySel(cut = false) { const s = S(), c = copyNodes(s.doc.scene, s.selection); if (!c) return; clip = c; clipAt = Date.now(); s.say(`${cut ? "Cut" : "Copied"} ${c.roots.length} item(s) - paste in any open file (Ctrl+V)`); if (cut) s.setScene(deleteSelection(s.doc.scene, deletable(s.doc.scene, s.selection)), "Cut"); }
export function pasteClip(inPlace = false) { const s = S(); if (!clip) { s.say("Nothing copied yet"); return; } const r = pasteNodes(s.doc.scene, clip, inPlace ? 0 : 20, inPlace ? 0 : 20); s.setScene(r.scene, "Paste"); s.select(r.ids); }

// Ctrl+V: a picture from outside (a browser, a paint program) comes in as a picture; else what was copied here. The picture wins when you were in
// another program after the last copy here. (The browser hands pictures over in its paste event, which follows the key.)
let waitPaste = 0;
function pasteAny() { window.clearTimeout(waitPaste); waitPaste = window.setTimeout(() => { waitPaste = 0; pasteClip(); }, 150); }
if (typeof window !== "undefined") window.addEventListener("paste", (e) => { if (!waitPaste) return; window.clearTimeout(waitPaste); waitPaste = 0; const pics = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/")); if (!pics.length || (clip && clipAt > backAt)) { pasteClip(); return; }
  if (document.querySelector(".aiv")) void import("./aiViews").then((m) => m.takePictures(pics)); else void import("./importArt").then((m) => m.importFiles(pics)); });

export function registerGlobalActions() {
  const g = (id: string, label: string, defaults: string[], run: () => void) => register({ id, label, scope: "global", defaults, run });
  g("undo", "Undo", ["Ctrl+Z"], () => S().undo());
  g("redo", "Redo", ["Ctrl+Shift+Z", "Ctrl+Y"], () => S().redo());
  g("save", "Save file", ["Ctrl+S"], () => void saveDoc());
  g("saveAs", "Save file as…", ["Ctrl+Shift+S"], () => void saveDoc(true));
  g("open", "Open file(s) (each in a tab)", ["Ctrl+O"], () => void openDoc());
  g("new", "New file (new tab)", ["Ctrl+N", "Ctrl+Alt+N"], newFile);
  g("closeFile", "Close file (tab)", ["Ctrl+W"], () => void closeFile());
  g("nextFile", "Next file tab", ["Ctrl+PageDown"], () => { const s = S(); s.switchTab((s.active + 1) % s.tabs.length); });
  g("prevFile", "Previous file tab", ["Ctrl+PageUp"], () => { const s = S(); s.switchTab((s.active + s.tabs.length - 1) % s.tabs.length); });
  g("copy", "Copy (also to another open file)", ["Ctrl+C"], () => copySel());
  g("cut", "Cut", ["Ctrl+X"], () => copySel(true));
  g("paste", "Paste", ["Ctrl+V"], pasteAny);
  g("pasteInPlace", "Paste in place", ["Ctrl+Shift+V"], () => pasteClip(true));
  g("recolor", "Recolor the selection (or the whole scene)", [], () => useApp.setState({ dialog: "recolor" }));
  g("timeline", "Timeline on / off", ["Shift+T", "F3"], () => useApp.setState((st) => ({ timeline: !st.timeline })));
  g("easyEase", "Easy ease the selected keys", ["F9"], () => { const s = S(); if (tl.sel.length) s.setScene(easeKeys(s.doc.scene, tl.sel, "ease"), "Easy ease"); else s.say("Select keyframes in the timeline first"); });
  g("frameFirst", "Go to the first frame", [], () => S().setFrame(0));
  g("frameLast", "Go to the last frame", [], () => S().setFrame(S().doc.scene.anim?.frames ?? 0));
  g("frameNext", "Next frame", ["."], () => S().setFrame(S().frame + 1));
  g("framePrev", "Previous frame", [","], () => S().setFrame(S().frame - 1));
  g("keyNext", "Next keyframe", ["Shift+."], () => { const s = S(), f = keyFrames(s.doc.scene).find((q) => q > s.frame); if (f !== undefined) s.setFrame(f); });
  g("keyPrev", "Previous keyframe", ["Shift+,"], () => { const s = S(), f = [...keyFrames(s.doc.scene)].reverse().find((q) => q < s.frame); if (f !== undefined) s.setFrame(f); });
  g("depthView", "Depth view on / off", ["Ctrl+Shift+D"], () => useApp.setState((st) => ({ depthView: !st.depthView })));
  g("snap", "Snapping on / off", ["Ctrl+;"], () => { setSnap({ on: !snapOpts.on }); S().say("Snapping " + (snapOpts.on ? "on" : "off")); });
  g("group", "Group selected", ["Ctrl+G"], groupSel);
  g("ungroup", "Ungroup", ["Ctrl+Shift+G"], ungroupSel);
  g("delete", "Delete selected", ["Delete", "Backspace", "X"], () => { const s = S(); if (tl.sel.length && (tl.focus || s.timeline)) { const n = tl.sel.length; s.setScene(removeKeys(s.doc.scene, tl.sel), "Delete keys"); tl.sel = []; tl.clear(); s.say(`${n} key${n > 1 ? "s" : ""} deleted (the object stays)`); return; }      /* selected keys go, never the object */ const ids = deletable(s.doc.scene, s.selection); if (ids.length) s.setScene(deleteSelection(s.doc.scene, ids), "Delete"); else if (s.selection.length) s.say("A part of a character stays (nothing is deleted). To take it out of sight: its eye in Layers. To change it: 🧩 Part. The whole character: Alt+click it, then Delete"); });
  g("duplicate", "Duplicate selected", ["Ctrl+D"], () => { const s = S(); if (!s.selection.length) return; const r = duplicateNodes(s.doc.scene, s.selection); s.setScene(r.scene, "Duplicate"); s.select(r.ids); });
  g("selectAll", "Select all", ["Ctrl+A", "A"], () => { const s = S(); s.select(drawOrder(s.doc.scene).filter((n) => !isLocked(s.doc.scene, n.id)).map((n) => n.id)); });
  const order = (how: Order, label: string) => () => { const s = S(); if (!s.selection.length) return; const next = reorder(s.doc.scene, s.selection, how); if (next === s.doc.scene) { s.say("Locked layers do not move"); return; } s.setScene(next, label); s.say(label); };
  g("forward", "Bring forward (layer order)", ["Ctrl+]"], order("forward", "Bring forward"));
  g("backward", "Send backward (layer order)", ["Ctrl+["], order("backward", "Send backward"));
  g("front", "Bring to front", ["Ctrl+Shift+]"], order("front", "Bring to front"));
  g("back", "Send to back", ["Ctrl+Shift+["], order("back", "Send to back"));
  g("deselect", "Deselect / select tool", ["Escape"], () => { const s = S(); if (EDITOR_TOOLS.has(s.tool)) return; s.select([]); s.setTool("select"); });      // owner 2026-12-09: Esc never closes an editor (FFD, Bone / Spring Editor, Pose bones, Character Mask) - close it yourself
  g("play", "Play / pause motion (wind, drift, twinkle)", ["K"], () => useApp.setState((s) => ({ playing: !s.playing })));
  g("frameAll", "Fit the frame in the view", ["Home"], fitFrame);
  g("frameSel", "Fit the selection in the view", ["Shift+Home"], () => { if (!fitNodes()) S().say("Pick something first: Shift+Home fits the selection in the view"); });
  g("zoomIn", "Zoom in", ["=", "+"], () => zoomBy(1.25));
  g("zoomOut", "Zoom out", ["-"], () => zoomBy(0.8));
  g("shortcuts", "Keyboard shortcuts…", ["Shift+?", "F1"], () => useApp.setState({ dialog: "shortcuts" }));
  MODES.forEach((m, i) => g("mode." + m.id, "Mode: " + m.label, ["Ctrl+" + (i + 1)], () => useApp.setState({ mode: m.id })));
}
