// 📚 the big library (public/motions): about 3,000 clips in packs; the index and every pack fit together, a clip reads out right and opens on a character
import { describe, expect, it } from "vitest";
// @ts-ignore (node modules: the app has no node types)
import * as fs from "fs";
// @ts-ignore
import * as path from "path";
import { bigClip, bigReader, bigThumb, loadBig } from "../../src/core/bigLib";
import { recordedOf } from "../../src/core/recorded";
import { M3_DEFAULT } from "../../src/core/motion3d";
import { bakeMClip } from "../../src/core/motionClipOps";
import { newAnim } from "../../src/core/anim";
import { emptyScene } from "../../src/core/doc";
import { addBody } from "../../src/core/bodyMaker/scene";
import { newSpec } from "../../src/core/bodyMaker/styles";
declare const __dirname: string;
const DIR = path.join(__dirname, "..", "..", "public", "motions"); bigReader(async (n) => new Uint8Array(fs.readFileSync(path.join(DIR, n))));
describe("the big library", () => {
  it("about 3,000 motions, every name once, each kind filled, every place in a pack known", async () => {
    const L = await loadBig(); expect(L.length).toBeGreaterThan(2900); expect(new Set(L.map((m) => m.id)).size).toBe(L.length); expect(new Set(L.map((m) => m.name)).size).toBe(L.length); expect(new Set(L.map((m) => m.cat)).size).toBeGreaterThan(15);
    for (const m of L) { expect(m.name.length).toBeGreaterThan(1); expect(m.pic.length).toBe(72); expect(m.n).toBeGreaterThan(9); if (m.step === 2) expect(m.n % 2).toBe(1); }
    expect(bigThumb(L[0])).toContain("svg");
  });
  it("one clip of every pack: real bone lengths in every frame, no jumps, the body on the ground", async () => {
    const L = await loadBig(), P = [...new Set(L.map((m) => m.pack))].map((k) => L.filter((m) => m.pack === k)).map((l) => l[Math.floor(l.length / 2)]);
    for (const m of P) { const c = (await bigClip(m.id))!; expect(recordedOf(m.id)).toBe(c); const at = (k: string, f: number) => c.j[k].slice(f * 3, f * 3 + 3), len = (a: string, b: string, f: number) => Math.hypot(...at(a, f).map((v, i) => v - at(b, f)[i]));
      expect(c.j.tL2.length).toBe(c.n * 3); expect(c.look!.length).toBe(c.n);
      for (const [a, b] of [["hR", "kR"], ["kL", "aL"], ["eR", "wR"]]) { const l0 = len(a, b, 0); expect(l0, m.name).toBeGreaterThan(12); for (let f = 0; f < c.n; f++) expect(Math.abs(len(a, b, f) - l0), `${m.name} ${a}${b} ${f}`).toBeLessThan(4); }
      let low = 1e9; for (let f = 0; f < c.n; f++) low = Math.min(low, at("tR2", f)[1], at("tL2", f)[1]); expect(Math.abs(low), m.name).toBeLessThan(25); }
  });
  it("a clip opens on a character as a motion clip; an unknown id gives nothing", async () => {
    const L = await loadBig(), c = (await bigClip(L.find((m) => /^Zombie: run$/.test(m.name))!.id))!, b = addBody({ ...emptyScene(), anim: newAnim() }, newSpec("comic"), 960, 900), m = bakeMClip(b.scene, b.id, { kind: "bvh", clip: c }, { kind: "bvh", id: c.id, name: c.name }, { ...M3_DEFAULT, proj: 45, loops: 1, blend: 0, start: 0 }, 0, c.name)!;
    expect(m.len).toBeGreaterThan(8); expect(c.loop).toBe(1); expect(await bigClip("rec_nothing")).toBeNull();
  });
});
