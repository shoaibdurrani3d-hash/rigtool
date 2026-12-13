// 3D-L: our own 3D motions (data/tooner3d.ts) - every one plays on the person, the stickman and the full body; turns turn the view,
// a walk in a circle comes back to where it started, the motions made for a camera bring it.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { rigOf } from "../../src/core/rig";
import { boneMap } from "../../src/core/boneMap";
import type { MotionLib } from "../../src/core/motionLib";
import { applyMotion3D, M3_DEFAULT } from "../../src/core/motion3d";
import { toLib3D } from "../../src/core/lib3d";
import { TOONER3D } from "../../src/data/tooner3d";
import { fullBodySkeleton, stickmanSkeleton } from "../../src/core/skelVariants";
import { addLayeredCharacter } from "../../src/modes/charExamples";
import LIB from "../../src/data/stickrigLib.json";

const lib3 = toLib3D(LIB as unknown as MotionLib), own = lib3.anims.filter((a) => a.own);
const make = (kind: string) => { const r = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }); let s = r.scene; if (kind === "stick") s = stickmanSkeleton(s, r.id); if (kind === "full") s = fullBodySkeleton(s, r.id); return { s, id: r.id }; };

describe("3D-L our 3D motions", () => {
  it("24 motions in 5 categories, all in the 3D library, all checked", () => {
    expect(own.length).toBe(TOONER3D.length); expect(own.length).toBeGreaterThanOrEqual(24);
    expect(new Set(own.map((a) => a.cat))).toEqual(new Set(["3D Turns", "3D Walks", "3D Sit & Kneel", "3D Dance", "3D Gestures"]));
    expect(own.every((a) => a.keys.every(([, k]) => !!k.d3))).toBe(true);
  });
  it("every motion plays on the person, the stickman and the full body (finite keys, the legs / arms keyed)", () => {
    for (const kind of ["person", "stick", "full"]) {
      const c = make(kind), m = boneMap(rigOf(c.s.nodes[c.id])!);
      for (const a of own) {
        const tr = applyMotion3D(c.s, c.id, { kind: "lib", anim: a }, { ...M3_DEFAULT, proj: 45, loops: 1 }).scene.anim!.tracks[c.id];
        const vals = Object.entries(tr).filter(([p]) => p.startsWith("rig.")).flatMap(([, ks]) => ks.map((k) => k.v as number));
        expect(vals.every(Number.isFinite), `${kind} ${a.id}`).toBe(true); expect(tr["rig.r." + m.uaR]?.length, `${kind} ${a.id}`).toBeGreaterThan(1);
      }
    }
  });
  it("Turn Around turns the view 180°, Spin 360°; Walk in a Circle comes back; Walk Toward Camera is made for camera 0 with Z", () => {
    const c = make("person"), A = (id: string) => own.find((a) => a.id === id)!;
    const view = (id: string) => { const t = applyMotion3D(c.s, c.id, { kind: "lib", anim: A(id) }, { ...M3_DEFAULT, proj: 0, loops: 1, blend: 0 }).scene.anim!.tracks[c.id]["rig.view"]; return (t[t.length - 1].v as number) - (t[0].v as number); };
    expect(view("t3_turn180")).toBeCloseTo(180, 0); expect(view("t3_spin")).toBeCloseTo(360, 0); expect(view("t3_turnR90")).toBeCloseTo(-90, 0);
    const x = applyMotion3D(c.s, c.id, { kind: "lib", anim: A("t3_walkcircle") }, { ...M3_DEFAULT, proj: 90, loops: 1, blend: 0 }).scene.anim!.tracks[c.id]["t.x"].map((k) => k.v as number);
    expect(Math.max(...x) - Math.min(...x)).toBeGreaterThan(50); expect(Math.abs(x[x.length - 1] - x[0])).toBeLessThan(5);
    expect(A("t3_walkto").cam).toBe(0); expect(A("t3_walkto").z).toBe(true); expect(A("t3_walkaway").cam).toBe(180);
  });
});
