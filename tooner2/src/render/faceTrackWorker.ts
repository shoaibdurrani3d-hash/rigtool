// D3b: the face tracker (Google MediaPipe Face Landmarker, Apache-2.0, see public/licenses/face-tracker/NOTICE.txt) in a worker, so the canvas stays
// smooth. Everything is bundled: the engine (wasm) and the model are files of the app, nothing is downloaded or uploaded. The version is
// pinned to 0.10.21 ON PURPOSE: newer versions send usage numbers to Google (their privacy notice) - do not raise it.
import { FaceLandmarker } from "@mediapipe/tasks-vision";
import loaderUrl from "../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url";
import wasmUrl from "../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url";
import modelUrl from "../assets/tracker/face_landmarker.task?url";

export type TrackMsg = { type: "ready" } | { type: "fail"; why: string } | { type: "face"; bs: Record<string, number> | null; lm: Float32Array | null; m: number[] | null; ms: number };
const post = (m: TrackMsg, tr: Transferable[] = []) => (self as unknown as Worker).postMessage(m, tr);
let lmk: FaceLandmarker | null = null, last = 0;

async function init() {
  const [js, model] = await Promise.all([fetch(loaderUrl).then((r) => r.text()), fetch(modelUrl).then((r) => r.arrayBuffer())]);
  (0, eval)(js + "\n;self.ModuleFactory = ModuleFactory;");      // our own bundled file; a module worker has no importScripts, which MediaPipe calls
  (self as unknown as { importScripts: () => void }).importScripts = () => {};
  lmk = await FaceLandmarker.createFromOptions({ wasmLoaderPath: loaderUrl, wasmBinaryPath: wasmUrl }, {
    baseOptions: { modelAssetBuffer: new Uint8Array(model), delegate: "CPU" }, runningMode: "VIDEO", numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true });
  post({ type: "ready" });
}
self.onmessage = (e: MessageEvent<{ frame: ImageBitmap; t: number }>) => {
  const { frame, t } = e.data; if (!lmk) { frame.close(); return; }
  const t0 = performance.now(); last = Math.max(last + 1, Math.round(t));      // (the tracker wants times that only go up)
  try {
    const r = lmk.detectForVideo(frame, last), pts = r.faceLandmarks[0]; let lm: Float32Array | null = null;
    if (pts) { lm = new Float32Array(pts.length * 2); pts.forEach((p, i) => { lm![2 * i] = p.x; lm![2 * i + 1] = p.y; }); }
    const bs = r.faceBlendshapes[0] ? Object.fromEntries(r.faceBlendshapes[0].categories.map((c) => [c.categoryName, c.score])) : null;
    post({ type: "face", bs: pts ? bs : null, lm, m: r.facialTransformationMatrixes[0]?.data.slice() ?? null, ms: performance.now() - t0 }, lm ? [lm.buffer] : []);
  } catch (err) { post({ type: "face", bs: null, lm: null, m: null, ms: 0 }); console.warn("face tracker:", err); }
  frame.close();
};
init().catch((e) => post({ type: "fail", why: String((e as Error)?.message ?? e) }));
