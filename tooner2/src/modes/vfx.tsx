// VFX (particle system, Stage 7): still a placeholder panel, but the drawing tools are here already (K4: Draw · Paint · Deform in every mode)
import { placeholder } from "./placeholder";
import { deformTools, drawTools } from "./drawTools";
import { DrawToolOptions } from "./drawToolPanel";
import { useApp } from "../ui/store";
import type { ModeModule } from "./registry";

const base = placeholder("vfx", "VFX", "Stage 7", ["Fire, smoke, sparks, embers, explosions", "Rain, snow, fireflies, lanterns, dust", "Speed lines, impact frames, flashes, shockwaves", "Presets, effects drive lights"]);
function Panel() { const tool = useApp((s) => s.tool); return DrawToolOptions({ tool }) ?? <base.Panel />; }
const mode: ModeModule = { ...base, tools: [{ ...base.tools[0], group: "Select" }, ...drawTools(), ...deformTools()], Panel };
export default mode;
