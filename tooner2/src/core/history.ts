// Undo / redo over immutable scenes. A "coalesce" key merges quick repeated edits of the same thing (typing in a field) into one step;
// a drag is one step because the store only commits when the drag ends.
import type { Scene } from "./types";

export interface History { past: { scene: Scene; label: string }[]; future: { scene: Scene; label: string }[]; lastKey: string | null; lastAt: number }
export const MAX_STEPS = 200, COALESCE_MS = 800;
export const newHistory = (): History => ({ past: [], future: [], lastKey: null, lastAt: 0 });

// record that `before` was replaced; returns the new history
export function record(h: History, before: Scene, label: string, key: string | null = null, now = Date.now()): History {
  if (key && key === h.lastKey && now - h.lastAt < COALESCE_MS && h.past.length) return { ...h, future: [], lastAt: now };
  const past = [...h.past, { scene: before, label }];
  if (past.length > MAX_STEPS) past.shift();
  return { past, future: [], lastKey: key, lastAt: now };
}
export function undo(h: History, current: Scene): { h: History; scene: Scene } | null {
  const last = h.past[h.past.length - 1];
  if (!last) return null;
  return { h: { past: h.past.slice(0, -1), future: [{ scene: current, label: last.label }, ...h.future], lastKey: null, lastAt: 0 }, scene: last.scene };
}
export function redo(h: History, current: Scene): { h: History; scene: Scene } | null {
  const next = h.future[0];
  if (!next) return null;
  return { h: { past: [...h.past, { scene: current, label: next.label }], future: h.future.slice(1), lastKey: null, lastAt: 0 }, scene: next.scene };
}
