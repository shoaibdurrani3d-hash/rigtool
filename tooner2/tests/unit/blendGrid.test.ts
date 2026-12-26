// Phase 0.6 step 1 / 7: the BLEND GRID - every blend setting on the one Motion layer x Max, Mia, Stick person. A base clip (2D library
// Walk, or a 3D Walk clip) and a second clip B over it; checked at every frame:
//   leak  - a part outside B's mask is the base exactly; before B / after its fade out everything is the base exactly
//   value - while B is fully on, its parts are what the setting says (Replace = B, Add = base + B's change, weight = halfway...)
//   pop   - no frame jumps more than the two motions themselves move plus the fade's own share (|B - base| / fade)
//   seam  - a looping clip has no jump where a pass ends
//   keep  - the clips survive undo / redo and save / open unchanged
// Report: BLEND_OUT=<file.json> writes every cell; BLEND_STRICT=1 fails on any red cell.
import { describe, expect, it } from "vitest";
import "../../src/core/rig";
import { useApp } from "../../src/ui/store";
import { newDoc } from "../../src/core/doc";
import { addBaseChar, loadBaseChar } from "../../src/modes/baseChars";
import { addStickPerson } from "../../src/core/stickPerson";
import { applyPose, getProp } from "../../src/core/anim";
import { poseBones, rigOf, setRig, viewSide } from "../../src/core/rig";
import { clipWeight, mclipsOf, maskKey, mend, mfadeOut, putMClips, type MClip } from "../../src/core/motionClips";
import { libAnimClip, libPoseClip, partBones, presetMask, remakeLibClip } from "../../src/core/libClips";
import { bakeMClip } from "../../src/core/motionClipOps";
import { M3_DEFAULT } from "../../src/core/motion3d";
import { toLib3D } from "../../src/core/lib3d";
import { fromJSON, toJSON } from "../../src/core/serialize";
import { newHistory } from "../../src/core/history";
import type { Id, Scene } from "../../src/core/types";
import LIB from "../../src/data/stickrigLib.json";

const L = LIB as unknown as { anims: { n: string; id: string; loop?: boolean }[]; poses: { n: string; id: string }[] };
const A = (n: string) => L.anims.find((a) => a.n === n)! as never;
const S = () => useApp.getState();
const wrap = (d: number) => ((d % 360) + 540) % 360 - 180;
const ANG = /^rig\.(r|f|view)\b/;
const diff = (p: string, a: number, b: number) => (ANG.test(p) ? wrap(b - a) : b - a);

async function makeChar(which: "max" | "mia" | "stick"): Promise<{ s: Scene; id: Id }> {
  const s0 = newDoc().scene, r = which === "stick" ? addStickPerson(s0, 960, 900) : addBaseChar(s0, await loadBaseChar(which), 960, 900);
  return { s: setRig(r.scene, r.id, (q) => ({ ...q, view: 45 })), id: r.id };
}
const valsAt = (s: Scene, id: Id, f: number, props: string[]) => { const n = applyPose(s, f).nodes[id]; const o: Record<string, number> = {}; for (const p of props) o[p] = p === "t.x" ? n.t.x : Number(getProp(n, p) ?? 0); return o; };

type Cell = { name: string; make: (s: Scene, id: Id, base: MClip) => MClip | null; base3d?: boolean; ik?: boolean; expect?: (p: string, a: number, b: number, bref: number) => number; seam?: boolean };
const CELLS: Cell[] = [
  { name: "replace, whole body, fade 8 / 8", make: (s, id) => { const c = libAnimClip(s, id, A("Wave"), { loops: 1 }, 12); return c && { ...c, blendIn: 8, fadeOut: 8 }; } },
  { name: "mask R arm, fade 8 / 8", make: (s, id) => { const c = libAnimClip(s, id, A("Wave"), { loops: 1 }, 12), r = rigOf(s.nodes[id])!; return c && { ...c, mask: presetMask(r, "armR"), blendIn: 8, fadeOut: 8 }; } },
  { name: "mask Upper", make: (s, id) => { const c = libAnimClip(s, id, A("Wave"), { loops: 1 }, 12), r = rigOf(s.nodes[id])!; return c && { ...c, mask: presetMask(r, "upper"), blendIn: 6, fadeOut: 6 }; } },
  { name: "mask Legs (pose Sit, hold 30)", make: (s, id) => { const p = L.poses.find((q) => /sit/i.test(q.n)) ?? L.poses[0], c = libPoseClip(s, id, p as never, { hold: 30 }, 12), r = rigOf(s.nodes[id])!; return c && { ...c, mask: presetMask(r, "legs"), blendIn: 6, fadeOut: 6 }; } },
  { name: "Add on top (R arm)", make: (s, id) => { const c = libAnimClip(s, id, A("Wave"), { loops: 1 }, 12), r = rigOf(s.nodes[id])!; return c && { ...c, mask: presetMask(r, "armR"), mode: "add", blendIn: 6, fadeOut: 6 }; }, expect: (p, a, b, bref) => a + (b - bref) },
  { name: "weight 50 % (R arm)", make: (s, id) => { const c = libAnimClip(s, id, A("Wave"), { loops: 1 }, 12), r = rigOf(s.nodes[id])!; return c && { ...c, mask: presetMask(r, "armR"), weight: 0.5, blendIn: 6, fadeOut: 6 }; }, expect: (p, a, b) => a + diff(p, a, b) * 0.5 },
  { name: "weight keys 0 -> 1 -> 0 (R arm)", make: (s, id) => { const c = libAnimClip(s, id, A("Wave"), { loops: 1 }, 12), r = rigOf(s.nodes[id])!; if (!c) return null; const d = mend(c) - c.at; return { ...c, mask: presetMask(r, "armR"), wk: [{ f: 0, v: 0, i: "linear", o: "linear" }, { f: Math.round(d / 2), v: 1, i: "linear", o: "linear" }, { f: d - 1, v: 0, i: "linear", o: "linear" }] }; }, expect: undefined },
  { name: "Reverse (R arm)", make: (s, id) => { const c = libAnimClip(s, id, A("Wave"), { loops: 1 }, 12), r = rigOf(s.nodes[id])!; return c && { ...c, mask: presetMask(r, "armR"), rev: 1, blendIn: 6, fadeOut: 6 }; } },
  { name: "per-part delay: hand +3", make: (s, id) => { const c = libAnimClip(s, id, A("Wave"), { loops: 1 }, 12), r = rigOf(s.nodes[id])!; if (!c) return null; const hand = r.parts.find((p) => /hand.?r/i.test(s.nodes[p.node]?.name ?? "")); const mo: Record<string, number> = {}; if (hand) for (const b of [...partBones(r, hand.node), "@" + hand.node]) mo[b] = 3; return { ...c, mask: presetMask(r, "armR"), moff: mo, blendIn: 6, fadeOut: 6 }; } },
  { name: "speed 50 %, 2 loops (seams)", make: (s, id) => { const c = libAnimClip(s, id, A("Wave"), { loops: 2, speed: 0.5 }, 12), r = rigOf(s.nodes[id])!; return c && { ...c, mask: presetMask(r, "upper"), blendIn: 6, fadeOut: 6 }; }, seam: true },
  { name: "Mirror (made again mirrored)", make: (s, id) => { const c = libAnimClip(s, id, A("Wave"), { loops: 1 }, 12); if (!c) return null; const m = remakeLibClip(s, c, A("Wave"), { mirror: true }); return m && { ...m, blendIn: 6, fadeOut: 6 }; } },
  { name: "No travel (base walk travels)", make: (s, id, base) => ({ ...base, id: base.id + "nt", at: base.at, noTravel: 1, blendIn: undefined }) },
  { name: "2D wave on a 3D walk (R arm)", base3d: true, make: (s, id) => { const c = libAnimClip(s, id, A("Wave"), { loops: 1 }, 12), r = rigOf(s.nodes[id])!; return c && { ...c, mask: presetMask(r, "armR"), blendIn: 8, fadeOut: 8 }; } },
  { name: "IK hands / feet blend (R arm)", make: (s, id) => { const c = libAnimClip(s, id, A("Wave"), { loops: 1 }, 12), r = rigOf(s.nodes[id])!; return c && { ...c, mask: presetMask(r, "armR"), rb: "ik", blendIn: 10, fadeOut: 10 }; }, ik: true },
  { name: "Arc turn blend vs angle (whole body)", make: (s, id) => { const c = libAnimClip(s, id, A("Wave"), { loops: 1 }, 12); return c && { ...c, rb: "arc", blendIn: 10, fadeOut: 10 }; } },
];

const results: { char: string; cell: string; ok: boolean; why: string }[] = [];
describe("Phase 0.6 blend grid", () => {
  for (const ch of ["max", "mia", "stick"] as const) it(`blend grid on ${ch}`, async () => {
    for (const cell of CELLS) {
      await new Promise((r) => setTimeout(r, 0));      // a breath between the cases: a slow machine works more than a minute here, and the runner gives up on a test that never answers
      const bad: string[] = [];
      try {
        const { s, id } = await makeChar(ch);
        let base: MClip | null;
        if (cell.base3d) { const lib3 = toLib3D(LIB as never) as unknown as { anims: { n: string }[] }, a = lib3.anims.find((x) => x.n === "Walk"); base = a ? bakeMClip(s, id, { kind: "lib", anim: a as never }, { kind: "lib", id: "walk3d", d3: true }, { ...M3_DEFAULT, loops: 3, blend: 0 }, 0, "3D Walk") : null; if (base) base = { ...base, ex: 1, blendIn: undefined }; }
        else { const w = libAnimClip(s, id, A("Walk"), { loops: 5, travel: true }, 0); base = w && { ...w, blendIn: undefined }; }
        if (!base) { results.push({ char: ch, cell: cell.name, ok: false, why: "no base clip" }); continue; }
        const sBase = putMClips(s, [base]), B = cell.make(sBase, id, base);
        if (!B) { results.push({ char: ch, cell: cell.name, ok: false, why: "no clip B" }); continue; }
        const both = cell.name.startsWith("No travel") ? putMClips(s, [B]) : putMClips(s, [base, B]);
        const Bsolo = putMClips(s, [{ ...B, mask: undefined, mode: undefined, weight: undefined, wk: undefined, moff: undefined, blendIn: undefined, fadeOut: undefined }]);
        const props = [...new Set([...Object.keys(base.keys), ...Object.keys(B.keys)])].filter((p) => p.startsWith("rig.") || p === "t.x");
        const inMask = (p: string) => !B.mask || (B.mask[maskKey(p)] ?? 0) > 0;
        const off = (p: string) => B.moff?.[maskKey(p)] ?? 0;
        const fi = B.blendIn ?? 0, fo = mfadeOut(B), E = mend(B), maxOff = Math.max(0, ...Object.values(B.moff ?? {})), end = E + maxOff + 10;
        let prevAll: Record<string, number> | null = null, prevBase: Record<string, number> | null = null, prevB: Record<string, number> | null = null;
        const bref = valsAt(Bsolo, id, B.at, props);
        for (let f = 0; f <= end; f++) {
          const X = valsAt(both, id, f, props), Y = valsAt(sBase, id, f, props), Z = valsAt(Bsolo, id, f, props);
          if (cell.name.startsWith("No travel")) { if (Math.abs(X["t.x"] - s.nodes[id].t.x) > 1e-6 && bad.length < 3) bad.push(`f${f}: moved ${X["t.x"].toFixed(1)}`); prevAll = X; continue; }
          for (const p of props) {
            if (p === "t.x" && !B.keys[p]) continue;
            const o = off(p), out = f < B.at + o || f >= E + o + (fo ? 0 : 0);
            if ((!inMask(p) || !B.keys[p] || (out && (fo || B.mask || B.mode))) && Math.abs(diff(p, Y[p], X[p])) > 1e-6) { if (bad.length < 3) bad.push(`leak f${f} ${p}: ${X[p].toFixed(2)} vs base ${Y[p].toFixed(2)}`); continue; }
            const full = inMask(p) && B.keys[p] && f >= B.at + o + fi && f < E + o - fo - 1 && !B.wk;
            if (full) { const want = cell.expect ? cell.expect(p, Y[p], Z[p], bref[p]) : Z[p]; if (Math.abs(diff(p, want, X[p])) > 1e-4 && p !== "t.x") { if (bad.length < 3) bad.push(`value f${f} ${p}: ${X[p].toFixed(2)} want ${want.toFixed(2)}`); } }
            if (cell.ik && B.mask && (B.mask[maskKey(p)] ?? 0) > 0) continue;      // IK: the arm's angles may turn fast near a straight arm - its HAND is checked below
            if (prevAll && prevBase && prevB && p !== "t.x") { const list = [base, B].sort((a, b) => a.at - b.at), bi = list.indexOf(B), mw = B.mask ? B.mask[maskKey(p)] ?? 0 : 1, wNow = clipWeight(list, bi, f - o) * mw, wPrev = clipWeight(list, bi, f - 1 - o) * mw;
              const jump = Math.abs(diff(p, prevAll[p], X[p])), gap = B.mode === "add" ? Math.abs(Z[p] - bref[p]) : Math.abs(diff(p, Y[p], Z[p])), lim = Math.max(Math.abs(diff(p, prevBase[p], Y[p])), Math.abs(diff(p, prevB[p], Z[p]))) + gap * Math.abs(wNow - wPrev) * (cell.ik ? 2.5 : 1) + (cell.ik ? 4 : 1);      // what each motion moves + the gap times the weight's change this frame
              if (jump > lim && (fi || fo || B.wk || B.mask)) { if (bad.length < 3) bad.push(`pop f${f} ${p}: ${jump.toFixed(1)}° > ${lim.toFixed(1)}°`); } }
          }
          if (cell.ik && f > 0) {      // the hand moves on smoothly: no jump bigger than the two motions' own hand moves + the line's share
            const r0 = rigOf(s.nodes[id])!, hand = r0.bones.find((b) => b.role === "hand" && (B.mask?.[b.id] ?? 0) > 0), a = viewSide(r0.view).a;
            if (hand) { const W = (sc: Scene, g: number) => { const m = poseBones(rigOf(applyPose(sc, g).nodes[id])!, a).get(hand.id)!; return [m[4], m[5]]; };
              const h1 = W(both, f), h0 = W(both, f - 1), u1 = W(sBase, f), u0 = W(sBase, f - 1), v1 = W(Bsolo, f), v0 = W(Bsolo, f - 1), list = [base, B].sort((q, r) => q.at - r.at), bi = list.indexOf(B);
              const dw = Math.abs(clipWeight(list, bi, f) - clipWeight(list, bi, f - 1)), lim = Math.hypot(u1[0] - u0[0], u1[1] - u0[1]) + Math.hypot(v1[0] - v0[0], v1[1] - v0[1]) + Math.hypot(v1[0] - u1[0], v1[1] - u1[1]) * dw * 1.5 + 2;
              const j = Math.hypot(h1[0] - h0[0], h1[1] - h0[1]); if (j > lim && bad.length < 3) bad.push(`hand jump f${f}: ${j.toFixed(1)} px > ${lim.toFixed(1)}`); } }
          prevAll = X; prevBase = Y; prevB = Z;
        }
        if (cell.seam) { const L0 = Math.round(B.len / (B.speed ?? 1)); for (const p of props.filter((q) => B.keys[q] && q !== "t.x")) { const f = B.at + L0, a = valsAt(Bsolo, id, f - 1, [p])[p], b = valsAt(Bsolo, id, f, [p])[p], c = valsAt(Bsolo, id, f + 1, [p])[p]; if (Math.abs(diff(p, a, b)) > Math.abs(diff(p, b, c)) * 3 + 3 && bad.length < 3) bad.push(`seam ${p} at ${f}`); } }
        // keep: undo / redo and save / open
        useApp.setState({ doc: { ...newDoc(), scene: s }, history: newHistory(), frame: 0, selection: [] }); S().setScene(both, "clips", null, true); S().setScene(putMClips(S().doc.scene, []), "none", null, true); S().undo();
        const back = mclipsOf(S().doc.scene, id).find((c) => c.id === B.id); if (!back || JSON.stringify(back) !== JSON.stringify(B)) bad.push("undo lost the clip");
        const re = fromJSON(toJSON(S().doc)).doc.scene, rb = mclipsOf(re, id).find((c) => c.id === B.id); if (!rb || JSON.stringify(rb.mask) !== JSON.stringify(B.mask) || rb.fadeOut !== B.fadeOut || rb.mode !== B.mode) bad.push("save / open changed the clip");
      } catch (e) { bad.push("error: " + String((e as Error).message ?? e).slice(0, 140)); }
      results.push({ char: ch, cell: cell.name, ok: !bad.length, why: bad.join("; ") });
    }
  }, 300000);
  it("report", async () => {
    const env = ((globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {});
    const red = results.filter((r) => !r.ok); console.log(`BLEND GRID: ${results.length - red.length} green / ${red.length} red`);
    if (env.BLEND_OUT) { const fs = (await import("node:fs" as string)) as { writeFileSync: (p: string, d: string) => void }; fs.writeFileSync(env.BLEND_OUT, JSON.stringify(results, null, 1)); }
    if (env.BLEND_STRICT) expect(red.map((r) => `${r.char} · ${r.cell}: ${r.why}`)).toEqual([]);
  });
});
