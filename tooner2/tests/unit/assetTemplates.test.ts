// Round 8f: category asset templates -> Save as SVG (layers) -> import -> layer switches in the generator
import { describe, expect, it } from "vitest";
import { ASSET_TEMPLATES, buildAssetTemplate, isGuide } from "../../src/gen/assetTemplates";
import { sceneToSVG } from "../../src/gen/svgExport";
import { svgToParts } from "../../src/gen/svg";
import { assetFromSVG, buildUser, layerNames, layerState } from "../../src/gen/library";

const want: Record<string, string[]> = {
  "tpl-road": ["plain road", "dirt", "debris"], "tpl-mountains": ["plain mountain", "grass", "dirt", "snow"],
};
describe("asset templates", () => {
  it("one per category asked for, each with named layers from the plain base up, and locked guides", () => {
    expect(new Set(ASSET_TEMPLATES.map((t) => t.label))).toEqual(new Set(["House", "Road", "Mountains", "Lake & water", "Grass", "Trees", "Plants", "Props"]));
    for (const t of ASSET_TEMPLATES) {
      const s = buildAssetTemplate(t).scene, groups = s.root.map((id) => s.nodes[id]);
      expect(groups.length).toBeGreaterThanOrEqual(4); expect(isGuide(groups[groups.length - 1])).toBe(true); expect(groups[groups.length - 1].locked).toBe(true);
      for (const g of groups.slice(0, -1)) expect(g.kind === "group" && g.children.length).toBeGreaterThan(0);
      expect(s.frame.w).toBe(t.w); expect(s.assetTemplate?.cat).toBe(t.cat);
      if (want[t.id]) expect(groups.slice(0, -1).map((g) => g.name)).toEqual(want[t.id]);
    }
  });
  it("Save as SVG: a <g> per layer, hidden layers marked, guides left out; importing gives the same layers back", () => {
    const t = ASSET_TEMPLATES.find((q) => q.id === "tpl-trees")!, s = buildAssetTemplate(t).scene, out = sceneToSVG(s);
    expect(out.layers).toEqual(["trunk & branches", "summer leaves", "autumn leaves", "snow", "blossoms"]);
    expect(out.svg).not.toContain("Base line"); expect(out.svg).toContain('data-t2-hidden="1"'); expect(out.svg).toContain('data-t2-cat="trees"');
    const r = svgToParts(out.svg);
    expect([...new Set(r.parts.map((p) => p.layer))]).toEqual(out.layers);
    expect(r.hidden).toEqual(["autumn leaves", "snow", "blossoms"]); expect(r.cat).toBe("trees");
    expect(r.parts.length).toBe(out.shapes);
    const grad = svgToParts(sceneToSVG(buildAssetTemplate(ASSET_TEMPLATES.find((q) => q.id === "tpl-water")!).scene).svg).parts.find((p) => p.name === "Water")!;
    expect(grad.fill?.type).toBe("linear");      // gradients survive
  });
  it("the imported asset: hidden layers start off, each layer On / Off / Mix", () => {
    const s = buildAssetTemplate(ASSET_TEMPLATES.find((q) => q.id === "tpl-trees")!).scene, { asset } = assetFromSVG("My tree", sceneToSVG(s).svg);
    expect(asset.cat).toBe("trees"); expect(asset.offLayers).toEqual(["autumn leaves", "snow", "blossoms"]);
    expect(layerNames(asset)).toHaveLength(5); expect(layerState(asset, {}, "snow")).toBe("off"); expect(layerState(asset, { "lay:snow": "on" }, "snow")).toBe("on");
    let seed = 3; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const ctx = (opts: Record<string, string>) => ({ size: 200, w: 0, h: 0, colors: [], opts, layer: 0, layers: 1, variation: 0 });
    const layersIn = (opts: Record<string, string>) => new Set(buildUser(asset, r, ctx(opts)).parts.map((p) => p.layer));
    expect([...layersIn({})]).toEqual(["trunk & branches", "summer leaves"]);
    expect(layersIn({ "lay:summer leaves": "off", "lay:autumn leaves": "on" }).has("autumn leaves")).toBe(true);
    const mixed = Array.from({ length: 30 }, () => layersIn({ "lay:snow": "mix" }).has("snow")); expect(mixed.some(Boolean) && !mixed.every(Boolean)).toBe(true);
  });
});
