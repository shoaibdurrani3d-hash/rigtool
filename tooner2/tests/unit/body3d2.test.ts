// 3D-2: Import 3D Motion › Body tab (degrees, Z 0 - 600, Back Character auto / on / off) + toe bones (＋ Add toe bones, the shoe bends at
// the ball, Toe Roll keeps the toes flat while the heel lifts) on the layered demo character.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { applyPose, newAnim } from "../../src/core/anim";
import { applyRigs, poseBones, rigOf, setRig, boneTip, restAt } from "../../src/core/rig";
import { boneMap } from "../../src/core/boneMap";
import { addToeBones, missingToes } from "../../src/core/toes";
import { applyMotion3D, M3_DEFAULT } from "../../src/core/motion3d";
import { toLib3D } from "../../src/core/lib3d";
import type { MotionLib } from "../../src/core/motionLib";
import { addLayeredCharacter } from "../../src/modes/charExamples";
import LIB from "../../src/data/stickrigLib.json";

const lib3 = toLib3D(LIB as unknown as MotionLib), walk = lib3.anims.find((a) => a.id === "walk")!;
const ben = (toes = true) => { const r = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }); return { s: toes ? addToeBones(r.scene, r.id) : r.scene, id: r.id }; };

describe("3D-2 Body tab + toe bones", () => {
  it("＋ Add toe bones: one toe at the ball of each foot, found by the bone map; twice adds nothing", () => {
    const b = ben(), r = rigOf(b.s.nodes[b.id])!, m = boneMap(r);
    expect(m.toeR).toBeTruthy(); expect(m.toeL).toBeTruthy(); expect(r.bones.find((q) => q.id === m.toeR)!.parent).toBe(m.ftR);
    expect(missingToes(r)).toEqual([]); expect(addToeBones(b.s, b.id)).toBe(b.s);
    // the ball is ahead of the ankle in the side view, on the sole
    const M = poseBones({ ...r, view: 90 }, 90), ft = M.get("ftR")!, tt = M.get(m.toeR)!; expect(tt[4] - ft[4]).toBeGreaterThan(10); expect(tt[5]).toBeGreaterThan(ft[5]);
  });
  it("Toe Roll: during a walk the toes bend back while the heel is up (some frames), off = none; the shoe bends at the ball", () => {
    const b = ben(), m = boneMap(rigOf(b.s.nodes[b.id])!);
    const on = applyMotion3D(b.s, b.id, { kind: "lib", anim: walk }, { ...M3_DEFAULT, proj: 90, loops: 1, root: false }).scene, tr = on.anim!.tracks[b.id]["rig.f." + m.toeR] ?? [];
    const bent = tr.filter((k) => Math.abs(k.v as number) > 3); expect(bent.length).toBeGreaterThan(2); expect(bent.length).toBeLessThan(tr.length);
    const off = applyMotion3D(b.s, b.id, { kind: "lib", anim: walk }, { ...M3_DEFAULT, proj: 90, loops: 1, root: false, toeRoll: false }).scene;
    expect((off.anim!.tracks[b.id]["rig.f." + m.toeR] ?? []).length).toBe(0);
    // at a bent frame the foot part's outline differs from the unbent one (the bend reached the drawing)
    const f = bent[0].f, a = applyRigs(applyPose(on, f)), z = applyRigs(setRig(applyPose(on, f), b.id, (r) => ({ ...r, fw: { ...(r.fw ?? {}), [m.toeR]: 0 } })));
    const footNode = rigOf(a.nodes[b.id])!.parts.find((p) => p.bone === "ftR")!.node, shapes = (s: typeof a) => JSON.stringify(Object.values(s.nodes).filter((n) => n.parent === footNode || n.id === footNode).map((n) => (n as { geom?: unknown }).geom));
    expect(shapes(a)).not.toBe(shapes(z));
  });
  it("offsets in degrees lean the head forward (+) / back (-); the hip offset keeps the legs; Z strength 0 = flat; Back Character off folds the view", () => {
    const b = ben(false), A = (o: object) => applyMotion3D(b.s, b.id, { kind: "lib", anim: walk }, { ...M3_DEFAULT, proj: 90, loops: 1, root: false, footContact: false, ...o }).scene;
    const headX = (sc: ReturnType<typeof A>) => { const r = rigOf(applyPose(sc, 6).nodes[b.id])!, M = poseBones({ ...r, view: 90 }, 90), hb = r.bones.find((q) => q.id === "head")!; return boneTip(M.get("head")!, restAt(hb, 90).len)[0]; };
    const x0 = headX(A({})); expect(headX(A({ tDeg: 20 }))).toBeGreaterThan(x0 + 10); expect(headX(A({ tDeg: -20 }))).toBeLessThan(x0 - 10); expect(headX(A({ hDeg: 15 }))).toBeGreaterThan(x0 + 10);
    const shin = (sc: ReturnType<typeof A>) => { const r = rigOf(applyPose(sc, 6).nodes[b.id])!, M = poseBones({ ...r, view: 90, root: { x: 0, y: 0 } }, 90), m = M.get("shR")!; return (Math.atan2(m[1], m[0]) * 180) / Math.PI; };
    expect(Math.abs(shin(A({ hDeg: 15 })) - shin(A({})))).toBeLessThan(1.5);      // the legs keep their angle (the pelvis tilts, the upper body leans)
    const z = (o: object) => applyMotion3D(b.s, b.id, { kind: "lib", anim: lib3.anims.find((a) => a.id === "t3_walkto")! }, { ...M3_DEFAULT, proj: 0, loops: 2, zOn: true, ...o }).scene.anim!.tracks[b.id]["t.sx"];
    expect(z({ zAmount: 600 })!.at(-1)!.v as number).toBeGreaterThan(z({ zAmount: 300 })!.at(-1)!.v as number); expect(z({ zAmount: 0 })).toBeUndefined();
    const v = (o: object) => applyMotion3D(b.s, b.id, { kind: "lib", anim: walk }, { ...M3_DEFAULT, proj: 160, loops: 1, ...o }).scene.anim!.tracks[b.id]["rig.view"].at(-1)!.v as number;
    const wrap = (d: number) => ((d % 360) + 540) % 360 - 180;
    expect(Math.abs(wrap(v({})))).toBeGreaterThan(150); expect(Math.abs(wrap(v({ back: "off" })))).toBeLessThan(30); expect(Math.abs(wrap(v({ back: "on" })))).toBeLessThan(30);
  });
});
