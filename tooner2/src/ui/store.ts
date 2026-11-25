// App state (Zustand). The document is immutable; every edit goes through setScene (one undo step) or preview + commit (a drag = one step).
import { create } from "zustand";
import { newDoc } from "../core/doc";
import { newHistory, record, redo, undo, type History } from "../core/history";
import type { Doc, Id, Scene } from "../core/types";
import type { View } from "../render/renderer";
import type { ModeId } from "../modes/registry";

export interface AppState {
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
  dialog: "shortcuts" | null;
  fillColor: string;
  time: number;            // motion clock (seconds); wind / drift / twinkle are pure functions of it
  playing: boolean;
  lightSel: Id | null;     // the light being edited (Look & Light)
  setScene: (next: Scene, label: string, key?: string | null) => void;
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

export const useApp = create<AppState>((set, get) => ({
  doc: newDoc(),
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
  fillColor: "#4a7bc0",
  time: 0,
  playing: false,
  lightSel: null,
  setScene: (next, label, key = null) => {
    const s = get();
    if (next === s.doc.scene) return;
    set({ doc: { ...s.doc, scene: next }, history: record(s.history, s.doc.scene, label, key), dirty: true, selection: s.selection.filter((id) => next.nodes[id]) });
  },
  preview: (next) => set((s) => ({ doc: { ...s.doc, scene: next } })),
  commitFrom: (before, label) => {
    const s = get();
    if (before === s.doc.scene) return;
    set({ history: record(s.history, before, label), dirty: true });
  },
  select: (ids, mode = "set") => set((s) => {
    const cur = new Set(s.selection);
    if (mode === "set") return { selection: [...new Set(ids)] };
    for (const id of ids) { if (mode === "add") cur.add(id); else if (mode === "remove") cur.delete(id); else if (cur.has(id)) cur.delete(id); else cur.add(id); }
    return { selection: [...cur] };
  }),
  setTool: (tool) => set({ tool }),
  setView: (v) => set((s) => ({ view: { ...s.view, ...v } })),
  undo: () => { const s = get(), r = undo(s.history, s.doc.scene); if (r) set({ doc: { ...s.doc, scene: r.scene }, history: r.h, dirty: true, selection: s.selection.filter((id) => r.scene.nodes[id]) }); },
  redo: () => { const s = get(), r = redo(s.history, s.doc.scene); if (r) set({ doc: { ...s.doc, scene: r.scene }, history: r.h, dirty: true, selection: s.selection.filter((id) => r.scene.nodes[id]) }); },
  loadDoc: (d, fileName = null) => set({ doc: d, history: newHistory(), selection: [], dirty: false, fileName }),
  say: (message) => set({ message }),
}));

// viewport size in CSS px (set by the Viewport, read by "fit frame" etc.)
export const vp = { w: 1, h: 1 };
// live numbers for the status bar and the tests (not React state: no re-render per frame)
export const live = { frameMs: 0, fps: 0, frames: [] as number[], drawn: 0, items: 0, calls: 0, queued: 0, pages: 0, textures: 0 };
