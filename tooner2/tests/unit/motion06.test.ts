// Phase 0.6: one Motion layer with per-part blending. Library animations / poses are clips; a clip masked to the right arm plays over a walk
// (its fades in / out, weight, Add on top, reverse, no travel, per-part delay); the masked-out parts are the walk exactly.
import { describe, expect, it } from "vitest";
import "../../src/core/rig";
import { newDoc } from "../../src/core/doc";
import { addBaseChar, loadBaseChar } from "../../src/modes/baseChars";
import { applyPose, getProp } from "../../src/core/anim";
import { poseBones, rigOf, setRig, viewSide } from "../../src/core/rig";
import { mclipsOf, maskKey, mend, putMClips, type MClip } from "../../src/core/motionClips";
import { libAnimClip, libPoseClip, presetMask } from "../../src/core/libClips";
import type { Scene } from "../../src/core/types";
import LIB from "../../src/data/stickrigLib.json";

const L = LIB as unknown as { anims: { n: string; id: string }[]; poses: { n: string; id: string }[] };
const anim = (n: string) => L.anims.find((a) => a.n === n)! as never;
async function mia(): Promise<{ s: Scene; id: string }> {
  const r = addBaseChar(newDoc().scene, await loadBaseChar("mia"), 960, 900); return { s: setRig(r.scene, r.id, (q) => ({ ...q, view: 45 })), id: r.id };
}
const vals = (s: Scene, id: string, f: number, props: string[]) => { const n = applyPose(s, f).nodes[id]; return Object.fromEntries(props.map((p) => [p, Number(getProp(n, p) ?? 0)])); };

describe("Phase 0.6 Motion layer", () => {
  it("a library animation is ONE clip (no keys on the bone rows)", async () => {
    const { s, id } = await mia(); const c = libAnimClip(s, id, anim("Walk"), { loops: 3 }, 0)!;
    expect(c).toBeTruthy(); expect(c.ex).toBe(1); expect(c.src.kind).toBe("lib2d"); expect(c.loop).toBe(3);
    const s1 = putMClips(s, [c]); expect(Object.keys(s1.anim?.tracks[id] ?? {}).filter((p) => p.startsWith("rig.")).length).toBe(0);
    const ps = Object.keys(c.keys).filter((q) => /^rig\.(r|f)\./.test(q)), A = vals(s1, id, 0, ps), B = vals(s1, id, 6, ps); expect(Math.max(...ps.map((p) => Math.abs(A[p] - B[p])))).toBeGreaterThan(0.5);      // it moves
  });
  it("walk + wave on the right arm: other parts are the walk exactly, the arm fades in / out, no pops", async () => {
    const { s, id } = await mia(); const r = rigOf(s.nodes[id])!;
    const walk = libAnimClip(s, id, anim("Walk"), { loops: 4 }, 0)!, s1 = putMClips(s, [walk]);
    const wave0 = libAnimClip(s1, id, anim("Wave"), { loops: 1 }, 12)!, mask = presetMask(r, "armR")!;
    const wave: MClip = { ...wave0, mask, blendIn: 8, fadeOut: 8 };
    const both = putMClips(s, [walk, wave]), walkOnly = putMClips(s, [walk]), waveOnly = putMClips(s, [{ ...wave, mask: undefined, blendIn: undefined, fadeOut: undefined }]);
    const props = [...new Set([...Object.keys(walk.keys), ...Object.keys(wave.keys)])].filter((p) => p.startsWith("rig."));
    const arm = props.filter((p) => (mask[maskKey(p)] ?? 0) > 0), rest = props.filter((p) => !arm.includes(p));
    expect(arm.length).toBeGreaterThan(0); expect(rest.length).toBeGreaterThan(0);
    const E = mend(wave);
    for (let f = 0; f <= E + 12; f++) {
      const B = vals(both, id, f, props), W = vals(walkOnly, id, f, props), V = vals(waveOnly, id, f, props);
      for (const p of rest) expect(Math.abs(B[p] - W[p])).toBeLessThan(1e-6);      // masked out = untouched
      if (f < 12 || f >= E) for (const p of arm) expect(Math.abs(B[p] - W[p])).toBeLessThan(1e-6);      // before / after the wave: the walk
      if (f >= 21 && f < E - 9) for (const p of arm) { const d = ((V[p] - B[p]) % 360 + 540) % 360 - 180; expect(Math.abs(d)).toBeLessThan(1e-6); }      // fully on: the wave
    }
    // no pop: during the fades the arm never jumps more than the two motions themselves move plus the fade's own share
    for (let f = 1; f <= E + 4; f++) { const a = vals(both, id, f - 1, arm), b = vals(both, id, f, arm), wa = vals(walkOnly, id, f - 1, arm), wb = vals(walkOnly, id, f, arm), va = vals(waveOnly, id, f - 1, arm), vb = vals(waveOnly, id, f, arm);
      for (const p of arm) { const gap = Math.abs(((vb[p] - wb[p]) % 360 + 540) % 360 - 180), lim = Math.max(Math.abs(wb[p] - wa[p]), Math.abs(vb[p] - va[p])) + gap / 4 + 0.5; expect(Math.abs(b[p] - a[p])).toBeLessThanOrEqual(lim); } }
  });
  it("weight 50 % = halfway; Add on top adds the clip's change; Reverse plays backwards; per-part delay", async () => {
    const { s, id } = await mia(); const r = rigOf(s.nodes[id])!;
    const walk = libAnimClip(s, id, anim("Walk"), { loops: 4 }, 0)!, wave = libAnimClip(putMClips(s, [walk]), id, anim("Wave"), { loops: 1 }, 0)!;
    const p = Object.keys(wave.keys).find((q) => maskKey(q) === r.bones.find((b) => /upper arm r/i.test(b.name ?? ""))?.id && q.startsWith("rig.r."))!;
    const mask = presetMask(r, "armR")!, f = 20;
    const W = vals(putMClips(s, [walk]), id, f, [p])[p], V = vals(putMClips(s, [{ ...wave, blendIn: undefined }]), id, f, [p])[p];
    const half = vals(putMClips(s, [walk, { ...wave, mask, blendIn: undefined, weight: 0.5 }]), id, f, [p])[p];
    expect(Math.abs(half - (W + ((((V - W) % 360) + 540) % 360 - 180) / 2))).toBeLessThan(1e-6);
    const ref = Number(wave.keys[p].find((k) => k.f === 0)?.v ?? 0), add = vals(putMClips(s, [walk, { ...wave, mask, blendIn: undefined, mode: "add" }]), id, f, [p])[p];
    expect(Math.abs(add - (W + (V - ref)))).toBeLessThan(1e-6);
    const L0 = wave.len, rv = vals(putMClips(s, [{ ...wave, blendIn: undefined, rev: 1 }]), id, 5, [p])[p], fw = vals(putMClips(s, [{ ...wave, blendIn: undefined }]), id, L0 - 5, [p])[p];
    expect(Math.abs(rv - fw)).toBeLessThan(1e-6);
    const bone = maskKey(p), late = vals(putMClips(s, [walk, { ...wave, mask, blendIn: 6, moff: { [bone]: 3 } }]), id, 2, [p])[p], W2 = vals(putMClips(s, [walk]), id, 2, [p])[p];
    expect(Math.abs(late - W2)).toBeLessThan(1e-6);      // its fade starts 3 frames later: at frame 2 still the walk
  });
  it("IK hands / feet: mid-fade the wrist is on the straight line between the two motions' wrists", async () => {
    const { s, id } = await mia(); const r = rigOf(s.nodes[id])!;
    const walk = libAnimClip(s, id, anim("Walk"), { loops: 4 }, 0)!, w0 = libAnimClip(putMClips(s, [walk]), id, anim("Wave"), { loops: 1 }, 12)!;
    const wave: MClip = { ...w0, mask: presetMask(r, "armR"), blendIn: 10, fadeOut: 10, rb: "ik", curve: "linear" };
    const hand = r.bones.find((b) => b.role === "hand" && /r\b|_r|right/i.test((b.name ?? "") + " " + b.id) && b.side !== "L") ?? r.bones.find((b) => b.role === "hand" && b.side === "R")!;
    const a = viewSide(r.view).a, wrist = (sc: Scene, f: number) => { const m = poseBones(rigOf(applyPose(sc, f).nodes[id])!, a).get(hand.id)!; return [m[4], m[5]]; };
    const both = putMClips(s, [walk, wave]), under = putMClips(s, [walk]), solo = putMClips(s, [{ ...wave, mask: undefined, blendIn: undefined, fadeOut: undefined, rb: undefined }]);
    let checked = 0;
    for (const f of [15, 17, 19]) { const W = wrist(both, f), U = wrist(under, f), V = wrist(solo, f), t = (f - 12 + 1) / 11;
      const want = [U[0] + (V[0] - U[0]) * t, U[1] + (V[1] - U[1]) * t]; expect(Math.hypot(W[0] - want[0], W[1] - want[1])).toBeLessThan(5); checked++; }      // (a point closer to the shoulder than the arm can fold: the nearest it reaches)
    expect(checked).toBe(3);
  });
  it("a pose is a hold clip; No travel keeps the place", async () => {
    const { s, id } = await mia(); const pose = L.poses.find((q) => /sit/i.test(q.n)) ?? L.poses[0];
    const c = libPoseClip(s, id, pose as never, { hold: 30 }, 10)!; expect(c.len).toBe(30); expect(c.src.kind === "lib2d" && c.src.pose).toBe(1);
    const walk = libAnimClip(s, id, anim("Walk"), { loops: 3, travel: true }, 0)!, s1 = putMClips(s, [walk]), s2 = putMClips(s, [{ ...walk, noTravel: 1 }]);
    const x = (sc: Scene, f: number) => applyPose(sc, f).nodes[id].t.x, x0 = s.nodes[id].t.x;
    expect(Math.abs(x(s2, 40) - x0)).toBeLessThan(1e-6);
    expect(mclipsOf(s1, id).length).toBe(1); void x(s1, 40);
  });
});
