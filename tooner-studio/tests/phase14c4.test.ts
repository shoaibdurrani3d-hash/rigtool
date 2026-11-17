// The AI worker process: a crash in the AI engine must not take the app down.
import { describe, it, expect, afterAll } from "vitest";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const require = createRequire(import.meta.url);
const { createAiHost } = require("../electron/aiHost.cjs");
const { createAi } = require("../electron/ai.cjs");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tooner-host-"));
createAi({ modelsDir: dir }).adopt("depth", path.join(__dirname, "fixtures/depth_standin.onnx"));
const host = createAiHost({ modelsDir: dir, providers: [["cpu"]], env: { TOONER_AI_TEST: "1" }, execPath: process.execPath });
afterAll(() => host.stop());
const feeds = (v: number) => ({ pixel_values: { type: "float32", dims: [1, 3, 14, 14], data: new Float32Array(3 * 196).fill(v) } });

describe("AI worker process", () => {
  it("runs a model in the worker and sends tensors back", async () => {
    const r = await host.run("depth", feeds(0.5));
    expect(r.outputs.predicted_depth.dims).toEqual([1, 14, 14]); expect(new Float32Array(r.outputs.predicted_depth.data)[0]).toBeCloseTo(0.5, 5);
  }, 30000);
  it("reads the model's input and output names", async () => {
    expect((await host.info("depth")).inputNames).toEqual(["pixel_values"]);
  }, 30000);
  it("a crash of the engine does not take this process down: the error says so, and the next job works", async () => {
    await expect(host.crashTest()).rejects.toThrow(/AI engine stopped/);
    expect(process.pid).toBeGreaterThan(0);                       // (we are still here)
    const r = await host.run("depth", feeds(0.25));                // a fresh worker is started on demand
    expect(new Float32Array(r.outputs.predicted_depth.data)[0]).toBeCloseTo(0.25, 5);
  }, 30000);
  it("a bad request is reported as an error, not a crash", async () => {
    await expect(host.run("inpaint", {})).rejects.toThrow(/not downloaded/);
    const r = await host.run("depth", feeds(0.1)); expect(r.outputs.predicted_depth).toBeTruthy();
  }, 30000);
});
describe("LaMa always runs on the CPU", () => {
  it("is marked cpu-only so DirectML is never tried", () => {
    const { MODELS } = require("../electron/ai.cjs");
    expect(MODELS.inpaint.cpu).toBe(true); expect(MODELS.depth.cpu).toBeFalsy();
  });
});
