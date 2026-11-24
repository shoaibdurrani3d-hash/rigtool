// Phase 14A: parallax depth for screen-fixed backgrounds.
import { describe, it, expect } from "vitest";
import { parallaxFor, parallaxRect } from "../src/engine/parallax";
import { defaultCamera, cameraStateAt } from "../src/engine/camera";

const W = 1280, H = 720;
const still = cameraStateAt(defaultCamera(W, H), 0);
const panned = { ...still, tx: still.tx + 100 };

describe("Phase 14A: parallax", () => {
  it("no depth, or a still camera, leaves a layer alone", () => {
    expect(parallaxFor(undefined, panned, W, H)).toEqual({ dx: 0, dy: 0, zoom: 1 });
    const x = parallaxFor(0.5, still, W, H);
    expect(x.dx + 0).toBeCloseTo(0); expect(x.zoom).toBeCloseTo(1);
  });
  it("a camera pan moves near layers more than far ones, opposite to the pan", () => {
    const far = parallaxFor(0.1, panned, W, H), near = parallaxFor(1.3, panned, W, H);
    expect(far.dx).toBeCloseTo(-10); expect(near.dx).toBeCloseTo(-130);
    expect(Math.abs(near.dx)).toBeGreaterThan(Math.abs(far.dx));
  });
  it("zooming in scales near layers more", () => {
    const zin = { ...still, dist: still.dist / 2 };
    expect(parallaxFor(0.2, zin, W, H).zoom).toBeCloseTo(1.2);
    expect(parallaxFor(1, zin, W, H).zoom).toBeCloseTo(2);
  });
  it("the shift never shows the image edge", () => {
    const r = parallaxRect(1280, 720, W, H, { dx: -500, dy: 0, zoom: 1 }, 1.1);
    expect(r.x).toBeCloseTo(W - r.w);            // pinned at the edge
    expect(r.x + r.w).toBeGreaterThanOrEqual(W - 1e-6);
    const none = parallaxRect(1280, 720, W, H, { dx: 50, dy: 0, zoom: 1 }, 1);
    expect(none).toEqual({ x: 0, y: 0, w: W, h: H });
  });
});
