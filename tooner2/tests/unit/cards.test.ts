// Round 7 phase 7c: cards, boards, meters, tokens
import { describe, expect, it } from "vitest";
import { emptyScene, addNodes } from "../../src/core/doc";
import { CARD_KINDS, buildCard, cardOf, defaultCard, makeCard, meterAt, meterLabel, setCard, switchKind, appearOf } from "../../src/core/cards";
import { tmOf } from "../../src/core/textmotion";
import type { Scene } from "../../src/core/types";

describe("cards", () => {
  it("every kind builds parts with parents inside the card", () => {
    for (const k of CARD_KINDS) { const o = buildCard(defaultCard(k.v), "g"); expect(o.kids.length).toBeGreaterThan(0); const ids = new Set(o.nodes.map((n) => n.id)); for (const n of o.nodes) expect(n.parent === "g" || ids.has(n.parent!)).toBe(true); }
  });
  it("checklist items appear one after another; ticks draw on; text blocks follow", () => {
    const sp = { ...defaultCard("checklist"), anim: { ...defaultCard("checklist").anim, at: 10, stagger: 12 } }, o = buildCard(sp, "g");
    const boxes = o.nodes.filter((n) => n.name === "box").map((n) => appearOf(n)!.at); expect(boxes.length).toBe(3); expect(boxes[1] - boxes[0]).toBe(12);
    const ticks = o.nodes.filter((n) => n.name === "tick"); expect(ticks.length).toBe(2);      // the third item is not ticked
    expect(o.nodes.filter((n) => tmOf(n)).length).toBeGreaterThanOrEqual(5);
  });
  it("meters: values over time, labels; a stats row per item", () => {
    expect(meterAt([{ f: 0, v: 0 }, { f: 10, v: 1 }], 5)).toBeCloseTo(0.5); expect(meterAt([{ f: 0, v: 0.2 }], 50)).toBe(0.2);
    expect(meterLabel(0.6, "value", 5)).toBe("3 / 5"); expect(meterLabel(0.42, "%", 100)).toBe("42%");
    const o = buildCard(defaultCard("stats"), "g"); expect(o.nodes.filter((n) => n.name === "meter fill").length).toBe(3);
  });
  it("poll / chain tokens show an object; setCard rebuilds inside the same group; switching kind", () => {
    const sp = { ...defaultCard("poll"), items: [{ text: "A", art: "hero" }, { text: "B" }] }, o = buildCard(sp, "g");
    expect(o.nodes.filter((n) => (n.extra as { cardu?: { role: string; ref: string } } | undefined)?.cardu?.ref === "hero").length).toBe(1);
    const { group, nodes } = makeCard(defaultCard("parchment"), 0, 0); let s: Scene = addNodes(emptyScene(), [group]); s = { ...s, nodes: { ...s.nodes, ...Object.fromEntries(nodes.map((n) => [n.id, n])) } };
    s = setCard(s, group.id, { title: "New title" }); expect(cardOf(s.nodes[group.id])!.title).toBe("New title");
    const reach = new Set<string>(); const walk = (id: string) => { reach.add(id); const n = s.nodes[id]; if (n.kind === "group") n.children.forEach(walk); }; s.root.forEach(walk);
    expect(Object.keys(s.nodes).filter((id) => !reach.has(id))).toEqual([]);      // the old parts are gone, nothing orphaned
    expect(switchKind(cardOf(s.nodes[group.id])!, "meter").kind).toBe("meter");
  });
});
