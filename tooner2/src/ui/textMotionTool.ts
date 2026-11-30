// Text Motion tool (Alt+T): click the canvas to add an animated text block there (it starts at the playhead); edit it in Properties.
import { addNodes } from "../core/doc";
import { defaultTM, lookSpec, makeTM, tmOf } from "../core/textmotion";
import { defaultArrow } from "../core/callout";
import { defaultCard, makeCard } from "../core/cards";
import { hitTest } from "./hit";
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

// Callout tool (Shift+X): press on an object (or an empty spot) and drag to where the label goes - the label points at it with a drawn-on
// arrow and follows it when it moves. A click on an empty spot drops a map pin with a label above it.
export function calloutTool(): ToolHandler {
  let a: { x: number; y: number; hit: string | null } | null = null, b: { x: number; y: number } | null = null;
  const top = (id: string) => { const sc = useApp.getState().doc.scene; let n = sc.nodes[id]; while (n?.parent && sc.nodes[n.parent]) n = sc.nodes[n.parent]; return n?.id ?? id; };
  return {
    down(p) { const s = useApp.getState(), h = hitTest(s.doc.scene, p.wx, p.wy, 4 / p.zoom); a = { x: p.wx, y: p.wy, hit: h && !tmOf(s.doc.scene.nodes[top(h)]) ? top(h) : null }; b = { x: p.wx, y: p.wy }; },
    move(p) { if (a) b = { x: p.wx, y: p.wy }; },
    up(p) {
      if (!a) return; const s = useApp.getState(), drag = Math.hypot(p.wx - a.x, p.wy - a.y) * p.zoom > 8, pin = !drag;      // a click = a pin on that spot (also on a map shape)
      if (pin) a.hit = null;
      const base = defaultTM(), spec = lookSpec(base, pin ? "map" : "callout", true); spec.text = pin ? "Place" : a.hit ? s.doc.scene.nodes[a.hit]?.name ?? "Label" : "Label"; spec.anim.at = s.frame; spec.anim.outP = "stay"; spec.style.size = pin ? 44 : 52;
      const lx = drag ? p.wx : a.x + (a.hit ? 0 : 0), ly = drag ? p.wy : a.y - (pin ? 90 : 160);
      spec.callout = { target: a.hit, px: a.x, py: a.y, side: "auto", follow: !!a.hit, arrow: { ...defaultArrow(), ...(pin ? { style: "none", head: "pin", headSize: 30, color: "#e8433a", outline: "#f4ead8" } : {}) } };
      const { group, kids } = makeTM(spec, lx, ly, pin ? "Map pin" : "Callout"), sc = addNodes(s.doc.scene, [group]), nodes = { ...sc.nodes };
      for (const k of kids) nodes[k.id] = k;
      s.setScene({ ...sc, nodes }, pin ? "Add map pin" : "Add callout"); s.select([group.id]); a = b = null;
      s.say(pin ? "Map pin added: rename it in Properties" : "Callout added: it points at its target and follows it; edit text / arrow in Properties");
    },
    overlay(x, px) { if (!a || !b) return; x.save(); x.setLineDash([6 * px, 5 * px]); x.strokeStyle = "#ffd27a"; x.lineWidth = 2 * px; x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke(); x.restore(); },
    busy: () => !!a, cancel() { a = b = null; },
  };
}

// Card / board tool (Shift+C): click to place a card of the last kind used (parchment card first); change its kind and contents in Properties.
export const cardTool_ = { kind: "parchment" as import("../core/cards").CardKind };
export function cardTool(): ToolHandler {
  return {
    down(p) {
      const s = useApp.getState(), spec = defaultCard(cardTool_.kind); spec.anim.at = s.frame;
      const { group, nodes } = makeCard(spec, p.wx, p.wy), sc = addNodes(s.doc.scene, [group]), all = { ...sc.nodes };
      for (const n of nodes) all[n.id] = n;
      s.setScene({ ...sc, nodes: all }, "Add " + group.name); s.select([group.id]); s.setTool("select");
      s.say(group.name + " added: pick a kind, edit its text, items, meter and timing in Properties");
    },
    move() { /* nothing */ }, up() { /* nothing */ }, overlay() { /* nothing */ }, busy: () => false, cancel() { /* nothing */ },
  };
}
