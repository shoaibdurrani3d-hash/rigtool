// Phase 14C+: clean cut edges, and cut pieces as animatable scene objects.
import { describe, it, expect } from "vitest";
import { buildCut, defringe, growMask, maskArea, type Pix } from "../src/engine/cutout";
import { alphaBounds, cropTo, depthFactor, pieceToProp, placeInFrontOfCamera, separateObjects } from "../src/engine/pieces";
import { newProject } from "../src/engine/project";
import { propFrame } from "../src/engine/props";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import type { ImageLayer } from "../src/engine/types";

const W = 80, H = 60;
const solid = (r: number, g: number, b: number): Pix => { const d = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = 255; } return { data: d, width: W, height: H }; };
const rect = (x0: number, y0: number, x1: number, y1: number) => { const m = new Uint8Array(W * H); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m[y * W + x] = 255; return m; };

// a dark-green object on pale sky; the lasso is 2px too wide, so its outer ring is pale
function tentScene() {
  const p = solid(230, 240, 255);
  for (let y = 15; y < 45; y++) for (let x = 20; x < 60; x++) { const i = (y * W + x) * 4; p.data[i] = 40; p.data[i + 1] = 90; p.data[i + 2] = 40; }
  return { pix: p, lasso: rect(18, 13, 62, 47) };
}

describe("Phase 14C+: clean edges", () => {
  it("the cut starts inside the lasso: the pale ring is not part of it", () => {
    const { pix, lasso } = tentScene(), c = buildCut(pix, lasso, { shrink: 3, feather: 0 }).cut;
    const a = (x: number, y: number) => c.data[(y * W + x) * 4 + 3];
    expect(a(40, 30)).toBe(255);           // inside the object
    expect(a(19, 30)).toBe(0); expect(a(20, 30)).toBe(0);   // the pale ring and what the shrink took off
    expect(a(21, 30)).toBe(255);                              // lasso edge at 18, shrink 3: the piece starts at 21
  });
  it("with no shrink the pale ring is there, and the fringe clean-up pulls it toward the object", () => {
    const { pix, lasso } = tentScene();
    const raw = buildCut(pix, lasso, { shrink: 0, feather: 0, clean: false }).cut, clean = buildCut(pix, lasso, { shrink: 0, feather: 0, clean: true }).cut;
    const px = (p: Pix, x: number, y: number) => p.data[(y * W + x) * 4];
    expect(px(raw, 18, 30)).toBe(230);                    // the sky rim, pale
    expect(px(clean, 18, 30)).toBeLessThan(150);          // pulled down toward the green
    expect(px(clean, 40, 30)).toBe(40);                   // the object itself is untouched
  });
  it("defringe leaves pixels alone that are as dark as the object", () => {
    const { pix } = tentScene(), out = defringe(pix, rect(20, 15, 60, 45), 2);
    expect(out.data[(15 * W + 30) * 4]).toBe(40);
  });
  it("the hole is wider than the piece's soft edge, so no ring of the object is left behind", () => {
    const { pix, lasso } = tentScene(), r = buildCut(pix, lasso, { shrink: 2, feather: 3, grow: 1, smooth: 0 });
    expect(maskArea(r.hole)).toBeGreaterThanOrEqual(maskArea(growMask(lasso, W, H, 4)));
    for (let i = 0; i < W * H; i++) if (r.cut.data[i * 4 + 3] > 0) expect(r.hole[i]).toBe(255);   // everything the piece covers is inside the hole
  });
});

describe("Phase 14C+: pieces", () => {
  it("bounds and crop", () => {
    const { pix, lasso } = tentScene(), cut = buildCut(pix, lasso, { shrink: 0, feather: 0 }).cut, b = alphaBounds(cut, 8, 0)!;
    expect(b).toEqual({ x0: 18, y0: 13, x1: 61, y1: 46 });
    const c = cropTo(cut, b); expect(c.width).toBe(44); expect(c.height).toBe(34);
    expect(alphaBounds({ data: new Uint8ClampedArray(W * H * 4), width: W, height: H })).toBeNull();
  });
  it("separates objects: big regions alone, small bits gathered into one", () => {
    const d = new Uint8ClampedArray(W * H * 4), on = (x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) d[(y * W + x) * 4 + 3] = 255; };
    on(5, 5, 25, 25); on(40, 10, 70, 40); on(35, 50, 37, 52); on(60, 55, 62, 57);
    const parts = separateObjects({ data: d, width: W, height: H }, { minShare: 0.02 });
    expect(parts.length).toBe(3);
    expect(parts[0].area).toBe(900);                          // the biggest first
    expect(parts[1].area).toBe(400); expect(parts[2].area).toBe(8);   // two specks together
  });
  it("depth keeps the look: a piece pushed back is bigger and further from the middle by the same factor", () => {
    const P = newProject(), D = depthFactor(P, 1000), cs = cameraStateAt(P.camera, 0);
    expect(D.k).toBeCloseTo((cs.dist + 1000) / cs.dist, 6); expect(D.k).toBeGreaterThan(1);
    expect(depthFactor(P, 0).k).toBe(1);
  });
  it("a piece placed at ANY depth is drawn where it was on the background, at the same size", () => {
    const P = newProject(), bg: ImageLayer = { id: "bg", kind: "image", name: "bg", visible: true, src: "", w: 1376, h: 768, x: 0, y: 0, z: 0, scale: 1, fit: "cover" };
    const b = { x0: 300, y0: 200, x1: 499, y1: 399 };            // a 200 x 200 piece of the picture
    const kc = Math.max(P.width / 1376, P.height / 768), want = { x: (P.width - 1376 * kc) / 2 + 400 * kc, y: (P.height - 768 * kc) / 2 + 300 * kc, w: 200 * kc };
    const cam = makeProjector(cameraStateAt(P.camera, 0), P.width, P.height);
    for (const z of [0, 400, 1500]) {
      const l = pieceToProp(P, { data: new Uint8ClampedArray(4), width: 1, height: 1 }, b, bg, { name: "p", z, src: "x" });
      const f = propFrame(P, l, 0, cam)!;
      expect(f.x).toBeCloseTo(want.x, 1); expect(f.y).toBeCloseTo(want.y, 1);
      expect(f.s * 200).toBeCloseTo(want.w, 1);                  // the drawn width (art 200 px * on-screen scale)
    }
  });
  it("a piece is animatable: every transform is a keyframe track, and it stands in the world as a card", () => {
    const P = newProject(), bg: ImageLayer = { id: "bg", kind: "image", name: "bg", visible: true, src: "", w: 100, h: 100, x: 0, y: 0, z: 0, scale: 1, fit: "cover" };
    const l = pieceToProp(P, { data: new Uint8ClampedArray(4), width: 1, height: 1 }, { x0: 0, y0: 0, x1: 49, y1: 49 }, bg, { name: "p", z: 100, src: "x" });
    for (const k of ["x", "y", "z", "rx", "ry", "rot", "scale", "opacity"]) expect(l.tracks[k]?.length).toBe(1);
    expect(l.billboard).toBe(false); expect(l.unlit).toBe(true); expect(l.w).toBe(50); expect(l.h).toBe(50);
  });
  it("turning a card (Facing +) swings its right end AWAY from the camera: x = cos, z = sin, the way the Map draws it", () => {
    const P = newProject(), bg: ImageLayer = { id: "bg", kind: "image", name: "bg", visible: true, src: "", w: 100, h: 100, x: 0, y: 0, z: 0, scale: 1, fit: "cover" };
    const l = pieceToProp(P, { data: new Uint8ClampedArray(4), width: 1, height: 1 }, { x0: 0, y0: 0, x1: 99, y1: 99 }, bg, { name: "p", z: 0, src: "x" });
    l.tracks.x = [{ t: 0, v: 300 }];                                    // left of the middle of the frame
    const cam = makeProjector(cameraStateAt(P.camera, 0), P.width, P.height);
    l.tracks.ry = [{ t: 0, v: 60 }]; const away = propFrame(P, l, 0, cam)!;
    l.tracks.ry = [{ t: 0, v: -60 }]; const toward = propFrame(P, l, 0, cam)!;
    // a far end converges toward the middle of the frame, so for a card on the left its screen x-axis is longer when the right end is far
    expect(away.ax[0]).toBeGreaterThan(toward.ax[0]);
    l.tracks.ry = [{ t: 0, v: 0 }]; const flat = propFrame(P, l, 0, cam)!;
    expect(Math.hypot(away.ax[0], away.ax[1])).toBeLessThan(Math.hypot(flat.ax[0], flat.ax[1]));   // and a turned card is narrower than a flat one
  });
});

import { magicSelect } from "../src/engine/cutout";
describe("Phase 14C+: magic select (click an object, stops at its white border)", () => {
  const MW = 120, MH = 90;
  // orange sky; a blue object with a 4px white border ring; a white highlight inside it; a second object
  function sticker(gap = 0) {
    const d = new Uint8ClampedArray(MW * MH * 4);
    const put = (x: number, y: number, r: number, g: number, b: number) => { const i = (y * MW + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; };
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) put(x, y, 230, 130, 40);
    const box = (x0: number, y0: number, x1: number, y1: number, col: number[]) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) put(x, y, col[0], col[1], col[2]); };
    box(16, 16, 64, 64, [255, 255, 255]);                    // white border ring (4px)
    box(20, 20, 60, 60, [40, 70, 160]);                     // the object
    box(30, 30, 36, 36, [250, 250, 250]);                   // a white highlight inside the object
    if (gap) box(38, 16, 38 + gap, 20, [230, 130, 40]);     // a gap in the border (sky shows through)
    box(80, 20, 110, 60, [255, 255, 255]); box(83, 23, 107, 57, [30, 140, 60]);   // a second sticker, to the right
    return { data: d, width: MW, height: MH } as Pix;
  }
  it("clicking inside selects the object up to its border, not the border, not the sky, not the neighbour", () => {
    const r = magicSelect(sticker(), 45, 45), at = (x: number, y: number) => r.mask[y * MW + x];
    expect(at(45, 45)).toBe(255); expect(at(21, 21)).toBe(255); expect(at(59, 59)).toBe(255);
    expect(at(18, 18)).toBe(0);                  // the white border is left out
    expect(at(5, 5)).toBe(0); expect(at(95, 40)).toBe(0); expect(r.leaked).toBe(false);
  });
  it("a white highlight inside the object is part of it", () => {
    const r = magicSelect(sticker(), 45, 45); expect(r.mask[32 * MW + 32]).toBe(255);
  });
  it("includeBorder takes the white ring too, but only the ring", () => {
    const r = magicSelect(sticker(), 45, 45, { includeBorder: true }), at = (x: number, y: number) => r.mask[y * MW + x];
    expect(at(18, 18)).toBe(255); expect(at(16, 40)).toBe(255); expect(at(12, 40)).toBe(0);
  });
  it("clicking on the border itself still selects the object next to it", () => {
    const r = magicSelect(sticker(), 18, 40); expect(r.mask[45 * MW + 45]).toBe(255);
  });
  it("a small gap in the border is bridged; a big one is reported as a leak", () => {
    const small = magicSelect(sticker(2), 45, 45, { close: 2 }); expect(small.leaked).toBe(false); expect(small.mask[5 * MW + 5]).toBe(0);
    const big = magicSelect(sticker(14), 45, 45, { close: 2 }); expect(big.leaked).toBe(true);
  });
  it("colour mode: selects the connected area of similar colour", () => {
    const r = magicSelect(sticker(), 45, 45, { mode: "colour", tolerance: 30 });
    expect(r.mask[45 * MW + 45]).toBe(255); expect(r.mask[32 * MW + 32]).toBe(0); expect(r.mask[5 * MW + 5]).toBe(0);
  });
  it("a click outside the picture selects nothing", () => { expect(magicSelect(sticker(), -5, 10).area).toBe(0); });
});

describe("Phase 14C+: pieces are placed in front of the camera, whatever the camera is doing", () => {
  const POSES: [string, Partial<{ yaw: number; pitch: number; roll: number; dist: number; fov: number; tx: number; ty: number; tz: number; shiftX: number }>][] = [
    ["straight on", {}],
    ["turned 25 deg", { yaw: 25 }],
    ["tilted down 15 deg", { pitch: 15 }],
    ["turned, tilted and rolled", { yaw: -30, pitch: -12, roll: 7 }],
    ["pulled back with a long lens, off to one side", { dist: 3100, fov: 18, tx: 1500, ty: 400, tz: 300 }],
    ["lens shifted", { shiftX: 0.1 }]
  ];
  for (const [name, pose] of POSES) {
    it(`${name}: a piece at any spread covers the same screen spot at the same size, square-on`, () => {
      const P = newProject(); Object.assign(P.camera.base, pose);
      const bg: ImageLayer = { id: "bg", kind: "image", name: "bg", visible: true, src: "", w: 1376, h: 768, x: 0, y: 0, z: 0, scale: 1, fit: "cover" };
      const b = { x0: 300, y0: 200, x1: 499, y1: 399 }, kc = Math.max(P.width / 1376, P.height / 768);
      const want = { x: (P.width - 1376 * kc) / 2 + 400 * kc, y: (P.height - 768 * kc) / 2 + 300 * kc };
      const cam = makeProjector(cameraStateAt(P.camera, 0), P.width, P.height);
      for (const spread of [0, 600, 2500]) {
        const l = pieceToProp(P, { data: new Uint8ClampedArray(4), width: 1, height: 1 }, b, bg, { name: "p", z: spread, src: "x", t: 0 }), f = propFrame(P, l, 0, cam)!;
        expect(f.x).toBeCloseTo(want.x, 0); expect(f.y).toBeCloseTo(want.y, 0);
        expect(f.ax[0] * 200).toBeCloseTo(200 * kc, 0); expect(f.ay[1] * 200).toBeCloseTo(200 * kc, 0);       // the same drawn size
        expect(Math.abs(f.ax[1]) * 200).toBeLessThan(0.6); expect(Math.abs(f.ay[0]) * 200).toBeLessThan(0.6);    // not skewed or turned on screen
      }
    });
  }
  it("it is placed IN FRONT of the camera, spread further away than the target, never behind or beside it", () => {
    const P = newProject(); Object.assign(P.camera.base, { yaw: 30, pitch: 10 });
    const cs = cameraStateAt(P.camera, 0), cam = makeProjector(cs, P.width, P.height);
    for (const spread of [0, 500, 2000]) {
      const q = placeInFrontOfCamera(P, 0, 960, 540, spread), v = [q.pos[0] - cam.pos[0], q.pos[1] - cam.pos[1], q.pos[2] - cam.pos[2]];
      const along = v[0] * cam.forward[0] + v[1] * cam.forward[1] + v[2] * cam.forward[2];
      expect(along).toBeCloseTo(cs.dist + spread, 3);                                        // distance along the view direction
    }
  });
});

describe("Phase 14C+: magic select inside a search area (a brushed / penned mask)", () => {
  const AW = 100, AH = 60;
  const flat = () => { const d = new Uint8ClampedArray(AW * AH * 4); for (let i = 0; i < AW * AH; i++) { d[i * 4] = 200; d[i * 4 + 1] = 190; d[i * 4 + 2] = 170; d[i * 4 + 3] = 255; } return { data: d, width: AW, height: AH } as Pix; };
  const area = (x0: number, y0: number, x1: number, y1: number) => { const m = new Uint8Array(AW * AH); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m[y * AW + x] = 255; return m; };
  it("with no border and no colour change, the search area is the boundary: the selection fills exactly the area", () => {
    const lim = area(20, 10, 60, 50), r = magicSelect(flat(), 40, 30, { mode: "colour", tolerance: 30, limit: lim });
    expect(r.area).toBe(40 * 40); expect(r.leaked).toBe(false);
    for (let i = 0; i < r.mask.length; i++) if (r.mask[i]) expect(lim[i]).toBe(255);
  });
  it("without the area the same click would take the whole picture (and be reported as a leak)", () => {
    expect(magicSelect(flat(), 40, 30, { mode: "colour", tolerance: 30 }).leaked).toBe(true);
  });
  it("the object inside the area is selected, the neighbour of the same colour outside it is not", () => {
    const p = flat(); for (let y = 15; y < 45; y++) for (let x = 30; x < 50; x++) { const i = (y * AW + x) * 4; p.data[i] = 30; p.data[i + 1] = 60; p.data[i + 2] = 150; }
    for (let y = 15; y < 45; y++) for (let x = 50; x < 70; x++) { const i = (y * AW + x) * 4; p.data[i] = 30; p.data[i + 1] = 60; p.data[i + 2] = 150; }       // a same-coloured neighbour touching it
    const r = magicSelect(p, 40, 30, { mode: "colour", tolerance: 30, limit: area(25, 10, 52, 50) }), at = (x: number, y: number) => r.mask[y * AW + x];
    expect(at(40, 30)).toBe(255); expect(at(60, 30)).toBe(0); expect(at(27, 30)).toBe(0);      // (the pale ground inside the area is a different colour)
    expect(at(51, 30)).toBe(255);                                                               // the blue stops where the area stops
    expect(at(52, 30)).toBe(0);
  });
  it("border mode: a leaky border cannot escape the area", () => {
    const p = flat(); for (let y = 10; y < 50; y++) for (let x = 20; x < 60; x++) { const i = (y * AW + x) * 4, edge = x < 24 || x >= 56 || y < 14 || y >= 46; if (edge && !(x === 20 && y > 25 && y < 40)) { p.data[i] = p.data[i + 1] = p.data[i + 2] = 255; } }   // a white ring with a gap
    const r = magicSelect(p, 40, 30, { close: 2, limit: area(10, 5, 70, 55) });
    expect(r.leaked).toBe(false);
    const inside = (x: number, y: number) => x >= 10 && x < 70 && y >= 5 && y < 55;
    for (let i = 0; i < r.mask.length; i++) if (r.mask[i]) expect(inside(i % AW, Math.floor(i / AW))).toBe(true);
  });
  it("clicking outside the search area selects nothing", () => {
    expect(magicSelect(flat(), 5, 5, { mode: "colour", tolerance: 30, limit: area(20, 10, 60, 50) }).area).toBe(0);
    expect(magicSelect(flat(), 5, 5, { limit: area(20, 10, 60, 50) }).area).toBe(0);
  });
});

describe("Phase 14C+: the selection never leaves the search area", () => {
  it("not even by the border gap-bridging (it used to spill a few px)", () => {
    const W2 = 100, H2 = 60, d = new Uint8ClampedArray(W2 * H2 * 4);
    for (let i = 0; i < W2 * H2; i++) { d[i * 4] = 40; d[i * 4 + 1] = 70; d[i * 4 + 2] = 150; d[i * 4 + 3] = 255; }
    for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) if (x === 70 || y === 5) { const i = (y * W2 + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; }       // white lines
    const lim = new Uint8Array(W2 * H2); for (let y = 10; y < 50; y++) for (let x = 20; x < 66; x++) lim[y * W2 + x] = 255;
    const r = magicSelect({ data: d, width: W2, height: H2 }, 40, 30, { close: 3, limit: lim });
    expect(r.area).toBeGreaterThan(0);
    for (let i = 0; i < r.mask.length; i++) if (r.mask[i]) expect(lim[i]).toBe(255);
  });
});

import { crispAlpha, featherMask, sharpenPix, smoothMask } from "../src/engine/cutout";
describe("Phase 14C+: crisp edges", () => {
  const CW = 60, CH = 40;
  const box = () => { const m = new Uint8Array(CW * CH); for (let y = 10; y < 30; y++) for (let x = 15; x < 45; x++) m[y * CW + x] = 255; return m; };
  const ramp = (a: Uint8ClampedArray, y = 20) => { let n = 0; for (let x = 0; x < CW; x++) { const v = a[y * CW + x]; if (v > 8 && v < 247) n++; } return n; };   // pixels in a row that are neither clear nor solid
  it("a feathered edge is several px wide; crisp steepens it to about one pixel", () => {
    const soft = featherMask(box(), CW, CH, 3);
    expect(ramp(soft)).toBeGreaterThan(8);
    expect(ramp(crispAlpha(soft, 0.7))).toBeLessThanOrEqual(5);
    expect(ramp(crispAlpha(soft, 1))).toBeLessThanOrEqual(2);
    expect(ramp(crispAlpha(soft, 0))).toBe(ramp(soft));                  // 0 = unchanged
  });
  it("crisp keeps the inside solid and the outside clear, and the half-way line where it was", () => {
    const soft = featherMask(box(), CW, CH, 2), c = crispAlpha(soft, 0.8);
    expect(c[20 * CW + 30]).toBe(255); expect(c[20 * CW + 2]).toBe(0);
    const edge = (a: Uint8ClampedArray) => { for (let x = 0; x < CW; x++) if (a[20 * CW + x] >= 128) return x; return -1; };
    expect(Math.abs(edge(c) - edge(soft))).toBeLessThanOrEqual(1);
  });
  it("smoothing removes specks and tiny holes, and a 1px bump on the outline", () => {
    const m = box(); m[3 * CW + 3] = 255; m[4 * CW + 3] = 255;              // a 2px speck
    m[20 * CW + 30] = 0;                                                      // a 1px hole
    m[9 * CW + 30] = 255;                                                     // a 1px bump on the top edge
    const s = smoothMask(m, CW, CH, 1);
    expect(s[3 * CW + 3]).toBe(0); expect(s[20 * CW + 30]).toBe(255); expect(s[9 * CW + 30]).toBe(0);
    expect(s[20 * CW + 25]).toBe(255);                                        // the object itself is intact
  });
  it("smoothing 0 passes and no speck removal leaves a clean copy", () => {
    const m = box(); const s = smoothMask(m, CW, CH, 0, 0); expect(Array.from(s)).toEqual(Array.from(m)); expect(s).not.toBe(m);
  });
  it("sharpen raises contrast at a colour edge and leaves flat areas alone", () => {
    const d = new Uint8ClampedArray(20 * 10 * 4); for (let y = 0; y < 10; y++) for (let x = 0; x < 20; x++) { const i = (y * 20 + x) * 4, v = x < 10 ? 100 : 160; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
    const out = sharpenPix({ data: d, width: 20, height: 10 }, 0.8);
    expect(out.data[(5 * 20 + 9) * 4]).toBeLessThan(100); expect(out.data[(5 * 20 + 10) * 4]).toBeGreaterThan(160);     // overshoot on both sides of the edge
    expect(out.data[(5 * 20 + 3) * 4]).toBe(100); expect(out.data[(5 * 20 + 16) * 4]).toBe(160);
    expect(Array.from(sharpenPix({ data: d, width: 20, height: 10 }, 0).data)).toEqual(Array.from(d));
  });
  it("buildCut: the default is crisp, a softer setting gives a wider fade", () => {
    const W3 = 80, H3 = 60, d = new Uint8ClampedArray(W3 * H3 * 4).fill(255), sel = new Uint8Array(W3 * H3);
    for (let y = 15; y < 45; y++) for (let x = 20; x < 60; x++) { sel[y * W3 + x] = 255; const i = (y * W3 + x) * 4; d[i] = 40; d[i + 1] = 90; d[i + 2] = 40; }
    const row = (c: Pix) => { let n = 0; for (let x = 0; x < W3; x++) { const v = c.data[(30 * W3 + x) * 4 + 3]; if (v > 8 && v < 247) n++; } return n; };
    const crisp = buildCut({ data: d, width: W3, height: H3 }, sel, { feather: 3, crisp: 0.9 }).cut, soft = buildCut({ data: d, width: W3, height: H3 }, sel, { feather: 3, crisp: 0 }).cut;
    expect(row(crisp)).toBeLessThan(row(soft)); expect(row(crisp)).toBeLessThanOrEqual(4);
  });
});
