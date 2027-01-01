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
/** a ready key set on top of what is there: each action gets exactly these keys. A key of a mode's own action wins over the same key
 *  "everywhere", so that one keeps it for the other modes; an action of the same scope that had the key loses it. Unknown actions are skipped */
export function applyKeySet(set: Record<string, string[]>): number {
  let n = 0;
  for (const [id, combos] of Object.entries(set)) { const me = actions.get(id); if (!me) continue;
    for (const c of combos) for (const a of allActions()) if (a.id !== id && a.scope === me.scope && combosOf(a.id).includes(c)) overrides[a.id] = combosOf(a.id).filter((q) => q !== c);
    overrides[id] = [...combos]; n++; }
  save(); return n;
}
/** Cartoon Animator 5's keys where Tooner has the same thing (manual: Global / Timeline / Editor shortcuts). In Character and Animate mode:
 *  K = 2D Motion Key Editor, S = Sprite Editor (replace a drawing), L = Layer Editor (order), Ctrl+[ / Ctrl+] = mark in / out.
 *  Everywhere: Home / End = first / last frame. NOT taken: Tab (picks parts in Tooner), V (Select tool), the arrows (they move points in the 360 windows) */
export const CTA_KEYS: Record<string, string[]> = {
  "mke.character": ["K"], "mke.animate": ["K"], "part.replace.character": ["S"], "part.replace.animate": ["S"], "part.order.character": ["L"], "part.order.animate": ["L"],
  "mclip.markIn.character": ["Ctrl+["], "mclip.markIn.animate": ["Ctrl+["], "mclip.markOut.character": ["Ctrl+]"], "mclip.markOut.animate": ["Ctrl+]"],
  frameFirst: ["Home"], frameLast: ["End"],
};
function save() { try { localStorage.setItem(KEY, JSON.stringify(overrides)); } catch { /* private mode */ } changed(); }

export function findAction(combo: string, mode: string): Action | undefined {
  let hit: Action | undefined;
  for (const a of actions.values()) if ((a.scope === "global" || a.scope === mode) && combosOf(a.id).includes(combo)) { if (a.scope === mode) return a; hit = a; }
  return hit;
}
