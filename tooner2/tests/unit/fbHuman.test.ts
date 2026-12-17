// 3D-B: Ben (his layered SVG) as a free-bone character -> 🧍 Human bones from his layer names (16 bones in one body, mapped to the 3D
// skeleton), ✋ End Effectors (auto: hands, feet, head; CTA's refusals), the IK chain an end effector pulls.
import { describe, expect, it } from "vitest";
import { emptyScene, groupNodes } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import type { Scene } from "../../src/core/types";
import { svgPartGroups } from "../../src/core/charImport";
import { charMod, makeBoneChar } from "../../src/core/boneChar";
import { fbDef, poseFb } from "../../src/core/freeBones";
import { CHAR_EXAMPLES } from "../../src/modes/charExamples";
import { LAYERED_CHARACTER_SVG } from "../../src/data/layeredCharacter";
import { eeChain, eeOf, eeRefusal, humanBones, mapOf, missingSlots, motionReady, toggleEE } from "../../src/core/fbHuman";

export function freeBen() {
  let s: Scene = { ...emptyScene(), anim: newAnim() }; const r = svgPartGroups(s, LAYERED_CHARACTER_SVG, s.frame.w * 0.5, s.frame.h * 0.95, s.frame.h * 0.82); s = r.scene;
  const g = groupNodes(s, r.ids, "Ben (free bones)"); s = makeBoneChar(g.scene, g.id!); return { s, id: g.id! };
}
describe("3D-B human bones + end effectors", () => {
  it("Human bones from Ben's layer names: one body, every slot mapped, limbs bend at elbows / knees", () => {
    const { s, id } = freeBen(), r = humanBones(s, id), def = fbDef(charMod(r.scene, id)!.p), map = mapOf(r.scene, id);
    expect(r.made).toBe(16); expect(r.unknown).toEqual([]); expect(missingSlots(map)).toEqual([]); expect(motionReady(map)).toBe(true);
    const by = (sl: keyof typeof map) => def.bones.find((b) => b.id === map[sl])!;
    expect(by("hips").par).toBeNull(); expect(by("chest").par).toBe(by("hips").id); expect(by("faL").par).toBe(by("uaL").id); expect(by("faL").h).toEqual(by("uaL").t);
    expect(by("shR").par).toBe(by("thR").id); expect(by("thR").par).toBe(by("hips").id); expect(by("haL").par).toBe(by("faL").id);
    expect(by("head").t[1]).toBeLessThan(by("neck").h[1]); expect(by("ftL").t[1]).toBeGreaterThan(by("shL").h[1]);      // y down: head up, feet down
    expect(by("uaL").l).toBe(by("faL").l);      // one arm layer, two bones
    const ee = eeOf(charMod(r.scene, id)!.p); expect(ee.sort()).toEqual([map.haR, map.haL, map.ftR, map.ftL, map.head].sort());
    expect(eeChain(def.bones, map.haL!)).toBe(3); expect(eeChain(def.bones, map.ftR!)).toBe(3); expect(eeChain(def.bones, map.head!)).toBe(2);
  });
  it("CTA's refusals: root, branch bone, first bone under a branch, middle of a short chain", () => {
    const { s, id } = freeBen(), r = humanBones(s, id), def = fbDef(charMod(r.scene, id)!.p), map = mapOf(r.scene, id);
    expect(eeRefusal(def.bones, map.hips!)).toMatch(/root/); expect(eeRefusal(def.bones, map.chest!)).toMatch(/branch bone/);
    expect(eeRefusal(def.bones, map.uaL!)).toMatch(/first bone under a branch/); expect(eeRefusal(def.bones, map.faL!)).toMatch(/middle of a short chain/);
    const off = toggleEE(r.scene, id, map.haL!); expect(eeOf(charMod(off.scene, id)!.p)).not.toContain(map.haL); expect(toggleEE(off.scene, id, map.hips!).msg).toMatch(/root/);
  });
});

import { applyPose } from "../../src/core/anim";
import { toLib3D } from "../../src/core/lib3d";
import type { MotionLib } from "../../src/core/motionLib";
import LIB from "../../src/data/stickrigLib.json";
import { M3_DEFAULT } from "../../src/core/motion3d";
import { bakeFbClip, fbProp } from "../../src/core/fbMotion";
import { mclipsOf, putMClips } from "../../src/core/motionClips";
import { flattenMClip, settleClips } from "../../src/core/motionClipOps";
import { MODK, setKey } from "../../src/core/anim";
const L3 = toLib3D(LIB as unknown as MotionLib), A3 = (id: string) => L3.anims.find((a) => a.id === id)!;
const O = { ...M3_DEFAULT, proj: 0, loops: 1, blend: 0, turnWith: false, zOn: false };
const pv = (s: Scene, modId: string, k: string, f: number) => Number(applyPose(s, f).mods!.find((m) => m.id === modId)!.p[k] ?? 0);
describe("3D-B 3D motion on a free-bone character", () => {
  it("walk seen from the side: thighs swing opposite, a clip on the bone rows; kneel: the hip goes down by Ben's leg scale", () => {
    const b = freeBen(), h = humanBones(b.s, b.id), s0 = h.scene, m = charMod(s0, b.id)!, map = mapOf(s0, b.id);
    const w = bakeFbClip(s0, b.id, { kind: "lib", anim: A3("walk") }, { kind: "lib", id: "walk", d3: true }, { ...O, proj: 90 }, 0, "Walk")!;      // seen from the side: the legs swing on screen
    expect(w.fb).toBe(1); expect(Object.keys(w.keys)).toContain(fbProp(m.id, "p.r_" + map.thL));
    const s1 = settleClips(putMClips(s0, [w]), b.id), th = (f: number, sl: "thL" | "thR") => pv(s1, m.id, "r_" + map[sl], f);
    let opp = 0; for (let f = 0; f <= w.len; f++) if (th(f, "thL") * th(f, "thR") < -1) opp++; expect(opp).toBeGreaterThan(w.len * 0.3);      // the legs swing against each other
    expect(Math.max(...Array.from({ length: w.len }, (_, f) => Math.abs(th(f, "thL"))))).toBeGreaterThan(5);
    expect(pv(s0, m.id, "r_" + map.thL, 10)).toBe(0);      // no clip: rest
    const k = bakeFbClip(s0, b.id, { kind: "lib", anim: A3("t3_kneeldown") }, { kind: "lib", id: "t3_kneeldown", d3: true }, O, 0, "Kneel")!, s2 = settleClips(putMClips(s0, [k]), b.id);
    const def = fbDef(m.p), len = (id: string) => { const q = def.bones.find((x) => x.id === id)!; return Math.hypot(q.t[0] - q.h[0], q.t[1] - q.h[1]); }, leg = len(map.thL!) + len(map.shL!);
    const drop = pv(s2, m.id, "y_" + map.hips, k.len); expect(drop).toBeGreaterThan(leg * 0.2); expect(drop).toBeLessThan(leg * 0.8);
  });
  it("keys on a bone row add on top while the clip plays; Flatten turns the clip into the bone rows' keys", () => {
    const b = freeBen(), s0 = humanBones(b.s, b.id).scene, m = charMod(s0, b.id)!, map = mapOf(s0, b.id);
    const w = bakeFbClip(s0, b.id, { kind: "lib", anim: A3("walk") }, { kind: "lib", id: "walk", d3: true }, O, 0, "Walk")!;
    const s1 = settleClips(putMClips(s0, [w]), b.id), base = pv(s1, m.id, "r_" + map.haL, 10);
    const s2 = setKey(setKey(s1, MODK + m.id, "p.r_" + map.haL, 0, 0), MODK + m.id, "p.r_" + map.haL, 10, 30); expect(pv(s2, m.id, "r_" + map.haL, 10)).toBeCloseTo(base + 30, 1);
    const fl = flattenMClip(s1, w.id); expect(mclipsOf(fl).length).toBe(0); expect(fl.anim!.tracks[MODK + m.id]["p.r_" + map.thL].length).toBeGreaterThan(2);
    expect(pv(fl, m.id, "r_" + map.thL, 7)).toBeCloseTo(pv(s1, m.id, "r_" + map.thL, 7), 0);
  });
  it("example 34: free-bone Ben walks, waves, kneels; kneeling from the front keeps both feet on the floor (limbs shortened, no flip up)", () => {
    const ex = CHAR_EXAMPLES.find((q) => q.id === "fbben")!.make(), s = ex.scene, id = ex.select!, m = charMod(s, id)!, map = mapOf(s, id, m), cl = mclipsOf(s, id).sort((a, b) => a.at - b.at);
    expect(cl.map((c) => [c.name, c.fb])).toEqual([["Walk", 1], ["Wave", 1], ["Kneel Down", 1]]);
    const feet = (f: number) => { const P = applyPose(s, f), mm = P.mods!.find((q) => q.id === m.id)!, ps = poseFb(fbDef(mm.p), mm.p); return [map.ftL!, map.ftR!].map((b) => Math.max(ps.get(b)!.H[1], ps.get(b)!.T[1])); };
    const rest = feet(cl[2].at - 1), end = feet(cl[2].at + cl[2].len);
    for (let i = 0; i < 2; i++) expect(Math.abs(end[i] - rest[i])).toBeLessThan(0.12 * Math.abs(fbDef(m.p).bones.find((b) => b.id === map.shL)!.t[1] - fbDef(m.p).bones.find((b) => b.id === map.thL)!.h[1]));
  });
});
