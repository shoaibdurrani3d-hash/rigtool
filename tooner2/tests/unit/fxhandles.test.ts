// Round 7 phase 4: gradient layers (linear / radial, centre + length, custom colour points) and canvas handles for FX layers
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { dragFxHandle, fxHandles, fxOf, fxStops, gradGeom, insertFx, setFx } from "../../src/core/layerfx";

describe("gradient layer", () => {
  it("defaults to the old across-the-frame line; centre / length / radial when set", () => {
    const g = gradGeom({ angle: 0 }, 1920, 1080); expect([g.x0, g.x1, g.cy]).toEqual([0, 1920, 540]);
    const r = gradGeom({ mode: "radial", cx: 300, cy: 200, len: 150 }, 1920, 1080); expect(r).toMatchObject({ mode: "radial", cx: 300, cy: 200, len: 150 });
  });
  it("custom colour points, squeezed by the range", () => {
    const st = fxStops({ stops: JSON.stringify([{ at: 0, color: "#ff0000" }, { at: 0.5, color: "#00ff00" }, { at: 1, color: "#0000ff80" }]), r0: 20, r1: 60 });
    expect(st.map((q) => +q.at.toFixed(3))).toEqual([0.2, 0.4, 0.6]); expect(st[2].color).toBe("#0000ff80");
    const sc = insertFx(emptyScene(), "gradient", null), s2 = setFx(sc.scene, sc.id, { mode: "radial", cx: 100, cy: 100, len: 50 });
    const kid = s2.nodes[(s2.nodes[sc.id] as { children: string[] }).children[0]] as { fill: { type: string; r: number } }; expect(kid.fill.type).toBe("radial"); expect(kid.fill.r).toBe(50);
  });
});
describe("FX handles", () => {
  it("every FX layer has a pin; the selected one gets its shape handles; dragging sets the settings", () => {
    let r = insertFx(emptyScene(), "point", null); const pid = r.id; const r2 = insertFx(r.scene, "gradient", null); const s = r2.scene, gid = r2.id;
    expect(fxHandles(s, []).filter((h) => h.h === "move").length).toBe(2);
    const hs = fxHandles(s, [pid, gid]); const rad = hs.find((h) => h.gid === pid && h.h === "radius")!, end = hs.find((h) => h.gid === gid && h.h === "end")!;
    const p = fxOf(s.nodes[pid])!.p; expect(dragFxHandle(s, rad, p, Number(p.x) + 120, Number(p.y), 0, 0)).toEqual({ radius: 120 });
    expect(dragFxHandle(s, { ...rad, h: "move" }, p, 0, 0, 10, -5)).toEqual({ x: Number(p.x) + 10, y: Number(p.y) - 5 });
    const g = gradGeom(fxOf(s.nodes[gid])!.p, 1920, 1080), d = dragFxHandle(s, end, fxOf(s.nodes[gid])!.p, g.cx + 200, g.cy, 0, 0); expect(d).toEqual({ len: 200, angle: 0 });
  });
  it("portal: beam handle sets angle + length", () => {
    const r = insertFx(emptyScene(), "portal", null), p = fxOf(r.scene.nodes[r.id])!.p, h = fxHandles(r.scene, [r.id]).find((q) => q.h === "beam")!;
    expect(dragFxHandle(r.scene, h, p, Number(p.x), Number(p.y) + 500, 0, 0)).toEqual({ length: 500, angle: 90 });
  });
});
