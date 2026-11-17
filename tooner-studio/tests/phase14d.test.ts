// Phase 14C+: clean cut edges, and cut pieces as animatable scene objects.
import { describe, it, expect } from "vitest";
import { buildCut, defringe, growMask, maskArea, type Pix } from "../src/engine/cutout";
import { alphaBounds, cropTo, depthFactor, pieceToProp, separateObjects } from "../src/engine/pieces";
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
    const { pix, lasso } = tentScene(), r = buildCut(pix, lasso, { shrink: 2, feather: 3, grow: 1 });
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
