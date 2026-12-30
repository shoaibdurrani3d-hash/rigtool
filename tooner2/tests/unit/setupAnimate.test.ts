// Phase 0.5 step 5 (owner 2026-12-20 "Build Phase 0.5"): Setup (base) vs Animate (keys) on a character.
//   Setup: a value with keys moves ALL its keys by the change (the edit shows at every frame, the motion keeps its shape); no new key.
//   Animate: the change is a key at the playhead; the other keys stay.
//   Not a character (a plain shape): an animated value still gets a key at the playhead, as before.
import { describe, expect, it } from "vitest";
import "../../src/core/rig";
import { useApp } from "../../src/ui/store";
import { useBones } from "../../src/ui/boneTool";
import { addBaseChar, loadBaseChar } from "../../src/modes/baseChars";
import { addNodes, makeShape, newDoc, subtree } from "../../src/core/doc";
import { affInv, worldAff } from "../../src/core/geom";
import { setKey } from "../../src/core/anim";
import { newHistory } from "../../src/core/history";
import type { Id } from "../../src/core/types";

const S = () => useApp.getState();
async function maxKeyed(): Promise<Id> {
  useApp.setState({ doc: newDoc(), history: newHistory(), frame: 0, selection: [] });
  const r = addBaseChar(S().doc.scene, await loadBaseChar("max"), 960, 900);
  let s = setKey(r.scene, r.id, "t.x", 0, 960); s = setKey(s, r.id, "t.x", 20, 1160);
  S().setScene(s, "add", null, true); S().setFrame(0); return r.id;
}
const xAt = (id: Id, f: number) => { S().setFrame(f); return S().doc.scene.nodes[id].t.x; };
const keys = (id: Id) => (S().doc.scene.anim?.tracks[id]?.["t.x"] ?? []).map((k) => [k.f, k.v]);
const moveBy = (id: Id, dx: number) => { const sc = S().doc.scene, n = sc.nodes[id]; S().setScene({ ...sc, nodes: { ...sc.nodes, [id]: { ...n, t: { ...n.t, x: n.t.x + dx } } } }, "Move"); };

describe("Setup / Animate", () => {
  it("Setup: moving a keyed character moves every key", async () => {
    useBones.getState().set({ autoKey: false });
    const id = await maxKeyed(), before = [0, 10, 20].map((f) => xAt(id, f));
    S().setFrame(10); moveBy(id, 40);
    expect(keys(id)).toEqual([[0, 1000], [20, 1200]]);
    [0, 10, 20].forEach((f, i) => expect(xAt(id, f)).toBeCloseTo(before[i] + 40, 6));
  });
  it("Animate: the change is a key at the playhead only", async () => {
    useBones.getState().set({ autoKey: true });
    const id = await maxKeyed();
    S().setFrame(10); moveBy(id, 40);
    expect(keys(id)).toEqual([[0, 960], [10, 1100], [20, 1160]]);
    expect(xAt(id, 0)).toBeCloseTo(960, 6); expect(xAt(id, 20)).toBeCloseTo(1160, 6);
    useBones.getState().set({ autoKey: false });
  });
  it("Animate: a part moved at frame 10 is a key (frame 0 keeps the old place)", async () => {
    const id = await maxKeyed(); useBones.getState().set({ autoKey: true });
    const sc0 = S().doc.scene, hand = (sc0.nodes[id] as { children: Id[] }).children.find((c) => /^hand.?r$/i.test(sc0.nodes[c]?.name ?? ""))!;
    const wAt = (f: number) => { S().setFrame(f); const sc = S().doc.scene; return worldAff(sc, sc.nodes[hand], false); };
    const before = [0, 10, 20].map(wAt), rel = (f: number, i: number) => { const W = wAt(f), B = before[i], Bi = affInv(B); return [Bi[0] * W[4] + Bi[2] * W[5] + Bi[4], Bi[1] * W[4] + Bi[3] * W[5] + Bi[5]]; };
    S().setFrame(10); const sc = S().doc.scene, P = sc.nodes[hand], inv = affInv(worldAff(sc, sc.nodes[id], false));
    S().setScene({ ...sc, nodes: { ...sc.nodes, [hand]: { ...P, t: { ...P.t, x: P.t.x + inv[0] * 40, y: P.t.y + inv[1] * 40 } } } }, "Move");
    const tr = S().doc.scene.anim?.tracks[id] ?? {}, kx = Object.keys(tr).filter((k) => /^rig\.r\.(ua|fa)[LR]$/.test(k));      // the arm follows the hand (it is not pulled off the wrist)
    expect(kx.length, Object.keys(tr).join()).toBeGreaterThan(0); expect(tr[kx[0]].map((k) => k.f)).toEqual([0, 10]);
    const r0 = rel(0, 0), r10 = rel(10, 1);
    expect(Math.hypot(r0[0], r0[1])).toBeLessThan(0.5); expect(Math.hypot(r10[0], r10[1])).toBeGreaterThan(5);
    useBones.getState().set({ autoKey: false });
  });
  it("Animate: a shape recoloured at frame 20 is a key; frame 0 keeps its colour, frame 10 is in between", async () => {
    const id = await maxKeyed(); useBones.getState().set({ autoKey: true });
    const sc0 = S().doc.scene, body = (sc0.nodes[id] as { children: Id[] }).children.find((c) => /^(body|torso)$/i.test(sc0.nodes[c]?.name ?? ""))!;
    const shp = subtree(sc0, body, []).find((q) => { const n = sc0.nodes[q]; return n.kind === "shape" && n.visible && n.fill?.type === "solid"; })!;
    const col = (f: number) => { S().setFrame(f); const n = S().doc.scene.nodes[shp]; return n.kind === "shape" && n.fill?.type === "solid" ? n.fill.color.toLowerCase() : ""; };
    const c0 = col(0); S().setFrame(20); const sc = S().doc.scene, n = sc.nodes[shp];
    S().setScene({ ...sc, nodes: { ...sc.nodes, [shp]: { ...n, fill: { type: "solid", color: "#ff0000" } } as never } }, "Fill colour");
    expect(col(20)).toBe("#ff0000"); expect(col(0)).toBe(c0); const m = col(10); expect(m).not.toBe(c0); expect(m).not.toBe("#ff0000");
    useBones.getState().set({ autoKey: false });
  });
  it("Setup: a G drag (many previews, then commit) moves a part of a waving character in every frame", async () => {
    useBones.getState().set({ autoKey: false });
    const id = await maxKeyed(), sc0 = S().doc.scene, hand = (sc0.nodes[id] as { children: Id[] }).children.find((c) => /^hand.?r$/i.test(sc0.nodes[c]?.name ?? ""))!;
    const wAt = (f: number) => { S().setFrame(f); const sc = S().doc.scene, w = worldAff(sc, sc.nodes[hand], false); return [w[4], w[5]]; };
    const before = [0, 10, 20].map(wAt); S().setFrame(0);
    const base = S().doc.scene, P = base.nodes[hand], inv = affInv(worldAff(base, base.nodes[id], false));
    for (const k of [1, 2, 3, 4, 5, 6, 6]) S().preview({ ...base, nodes: { ...base.nodes, [hand]: { ...P, t: { ...P.t, x: P.t.x + inv[0] * 10 * k, y: P.t.y + inv[1] * 10 * k } } } });
    S().commitFrom(base, "Move");
    const after = [0, 10, 20].map(wAt), d = after.map((a, i) => Math.hypot(a[0] - before[i][0], a[1] - before[i][1]));
    d.forEach((v) => expect(v).toBeGreaterThan(50));
  });
  it("Setup on a plain shape (not a character): still a key at the playhead", () => {
    useBones.getState().set({ autoKey: false });
    useApp.setState({ doc: newDoc(), history: newHistory(), frame: 0, selection: [] });
    const sq = makeShape({ type: "rect", w: 40, h: 40 }, 100, 100, "#3366ff", "box");
    let s = addNodes(S().doc.scene, [sq]); s = setKey(s, sq.id, "t.x", 0, 100); s = setKey(s, sq.id, "t.x", 20, 300);
    S().setScene(s, "add", null, true); S().setFrame(10); moveBy(sq.id, 40);
    expect(keys(sq.id)).toEqual([[0, 100], [10, 240], [20, 300]]);
  });
});
