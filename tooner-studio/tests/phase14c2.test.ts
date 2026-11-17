// Phase 14C stage 2: the offline AI runner (electron/ai.cjs) with stand-in ONNX models.
import { describe, it, expect, beforeAll } from "vitest";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const require = createRequire(import.meta.url);
const { createAi, defaultProviders, MODELS } = require("../electron/ai.cjs");
const ort = require("onnxruntime-node");

let ai: ReturnType<typeof createAi>, dir: string;
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "tooner-models-"));
  ai = createAi({ modelsDir: dir, ort, providers: [["cpu"]] });
});

describe("Phase 14C stage 2: AI runner", () => {
  it("lists the models, none present yet", () => {
    const s = ai.status();
    expect(s.map((m: { name: string }) => m.name).sort()).toEqual(["depth", "inpaint"]);
    expect(s.every((m: { present: boolean }) => !m.present)).toBe(true);
  });
  it("refuses to run a model that is not there, in plain words", async () => {
    await expect(ai.run("depth", {})).rejects.toThrow(/not downloaded/);
  });
  it("adopts a model file picked from disk, then reports it", () => {
    const st = ai.adopt("depth", path.join(__dirname, "fixtures/depth_standin.onnx"));
    expect(st.name).toBe("depth"); expect(fs.existsSync(path.join(dir, MODELS.depth.file))).toBe(true);
  });
  it("reads input / output names from the file", async () => {
    const i = await ai.info("depth");
    expect(i.inputNames).toEqual(["pixel_values"]); expect(i.outputNames).toEqual(["predicted_depth"]);
  });
  it("runs a model: tensors in, tensors out", async () => {
    const H = 28, W = 42, data = new Float32Array(3 * H * W);
    for (let c = 0; c < 3; c++) for (let i = 0; i < H * W; i++) data[c * H * W + i] = c === 0 ? 0.9 : c === 1 ? 0.3 : 0.6;     // mean = 0.6
    const r = await ai.run("depth", { pixel_values: { type: "float32", dims: [1, 3, H, W], data } });
    const o = r.outputs.predicted_depth; expect(o.dims).toEqual([1, H, W]);
    const f = new Float32Array(o.data); expect(f.length).toBe(H * W); expect(f[0]).toBeCloseTo(0.6, 5);
    expect(r.provider).toBe("cpu");
  });
  it("the inpaint stand-in keeps the picture outside the mask and paints inside it", async () => {
    ai.adopt("inpaint", path.join(__dirname, "fixtures/inpaint_standin.onnx"));
    const N = 512 * 512, img = new Float32Array(3 * N).fill(0.5), mask = new Float32Array(N); mask[100 * 512 + 100] = 1;
    const r = await ai.run("inpaint", { image: { type: "float32", dims: [1, 3, 512, 512], data: img }, mask: { type: "float32", dims: [1, 1, 512, 512], data: mask } });
    const o = new Float32Array(r.outputs.output.data);
    expect(o[0]).toBeCloseTo(127.5, 3);                        // outside the mask: the picture (x255)
    expect(o[100 * 512 + 100]).toBeCloseTo(128, 3);            // inside: the stand-in's grey
  });
  it("picks DirectML first on Windows, CPU last everywhere", () => {
    expect(defaultProviders("win32")[0]).toEqual(["dml"]);
    for (const p of ["win32", "linux", "darwin"]) { const l = defaultProviders(p); expect(l[l.length - 1]).toEqual(["cpu"]); }
  });
  it("falls back to CPU when a provider is unavailable", async () => {
    const a2 = createAi({ modelsDir: dir, ort, providers: [["dml"], ["cpu"]] });     // no DirectML on this machine
    const i = await a2.info("depth"); expect(i.provider).toBe("cpu");
  });
});
