// Character Creator: faces from the Face Creator on every body (C6), shading (C7), the window's pictures, smooth limbs
import { describe, expect, it } from "vitest";
import { emptyScene, subtree } from "../../src/core/doc";
import { applyRigs, rigOf, setRig, SLOTS } from "../../src/core/rig";
import { faceOf, skinOf } from "../../src/core/composer";
import { engine, randomHuman } from "../../src/core/faceCreator";
import { START_BODIES, addBodyChar, applyBody, bodyPictures, bodyRigDef, clone, loadBody, randomBody, rng, saveBody, setFace, setVal } from "../../src/core/bodyCreator";

const bad = /NaN|undefined|Infinity/;
describe("Character Creator: faces and shading", () => {
  it("the 12 start bodies: a Face Creator face, the same skin on face and body, sound drawings and pictures in 5 views and the mirrors", () => {
    for (const st of START_BODIES) { const { scene, id } = addBodyChar(emptyScene(), 0, 0, st.p); expect(faceOf(scene, id), st.n).toBeTruthy(); expect(skinOf(scene, id), st.n).toBe(st.p.skin.toLowerCase());
      for (const v of [0, 45, 90, 180, 270]) { const s = applyRigs(setRig(scene, id, (r) => ({ ...r, view: v }))); for (const q of subtree(s, id)) { const n = s.nodes[q]; if (n.kind === "shape" && n.geom.type === "path") expect(n.geom.d, `${st.n} ${v} ${n.name}`).not.toMatch(bad); } }
      for (const q of bodyPictures(st.p, [0, 45, 90, 135, 180, 315])) { expect(q).not.toMatch(bad); expect(q.length).toBeGreaterThan(2000); } }
  });
  it("shading: flat has none; cel and rim keep the same points in every view, under the lines", () => {
    const P = clone(START_BODIES[8].p), names = (q: typeof P) => bodyRigDef(q).parts.flatMap((p) => p.layers.map((l) => l.name)); expect(names(P).filter((n) => /rim$/.test(n)).length).toBeGreaterThan(4);
    for (const p of bodyRigDef(P).parts) { const i = p.layers.findIndex((l) => / shade$/.test(l.name)), j = p.layers.findIndex((l) => / line$/.test(l.name) && !/^(Neckline|Sole)/.test(l.name)); if (i >= 0) expect(i, p.name).toBeLessThan(j); for (const l of p.layers) expect(new Set(SLOTS.map((v) => l.geo[v]!.sp.map((q) => q.length).join())).size, l.name).toBe(1); }
    setVal(P, "style.shade", "cel"); expect(names(P).some((n) => /rim$/.test(n))).toBe(false); expect(names(P).some((n) => /shade$/.test(n))).toBe(true); setVal(P, "style.shade", "flat"); expect(names(P).some((n) => /(rim|shade)$/.test(n))).toBe(false);
  });
  it("a face from the Face Creator goes on the body and through Save / Open; a bad file cannot bring markup in", () => {
    for (let i = 0; i < 6; i++) { const P = setFace(clone(START_BODIES[i].p), randomHuman(rng(i + 3))), Q = loadBody(saveBody(P)); expect(Q.face).toEqual(P.face); expect(Q.skin).toBe(P.skin); expect(faceOf(...(Object.values(addBodyChar(emptyScene(), 0, 0, Q)) as [never, never]))!.hairStyle).toBe({ ...engine().defaults(), ...P.face }.hairStyle); }
    const X = loadBody(JSON.stringify({ v: 2, body: { preset: "retro", face: { hairCol: '"><img src=x onerror=alert(1)>', hairStyle: "bun", age: 0.5, art_x: "javascript:1" } } })); expect(X.face).toEqual({ hairStyle: "bun", age: 0.5 }); expect(JSON.stringify(X.face)).not.toContain("<");
  });
  it("Apply again with another body and face: one head, same character, random bodies are sound", () => {
    let { scene, id } = addBodyChar(emptyScene(), 10, 20, START_BODIES[4].p); for (let i = 0; i < 6; i++) { scene = applyBody(scene, id, randomBody((["retro", "tvflat", "stylised"] as const)[i % 3], rng(i + 1))); const r = rigOf(scene.nodes[id])!, k = (scene.nodes[id] as unknown as { children: string[] }).children;
      expect(k.filter((q) => scene.nodes[q].name === "head").length).toBe(1); expect(new Set(k)).toEqual(new Set(r.parts.map((p) => p.node))); for (const l of Object.values(r.order!)) for (const q of l!) expect(scene.nodes[q]).toBeTruthy(); for (const o of Object.values(r.vt ?? {})) for (const q of Object.keys(o)) expect(scene.nodes[q]).toBeTruthy(); }
  });
});
