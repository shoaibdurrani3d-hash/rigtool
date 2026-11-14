// Phase 13: the Blender bridge — the story's BLENDER: block (physics rules for Blender) and its parsing.
import { describe, it, expect } from "vitest";
import { parseBlenderRules, splitBlenderBlock } from "../src/story/blender";

const STORY = `STORY: 2
CAST:
  Rusty = assets/rusty_rig.svg
SHOT 1: a
DURATION: 2s

BLENDER:
  - Park: ground
  - Barrel: active | mass: 60kg | shape: cylinder | push: (-8, 0, 0) at 5.4s | bounce: 0.2
  - Rusty: card | mass: 20kg | tumble when hit by Barrel | react: 6.3s | launch: 1.2
`;

describe("Phase 13: BLENDER block", () => {
  it("is taken out of the story before parsing, and kept as rules", () => {
    const { story, rules } = splitBlenderBlock(STORY);
    expect(story).not.toMatch(/BLENDER/);
    expect(story).toMatch(/SHOT 1/);
    expect(rules).toMatch(/Barrel: active/);
  });
  it("a block in the middle keeps the story after it", () => {
    const s = "STORY: 2\nBLENDER:\n  - Park: ground\nSHOT 1: a\nDURATION: 1s\n";
    const { story, rules } = splitBlenderBlock(s);
    expect(story).toMatch(/SHOT 1: a/);
    expect(rules.trim()).toBe("- Park: ground");
  });
  it("a story without one is unchanged", () => {
    expect(splitBlenderBlock("STORY: 2\n").story).toBe("STORY: 2\n");
  });
  it("rules: kind, settings, and 'tumble when hit by'", () => {
    const r = parseBlenderRules(splitBlenderBlock(STORY).rules);
    expect(r.map((q) => [q.who, q.kind])).toEqual([["Park", "ground"], ["Barrel", "active"], ["Rusty", "card"]]);
    expect(r[1].args).toMatchObject({ mass: "60kg", shape: "cylinder", push: "(-8, 0, 0) at 5.4s", bounce: "0.2" });
    expect(r[2].args).toMatchObject({ when: "Barrel", then: "tumble", react: "6.3s", launch: "1.2" });
  });
});
