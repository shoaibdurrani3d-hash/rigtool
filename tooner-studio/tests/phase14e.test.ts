// Export quality: anti-aliasing, motion blur and video quality presets.
import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";
import { accumulate, resolve, shutterTimes } from "../src/engine/renderHQ";
const require = createRequire(import.meta.url);
const { qualityArgs, PRESETS } = require("../electron/exportQuality.cjs");

describe("Export quality: motion blur timing", () => {
  it("one sample is just the frame's own time", () => { expect(shutterTimes(1, 30, 1)).toEqual([1]); });
  it("k samples are spread evenly across the shutter, centred on the frame time", () => {
    const t = shutterTimes(2, 25, 4, 0.5);
    expect(t.length).toBe(4);
    expect(t.reduce((a, b) => a + b, 0) / 4).toBeCloseTo(2, 9);                    // centred
    expect(t[3] - t[0]).toBeCloseTo((3 / 4) * (0.5 / 25), 9);                     // spread over 3/4 of the open shutter between first and last sample centre
    for (let i = 1; i < 4; i++) expect(t[i]).toBeGreaterThan(t[i - 1]);
  });
  it("a wider shutter spreads the samples further (more blur)", () => {
    const a = shutterTimes(0, 30, 8, 0.25), b = shutterTimes(0, 30, 8, 1);
    expect(b[7] - b[0]).toBeGreaterThan(a[7] - a[0]);
  });
});
describe("Export quality: averaging the samples", () => {
  const px = (r: number, g: number, b: number, a: number) => Uint8ClampedArray.from([r, g, b, a]);
  it("two opaque colours average to the middle colour", () => {
    const acc = new Float32Array(4); accumulate(acc, px(200, 0, 0, 255)); accumulate(acc, px(0, 100, 0, 255));
    const out = new Uint8ClampedArray(4); resolve(acc, 2, out);
    expect(Array.from(out)).toEqual([100, 50, 0, 255]);
  });
  it("a pixel covered in only one of two samples ends half transparent, with its own colour (no dark fringe)", () => {
    const acc = new Float32Array(4); accumulate(acc, px(255, 0, 0, 255)); accumulate(acc, px(0, 0, 0, 0));
    const out = new Uint8ClampedArray(4); resolve(acc, 2, out);
    expect(out[3]).toBe(128); expect(out[0]).toBe(255);                              // red, half see-through, not dimmed to dark red
  });
  it("a pixel empty in every sample stays empty", () => {
    const acc = new Float32Array(4); accumulate(acc, px(9, 9, 9, 0)); const out = new Uint8ClampedArray(4).fill(7); resolve(acc, 1, out);
    expect(Array.from(out)).toEqual([0, 0, 0, 0]);
  });
});
describe("Export quality: video encoder presets", () => {
  it("mp4: higher quality = a lower CRF, and always tuned for flat-colour cartoons", () => {
    const crf = (q: string) => Number(qualityArgs({ quality: q }, "mp4")[qualityArgs({ quality: q }, "mp4").indexOf("-crf") + 1]);
    expect(crf("standard")).toBeGreaterThan(crf("high")); expect(crf("high")).toBeGreaterThan(crf("max"));
    for (const q of Object.keys(PRESETS)) { const a = qualityArgs({ quality: q }, "mp4"); expect(a).toContain("animation"); expect(a).toContain("yuv420p"); }
  });
  it("an unknown or missing quality falls back to High", () => {
    expect(qualityArgs({}, "mp4")).toEqual(qualityArgs({ quality: "high" }, "mp4")); expect(qualityArgs({ quality: "weird" }, "mp4")).toEqual(qualityArgs({ quality: "high" }, "mp4"));
  });
  it("webm keeps transparency; prores and gif are left to their own settings", () => {
    expect(qualityArgs({ quality: "high", transparent: true }, "webm")).toContain("yuva420p"); expect(qualityArgs({ quality: "high", transparent: false }, "webm")).toContain("yuv420p");
    expect(qualityArgs({}, "prores")).toBeNull(); expect(qualityArgs({}, "gif")).toBeNull();
  });
});
