// The 7 modes. Each one is its own code bundle (dynamic import), loaded the first time you enter it; leaving a mode calls its deactivate()
// (stops its workers / timers in later stages). Nothing from a mode you have not visited is loaded.
import type { FC } from "react";

export type ModeId = "environment" | "look" | "character" | "animate" | "vfx" | "camera" | "export";
export interface ToolDef { id: string; label: string; key?: string; hint: string; group?: string; icon?: string; hidden?: boolean; sub?: string[]; studio?: boolean; handler?: () => import("../ui/tools").ToolHandler }      // sub = the Character canvas modes it shows in (ui/charMode.ts; none = every mode)      // group = the feature it belongs to (toolbar section + the panel section that opens)      // handler = an interactive tool (create, pen, gradient...); none = the Select tool
// Panel = the left panel (the active tool's settings); ScenePanel = extra parts of the right "Scene" tab; tabs = extra right-side
// property tabs shown for some selections (e.g. Generator)
export interface PropTab { id: string; icon: string; title: string; show: (scene: import("../core/types").Scene, sel: string[]) => boolean; Body: FC }
export const STRIP_GROUPS = new Set(["Draw", "Paint", "Deform"]);      // K4: the rail shows these tools one button each (as the Create step), a thin line between groups
export interface ModeModule { id: ModeId; tools: ToolDef[]; Panel: FC; ScenePanel?: FC; tabs?: PropTab[]; activate?: () => void; deactivate?: () => void }
export interface ModeInfo { id: ModeId; label: string; icon: string; stage: string; load: () => Promise<{ default: ModeModule }> }

export const MODES: ModeInfo[] = [
  { id: "environment", label: "Environment", icon: "⛰", stage: "Stages 2-4", load: () => import("./environment") },
  { id: "look", label: "Look & Light", icon: "☀", stage: "Stage 1", load: () => import("./look") },
  { id: "character", label: "Character", icon: "☺", stage: "Stage 5", load: () => import("./character") },
  { id: "animate", label: "Animate", icon: "▶", stage: "Stage 6", load: () => import("./animate") },
  { id: "vfx", label: "VFX", icon: "✦", stage: "Stage 7", load: () => import("./vfx") },
  { id: "camera", label: "Camera", icon: "◎", stage: "Stage 7", load: () => import("./camera") },
  { id: "export", label: "Export", icon: "⇪", stage: "Stage 8", load: () => import("./export") },
];

// load log (test hook + status bar): which modes were loaded, how long each first load / switch took
export const modeLog: { id: ModeId; ms: number; first: boolean; at: number }[] = [];
const loaded = new Map<ModeId, ModeModule>();
let active: ModeModule | null = null;
export const loadedModes = () => [...loaded.keys()];
export const activeMode = () => active;

export async function enterMode(id: ModeId): Promise<ModeModule> {
  const T0 = performance.now(), first = !loaded.has(id);
  let m = loaded.get(id);
  if (!m) { m = (await MODES.find((q) => q.id === id)!.load()).default; loaded.set(id, m); }
  if (active && active !== m) active.deactivate?.();
  active = m;
  m.activate?.();
  modeLog.push({ id, ms: performance.now() - T0, first, at: performance.now() });
  return m;
}
