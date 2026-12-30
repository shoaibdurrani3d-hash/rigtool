// Fixing a part of a recorded motion at any frame (owner 2026-12-31: "stop at the frame the issue start, change the position or flip it ...
// and the changes record on the motion layer"): a drag on the canvas, on a Body Creator body and on the stick person
import { beforeEach, describe, expect, it } from "vitest";
import { unpackRecorded } from "../../src/core/recorded";
import { M3_DEFAULT } from "../../src/core/motion3d";
import { bakeMClip, settleClips } from "../../src/core/motionClipOps";
import { FIX, fixReach, mclipsOf, putMClips } from "../../src/core/motionClips";
import { applyPose, newAnim, rigAuto } from "../../src/core/anim";
import { emptyScene, moveBy, newDoc } from "../../src/core/doc";
import { rigOf } from "../../src/core/rig";
import { jointOf } from "../../src/core/partOps";
import { newHistory } from "../../src/core/history";
import { addBody } from "../../src/core/bodyMaker/scene";
import { newSpec } from "../../src/core/bodyMaker/styles";
import { addStickPerson } from "../../src/core/stickPerson";
import { backToClip } from "../../src/ui/motionClipUI";
import { useApp } from "../../src/ui/store";
import type { Id, Scene } from "../../src/core/types";
import RAW from "../../src/data/recorded.json";
const clip = unpackRecorded(RAW as never).find((c) => c.id === "rec_14_01")!, S = () => useApp.getState(), F = 48;
let id: Id, bare: Scene;
function start(who: string) {
  const e = { ...emptyScene(), anim: newAnim() }, b = who === "stick" ? addStickPerson(e, 900, 900) : addBody(e, newSpec("comic"), 900, 900), n = b.scene.nodes[b.id], s0 = { ...b.scene, nodes: { ...b.scene.nodes, [b.id]: { ...n, t: { ...n.t, sx: 2, sy: 2 } } } } as Scene;
  const m = bakeMClip(s0, b.id, { kind: "bvh", clip }, { kind: "bvh", id: clip.id, name: clip.name }, { ...M3_DEFAULT, proj: 45, loops: 1, blend: 0, start: 0 }, 0, clip.name)!; bare = settleClips(putMClips(s0, [m]), b.id); id = b.id;
  useApp.setState({ doc: { ...newDoc(), scene: bare }, history: newHistory(), selection: [], frame: 0 }); rigAuto.on = true; fixReach.mode = "on"; S().setFrame(F);
}
const part = (bone: string) => rigOf(S().doc.scene.nodes[id])!.parts.find((p) => p.bone === bone)!.node, joint = (q: Id, s = S().doc.scene) => { const j = jointOf(s, q)!; return [j.x, j.y] as const; };
// as the mouse does it: every step is worked out from where the drag began
const drag = (q: Id, dx: number, dy: number) => { S().select([q]); const base = S().doc.scene; for (const k of [0.3, 0.7, 1]) S().preview(moveBy(base, [q], dx * k, dy * k)); S().commitFrom(base, "Move"); };
const tracks = () => S().doc.scene.anim!.tracks[id] ?? {}, at = (f: number) => { S().setFrame(f); return S().doc.scene; };
describe.each(["body", "stick"])("a fix in a recorded motion: %s", (who) => {
  beforeEach(() => start(who));
  it("a foot goes where it is dragged, the leg follows, keys on the motion layer from this frame", () => {
    const q = part("ftR"), hip = joint(part("thR")), a = joint(q); drag(q, 24, -30); const b = joint(q); expect(Math.hypot(b[0] - a[0] - 24, b[1] - a[1] + 30)).toBeLessThan(1.5); expect(Math.hypot(joint(part("thR"))[0] - hip[0], joint(part("thR"))[1] - hip[1])).toBeLessThan(0.5);
    const ks = Object.entries(tracks()).filter(([k]) => k.startsWith(FIX)); expect(ks.length).toBeGreaterThan(0); for (const [, t] of ks) expect(t.map((k) => k.f)).toEqual([F - 4, F]); expect(mclipsOf(S().doc.scene)[0].keys).toBe(mclipsOf(bare)[0].keys);
    const own = joint(q, applyPose(bare, F - 4)), now = joint(q, at(F - 4)); expect(Math.hypot(own[0] - now[0], own[1] - now[1])).toBeLessThan(0.5);      // what was before stays
    const o2 = joint(q, applyPose(bare, F + 20)), n2 = joint(q, at(F + 20)); expect(Math.hypot(o2[0] - n2[0], o2[1] - n2[1])).toBeGreaterThan(5); backToClip(id, F + 20); const o3 = joint(q, applyPose(bare, F + 22)), n3 = joint(q, at(F + 22)); expect(Math.hypot(o3[0] - n3[0], o3[1] - n3[1])).toBeLessThan(0.5);      // held, then ended
  });
  it("a hand; only about this frame", () => {
    fixReach.mode = "here"; const q = part("haL"), a = joint(q); drag(q, -20, -36); const b = joint(q); expect(Math.hypot(b[0] - a[0] + 20, b[1] - a[1] + 36)).toBeLessThan(1.5); const o = joint(q, applyPose(bare, F + 8)), n = joint(q, at(F + 8)); expect(Math.hypot(o[0] - n[0], o[1] - n[1])).toBeLessThan(0.5);
  });
  it("the body: it goes down, both feet stay where they stand", () => {
    const f = ["ftR", "ftL"].map((k) => joint(part(k))), c = joint(part("chest")); drag(part("chest"), 6, 30); expect(joint(part("chest"))[1] - c[1]).toBeGreaterThan(25); ["ftR", "ftL"].forEach((k, i) => { const p = joint(part(k)); expect(Math.hypot(p[0] - f[i][0], p[1] - f[i][1]), k).toBeLessThan(2); });
  });
});
