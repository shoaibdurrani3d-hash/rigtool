// Phase 14K item 6: a drag must not be dropped when the mouse leaves the viewport (Blender behaviour). This is the pure state machine
// the viewport / node editor use: given what kind of drag is running and one input event, what should happen.
//  - "button": a drag with the mouse button held (gizmo, direct drag, marquee, part posing). It follows the mouse over ANY panel and past the
//    window edge, and ends only on release (or when the release was lost: a move with no button down, the window losing focus). Esc cancels.
//  - "modal": a G / R / S keyboard transform. It follows the mouse (no button held) until confirmed (Enter or a click) or cancelled (Esc / right click).
// Leaving an element NEVER ends a drag; the listeners are on the window (while a drag runs), so panels in the way do not matter.
export type DragKind = "button" | "modal";
export type DragInput =
  | { type: "move"; buttons?: number; inside?: boolean }
  | { type: "up" }
  | { type: "down"; button?: number }
  | { type: "leave" }
  | { type: "blur" }
  | { type: "key"; key: string };
export type DragAction = "none" | "update" | "finish" | "cancel";

export function dragStep(kind: DragKind | null, ev: DragInput): DragAction {
  if (!kind) return "none";
  if (ev.type === "leave") return "none";                                   // the bug: leaving the element used to drop the object
  if (ev.type === "key") return ev.key === "Escape" ? "cancel" : kind === "modal" && ev.key === "Enter" ? "finish" : "none";
  if (kind === "button") {
    if (ev.type === "move") return ev.buttons === 0 ? "finish" : "update";   // the release happened where nobody could hear it
    if (ev.type === "up" || ev.type === "blur") return "finish";
    return "none";
  }
  // modal
  if (ev.type === "move") return "update";
  if (ev.type === "down") return ev.button === 2 ? "cancel" : "finish";      // click confirms, right click cancels
  return "none";                                                             // button release / focus loss do not end it
}

// a tiny runner for tests and for components: keeps the kind, hands back the action, forgets the drag when it ends
export class DragController {
  kind: DragKind | null = null;
  start(kind: DragKind) { this.kind = kind; }
  get active() { return this.kind !== null; }
  input(ev: DragInput): DragAction {
    const a = dragStep(this.kind, ev);
    if (a === "finish" || a === "cancel") this.kind = null;
    return a;
  }
}
