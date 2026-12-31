// picture -> vector shapes away from the main thread (core/trace.ts); only the newest settings count
import { trace, tracedSvg, type Img, type TraceOpts } from "../core/trace";
let im: Img | null = null, up = 1;
self.onmessage = (e: MessageEvent<{ im?: Img; up?: number; n?: number; o?: Partial<TraceOpts> }>) => {
  if (e.data.im) { im = e.data.im; up = e.data.up ?? 1; } if (!im || e.data.n === undefined) return;
  try { const t = trace(im, e.data.o, up); (self as unknown as Worker).postMessage({ n: e.data.n, t, svg: tracedSvg(t) }); } catch (x) { (self as unknown as Worker).postMessage({ n: e.data.n, err: (x as Error).message }); }
};
