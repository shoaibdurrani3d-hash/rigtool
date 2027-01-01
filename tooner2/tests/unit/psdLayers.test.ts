// PSD: a file written and read again by ag-psd, turned into Tooner layers; rendered layers cut out of a black and a white drawing
import { describe, expect, it } from "vitest";
import { initializeCanvas, readPsd, writePsd } from "ag-psd";
import { cutOut, masked, psdToNodes, toPsd, type PDoc, type Pix } from "../../src/core/psdLayers";
import type { GroupNode, ShapeNode, Texture } from "../../src/core/types";

initializeCanvas((() => { throw new Error("no canvas in this test"); }) as never, ((w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) })) as never);      // (a browser has its own)
const solid = (w: number, h: number, c: [number, number, number, number]): Pix => { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) d.set(c, i * 4); return { width: w, height: h, data: d }; };
let n = 0; const uid = (p: string) => p + ++n, toTex = (img: Pix, name: string): Texture => ({ id: "tx" + ++n, name, kind: "image", data: `data:fake;${img.width}x${img.height}`, w: img.width, h: img.height } as Texture);
const file = (): PDoc => ({ width: 200, height: 100, imageData: solid(200, 100, [9, 9, 9, 255]), children: [
  { name: "Background", left: 0, top: 0, right: 200, bottom: 100, imageData: solid(200, 100, [255, 255, 255, 255]) },
  { name: "Body", opened: true, opacity: 0.5, children: [{ name: "torso", left: 80, top: 30, right: 120, bottom: 90, imageData: solid(40, 60, [200, 40, 40, 255]) }, { name: "arm", left: 120, top: 30, right: 140, bottom: 70, hidden: true, imageData: solid(20, 40, [40, 40, 200, 255]) }, { name: "nothing", left: 0, top: 0, right: 4, bottom: 4, imageData: solid(4, 4, [0, 0, 0, 0]) }] } as never,
  { name: "Hat", left: 90, top: 10, right: 110, bottom: 30, opacity: 0.8, blendMode: "multiply", imageData: solid(20, 20, [0, 200, 0, 255]) } ] });

describe("a PSD file becomes Tooner layers", () => {
  it("written and read back by the PSD library: names, order, groups, places, opacity, the eye", () => {
    const back = readPsd(writePsd(file() as never, { generateThumbnail: false }), { useImageData: true, skipThumbnail: true }) as unknown as PDoc, r = psdToNodes(back, "hero", { w: 1920, h: 1080 }, toTex, uid), by = (nm: string) => r.nodes.find((q) => q.name === nm)!;
    const root = r.nodes.find((q) => q.id === r.root) as GroupNode; expect(root.name).toBe("hero"); expect(root.children.map((id) => r.nodes.find((q) => q.id === id)!.name)).toEqual(["Background", "Body", "Hat"]);
    expect(root.t.x).toBe(960); expect(root.t.sx).toBeCloseTo(Math.min(864 / 100, 1536 / 200), 6);
    const body = by("Body") as GroupNode; expect(body.kind).toBe("group"); expect(body.opacity).toBeCloseTo(0.5, 2); expect(body.children.map((id) => r.nodes.find((q) => q.id === id)!.name)).toEqual(["torso", "arm"]);      // the empty layer is left out
    const torso = by("torso") as ShapeNode; expect([torso.t.x, torso.t.y]).toEqual([0, 10]); expect(torso.geom).toEqual({ type: "rect", w: 40, h: 60 }); expect((torso.fill as { type: string; scale: number }).type).toBe("texture"); expect((torso.fill as { scale: number }).scale).toBe(40);
    expect(by("arm").visible).toBe(false); expect(by("Hat").opacity).toBeCloseTo(0.8, 2); expect(r.textures.length).toBe(4); expect(r.notes.join(" ")).toMatch(/1 layer had a blend mode/); expect(r.notes.join(" ")).toMatch(/1 empty layer left out/);
  });
  it("a layer mask goes into the picture's transparency; a flat file is one picture", () => {
    const m = solid(10, 10, [0, 0, 0, 255]); for (let i = 0; i < 50; i++) m.data[i * 4] = 255;      // upper half shown
    const out = masked({ left: 5, top: 5, imageData: solid(10, 10, [1, 2, 3, 200]), mask: { left: 5, top: 5, imageData: m, defaultColor: 0 } })!; expect(out.data[3]).toBe(200); expect(out.data[(9 * 10 + 9) * 4 + 3]).toBe(0); expect(masked({ imageData: solid(2, 2, [1, 1, 1, 9]) })!.data[3]).toBe(9);
    const flat = psdToNodes({ width: 50, height: 40, imageData: solid(50, 40, [5, 5, 5, 255]) }, "photo", { w: 1920, h: 1080 }, toTex, uid); expect(flat.nodes.length).toBe(2); expect((flat.nodes[0] as ShapeNode).geom).toEqual({ type: "rect", w: 50, h: 40 });
  });
});
describe("Tooner layers become a PSD file", () => {
  it("cut out of a drawing on black and one on white: colours and transparency as they were, cropped", () => {
    const w = 8, h = 6, B = solid(w, h, [0, 0, 0, 255]), Wt = solid(w, h, [255, 255, 255, 255]), px = (P: Pix, x: number, y: number, c: number[]) => P.data.set(c, (y * w + x) * 4);
    for (const [x, y] of [[2, 1], [3, 1], [2, 2], [3, 2]]) { px(B, x, y, [200, 100, 50, 255]); px(Wt, x, y, [200, 100, 50, 255]); }      // solid
    px(B, 5, 3, [100, 50, 25, 255]); px(Wt, 5, 3, [227, 177, 152, 255]);      // the same colour, half see-through
    const c = cutOut(B, Wt)!; expect([c.left, c.top, c.pix.width, c.pix.height]).toEqual([2, 1, 4, 3]); expect([...c.pix.data.slice(0, 4)]).toEqual([200, 100, 50, 255]);
    const half = [...c.pix.data.slice((2 * 4 + 3) * 4, (2 * 4 + 3) * 4 + 4)]; expect(half[3]).toBeGreaterThan(120); expect(half[3]).toBeLessThan(135); expect(Math.abs(half[0] - 200)).toBeLessThan(6); expect(Math.abs(half[2] - 50)).toBeLessThan(6); expect(cutOut(solid(4, 4, [0, 0, 0, 255]), solid(4, 4, [255, 255, 255, 255]))).toBeNull();
  });
  it("the file opens again with the same layers in the same places", () => {
    const red = { pix: solid(30, 20, [250, 0, 0, 255]), left: 40, top: 50 }, doc = toPsd(160, 120, [{ name: "Sky", cut: { pix: solid(160, 120, [0, 0, 250, 255]), left: 0, top: 0 } }, { name: "Max", children: [{ name: "head", cut: red }, { name: "gone", cut: null }] }, { name: "Empty group", children: [] }], solid(160, 120, [1, 1, 1, 255]));
    const back = readPsd(writePsd(doc as never, { generateThumbnail: false }), { useImageData: true, skipThumbnail: true }) as unknown as PDoc; expect([back.width, back.height]).toEqual([160, 120]); expect(back.children!.map((l) => l.name)).toEqual(["Sky", "Max"]);
    const head = back.children![1].children![0]; expect(back.children![1].children!.length).toBe(1); expect([head.name, head.left, head.top, head.right, head.bottom]).toEqual(["head", 40, 50, 70, 70]); expect([...head.imageData!.data.slice(0, 4)]).toEqual([250, 0, 0, 255]);
  });
});
