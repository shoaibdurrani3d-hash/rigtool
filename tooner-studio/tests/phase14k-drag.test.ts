// Phase 14K item 6: the drag controller (pure state machine) with simulated pointer events that leave the element.
import { describe, it, expect } from "vitest";
import { DragController, dragStep } from "../src/ui/dragController";

describe("14K drag controller: button drags", () => {
  it("keeps updating when the pointer leaves the element and moves over panels / past the window edge", () => {
    const d = new DragController(); d.start("button");
    expect(d.input({ type: "move", buttons: 1, inside: true })).toBe("update");
    expect(d.input({ type: "leave" })).toBe("none");                         // left the canvas: still dragging
    expect(d.active).toBe(true);
    for (let i = 0; i < 5; i++) expect(d.input({ type: "move", buttons: 1, inside: false })).toBe("update");   // over the sidebar, timeline, outside the window
    expect(d.active).toBe(true);
    expect(d.input({ type: "up" })).toBe("finish");                          // ends only on release
    expect(d.active).toBe(false);
    expect(d.input({ type: "move", buttons: 0 })).toBe("none");              // idle: hover is not a drag
  });
  it("Esc cancels and the drag is over", () => {
    const d = new DragController(); d.start("button");
    d.input({ type: "move", buttons: 1 });
    expect(d.input({ type: "key", key: "Escape" })).toBe("cancel");
    expect(d.active).toBe(false);
  });
  it("a lost release (move with no button, window blur) ends the drag instead of leaving it stuck", () => {
    const a = new DragController(); a.start("button");
    expect(a.input({ type: "move", buttons: 0, inside: false })).toBe("finish");
    const b = new DragController(); b.start("button");
    expect(b.input({ type: "blur" })).toBe("finish");
  });
  it("keys other than Esc do nothing; Enter does not confirm a button drag", () => {
    expect(dragStep("button", { type: "key", key: "Enter" })).toBe("none");
    expect(dragStep("button", { type: "key", key: "g" })).toBe("none");
  });
});

describe("14K drag controller: G / R / S keyboard transforms", () => {
  it("follows the mouse over any panel until confirmed by Enter", () => {
    const d = new DragController(); d.start("modal");
    expect(d.input({ type: "move", buttons: 0, inside: true })).toBe("update");
    expect(d.input({ type: "leave" })).toBe("none");
    expect(d.input({ type: "move", buttons: 0, inside: false })).toBe("update");
    expect(d.input({ type: "up" })).toBe("none");                            // a release does not confirm
    expect(d.input({ type: "blur" })).toBe("none");
    expect(d.active).toBe(true);
    expect(d.input({ type: "key", key: "Enter" })).toBe("finish");
    expect(d.active).toBe(false);
  });
  it("a click confirms, a right click or Esc cancels", () => {
    const a = new DragController(); a.start("modal"); expect(a.input({ type: "down", button: 0 })).toBe("finish");
    const b = new DragController(); b.start("modal"); expect(b.input({ type: "down", button: 2 })).toBe("cancel");
    const c = new DragController(); c.start("modal"); expect(c.input({ type: "key", key: "Escape" })).toBe("cancel");
  });
  it("no drag running: nothing happens", () => {
    for (const ev of [{ type: "move" }, { type: "up" }, { type: "down" }, { type: "leave" }, { type: "blur" }, { type: "key", key: "Escape" }] as const) expect(dragStep(null, ev as never)).toBe("none");
  });
});
