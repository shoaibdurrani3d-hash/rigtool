// 3D-L: the same character on other kinds of biped skeleton - what the bone mapping (core/boneMap.ts) is checked on, and the example
// "One motion, three skeletons". stickman = the fewest bones a cartoon biped has (a body, a head, two-bone arms and legs: no chest, neck,
// hands or feet); full body = more bones than the person skeleton (a 3-bone spine, shoulders / clavicles, toes), named as a mocap rig
// (Hips, Spine1, RightShoulder, LeftUpLeg...). The art stays where it is (removed bones give their parts to their parent).
import type { Id, Scene } from "./types";
import { removeBone, rigOf, setRig, SLOTS, restAt, type Bone, type Rig } from "./rig";

function rename(r: Rig, map: Record<string, string>, names = false): Rig {
  const n = (id: string) => map[id] ?? id, rk = <V>(o?: Record<string, V>) => (o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [n(k), v])) : o);
  return { ...r, bones: r.bones.map((b) => ({ ...b, id: n(b.id), parent: b.parent && n(b.parent), ...(names && map[b.id] ? { name: map[b.id] } : {}) })), parts: r.parts.map((p) => ({ ...p, bone: n(p.bone), ...(p.skin ? { skin: { ...p.skin, bones: p.skin.bones.map(n) } } : {}) })), pose: rk(r.pose)!, fw: rk(r.fw), z: rk(r.z), vo: rk(r.vo), pins: rk(r.pins) };
}
export function stickmanSkeleton(s0: Scene, id: Id): Scene {
  let s = s0;
  for (const b of ["haR", "haL", "ftR", "ftL", "neck", "chest"]) s = removeBone(s, id, b);
  return setRig(s, id, (r) => rename(r, { hips: "body", head: "skull", uaR: "armR1", faR: "armR2", uaL: "armL1", faL: "armL2", thR: "legR1", shR: "legR2", thL: "legL1", shL: "legL2" }));
}
export function fullBodySkeleton(s: Scene, id: Id): Scene {
  return setRig(s, id, (r0) => {
    const by = new Map(r0.bones.map((b) => [b.id, b])), ch = by.get("chest"), out: Bone[] = [];
    if (!ch) return r0;
    const per = (f: (q: (typeof SLOTS)[number]) => { x: number; y: number; ang: number; len: number }) => Object.fromEntries(SLOTS.filter((q) => ch.rest[q]).map((q) => [q, f(q)])) as Bone["rest"];
    // the chest becomes 3 spine bones (the lowest keeps the old start, so the torso art stays bound exactly; it is the long one, so it
    // takes most of a bow - the bend is shared by length)
    const F = [0, 0.6, 0.8, 1], seg = (k: number) => per((q) => { const R = restAt(ch, q), a = (R.ang * Math.PI) / 180, L0 = R.len * F[k], L = R.len * (F[k + 1] - F[k]); return { x: R.x + Math.cos(a) * L0, y: R.y + Math.sin(a) * L0, ang: R.ang, len: L }; });      // 60% / 20% / 20%
    for (const b of r0.bones) {
      if (b.id === "chest") { out.push({ ...b, rest: seg(0) }, { ...b, id: "spine1", name: "Spine1", parent: "chest", rest: seg(1) }, { ...b, id: "spine2", name: "Spine2", parent: "spine1", rest: seg(2) }); continue; }
      if ((b.id === "uaR" || b.id === "uaL") && b.parent === "chest") {      // a shoulder (clavicle) from the spine's top to the arm
        const sd = b.id === "uaR" ? "R" : "L", cl = "cl" + sd;
        out.push({ id: cl, name: (sd === "R" ? "Right" : "Left") + "Shoulder", parent: "spine2", role: "extra", side: b.side, rest: per((q) => { const S = restAt(ch, q), A = restAt(b, q), x0 = S.x + Math.cos((S.ang * Math.PI) / 180) * S.len * 0.9, y0 = A.y; return { x: x0, y: y0, ang: (Math.atan2(A.y - y0, A.x - x0) * 180) / Math.PI, len: Math.max(1, Math.hypot(A.x - x0, A.y - y0)) }; }) }, { ...b, parent: cl });
        continue;
      }
      if (b.id === "neck" && b.parent === "chest") { out.push({ ...b, parent: "spine2" }); continue; }
      out.push(b);
      if (b.id === "ftR" || b.id === "ftL") out.push({ id: "toe" + b.id.slice(2), name: (b.id === "ftR" ? "Right" : "Left") + "ToeBase", parent: b.id, role: "extra", side: b.side, rest: Object.fromEntries(SLOTS.filter((q) => b.rest[q]).map((q) => { const F = restAt(b, q), a = (F.ang * Math.PI) / 180; return [q, { x: F.x + Math.cos(a) * F.len, y: F.y + Math.sin(a) * F.len, ang: F.ang, len: Math.max(2, F.len * 0.5) }]; })) as Bone["rest"] });
    }
    const r1: Rig = { ...r0, bones: out };
    return rename(r1, { hips: "Hips", chest: "Spine", spine1: "Spine1", spine2: "Spine2", neck: "Neck", head: "Head", clR: "RightShoulder", clL: "LeftShoulder", uaR: "RightArm", faR: "RightForeArm", haR: "RightHand", uaL: "LeftArm", faL: "LeftForeArm", haL: "LeftHand", thR: "RightUpLeg", shR: "RightLeg", ftR: "RightFoot", toeR: "RightToeBase", thL: "LeftUpLeg", shL: "LeftLeg", ftL: "LeftFoot", toeL: "LeftToeBase" }, true);
  });
}
export const skeletonKind = (r: Rig | null) => (!r ? "" : r.bones.some((b) => b.id === "hips") ? "person" : r.bones.length <= 11 ? "stickman" : "full body");
void rigOf;
