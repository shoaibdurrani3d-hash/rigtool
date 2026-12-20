// Phase 0.4: the orbit 3D view - every top object is a card on its depth plane, on the 2D camera's rays, so the default 3D camera
// (= "Back to the 2D camera") reproduces the 2D picture exactly; nearer objects (Z +) are smaller cards closer to the camera.
import { describe, expect, it } from "vitest";
import "../../src/core/rig";
import { emptyScene, makeShape, addNodes } from "../../src/core/doc";
import { Z_FOCAL } from "../../src/core/geom";
import { cardsOf } from "../../src/ui/orbit3d";

const proj = (sc: { frame: { w: number; h: number } }, x: number, y: number, z: number) => {      // the 2D camera at (cx, cy, Z_FOCAL) looking at Z 0
  const cx = sc.frame.w / 2, cy = sc.frame.h / 2, f = Z_FOCAL / (Z_FOCAL - z); return [cx + (x - cx) * f, cy + (y - cy) * f];
};
describe("orbit 3D view cards", () => {
  it("the default camera sees every card exactly where the 2D picture draws it", () => {
    const a = makeShape({ type: "rect", w: 200, h: 400 }, 500, 600, "#ff0000", "near"), b = makeShape({ type: "rect", w: 200, h: 400 }, 1400, 500, "#00ff00", "far");
    a.t.z = 300; b.t.z = -800;
    const sc = addNodes(emptyScene(), [a, b]), cards = cardsOf(sc);
    expect(cards.length).toBe(2);
    for (const c of cards) {
      const n = sc.nodes[c.id], sz = Z_FOCAL / (Z_FOCAL - (n.t.z ?? 0)), w = 200 * sz, h = 400 * sz;      // the 2D box as drawn (scaled by Z about the centre)
      const [x0, y0] = proj(sc, c.x, c.y, c.z), [x1, y1] = proj(sc, c.x + c.w, c.y + c.h, c.z);
      expect(x0).toBeCloseTo(c.box.x0, 3); expect(y0).toBeCloseTo(c.box.y0, 3); expect(x1).toBeCloseTo(c.box.x1, 3); expect(y1).toBeCloseTo(c.box.y1, 3);      // the card = its picture area exactly
      expect(c.box.x0).toBeLessThan(n.t.x - w / 2); expect(c.box.x1).toBeGreaterThan(n.t.x + w / 2); expect(c.box.y0).toBeLessThan(n.t.y - h / 2); expect(c.box.y1).toBeGreaterThan(n.t.y + h / 2);      // and holds the whole drawing
      expect(c.box.x0).toBeGreaterThan(n.t.x - w / 2 - 40); expect(c.box.y1).toBeLessThan(n.t.y + h / 2 + 40);
      expect(c.z).toBe(n.t.z);
    }
    const near = cards.find((c) => c.name === "near")!, far = cards.find((c) => c.name === "far")!;
    expect(Math.abs(near.w - far.w)).toBeLessThan(12);      // in 3D both are their real size (only the margin differs)      // in 3D both cards are their real size; only the 2D camera makes the near one look bigger
  });
  it("hidden objects have no card", () => {
    const a = makeShape({ type: "rect", w: 50, h: 50 }, 100, 100, "#123456"); a.visible = false;
    expect(cardsOf(addNodes(emptyScene(), [a])).length).toBe(0);
  });
});
