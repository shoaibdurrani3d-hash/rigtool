// ✨ Smoother: bent limbs get one clean outline in every frame, lines are equally thick, the motion can be made calmer
import { describe, expect, it } from "vitest";
import { applyPose, newAnim, setKey } from "../../src/core/anim";
import { emptyScene } from "../../src/core/doc";
import { penFor } from "../../src/core/evenLine";
import { boneTip, poseBones, restAt, rigOf, setRig, type Smooth } from "../../src/core/rig";
import { isBent } from "../../src/core/skin";
import { addBody } from "../../src/core/bodyMaker/scene";
import { newSpec } from "../../src/core/bodyMaker/styles";
import { parseD } from "../../src/core/paths";
import type { Scene, ShapeNode } from "../../src/core/types";
const body = (pose: Record<string, number>, smooth?: Smooth) => { const b = addBody({ ...emptyScene(), anim: newAnim() }, newSpec("comic"), 960, 900); return { id: b.id, s: applyPose(setRig(b.scene, b.id, (r) => ({ ...r, pose, ...(smooth ? { smooth } : {}) })), 0) }; };
const bent = (s: Scene) => Object.values(s.nodes).filter((n): n is ShapeNode => n.kind === "shape" && n.visible && isBent(n) && n.geom.type === "path");
// the sharpest turn between neighbouring pieces of an outline that is not one of its drawn corners: how many of them
const spikes = (d: string) => { let n = 0; for (const sp of parseD(d)) { const P = sp.nodes; for (let i = 1; i < P.length - 1; i++) { const a = [P[i].x - P[i - 1].x, P[i].y - P[i - 1].y], b = [P[i + 1].x - P[i].x, P[i + 1].y - P[i].y]; if (Math.hypot(...a) < 1e-3 || Math.hypot(...b) < 1e-3) continue; if (Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1])) > 2.4) n++; } } return n; };
describe("smoother", () => {
  it("a sharply bent arm: no line that turns back on itself, only real numbers; it can be switched off", () => {
    for (const deg of [60, 110, 150]) { const q = body({ faR: deg, faL: -deg, shR: -deg * 0.8 }), L = bent(q.s); expect(L.length).toBeGreaterThan(3); for (const n of L) { const d = (n.geom as { d: string }).d; expect(/NaN|Infinity/.test(d)).toBe(false); expect(spikes(d), `${n.name} ${deg}`).toBe(0); } }
    const a = body({ faR: 140 }), b = body({ faR: 140 }, { shape: false }); expect(JSON.stringify(bent(a.s).map((n) => n.geom))).not.toBe(JSON.stringify(bent(b.s).map((n) => n.geom)));
  });
  it("a bent outline is known as a bend, also after save and open", () => { const q = body({ faR: 120 }), back = JSON.parse(JSON.stringify(q.s)) as Scene; for (const n of bent(q.s)) expect(isBent(back.nodes[n.id] as ShapeNode)).toBe(true); });
  it("the pen: none for a part that keeps its form, the squeezed way stretched back, never more than 5 times", () => {
    expect(penFor([2, 0, 0, 2, 0, 0])).toBeUndefined(); expect(penFor([0.6, 0.8, -0.8, 0.6, 5, 5])).toBeUndefined();
    const p = penFor([1, 0, 0, 0.5, 0, 0])!; expect(p[0]).toBeCloseTo(1, 1); expect(p[3]).toBeCloseTo(2, 1); expect(Math.max(...penFor([1, 0, 0, 0.01, 0, 0])!.map(Math.abs))).toBeLessThan(5.1);
  });
  it("Calm motion takes a one-frame jerk down and leaves a still body still", () => {
    const b = addBody({ ...emptyScene(), anim: newAnim() }, newSpec("comic"), 960, 900); let s = b.scene; for (const [f, v] of [[0, 0], [19, 0], [20, 40], [21, 0], [40, 0]]) s = setKey(s, b.id, "rig.r.uaR", f, v);
    const calm = setRig(s, b.id, (r) => ({ ...r, smooth: { motion: 0.6 } })), hand = (q: Scene, f: number) => { const r = rigOf(applyPose(q, f).nodes[b.id])!; return boneTip(poseBones(r, r.view).get("faR")!, restAt(r.bones.find((x) => x.id === "faR")!, r.view).len); }, jump = (q: Scene) => Math.hypot(hand(q, 20)[0] - hand(q, 19)[0], hand(q, 20)[1] - hand(q, 19)[1]);
    expect(jump(calm)).toBeLessThan(jump(s) * 0.4); const a = hand(s, 5), c = hand(calm, 5); expect(Math.hypot(a[0] - c[0], a[1] - c[1])).toBeLessThan(0.01);
  });
});
