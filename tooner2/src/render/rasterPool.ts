// A small pool of raster workers (created on first use, at most 4). Jobs are de-duplicated by key and sent in chunks, so results stream in
// while the rest is still being drawn; each chunk comes back as one batch bitmap.
import { rasterBatch, type BatchResult, type RasterJob } from "./raster";
import type { Texture } from "../core/types";

const CHUNK = 64;
export class RasterPool {
  private workers: Worker[] = [];
  private next = 0;
  private pending = new Set<string>();
  private waiters: (() => void)[] = [];
  private texs: Texture[] = [];
  private fonts: { family: string; data: string }[] = [];
  readonly size: number;
  readonly inWorkers: boolean;
  constructor(private onResult: (r: BatchResult) => void) {
    const hw = (typeof navigator !== "undefined" && navigator.hardwareConcurrency) || 2;
    this.size = Math.max(1, Math.min(4, hw - 1));
    this.inWorkers = typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined";
  }
  private worker(): Worker {
    if (this.workers.length < this.size) {
      const w = new Worker(new URL("./rasterWorker.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent<BatchResult>) => this.done(e.data);
      for (const t of this.texs) w.postMessage({ tex: t });
      for (const f of this.fonts) w.postMessage({ font: f });
      this.workers.push(w);
      return w;
    }
    return this.workers[this.next++ % this.workers.length];
  }
  private done(r: BatchResult) {
    for (const it of r.items) this.pending.delete(it.key);
    for (const k of r.empty) this.pending.delete(k);
    this.onResult(r);
    if (!this.pending.size) { const w = this.waiters; this.waiters = []; w.forEach((f) => f()); }
  }
  // a texture for "texture" fills: every worker (now and later) gets it before any job that uses it
  addTexture(t: Texture) { if (this.texs.some((q) => q.id === t.id)) return; this.texs.push(t); for (const w of this.workers) w.postMessage({ tex: t }); }
  // a user font: every worker (now and later) gets it before later jobs
  addFont(f: { family: string; data: string }) { if (this.fonts.some((q) => q.family === f.family)) return; this.fonts.push(f); for (const w of this.workers) w.postMessage({ font: f }); }
  get queued() { return this.pending.size; }
  request(jobs: RasterJob[]) {
    const fresh = jobs.filter((j) => !this.pending.has(j.key));
    if (!fresh.length) return;
    fresh.forEach((j) => this.pending.add(j.key));
    if (!this.inWorkers) {
      queueMicrotask(() => { let rest = fresh; while (rest.length) { const { res, used } = rasterBatch(rest); this.done(res); rest = rest.slice(Math.max(1, used)); } });
      return;
    }
    for (let i = 0; i < fresh.length; i += CHUNK) this.worker().postMessage({ jobs: fresh.slice(i, i + CHUNK) });
  }
  idle(): Promise<void> { return this.pending.size ? new Promise((res) => this.waiters.push(res)) : Promise.resolve(); }
  dispose() { this.workers.forEach((w) => w.terminate()); this.workers = []; this.pending.clear(); }
}
