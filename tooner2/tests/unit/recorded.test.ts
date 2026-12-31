// ● Recorded motions (owner 2026-12-30: real motion instead of a few typed poses): flat feet that stay put, loops that meet, one of each opens on a character
import { describe, expect, it } from "vitest";
import { unpackRecorded } from "../../src/core/recorded";
import { jointOf } from "../../src/core/partOps";
import { contactsOf, ends, M3_DEFAULT, steadyClip, type BvhClip } from "../../src/core/motion3d";
import { bakeMClip, settleClips } from "../../src/core/motionClipOps";
import { mclipsOf, mend, putMClips } from "../../src/core/motionClips";
import { applyPose, newAnim } from "../../src/core/anim";
import { affApply, affOf } from "../../src/core/geom";
import { emptyScene } from "../../src/core/doc";
import { rigOf, viewSide } from "../../src/core/rig";
import { addBody } from "../../src/core/bodyMaker/scene";
import { newSpec } from "../../src/core/bodyMaker/styles";
import { putFace } from "../../src/core/composer";
import { faceOfSpec, faceSpec } from "../../src/core/faceCreator/host";
import RAW from "../../src/data/recorded.json";
const R = unpackRecorded(RAW as never), clip = (id: string) => R.find((c) => c.id === "rec_" + id)!;
const on = (c: BvhClip, proj: number, loop = 1) => { const b = addBody({ ...emptyScene(), anim: newAnim() }, newSpec("comic"), 960, 900), m = bakeMClip(b.scene, b.id, { kind: "bvh", clip: c }, { kind: "bvh", id: c.id, name: c.name }, { ...M3_DEFAULT, proj, loops: 1, blend: 0, start: 0 }, 0, c.name)!; m.loop = loop; return { s: settleClips(putMClips(b.scene, [...mclipsOf(b.scene), m]), b.id), id: b.id }; };
const foot = (q: ReturnType<typeof on>, f: number, S: "R" | "L") => { const s = applyPose(q.s, f), n = s.nodes[q.id], e = ends(rigOf(n)!, ["ft" + S, "sh" + S]).view, W = affOf(n.t); return { toe: affApply(W, ...e["ft" + S]), ank: affApply(W, ...e["sh" + S]) }; };
describe("recorded motions", () => {
  it("the library: 70 or more, every joint there, loops end as they begin", () => {
    expect(R.length).toBeGreaterThan(70); expect(new Set(R.map((c) => c.id)).size).toBe(R.length);
    for (const c of R) { expect(c.j.hips.length, c.name).toBe(c.n * 3); expect(c.j.tR2.length).toBe(c.n * 3); if (!c.loop) continue; const at = (k: string, f: number) => [0, 1, 2].map((i) => c.j[k][f * 3 + i] - c.j.hips[f * 3 + i]); for (const k of ["wR", "aL", "head"]) { const a = at(k, 0), b = at(k, c.n - 1); expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), c.name + " " + k).toBeLessThan(1.5); } }
  });
  it("standing feet lie flat on the ground and do not slide; also from one pass of a walk to the next", () => {
    const c = clip("Neutral_FW"), q = on(c, 60, 3), C = contactsOf(c), L = c.n - 1, g = 900; let worst = 0, n = 0, tilt = 0;
    for (let f = 1; f < 3 * L; f++) for (const S of ["R", "L"] as const) { if (!C[S][f % L] || !C[S][(f - 1) % L]) continue; const a = foot(q, f - 1, S), b = foot(q, f, S); worst = Math.max(worst, Math.abs(b.toe[0] - a.toe[0])); expect(Math.max(b.toe[1], b.ank[1])).toBeLessThan(g + 3); tilt += Math.abs(b.toe[1] - b.ank[1] - 0); n++; }
    expect(n).toBeGreaterThan(40); expect(worst).toBeLessThan(3.2); expect(tilt / n).toBeLessThan(9); expect(mend(mclipsOf(q.s, q.id)[0])).toBe(3 * L);
  });
  it("legs reach the ground without crouching: a person who just stands has straight legs", () => {
    const q = on(clip("Neutral_ID"), 45), r = rigOf(applyPose(q.s, 20).nodes[q.id])!; expect(Math.abs(r.fw?.shR ?? 0) + Math.abs(r.fw?.shL ?? 0)).toBeLessThan(45);
  });
  it("hands follow the motion (a boxer has fists) and the motion after a turn is seen from the angle you gave it", () => {
    const b = on(clip("144_20"), 60), keys = Object.keys(mclipsOf(b.s, b.id)[0].keys).filter((k) => k.startsWith("rig.p.")); expect(keys.length).toBe(2);
    const end = mend(mclipsOf(b.s, b.id)[0]), w = clip("Neutral_FW"), m = bakeMClip(b.s, b.id, { kind: "bvh", clip: w }, { kind: "bvh", id: w.id, name: w.name }, { ...M3_DEFAULT, proj: 60, loops: 1, blend: 4, start: end }, end, "w")!, s = settleClips(putMClips(b.s, [...mclipsOf(b.s), m]), b.id);
    expect(Math.abs((((rigOf(applyPose(s, end + 12).nodes[b.id])!.view - 60) % 360) + 540) % 360 - 180)).toBeLessThan(25);
  });
  it("Turn & Walk around: the body goes all the way round, nearer is bigger, and with 'Head looks round' the head leads (its own turn is keyed)", () => {
    const list = R.filter((c) => c.cat === "Turn & Walk around"); expect(list.length).toBeGreaterThan(14); for (const c of R) expect(c.look?.length, c.name).toBe(c.n);
    const c = clip("105_62"), b = addBody({ ...emptyScene(), anim: newAnim() }, newSpec("comic"), 960, 900), m = bakeMClip(b.scene, b.id, { kind: "bvh", clip: c }, { kind: "bvh", id: c.id, name: c.name }, { ...M3_DEFAULT, head: 1, proj: 0, loops: 1, zOn: true, zAmount: 500 }, 0, "t")!, s = settleClips(putMClips(b.scene, [m]), b.id), V: number[] = [], Z: number[] = [], H: number[] = [];
    for (let f = 0; f < c.n; f += 6) { const n = applyPose(s, f).nodes[b.id], r = rigOf(n)!; V.push(r.view); Z.push(Math.abs(n.t.sx)); H.push(Object.values(r.vo ?? {})[0] ?? 0); }
    expect(Math.max(...V) - Math.min(...V)).toBeGreaterThan(200); expect(Math.max(...Z) / Math.min(...Z)).toBeGreaterThan(1.5); expect(Math.max(...H) - Math.min(...H)).toBeGreaterThan(30);
  });
  it("the head's drawing never flickers: it is there in every frame, and a change of drawing lasts", () => {
    for (const [i, face] of [["69_16", 45], ["75_09", 0], ["56_01", 0]] as const) { const c = clip(i), b = addBody({ ...emptyScene(), anim: newAnim() }, newSpec("comic"), 960, 900), h = putFace(b.scene, b.id, faceOfSpec(faceSpec(null, "cartoon"))), m = bakeMClip(h, b.id, { kind: "bvh", clip: c }, { kind: "bvh", id: c.id, name: c.name }, { ...M3_DEFAULT, proj: face, loops: 1 }, 0, "t")!, s = settleClips(putMClips(h, [m]), b.id), D: string[] = [];
      for (let f = 0; f < c.n; f++) { const q = applyPose(s, f), k = (q.nodes[b.id] as { children: string[] }).children.filter((x) => /^head/.test(q.nodes[x].name) && q.nodes[x].visible).map((x) => q.nodes[x].name); expect(k.length, `${i} frame ${f}`).toBeGreaterThan(0); const r = rigOf(q.nodes[b.id])!, v = ((r.view + (Object.values(r.vo ?? {})[0] ?? 0)) % 360 + 540) % 360 - 180; D.push(k.at(-1)! + (/side|34/.test(k.at(-1)!) ? (v < 0 ? " left" : " right") : "")); }
      for (let a = 0; a < D.length; ) { let e = a; while (e < D.length && D[e] === D[a]) e++; if (a > 0 && e < D.length && D[a - 1] === D[e]) expect(e - a, `${i} frame ${a} ${D[a]}`).toBeGreaterThan(8); a = e; } }
  });
  // owner 2026-12-31: "why is there vibration in characters", "the shot where the character is turning his legs are not right"
  const joint = (q: ReturnType<typeof on>, f: number, bone: string) => { const s = applyPose(q.s, f), r = rigOf(s.nodes[q.id])!, p = r.parts.find((z) => z.bone === bone)!; return jointOf(s, p.node)!; };
  it("no trembling: a person who hardly moves is drawn still, hips do not swap in a frame", () => {
    const q = on(clip("69_16"), 0), turns = (b: string) => { let n = 0, d0 = 0, a0: number | null = null; for (let f = 0; f < 90; f++) { const j = joint(q, f, b), a = (Math.atan2(j.dy, j.dx) * 180) / Math.PI; if (a0 !== null) { const d = ((a - a0 + 540) % 360) - 180; if (Math.abs(d) > 0.35 && Math.abs(d0) > 0.35 && d * d0 < 0) n++; d0 = d; } a0 = a; } return n; };
    expect(turns("ftR")).toBeLessThan(6); expect(turns("ftL")).toBeLessThan(6); expect(turns("haR")).toBeLessThan(3);
    const w = on(clip("Neutral_FW"), 45), X = Array.from({ length: 32 }, (_, f) => joint(w, f, "thR").x); for (let f = 1; f < 31; f++) expect(Math.abs(X[f + 1] - 2 * X[f] + X[f - 1]), `hip at ${f}`).toBeLessThan(3.5);
  });
  it("turning on the spot: the feet stay under their own hips, never on one point", () => {
    const q = on(clip("69_16"), 0); for (const f of [74, 80, 86, 92, 98]) { const a = joint(q, f, "ftR"), b = joint(q, f, "ftL"), h = joint(q, f, "hips"); expect(Math.abs(a.x - b.x), `feet at ${f}`).toBeGreaterThan(10); expect(Math.abs((a.x + b.x) / 2 - h.x), `under the hips at ${f}`).toBeLessThan(16); }
  });
  it("a walk seen from the front or the back: the feet keep their own side, no jump at the loop, no mirrored frame", () => {
    for (const view of [0, 180]) { const q = on(clip("Neutral_FW"), view), n = mend(mclipsOf(q.s, q.id)[0]), X = (b: string) => Array.from({ length: n + 1 }, (_, f) => joint(q, f, b).x - joint(q, f, "hips").x), R = X("ftR"), L = X("ftL"), sg = Math.sign(R[0] - L[0]);
      for (let f = 0; f <= n; f++) expect((R[f] - L[f]) * sg, `${view} at ${f}`).toBeGreaterThan(8); for (const P of [R, L]) { for (let f = 1; f <= n; f++) expect(Math.abs(P[f] - P[f - 1])).toBeLessThan(3); expect(Math.abs(P[n] - P[0])).toBeLessThan(2); }
      const side = new Set(Array.from({ length: n + 1 }, (_, f) => viewSide(rigOf(applyPose(q.s, f).nodes[q.id])!.view).mirror)); expect(side.size).toBe(1); }
  });
  it("Cartoon motions (KayKit): enough of them, a walk goes forward on feet that do not slide, a jump stays in reach, standing arms hang down", () => {
    const K = R.filter((c) => c.id.startsWith("rec_k_")), k = (id: string) => K.find((c) => c.id === "rec_k_" + id)!; expect(K.length).toBeGreaterThan(65); const J = (c: BvhClip, b: string, f: number) => c.j[b].slice(f * 3, f * 3 + 3);
    const w = k("Walking_A"); expect(J(w, "hips", w.n - 1)[2] - J(w, "hips", 0)[2]).toBeGreaterThan(80); expect(contactsOf(w).R.filter(Boolean).length).toBeGreaterThan(6);
    for (const id of ["Jump_Full_Long", "Skeletons_Taunt"]) { const c = k(id), y = Array.from({ length: c.n }, (_, f) => J(c, "hips", f)[1]); expect(Math.max(...y) - y[0], id).toBeLessThan(110); }
    const s = k("Idle_A"), a = J(s, "sL", 5), e = J(s, "eL", 5); expect(Math.atan2(Math.hypot(e[0] - a[0], e[2] - a[2]), a[1] - e[1]) * 57.3).toBeLessThan(35);
  });
  it("smoothing keeps a punch's reach and a loop's ends", () => { const c = clip("144_20"), d = steadyClip(c), far = (q: BvhClip) => Math.max(...Array.from({ length: q.n }, (_, f) => Math.hypot(...[0, 1, 2].map((i) => q.j.wR[f * 3 + i] - q.j.sR[f * 3 + i])))); expect(far(d) / far(c)).toBeGreaterThan(0.96); const w = steadyClip(clip("Neutral_FW")), g = (f: number) => [0, 1, 2].map((i) => w.j.aL[f * 3 + i] - w.j.hips[f * 3 + i]), a = g(0), b = g(w.n - 1); expect(Math.hypot(...a.map((v, i) => v - b[i]))).toBeLessThan(2.5); expect(steadyClip(d)).toBe(d); });
});
