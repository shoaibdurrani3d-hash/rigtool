// G3a: the 3D library (core/lib3d.ts) - same entries as the 2D one; each 3D pose looks EXACTLY like its 2D pose from the view it was
// drawn in (only the other view is added); crossed arms are hidden behind the body from the back; 3D Motion takes both angles.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { poseBones, rigOf, setRig, viewRig, withPins, type Rig } from "../../src/core/rig";
import { attachRest } from "../../src/core/charImport";
import { importCharacter } from "../../src/modes/character";
import { addStickPerson } from "../../src/core/stickPerson";
import { autoFitPerson } from "../../src/ui/charEditor";
import { BASE_CHARACTER_SVG } from "../../src/data/baseCharacter";
import { applyLibPose, type LibAnim, type MotionLib } from "../../src/core/motionLib";
import { applyMotion3D, M3_DEFAULT } from "../../src/core/motion3d";
import { isAuto, toLib3D } from "../../src/core/lib3d";
import LIB from "../../src/data/stickrigLib.json";
import type { Id, Scene } from "../../src/core/types";

const lib = LIB as unknown as MotionLib, lib3 = toLib3D(lib);
const base = () => { const r = importCharacter({ ...emptyScene(), anim: newAnim() }, BASE_CHARACTER_SVG, "biped"); return { s: attachRest(autoFitPerson(r.scene, r.id!), r.id!).scene, id: r.id! }; };
const stick = () => { const r = addStickPerson({ ...emptyScene(), anim: newAnim() }, 600, 900, 300); return { s: r.scene, id: r.id }; };
const angles = (r: Rig, a: number) => { const M = poseBones(withPins(viewRig({ ...r, view: a }), a), a); return new Map([...M].map(([k, m]) => [k, (Math.atan2(m[1], m[0]) * 180) / Math.PI])); };
const P3 = (id: string) => lib3.poses.find((p) => p.id === id)!, P2 = (id: string) => lib.poses.find((p) => p.id === id)!;
const kids = (s: Scene, id: Id) => (s.nodes[id] as unknown as { children: Id[] }).children, named = (s: Scene, id: Id, nm: string) => kids(s, id).find((c) => s.nodes[c].name === nm)!;

describe("G3a 3D library", () => {
  it("same entries (ids, names, categories), every pose / key has its other view, all auto until reviewed", () => {
    expect(lib3.poses.map((p) => p.id)).toEqual(lib.poses.map((p) => p.id)); expect(lib3.anims.filter((a) => !a.own).map((a) => a.id)).toEqual(lib.anims.map((a) => a.id)); expect(lib3.anims.filter((a) => a.own).every((a) => !isAuto(a))).toBe(true);      // 3D-L: + our own 3D motions (checked)
    expect(lib3.poses.every((p) => !!p.d3 && p.d3.k === (p.v === "f" ? "z" : "x"))).toBe(true); expect(lib3.anims.every((a) => a.keys.every(([, k]) => !!k.d3))).toBe(true);
    expect(lib3.poses.every(isAuto)).toBe(true); expect(toLib3D(lib)).toBe(lib3);
  });
  it("from the view it was drawn in, a 3D pose is the 2D pose (every bone's angle on screen), on the stick person and the base character", () => {
    for (const mk of [stick, base]) { const { s, id } = mk();
      for (const pid of ["armscrossed", "pockets", "victory", "lotus", "anatomical", "point", "squat", "chairsit", "kneecross"]) {
        const a = P2(pid).v === "f" ? 0 : 90, r2 = rigOf(applyLibPose(s, id, P2(pid)).nodes[id])!, r3 = rigOf(applyLibPose(s, id, P3(pid)).nodes[id])!, A2 = angles(r2, a), A3 = angles(r3, a);
        for (const b of ["uaR", "faR", "uaL", "faL", "thR", "shR", "thL", "shL", "chest"]) { const d = Math.abs((((A2.get(b)! - A3.get(b)!) % 360) + 540) % 360 - 180); expect(d, `${pid} ${b}`).toBeLessThan(1); }
      } }
  });
  it("crossed arms: in front of the body - hidden behind it from the back (3D), not drawn over the back (2D)", () => {
    const { s, id } = base(), at = (q: Scene, nm: string) => kids(q, id).indexOf(named(q, id, nm));
    const s3 = applyLibPose(s, id, P3("armscrossed")), r3 = rigOf(s3.nodes[id])!; expect((r3.fw?.faR ?? 0) + (r3.fw?.faL ?? 0)).not.toBe(0);
    for (const v of [150, 180, 210]) { const q = setRig(s3, id, (x) => ({ ...x, view: v })); for (const h of ["hand_L", "hand_R"]) expect(at(q, h), `${h} ${v}`).toBeLessThan(at(q, "body")); }
  });
  it("a front-drawn lotus: from the side its legs fold forward (thighs swing forward), from the front it is as drawn", () => {
    const { s, id } = stick(), r3 = rigOf(applyLibPose(s, id, P3("lotus")).nodes[id])!, r2 = rigOf(applyLibPose(s, id, P2("lotus")).nodes[id])!;
    expect(Math.abs(r3.fw?.thR ?? 0)).toBeGreaterThan(30); expect(Math.abs(r2.fw?.thR ?? 0)).toBe(0);
  });
  it("3D Motion with a 3D library motion: both angles keyed (a front-drawn motion gets forward swings too)", () => {
    const { s, id } = base(), front = lib3.anims.find((a) => a.keys[0][1].v === "f" && a.keys.some(([, k]) => Math.abs(k.d3?.v.faR ?? 0) > 0.3)) as LibAnim, front2 = lib.anims.find((a) => a.id === front.id)!;
    const tr = (q: Scene) => q.anim!.tracks[id] ?? {}, fwKeys = (q: Scene) => Object.entries(tr(q)).filter(([k]) => k.startsWith("rig.f.")).flatMap(([, ks]) => ks.map((k) => Math.abs(Number(k.v)))), mx = (xs: number[]) => xs.reduce((p, q) => Math.max(p, q), 0);
    const m3 = applyMotion3D(s, id, { kind: "lib", anim: front }, { ...M3_DEFAULT, loops: 1 }).scene, m2 = applyMotion3D(s, id, { kind: "lib", anim: front2 }, { ...M3_DEFAULT, loops: 1 }).scene;
    expect(mx(fwKeys(m3))).toBeGreaterThan(mx(fwKeys(m2)) + 5);
  });
});
