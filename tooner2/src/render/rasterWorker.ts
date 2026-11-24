// A raster worker: turns shape jobs into batch bitmaps off the main thread, so drawing and editing stay smooth.
import { rasterBatch, type RasterJob } from "./raster";

self.onmessage = (e: MessageEvent<{ jobs: RasterJob[] }>) => {
  let jobs = e.data.jobs;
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
