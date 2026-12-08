// A raster worker: turns shape jobs into batch bitmaps off the main thread, so drawing and editing stay smooth.
import { rasterBatch, type RasterJob } from "./raster";
import { loadTexture } from "../core/geom";
import { loadTipImg } from "../core/brushEngine";
import type { Texture } from "../core/types";
import { loadBuiltinFonts, loadUserFont } from "../core/fonts";

const wfonts = (self as unknown as { fonts?: { add(f: FontFace): void } }).fonts;
const loading: Promise<void>[] = wfonts ? [loadBuiltinFonts(wfonts)] : [];      // fonts + textures arrive before the jobs that use them (same message order)
self.onmessage = async (e: MessageEvent<{ jobs?: RasterJob[]; tex?: Texture; font?: { family: string; data: string } }>) => {
  if (e.data.tex) { loading.push(loadTexture(e.data.tex)); return; }
  if (e.data.font) { if (wfonts) loading.push(loadUserFont(wfonts, e.data.font.family, e.data.font.data)); return; }
  await Promise.all(loading);
  let jobs = e.data.jobs ?? [];
  await Promise.all(jobs.map((j) => loadTipImg(j.stroke?.brush?.r.tipImg)));      // BR2b: picture tips decoded here first
  while (jobs.length) {
    try {
      const { res, used } = rasterBatch(jobs);
      (self as unknown as Worker).postMessage(res, res.bmp ? [res.bmp] : []);
      jobs = jobs.slice(Math.max(1, used));
    } catch (err) {
      (self as unknown as Worker).postMessage({ bmp: null, W: 0, H: 0, items: [], empty: jobs.map((j) => j.key), error: String(err) });
      jobs = [];
    }
  }
};
