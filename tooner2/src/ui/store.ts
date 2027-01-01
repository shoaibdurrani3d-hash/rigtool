// App state (Zustand). The document is immutable; every edit goes through setScene (one undo step) or preview + commit (a drag = one step).
import { applyHolds } from "../core/holds";
import { springRigs } from "../core/partSpring";
import { applyRigs } from "../core/rig";
import { posePaths } from "../core/mods";
import { setFaceSetsListener } from "../core/face";
import { create } from "zustand";
import { newDoc } from "../core/doc";
import { newHistory, record, redo, undo, type History } from "../core/history";
import type { Doc, Id, Scene } from "../core/types";
import { applyPose, autoKey, focusRoots, rigAuto } from "../core/anim";
import { healParts } from "../core/charParts";
import { foldRigEdits } from "../core/rigEdit";
import { followPicked } from "../core/partOps";
import { applyFollow, rebaseFollow } from "../core/callout";
import type { View } from "../render/renderer";
import type { ModeId } from "../modes/registry";

// an open file (tab). The active tab's data lives in the top-level fields (doc, history, ...); the others are kept here.
export interface Tab { id: string; doc: Doc; history: History; dirty: boolean; fileName: string | null; selection: Id[]; view: View }
export interface Ask { title: string; text: string; buttons: string[]; resolve: (b: string) => void }
export interface AppState {
  tabs: Tab[];
  active: number;
  ask: Ask | null;
  newTab: (d: Doc, fileName?: string | null) => void;
  switchTab: (i: number) => void;
  closeTab: (i: number) => void;
  snapTabs: () => Tab[];
  doc: Doc;
  selection: Id[];
  mode: ModeId;
  modeReady: boolean;
  tool: string;
  view: View;
  history: History;
  dirty: boolean;
  fileName: string | null;
  message: string | null;
  dialog: "shortcuts" | "recolor" | null;
  depthView: boolean;      // the depth view under the canvas
  timeline: boolean;       // the timeline panel under the canvas
  story: boolean;          // the story / node editor under the canvas
  ghosts: { on: boolean; before: number; after: number; step: number; alpha: number };      // onion skin (timeline), drawn while paused
  frame: number;           // the playhead (A1); the scene holds the pose at this frame
  setFrame: (f: number) => void;
  showAt: (f: number) => void;      // playing: the picture BETWEEN two frames too (smooth on a 60 Hz screen); the playhead stays on whole frames
  fillColor: string;
  time: number;            // motion clock (seconds); wind / drift / twinkle are pure functions of it
  playing: boolean;
  lightSel: Id | null;     // the light being edited (Look & Light)
  setScene: (next: Scene, label: string, key?: string | null, noAutoKey?: boolean) => void;      // noAutoKey: the edit wrote its own keys (story Build)
  preview: (next: Scene) => void;
  commitFrom: (before: Scene, label: string) => void;
  select: (ids: Id[], mode?: "set" | "add" | "toggle" | "remove") => void;
  setTool: (t: string) => void;
  setView: (v: Partial<View>) => void;
  undo: () => void;
  redo: () => void;
  loadDoc: (d: Doc, fileName?: string | null) => void;
  say: (m: string | null) => void;
}

let tabSeq = 1, sayT: ReturnType<typeof setTimeout> | undefined;
const firstDoc = newDoc();
export const useApp = create<AppState>((set, get) => ({
  tabs: [{ id: "t1", doc: firstDoc, history: newHistory(), dirty: false, fileName: null, selection: [], view: { cx: 960, cy: 540, zoom: 0.5 } }],
  active: 0,
  ask: null,
  snapTabs: () => { const s = get(); return s.tabs.map((t, i) => (i === s.active ? { ...t, doc: s.doc, history: s.history, dirty: s.dirty, fileName: s.fileName, selection: s.selection, view: s.view } : t)); },
  newTab: (d, fileName = null) => { const s = get(), tabs = s.snapTabs(), t: Tab = { id: "t" + ++tabSeq, doc: d, history: newHistory(), dirty: false, fileName, selection: [], view: s.view }; set({ tabs: [...tabs, t], active: tabs.length, doc: d, history: t.history, dirty: false, fileName, selection: [] }); },
  switchTab: (i) => { const s = get(); if (i === s.active || !s.tabs[i]) return; const tabs = s.snapTabs(), t = tabs[i]; set({ tabs, active: i, doc: t.doc, history: t.history, dirty: t.dirty, fileName: t.fileName, selection: t.selection, view: t.view }); },
  closeTab: (i) => {
    const s = get(), tabs = s.snapTabs().filter((_, k) => k !== i);
    if (!tabs.length) { const d = newDoc(); tabs.push({ id: "t" + ++tabSeq, doc: d, history: newHistory(), dirty: false, fileName: null, selection: [], view: s.view }); }
    const a = Math.min(i < s.active ? s.active - 1 : i === s.active ? Math.max(0, i - 1) : s.active, tabs.length - 1), t = tabs[a];
    set({ tabs, active: a, doc: t.doc, history: t.history, dirty: t.dirty, fileName: t.fileName, selection: t.selection, view: t.view });
  },
  doc: firstDoc,
  selection: [],
  mode: "environment",
  modeReady: false,
  tool: "select",
  view: { cx: 960, cy: 540, zoom: 0.5 },
  history: newHistory(),
  dirty: false,
  fileName: null,
  message: null,
  dialog: null,
  depthView: false,
  timeline: false,
  story: false,
  ghosts: { on: false, before: 2, after: 2, step: 2, alpha: 0.35 },
  frame: 0,
  showAt: (f) => { const s = get(), A = s.doc.scene.anim; if (!A) return; const g = Math.max(0, Math.min(A.frames, f)); set({ frame: Math.floor(g), time: g / A.fps, doc: { ...s.doc, scene: applyPose(s.doc.scene, g, focusRoots(s.doc.scene)) } }); },
  setFrame: (f) => { const s = get(), A = s.doc.scene.anim, fr = Math.max(0, Math.round(A ? Math.min(A.frames, f) : f)); const scene = applyPose(s.doc.scene, fr, focusRoots(s.doc.scene)); set({ frame: fr, time: fr / (A?.fps ?? 24), doc: { ...s.doc, scene }, ...(s.selection.length && !s.playing ? { selection: followPicked(s.doc.scene, scene, s.selection) } : {}) }); },      // A2: with a layer soloed only it (+ what it needs) is computed
  fillColor: "#4a7bc0",
  time: 0,
  playing: false,
  lightSel: null,
  setScene: (next0, label, key = null, noAutoKey = false) => {
    const s = get();
    if (next0 === s.doc.scene) return;
    next0 = foldRigEdits(s.doc.scene, healParts(next0, s.doc.scene), rigAuto.on && !noAutoKey);      // Phase 0.5: hand edits on rigged parts kept on the rig (never written over)
    const next = rebaseFollow(s.doc.scene, noAutoKey ? next0 : autoKey(s.doc.scene, next0, s.frame));      // animated properties edited -> keys at the playhead; callout labels re-based / following
    const soloKey = (q: typeof next) => (q.anim?.layers ? q.root.filter((id) => q.anim!.layers![id]?.solo).join(",") : "");
    const posed = soloKey(next) !== soloKey(s.doc.scene) ? applyPose(next, s.frame, focusRoots(next)) : applyRigs(springRigs(applyHolds(posePaths(next, s.frame), s.frame), s.frame));      // (🤝 a hand that holds on to something stays on it while that is moved)      // solo changed: every layer it now shows is brought to this frame
    set({ doc: { ...s.doc, scene: posed }, history: record(s.history, s.doc.scene, label, key), dirty: true, selection: followPicked(s.doc.scene, posed, s.selection.filter((id) => next.nodes[id])) });
  },
  preview: (next0) => set((s) => { const next = foldRigEdits(s.doc.scene, next0, rigAuto.on); const scene = applyRigs(springRigs(applyHolds(applyFollow(posePaths(next, s.frame), s.doc.scene), s.frame), s.frame), focusRoots(next)); return { doc: { ...s.doc, scene }, selection: followPicked(s.doc.scene, scene, s.selection) }; }),      // labels follow a target being dragged (a label being dragged stays put)
  commitFrom: (before, label) => {
    const s = get();
    if (before === s.doc.scene) return;
    const keyed = rebaseFollow(before, autoKey(before, s.doc.scene, s.frame));
    set({ history: record(s.history, before, label), dirty: true, ...(keyed !== s.doc.scene ? { doc: { ...s.doc, scene: keyed } } : {}) });
  },
  select: (ids, mode = "set") => set((s) => {
    const cur = new Set(s.selection);
    if (mode === "set") return { selection: [...new Set(ids)] };
    for (const id of ids) { if (mode === "add") cur.add(id); else if (mode === "remove") cur.delete(id); else if (cur.has(id)) cur.delete(id); else cur.add(id); }
    return { selection: [...cur] };
  }),
  setTool: (tool) => set({ tool }),
  setView: (v) => set((s) => ({ view: { ...s.view, ...v } })),
  undo: () => { const s = get(), r = undo(s.history, s.doc.scene); if (r) { const scene = applyPose(r.scene, s.frame); set({ doc: { ...s.doc, scene }, history: r.h, dirty: true, selection: followPicked(s.doc.scene, scene, s.selection.filter((id) => r.scene.nodes[id])) }); } },
  redo: () => { const s = get(), r = redo(s.history, s.doc.scene); if (r) { const scene = applyPose(r.scene, s.frame); set({ doc: { ...s.doc, scene }, history: r.h, dirty: true, selection: followPicked(s.doc.scene, scene, s.selection.filter((id) => r.scene.nodes[id])) }); } },
  loadDoc: (d, fileName = null) => set({ doc: { ...d, scene: applyPose(d.scene, 0) }, history: newHistory(), selection: [], dirty: false, fileName, frame: 0 }),
  say: (message) => { set({ message }); clearTimeout(sayT); if (message) sayT = setTimeout(() => { if (get().message === message) set({ message: null }); }, 6000); },      // a message goes after 6 s (no stale notes)
}));

// viewport size in CSS px (set by the Viewport, read by "fit frame" etc.)
export const vp = { w: 1, h: 1 };
// live numbers for the status bar and the tests (not React state: no re-render per frame)
export const live = { frameMs: 0, fps: 0, frames: [] as number[], drawn: 0, items: 0, calls: 0, queued: 0, pages: 0, textures: 0, toolHint: "" };      // toolHint: the tool's live hint line (shown in the status bar)

// face rig SVG sets load on demand: when they arrive, faces that use them are drawn (not an undo step)
setFaceSetsListener(() => { const s = useApp.getState(); useApp.setState({ doc: { ...s.doc, scene: applyRigs(s.doc.scene) } }); });
