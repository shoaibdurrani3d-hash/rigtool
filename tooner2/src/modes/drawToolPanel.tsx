// K4: the drawing tools' own options for modes that had none (Animate, VFX): Brush settings, Free transform / Warp, Liquify
import { Section } from "../ui/Section";
import { BrushPanel } from "../ui/brushTool";
import { TransformPanel } from "../ui/TransformPanel";
import { LiquifyPanel } from "../ui/liquifyTool";

export function DrawToolOptions({ tool }: { tool: string }) {
  if (tool === "paintbrush" || tool === "eraser") return <Section id="dt-brush" title="🖌 Brush options" defaultOpen><BrushPanel /></Section>;
  if (tool === "xform") return <Section id="dt-xform" title="⌇ Free transform / Warp" defaultOpen><TransformPanel /></Section>;
  if (tool === "liquify") return <Section id="dt-liq" title="≋ Liquify options" defaultOpen><LiquifyPanel noAnim /></Section>;
  return null;
}
