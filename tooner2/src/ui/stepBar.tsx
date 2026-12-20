// UI5 (owner mockup 2026-12-20): Character mode's one row of steps - Create › Face › Body › 360 Views › Rig › 3D Motion - plus
// "Edits go to: Setup (base) | Animate (keys)" and "View 2D | 3D". Each step = the canvas mode + the tool / window it needs.
//   Setup / Animate is today's Auto-key switch (Animate = every character value you change gets a key at the playhead; Setup = no new
//   keys, only values that already have keys keep keying). The full base / keys split is Phase 0.5.
//   3D opens the 🧊 3D View window until the orbit view on the canvas (Phase 0.4) is built.
import { create } from "zustand";
import { useApp } from "./store";
import { setCharMode, useCharMode, type CharMode } from "./charMode";
import { useBones } from "./boneTool";
import { layoutOf, useWM, wm } from "./editorWindows";
import { GuideButton } from "./guideView";

export type Step = "create" | "face" | "body" | "views" | "rig" | "motion";
export const STEPS: { id: Step; label: string; mode: CharMode; tool?: string; win?: string; dock?: "left" | "right"; tip: string }[] = [
  { id: "create", label: "Create", mode: "object", tool: "select", tip: "Make or open a character, size, opacity, props (the whole character)" },
  { id: "face", label: "Face", mode: "face", tip: "The face: face rig, head from your own layers, 360 Head, facial setup" },
  { id: "body", label: "Body", mode: "edit", tip: "One part at a time: its points, colours, details (the other parts fade)" },
  { id: "views", label: "360 Views", mode: "pose", tool: "a360", dock: "left", tip: "360 Angle Creator: each part's drawing per angle" },
  { id: "rig", label: "Rig", mode: "pose", tool: "bones", tip: "Bones, IK handles, keys, the pose & animation library" },
  { id: "motion", label: "3D Motion", mode: "pose", tool: "bones", win: "m3d", dock: "right", tip: "Import 3D Motion: 3D motions on the character" },
];
const LS = "t2.charStep";
const load = (): Step | null => { try { const v = localStorage.getItem(LS); return STEPS.some((s) => s.id === v) ? (v as Step) : null; } catch { return null; } };
export const useStep = create<{ step: Step | null }>(() => ({ step: load() }));
// the step shown lit: the one picked, unless the canvas mode was changed another way (Tab) - then the step of that mode
export function stepNow(step: Step | null, m: CharMode): Step {
  const s = STEPS.find((q) => q.id === step);
  if (s && s.mode === m) return s.id;
  return m === "object" ? "create" : m === "face" ? "face" : m === "edit" ? "body" : "rig";
}
export function goStep(id: Step) {
  const s = STEPS.find((q) => q.id === id)!; useStep.setState({ step: id }); try { localStorage.setItem(LS, id); } catch { /* fine */ }
  const L = layoutOf("character");      // the window another step opened closes (no windows left over from the step before)
  for (const w of ["a360", "m3d"]) if (w !== s.win && w !== s.tool && L.wins[w]?.open) wm.close(w);
  setCharMode(s.mode);
  if (s.tool && useApp.getState().tool !== s.tool) useApp.getState().setTool(s.tool);
  if (s.win) wm.open(s.win);
  const ed = s.win ?? s.tool;      // the step's window sits in the side bar (left = the step's panel, right = beside Layers), not floating
  if (s.dock && ed) requestAnimationFrame(() => wm.dock(ed, s.dock!));
}
export function StepBar() {
  const mode = useApp((s) => s.mode), ready = useApp((s) => s.modeReady), cm = useCharMode((q) => q.mode), step = useStep((q) => q.step), auto = useBones((b) => b.autoKey);
  useWM((s) => s.layouts);
  if (mode !== "character" || !ready) return null;
  const on = stepNow(step, cm), v3 = !!layoutOf("character").wins.v3d?.open;
  return <div className="t2-steps"><GuideButton id="ui-steps" />
    {STEPS.map((s, i) => <span key={s.id} className="st-item">{i ? <span className="st-arrow">›</span> : null}<button className={"st-step" + (on === s.id ? " on" : "")} data-step={s.id} title={s.tip} onClick={() => goStep(s.id)}><b>{i + 1}</b> {s.label}</button></span>)}
    <span className="st-sp" />
    <span className="st-lab">Edits go to</span>
    <div className="st-seg"><button className={!auto ? "on" : ""} data-edits="setup" title="Setup (base): changing a character makes no new keys (values that already have keys still key)" onClick={() => useBones.getState().set({ autoKey: false })}>Setup (base)</button><button className={auto ? "on" : ""} data-edits="animate" title="Animate (keys): every character value you change gets a key at the playhead (Auto-key)" onClick={() => useBones.getState().set({ autoKey: true })}>Animate (keys)</button></div>
    <span className="st-lab">View</span>
    <div className="st-seg"><button className={!v3 ? "on" : ""} data-view="2d" title="The canvas (2D)" onClick={() => { if (v3) wm.close("v3d"); }}>2D</button><button className={v3 ? "on" : ""} data-view="3d" title="🧊 3D View: the stage from above, depth (the orbit view on the canvas comes in Phase 0.4)" onClick={() => { if (!v3) wm.open("v3d", false); }}>3D</button></div>
  </div>;
}
