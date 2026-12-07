// Hand / foot sprite switch (owner 2026-12-07: the 54-hand sheet as a hand slider, a foot slider): the library is read row by row, a
// chosen sprite replaces the part's drawing at the wrist, 0 brings the drawing back, keys switch (hold), the part's own drawing can be
// saved as a sprite, an imported sheet gives one sprite per group.
import { describe, expect, it } from "vitest";
import { emptyScene, subtree } from "../../src/core/doc";
import { applyPose, newAnim, setKey } from "../../src/core/anim";
import { rigOf, setRig } from "../../src/core/rig";
import { attachRest } from "../../src/core/charImport";
import { importCharacter } from "../../src/modes/character";
import { autoFitPerson } from "../../src/ui/charEditor";
import { BASE_CHARACTER_SVG } from "../../src/data/baseCharacter";
import { handLibrary, isSpriteSlot, ownSprite, setSprites, spritesFromSvg } from "../../src/core/sprites";
import { geomBox, worldAff } from "../../src/core/geom";
import type { Id, Scene } from "../../src/core/types";

const make = () => { const r = importCharacter({ ...emptyScene(), anim: newAnim() }, BASE_CHARACTER_SVG, "biped"); return { s: attachRest(autoFitPerson(r.scene, r.id!), r.id!).scene, id: r.id! }; };
const part = (s: Scene, id: Id, nm: string) => (s.nodes[id] as unknown as { children: Id[] }).children.find((c) => s.nodes[c].name === nm)!;
const vis = (s: Scene, p: Id, slots: boolean) => subtree(s, p, []).map((q) => s.nodes[q]).filter((n) => n.kind === "shape" && n.visible && isSpriteSlot(n) === slots);
const box = (s: Scene, ns: ReturnType<typeof vis>) => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const n of ns) { if (n.kind !== "shape") continue; const b = geomBox(n.geom), W = worldAff(s, n, false); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y1], [b.x0, b.y1], [b.x1, b.y0]]) { const X = W[0] * x + W[2] * y + W[4], Y = W[1] * x + W[3] * y + W[5]; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); } } return { x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, d: Math.hypot(x1 - x0, y1 - y0) }; };

describe("hand / foot sprites", () => {
  it("the hand sheet: 54 sprites, row by row", () => {
    const L = handLibrary(); expect(L.length).toBe(54); expect(L.every((q) => q.items.length >= 2)).toBe(true);
    for (let i = 1; i < 8; i++) expect(L[i].box.x0).toBeGreaterThan(L[i - 1].box.x0);      // the first row, left to right
    expect(L[8].box.y0).toBeGreaterThan(L[0].box.y0 + 100);
  });
  it("a library hand replaces the drawing at the wrist; 0 brings the drawing back", () => {
    let { s, id } = make(); const hand = part(s, id, "hand_R"), own0 = box(s, vis(s, hand, false)), n0 = vis(s, hand, false).length;
    s = setRig(setSprites(s, hand, (q) => ({ ...q, list: [{ lib: "hands", i: 30 }, { lib: "hands", i: 5 }] })), id, (r) => ({ ...r, sprite: { [hand]: 1 } }));
    expect(vis(s, hand, false).length).toBe(0); const sp = vis(s, hand, true); expect(sp.length).toBe(handLibrary()[30].items.length);
    const b = box(s, sp); expect(b.d).toBeGreaterThan(own0.d * 0.6); expect(b.d).toBeLessThan(own0.d * 1.8); expect(Math.hypot(b.cx - own0.cx, b.cy - own0.cy)).toBeLessThan(own0.d);      // the hand's size, at the wrist
    s = setRig(s, id, (r) => ({ ...r, sprite: { [hand]: 2 } })); expect(vis(s, hand, true).length).toBe(handLibrary()[5].items.length);
    s = setRig(s, id, (r) => ({ ...r, sprite: { [hand]: 0 } })); expect(vis(s, hand, true).length).toBe(0); expect(vis(s, hand, false).length).toBe(n0);
  });
  it("sprite keys switch (hold), never blend", () => {
    let { s, id } = make(); const hand = part(s, id, "hand_R"), list = Array.from({ length: 20 }, (_, i) => ({ lib: "hands" as const, i }));
    s = setSprites(s, hand, (q) => ({ ...q, list }));
    s = setKey(setRig(s, id, (r) => ({ ...r, sprite: { [hand]: 3 } })), id, "rig.p." + hand, 0); s = setKey(setRig(s, id, (r) => ({ ...r, sprite: { [hand]: 17 } })), id, "rig.p." + hand, 10);
    expect(s.anim!.tracks[id]["rig.p." + hand][0].o).toBe("hold");
    expect(rigOf(applyPose(s, 5).nodes[id])!.sprite![hand]).toBe(3); expect(rigOf(applyPose(s, 10).nodes[id])!.sprite![hand]).toBe(17);
  });
  it("the part's own drawing saved as a sprite looks the same; a sheet gives one sprite per group", () => {
    let { s, id } = make(); const foot = part(s, id, "foot_R"), own = ownSprite(s, foot, "Foot 1")!, b0 = box(s, vis(s, foot, false));
    expect(own.local).toBe(true);
    s = setRig(setSprites(s, foot, (q) => ({ ...q, list: [{ own }] })), id, (r) => ({ ...r, sprite: { [foot]: 1 } })); const b1 = box(s, vis(s, foot, true));
    expect(Math.abs(b1.x0 - b0.x0) + Math.abs(b1.y1 - b0.y1) + Math.abs(b1.d - b0.d)).toBeLessThan(0.5);
    const sheet = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100"><g><rect x="0" y="0" width="80" height="90" fill="#f00"/></g><g><circle cx="200" cy="50" r="40" fill="#0f0"/><circle cx="200" cy="50" r="10" fill="#00f"/></g></svg>`;
    const sp = spritesFromSvg(sheet, "Foot"); expect(sp.map((q) => q.items.length)).toEqual([1, 2]); expect(sp[1].name).toBe("Foot 2");
  });
});
