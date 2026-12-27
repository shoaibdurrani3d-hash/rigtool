// 3D-6: what the pose tool (ui/boneTool) needs to know about the 2D Motion Key Editor window: open (every change keys), E held (move a
// bone on its own) and the Bone Display settings (✎: show, colour, size, opacity - kept on this computer)
import { layoutOf } from "./editorWindows";
import { useApp } from "./store";
export interface BoneDisp { show: boolean; color: string | null; size: number; opacity: number }
const KEY = "t2.boneDisplay";
const load = (): BoneDisp => { try { return { show: true, color: null, size: 40, opacity: 100, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return { show: true, color: null, size: 40, opacity: 100 }; } };
export const mke = {
  eHeld: false,
  disp: load(),
  // (Animate mode: the 🤸 Motion Key Editor tool (P) on a rigged character counts as open - every change is a key, ui/poseAny)
  open(): boolean { const st = useApp.getState(), m = st.mode; try { return !!layoutOf(m).wins.mke?.open || (m === "animate" && st.tool === "fpose"); } catch { return false; } },
  setDisp(p: Partial<BoneDisp>) { mke.disp = { ...mke.disp, ...p }; try { localStorage.setItem(KEY, JSON.stringify(mke.disp)); } catch { /* */ } },
};
