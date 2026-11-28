// Fully customisable keyboard shortcuts. Actions are registered once; the keymap = defaults + the user's overrides (saved in localStorage).
// A combo is "Ctrl+Shift+Z" style (Cmd counts as Ctrl on macOS). Mode tools are only active in their own mode (scope = mode id).
export interface Action { id: string; label: string; scope: string; run: () => void; defaults: string[] }
const actions = new Map<string, Action>();
const KEY = "t2.keymap";
let overrides: Record<string, string[]> = {};
try { overrides = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { overrides = {}; }
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());
export const onKeymapChange = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

export function register(a: Action) { actions.set(a.id, a); }
export const allActions = () => [...actions.values()];
export const combosOf = (id: string) => overrides[id] ?? actions.get(id)?.defaults ?? [];

export function comboOf(e: KeyboardEvent): string | null {
  const k = e.key;
  if (["Control", "Shift", "Alt", "Meta"].includes(k)) return null;
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  let name = k === " " ? "Space" : k.length === 1 ? k.toUpperCase() : k;
  if (/^Digit\d$/.test(e.code)) name = e.code.slice(5);      // Shift+1 gives "!" as key: use the digit
  if (e.code === "BracketLeft") name = "[";      // Shift+[ gives "{" (and other layouts differ): use the physical key
  if (e.code === "BracketRight") name = "]";
  if (e.code === "Comma") name = ",";      // Shift+, gives "<"
  if (e.code === "Period") name = ".";
  if (e.code === "Equal") name = "=";      // Shift+= gives "+": use the physical key
  if (e.code === "Minus") name = "-";
  parts.push(name);
  return parts.join("+");
}

// actions in the same scope (or global vs anything) that already use this combo
export function conflicts(id: string, combo: string): Action[] {
  const me = actions.get(id);
  return allActions().filter((a) => a.id !== id && combosOf(a.id).includes(combo) && (a.scope === "global" || me?.scope === "global" || a.scope === me?.scope));
}
// bind combo to action (replacing its combos); conflicting actions lose that combo
export function rebind(id: string, combo: string) {
  for (const a of conflicts(id, combo)) overrides[a.id] = combosOf(a.id).filter((c) => c !== combo);
  overrides[id] = [combo];
  save();
}
export function resetKeymap() { overrides = {}; save(); }
function save() { try { localStorage.setItem(KEY, JSON.stringify(overrides)); } catch { /* private mode */ } changed(); }

export function findAction(combo: string, mode: string): Action | undefined {
  let hit: Action | undefined;
  for (const a of actions.values()) if ((a.scope === "global" || a.scope === mode) && combosOf(a.id).includes(combo)) { if (a.scope === mode) return a; hit = a; }
  return hit;
}
