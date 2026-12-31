// 3D-2 (owner 2026-12-13, mockup 3d2_mock "as drawn"): toe bones. ＋ Add toe bones puts a toe bone at the ball of each foot (its shoe
// drawing bends there: core/rig.ts applyRigs); Toe Roll (Import 3D Motion › Body) keeps the toes flat on the floor while the heel
// lifts - one step: heel strike, flat, heel off (the toes stay down and bend), toe off.
import type { Id, Scene } from "./types";
import { affApply, affInv, affMul, affOf, geomBox, worldAff } from "./geom";
import { applyRigs, boneAngle, boneTip, fwSign, poseBones, restAt, rigOf, setRig, SLOTS, type Bone, type Rig } from "./rig";
import { boneMap } from "./boneMap";

const subtreeShapes = (s: Scene, id: Id): Id[] => { const n = s.nodes[id]; if (!n) return []; if (n.kind === "group") return n.children.flatMap((c) => subtreeShapes(s, c)); return n.kind === "shape" ? [id] : []; };
// the feet that have no toe bone yet
export const missingToes = (r: Rig | null): string[] => { if (!r) return []; const m = boneMap(r); return (["R", "L"] as const).filter((sd) => m["ft" + sd] && !m["toe" + sd]).map((sd) => m["ft" + sd]); };
export function addToeBones(s0: Scene, id: Id): Scene {
  const r0 = rigOf(s0.nodes[id]); if (!r0) return s0; const feet = missingToes(r0); if (!feet.length) return s0;
  // the shoe seen from the side at rest: how far it reaches forward of the ankle, and its sole
  const sv = applyRigs(setRig(s0, id, (r) => ({ ...r, view: 90, pose: {}, sd: undefined, fw: {}, z: {}, root: undefined, pins: undefined })));
  const ch = sv.nodes[id], Wc = affInv(worldAff(sv, ch, false)), rs = rigOf(ch)!, M = poseBones({ ...rs, view: 90 }, 90);
  const bones: Bone[] = [...r0.bones];
  for (const ft of feet) {
    const fb = r0.bones.find((b) => b.id === ft)!, mf = M.get(ft), part = r0.parts.find((p) => p.bone === ft); if (!mf) continue;
    const L = restAt(fb, 90).len || 1, ax = mf[4], ay = mf[5], dx = mf[0] / (Math.hypot(mf[0], mf[1]) || 1), dy = mf[1] / (Math.hypot(mf[0], mf[1]) || 1);
    let reach = 2.2 * L, sole = 0.4 * L;
    if (part) { let fwd = -Infinity, dn = -Infinity;
      for (const sid of subtreeShapes(sv, part.node)) { const n = sv.nodes[sid]; if (!n || n.kind !== "shape" || !n.visible) continue; const W = affMul(Wc, worldAff(sv, n, false)), b = geomBox(n.geom);
        for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [X, Y] = affApply(W, x, y), u = (X - ax) * dx + (Y - ay) * dy, v = -(X - ax) * dy + (Y - ay) * dx; fwd = Math.max(fwd, u); dn = Math.max(dn, v); } }
      if (isFinite(fwd) && fwd > 0.3 * L) reach = fwd; if (isFinite(dn) && dn > 0) sole = dn; }
    const k = Math.max(1, (0.68 * reach) / L), off = 0.85 * sole, tl = Math.max(0.3 * L, 0.32 * reach), sd = fb.side === "L" ? "L" : "R";
    let tid = "toe" + sd, i = 2; while (bones.some((b) => b.id === tid)) tid = "toe" + sd + i++;
    const rest = Object.fromEntries(SLOTS.filter((q) => fb.rest[q]).map((q) => { const F = restAt(fb, q), a = (F.ang * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a), d = F.len * k, o = (off / L) * F.len;
      return [q, { x: F.x + c * d - sn * o, y: F.y + sn * d + c * o, ang: F.ang, len: (tl / L) * F.len }]; })) as Bone["rest"];
    bones.push({ id: tid, name: "Toe " + sd, parent: ft, role: "extra", side: fb.side, rest });
  }
  return setRig(s0, id, (r) => ({ ...r, bones }));
}
// Toe Roll on one rig pose (side view): how far the toe turns back so it lies flat while the heel is up (0 when the foot is flat or
// the toes are off the floor); `ground` = the floor's y in the side view (character space), tol = how close counts as touching
export function toeRollAt(r: Rig, ft: string, toe: string, ground: number, tol: number, bend: number): number {
  const fb = r.bones.find((b) => b.id === ft), tb = r.bones.find((b) => b.id === toe); if (!fb || !tb) return 0;
  const base: Rig = { ...r, fw: { ...(r.fw ?? {}), [toe]: 0 } }, M = poseBones({ ...base, view: 90 }, 90), mf = M.get(ft), mt = M.get(toe); if (!mf || !mt) return 0;
  const phi = ((boneAngle(mf) - restAt(fb, 90).ang + 540) % 360) - 180;      // + = the toe end lower than the heel (heel lifted)
  const tip = boneTip(mt, restAt(tb, 90).len); if (phi < 2 || tip[1] < ground - tol) return 0;
  // which way the toe's forward swing turns it on screen (a probe), so that it ends level
  const M1 = poseBones({ ...base, view: 90, fw: { ...(base.fw ?? {}), [toe]: 10 } }, 90), slope = ((boneAngle(M1.get(toe)!) - boneAngle(mt) + 540) % 360 - 180) / 10 || fwSign(tb);
  return (-phi * Math.max(0, Math.min(1, bend))) / slope;
}
void affOf;
