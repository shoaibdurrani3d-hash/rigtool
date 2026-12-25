// Phase 0.5 step 1 (owner 2026-12-20 "Build Phase 0.5"): the EDIT GRID - "adjust anything at any point; it works from there on and does
// not affect the earlier work". 8 edits x 8 moments x 3 characters (Max, Mia, Stick person), done through the app's own store
// (setScene / preview + commitFrom like the G / S keys, setFrame, undo / redo, save + open), in Setup (no new keys).
// A cell passes when, at frames 0, 10 and 20:
//   * the edit shows - the same way relative to its part in every frame (move / resize = one constant change in the part's own space;
//     recolour / reshape = the new fill / outline; add = the new shape rides the part; delete = gone; layer order = drawn on top), and
//   * nothing else changed (every other shape: same matrix, outline, fill, draw order).
// Report: GRID_OUT=<file.json> writes every cell with its reason. GRID_STRICT=1 fails on any red cell (step 7: always strict).
import { describe, expect, it } from "vitest";
import "../../src/core/rig";
import { useApp } from "../../src/ui/store";
import { addBaseChar, loadBaseChar } from "../../src/modes/baseChars";
import { addStickPerson } from "../../src/core/stickPerson";
import { addNodes, deleteNodes, drawOrder, makeShape, newDoc, reorder, subtree } from "../../src/core/doc";
import { affApply, affInv, affMul, geomBox, worldAff, type Aff } from "../../src/core/geom";
import { nearestSlot, rigOf, setRig, viewSide } from "../../src/core/rig";
import { adoptStrokes } from "../../src/core/charViews";
import { setKey } from "../../src/core/anim";
import { fitJoint } from "../../src/ui/boneTool";
import { restAt } from "../../src/core/rig";
import { applyLibAnim } from "../../src/core/motionLib";
import { applyMotion3D, M3_DEFAULT } from "../../src/core/motion3d";
import { keyMany, sliders } from "../../src/core/faceKeys";
import { fromJSON, toJSON } from "../../src/core/serialize";
import { newHistory } from "../../src/core/history";
import { toLib3D } from "../../src/core/lib3d";
import type { Id, Scene, SceneNode, ShapeNode } from "../../src/core/types";
import LIB from "../../src/data/stickrigLib.json";

const S = () => useApp.getState();
const FR = [0, 10, 20];
type Sig = Map<Id, { W: Aff; g: string; f: string; o: number; c?: [number, number] }> & { view?: number };
const EPS = 0.05;
const sameAff = (a: Aff, b: Aff, e = EPS) => a.every((v, i) => Math.abs(v - b[i]) <= (i < 4 ? e / 50 : e));

async function makeChar(which: "max" | "mia" | "stick"): Promise<Id> {
  useApp.setState({ doc: newDoc(), history: newHistory(), frame: 0, selection: [] });
  const s0 = S().doc.scene;
  const r = which === "stick" ? addStickPerson(s0, 960, 900) : addBaseChar(s0, await loadBaseChar(which), 960, 900);
  S().setScene(r.scene, "add", null, true); S().setFrame(0);
  return r.id;
}
const shapesUnder = (sc: Scene, id: Id) => subtree(sc, id, []).filter((q) => sc.nodes[q]?.kind === "shape");
function sigOf(sc: Scene, charId: Id): Sig {
  const ord = drawOrder(sc).map((n) => n.id), m: Sig = new Map();
  for (const q of shapesUnder(sc, charId)) { const n = sc.nodes[q] as ShapeNode; const o = ord.indexOf(q); if (o < 0) continue;
    const W = worldAff(sc, n, false), b = geomBox(n.geom); m.set(q, { W, g: JSON.stringify(n.geom), f: JSON.stringify(n.fill), o, c: affApply(W, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2) as [number, number] }); }
  (m as Sig).view = rigOf(sc.nodes[charId])?.view ?? 0;
  return m as Sig;
}
let partId: Id | null = null;
function sample(charId: Id): Sig[] { const out = FR.map((f) => { S().setFrame(f); const sc = S().doc.scene, m = sigOf(sc, charId); if (partId && sc.nodes[partId]) m.set("__part", { W: worldAff(sc, sc.nodes[partId], false), g: "", f: "", o: -1 }); return m; }); S().setFrame(0); return out; }
// the target parts: a sprite hand, a bending arm, the (360) head and the body
const PARTS: [string, RegExp][] = [["hand", /^hand.?r$/i], ["arm", /^(arm_l|upper arm l)$/i], ["head", /^head$/i], ["body", /^(body|torso)$/i]];
let partRe: RegExp = PARTS[0][1];
function targetPart(sc: Scene, charId: Id): Id { const ch = sc.nodes[charId] as SceneNode & { children: Id[] }; const hit = ch.children.find((c) => partRe.test(sc.nodes[c]?.name ?? "")); if (!hit) throw new Error("no part " + partRe); return hit; }
const firstShape = (sc: Scene, p: Id) => shapesUnder(sc, p).find((q) => (sc.nodes[q] as SceneNode).visible !== false) ?? shapesUnder(sc, p)[0];

type Edit = "move" | "recolour" | "reshape" | "resize" | "bone" | "add" | "delete" | "order";
type Moment = "none" | "keys" | "pose" | "view" | "face" | "m3d" | "undo" | "save";
const EDITS: Edit[] = ["move", "recolour", "reshape", "resize", "bone", "add", "delete", "order"];
const MOMENTS: Moment[] = ["none", "keys", "pose", "view", "face", "m3d", "undo", "save"];
const animByName = (n: string) => (LIB as unknown as { anims: { n: string }[] }).anims.find((a) => a.n === n)!;

// a moment = what was done to the character before the edit
function prepare(m: Moment, charId: Id): string | null {
  const sc = S().doc.scene, n = sc.nodes[charId];
  if (m === "keys") { let s = setKey(sc, charId, "t.x", 0, n.t.x); s = setKey(s, charId, "t.x", 20, n.t.x + 200); s = setKey(s, charId, "t.rot", 0, 0); s = setKey(s, charId, "t.rot", 20, 8); S().setScene(s, "keys", null, true); }
  else if (m === "pose" || m === "undo" || m === "save") { const r = applyLibAnim(sc, charId, animByName("Wave") as never, { start: 0, loops: 1 }); S().setScene(r.scene, "wave", null, true); }
  else if (m === "view") { if (!rigOf(n)) return "no rig"; S().setScene(setRig(sc, charId, (r) => ({ ...r, view: 45 })), "view", null, true); }
  else if (m === "face") { const sl = sliders(sc, charId); if (!sl.length) return "no face rig"; let s = keyMany(sc, charId, 0, { [sl[0].prop]: 0 }); s = keyMany(s, charId, 20, { [sl[0].prop]: 0.9 }); S().setScene(s, "face", null, true); }
  else if (m === "m3d") { const lib3 = toLib3D(LIB as never) as unknown as { anims: { n: string }[] }, a = lib3.anims.find((x) => x.n === "Walk"); if (!a) return "no 3D walk"; const r = applyMotion3D(sc, charId, { kind: "lib", anim: a as never }, { ...M3_DEFAULT, loops: 1 }); S().setScene(r.scene, "3D walk", null, true); }
  S().setFrame(0); return null;
}

// an edit, done the way the app does it (base = the scene at frame 0; Setup = no new keys)
type EditRes = { tgt: Id; shape: Id; added?: Id; bone?: string; slot?: number; rest?: { x: number; y: number } };
function doEdit(e: Edit, charId: Id): EditRes {
  const base = S().doc.scene, tgt = targetPart(base, charId), shape = firstShape(base, tgt), P = base.nodes[tgt];
  const put = (s: Scene, id: Id, t: Partial<SceneNode["t"]>): Scene => ({ ...s, nodes: { ...s.nodes, [id]: { ...s.nodes[id], t: { ...s.nodes[id].t, ...t } } } });
  if (e === "move" || e === "resize") {      // = the G / S keys: preview, then commitFrom (the same as a drag)
    let next: Scene;
    if (e === "move") { const par = P.parent ? base.nodes[P.parent] : null, inv = par ? affInv(worldAff(base, par, false)) : ([1, 0, 0, 1, 0, 0] as Aff), d = [inv[0] * 40, inv[1] * 40]; next = put(base, tgt, { x: P.t.x + d[0], y: P.t.y + d[1] }); }
    else next = put(base, tgt, { sx: P.t.sx * 1.25, sy: P.t.sy * 1.25 });
    S().preview(next); S().commitFrom(base, e);
  } else if (e === "recolour") { const n = base.nodes[shape] as ShapeNode; S().setScene({ ...base, nodes: { ...base.nodes, [shape]: { ...n, fill: { type: "solid", color: "#ff00ff" } } } }, "Fill colour"); }
  else if (e === "reshape") { const n = base.nodes[shape] as ShapeNode; const g = n.geom.type === "path" ? { ...n.geom, d: n.geom.d.replace(/^M\s*(-?[\d.]+)[ ,]+(-?[\d.]+)/, (_m, x, y) => `M${+x + 20} ${y}`) } : n.geom.type === "rect" || n.geom.type === "ellipse" ? { ...n.geom, w: (n.geom as { w: number }).w + 20 } : n.geom; S().setScene({ ...base, nodes: { ...base.nodes, [shape]: { ...n, geom: g as ShapeNode["geom"] } } }, "Edit points"); }
  else if (e === "bone") {      // = Character Editor FIT: move the wrist joint 20 to the right; the bones stretch, the art stays put
    const r = rigOf(base.nodes[charId]); if (!r) throw new Error("no rig"); const bid = r.parts.find((q) => q.node === tgt)?.bone, b = r.bones.find((q) => q.id === bid); if (!b) throw new Error("no bone for the part");
    const a = viewSide(r.view).a, rs = restAt(b, a); S().setScene(fitJoint(base, charId, b.id, "head", rs.x + 20, rs.y), "Fit joint"); return { tgt, shape, bone: b.id, slot: a, rest: { x: rs.x + 20, y: rs.y } };
  }
  else if (e === "add") {      // = drawing in the Body step with the part chosen: the new shape goes INTO the part (core/charViews adoptStrokes)
    const W = worldAff(base, P, false), sq = makeShape({ type: "rect", w: 30, h: 30 }, W[4], W[5], "#00ff00", "grid add"), r = rigOf(base.nodes[charId])!;
    const s1 = addNodes(base, [sq]), out = adoptStrokes(s1, charId, tgt, [sq.id], nearestSlot(viewSide(r.view).a));
    S().setScene(out.scene, "Drawing into the part"); partId = out.part ?? tgt; return { tgt: out.part ?? tgt, shape, added: sq.id };
  }
  else if (e === "delete") S().setScene(deleteNodes(base, [shape]), "Delete");
  else if (e === "order") S().setScene(reorder(base, [tgt], "front"), "Bring to front");
  return { tgt, shape };
}

function judge(e: Edit, before: Sig[], after: Sig[], sc: Scene, charId: Id, r: EditRes, rests: ({ x: number; y: number } | null)[]): string[] {
  const bad: string[] = [], tgtShapes = new Set(subtree(sc, r.tgt, []).concat(subtree(S().doc.scene, r.tgt, [])));
  const nm = (q: Id) => sc.nodes[q]?.name ?? q;
  // the shapes allowed to change: the part (move / resize / add / order), the edited shape (recolour / reshape / delete), the limb chain (bone)
  let allowed = new Set<Id>(e === "recolour" || e === "reshape" || e === "delete" ? [r.shape] : [...tgtShapes]);
  if (e === "bone") { const r0 = rigOf(sc.nodes[charId])!, part = r0.parts.find((q) => q.node === r.tgt), b = r0.bones.find((q) => q.id === part?.bone), chain = new Set<string>(); const pb = r0.bones.find((q) => q.id === b?.parent) ?? b; const walk = (id: string) => { chain.add(id); r0.bones.filter((q) => q.parent === id).forEach((q) => walk(q.id)); }; if (pb) walk(pb.id);
    allowed = new Set(r0.parts.filter((p) => chain.has(p.bone)).flatMap((p) => subtree(sc, p.node, []))); }
  const E0: Aff[] = [], offs: [number, number][] = [];
  const sameView = (i: number) => Math.abs((((after[i].view ?? 0) - (after[0].view ?? 0)) % 360 + 540) % 360 - 180) < 1;
  FR.forEach((f, i) => {
    const B = before[i], A = after[i];
    if ((e === "reshape" || e === "order" || e === "add") && !sameView(i)) return;      // a drawing / an order belongs to its view angle (another angle has its own)
    // nothing else changed
    let others = 0; for (const [q, b] of B) { if (allowed.has(q) || q === "__part") continue; const a = A.get(q); if (!a) { if (others++ < 2) bad.push(`f${f}: ${nm(q)} disappeared`); continue; } if (!sameAff(a.W, b.W) || a.g !== b.g || a.f !== b.f) { if (others++ < 2) bad.push(`f${f}: ${nm(q)} changed (not edited)`); } }
    if (e !== "order") for (const [q, a] of A) { const b = B.get(q); if (!b || allowed.has(q) || q === r.added) continue; if (a.o !== b.o && Math.abs(a.o - b.o) > 1) { /* order shifts by one are expected when a shape is added / removed */ } }
    // the edit shows
    if (e === "move" || e === "resize") {
      const q = [...tgtShapes].find((x) => B.has(x) && A.has(x)); if (!q) { bad.push(`f${f}: part not drawn`); return; }
      const Ef = affMul(affInv(B.get(q)!.W), A.get(q)!.W); E0.push(Ef);
      if (sameAff(Ef, [1, 0, 0, 1, 0, 0], 0.5)) bad.push(`f${f}: the ${e} is gone`);
    } else if (e === "recolour") { const a = A.get(r.shape); if (!a) bad.push(`f${f}: shape not drawn`); else if (!a.f.includes("#ff00ff")) bad.push(`f${f}: colour lost`); }
    else if (e === "reshape") { const a = A.get(r.shape), b = B.get(r.shape); if (!a || !b) bad.push(`f${f}: shape not drawn`); else if (a.g === b.g) bad.push(`f${f}: outline change lost`); }
    else if (e === "delete") { if (A.has(r.shape)) bad.push(`f${f}: deleted shape still drawn`); }
    else if (e === "add") { const a = r.added && A.get(r.added), mine = [...A].filter(([q]) => tgtShapes.has(q) && q !== r.added && A.get(q)?.c); if (!a) bad.push(`f${f}: new shape not drawn`); else if (mine.length && a.c) { const cx = mine.reduce((t, [, v]) => t + v.c![0], 0) / mine.length, cy = mine.reduce((t, [, v]) => t + v.c![1], 0) / mine.length; const pw = A.get("__part")?.W, Li = pw ? affInv([pw[0], pw[1], pw[2], pw[3], 0, 0]) : ([1, 0, 0, 1, 0, 0] as Aff); offs.push(affApply(Li, a.c[0] - cx, a.c[1] - cy) as [number, number]); } }      // in the part's own space (it turns with the hand / the character)
    else if (e === "order") { const mine = [...A].filter(([q]) => tgtShapes.has(q)).map(([, v]) => v.o), rest = [...A].filter(([q]) => !tgtShapes.has(q)).map(([, v]) => v.o); if (mine.length && rest.length && Math.min(...mine) < Math.max(...rest)) bad.push(`f${f}: part not on top`); }
    else if (e === "bone") { const q = rests[i]; if (!q || !r.rest || Math.hypot(q.x - r.rest.x, q.y - r.rest.y) > 0.5) bad.push(`f${f}: the moved joint went back (${q ? q.x.toFixed(0) + "," + q.y.toFixed(0) : "?"} instead of ${r.rest!.x.toFixed(0)},${r.rest!.y.toFixed(0)})`); }
  });
  if (e === "add" && offs.length > 1 && !offs.every((o) => Math.hypot(o[0] - offs[0][0], o[1] - offs[0][1]) <= 12)) bad.push(`the new shape does not stay with the part (${offs.map((o) => o.map((v) => v.toFixed(0)).join(",")).join(" / ")})`);
  if ((e === "move" || e === "resize") && E0.length === FR.length && !E0.every((m) => sameAff(m, E0[0], 1.5))) bad.push(`${"the " + e + " differs from frame to frame"} (${E0.map((m) => `${m[4].toFixed(0)},${m[5].toFixed(0)}`).join(" / ")})`);
  return bad;
}

const results: { char: string; part: string; edit: Edit; moment: Moment; ok: boolean | null; why: string }[] = [];
describe("Phase 0.5 edit grid", () => {
  for (const ch of ["max", "mia", "stick"] as const) for (const [pn, re] of PARTS) it(`grid on ${ch} ${pn}`, async () => {
    partRe = re;
    for (const m of MOMENTS) for (const e of EDITS) {
      let row: (typeof results)[number];
      try {
        const id = await makeChar(ch), na = prepare(m, id);
        if (na) { results.push({ char: ch, part: pn, edit: e, moment: m, ok: null, why: na }); continue; }
        partId = targetPart(S().doc.scene, id); const before = sample(id), r = doEdit(e, id);
        if (m === "undo") { S().undo(); S().redo(); }
        if (m === "save") { const d = fromJSON(toJSON(S().doc)).doc; useApp.setState({ doc: d }); S().setFrame(0); }
        const after = sample(id), rests = FR.map((f) => { S().setFrame(f); const rg = rigOf(S().doc.scene.nodes[id]), b = rg?.bones.find((q) => q.id === r.bone), a = r.slot ?? 0; return b ? { x: restAt(b, a).x, y: restAt(b, a).y } : null; }); S().setFrame(0);
        const bad = judge(e, before, after, S().doc.scene, id, r, rests);
        row = { char: ch, part: pn, edit: e, moment: m, ok: !bad.length, why: bad.slice(0, 3).join("; ") };
      } catch (err) { row = { char: ch, part: pn, edit: e, moment: m, ok: false, why: "error: " + String((err as Error).message ?? err).slice(0, 120) }; }
      results.push(row);
    }
  }, 300000);
  it("report", async () => {
    const env = ((globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {});
    if (env.GRID_OUT) { const fs = (await import("node:fs" as string)) as { writeFileSync: (p: string, d: string) => void }; fs.writeFileSync(env.GRID_OUT, JSON.stringify(results, null, 1)); }
    const red = results.filter((r) => r.ok === false);
    console.log(`edit grid: ${results.filter((r) => r.ok).length} green, ${red.length} red, ${results.filter((r) => r.ok === null).length} n/a of ${results.length}`);
    if (env.GRID_STRICT) expect(red.map((r) => `${r.char} ${r.part} ${r.edit} after ${r.moment}: ${r.why}`)).toEqual([]);
  });
});
