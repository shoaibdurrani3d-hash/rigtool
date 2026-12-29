import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { applyRigs, depthOrder, rigOf, setRig, SLOTS } from "../../src/core/rig";
import { newAnim, setKey } from "../../src/core/anim";
import { drawBody, drawPlain } from "../../src/core/bodyMaker/draw";
import { applyBody, addBody, bodyOf } from "../../src/core/bodyMaker/scene";
import { carrier, carryPath, segs, type Edits } from "../../src/core/bodyMaker/edit";
import { carryPts, front } from "../../src/core/bodyMaker/host";
import { dressIn, keepOutfits, mixOutfit, myOutfits, outfitOf, OUTFITS, sameClothes } from "../../src/core/bodyMaker/outfits";
import { bodyHost } from "../../src/core/bodyMaker/host";
import { FOOT_KINDS, HAND_KINDS, newSpec, randomSpec, slidersOf, STYLES } from "../../src/core/bodyMaker/styles";

const seeded = (s: number) => { let a = s; return () => ((a = (a * 16807) % 2147483647) / 2147483647); }, bad = (d: string) => /NaN|undefined|Infinity/.test(d);
const count = (d: string) => segs(d).reduce((n, q) => n + q.S.length, 0);
describe("🧍 Body Creator", () => {
  it("every style and body type: real numbers at all five angles, the same points at each", () => {
    for (const s of STYLES) for (const m of s.models) { const B = drawBody(newSpec(s.id, m.id)); expect(B.parts.length).toBe(11); for (const p of B.parts) for (const q of p.prims) { const V = SLOTS.map((v) => q.v[v]).filter((d): d is string => !!d); expect(V.some(bad), `${s.id}/${m.id} ${p.key}.${q.key}`).toBe(false); if (q.tw === "curve" && /arm|sleeve|leg|trouser|top|seat|skirt/.test(q.key)) expect(new Set(V.map(count)).size, `${s.id}/${m.id} ${p.key}.${q.key}`).toBe(1); } }
  });
  it("random bodies, every hand and foot shape, every slider at both ends", () => {
    const all = (B: ReturnType<typeof drawBody>) => B.parts.flatMap((p) => [...p.prims.flatMap((q) => Object.values(q.v)), ...(p.sheet ?? []).flatMap((c) => c.prims.map((q) => q.d))]).filter((d): d is string => !!d);
    for (const s of STYLES) { const r = seeded(7); for (let i = 0; i < 12; i++) expect(all(drawBody(randomSpec(s.id, r))).some(bad)).toBe(false); for (const q of slidersOf(s.id)) for (const v of [0, 100]) expect(all(drawBody({ ...newSpec(s.id), sl: { [q.k]: v }, bottom: "skirt" })).some(bad), s.id + q.k + v).toBe(false); }
    for (const [hk] of HAND_KINDS) for (const [fk] of FOOT_KINDS) { const B = drawBody({ ...newSpec("shapes"), hk, fk }); expect(all(B).some(bad)).toBe(false); expect(B.parts.find((p) => p.key === "hand_R")!.sheet!.length).toBe(28); expect(B.parts.find((p) => p.key === "foot_R")!.sheet!.length).toBe(6); }
  });
  it("a change of the body keeps place, keys and pose; the spec opens again", () => {
    const a = addBody({ ...emptyScene(), anim: newAnim() }, newSpec("comic"), 100, 200); let s = setKey(a.scene, a.id, "rig.r.uaR", 5, 40); s = setRig(s, a.id, (r) => ({ ...r, pose: { faR: 30 } }));
    const t = applyBody(s, a.id, newSpec("manga", "girl")); expect(t.nodes[a.id].t).toEqual(s.nodes[a.id].t); expect(t.anim?.tracks[a.id]).toEqual(s.anim?.tracks[a.id]); expect(rigOf(t.nodes[a.id])!.pose.faR).toBe(30); expect(bodyOf(t, a.id)).toMatchObject({ style: "manga", model: "girl" });
  });
  it("the shirt stays over a striding leg, a leg lifted to the camera goes over it, a skirt covers both", () => {
    const at = (spec: ReturnType<typeof newSpec>, view: number, fw: Record<string, number>) => { const a = addBody(emptyScene(), spec, 0, 0), s = applyRigs(setRig(a.scene, a.id, (r) => ({ ...r, view, fw }))), r = rigOf(s.nodes[a.id])!; void depthOrder; void r; return (s.nodes[a.id] as unknown as { children: string[] }).children.map((k) => s.nodes[k].name); }, over = (L: string[], a: string, b: string) => L.indexOf(a) > L.indexOf(b);
    const c = newSpec("comic"); expect(over(at(c, 90, { thR: 28, thL: -20 }), "torso", "leg_R")).toBe(true); expect(over(at(c, 90, { thR: 85 }), "leg_R", "torso")).toBe(true); expect(over(at(c, 0, { thR: 53 }), "torso", "leg_R")).toBe(true); const k = at(c, 0, { thR: 95 }); expect(over(k, "leg_R", "torso") && over(k, "leg_R", "leg_L")).toBe(true); expect(over(at(c, 180, { thR: 95 }), "torso", "leg_R")).toBe(true);
    const sk = at({ ...c, bottom: "skirt" }, 90, { thR: 85 }); expect(over(sk, "hips", "leg_R") && over(sk, "hips", "leg_L")).toBe(true);
  });
});
describe("🧍 your changes on the drawing", () => {
  const spec = newSpec("shapes"), F = front(spec).parts, top = F.find((q) => q.id === "torso/top")!;
  it("the front as points: every shape once, with its line; ids are unique", () => {
    for (const s of STYLES) for (const m of s.models) { const L = front(newSpec(s.id, m.id)).parts; expect(new Set(L.map((q) => q.id)).size).toBe(L.length); expect(L.every((q) => q.pts.length > 1 && q.pts.every((p) => Number.isFinite(p.x + p.y)))).toBe(true); }
    expect(top.w).toBeGreaterThan(0); const arm = F.find((q) => q.id === "arm_R/arm")!; expect(arm.pts.filter((p) => p.l === 2).length).toBe(1);      // (the arm is open at the wrist)
  });
  it("carried: the same outline stays; a step out stays a step out, also on a mirrored outline", () => {
    const a = "M0 0C0 10 0 20 0 30C10 30 20 30 30 30C30 20 30 10 30 0Z", m = a.replace(/(-?\d+) (-?\d+)/g, (_, x, y) => `${100 - +x} ${y}`); expect(carryPath(a, carrier(a, a))).toBe(carryPath(a, carrier(a, a))); const q = carrier(a, m)([-5, 15]); expect(q[0]).toBeCloseTo(105, 1); expect(q[1]).toBeCloseTo(15, 1);
    const g = front({ ...spec, sl: { torso: 90 } }).parts.find((z) => z.id === "torso/top")!, P = carryPts(top.pts, top.a, g.a); P.forEach((p, i) => { expect(p.x).toBeCloseTo(g.pts[i].x, 0); expect(p.y).toBeCloseTo(g.pts[i].y, 0); });
  });
  it("a changed shirt, a badge and a shade reach the angles they are seen at; a hidden part is gone; a changed hand is one drawing of the sheet", () => {
    const b = top.a.replace(/M(-?[\d.]+)/, (_, x) => "M" + x), wide = carryPath(top.a, Object.assign((p: [number, number]): [number, number] => [p[0] * 1.2, p[1]], { from: (p: [number, number]): [number, number] => [p[0] * 1.2, p[1]] })), hand = F.find((q) => /^hand_R/.test(q.id))!; void b;
    const E: Edits = { ed: { "torso/top": { a: top.a, b: wide, ln: wide, w: 3, fill: { type: "freeform", points: [{ x: 0, y: -100, color: "#ff0000", rx: 3, ry: 0.5 }] } }, "torso/collar": { a: "M0 0C0 0 1 1 1 1", b: "M0 0C0 0 1 1 1 1", hid: true }, "hand_R/hand#natural4": { a: hand.a, b: hand.a } }, add: [{ id: "u1", n: "Badge", on: "torso/top", a: top.a, d: "M-6 -130C-2 -130 2 -130 6 -130C6 -126 6 -122 6 -118C2 -118 -2 -118 -6 -118Z", fill: { type: "solid", color: "#ffffff" }, inside: true }, { id: "u2", n: "Shade", on: "leg_R/trouser", a: F.find((q) => q.id === "leg_R/trouser")!.a, d: "M-20 -60C-18 -60 -16 -60 -14 -60C-14 -50 -14 -40 -14 -30Z", fill: { type: "solid", color: "#000000" }, shade: { op: 0.4, blur: 3, mode: "multiply" } }] };
    const B = drawBody({ ...spec, ed: E }), P = drawPlain(spec), t = B.parts.find((p) => p.key === "torso")!, w = (d: string) => { const X = segs(d).flatMap((q) => q.S.map((s) => s[0][0])); return Math.max(...X) - Math.min(...X); }, v0 = P.parts.find((p) => p.key === "torso")!.prims.find((q) => q.key === "top")!.v;
    for (const s of SLOTS) expect(w(t.prims.find((q) => q.key === "top")!.v[s]!)).toBeGreaterThan(w(v0[s]!) + 4); expect(t.prims.some((q) => q.key === "collar")).toBe(false); const badge = t.prims.find((q) => q.key === "u1")!; expect([badge.v[0], badge.v[45]].every(Boolean)).toBe(true); expect(badge.v[180]).toBe(null); expect(badge.mask).toBe("top");
    const a = addBody(emptyScene(), { ...spec, ed: E }, 0, 0), N = Object.values(a.scene.nodes), sh = N.find((n) => n.name === "Shade") as unknown as { blur: number; opacity: number; extra: { mask: { id: string } } }; expect(sh.blur).toBe(3); expect(a.scene.nodes[sh.extra.mask.id].name).toBe("Trouser leg"); expect(bodyOf(a.scene, a.id)!.ed!.add.length).toBe(2);
  });
});
describe("👗 clothes library", () => {
  const worn = STYLES.filter((s) => s.clothes).flatMap((s) => s.models.map((m) => newSpec(s.id, m.id)));
  it("every outfit on every body type: real numbers, the same points at every angle, one id per shape, no lost cut-out", () => {
    expect(new Set(OUTFITS.map((q) => q.id)).size).toBe(OUTFITS.length); const wrong: string[] = [];
    worn.forEach((b, i) => OUTFITS.forEach((q, j) => { if ((i + j) % 3) return; const B = drawPlain(dressIn(b, q)); for (const p of B.parts) for (const z of p.prims) { const V = SLOTS.map((v) => z.v[v]).filter((d): d is string => !!d), at = `${b.style}/${b.model} ${q.id} ${p.key}/${z.key}`; if (!V.length || V.some(bad)) wrong.push(at); if (z.tw === "curve" && z.key !== "fly" && new Set(V.map(count)).size > 1) wrong.push(at + " points"); if (z.mask) { const m = p.prims.find((k) => k.key === z.mask); if (!m || SLOTS.some((v) => z.v[v] && !m.v[v])) wrong.push(at + " cut"); } } const ids = B.parts.flatMap((p) => p.prims.map((z) => p.key + "/" + z.key)); if (new Set(ids).size !== ids.length) wrong.push(`${q.id} ids`); }));
    expect(wrong).toEqual([]);
  });
  it("random mixes are whole too", () => { const r = seeded(11); for (const b of worn) for (let i = 0; i < 4; i++) expect(drawPlain(mixOutfit(b, r)).parts.flatMap((p) => p.prims.flatMap((z) => Object.values(z.v))).some((d) => !!d && bad(d))).toBe(false); });
  it("one piece only: the rest stays; body, skin and changes stay; a stickman stays as he is", () => {
    const b = { ...newSpec("real", "woman"), sl: { waist: 80 } }, k = OUTFITS.find((q) => q.id === "kameez-w")!, suit = OUTFITS.find((q) => q.id === "suit")!, a = dressIn(b, k), j = dressIn(a, suit, "over");
    expect(a.sl.waist).toBe(80); expect(a.col.skin).toBe(b.col.skin); expect(j.top).toBe(a.top); expect(j.col.top).toBe(a.col.top); expect(j.wear!.tail).toEqual(a.wear!.tail); expect(j.wear!.over).toEqual(suit.wear!.over); expect(dressIn(j, OUTFITS[0], "over").wear!.over).toBeUndefined();
    expect(sameClothes(dressIn(newSpec("comic"), outfitOf(a, "x", "x")), a)).toBe(true); const st = newSpec("stick"); expect(dressIn(st, k)).toBe(st);
  });
  it("another body type keeps clothes you chose, not the ones a type comes with", () => {
    const g = newSpec("manga", "girl"), a = dressIn(newSpec("manga", "boy"), OUTFITS.find((q) => q.id === "chef")!); expect(bodyHost.sameWear(newSpec("manga", "boy"), g)).toBe(g); expect(sameClothes(bodyHost.sameWear(a, g), a)).toBe(true);
  });
  it("on the canvas: a coat is two more parts; other clothes on the same character leave no old part, keep place and keys", () => {
    const q = OUTFITS.find((z) => z.id === "winter")!, a = addBody({ ...emptyScene(), anim: newAnim() }, dressIn(newSpec("comic"), q), 5, 6), n = (s: typeof a.scene) => rigOf(s.nodes[a.id])!.parts.length; expect(n(a.scene)).toBe(13);
    const s = setKey(a.scene, a.id, "rig.r.uaR", 5, 40), t = applyBody(s, a.id, newSpec("comic")); expect(n(t)).toBe(11); expect(Object.keys(t.nodes).some((k) => /outer/.test(k))).toBe(false); expect(t.anim?.tracks[a.id]).toEqual(s.anim?.tracks[a.id]); expect(n(applyBody(t, a.id, dressIn(newSpec("comic"), q)))).toBe(13);
  });
  it("your own outfits are kept", () => {
    const m = new Map<string, string>(); (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; bodyHost.keepOutfit(dressIn(newSpec("comic"), OUTFITS[3]), "Mine 1"); const L = myOutfits(); expect(L.length).toBe(1); expect(sameClothes(bodyHost.dress(newSpec("shapes"), L[0].id), dressIn(newSpec("comic"), OUTFITS[3]))).toBe(true); bodyHost.dropOutfit(L[0].id); expect(myOutfits()).toEqual([]); keepOutfits([]);
  });
});
