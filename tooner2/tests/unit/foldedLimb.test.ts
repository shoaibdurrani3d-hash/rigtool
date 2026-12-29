// Folded limbs (owner 2026-12-30): one clean outline, no torn marks; the hand follows the motion; the parts of our bodies stay
import { describe, expect, it } from "vitest";
import { flat, outside } from "../../src/core/silhouette";
import { parseD } from "../../src/core/paths";
import { emptyScene } from "../../src/core/doc";
import { applyPose, newAnim } from "../../src/core/anim";
import { setRig } from "../../src/core/rig";
import { addBody } from "../../src/core/bodyMaker/scene";
import { newSpec } from "../../src/core/bodyMaker/styles";
import { applyMotion3D, M3_DEFAULT } from "../../src/core/motion3d";
import { skinMode } from "../../src/core/skin";
import LIB from "../../src/data/stickrigLib.json";
import type { MotionLib } from "../../src/core/motionLib";
import type { GroupNode, Scene, ShapeNode } from "../../src/core/types";
type V = [number, number];
const crossings = (P: V[], closed = true) => { let c = 0; const n = P.length, m = closed ? n : n - 1; for (let i = 0; i < m; i++) for (let j = i + 2; j < m; j++) { if (closed && i === 0 && j === n - 1) continue; const a = P[i], b = P[(i + 1) % n], q = P[j], d = P[(j + 1) % n], D = (b[0] - a[0]) * (d[1] - q[1]) - (b[1] - a[1]) * (d[0] - q[0]); if (!D) continue; const t = ((q[0] - a[0]) * (d[1] - q[1]) - (q[1] - a[1]) * (d[0] - q[0])) / D, u = ((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / D; if (t > 1e-3 && t < 1 - 1e-3 && u > 1e-3 && u < 1 - 1e-3) c++; } return c; };
const box = (P: V[]) => [Math.min(...P.map((p) => p[0])), Math.min(...P.map((p) => p[1])), Math.max(...P.map((p) => p[0])), Math.max(...P.map((p) => p[1]))].map((v) => Math.round(v) + 0);
const lib = LIB as unknown as MotionLib;
const body = () => { const s: Scene = { ...emptyScene(), anim: { ...newAnim(), frames: 60 } }; return addBody(s, newSpec("comic"), 960, 900); };
const kid = (s: Scene, id: string, name: string) => (s.nodes[id] as GroupNode).children.find((q) => s.nodes[q].name === name)!;

describe("a folded limb", () => {
  it("outside(): the outline of a shape that crosses itself, same size, no crossing left; a simple shape is left alone", () => {
    const Z: V[] = [[0, 0], [10, 0], [10, 60], [40, 20], [48, 26], [10, 80], [0, 80]];
    expect(outside(Z)).toBeNull(); const X: V[] = [[0, 0], [30, 0], [30, 50], [-10, 20], [-10, 40], [40, 60], [0, 90]], o = outside(X)!; expect(crossings(X)).toBeGreaterThan(0); expect(crossings(o)).toBe(0); expect(box(o)).toEqual(box(X));
    const open = outside(X, true)!; expect(open.length).toBeLessThanOrEqual(o.length + 1);
  });
  it("a run seen from the front and the back: no outline of a leg or an arm crosses itself in any frame", () => {
    const old = skinMode.mesh; skinMode.mesh = false; try {
      const b = body(), an = lib.anims.find((q) => q.id === "run")!;
      for (const view of [0, 180]) { const s = applyMotion3D(setRig(b.scene, b.id, (r) => ({ ...r, view })), b.id, { kind: "lib", anim: an }, { ...M3_DEFAULT, proj: view, loops: 1 }).scene;
        for (let f = 0; f <= an.len; f += 2) { const q = applyPose(s, f); for (const nm of ["leg_L", "leg_R", "arm_L", "arm_R"]) for (const c of (q.nodes[kid(q, b.id, nm)] as GroupNode).children) { const n = q.nodes[c] as ShapeNode; if (n.geom.type !== "path" || !/L/.test(n.geom.d)) continue; for (const sp of parseD(n.geom.d)) if (sp.closed) expect(crossings(flat(sp)), `${nm} ${n.name} ${view} f${f}`).toBe(0); } } } } finally { skinMode.mesh = old; }
  });
});
