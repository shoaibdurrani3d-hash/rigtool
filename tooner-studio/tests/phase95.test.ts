import { describe, expect, it } from "vitest";
import { camScene, cameraStateAt, fovFromLens, lensFromFov, makeProjector } from "../src/engine/camera";
import { dofBlur } from "../src/engine/render";
import { flatten, type VPath } from "../src/vector/geom";
import { newProject } from "../src/engine/project";
import { DEFAULT_LIFE, lifeTorsoScale, withLife } from "../src/engine/timeline";
import { faceWobbleAt, wobbleCurve, WOBBLE_STYLES } from "../src/engine/wobble";
import { warpFrame, type FKFrame } from "../src/facekit/kit";
import { parseScript } from "../src/story/script";
import type { Animated, FaceKitLayer } from "../src/engine/types";

const line = (x0: number, y0: number, x1: number, y1: number): VPath => ({ closed: false, nodes: [{ x: x0, y: y0, ix: 0, iy: 0, ox: 0, oy: 0 }, { x: x1, y: y1, ix: 0, iy: 0, ox: 0, oy: 0 }] });

describe("path camera", () => {
  it("free mode: the frame centre travels along the path", () => {
    const p = newProject(1080, 1920);
    camScene.paths.set("P", { flat: flatten(line(200, 1500, 540, 600)), z: 0 });
    p.camera.paths = [{ layer: "P", mode: "free" }];
    p.camera.keys.along = [{ t: 0, v: 0, ease: "linear" }, { t: 2, v: 1, ease: "linear" }];
    for (const [t, x, y] of [[0, 200, 1500], [1, 370, 1050], [2, 540, 600]]) {
      const cs = cameraStateAt(p.camera, t), cam = makeProjector(cs, 1080, 1920), q = cam.project([x, y, 0])!;
      expect(q.x).toBeCloseTo(540, 0); expect(q.y).toBeCloseTo(960, 0);
    }
  });
  it("target mode keeps the target in the frame centre from anywhere on the path", () => {
    const p = newProject(1080, 1920);
    camScene.paths.set("P", { flat: flatten(line(900, 1600, 540, 700)), z: 0 });
    p.camera.paths = [{ layer: "P", mode: "target" }];
    p.camera.base.tx = 540; p.camera.base.ty = 700; p.camera.base.tz = 0;
    p.camera.keys.along = [{ t: 0, v: 0, ease: "linear" }, { t: 1, v: 1, ease: "linear" }];
    for (const t of [0, 0.3, 0.7, 1]) {
      const cs = cameraStateAt(p.camera, t), cam = makeProjector(cs, 1080, 1920), q = cam.project([540, 700, 0])!;
      expect(q.x).toBeCloseTo(540, 1); expect(q.y).toBeCloseTo(960, 1);
    }
    // from the bottom right it looks up and to the left
    const c0 = cameraStateAt(p.camera, 0);
    expect(c0.yaw).toBeLessThan(0); expect(c0.pitch).toBeLessThan(0);
  });
  it("follows a character through a callback and only within its time range", () => {
    const p = newProject(1080, 1920);
    camScene.paths.set("P", { flat: flatten(line(800, 1200, 800, 1200.1)), z: 0 });
    camScene.follow = () => [300, 500, 0];
    p.camera.paths = [{ layer: "P", mode: "target", follow: "hero", t0: 1, t1: 2 }];
    const inside = cameraStateAt(p.camera, 1.5), outside = cameraStateAt(p.camera, 0.5);
    expect(inside.tx).toBe(300); expect(inside.ty).toBe(500);
    expect(outside.tx).toBe(p.camera.base.tx);
    camScene.follow = null;
  });
  it("lens mm <-> field of view, and lens shift moves the frame", () => {
    const fov = fovFromLens(50, 1080, 1920);
    expect(lensFromFov(fov, 1080, 1920)).toBeCloseTo(50, 5);
    expect(fovFromLens(24, 1920, 1080)).toBeGreaterThan(fovFromLens(85, 1920, 1080));
    const p = newProject(1080, 1920), cs = cameraStateAt(p.camera, 0);
    const a = makeProjector(cs, 1080, 1920).project([540, 960, 0])!, b = makeProjector({ ...cs, shiftX: 0.1 }, 1080, 1920).project([540, 960, 0])!;
    expect(b.x - a.x).toBeCloseTo(108, 3);
  });
  it("depth of field: sharp at the focus, blurrier further away, off at f 0", () => {
    const cs = { dist: 1000, fstop: 2.8 };
    expect(dofBlur(cs, 1000, 1920)).toBeCloseTo(0, 5);
    expect(dofBlur(cs, 3000, 1920)).toBeGreaterThan(dofBlur(cs, 1500, 1920));
    expect(dofBlur({ ...cs, fstop: 8 }, 3000, 1920)).toBeLessThan(dofBlur(cs, 3000, 1920));
    expect(dofBlur({ dist: 1000, fstop: 0 }, 3000, 1920)).toBe(0);
    expect(dofBlur({ ...cs, focus: 3000 }, 3000, 1920)).toBeCloseTo(0, 5);
  });
});

describe("idle life", () => {
  const L = { id: "c1", life: { ...DEFAULT_LIFE } } as unknown as Animated;
  it("keeps moving on a frozen pose: breathing, sway, legs", () => {
    const pose = { a: [10, 0, -10, 0], l: [0, 0, 0, 0], sq: [100, 100] };
    const frames = [0, 0.7, 1.4, 2.1, 2.8].map((t) => withLife(pose, L, t));
    const vary = (f: (p: ReturnType<typeof withLife>) => number) => Math.max(...frames.map(f)) - Math.min(...frames.map(f));
    expect(vary((p) => (p.sq as number[])[1])).toBeGreaterThan(0.5);
    expect(vary((p) => p.l![0])).toBeGreaterThan(0.5);
    expect(vary((p) => p.b || 0)).toBeGreaterThan(0.3);
    // subtle: never more than a few degrees
    for (const p of frames) { expect(Math.abs(p.l![0])).toBeLessThan(5); expect(Math.abs((p.sq as number[])[1] - 100)).toBeLessThan(2); }
  });
  it("is off unless switched on; the torso breathes on rigs", () => {
    const off = { id: "c1" } as unknown as Animated;
    expect(lifeTorsoScale(off, 1)).toBe(1);
    const vals = [0, 0.8, 1.7].map((t) => lifeTorsoScale(L, t));
    expect(Math.max(...vals) - Math.min(...vals)).toBeGreaterThan(0.005);
  });
});

describe("face wobble and warp", () => {
  it("every style settles back to rest", () => {
    for (const st of WOBBLE_STYLES) { expect(wobbleCurve(st, 0)).toBe(0); expect(wobbleCurve(st, 1)).toBe(0); expect(Math.abs(wobbleCurve(st, 0.97))).toBeLessThan(0.05); }
    expect(wobbleCurve("anticipate", 0.12)).toBeLessThan(0);      // squash first
    expect(wobbleCurve("overshoot", 0.1)).toBeGreaterThan(0);     // stretches up first
  });
  it("stretches on expression changes, scaled by intensity", () => {
    const k = { exprs: [{ id: "a", name: "happy", t: 1 }], wobble: { on: true, style: "overshoot", amount: 0.2, dur: 0.6, dir: "up-down", head: true } } as unknown as FaceKitLayer;
    expect(faceWobbleAt(k, 0.5)).toEqual([1, 1]);
    const [sx, sy] = faceWobbleAt(k, 1.06);
    expect(sy).toBeGreaterThan(1.02); expect(sx).toBeLessThan(1);
    k.wobble!.amount = 0.4;
    expect(faceWobbleAt(k, 1.06)[1] - 1).toBeCloseTo((sy - 1) * 2, 5);
    k.wobble!.on = false;
    expect(faceWobbleAt(k, 1.06)).toEqual([1, 1]);
  });
  it("warp bends the drawn points", () => {
    const F: FKFrame = { parts: [{ part: {} as never, draws: [{ shape: { start: [0, -100], segs: [[[0, -50], [0, 50], [0, 100]]], closed: false }, style: {} as never, op: 1 } as never], marks: [], anchors: {} }] };
    const b = warpFrame(F, 100, { bulge: 0, taper: 0, bend: 1 }).parts[0].draws[0].shape;
    expect(b.start[0]).toBeGreaterThan(20);                        // top shifted sideways
    const t = warpFrame(F, 100, { bulge: 0, taper: 0, bend: 0 });
    expect(t).toBe(F);
  });
});

describe("story script 9.5", () => {
  it("parses camera path, depth of field and zoom per shot", () => {
    const d = parseScript("CAST: Ann = man\nMOTION: overshoot wobble 0.2\nSHOT medium on Ann | path: bottom right | dof: 2.8 | zoom: 1.3x\nNARRATOR: Hello there.");
    expect(d.errors).toEqual([]);
    expect(d.shots[0]).toMatchObject({ path: "bottom-right", dof: 2.8, zoom: 1.3 });
    expect(d.motion).toContain("wobble");
  });
});

describe("9.6", () => {
  it("a path blends in from the camera before it (no jump at the cut)", () => {
    const p = newProject(1080, 1920);
    camScene.paths.set("A", { flat: flatten(line(540, 900, 540, 900.5)), z: 0 });
    camScene.paths.set("B", { flat: flatten(line(100, 900, 540, 900)), z: 0 });
    p.camera.base.tx = 540; p.camera.base.ty = 900;
    p.camera.paths = [{ layer: "A", mode: "target", t0: 0, t1: 2 }, { layer: "B", mode: "target", t0: 2, t1: 4, blendIn: 0.5 }];
    p.camera.keys.along = [{ t: 0, v: 0, ease: "linear" }, { t: 1.99, v: 1, ease: "hold" }, { t: 2, v: 0, ease: "linear" }, { t: 4, v: 1, ease: "linear" }];
    const before = cameraStateAt(p.camera, 1.999), at = cameraStateAt(p.camera, 2.0001), later = cameraStateAt(p.camera, 2.6);
    expect(Math.abs(at.yaw - before.yaw)).toBeLessThan(0.5);           // continuous at the boundary
    const noBlend = { ...p.camera, paths: [p.camera.paths[0], { ...p.camera.paths[1], blendIn: 0 }] };
    expect(Math.abs(cameraStateAt(noBlend, 2.0001).yaw - before.yaw)).toBeGreaterThan(5);   // without it: a jump
    expect(later.yaw).toBeCloseTo(cameraStateAt(noBlend, 2.6).yaw, 5);  // after the blend: the path's own view
  });
});

import { keyPixels } from "../src/story/key";
describe("keying", () => {
  it("cuts the generator's magenta (not pure #FF00FF) and leaves no pink rim", () => {
    const w = 40, h = 40, px = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, inside = x >= 10 && x < 30 && y >= 10 && y < 30, rim = !inside && x >= 9 && x < 31 && y >= 9 && y < 31;
      const c = inside ? [150, 90, 40] : rim ? [200, 70, 150] : [238, 47, 239];      // brown art, a pinkish anti-aliased rim, magenta key
      px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255;
    }
    expect(keyPixels(px, w, h)).toBe(true);
    const A = (x: number, y: number) => px[(y * w + x) * 4 + 3], G = (x: number, y: number) => px[(y * w + x) * 4 + 1], R = (x: number, y: number) => px[(y * w + x) * 4];
    expect(A(2, 2)).toBe(0);                      // key gone
    expect(A(20, 20)).toBe(255);                  // art kept
    expect(R(20, 20)).toBe(150);                  // and untouched inside
    expect(A(9, 20)).toBeLessThan(60);            // the pink rim is choked away
    const keep = A(10, 20) > 0 ? R(10, 20) - G(10, 20) : 0; expect(keep).toBeLessThan(80);   // edge pixel: no magenta cast
  });
  it("leaves images without a magenta background alone", () => {
    const px = new Uint8ClampedArray(16 * 16 * 4).fill(120);
    expect(keyPixels(px, 16, 16)).toBe(false);
  });
});
