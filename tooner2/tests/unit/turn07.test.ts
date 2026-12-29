// Phase 0.7: the turn fixes and options on Max through the app's store (the turn grid checks every angle; these check each option).
import { describe, expect, it } from "vitest";
import "../../src/core/rig";
import { useApp } from "../../src/ui/store";
import { addBaseChar, loadBaseChar } from "../../src/modes/baseChars";
import { newDoc, subtree } from "../../src/core/doc";
import { drawOf, rigOf, setRig, turnMode, type Views } from "../../src/core/rig";
import { dropFalseHandEdits } from "../../src/core/rigEdit";
import { fromJSON, toJSON } from "../../src/core/serialize";
import { newHistory } from "../../src/core/history";
import type { Id, Scene, ShapeNode } from "../../src/core/types";

const S = () => useApp.getState();
async function max(): Promise<Id> {
  useApp.setState({ doc: newDoc(), history: newHistory(), frame: 0, selection: [] });
  const r = addBaseChar(S().doc.scene, await loadBaseChar("max"), 960, 900); S().setScene(r.scene, "add", null, true); return r.id;
}
const find = (sc: Scene, root: Id, name: string, parent?: string) => subtree(sc, root, []).find((q) => sc.nodes[q].name === name && (!parent || sc.nodes[sc.nodes[q].parent!]?.name === parent))!;
const view = (id: Id, v: number) => S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, view: v })), "view");
const editViews = (q: Id, f: (v: Views) => Views, extra: Record<string, unknown> = {}) => { const s0 = S().doc.scene, n = s0.nodes[q]; S().setScene({ ...s0, nodes: { ...s0.nodes, [q]: { ...n, extra: { ...(n.extra as object), views: f({ ...drawOf(n)!.views! }), ...extra } as never } } }, "edit views"); };

describe("Phase 0.7 turn options", () => {
  it("Max and Mia turn by switching; Smooth morph is the old blend", async () => {
    const id = await max(); expect(turnMode(rigOf(S().doc.scene.nodes[id])!)).toBe("switch");
    const hair = find(S().doc.scene, id, "Hair", "hair_front");
    view(id, 10); const g10 = (S().doc.scene.nodes[hair] as ShapeNode).geom; view(id, 15); const g15 = (S().doc.scene.nodes[hair] as ShapeNode).geom;
    expect(g10).toBe(g15);      // the same drawing (moved / sized by the shape's matrix) - one bitmap for the whole span
    S().setScene(setRig(S().doc.scene, id, (r) => ({ ...r, turn: "morph" })), "morph");
    view(id, 10); const m10 = JSON.stringify((S().doc.scene.nodes[hair] as ShapeNode).geom); view(id, 15); const m15 = JSON.stringify((S().doc.scene.nodes[hair] as ShapeNode).geom);
    expect(m10).not.toBe(m15);      // blended: a new outline every angle
  });
  it("a turn never stores hand edits; a real recolour on a still character does; false edits are dropped on open", async () => {
    const id = await max(), base = S().doc.scene;
    for (let v = 0; v <= 360; v += 10) S().preview(setRig(base, id, (r) => ({ ...r, view: v % 360 }))); S().preview(base);
    const hands = subtree(S().doc.scene, id, []).filter((q) => /^hand_/.test(S().doc.scene.nodes[q].name));
    expect(hands.every((q) => !(S().doc.scene.nodes[q].extra as { sprEd?: object } | undefined)?.sprEd)).toBe(true);
    // a real edit: recolour the first drawn hand shape
    const sc = S().doc.scene, slot = subtree(sc, hands[0], []).find((q) => (sc.nodes[q].extra as { sprSlot?: number } | undefined)?.sprSlot === 0)!, n = sc.nodes[slot] as ShapeNode;
    S().setScene({ ...sc, nodes: { ...sc.nodes, [slot]: { ...n, fill: { type: "solid", color: "#00ff00" } } } }, "recolour");
    const own = (S().doc.scene.nodes[hands[0]].extra as { spr: { list: { own: { items: { fill: { color: string } }[] } }[] } }).spr.list; expect(own[0].own.items[0].fill.color).toBe("#00ff00"); expect(own[1].own.items[0].fill.color).not.toBe("#00ff00");      // it goes into the drawing that shows
    // a file from the 0.6 build with a false outline edit (points moved by tens of units) + the real recolour
    const s2 = S().doc.scene, h = s2.nodes[hands[0]], bad = { ...s2, nodes: { ...s2.nodes, [hands[0]]: { ...h, extra: { ...(h.extra as object), sprEd: { 0: { fill: { type: "solid", color: "#00ff00" } }, 1: { dd: [40, -55, 3] }, 2: { dd: [1, -2] } } } as never } } };
    const clean = dropFalseHandEdits(bad), ce = (clean.nodes[hands[0]].extra as { sprEd: Record<number, object> }).sprEd;
    expect(ce[0]).toBeTruthy(); expect(ce[1]).toBeUndefined(); expect(ce[2]).toBeTruthy();      // recolour + small reshape kept, false one gone
    const txt = toJSON({ ...S().doc, scene: bad }), back = fromJSON(typeof txt === "string" ? txt : JSON.stringify(txt)).doc;
    expect((back.scene.nodes[hands[0]].extra as { sprEd: Record<number, object> }).sprEd[1]).toBeUndefined();
  });
  it("Hide at this angle hides a piece from the switch on; Show brings it back", async () => {
    const id = await max(), ear = find(S().doc.scene, id, "Ear", "face");
    const vis = (v: number) => { view(id, v); return S().doc.scene.nodes[ear].visible; };
    expect([0, 15, 30, 50, 60].map(vis)).toEqual([true, true, true, true, true]);
    view(id, 50); expect(S().doc.scene.nodes[ear].visible).toBe(true);
    editViews(ear, (v) => ({ ...v, 45: null }), { hidV: { 45: drawOf(S().doc.scene.nodes[ear])!.views![45] } });
    view(id, 30); expect(S().doc.scene.nodes[ear].visible).toBe(false);      // past the switch (22.5) toward the hidden 45
    view(id, 15); expect(S().doc.scene.nodes[ear].visible).toBe(true);      // before it: the 0 drawing
    view(id, 50); expect(S().doc.scene.nodes[ear].visible).toBe(false);
    for (let i = 0; i < 4; i++) S().undo();      // the three angle changes, then the hide
    view(id, 50); expect(S().doc.scene.nodes[ear].visible).toBe(true);
  });
  it("Copy angle -> next + Smooth: the same points, a true morph after reshaping", async () => {
    const id = await max(), hair = find(S().doc.scene, id, "Hair", "hair_front"), v0 = drawOf(S().doc.scene.nodes[hair])!.views![0]!;
    editViews(hair, (v) => ({ ...v, 45: v0 }), { turn: "smooth" });
    view(id, 20); const g = (S().doc.scene.nodes[hair] as ShapeNode).geom;
    const nums = (q: unknown) => ((q as { d: string }).d.match(/-?\d+\.?\d*/g) ?? []).map(Number); const a0 = nums(v0), ag = nums(g);
    expect(ag.length).toBe(a0.length); expect(Math.max(...ag.map((x, i) => Math.abs(x - a0[i])))).toBeLessThan(0.02);      // both ends the same drawing: no change at all in between
    // reshape the 45 copy (every x + 4): halfway is exactly halfway
    const d0 = (v0 as { d: string }).d, d45 = d0.replace(/(-?\d+\.?\d*) (-?\d+\.?\d*)/g, (_m, x: string, y: string) => `${+x + 4} ${y}`);
    editViews(hair, (v) => ({ ...v, 45: { type: "path", d: d45 } }));
    view(id, 22.5); const mid = (S().doc.scene.nodes[hair] as ShapeNode).geom as { d: string };
    const x0 = +(d0.match(/-?\d+\.?\d*/)![0]), xm = +(mid.d.match(/-?\d+\.?\d*/)![0]); expect(Math.abs(xm - (x0 + 2))).toBeLessThan(0.05);
  });
});
