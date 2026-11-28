// Story / node system: script <-> graph, timing, build into keyframes / text / transitions, rebuild clean-up, camera keys
import { describe, expect, it } from "vitest";
import { applyPose, valueAt, CAMK } from "../../src/core/anim";
import { emptyScene, newDoc } from "../../src/core/doc";
import { fromJSON, toJSON } from "../../src/core/serialize";
import { buildStory, parseScript, plan, toScript } from "../../src/core/story";
import type { Scene, ShapeNode } from "../../src/core/types";

const box = (id: string, name: string, x: number, y: number): ShapeNode => ({ id, name, kind: "shape", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 100, h: 100 }, fill: { type: "solid", color: "#e03030" }, stroke: null });
const scene0 = (): Scene => ({ ...emptyScene(), nodes: { F: box("F", "Fox", 200, 700), T: box("T", "Big Tent", 1400, 600) }, root: ["F", "T"], anim: { fps: 24, frames: 48, tracks: {} } });
const SCRIPT = `SHOT "Camp" 3s camera 960 540 zoom 1
  Fox moveTo 1000 700 2s
  then Fox jump 120 0.5s
  at 0.5s SAY Fox "Nice fire!" 2s bubble
  CAMERA zoom 1.4 2s
TRANSITION fade 0.5s
SHOT "Morning" auto show "Big Tent"
  "Big Tent" fadeIn 1s linear
  SAY "Next day..." 1.5s
`;

describe("story", () => {
  it("parses a script into shots, actions and links", () => {
    const { story, errors } = parseScript(SCRIPT, scene0());
    expect(errors).toEqual([]);
    expect(story.nodes.map((n) => n.kind)).toEqual(["shot", "action", "action", "say", "camera", "transition", "shot", "action", "say"]);
    expect(story.links.filter((l) => l.port === "then")).toHaveLength(1);
    expect(story.links.filter((l) => l.port === "next")).toHaveLength(2);
  });
  it("script round trip: graph -> script -> graph gives the same script", () => {
    const a = toScript(parseScript(SCRIPT).story), b = toScript(parseScript(a).story);
    expect(b).toBe(a);
    expect(a).toContain('then Fox jump 120 0.5s');
  });
  it("reports unknown things with line numbers", () => {
    const { errors } = parseScript('Fox moveTo 1 2\nSHOT "a"\n  Fox dance 2s\n  Wolf jump 3', scene0());
    expect(errors[0]).toMatch(/line 1/); expect(errors.some((e) => /line 3/.test(e))).toBe(true); expect(errors.some((e) => /Wolf/.test(e))).toBe(true);
  });
  it("plans times: then starts after the previous end, auto shot length, transition on the cut", () => {
    const P = plan(parseScript(SCRIPT).story);
    expect(P.shots.map((s) => [s.t0, s.t1])).toEqual([[0, 3], [3, 4.5]]);
    const jump = P.items.find((q) => q.node.p.verb === "jump")!; expect([jump.t0, jump.t1]).toEqual([2, 2.5]);
    expect(P.transitions[0].t0).toBeCloseTo(2.75); expect(P.length).toBe(4.5);
  });
  it("builds keyframes, dialogue, camera and transition into the timeline", () => {
    let s = scene0(); s = { ...s, story: parseScript(SCRIPT, s).story };
    const r = buildStory(s); expect(r.errors).toEqual([]); s = r.scene;
    expect(s.anim!.frames).toBe(108);
    const x = s.anim!.tracks.F["t.x"]; expect(valueAt(x, 0)).toBe(200); expect(valueAt(x, 48)).toBe(1000);
    const y = s.anim!.tracks.F["t.y"]; expect(valueAt(y, 54)).toBeLessThan(700); expect(valueAt(y, 60)).toBe(700);
    const bubble = Object.values(s.nodes).find((n) => n.name.startsWith("Bubble:"))!; expect(bubble).toBeTruthy();
    expect(valueAt(s.anim!.tracks[bubble.id].opacity, 5)).toBe(0); expect(valueAt(s.anim!.tracks[bubble.id].opacity, 20)).toBe(1); expect(valueAt(s.anim!.tracks[bubble.id].opacity, 70)).toBe(0);
    expect(valueAt(s.anim!.tracks[CAMK].zoom, 48)).toBeCloseTo(1.4);
    const tr = Object.values(s.nodes).find((n) => n.name.startsWith("Transition"))!; expect(valueAt(s.anim!.tracks[tr.id].opacity, 72)).toBeGreaterThan(0.9);
    // "show Big Tent" only in shot 2: hidden in shot 1
    expect(valueAt(s.anim!.tracks.T.opacity, 10)).toBe(0); expect(valueAt(s.anim!.tracks.T.opacity, 100)).toBe(1);
    expect(s.root[s.root.length - 1]).toBe(tr.id);      // overlays are drawn on top
    expect(applyPose(s, 48).camera.zoom).toBeCloseTo(1.4);
  });
  it("rebuild replaces what the last build wrote and restores the start values", () => {
    let s = scene0(); s = { ...s, story: parseScript(SCRIPT, s).story };
    s = applyPose(buildStory(s).scene, 60);      // the document holds a mid-story pose
    expect(s.nodes.F.t.x).toBe(1000);
    expect(Object.keys(s.nodes).length).toBe(7);      // Fox, Tent + bubble (group, box, text) + caption + transition
    s = { ...s, story: { ...s.story!, ...parseScript('SHOT "One" 2s\n  Fox moveBy 100 0 1s\n', s).story, owned: s.story!.owned, rest: s.story!.rest } };
    s = buildStory(s).scene;
    expect(Object.keys(s.nodes).length).toBe(2);      // the old story's texts / overlays are gone (the new story makes none)
    expect(valueAt(s.anim!.tracks.F["t.x"], 24)).toBe(300);      // from the REST x 200, not the posed 1000
    expect(s.anim!.tracks.T).toBeUndefined(); expect(s.nodes.T.opacity).toBe(1);
    expect(s.anim!.tracks[CAMK]).toBeUndefined();
  });
  it("the story and its built texts survive save + load", () => {
    let s = scene0(); s = buildStory({ ...s, story: parseScript(SCRIPT, s).story }).scene;
    const d = fromJSON(toJSON({ ...newDoc("t"), scene: s })).doc;
    expect(d.scene.story!.nodes).toHaveLength(9); expect(d.scene.story!.owned!.length).toBeGreaterThan(3);
    expect(Object.values(d.scene.nodes).some((n) => n.kind === "shape" && n.geom.type === "text")).toBe(true);
  });
});
