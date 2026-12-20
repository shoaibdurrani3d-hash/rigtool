// Phase 0.7 step 1 (owner 2026-12-20 "Build Phase 0.7"): the TURN GRID - a character turning must work like Cartoon Animator or better.
// Max, Mia and the Stick person through the app's own store; the body turned every 5 deg from 0 to 360 (the head follows), level / up / down.
// Cells (each per character):
//   turntable   - the Turntable preview (S().preview of the base scene at every angle, then back) leaves NOTHING behind: same drawing of
//                 every shape, no edits stored on any part (hand sprEd, view drawings), at the front and at 90 after it
//   typed       - typing an angle and back (setScene) - the same
//   wave        - (outside the 8 deg switch blend) no outline "melts": a shape's total turning (sum of |bends| along its outline) between two drawn angles is never more than
//                 its drawings' own (+12 % + 0.35 rad) - bumps sliding along the outline add bends
//   melt        - between two drawn angles a piece looks like one of its two drawings (moved / sized) except in the switch blend
//   ring        - no shrinking leftovers: a piece the nearest drawn angle does not see (drawn shrunk to a point there) is not shown (the far ear on the cheek)
//   features    - eyes, irises, brows and mouth are there at every front-half angle (|head turn| <= 75 deg), level / up / down
//   jump        - the head and body silhouettes (union box of what shows) never jump more than 9 % of their size per 5 deg step
//   save        - after a turn, save + open + undo / redo give the same drawing at 60 deg
// Report: TURN_OUT=<file.json> writes every cell with its reason. TURN_STRICT=1 fails on any red cell.
import { describe, expect, it } from "vitest";
import "../../src/core/rig";
import { useApp } from "../../src/ui/store";
import { addBaseChar, loadBaseChar } from "../../src/modes/baseChars";
import { addStickPerson } from "../../src/core/stickPerson";
import { newDoc, subtree } from "../../src/core/doc";
import { affApply, affMul, worldAff, type Aff } from "../../src/core/geom";
import { warpPoint } from "../../src/core/warp";
import { geomToPaths, parseD, type SubPath } from "../../src/core/paths";
import { rigOf, setRig, turnMode } from "../../src/core/rig";
import { fromJSON, toJSON } from "../../src/core/serialize";
import { newHistory } from "../../src/core/history";
import type { Geom, Id, Scene, SceneNode, ShapeNode } from "../../src/core/types";

const S = () => useApp.getState();
const env = ((globalThis as { process?: { env?: Record<string, string> } }).process?.env ?? {}) as Record<string, string>;
type Cell = { char: string; cell: string; ok: boolean | null; why: string };
const results: Cell[] = [];

async function makeChar(which: "max" | "mia" | "stick"): Promise<Id> {
  useApp.setState({ doc: newDoc(), history: newHistory(), frame: 0, selection: [] });
  const s0 = S().doc.scene;
  const r = which === "stick" ? addStickPerson(s0, 960, 900) : addBaseChar(s0, await loadBaseChar(which), 960, 900);
  S().setScene(r.scene, "add", null, true); S().setFrame(0);
  return r.id;
}
const shapesUnder = (sc: Scene, id: Id) => subtree(sc, id, []).filter((q) => sc.nodes[q]?.kind === "shape");
const visibleIn = (sc: Scene, id: Id) => { for (let n: SceneNode | undefined = sc.nodes[id]; n; n = n.parent ? sc.nodes[n.parent] : undefined) if (n.visible === false) return false; return true; };
const pathsOf = (g: Geom): SubPath[] => (g.type === "path" ? parseD(g.d) : geomToPaths(g));
// the outline in world space, as points (cubic pieces sampled)
function worldPts(sc: Scene, n: ShapeNode): [number, number][][] {
  const W: Aff = worldAff(sc, n, false);
  return pathsOf(n.geom).map((sp) => { const N = sp.nodes, out: [number, number][] = [], segs = sp.closed ? N.length : N.length - 1;
    for (let i = 0; i < segs; i++) { const a = N[i], b = N[(i + 1) % N.length]; for (let t = 0; t < 8; t++) { const u = t / 8, v = 1 - u;
      const x = v * v * v * a.x + 3 * v * v * u * (a.x + a.ox) + 3 * v * u * u * (b.x + b.ix) + u * u * u * b.x, y = v * v * v * a.y + 3 * v * v * u * (a.y + a.oy) + 3 * v * u * u * (b.y + b.iy) + u * u * u * b.y;
      const q = n.warp ? warpPoint(n.warp, x, y) : [x, y]; out.push(affApply(W, q[0], q[1]) as [number, number]); } }
    return out; });
}
// the outline with its PART's turn taken out (an arm swinging with its bone is not a melt)
function partPts(sc: Scene, charId: Id, n: ShapeNode, noWarp = false): [number, number][][] {
  let top: SceneNode = n; while (top.parent && top.parent !== charId && sc.nodes[top.parent]) top = sc.nodes[top.parent];
  // the part's turn (its y axis) taken out, its mirror kept - so a piece turned left is compared the way it shows
  const P = worldAff(sc, top, false), Wn = worldAff(sc, n, false), th = Math.atan2(P[3], P[2]) - Math.PI / 2, c = Math.cos(-th), sn = Math.sin(-th), M = affMul([c, sn, -sn, c, 0, 0], Wn);
  return pathsOf(n.geom).map((sp) => { const N = sp.nodes, out: [number, number][] = [], segs = sp.closed ? N.length : N.length - 1;
    for (let i = 0; i < segs; i++) { const a = N[i], b = N[(i + 1) % N.length]; for (let t = 0; t < 8; t++) { const u = t / 8, v = 1 - u;
      const x = v * v * v * a.x + 3 * v * v * u * (a.x + a.ox) + 3 * v * u * u * (b.x + b.ix) + u * u * u * b.x, y = v * v * v * a.y + 3 * v * v * u * (a.y + a.oy) + 3 * v * u * u * (b.y + b.iy) + u * u * u * b.y;
      const q = n.warp && !noWarp ? warpPoint(n.warp, x, y) : [x, y]; out.push(affApply(M, q[0], q[1]) as [number, number]); } }
    return out; });
}
// total turning of an outline (radians), tiny steps ignored
function tac(pts: [number, number][][]): number {
  let t = 0;
  for (const P0 of pts) { const P = P0.filter((p, i) => i === 0 || Math.hypot(p[0] - P0[i - 1][0], p[1] - P0[i - 1][1]) > 0.05); if (P.length < 3) continue;
    for (let i = 0; i < P.length; i++) { const a = P[(i - 1 + P.length) % P.length], b = P[i], c = P[(i + 1) % P.length];
      const u = Math.atan2(b[1] - a[1], b[0] - a[0]), v = Math.atan2(c[1] - b[1], c[0] - b[0]); let d = v - u; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; t += Math.abs(d); } }
  return t;
}
// the outline's shape alone (its own box mapped to a unit square), as a 20 x 20 mask - a move / resize does not change it, a melt does
function maskOf(pts: [number, number][][]): Uint8Array {
  const b = boxOf(pts), N = 20, m = new Uint8Array(N * N); if (!(b.w > 1e-6 && b.h > 1e-6)) return m;
  const P = pts.map((L) => L.map((p) => [(p[0] - b.x0) / b.w, (p[1] - b.y0) / b.h] as [number, number]));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + 0.5) / N, y = (j + 0.5) / N; let inside = false;
    for (const L of P) for (let k = 0, l = L.length - 1; k < L.length; l = k++) { const a = L[k], c = L[l]; if ((a[1] > y) !== (c[1] > y) && x < ((c[0] - a[0]) * (y - a[1])) / (c[1] - a[1] || 1e-9) + a[0]) inside = !inside; }
    m[j * N + i] = inside ? 1 : 0; }
  return m;
}
const maskDiff = (a: Uint8Array, b: Uint8Array) => { let d = 0, t = 0; for (let i = 0; i < a.length; i++) { d += a[i] ^ b[i]; t += a[i] | b[i]; } return t ? d / t : 0; };
const boxOf = (pts: [number, number][][]) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const P of pts) for (const p of P) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 }; };
const setView = (sc: Scene, id: Id, v: number, p = 0) => setRig(sc, id, (r) => ({ ...r, view: v, pitch: p || undefined }));
// the drawing signature of every shape (outline + fill + shown) - what a turn must leave as it was
function sig(sc: Scene, id: Id): Map<Id, string> { const m = new Map<Id, string>(); for (const q of shapesUnder(sc, id)) { const n = sc.nodes[q] as ShapeNode; if (!visibleIn(sc, q)) continue; m.set(q, JSON.stringify([n.geom, n.fill, worldAff(sc, n, false).map((v) => Math.round(v * 100) / 100)])); } return m; }
function sigDiff(a: Map<Id, string>, b: Map<Id, string>, sc: Scene): string[] { const out: string[] = []; for (const [k, v] of a) if (b.get(k) !== v) out.push(sc.nodes[k]?.name ?? k); for (const k of b.keys()) if (!a.has(k)) out.push("+" + (sc.nodes[k]?.name ?? k)); return out; }
// edits stored on parts (Phase 0.5 hand edits, view drawings saved as edits)
function storedEdits(sc: Scene, id: Id): string[] { const out: string[] = []; for (const q of subtree(sc, id, [])) { const x = sc.nodes[q]?.extra as { sprEd?: object; sprKeep?: 1 } | undefined; if (x?.sprEd && Object.keys(x.sprEd).length) out.push(sc.nodes[q].name + ".sprEd"); if (x?.sprKeep) out.push(sc.nodes[q].name + ".sprKeep"); } return out; }
const headOf = (sc: Scene, id: Id) => (sc.nodes[id] as SceneNode & { children: Id[] }).children.find((c) => /^head$/i.test(sc.nodes[c]?.name ?? ""));
const hasViews = (n: SceneNode) => !!(n.extra as { views?: object } | undefined)?.views;

function cell(char: string, name: string, ok: boolean | null, why = "") { results.push({ char, cell: name, ok, why }); }

describe("Phase 0.7 turn grid", () => {
  for (const which of ["max", "mia", "stick"] as const) {
    it(`turns on ${which}`, async () => {
      const id = await makeChar(which); const base = S().doc.scene, s0 = sig(base, id);
      // turntable: preview every angle (as the Turntable preview does), then back to the base
      for (let v = 0; v <= 360; v += 6) S().preview(setView(base, id, v % 360));
      S().preview(base);
      { const sc = S().doc.scene, d = sigDiff(s0, sig(sc, id), sc), e = storedEdits(sc, id);
        S().preview(setView(sc, id, 90)); const s90a = sig(S().doc.scene, id);
        const fresh = await makeChar(which); S().preview(setView(S().doc.scene, fresh, 90)); const s90b = sig(S().doc.scene, fresh);
        const d90 = [...s90a.values()].sort().join() === [...s90b.values()].sort().join() ? [] : ["view 90 differs from a fresh character"];
        cell(which, "turntable", !d.length && !e.length && !d90.length, [...d.slice(0, 6), ...e, ...d90].join(", ")); }
      // typed angle and back
      { const id2 = await makeChar(which), b2 = S().doc.scene, sb = sig(b2, id2);
        S().setScene(setView(S().doc.scene, id2, 120), "view"); S().setScene(setView(S().doc.scene, id2, 300), "view"); S().setScene(setView(S().doc.scene, id2, 0), "view");
        const sc = S().doc.scene, d = sigDiff(sb, sig(sc, id2), sc), e = storedEdits(sc, id2); cell(which, "typed", !d.length && !e.length, [...d.slice(0, 6), ...e].join(", ")); }
      // every 5 deg: waves, rings, features, jumps
      const id3 = await makeChar(which), b3 = S().doc.scene;
      const per: { v: number; p: number; sc: Scene }[] = [];
      for (const p of [0, 1, -1]) for (let v = 0; v < 360; v += 5) { S().preview(setView(b3, id3, v, p)); per.push({ v, p, sc: S().doc.scene }); }
      S().preview(b3);
      const viewed = shapesUnder(b3, id3).filter((q) => hasViews(b3.nodes[q]));
      if (!viewed.length) { cell(which, "wave", null, "no view drawings (one drawing turned)"); cell(which, "ring", null, "no view drawings"); }
      else {
        // a shape's own drawings: its full sizes / turning at the drawn angles (0, 45, 90, 135, 180 and the mirrored ones)
        const key = new Map<Id, { tac: number[]; area: number; seen: number[] }>();
        for (const { v, p, sc } of per) { if (p !== 0 || v % 45 !== 0) continue;
          for (const q of viewed) { const k = key.get(q) ?? { tac: [], area: 0, seen: [] }; key.set(q, k); const n = sc.nodes[q] as ShapeNode; if (!visibleIn(sc, q)) { k.seen[v] = 0; continue; } const pts = worldPts(sc, n), b = boxOf(pts); k.tac[v] = tac(pts); k.area = Math.max(k.area, b.w * b.h); k.seen[v] = b.w * b.h; } }
        const waves: string[] = [], rings: string[] = [];
        for (const { v, p, sc } of per) { if (p !== 0 || v % 45 === 0) continue;
          const v0 = Math.floor(v / 45) * 45, v1 = (v0 + 45) % 360; if (Math.abs(v - v0 - 22.5) < 4.5) continue;      // the switch blend (a quick change by design)
          for (const q of viewed) { const n = sc.nodes[q] as ShapeNode; if (!visibleIn(sc, q)) continue; const k = key.get(q); if (!k) continue;
            const pts = worldPts(sc, n), b = boxOf(pts), t = tac(pts), lim = Math.max(k.tac[v0] ?? 0, k.tac[v1] ?? 0) * 1.12 + 0.35;
            if ((k.tac[v0] !== undefined || k.tac[v1] !== undefined) && t > lim) waves.push(`${n.name}@${v} (${t.toFixed(1)} > ${lim.toFixed(1)})`);
            const vn = Math.round(v / 45) * 45; if (k.area > 30 && !(k.seen[vn % 360] > 0.002 * k.area) && b.w * b.h > 0.01 * k.area) rings.push(`${n.name}@${v}`); } }      // shown, though the nearest drawn angle does not see it (a shrunk drawing)
        if (env.TURN_DEBUG) { const worst = new Map<string, number>(); for (const { v, p, sc } of per) { if (p !== 0 || v % 45 === 0) continue; const v0 = Math.floor(v / 45) * 45, v1 = (v0 + 45) % 360;
          for (const q of viewed) { const n = sc.nodes[q] as ShapeNode; if (!visibleIn(sc, q)) continue; const k = key.get(q); if (!k) continue; const t = tac(worldPts(sc, n)), m = Math.max(k.tac[v0] ?? 0, k.tac[v1] ?? 0); if (m <= 0) continue; const nm = (sc.nodes[n.parent!]?.name ?? "") + "/" + n.name; worst.set(nm, Math.max(worst.get(nm) ?? 0, t / m)); } }
          console.log("WORST", which, [...worst].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, r]) => k + " " + r.toFixed(2)).join(" | ")); }
        cell(which, "wave", !waves.length, `${waves.length} melts: ${waves.join(", ")}`);
        // melt: between two drawn angles a piece must look like one of its two drawings (moved / sized), except in the switch blend (at most
        // 2 of the 8 in-between steps); a morph looks like neither for most of the way
        const melts: string[] = [];
        // (Phase 0.8: a piece turned on the ball shows ITS OWN drawing bent by the GPU: the drawing is compared without that bend - a melt is a
        // drawing that is neither of its two; the bend itself is checked by "wave" and the 0.8 smoothness grid)
        const maskAt = (q: Id, v: number) => { const e = per.find((x) => x.p === 0 && x.v === v % 360); if (!e || !visibleIn(e.sc, q)) return null; const n0 = e.sc.nodes[q] as ShapeNode, s0g = (n0.extra as { skin0?: Geom } | undefined)?.skin0; const pts = partPts(e.sc, id3, s0g ? { ...n0, geom: s0g } : n0, !!(n0.extra as { bw?: unknown } | undefined)?.bw), b = boxOf(pts), k = key.get(q); if (!k || b.w * b.h < 0.1 * k.area) return null; return maskOf(pts); };
        for (const q of viewed) { const nm = b3.nodes[q].name, par = b3.nodes[b3.nodes[q].parent!]?.name ?? "";
          const vs = (b3.nodes[q].extra as { views?: Record<string, Geom | null> }).views ?? {}; if (new Set(Object.values(vs).filter(Boolean).map((g) => JSON.stringify(g))).size < 2) continue;      // one drawing turned (bent) - not a blend of two
          for (let v0 = 0; v0 < 360; v0 += 45) { const m0 = maskAt(q, v0), m1 = maskAt(q, v0 + 45); if (!m0 || !m1 || maskDiff(m0, m1) < 0.1) continue; let ch = 0;
            const fx = (m: Uint8Array) => { const N = 20, o = new Uint8Array(m.length); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) o[j * N + i] = m[j * N + N - 1 - i]; return o; }, f0 = fx(m0), f1 = fx(m1);      // a mirrored drawing (the left side shows the right side's drawings mirrored, as CTA does) counts as one of its drawings
            for (let v = v0 + 5; v < v0 + 45; v += 5) { const m = maskAt(q, v); if (!m) continue; if (Math.min(maskDiff(m, m0), maskDiff(m, m1), maskDiff(m, f0), maskDiff(m, f1)) > 0.05) ch++; }
            if (ch > 2) melts.push(`${par}/${nm} ${v0}-${v0 + 45} (${ch} steps)`); } }
        if (turnMode(rigOf(b3.nodes[id3])!) === "morph") cell(which, "melt", null, `set to Smooth morph (the whole way) - ${melts.length} morphing spans`);
        else cell(which, "melt", !melts.length, `${melts.length} melting spans: ${melts.join(", ")}`);
        cell(which, "ring", !rings.length, `${rings.length} shrunk shapes shown: ${rings.join(", ")}`);
      }
      // features at the front half
      const hid = headOf(b3, id3);
      const featNames = ["eye_l", "eye_r", "iris_l", "iris_r", "brow_l", "brow_r", "mouth"];
      const feats = hid && b3.nodes[hid].kind === "group" ? (b3.nodes[hid] as SceneNode & { children: Id[] }).children.filter((c) => featNames.includes(b3.nodes[c]?.name ?? "")) : [];
      if (!feats.length) cell(which, "features", null, "no 360-head features");
      else { const miss: string[] = [];
        for (const { v, p, sc } of per) { const ht = ((v + 180) % 360) - 180; if (Math.abs(ht) > 75) continue;
          for (const f of feats) { const sh = shapesUnder(sc, f).filter((q) => visibleIn(sc, q)); const big = sh.some((q) => { const b = boxOf(worldPts(sc, sc.nodes[q] as ShapeNode)); return b.w > 0.5 && b.h > 0.3; }); if (!big) miss.push(`${sc.nodes[f].name}@${v}${p ? (p > 0 ? "up" : "down") : ""}`); } }
        cell(which, "features", !miss.length, `${miss.length} missing: ${miss.join(", ")}`); }
      // jumps: head + body silhouettes per 5 deg
      { const jumps: string[] = [];
        const parts = (sc: Scene) => (sc.nodes[id3] as SceneNode & { children: Id[] }).children.filter((c) => /^(head|body|torso|hair_back)$/i.test(sc.nodes[c]?.name ?? ""));
        for (const p of [0, 1, -1]) { const row = per.filter((q) => q.p === p);
          for (let i = 0; i < row.length; i++) { const a = row[i], b = row[(i + 1) % row.length];
            for (const part of parts(a.sc)) { const ba = boxOf(shapesUnder(a.sc, part).filter((q) => visibleIn(a.sc, q)).flatMap((q) => worldPts(a.sc, a.sc.nodes[q] as ShapeNode))), bb = boxOf(shapesUnder(b.sc, part).filter((q) => visibleIn(b.sc, q)).flatMap((q) => worldPts(b.sc, b.sc.nodes[q] as ShapeNode)));
              if (!isFinite(ba.w) || !isFinite(bb.w)) continue; const size = Math.max(ba.w, ba.h, bb.w, bb.h), dj = Math.max(Math.abs(ba.x0 - bb.x0), Math.abs(ba.x1 - bb.x1), Math.abs(ba.y0 - bb.y0), Math.abs(ba.y1 - bb.y1));
              if (dj > 0.09 * size) jumps.push(`${a.sc.nodes[part].name} ${a.v}->${b.v}${p ? (p > 0 ? " up" : " down") : ""} (${(dj / size * 100).toFixed(0)} %)`); } } }
        cell(which, "jump", !jumps.length, `${jumps.length} jumps: ${jumps.join(", ")}`); }
      // save / open / undo after a turn
      { const id4 = await makeChar(which); S().setScene(setView(S().doc.scene, id4, 60), "view"); const want = sig(S().doc.scene, id4);
        const txt = toJSON(S().doc), back = fromJSON(typeof txt === "string" ? txt : JSON.stringify(txt)).doc;
        useApp.setState({ doc: back, history: newHistory() }); S().setScene(setView(S().doc.scene, id4, 60), "reapply"); const got = sig(S().doc.scene, id4);
        S().setScene(setView(S().doc.scene, id4, 10), "v"); S().undo(); const und = sig(S().doc.scene, id4);
        const d1 = sigDiff(want, got, S().doc.scene), d2 = sigDiff(want, und, S().doc.scene);
        cell(which, "save", !d1.length && !d2.length, [...d1.slice(0, 4).map((q) => "open: " + q), ...d2.slice(0, 4).map((q) => "undo: " + q)].join(", ")); }
      expect(true).toBe(true);
    }, 600000);
  }
  it("report", async () => {
    if (env.TURN_OUT) { const fs = (await import("node:fs" as string)) as { writeFileSync: (p: string, d: string) => void }; fs.writeFileSync(env.TURN_OUT, JSON.stringify(results, null, 1)); }
    const red = results.filter((r) => r.ok === false);
    for (const r of results) console.log(`${r.ok === null ? "n/a  " : r.ok ? "GREEN" : "RED  "} ${r.char.padEnd(5)} ${r.cell.padEnd(9)} ${r.why.slice(0, 260)}`);
    if (env.TURN_STRICT) expect(red.map((r) => `${r.char} ${r.cell}: ${r.why}`)).toEqual([]);
  });
});
