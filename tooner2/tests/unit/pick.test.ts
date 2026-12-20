// Phase 0.5 step 6: picking on a character - click = the part, Alt+click = the character, Ctrl+click = the shape; Tab = one level up
// (shape -> part -> the part on the parent bone ... -> character), Shift+Tab = back down
import { describe, expect, it } from "vitest";
import "../../src/core/rig";
import { useApp } from "../../src/ui/store";
import { addBaseChar, loadBaseChar } from "../../src/modes/baseChars";
import { newDoc, subtree } from "../../src/core/doc";
import { newHistory } from "../../src/core/history";
import { levelUp, pickIds, stepDown, stepUp } from "../../src/ui/pick";
import type { Id } from "../../src/core/types";

const S = () => useApp.getState();
describe("pick any part", () => {
  it("click / Alt / Ctrl and Tab levels on Mia", async () => {
    useApp.setState({ doc: newDoc(), history: newHistory(), frame: 0, selection: [] });
    const r = addBaseChar(S().doc.scene, await loadBaseChar("mia"), 960, 900); S().setScene(r.scene, "add", null, true); S().setFrame(0);
    const sc = S().doc.scene, kids = (sc.nodes[r.id] as { children: Id[] }).children, hand = kids.find((c) => /^hand.?r$/i.test(sc.nodes[c].name))!;
    const shape = subtree(sc, hand, []).find((q) => sc.nodes[q].kind === "shape")!;
    expect(pickIds(sc, shape, {})).toEqual([hand]);
    expect(pickIds(sc, shape, { alt: true })).toEqual([r.id]);
    expect(pickIds(sc, shape, { deep: true })).toEqual([shape]);
    const chain: string[] = []; for (let q: Id | null = hand; q; q = levelUp(sc, q)) chain.push(sc.nodes[q].name);
    expect(chain[0]).toBe(sc.nodes[hand].name); expect(chain[chain.length - 1]).toBe(sc.nodes[r.id].name);
    expect(chain.some((n) => /arm/i.test(n))).toBe(true);
    S().select([hand]); expect(stepUp()).toBe(true); const up1 = S().selection[0]; expect(up1).not.toBe(hand);
    expect(stepDown()).toBe(true); expect(S().selection).toEqual([hand]);
    S().select([r.id]); expect(stepDown()).toBe(true); expect(levelUp(sc, S().selection[0])).toBe(r.id);      // from Mia down toward the hand last clicked
  });
});
