// Phase 14C stage 2: the offline AI runner (main process). Models are plain .onnx files kept in <userData>/models.
// They are downloaded once (or picked from disk) and run with onnxruntime-node: DirectML (any Windows GPU, e.g. a GTX 1660)
// first, CPU as the fallback. The app side does all the picture preparation; this only stores and runs models.
const fs = require("fs");
const path = require("path");
const https = require("https");

// where each model comes from. Names of inputs / outputs are read from the file itself, so another export of the same model works too.
const MODELS = {
  depth: { file: "depth_anything_v2_small.onnx", title: "Depth Anything V2 (small)", mb: 100, url: "https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model.onnx", use: "Auto split: how near or far each part of the picture is" },
  inpaint: { file: "lama_fp32.onnx", title: "LaMa inpainting", mb: 208, cpu: true,       // cpu: its FFT layers are not supported by DirectML (and have crashed the app), so it always runs on the CPU
     url: "https://huggingface.co/Carve/LaMa-ONNX/resolve/main/lama_fp32.onnx", use: "Fills the hole a cut-out leaves behind with painted-looking detail" }
};

function createAi({ modelsDir, ort: ortOrGetter, providers, cpuOnly: cpuOnlyList = [] }) {
  const getOrt = () => (typeof ortOrGetter === "function" ? ortOrGetter() : ortOrGetter);      // a getter keeps the native module unloaded until a model really runs
  fs.mkdirSync(modelsDir, { recursive: true });
  const sessions = new Map();
  const file = (name) => { if (!MODELS[name]) throw new Error("unknown model " + name); return path.join(modelsDir, MODELS[name].file); };

  function status() {
    return Object.entries(MODELS).map(([name, m]) => { const f = file(name); let bytes = 0; try { bytes = fs.statSync(f).size; } catch { /* missing */ } return { name, title: m.title, mb: m.mb, use: m.use, present: bytes > 1e5, bytes }; });
  }

  function download(name, onProgress, url = MODELS[name] && MODELS[name].url) {
    const dest = file(name), part = dest + ".part";
    return new Promise((resolve, reject) => {
      const get = (u, hops) => {
        if (hops > 6) return reject(new Error("too many redirects"));
        https.get(u, { headers: { "User-Agent": "tooner-studio" } }, (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); return get(new URL(res.headers.location, u).toString(), hops + 1); }
          if (res.statusCode !== 200) { res.resume(); return reject(new Error("download failed: HTTP " + res.statusCode + " (" + new URL(u).host + ")")); }
          const total = Number(res.headers["content-length"]) || 0; let got = 0;
          const out = fs.createWriteStream(part);
          res.on("data", (c) => { got += c.length; if (onProgress) onProgress({ name, got, total }); });
          res.pipe(out);
          out.on("finish", () => out.close(() => { try { fs.renameSync(part, dest); sessions.delete(name); resolve(status().find((s) => s.name === name)); } catch (e) { reject(e); } }));
          out.on("error", reject); res.on("error", reject);
        }).on("error", reject);
      };
      get(url, 0);
    });
  }

  function adopt(name, srcPath) {            // a model file the user already has (picked from disk)
    fs.copyFileSync(srcPath, file(name)); sessions.delete(name);
    return status().find((s) => s.name === name);
  }

  // sessions are made with the best provider that loads; if a model then fails to RUN on the GPU (some graphs, e.g. LaMa's FFT
  // layers, are not supported by DirectML) it is rebuilt on the CPU and that choice is kept for the rest of the session
  const cpuOnly = new Set(cpuOnlyList);
  for (const [n, m] of Object.entries(MODELS)) if (m.cpu) cpuOnly.add(n);      // models known not to run on the GPU
  async function session(name) {
    if (sessions.has(name)) return sessions.get(name);
    const f = file(name);
    if (!fs.existsSync(f)) throw new Error("The " + MODELS[name].title + " model is not downloaded yet.");
    let s, used = "cpu", lastErr = null;
    const list = cpuOnly.has(name) ? [["cpu"]] : providers || [["cpu"]];
    for (const ep of list) {
      try { s = await getOrt().InferenceSession.create(f, { executionProviders: ep, graphOptimizationLevel: "all" }); used = ep.join("+"); break; } catch (e) { lastErr = e; }
    }
    if (!s) throw lastErr || new Error("could not load " + name);
    const v = { s, used }; sessions.set(name, v); return v;
  }

  const ARR = { float32: Float32Array, uint8: Uint8Array, int32: Int32Array, int64: BigInt64Array, bool: Uint8Array, float64: Float64Array };
  // feeds: { inputName: { type, dims, data: ArrayBuffer | TypedArray } } -> { outputName: { type, dims, data: ArrayBuffer } }
  async function run(name, feeds) {
    const { s, used } = await session(name), tensors = {};
    for (const [k, v] of Object.entries(feeds)) {
      const A = ARR[v.type]; if (!A) throw new Error("unsupported tensor type " + v.type);
      const buf = v.data.buffer ? v.data.buffer.slice(v.data.byteOffset, v.data.byteOffset + v.data.byteLength) : v.data;
      tensors[k] = new (getOrt().Tensor)(v.type, new A(buf), v.dims);
    }
    let res, usedNow = used;
    try { res = await s.run(tensors); }
    catch (e) {
      if (used === "cpu") throw e;
      cpuOnly.add(name); sessions.delete(name);                       // the GPU could not run this model: use the CPU from now on
      const again = await session(name); usedNow = again.used;
      res = await again.s.run(tensors);
    }
    const out = {};
    for (const [k, t] of Object.entries(res)) { const d = t.data; out[k] = { type: t.type, dims: Array.from(t.dims), data: d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) }; }
    return { outputs: out, provider: usedNow };
  }

  async function info(name) {
    const { s, used } = await session(name);
    return { inputNames: s.inputNames, outputNames: s.outputNames, provider: used };
  }
  return { MODELS, status, download, adopt, run, info, file };
}

// execution providers to try, best first, for this machine
function defaultProviders(platform = process.platform) {
  return platform === "win32" ? [["dml"], ["cpu"]] : platform === "linux" ? [["cuda"], ["cpu"]] : [["coreml"], ["cpu"]];
}

module.exports = { createAi, defaultProviders, MODELS };
