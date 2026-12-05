// A2 focus solo: with a top layer soloed, applyPose computes only it (+ what it depends on); solo off = everything again.
import { describe, expect, it } from "vitest";
import { emptyScene, makeShape, addNodes } from "../../src/core/doc";
import { addStickPerson } from "../../src/core/stickPerson";
import { applyPose, focusMode, focusRoots, newAnim, setKey } from "../../src/core/anim";
import { newMod } from "../../src/core/mods";
import type { Scene } from "../../src/core/types";

function make() {
  let s: Scene = { ...emptyScene(), anim: { ...newAnim(), frames: 48 } };
  const a = addStickPerson(s, 400, 800, 300, "A"); s = a.scene; const b = addStickPerson(s, 900, 800, 300, "B"); s = b.scene;
  for (const id of [a.id, b.id]) s = setKey(setKey(s, id, "rig.r.uaR", 0, 0), id, "rig.r.uaR", 40, -120);
  const box = makeShape({ type: "rect", w: 50, h: 50 }, 1400, 400, "#f80", "Box"); s = addNodes(s, [box]);
  s = setKey(setKey(s, box.id, "t.x", 0, 1400), box.id, "t.x", 40, 1600);
  const arm = (q: Scene, ch: string) => Object.values(q.nodes).find((n) => n.parent === ch && n.name === "Upper arm R")!;
  return { s: applyPose(s, 0), A: a.id, B: b.id, box: box.id, arm };
}
const solo = (s: Scene, ids: string[]): Scene => ({ ...s, anim: { ...s.anim!, layers: Object.fromEntries(ids.map((id) => [id, { solo: true }])) } });
describe("focus solo (A2)", () => {
  it("only the soloed layer is computed; the others keep their last pose; solo off = all at the frame", () => {
    const { s, A, B, box, arm } = make(), t = solo(s, [A]), keep = focusRoots(t)!;
    expect([...keep]).toEqual([A]);
    const p = applyPose(t, 30, keep);
    expect(arm(p, A).t).not.toEqual(arm(s, A).t);            // the soloed character moved
    expect(arm(p, B)).toBe(arm(s, B));                        // the hidden one: not even touched
    expect(p.nodes[box]).toBe(s.nodes[box]);
    const full = applyPose(p, 30, focusRoots(s));             // solo off -> everything at frame 30
    expect(arm(full, B).t).toEqual(arm(applyPose(s, 30), B).t); expect(full.nodes[box].t.x).toBeCloseTo(applyPose(s, 30).nodes[box].t.x, 6);
    // the soloed layer's picture is the same as with everything computed
    expect(arm(p, A).t).toEqual(arm(applyPose(s, 30), A).t);
  });
  it("dependencies: a modifier on the soloed layer keeps its other objects computed; focusMode off = no skipping", () => {
    const { s, A, box } = make(), m = newMod("wiggle", [A, box]), t = solo({ ...s, mods: [m] }, [A]);
    expect(focusRoots(t)!.has(box)).toBe(true);
    focusMode.on = false; expect(focusRoots(t)).toBeNull(); focusMode.on = true;
  });
});
