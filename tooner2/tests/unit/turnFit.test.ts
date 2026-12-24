// Colour pieces stay on their outline while turning (owner 2026-12-23: "ghost outlines"): between the drawn views every drawing is blended
// point by point, so a piece that is its outline's own points blends exactly with it; a separately sampled piece drifted off it.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { PRESETS, START_BODIES, addBodyChar } from "../../src/core/bodyCreator";
import { geomAt, type Views } from "../../src/core/rig";
import { parseD } from "../../src/core/paths";
import type { Scene, SceneNode } from "../../src/core/types";

const pts = (d: string) => parseD(d).flatMap((s) => s.nodes.map((n) => [n.x, n.y] as [number, number]));
const kids = (s: Scene, id: string) => (s.nodes[id] as SceneNode & { children: string[] }).children;
describe("colour pieces blend with their outline at every angle", () => {
  it("every point of a part's outline is a point of one of its colour pieces at in-between angles (arms, legs, torso, shoes)", () => {
    const bodies = [PRESETS.stylised, PRESETS.retro, ...START_BODIES.filter((b) => ["Lena", "Vee", "Pip"].includes(b.n) || b.p.top.sleeve > 0.9).map((b) => b.p)];
    for (const P of bodies) {
      const { scene, id } = addBodyChar(emptyScene(), 0, 0, P);
      for (const g of kids(scene, id)) {
        const shapes = kids(scene, g).map((c) => scene.nodes[c]).filter((n) => (n.extra as { views?: Views })?.views);
        const line = shapes.find((n) => /^(Arm|Leg) [RL] line$|^Torso line$|^Shoe [RL] line$/.test(n.name)); if (!line) continue;
        const fills = shapes.filter((n) => /^(Arm [RL] skin|Sleeve [RL]|Leg [RL] skin|Trousers [RL]|Shorts [RL]|Top|Bottom|Shoe [RL]|Sole [RL])$/.test(n.name));
        for (let a = 5; a < 180; a += 10) {
          const L = pts((geomAt((line.extra as { views: Views }).views, a) as { d: string }).d), F = fills.flatMap((f) => pts((geomAt((f.extra as { views: Views }).views, a) as { d: string }).d));
          const worst = L.reduce((m, p) => Math.max(m, F.reduce((b, q) => Math.min(b, Math.hypot(p[0] - q[0], p[1] - q[1])), 1e9)), 0);
          expect(worst, `${P.name} ${line.name} at ${a}`).toBeLessThan(0.05);
        }
      }
    }
  });
});
