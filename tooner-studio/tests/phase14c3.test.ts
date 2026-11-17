// Phase 14C stage 2: depth bands, auto split, and the model steps (with stand-in ONNX models through the real runtime).
import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { autoSplit, splitDepthBands } from "../src/engine/autosplit";
import { aiFiller, depthInputSize, estimateDepth, holeComponents, inpaintWindow, normalizeDepth, runnerFrom, type Runner } from "../src/engine/aiModels";
import { cropPix, resizeChannels, toCHW } from "../src/engine/imageops";
import type { Pix } from "../src/engine/cutout";
const require = createRequire(import.meta.url);
const { createAi } = require("../electron/ai.cjs");

const W = 120, H = 80;
// a scene: sky (far) on top, hills (mid), a tree and a hut (near)
function scene() {
  const d = new Uint8ClampedArray(W * H * 4), depth = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; let rgb = [120 + y, 180, 240], z = 0.05 + (y / H) * 0.05;
    if (y > 45) { rgb = [60, 140 + (x % 7), 70]; z = 0.45; }
    if (x > 20 && x < 40 && y > 15 && y < 70) { rgb = [110, 70, 30]; z = 0.9; }
    if (x > 80 && x < 105 && y > 35 && y < 75) { rgb = [200, 60, 40]; z = 0.92; }
    d[i * 4] = rgb[0]; d[i * 4 + 1] = rgb[1]; d[i * 4 + 2] = rgb[2]; d[i * 4 + 3] = 255; depth[i] = z;
  }
  return { pix: { data: d, width: W, height: H } as Pix, depth };
}

describe("Phase 14C stage 2: depth bands", () => {
  it("finds the sky / hills / near objects as three bands, far = 0", () => {
    const { depth } = scene(), b = splitDepthBands(depth, W, H, 3);
    expect(b.labels[5 * W + 60]).toBe(0);          // sky
    expect(b.labels[60 * W + 60]).toBe(1);         // hills
    expect(b.labels[40 * W + 30]).toBe(2);         // tree
    expect(b.labels[50 * W + 90]).toBe(2);         // hut
    expect(b.cuts.length).toBe(2); expect(b.counts.reduce((a, c) => a + c, 0)).toBe(W * H);
  });
  it("merges tiny islands into what surrounds them", () => {
    const { depth } = scene(); for (let y = 10; y < 12; y++) for (let x = 60; x < 62; x++) depth[y * W + x] = 0.9;
    const b = splitDepthBands(depth, W, H, 3, { minArea: 0.01 });
    expect(b.labels[10 * W + 60]).toBe(0);
  });
  it("asks for at least 2 and at most 8 bands", () => {
    const { depth } = scene();
    expect(splitDepthBands(depth, W, H, 1).counts.length).toBe(2); expect(splitDepthBands(depth, W, H, 20).counts.length).toBeLessThanOrEqual(8);
  });
});

describe("Phase 14C stage 2: auto split", () => {
  it("stacked back together at rest, the layers equal the original picture", async () => {
    const { pix, depth } = scene(), r = await autoSplit(pix, depth, { bands: 3, grow: 2, feather: 0, clean: false });
    expect(r.layers.map((l) => l.name)).toEqual(["Far", "Middle", "Near"]);
    const out = new Float32Array(W * H * 3);
    for (const l of r.layers) for (let i = 0; i < W * H; i++) { const a = l.pix.data[i * 4 + 3] / 255; for (let c = 0; c < 3; c++) out[i * 3 + c] = out[i * 3 + c] * (1 - a) + l.pix.data[i * 4 + c] * a; }
    let worst = 0; for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(out[i * 3 + c] - pix.data[i * 4 + c]));
    expect(worst).toBeLessThan(2);
  });
  it("depths grow from far to near, the nearest layers have holes filled behind them", async () => {
    const { pix, depth } = scene(), r = await autoSplit(pix, depth, { bands: 3, grow: 2 });
    expect(r.layers[0].depth).toBeLessThan(r.layers[1].depth); expect(r.layers[1].depth).toBeLessThan(r.layers[2].depth);
    const bg = r.layers[0].pix, i = (40 * W + 30) * 4;           // where the tree stood
    expect(bg.data[i + 3]).toBe(255); expect(bg.data[i]).not.toBe(110);   // filled, no longer tree brown
  });
  it("reports progress", async () => {
    const { pix, depth } = scene(), steps: string[] = [];
    await autoSplit(pix, depth, { bands: 3, onStep: (_d, _t, w) => steps.push(w) });
    expect(steps[0]).toMatch(/Cutting out/); expect(steps[steps.length - 1]).toBe("Done");
  });
});

describe("Phase 14C stage 2: model plumbing", () => {
  it("depth input sizes are multiples of 14, long side about 770", () => {
    const [w, h] = depthInputSize(2048, 1152); expect(w % 14).toBe(0); expect(h % 14).toBe(0); expect(Math.max(w, h)).toBeGreaterThan(740); expect(Math.max(w, h)).toBeLessThan(800);
    expect(depthInputSize(10, 10)[0]).toBeGreaterThanOrEqual(14);
  });
  it("normalizeDepth stretches to 0..1", () => {
    const n = normalizeDepth(Float32Array.from({ length: 100 }, (_, i) => 5 + i * 0.5));
    expect(Math.min(...n)).toBe(0); expect(Math.max(...n)).toBe(1);
  });
  it("resize and tensor helpers", () => {
    const r = resizeChannels(Float32Array.from([0, 10, 20, 30]), 2, 2, 1, 4, 4); expect(r.length).toBe(16); expect(r[0]).toBe(0); expect(r[15]).toBe(30);
    const p: Pix = { data: Uint8ClampedArray.from([255, 0, 0, 255, 0, 255, 0, 255]), width: 2, height: 1 };
    expect(Array.from(toCHW(p))).toEqual([1, 0, 0, 1, 0, 0]);
    expect(cropPix(p, 1, 0, 1, 1).data[1]).toBe(255);
  });
  it("hole components and the window shown to the inpainting model", () => {
    const h = new Uint8Array(100 * 100); for (let y = 10; y < 20; y++) for (let x = 10; x < 20; x++) h[y * 100 + x] = 1; h[80 * 100 + 80] = 1;
    const c = holeComponents(h, 100, 100); expect(c.length).toBe(2); expect(c[0].area).toBe(100);
    const w = inpaintWindow(c[0], 400, 300)!; expect(w.x).toBeGreaterThanOrEqual(0); expect(w.x + w.side).toBeLessThanOrEqual(400); expect(w.y + w.side).toBeLessThanOrEqual(300);
    expect(w.x).toBeLessThanOrEqual(10); expect(w.x + w.side).toBeGreaterThanOrEqual(20);
    expect(inpaintWindow({ x0: 0, y0: 0, x1: 399, y1: 299 }, 400, 300)).toBeNull();     // the hole is the whole picture
  });

  // the real runtime with stand-in models
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tooner-m-")), ai = createAi({ modelsDir: dir, ort: () => require("onnxruntime-node"), providers: [["cpu"]] });
  ai.adopt("depth", path.join(__dirname, "fixtures/depth_standin.onnx")); ai.adopt("inpaint", path.join(__dirname, "fixtures/inpaint_standin.onnx"));
  const bridgeLike = { run: async (n: string, f: unknown) => ({ ok: true, value: await ai.run(n, f) }), info: async (n: string) => ({ ok: true, value: await ai.info(n) }) };
  const { run, info } = runnerFrom(bridgeLike as never);

  it("estimateDepth: picture -> model -> a depth map the size of the picture", async () => {
    const { pix } = scene(), io = await info("depth"), d = await estimateDepth(pix, run as Runner, io);
    expect(d.length).toBe(W * H); expect(Math.max(...d)).toBeLessThanOrEqual(1); expect(Math.min(...d)).toBeGreaterThanOrEqual(0);
    expect(new Set(Array.from(d, (v) => Math.round(v * 10))).size).toBeGreaterThan(2);     // not a flat map
  });
  it("AI fill: the model paints the hole, the rest of the picture is untouched", async () => {
    const { pix } = scene(), io = await info("inpaint"), hole = new Uint8Array(W * H); for (let y = 20; y < 40; y++) for (let x = 50; x < 70; x++) hole[y * W + x] = 1;
    const out = await aiFiller(run as Runner, io)(pix, hole);
    const inside = (30 * W + 60) * 4, outside = (5 * W + 5) * 4;
    expect(Math.abs(out.data[inside] - 128)).toBeLessThan(2);                  // the stand-in paints mid grey
    expect([out.data[outside], out.data[outside + 1], out.data[outside + 2]]).toEqual([pix.data[outside], pix.data[outside + 1], pix.data[outside + 2]].map((v) => Math.round(v)));
  });
  it("autoSplit with the AI fill", async () => {
    const { pix, depth } = scene(), io = await info("inpaint"), r = await autoSplit(pix, depth, { bands: 3, fill: "ai", aiFill: aiFiller(run as Runner, io) });
    expect(r.layers.length).toBe(3);
    const bg = r.layers[0].pix, i = (40 * W + 30) * 4; expect(Math.abs(bg.data[i] - 128)).toBeLessThan(3);
  });
  it("clean edges: a piece covers nothing outside its hole, and carries no pale rim", async () => {
    const { pix, depth } = scene(), r = await autoSplit(pix, depth, { bands: 3, grow: 2, feather: 1, shrink: 1, clean: true });
    const tree = r.layers[2].pix;
    let rim = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (tree.data[i + 3] > 40 && tree.data[i + 2] > 200) rim++; }    // blue-ish (sky) pixels with real opacity
    expect(rim).toBe(0);
  });
});
