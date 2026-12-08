// K3: copy a view's drawings (own or in-between) and paste them into another view; a reference picture per view (kept on the character,
// shown as a picture-filled rectangle behind it).
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { addStickPerson } from "../../src/core/stickPerson";
import { copyView, ensureViews, partsOf, pasteView, refNode, setViewRef, shapesOf, viewRefsOf } from "../../src/core/charViews";
import { drawOf } from "../../src/core/rig";

describe("K3 views step", () => {
  it("copy Front, paste into Side: every shape gets its own Side drawing = the front one; only a picked part when given", () => {
    const r = addStickPerson({ ...emptyScene(), anim: newAnim() }, 500, 900, 300), s = ensureViews(r.scene, r.id), parts = partsOf(s, r.id);
    const c = copyView(s, parts, 0, 0); expect(Object.keys(c.shapes).length).toBeGreaterThan(5);
    const one = pasteView(s, c, 90, [parts[0]]); expect(one.n).toBe(shapesOf(s, parts[0]).length);
    const all = pasteView(s, c, 90); expect(all.n).toBe(Object.keys(c.shapes).length);
    for (const p of parts) for (const n of shapesOf(all.scene, p)) expect(JSON.stringify(drawOf(n)!.views![90])).toBe(JSON.stringify(drawOf(n)!.views![0]));
  });
  it("a reference picture per view: kept on the character, removed again; shown as a rectangle filled with the picture", () => {
    const r = addStickPerson({ ...emptyScene(), anim: newAnim() }, 500, 900, 300);
    const s = setViewRef(r.scene, r.id, 90, { tex: "tx1", x: 100, y: 200, w: 300, h: 600, op: 0.4 });
    expect(viewRefsOf(s, r.id)[90]!.op).toBe(0.4); expect(viewRefsOf(s, r.id)[0]).toBeUndefined();
    const n = refNode(viewRefsOf(s, r.id)[90]!); expect(n.t.x).toBe(250); expect(n.t.y).toBe(500); expect(n.fill).toMatchObject({ type: "texture", tex: "tx1", scale: 300, ox: -150, oy: -300 }); expect(n.opacity).toBe(0.4);
    expect(viewRefsOf(setViewRef(s, r.id, 90, null), r.id)[90]).toBeUndefined();
  });
});
