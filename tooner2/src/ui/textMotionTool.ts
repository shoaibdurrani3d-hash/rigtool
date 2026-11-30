// Text Motion tool (X): click the canvas to add an animated text block there (it starts at the playhead); edit it in Properties.
import { addNodes } from "../core/doc";
import { defaultTM, makeTM } from "../core/textmotion";
import type { ToolHandler } from "./tools";
import { useApp } from "./store";

export function textMotionTool(): ToolHandler {
  return {
    down(p) {
      const s = useApp.getState(), spec = defaultTM(); spec.anim.at = s.frame;
      const { group, kids } = makeTM(spec, p.wx, p.wy), sc = addNodes(s.doc.scene, [group]), nodes = { ...sc.nodes };
      for (const k of kids) nodes[k.id] = k;
      s.setScene({ ...sc, nodes }, "Add text motion"); s.select([group.id]); s.setTool("select");
      s.say("Text motion added: type your text and pick a look in Properties; ▶ Preview plays it");
    },
    move() { /* nothing */ }, up() { /* nothing */ }, overlay() { /* nothing */ }, busy: () => false, cancel() { /* nothing */ },
  };
}
