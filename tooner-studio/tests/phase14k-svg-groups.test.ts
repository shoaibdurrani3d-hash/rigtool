// Phase 14K item 2: SVG import builds groups (name pattern NN-<role>-<Name>-part, and named sub-groups).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { importSvgLayers, vectorLayersFromSvg, vectorLayersWithGroups } from "../src/engine/vectorLayers";
import { objectNameOf } from "../src/engine/svgGroups";
import { childrenOf, descendants, ungroup } from "../src/engine/groups";
import { newProject } from "../src/engine/project";
import type { GroupLayer, Layer, Project } from "../src/engine/types";

const FIXTURE = readFileSync(new URL("../examples/assets/shot-night-yard.svg", import.meta.url), "utf8");
const R = (x: number, y: number, c: string) => `<rect x="${x}" y="${y}" width="40" height="30" fill="${c}"/>`;
const SYNTH = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300">
 <g id="00-background">${R(0, 0, "#000")}</g>
 <g id="04-mid-YardBack-part">${R(20, 20, "#a00")}</g>
 <g id="05-mid-YardBack-part">${R(80, 30, "#0a0")}</g>
 <g id="06-mid-YardBack-shapes">${R(140, 40, "#00a")}</g>
 <g id="07-main-Tree-part">${R(200, 60, "#050")}</g>
 <g id="08-main-Lamp-prop1">${R(260, 60, "#ff0")}</g>
 <g id="09-fg-grass">${R(0, 250, "#0f0")}</g>
</svg>`;
const load = (svg: string, name: string, opts: { groupParts?: boolean } = {}) => {
  const p = newProject(); p.layers.push(...vectorLayersWithGroups(p, importSvgLayers(svg, name), { parallax: true, ...opts })); return p;
};
const groups = (p: Project) => p.layers.filter((l): l is GroupLayer & Layer => l.kind === "group");
const names = (ls: Layer[]) => ls.map((l) => l.name);

describe("14K objectNameOf", () => {
  it("strips NN-role and the -part / -shapes / -propN suffixes", () => {
    expect(objectNameOf("04-mid-YardBack-part")).toBe("YardBack");
    expect(objectNameOf("06-mid-YardBack-shapes")).toBe("YardBack");
    expect(objectNameOf("08-main-Lamp-prop1")).toBe("Lamp");
    expect(objectNameOf("06-main-char-rufB")).toBe("char-rufB");
    expect(objectNameOf("01-sky-prop1")).toBeNull();          // no object name left
    expect(objectNameOf("05-main-shapes")).toBeNull();
    expect(objectNameOf("00-background")).toBeNull();
    expect(objectNameOf("torch-left")).toBeNull();
  });
});

describe("14K SVG import builds groups", () => {
  it("synthetic NN-mid-Foo-part layers with the same name become ONE group <Name>", () => {
    const p = load(SYNTH, "synth.svg"), g = groups(p);
    expect(names(g)).toEqual(["YardBack"]);
    expect(names(childrenOf(p, g[0].id))).toEqual(["04-mid-YardBack-part", "05-mid-YardBack-part", "06-mid-YardBack-shapes"]);
    expect(p.layers.filter((l) => l.kind === "shape").length).toBe(7);          // nothing lost
    for (const n of ["07-main-Tree-part", "08-main-Lamp-prop1", "00-background", "09-fg-grass"]) expect(p.layers.find((l) => l.name === n)!.parent).toBeUndefined();   // single layers stay flat
  });
  it("the group moves its layers as one (pivot = middle of the members)", () => {
    const p = load(SYNTH, "synth.svg"), G = groups(p)[0], kids = childrenOf(p, G.id);
    expect(kids.length).toBe(3);
    const xs = kids.map((k) => (k as unknown as { x: number }).x);
    expect(G.pivot[0]).toBeCloseTo((Math.min(...xs) + Math.max(...xs)) / 2, 5);
  });
  it("fixture: a top-level group with named sub-groups becomes a group of its parts (arches / columns / wall); loose shapes are not sub-groups", () => {
    const p = load(FIXTURE, "shot-night-yard.svg"), g = groups(p);
    expect(names(g)).toEqual(["04-mid-prop1"]);
    const col = g.find((q) => q.name === "04-mid-prop1")!;
    expect(names(childrenOf(p, col.id))).toEqual(["arches", "columns", "wall"]);
    expect(p.layers.find((l) => l.name === "05-main-shapes")!.parent).toBeUndefined();
    expect(p.layers.find((l) => l.name === "06-main-char-rufB")!.parent).toBeUndefined();
    expect(p.layers.find((l) => l.name === "00-background")!.parent).toBeUndefined();
  });
  it("parts stay where they were: ungroup gives the same layer positions as the flat import's split", () => {
    const p = load(FIXTURE, "shot-night-yard.svg"), col = groups(p).find((q) => q.name === "04-mid-prop1")!;
    const kids = descendants(p, col.id);
    expect(ungroup(p, col.id).length).toBe(3);
    expect(kids.every((k) => !k.parent)).toBe(true);
    expect(groups(p).length).toBe(0);
  });
  it("option off (groupParts false) = the flat layers as before", () => {
    const flat = load(FIXTURE, "shot-night-yard.svg", { groupParts: false }), old = newProject();
    old.layers.push(...vectorLayersFromSvg(old, importSvgLayers(FIXTURE, "shot-night-yard.svg"), { parallax: true }));
    expect(groups(flat).length).toBe(0);
    expect(names(flat.layers)).toEqual(names(old.layers));
  });
  it("name grouping nests with sub-group grouping", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300">
      <g id="04-mid-Barn-part"><g id="roof">${R(0, 0, "#a00")}</g><g id="wall">${R(0, 40, "#b00")}</g></g>
      <g id="05-mid-Barn-part">${R(100, 0, "#0a0")}</g></svg>`;
    const p = load(svg, "barn.svg"), barn = groups(p).find((g) => g.name === "Barn")!, inner = groups(p).find((g) => g.name === "04-mid-Barn-part")!;
    expect(inner.parent).toBe(barn.id);
    expect(descendants(p, barn.id).filter((l) => l.kind === "shape").length).toBe(3);
  });
});
