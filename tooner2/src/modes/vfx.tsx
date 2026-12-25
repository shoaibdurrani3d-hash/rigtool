// VFX mode (F1): the effects library, two ways to put effects in the scene (Place effect, Cursor paint), everything about the selected
// effect in the panel (ui/vfxPanel.tsx); the drawing tools are here too (K4: Draw · Paint · Deform in every mode).
import { lifecycle } from "./placeholder";
import { deformTools, drawTools } from "./drawTools";
import { DrawToolOptions } from "./drawToolPanel";
import { useApp } from "../ui/store";
import { fxMarks } from "../ui/hit";
import { VfxPanel } from "../ui/vfxPanel";
import { cursorFxTool, placeFxTool } from "../ui/vfxTools";
import type { ModeModule } from "./registry";

function Panel() { const tool = useApp((s) => s.tool); return DrawToolOptions({ tool }) ?? <VfxPanel />; }
const redraw = () => (window as unknown as { __t2redraw?: () => void }).__t2redraw?.();
const mode: ModeModule = {
  id: "vfx",
  tools: [
    { id: "select", group: "Select", label: "Select", key: "V", hint: "Click an effect's ✦ mark or a shape to select it, drag to move" },
    { id: "vplace", icon: "✦", group: "Place effect", label: "Place effect", key: "T", hint: "Click = put the chosen effect there; drag a ✦ mark = move that effect", handler: placeFxTool },
    { id: "vcursor", icon: "🖱", group: "Cursor paint", label: "Cursor paint", key: "Shift+R", hint: "Press and drag: the selected particle effect comes out of the cursor while the timeline runs", handler: cursorFxTool },
    ...drawTools(), ...deformTools(),
  ],
  Panel,
  activate: () => { fxMarks.on = true; redraw(); lifecycle.push({ id: "vfx", ev: "activate", at: performance.now() }); },
  deactivate: () => { fxMarks.on = false; redraw(); lifecycle.push({ id: "vfx", ev: "deactivate", at: performance.now() }); },
};
export default mode;
