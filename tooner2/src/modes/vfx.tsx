// VFX mode (F1): the effects library, two ways to put effects in the scene (Place effect, Cursor paint), everything about the selected
// effect in the panel (ui/vfxPanel.tsx); the drawing tools are here too (K4: Draw · Paint · Deform in every mode).
import { lifecycle } from "./placeholder";
import { deformTools, drawTools } from "./drawTools";
import { DrawToolOptions } from "./drawToolPanel";
import { useApp } from "../ui/store";
import { fxMarks } from "../ui/hit";
import { VfxPanel } from "../ui/vfxPanel";
import { cursorFxTool, placeFxTool } from "../ui/vfxTools";
import { depthTool, guideTool } from "../ui/fxAreaTools";
import { MotionPilotPanel, motionPilotTool, useMP } from "../ui/motionPilot";
import { Section } from "../ui/Section";
import type { ModeModule } from "./registry";

function Panel() { const tool = useApp((s) => s.tool); if (tool === "pilot") return <div className="fxp"><Section id="vfx-pilot" title="Motion Pilot" defaultOpen><MotionPilotPanel /></Section></div>; return DrawToolOptions({ tool }) ?? <VfxPanel />; }
const fxPilotTool = () => { useMP.getState().put({ mode: "fx" }); return motionPilotTool(); };
const redraw = () => (window as unknown as { __t2redraw?: () => void }).__t2redraw?.();
const mode: ModeModule = {
  id: "vfx",
  tools: [
    { id: "select", group: "Select", label: "Select", key: "V", hint: "Click an effect's ✦ mark or a shape to select it, drag to move" },
    { id: "vplace", icon: "✦", group: "Place effect", label: "Place effect", key: "T", hint: "Click = put the chosen effect there; drag a ✦ mark = move that effect", handler: placeFxTool },
    { id: "vcursor", icon: "🖱", group: "Cursor paint", label: "Cursor paint", key: "Shift+R", hint: "Pick an effect, then press and draw: it comes out of the cursor while the timeline runs. A click makes nothing", handler: cursorFxTool },
    { id: "varea", icon: "▨", group: "Effect area", label: "Effect area", key: "", hint: "Draw or paint where the selected effect comes from: it starts inside your drawing or at its edges and flies free. Nothing selected = the chosen effect is made there", handler: guideTool("area") },
    { id: "vground", icon: "⏚", group: "Ground", label: "Ground", key: "", hint: "Draw where falling pieces land. Several grounds = several depths", handler: guideTool("ground") },
    { id: "vdepth", icon: "⤢", group: "Depth", label: "Depth", key: "", hint: "Drag from far away to near: the effect starts small there and arrives big here", handler: depthTool },
    { id: "pilot", icon: "🕹", group: "Motion Pilot", label: "Motion Pilot", key: "Ctrl+M", hint: "Play the selected effect with the mouse: Space = preview, ● Record then Space = keys", handler: fxPilotTool },
    ...drawTools(), ...deformTools(),
  ],
  Panel,
  activate: () => { fxMarks.on = true; redraw(); lifecycle.push({ id: "vfx", ev: "activate", at: performance.now() }); },
  deactivate: () => { fxMarks.on = false; redraw(); lifecycle.push({ id: "vfx", ev: "deactivate", at: performance.now() }); },
};
export default mode;
