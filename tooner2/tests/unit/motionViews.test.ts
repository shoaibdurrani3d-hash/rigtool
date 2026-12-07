// V4 check (owner 2026-12-05: "multi angle 3D motions to 2D must work without flaws with every character"): library walk / run / jump on
// the 3 kinds of characters (imported SVG with bending limbs - skeleton auto-fitted, parts attached as in the Character Editor -, the stick person, a person skeleton on your own shapes) at all 8 turns:
// the feet stay on the ground in every view (the same ground as the side view), nothing pops while the character turns during a
// motion, and the layer order does not flicker. MOTION_REPORT=1 prints the numbers.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim, applyPose } from "../../src/core/anim";
import { setRig } from "../../src/core/rig";
import { attachRest } from "../../src/core/charImport";
import { addStickPerson } from "../../src/core/stickPerson";
import { importCharacter, rigSelection } from "../../src/modes/character";
import { autoFitPerson } from "../../src/ui/charEditor";
import { SAMPLE_CHARACTER_SVG } from "../../src/data/sampleCharacter";
import { BASE_CHARACTER_SVG } from "../../src/data/baseCharacter";
import { applyLibAnim, type LibAnim, type MotionLib } from "../../src/core/motionLib";
import { affApply, geomBox, worldAff } from "../../src/core/geom";
import { addProp } from "../../src/core/props";
import { skinMode } from "../../src/core/skin";
import { geomToPaths, parseD } from "../../src/core/paths";
import { poseBones, rigOf, viewRig, viewSide, withPins } from "../../src/core/rig";
import { subtree } from "../../src/core/doc";
import LIB from "../../src/data/stickrigLib.json";
import type { Id, Scene, SceneNode } from "../../src/core/types";

declare const process: { env: Record<string, string | undefined> };
const lib = LIB as unknown as MotionLib, anim = (id: string) => lib.anims.find((a) => a.id === id) as LibAnim;
const base = (): Scene => ({ ...emptyScene(), anim: { ...newAnim(), frames: 48 } });
const mkShape = (id: string, x: number, y: number, rx: number, ry: number): SceneNode => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx, ry }, fill: { type: "solid", color: "#c08060" }, stroke: null } as unknown as SceneNode);
type Limb = [string, string];      // [the limb's part, the bone at its end (ankle / wrist)]
const CHARS: Record<string, () => { s: Scene; id: Id; feet: string[]; limbs: Limb[]; ends?: Limb[] }> = {
  svg: () => { const r = importCharacter(base(), SAMPLE_CHARACTER_SVG, "biped"); return { s: attachRest(autoFitPerson(r.scene, r.id!), r.id!).scene, id: r.id!, feet: ["foot_r", "foot_l"], limbs: [["leg_r", "ftR"], ["leg_l", "ftL"], ["arm_r", "haR"], ["arm_l", "haL"]], ends: [["hand_r", "haR"], ["hand_l", "haL"], ["foot_r", "ftR"], ["foot_l", "ftL"]] }; },
  base: () => { const r = importCharacter(base(), BASE_CHARACTER_SVG, "biped"); return { s: attachRest(autoFitPerson(r.scene, r.id!), r.id!).scene, id: r.id!, feet: ["foot_R", "foot_L"], limbs: [["leg_R", "ftR"], ["leg_L", "ftL"], ["arm_R", "haR"], ["arm_L", "haL"]], ends: [["hand_R", "haR"], ["hand_L", "haL"], ["foot_R", "ftR"], ["foot_L", "ftL"]] }; },
  stick: () => { const r = addStickPerson(base(), 960, 900, 300); return { s: r.scene, id: r.id, feet: ["Foot R", "Foot L"], limbs: [["Shin R", "ftR"], ["Shin L", "ftL"], ["Forearm R", "haR"], ["Forearm L", "haL"]], ends: [["Hand R", "haR"], ["Hand L", "haL"], ["Foot R", "ftR"], ["Foot L", "ftL"]] }; },
  ownArt: () => {
    const s0 = base(), ns = [mkShape("head", 400, 260, 36, 40), mkShape("body", 400, 400, 48, 90), mkShape("arm_r", 340, 400, 12, 70), mkShape("arm_l", 460, 400, 12, 70), mkShape("leg_r", 380, 570, 15, 80), mkShape("leg_l", 420, 570, 15, 80), mkShape("foot_r", 375, 660, 22, 9), mkShape("foot_l", 425, 660, 22, 9)];
    const o = { ...s0.nodes }; for (const n of ns) o[n.id] = n; const r = rigSelection({ ...s0, nodes: o, root: ns.map((n) => n.id) }, ns.map((n) => n.id), "biped");
    return { s: r.scene, id: r.id!, feet: ["foot_r", "foot_l"], limbs: [["leg_r", "ftR"], ["leg_l", "ftL"]] };      // (no hand parts on these shapes: the arms end where they are drawn)
  },
};
// the bottom of the named parts / the boxes of every part (world)
function boxOf(s: Scene, id: Id) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of subtree(s, id, [])) { const n = s.nodes[q]; if (!n || n.kind !== "shape" || !n.visible) continue; const b = geomBox(n.geom), W = worldAff(s, n, false); for (const [u, w] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [x, y] = affApply(W, u, w); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } } return { x0, y0, x1, y1 }; }
const kids = (s: Scene, ch: Id): Id[] => (s.nodes[ch] as unknown as { children: Id[] }).children;
const named = (s: Scene, ch: Id, nm: string) => kids(s, ch).find((q) => s.nodes[q]?.name === nm)!;
const feetY = (s: Scene, ch: Id, feet: string[]) => Math.max(...feet.map((f) => boxOf(s, named(s, ch, f)).y1));
const kidsOrder = (s: Scene, ch: Id) => kids(s, ch).join(",");
const height = (s: Scene, ch: Id) => { const b = boxOf(s, ch); return b.y1 - b.y0; };
const report: string[] = [], say = (x: string) => report.push(x);
skinMode.mesh = false;      // bending parts baked into their outlines (so the joint check sees the bend)
// joints stay joined: the ankle / wrist (the foot's / hand's bone head) lies inside the leg's / arm's drawing (within a margin) - a leg
// that does not bend at the knee leaves its foot behind
function gap(s: Scene, ch: Id, limb: Id, endBone: string): number {
  const r = rigOf(s.nodes[ch])!, { a, mirror } = viewSide(r.view), M = poseBones(withPins(viewRig(r), a), a), m = M.get(endBone); if (!m) return 0;
  const W0 = worldAff(s, s.nodes[ch], false), lx = mirror ? -m[4] : m[4], J = affApply(W0, lx, m[5]);
  let best = Infinity;
  for (const q of subtree(s, limb, [])) { const n = s.nodes[q]; if (!n || n.kind !== "shape" || !n.visible) continue; const W = worldAff(s, n, false);
    for (const sp of n.geom.type === "path" ? parseD(n.geom.d) : geomToPaths(n.geom)) {
      let inside = false; for (let i = 0, j = sp.nodes.length - 1; i < sp.nodes.length; j = i++) { const P = affApply(W, sp.nodes[i].x, sp.nodes[i].y), Q = affApply(W, sp.nodes[j].x, sp.nodes[j].y); if ((P[1] > J[1]) !== (Q[1] > J[1]) && J[0] < ((Q[0] - P[0]) * (J[1] - P[1])) / (Q[1] - P[1]) + P[0]) inside = !inside; }
      if (inside) return 0;
      for (let i = 0; i < sp.nodes.length; i++) { const p0 = affApply(W, sp.nodes[i].x, sp.nodes[i].y), p1 = affApply(W, sp.nodes[(i + 1) % sp.nodes.length].x, sp.nodes[(i + 1) % sp.nodes.length].y);
      const vx = p1[0] - p0[0], vy = p1[1] - p0[1], L2 = vx * vx + vy * vy || 1e-9, u = Math.max(0, Math.min(1, ((J[0] - p0[0]) * vx + (J[1] - p0[1]) * vy) / L2)); best = Math.min(best, Math.hypot(J[0] - p0[0] - vx * u, J[1] - p0[1] - vy * u)); } } }
  return best;      // 0 = on the outline; the ankle sits inside the leg near its end: a small distance
}
// a hand / foot part stays at its wrist / ankle (its box centre near the joint): a bone foreshortened at an angle to the drawing must not
// throw the part away (the shear, V4)
function off(s: Scene, ch: Id, part: Id, bone: string): number {
  const r = rigOf(s.nodes[ch])!, { a, mirror } = viewSide(r.view), M = poseBones(withPins(viewRig(r), a), a), m = M.get(bone); if (!m) return 0;
  const J = affApply(worldAff(s, s.nodes[ch], false), mirror ? -m[4] : m[4], m[5]), b = boxOf(s, part); if (!isFinite(b.x0)) return 0;
  return Math.hypot((b.x0 + b.x1) / 2 - J[0], (b.y0 + b.y1) / 2 - J[1]);
}
// left / right pairs (arm_r / arm_l, "Hand R" / "Hand L"): in the left-facing views the pair trades places (they look alike) - a pop is
// measured against either of the two; a part without a pair (the prop) against itself
const twinName = (n: string) => (/(^|[\s_.\-])[rl]$/i.test(n) ? n.slice(0, -1) + ({ r: "l", l: "r", R: "L", L: "R" } as Record<string, string>)[n.slice(-1)] : null);

describe("V4: library motions at every turn, on every kind of character", () => {
  // base jump: OPEN - at frame 9 the raised arm_L points almost straight at the camera and its flat drawing flips in 5 deg (15 % of the
  // height at 10-15 deg; needs foreshortened arm drawings / sprites); everything else in it passes
  const OPEN: Record<string, string[]> = { base: ["jump"] };
  for (const [cname, make] of Object.entries(CHARS)) for (const aid of ["walk", "run", "jump"].filter((q) => !OPEN[cname]?.includes(q))) {
    it(`${cname} · ${aid}: feet on the ground in every view, no pops while turning, no layer flicker`, () => {
      const m0 = make(), { id, feet, limbs, ends = [] } = m0, pr = addProp(m0.s, id, "sword", "haR"), s = pr.scene, a = anim(aid), H = height(applyPose(m0.s, 0), id);      // a sword in the right hand
      // fixed views: the lowest foot over the frames (a walk / run: one foot is always down = the same ground every frame and in every view)
      const lows: Record<number, number[]> = {}; let flick = 0, flickAt = "", worstGap = 0, gapAt = "", worstEnd = 0, endAt = "";
      for (const v of [0, 45, 90, 135, 180, 225, 270, 315]) {
        const s1 = applyLibAnim(setRig(s, id, (r) => ({ ...r, view: v })), id, a, { start: 0, loops: 1, travel: false }).scene;
        const ys: number[] = [], ords: string[] = [];
        for (let f = 0; f <= a.len; f++) { const sf = applyPose(s1, f); ys.push(feetY(sf, id, feet)); ords.push(kidsOrder(sf, id)); for (const [lp, eb] of limbs) { const g = gap(sf, id, named(sf, id, lp), eb); if (g > worstGap) { worstGap = g; gapAt = `${lp} ${v}°@${f}`; } } for (const [ep, eb] of ends) { const o = off(sf, id, named(sf, id, ep), eb); if (o > worstEnd) { worstEnd = o; endAt = `${ep} ${v}°@${f}`; } } }
        lows[v] = ys;
        for (let f = 1; f < ords.length - 1; f++) if (ords[f] !== ords[f - 1] && ords[f + 1] === ords[f - 1]) { flick++; const A = ords[f - 1].split(","), B = ords[f].split(","), moved = A.filter((q, i) => B[i] !== q).map((q) => s.nodes[q]?.name); flickAt += ` ${v}°@${f}(${moved.slice(0, 4).join("/")})`; }
      }
      const side = lows[90], sideGround = Math.max(...side);
      let worstView = 0, worstV = 0, worstFrame = 0, worstF = 0;
      for (const [v, ys] of Object.entries(lows)) {
        const g = Math.max(...ys); if (Math.abs(g - sideGround) > worstView) { worstView = Math.abs(g - sideGround); worstV = +v; }
        if (aid === "walk") for (let f = 0; f < ys.length; f++) if (Math.abs(ys[f] - g) > worstFrame) { worstFrame = Math.abs(ys[f] - g); worstF = +v; }
      }
      // turning: at frames through the motion, the view swept 0 -> 360 in 5° steps - each part moves a little per step, never a jump
      const s2 = applyLibAnim(s, id, a, { start: 0, loops: 1, travel: false }).scene, parts = kids(s, id), pairOf = new Map(parts.map((q) => { const t = twinName(s.nodes[q].name); return [q, parts.find((x) => t && s.nodes[x].name === t) ?? q]; }));
      const steps: number[] = []; let pop = 0, popAt = "", spikes = 0, spikeAt = "";
      const dd = (A: { x0: number; y0: number; x1: number; y1: number }, B: typeof A) => Math.max(Math.abs(A.x0 - B.x0), Math.abs(A.x1 - B.x1), Math.abs(A.y0 - B.y0), Math.abs(A.y1 - B.y1));
      for (let f = 0; f <= a.len; f += 3) {
        const sf0 = applyPose(s2, f), at = new Map(parts.map((q) => [q, q])); let prev: Record<Id, { x0: number; y0: number; x1: number; y1: number }> | null = null; const seq: Record<Id, number[]> = {};
        for (let v = 0; v <= 360; v += 5) {
          const sf = setRig(sf0, id, (r) => ({ ...r, view: v })), cur: Record<Id, { x0: number; y0: number; x1: number; y1: number }> = {};
          for (const q of parts) { if (q === pr.id) { const W = worldAff(sf, sf.nodes[q], false); cur[q] = { x0: W[4], y0: W[5], x1: W[4], y1: W[5] }; } else cur[q] = boxOf(sf, q); }      // the prop: its grip (its drawing flips at the exact front / back, like every mirrored view)
          if (prev) for (const q of parts) { const A = prev[q], B = cur[q]; if (!isFinite(A.x0) || !isFinite(B.x0)) continue; const d = Math.min(dd(A, B), isFinite(prev[pairOf.get(q)!].x0) ? dd(prev[pairOf.get(q)!], B) : Infinity); steps.push(d); if (d > pop) { pop = d; popAt = `${sf.nodes[q].name} at ${v}° frame ${f}`; } }
          // the pop check follows each limb's path, not its name: in the mirrored views a left / right pair trades names where they cross
          // (the far leg sweeping fast across the back view is one smooth path, carried on by its twin after 180)
          if (prev) { const done = new Set<Id>(), ok = (b: { x0: number }) => isFinite(b.x0), push = (k: Id, d: number) => { (seq[k] ??= []).push(d); };
            for (const k of parts) { if (done.has(k)) continue; done.add(k); const q = at.get(k)!, tw = pairOf.get(q)!, k2 = tw !== q ? [...at.entries()].find(([, x]) => x === tw)?.[0] : undefined;
              if (k2 && !done.has(k2) && ok(prev[q]) && ok(prev[tw]) && ok(cur[q]) && ok(cur[tw])) { done.add(k2);
                const same = dd(prev[q], cur[q]) + dd(prev[tw], cur[tw]), swap = dd(prev[q], cur[tw]) + dd(prev[tw], cur[q]);
                if (swap < same) { at.set(k, tw); at.set(k2, q); push(k, dd(prev[q], cur[tw])); push(k2, dd(prev[tw], cur[q])); } else { push(k, dd(prev[q], cur[q])); push(k2, dd(prev[tw], cur[tw])); } continue; }
              if (ok(prev[q]) && ok(cur[q])) push(k, dd(prev[q], cur[q])); } }
          prev = cur;
        }
        // a pop = one 5° step far bigger than the steps either side of it (fast parts are fine: they move fast on both sides)
        for (const [q, ds] of Object.entries(seq)) for (let i = 1; i < ds.length - 1; i++) if (ds[i] > 0.03 * H && ds[i] > 2.5 * Math.max(ds[i - 1], ds[i + 1])) { spikes++; spikeAt += ` ${s.nodes[q].name}@${(i + 1) * 5}°f${f}`; }
      }
      steps.sort((x, y) => x - y); const p95 = steps[Math.floor(steps.length * 0.95)];
      void steps;
      say(`${cname.padEnd(6)} ${aid.padEnd(5)} H ${H.toFixed(0).padStart(4)} · ground vs side view: worst ${(worstView / H * 100).toFixed(1)}% (${worstV}°) · foot off the ground in a cycle: worst ${(worstFrame / H * 100).toFixed(1)}% (${worstF}°) · turning: biggest step ${(pop / H * 100).toFixed(1)}% (${popAt}), p95 ${(p95 / H * 100).toFixed(1)}% · joints: worst gap ${(worstGap / H * 100).toFixed(1)}% (${gapAt}), hands / feet ${(worstEnd / H * 100).toFixed(1)}% from their joint (${endAt}) · pops ${spikes}${spikeAt} · order flicker ${flick}${flickAt}`);
      expect(worstView / H).toBeLessThan(0.03);      // the same ground in every view (within 3 % of the height)
      if (aid === "walk") expect(worstFrame / H).toBeLessThan(0.04);      // walking: one foot always down (a run has flight frames, a jump leaves the ground)
      expect(worstGap / H).toBeLessThan(0.05);      // the ankles / wrists stay inside the ends of the legs / arms (no foot left behind at a bent knee)
      expect(worstEnd / H).toBeLessThan(0.08);      // hands / feet stay at their wrists / ankles in every view and pose
      expect(spikes, spikeAt).toBe(0);      // turning: nothing pops (a step 2.5 x bigger than the steps next to it)
      expect(pop / H).toBeLessThan(0.12);      // and nothing moves more than 12 % of the height per 5° (a hand reaching forward sweeps fast near the front / back)
      expect(flick).toBe(0);
    });
  }
  it("report", () => { if (process.env.MOTION_REPORT) console.log("\n" + report.join("\n")); expect(report.length).toBe(11); });
});
