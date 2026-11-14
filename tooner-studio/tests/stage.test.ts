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
