import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { cameraStateAt, defaultCamera, makeProjector } from "../src/engine/camera";
import { setCamera } from "../src/engine/stage";
import { toThree } from "../src/engine/models";

describe("12A GPU stage camera", () => {
  it("projects world points to the same canvas pixels as the 2D projector, with zoom / pan", () => {
    const W = 1920, H = 1080, cam0 = defaultCamera(W, H);
    cam0.base = { ...cam0.base, yaw: 35, pitch: -12, roll: 4, tx: 700, tz: 300 };
    const P = makeProjector(cameraStateAt(cam0, 0), W, H);
    const base = { a: 0.6, b: 0, c: 0, d: 0.6, e: 120, f: 40 } as DOMMatrix, cw = 1400, ch = 800;
    const C = setCamera({ cam: P, W, H, base, cw, ch, reach: 1e4 });
    for (const p of [[900, 500, 200], [300, 900, -150], [1500, 200, 800]] as [number, number, number][]) {
      const q = P.project(p)!;
      const ex = base.a * q.x + base.c * q.y + base.e, ey = base.b * q.x + base.d * q.y + base.f;
      const v = toThree(p).project(C);
      expect((v.x + 1) / 2 * cw).toBeCloseTo(ex, 1);
      expect((1 - v.y) / 2 * ch).toBeCloseTo(ey, 1);
      expect(v.z).toBeGreaterThan(-1); expect(v.z).toBeLessThan(1);
    }
    expect(C).toBeInstanceOf(THREE.PerspectiveCamera);
  });
});

import { dragGizmo3d, gizmo3d, hitGizmo3d } from "../src/ui/gizmo3d";
describe("12A 3D object gizmo", () => {
  const W = 1920, H = 1080, cam0 = defaultCamera(W, H);
  cam0.base = { ...cam0.base, yaw: 30, pitch: -15 };
  const P = makeProjector(cameraStateAt(cam0, 0), W, H);
  const at: [number, number, number] = [960, 900, 200];
  it("draws its arrows along the world axes through the camera, sized on screen", () => {
    const G = gizmo3d(P, at, "move", 80)!;
    const o = P.project(at)!;
    for (const k of ["x", "y", "z"] as const) { const e = G.ends[k]!; expect(Math.hypot(e.x - o.x, e.y - o.y)).toBeGreaterThan(20); }
    expect(G.ends.y!.y).toBeLessThan(o.y);                 // Y = up on screen
    expect(hitGizmo3d(G, G.ends.x!.x, G.ends.x!.y, 1)).toBe("x");
    expect(hitGizmo3d(G, o.x, o.y, 1)).toBe("free");
  });
  it("turns a drag along an arrow into world units along that axis", () => {
    const G = gizmo3d(P, at, "move", 80)!, e = G.ends.x!;
    // dragging the mouse from the middle to the arrow's tip moves the object by the arrow's world length
    expect(dragGizmo3d(G, "x", G.o.x, G.o.y, e.x, e.y)).toBeCloseTo(G.len, 3);
    // a sideways drag (across the arrow) moves it little
    const dx = e.x - G.o.x, dy = e.y - G.o.y;
    expect(Math.abs(dragGizmo3d(G, "x", G.o.x, G.o.y, G.o.x - dy, G.o.y + dx))).toBeLessThan(1e-6);
    const S = gizmo3d(P, at, "scale", 80)!, se = S.ends.y!;
    expect(dragGizmo3d(S, "y", S.o.x, S.o.y, se.x, se.y)).toBeCloseTo(2, 3);    // to the cube = twice the size
    const R = gizmo3d(P, at, "rotate", 80)!;
    expect(R.rings.y.length).toBeGreaterThan(10);
    expect(dragGizmo3d(R, "y", R.o.x + 50, R.o.y, R.o.x, R.o.y + 50)).toBeCloseTo(90, 3);
  });
});
