// 3D-A 360 Angle Creator: each part reads its own place on its angle pad from its bone's 3D direction (column = its own view, row =
// pointing at / away from the camera); Smooth = the point drawings morph, Sprite = they swap; a pen edit while a point is being edited
// goes into that point; Generate stores the starting drawings; Transform / lattice / layer / mask per point.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { applyRigs, boneAngle, boneFacing, poseBones, rigOf, setRig } from "../../src/core/rig";
import { affApply, worldAff } from "../../src/core/geom";
import { parseD } from "../../src/core/paths";
import { libPoseRig, type MotionLib } from "../../src/core/motionLib";
import { toLib3D } from "../../src/core/lib3d";
import { akey, aparse, morphD, shapeAt, rowOf, type APad } from "../../src/core/angle360";
import { exportProfile, importProfile, nearestPoint, placeOf, averagePoint, clearPoint, discardPad, drawInto, ensurePad, generate, mirrorPart, padOf, pointState, setEd, setLay, setMethod, setXf, shapesOf, twinPart } from "../../src/core/angle360Edit";
import { addLayeredCharacter, addLayeredHead360, CHAR_EXAMPLES } from "../../src/modes/charExamples";
import { packCharacter, placeCharacter, shapesOf as myShapes } from "../../src/core/myChars";
import { subtree } from "../../src/core/doc";
const subtreeHas = (s: Scene, root: string, id: string) => subtree(s, root, []).includes(id);
import LIB from "../../src/data/stickrigLib.json";
import type { Scene } from "../../src/core/types";
import { skinMode } from "../../src/core/skin";

const L = toLib3D(LIB as unknown as MotionLib), kneel = L.anims.find((a) => a.id === "t3_kneeldown")!.keys[2][1], reach = L.anims.find((a) => a.id === "t3_reach")!.keys[2][1];
const ben = () => { const r = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }, { raw: true }); return { s: r.scene, id: r.id }; };
const part = (s: Scene, id: string, bone: string) => rigOf(s.nodes[id])!.parts.find((p) => p.bone === bone)!.node;
const dOf = (s: Scene, sid: string) => { const n = s.nodes[sid] as { geom: { type: string; d?: string } }; return n.geom.type === "path" ? n.geom.d! : JSON.stringify(n.geom); };
const posed = (s: Scene, id: string, pose: typeof kneel, view: number) => setRig(s, id, (r) => ({ ...libPoseRig(r, pose), view }));

describe("3D-A 360 Angle Creator", () => {
  it("each bone's facing: a kneeling leg's foot points away from the camera at 0°, a reaching forearm at it; columns follow the part's own view", () => {
    const b = ben(), rk = rigOf(posed(b.s, b.id, kneel, 0).nodes[b.id])!, fk = boneFacing(rk, 0);
    const back = ["shL", "shR"].map((q) => fk.get(q)!.tow).sort((x, y) => x - y)[0]; expect(back).toBeLessThan(-0.7);      // the kneeling shin goes back, away
    const rr = rigOf(posed(b.s, b.id, reach, 0).nodes[b.id])!, fr = boneFacing(rr, 0); expect(Math.max(fr.get("faR")!.tow, fr.get("faL")!.tow)).toBeGreaterThan(0.6);      // reaching at the camera
    expect(boneFacing({ ...rigOf(b.s.nodes[b.id])!, view: 90 }, 90).get("ftR")!.a).toBe(90);
    expect(rowOf(1)).toBe(1); expect(rowOf(-0.5)).toBeCloseTo(-0.588, 2);
  });
  it("Smooth: a point's drawing morphs with its neighbours; Sprite: it swaps in its zone", () => {
    const pad: APad = { layout: "std", method: "smooth", pts: {} }, a = "M0 0 L10 0 L10 10 Z", b = "M0 0 L20 0 L20 10 Z";
    const ex = { a3d: { [akey(0, 0)]: a, [akey(45, 0)]: b } };
    expect(shapeAt(pad, ex, a, 22.5, 0)).toBe(morphD(a, b, 0.5)); expect(shapeAt(pad, ex, a, 22.5, 0)).toContain("15");
    const sp = { ...pad, method: "sprite" as const }; expect(shapeAt(sp, ex, a, 20, 0)).toBe(a); expect(shapeAt(sp, ex, a, 25, 0)).toBe(b);
    expect(shapeAt(pad, { a3d: {} }, a, 10, 0)).toBeNull();      // no point drawings: nothing changes
    expect(morphD("M0 0 L1 1", "M0 0 L1 1 L2 2", 0.4)).toBe("M0 0 L1 1");      // different points: swaps half way
  });
  it("a pen edit while a point is edited goes into that point and shows in every pose that points the part that way", () => {
    let { s, id } = ben(); const ft = part(s, id, "ftL");
    s = generate(s, id, [ft]); expect(padOf(s, id, ft)).toBeTruthy(); expect(pointState(s, id, ft, akey(0, -1))).toBe("gen");
    // the point the kneel at 0 deg uses for this foot
    s = posed(s, id, kneel, 0); const at = placeOf(rigOf(s.nodes[id])!, ft)!, key = nearestPoint(padOf(s, id, ft)!, at[0], at[1]);
    const sh = shapesOf(s, ft)[0].id;
    // edit the point (the creator: setEd + a changed outline on the canvas = a pen edit)
    s = applyRigs(setEd(s, id, { part: ft, key }));
    const edited = "M-5 -5 L5 -5 L5 5 L-5 5 Z"; s = { ...s, nodes: { ...s.nodes, [sh]: { ...s.nodes[sh], geom: { type: "path", d: edited } } as never } };
    s = applyRigs(s); expect((s.nodes[sh].extra as { a3d: Record<string, string> }).a3d[key]).toBe(edited); expect(pointState(s, id, ft, key)).toBe("edited");
    // not editing any more: the kneel shows it (on the point exactly, or blended / swapped near it); standing at the far side does not
    s = applyRigs(setRig(setEd(s, id, null), id, (r) => ({ ...r, view: 0 })));
    if (Math.hypot(at[0] - aparse(key)[0], (at[1] - aparse(key)[1]) * 45) < 10) expect(dOf(s, sh)).toBe(edited);
    const far = aparse(key)[0] >= 90 ? 0 : 180, stand = applyRigs(setRig(s, id, (r) => ({ ...r, pose: {}, fw: {}, view: far }))); expect(dOf(stand, sh)).not.toBe(edited);
  });
  it("Transform / layer / mask per point; Average; Clear; Mirror right -> left onto the twin; Draw into a point; Discard puts the drawing back", () => {
    let { s, id } = ben(); const ft = part(s, id, "ftR"), sh = part(s, id, "thR"), twin = twinPart(s, id, ft)!; expect(rigOf(s.nodes[id])!.parts.find((p) => p.node === twin)!.bone).toBe("ftL");
    const before = applyRigs(s), x0 = before.nodes[ft].t.x;
    s = ensurePad(s, id, ft); s = setXf(s, id, ft, akey(0, 0), { x: 30 }); expect(applyRigs(s).nodes[ft].t.x).not.toBeCloseTo(x0, 1);
    s = setXf(s, id, ft, akey(0, 0), { h: 1 }); expect(applyRigs(s).nodes[ft].visible).toBe(false);
    s = setXf(s, id, ft, akey(0, 0), null); expect(applyRigs(s).nodes[ft].visible).toBe(true);
    s = setLay(s, id, ft, akey(0, 0), { rel: "below", part: sh }); const k1 = applyRigs(s).nodes[id] as { children: string[] }; expect(k1.children.indexOf(ft)).toBeLessThan(k1.children.indexOf(sh));
    s = setLay(s, id, ft, akey(0, 0), { rel: "above", part: sh }); const k2 = applyRigs(s).nodes[id] as { children: string[] }; expect(k2.children.indexOf(ft)).toBeGreaterThan(k2.children.indexOf(sh));
    s = setMethod(s, id, ft, "sprite", null); expect(padOf(s, id, ft)!.method).toBe("sprite");
    s = generate(s, id, [ft]); s = averagePoint(s, id, ft, akey(45, 0)); expect(pointState(s, id, ft, akey(45, 0))).toBe("edited");
    s = clearPoint(s, id, ft, akey(45, 0)); expect(pointState(s, id, ft, akey(45, 0))).toBe("auto");
    s = mirrorPart(s, id, ft, twin); expect(padOf(s, id, twin)!.method).toBe("sprite"); expect(Object.keys((shapesOf(s, twin)[0].extra as { a3d: object }).a3d).length).toBeGreaterThan(5);
    // a stroke drawn into the point: only there
    const stroke = { id: "stk", kind: "shape", name: "Stroke", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: "M0 0 L5 0 L5 5 Z" }, fill: { type: "solid", color: "#ff0000" } };
    s = { ...s, root: [...s.root, "stk"], nodes: { ...s.nodes, stk: stroke as never } }; s = drawInto(s, id, ft, akey(90, 0), ["stk"]);
    expect(s.nodes.stk.parent).not.toBeNull(); expect(applyRigs(setRig(s, id, (r) => ({ ...r, view: 0 }))).nodes.stk.visible).toBe(false); expect(applyRigs(setRig(s, id, (r) => ({ ...r, view: 90 }))).nodes.stk.visible).toBe(true);
    s = discardPad(s, id, ft); expect(padOf(s, id, ft)).toBeNull(); const sid = shapesOf(s, ft).find((n) => n.id !== "stk")!.id; expect(dOf(applyRigs(s), sid)).toBe(dOf(before, sid));
  });
  it("example 27 builds: the kneeling foot's fixed point shows on the right Ben only; a saved profile loads onto a fresh Ben", () => {
    const ex = CHAR_EXAMPLES.find((q) => q.id === "a360")!.make(), s = applyRigs(ex.scene), ids = Object.values(s.nodes).filter((n) => rigOf(n)).map((n) => n.id), [a, b] = ids;
    const fa = part(s, a, "ftL"), fb = part(s, b, "ftL"); expect(padOf(s, a, fa)).toBeNull(); expect(padOf(s, b, fb)).toBeTruthy();
    const own = (q: { extra?: unknown }) => !(q.extra as { a3only?: number } | undefined)?.a3only;      // (not the drawn point-only shapes: the sole)
    const ha = shapesOf(s, fa).filter(own).map((n) => dOf(s, n.id)), hb = shapesOf(s, fb).filter(own).map((n) => dOf(s, n.id)); expect(hb.length).toBe(ha.length); expect(hb.join()).not.toBe(ha.join());
    const prof = JSON.parse(JSON.stringify(exportProfile(s, b))), f = ben(), res = importProfile(f.s, f.id, prof); expect(res.n).toBeGreaterThanOrEqual(4);
    const byBone = (sc: Scene, cid: string, pts: Record<string, { lay?: { part: string } }>) => JSON.parse(JSON.stringify(pts, (k, v) => (k === "part" ? rigOf(sc.nodes[cid])!.parts.find((q) => q.node === v)?.bone : v)));      // Layer points name another part: by its bone
    expect(byBone(res.scene, f.id, padOf(res.scene, f.id, part(res.scene, f.id, "ftL"))!.pts as never)).toEqual(byBone(s, b, padOf(s, b, fb)!.pts as never));
  });
  it("Generate keeps a bending part bending: Sit and Kneel legs look the same with the generated pads as without", () => {
    for (const mesh of [true, false]) { skinMode.mesh = mesh; try {      // GPU bend (the canvas) and CPU bend (pictures)
    const { s, id } = ben(), legs = ["thL", "thR", "ftL", "ftR"].map((b) => part(s, id, b)), g = generate(s, id, legs);
    for (const [anim, k] of [["t3_sitchair", 0], ["t3_kneeldown", 2]] as const) for (const v of [0, 45, 90]) {
      const pose = L.anims.find((a) => a.id === anim)!.keys[k][1], a = applyRigs(posed(s, id, pose, v)), b = applyRigs(posed(g, id, pose, v));
      for (const lp of legs) for (const n of shapesOf(a, lp)) expect(dOf(b, n.id), `${mesh} ${anim} ${v} ${n.name}`).toBe(dOf(a, n.id));
    }
    } finally { skinMode.mesh = true; } }
  });
  it("Ben's setup: every part has a pad, the Sit points put the leg under the hoodie, the hip joint is on (wide from the front, tight from the side); standing from the front is unchanged", () => {
    const raw = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }, { raw: true }), set = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }), r = rigOf(set.scene.nodes[set.id])!;
    expect(Object.keys(r.a360 ?? {}).length).toBe(r.parts.length);
    for (const b of ["thL", "thR"]) { const p = r.parts.find((q) => q.bone === b)!; expect(p.skin!.hip).toBeGreaterThan(0);
      for (const k of [akey(45, 1), akey(90, 0), akey(135, -1)]) expect(r.a360![p.node].pts[k].lay?.rel).toBe("below"); expect(p.skin!.hipZoneFront).toBeGreaterThan(p.skin!.hipZone!); }
    const a = applyRigs(raw.scene), b = applyRigs(set.scene); for (const bn of ["thL", "thR", "ftL", "chest"]) { const A = shapesOf(a, part(a, raw.id, bn)), B = shapesOf(b, part(b, set.id, bn)).filter((q) => !(q.extra as { a3only?: number } | undefined)?.a3only); expect(B.length).toBe(A.length); A.forEach((n, i) => expect(dOf(b, B[i].id)).toBe(dOf(a, n.id))); }
  });
  it("Ben's feet: the row by the shin - Ben's sheet by angle: kneeling seen from the front the knee rests round on the floor with the foot on its toes beside it (upright), from behind the sole stands under the knee; a walk's feet stay as they are", () => {
    const B = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }), R = rigOf(B.scene.nodes[B.id])!, fL = part(B.scene, B.id, "ftL"), fR = part(B.scene, B.id, "ftR");
    expect(R.a360![fL].rowBy).toBe("shL"); expect(R.a360![fL].pts[akey(0, -1)].lay?.rel).toBe("below");
    const at = (pose: typeof kneel, v: number) => applyRigs(posed(B.scene, B.id, pose, v));
    const k0 = at(kneel, 0), tip = Object.values(k0.nodes).find((n) => n.parent === fL && n.name === "Sheet Front")!, knee = Object.values(k0.nodes).find((n) => n.parent === fL && n.name === "Knee on the floor")!;      // the left leg kneels
    expect(tip.visible && knee.visible).toBe(true); expect(shapesOf(k0, fL).filter((n) => n.visible).every((n) => n.name.startsWith("Sheet Front") || n === knee)).toBe(true);
    expect(Math.abs(k0.nodes[fL].t.rot)).toBeLessThan(1);      // Upright: the shoe stands on the screen whatever way the shin points
    { skinMode.mesh = false; const k0c = applyRigs(posed(B.scene, B.id, kneel, 0)), low = (pid: string) => myShapes(k0c, pid).box!.y1; expect(Math.abs(low(fL) - low(fR))).toBeLessThan(4); skinMode.mesh = true; }      // the knee and the foot on its toes on the floor (the other shoe's sole line) expect(shapesOf(k0, fL).filter((n) => !(n.extra as { a3only?: number } | undefined)?.a3only).every((n) => !n.visible)).toBe(true); expect(k0.nodes[fR].visible).toBe(true);      // behind the knee: only the shoe tip (under the leg)
    const k180 = at(kneel, 180), sole = Object.values(k180.nodes).find((n) => n.parent === fL && n.name === "Sheet Sole")!, side = shapesOf(k180, fL).filter((n) => !(n.extra as { a3only?: number } | undefined)?.a3only);
    expect(sole.visible).toBe(true); expect(side.every((n) => !n.visible)).toBe(true); expect(Math.abs(k180.nodes[fL].t.rot)).toBeLessThan(1); expect(shapesOf(k180, fL).filter((n) => n.visible).every((n) => n.name.startsWith("Sheet Sole"))).toBe(true);      // from behind: the kneeling foot's sole, not its side shoe
    expect(R.a360![fR].pts[akey(90, 0)].lay).toEqual({ rel: "below", part: fL });      // the far foot at the side views
    const kids = (sc: Scene) => (sc.nodes[B.id] as { children: string[] }).children;
    for (const fr of [2, 6]) { const w = at(L.anims.find((a) => a.id === "walk")!.keys[fr][1], 90); expect(kids(w).indexOf(fR)).toBeGreaterThanOrEqual(0); expect(kids(w).indexOf(fR)).toBeLessThan(kids(w).indexOf(fL)); }
    const walk = L.anims.find((a) => a.id === "walk")!; for (const fr of [0, 2, 4, 6]) for (const v of [0, 45, 135, 180]) { const w = at(walk.keys[fr][1], v); expect(w.nodes[fL].visible && w.nodes[fR].visible).toBe(true); expect(Math.abs(w.nodes[fL].t.sx)).toBeGreaterThan(0.9); }
  });
  it("Ben's arms: reaching at the camera shows the sleeve end round the hand (arm hidden), reaching away hides arm and hand; walk, sit and kneel keep the drawn arm", () => {
    const B = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }), R = rigOf(B.scene.nodes[B.id])!, aR = part(B.scene, B.id, "uaR"), hR = part(B.scene, B.id, "haR"), sl = hR + "_a3_sleeveendtoward";
    expect(R.a360![hR].rowBy).toBe("uaR");
    const at = (pose: typeof kneel, v: number) => applyRigs(posed(B.scene, B.id, pose, v)), dl = (s: Scene) => s.nodes[sl].visible;
    const r0 = at(reach, 0); expect(r0.nodes[aR].visible).toBe(false); expect(r0.nodes[hR].visible).toBe(true); expect(dl(r0)).toBe(true);
    const r180 = at(reach, 180); expect(r180.nodes[aR].visible || r180.nodes[hR].visible).toBe(false);
    const walk = L.anims.find((a) => a.id === "walk")!;
    for (const pose of [walk.keys[0][1], walk.keys[2][1], kneel]) { const w = at(pose, 0); expect(w.nodes[aR].visible && w.nodes[hR].visible).toBe(true); expect(dl(w)).toBe(false); }
  });
  it("3D-A finish: a raised arm goes behind the head at the side views only; Ben's seat shows only when he sits seen from behind", () => {
    const B = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }), sc = B.scene, id = B.id, head = part(sc, id, "head"), arms = ["uaR", "uaL"].map((b) => part(sc, id, b)), body = part(sc, id, "chest");
    const up = L.poses.find((p) => p.id === "woo")!, sit = L.anims.find((a) => a.id === "t3_sitchair")!.keys[0][1], walk = L.anims.find((a) => a.id === "walk")!.keys[0][1];
    const kids = (s: Scene) => (s.nodes[id] as { children: string[] }).children, behind = (s: Scene) => arms.every((a) => kids(s).indexOf(a) < kids(s).indexOf(head));
    expect(behind(applyRigs(posed(sc, id, up, 90)))).toBe(true);
    expect(behind(applyRigs(posed(sc, id, up, 0)))).toBe(false);      // from the front the raised arms stay where depth puts them
    const r90 = applyRigs(posed(sc, id, reach, 90)); expect(kids(r90).indexOf(part(sc, id, "uaR")) > kids(r90).indexOf(head) || kids(r90).indexOf(part(sc, id, "uaL")) > kids(r90).indexOf(head)).toBe(true);      // a reach (elbow at shoulder height) is not moved
    const seat = (s: Scene) => (s.nodes[body] as { children: string[] }).children.map((c) => s.nodes[c]).filter((n) => /^Seat /.test(n.name));
    expect(seat(sc).length).toBe(3);
    expect(seat(applyRigs(posed(sc, id, sit, 180))).every((n) => n.visible)).toBe(true);
    for (const [pose, v] of [[sit, 135], [sit, 0], [walk, 180], [kneel, 180]] as const) expect(seat(applyRigs(posed(sc, id, pose, v))).some((n) => n.visible)).toBe(false);
  });
  it("Ben's hands and feet stay on their forearm / shin: the wrist at the sleeve cuff, turning with the forearm, the heel under the trouser cuff, in every view and pose", () => {
    const B = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }), R = rigOf(B.scene.nodes[B.id])!, by = (b: string) => R.bones.find((q) => q.id === b)!;
    expect(R.endsFollow).toBe(true);
    const walk = L.anims.find((a) => a.id === "walk")!;
    const wrap = (d: number) => ((d % 360) + 540) % 360 - 180;
    for (const pose of [walk.keys[0][1], walk.keys[4][1], kneel]) for (const v of [45, 90, 135]) { const q = libPoseRig({ ...R, view: v }, pose), M = poseBones(q, v), M0 = poseBones({ ...R, view: v }, v);
      for (const [f, h] of [["faL", "haL"], ["faR", "haR"]]) { const mf = M.get(f)!, mh = M.get(h)!, len = by(f).rest[v as 45]!.len * Math.hypot(mf[0], mf[1]);
        if (!q.pose[h] && !q.fw?.[h]) expect(Math.abs(wrap(boneAngle(mh) - boneAngle(mf) - (boneAngle(M0.get(h)!) - boneAngle(M0.get(f)!))))).toBeLessThan(0.5);      // no own bend: the hand turns exactly with the forearm
        expect(Math.hypot(mf[4] + (mf[0] / Math.hypot(mf[0], mf[1])) * len - mh[4], mf[5] + (mf[1] / Math.hypot(mf[0], mf[1])) * len - mh[5])).toBeLessThan(1e-6); } }      // at its end
    // at rest the wrist edge lies along the sleeve cuff and the heel is under the back of the trouser cuff (the per-angle fit)
    const ax = (s: Scene, root: string, fill: string) => { for (const q of subtree(s, root, [])) { const n = s.nodes[q] as { kind: string; visible: boolean; fill?: { color?: string }; geom: { type: string; d?: string } }; if (n.kind !== "shape" || !n.visible || n.fill?.color !== fill || n.geom.type !== "path") continue;
      const W = worldAff(s, s.nodes[q], false), P = parseD(n.geom.d!).flatMap((sp) => sp.nodes.map((v) => affApply(W, v.x, v.y))), mx = P.reduce((a, p) => a + p[0], 0) / P.length, my = P.reduce((a, p) => a + p[1], 0) / P.length;
      let a = 0, b = 0, c = 0; for (const p of P) { a += (p[0] - mx) ** 2; b += (p[1] - my) ** 2; c += (p[0] - mx) * (p[1] - my); } return { ax: (0.5 * Math.atan2(2 * c, a - b) * 180) / Math.PI, x0: Math.min(...P.map((p) => p[0])), x1: Math.max(...P.map((p) => p[0])) }; } return null; };
    skinMode.mesh = false;
    try { for (const v of [0, 45, 90, 135, 180, 270]) { const s1 = applyRigs(setRig(B.scene, B.id, (r) => ({ ...r, view: v })));
      for (const sd of ["L", "R"]) { const want = ({ 0: "Relaxed", 45: "3/4", 90: "Side", 135: "Back", 180: "Back", 270: "Side" } as Record<number, string>)[v]; expect(shapesOf(s1, part(s1, B.id, "ha" + sd)).filter((n) => n.visible).every((n) => n.name.startsWith("Sheet " + want))).toBe(true);      // Ben's hand sheet by angle
        const cuff = ax(s1, part(s1, B.id, "ua" + sd), "#78c9ae")!, wrist = ax(s1, part(s1, B.id, "ha" + sd), "#402d49")!; expect(Math.abs(cuff.ax - wrist.ax)).toBeLessThan(3);
        if (v % 180) { const tc = ax(s1, part(s1, B.id, "th" + sd), "#7a7c99")!, sh = ax(s1, part(s1, B.id, "ft" + sd), "#eca95f")!; expect(Math.abs(v < 180 ? sh.x0 - tc.x0 : sh.x1 - tc.x1)).toBeLessThan(3); } } } }
    finally { skinMode.mesh = true; }
  });
  it("hands on the knees (owner's sit / kneel reference): sitting both wrists rest on top of the knees in every view, the elbows over the line from the front; kneeling the right hand on the raised knee", () => {
    const B = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }), R = rigOf(B.scene.nodes[B.id])!, by = (b: string) => R.bones.find((q) => q.id === b)!;
    const sit = L.anims.find((a) => a.id === "t3_sitchair")!.keys[0][1];
    expect(sit.hk).toBe("RL"); expect(kneel.hk).toBe("R");
    for (const [pose, sides] of [[sit, ["L", "R"]], [kneel, ["R"]]] as const) { const q = libPoseRig(R, pose);
      for (const v of [0, 45, 90, 135, 180]) { const M = poseBones(q, v);
        for (const sd of sides) { const tip = (b: string) => { const m = M.get(b)!; return [m[4] + m[0] * by(b).rest[v as 45]!.len, m[5] + m[1] * by(b).rest[v as 45]!.len]; }, w = tip("fa" + sd), k = tip("th" + sd), L0 = by("th" + sd).rest[90]!.len;
          expect(Math.hypot(w[0] - k[0], w[1] - k[1])).toBeLessThan((pose === kneel ? 0.45 : 0.35) * L0);      // kneeling: on the knee's outer side
          if (v === 0 && pose === sit) { const sh = M.get("ua" + sd)!, el = M.get("fa" + sd)!; expect(Math.abs(el[4] - (sh[4] + w[0]) / 2)).toBeLessThan(0.15 * by("ua" + sd).rest[0]!.len); } } } }
  });
  it("Ben's head: the 360 head turns his face with the 3D view (no auto-turn squash): eyes keep their drawing, the back-of-head cover comes round, past the profile the face is out of sight", () => {
    const B = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }), R = rigOf(B.scene.nodes[B.id])!;
    expect(R.h360?.layout).toBe("full");
    const byName = (sc: Scene, nm: string) => Object.values(sc.nodes).find((n) => n.name === nm && n.parent && sc.nodes[n.parent]?.name === "head")!;
    const shp = (sc: Scene, id: string): string => { const n = sc.nodes[id] as { kind: string; children?: string[] }; return n.kind === "shape" ? id : shp(sc, n.children![0]); };
    const eye0 = shp(B.scene, byName(B.scene, "eye_l").id), d0 = dOf(B.scene, eye0);
    const at = (v: number) => applyRigs(setRig(B.scene, B.id, (r) => ({ ...r, view: v })));
    const v45 = at(45); expect(dOf(v45, eye0)).toBe(d0); expect(byName(v45, "eye_l").visible).toBe(true);
    const v90 = at(90), cov = Object.values(v90.nodes).filter((n) => n.name.startsWith("back_cover_"));
    expect(cov.length).toBe(2); expect(cov.every((n) => n.visible)).toBe(true); expect(cov.some((n) => Math.abs(n.t.x - B.scene.nodes[n.id].t.x) > 1)).toBe(true);      // one has slid onto the face
    const v135 = at(135); expect(byName(v135, "eye_l").visible).toBe(false); expect(byName(v135, "mouth").visible).toBe(false); expect(byName(v135, "ear_l").visible).toBe(true);
  });
  it("Ben as one starting rig: packed + placed like a ready-made character he keeps his 360 head and his 360 angle setup", () => {
    const B = addLayeredHead360({ ...emptyScene(), anim: newAnim() }), c = packCharacter(B.scene, B.id, "Ben (360 starting rig)", "ben")!, p = placeCharacter({ ...emptyScene(), anim: newAnim() }, c, 500, 900), r = rigOf(p.scene.nodes[p.id])!;
    expect(r.h360?.layout).toBe("full"); expect(Object.keys(r.a360 ?? {}).length).toBe(r.parts.length);
    for (const k of Object.keys(r.a360!)) expect(p.scene.nodes[k]).toBeTruthy();      // pads keyed by the placed copy's own parts
    const v90 = applyRigs(setRig(p.scene, p.id, (q) => ({ ...q, view: 90 }))), cov = Object.values(v90.nodes).filter((n) => n.name.startsWith("back_cover_") && subtreeHas(v90, p.id, n.id));
    expect(cov.length).toBe(2); expect(cov.some((n) => Math.abs(n.t.x - p.scene.nodes[n.id].t.x) > 1)).toBe(true);
  });
});
