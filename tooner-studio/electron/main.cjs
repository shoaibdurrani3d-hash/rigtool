// Tooner Studio - Electron main process: window, file dialogs, FFmpeg export.
const { app, BrowserWindow, dialog, ipcMain, shell, Menu } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { spawn } = require("node:child_process");

// Test hook: TOONER_TEST_DIR makes dialogs answer automatically (used by e2e tests).
const TEST_DIR = process.env.TOONER_TEST_DIR || "";

function ffmpegPath() {
  if (app.isPackaged) return path.join(process.resourcesPath, process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg");
  return require("ffmpeg-static");
}

// ---------------------------------------------------------------- Tooner Render (command line)
// "Tooner Studio.exe" --render scene.tooner --out video.mp4 [--format mp4|webm|prores|gif|png] [--scale 0.5] [--from 2 --to 8]
// "Tooner Studio.exe" --script story.txt [--audio voice.wav] [--background bg.png] [--timings words.json] --out video.mp4 [--save scene.tooner]
// --still 3.5 --out frame.png renders one frame. Progress goes to the console and to tooner-render.log (temp folder).
// Story tools: --library [library.json] lists every action, pose, expression, effect, light preset and word the script
// knows · --report report.json writes what was built (warnings, what waits for later phases, shot times)
// · --contact sheet.png renders a contact sheet (start / middle / end of every shot) · --shot N renders only shot N
function parseCli(argv) {
  const a = argv.filter((q) => !q.startsWith("--no-sandbox") && !q.startsWith("--inspect") && q !== "."), o = {};
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    if (!k.startsWith("--")) continue;
    const v = a[i + 1] && !a[i + 1].startsWith("--") ? a[++i] : "1";
    o[k.slice(2)] = v;
  }
  return o.render || o.script || o.library ? o : null;
}
const CLI = parseCli(process.argv.slice(1));
const MIME_OF = (f) => ({ png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", glb: "model/gltf-binary", gltf: "model/gltf+json", wav: "audio/wav", mp3: "audio/mpeg", ogg: "audio/ogg", m4a: "audio/mp4", aac: "audio/aac", flac: "audio/flac" })[path.extname(f).slice(1).toLowerCase()] || "application/octet-stream";
const dataUrlOf = (f) => "data:" + MIME_OF(f) + ";base64," + fs.readFileSync(f).toString("base64");
let logFile = null;
function cliLog(m) { const line = "[" + new Date().toISOString().slice(11, 19) + "] " + m; try { process.stdout.write(line + "\n"); } catch (e) { /* no console */ } try { fs.appendFileSync(logFile, line + "\n"); } catch (e) { /* ignore */ } }
async function runCli(o) {
  logFile = path.join(require("node:os").tmpdir(), "tooner-render.log");
  try { fs.writeFileSync(logFile, ""); } catch (e) { /* ignore */ }
  const abs = (f) => path.resolve(process.cwd(), f);
  const job = {};
  try {
    if (o.library) job.library = true;
    else if (o.render) job.project = fs.readFileSync(abs(o.render), "utf8");
    else {
      const sp = abs(o.script), dir = path.dirname(sp);
      job.script = fs.readFileSync(sp, "utf8");
      const hdr = (k) => { const m = new RegExp("^\\s*" + k + "\\s*:\\s*(.+)$", "im").exec(job.script); return m ? m[1].trim() : null; };
      const au = o.audio ? abs(o.audio) : hdr("AUDIO") ? path.resolve(dir, hdr("AUDIO")) : null;
      const bg = o.background ? abs(o.background) : (hdr("BACKGROUND") || hdr("BG")) ? path.resolve(dir, hdr("BACKGROUND") || hdr("BG")) : null;
      if (au) { if (!fs.existsSync(au)) throw new Error("audio not found: " + au); job.audio = { src: dataUrlOf(au), name: path.basename(au, path.extname(au)) }; }
      if (bg) { if (!fs.existsSync(bg)) throw new Error("background not found: " + bg); job.background = { src: dataUrlOf(bg), name: path.basename(bg) }; }
      if (o.timings) job.timings = fs.readFileSync(abs(o.timings), "utf8");
      // every file the script names (props, set layers, sounds, music), relative to the script
      // USE: other story files (a shared cast, sets, defines)
      job.includes = {};
      for (const m of job.script.matchAll(/^USE\s*:\s*(.+)$/gm)) { const f = path.resolve(dir, m[1].trim()); if (fs.existsSync(f)) { job.includes[m[1].trim()] = fs.readFileSync(f, "utf8"); job.script += "\n# (from " + m[1].trim() + ")\n" + job.includes[m[1].trim()].split("\n").filter((q) => /\.(png|jpe?g|webp|gif|svg|glb|gltf|wav|mp3|ogg)/i.test(q)).map((q) => "# " + q).join("\n"); } else cliLog("not found: " + f); }
      job.files = {};
      for (const m of job.script.matchAll(/([^\s|=:,(){}"]+\.(?:png|jpe?g|webp|gif|svg|glb|gltf|wav|mp3|ogg|m4a|aac|flac))/gi)) {
        const f = path.resolve(dir, m[1]);
        if (fs.existsSync(f)) job.files[path.basename(f).toLowerCase()] = { src: dataUrlOf(f), name: path.basename(f, path.extname(f)) };
        else cliLog("not found: " + f);
      }
    }
  } catch (e) { cliLog("error: " + e.message); app.exit(2); return; }
  if (o.out) job.out = abs(o.out);
  if (o.format) job.format = o.format;
  else if (o.out) { const ext = path.extname(o.out).slice(1).toLowerCase(); job.format = ext === "mov" ? "prores" : ["mp4", "webm", "gif"].includes(ext) ? ext : ext === "png" && o.still === undefined && !o.frames ? "png" : "mp4"; }
  if (o.scale) job.scale = Number(o.scale);
  if (o.from) job.from = Number(o.from);
  if (o.to) job.to = Number(o.to);
  if (o.still !== undefined) job.still = Number(o.still);
  if (o.frames) job.frames = String(o.frames).split(",").map(Number).filter((v) => isFinite(v));
  if (o.crop) job.crop = String(o.crop).split(",").map(Number);
  if (o.save) job.save = true;
  if (o.report) job.report = true;
  if (o.contact) job.contact = true;
  if (o.shot) job.shot = Number(o.shot);
  if (o.blender) {
    // Phase 13: --blender folder [--height 640] writes the scene for Blender there (renderer -> cli:write)
    blenderDir = abs(o.blender); fs.mkdirSync(blenderDir, { recursive: true });
    job.blender = true; if (o.height) job.blenderHeight = Number(o.height);
  }
  win = new BrowserWindow({ show: false, width: 1280, height: 800, webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: false, backgroundThrottling: false } });
  win.webContents.on("console-message", (_e, _lvl, msg) => { if (String(msg).startsWith("[tooner] ")) cliLog(String(msg).slice(9)); });
  await win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  cliLog("Tooner Render: " + (o.render ? "project " + o.render : "script " + o.script));
  await new Promise((r) => setTimeout(r, 300));
  const res = await win.webContents.executeJavaScript("window.__toonerCli(" + JSON.stringify(job) + ")");
  if (res && res.project && o.save) { fs.writeFileSync(abs(o.save), res.project); cliLog("scene saved: " + abs(o.save)); }
  if (res && res.png) { const f = o.contact && o.contact !== "1" ? abs(o.contact) : job.out; fs.writeFileSync(f, Buffer.from(res.png.split(",")[1], "base64")); cliLog((o.contact ? "contact sheet saved: " : "frame saved: ") + f); }
  if (res && res.library) { const f = o.library !== "1" ? abs(o.library) : null; if (f) { fs.writeFileSync(f, res.library); cliLog("library saved: " + f); } else process.stdout.write(res.library + "\n"); }
  if (res && res.report && o.report) { fs.writeFileSync(abs(o.report), res.report); cliLog("report saved: " + abs(o.report)); }
  if (!res || !res.ok) { cliLog("error: " + (res ? res.error : "no result")); app.exit(1); return; }
  if (res.path) cliLog("done: " + res.path);
  app.exit(0);
}

let win, blenderDir = null;
// the renderer writes the Blender export through this (only in CLI mode, only inside the --blender folder)
ipcMain.handle("cli:write", async (_e, rel, data, b64) => {
  if (!blenderDir) throw new Error("no --blender folder");
  const f = path.resolve(blenderDir, rel);
  if (!f.startsWith(blenderDir + path.sep)) throw new Error("outside the export folder: " + rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, b64 ? Buffer.from(data, "base64") : data);
});
function createWindow() {
  win = new BrowserWindow({
    width: 1600, height: 960, minWidth: 1100, minHeight: 700, backgroundColor: "#16181d", title: "Tooner Studio",
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  Menu.setApplicationMenu(null);
  if (process.env.VITE_DEV_URL) win.loadURL(process.env.VITE_DEV_URL);
  else win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
}
app.whenReady().then(() => (CLI ? runCli(CLI) : createWindow()));
app.on("window-all-closed", () => app.quit());

async function askOpen(opts) {
  if (TEST_DIR) { const f = path.join(TEST_DIR, opts.testName || "in"); return fs.existsSync(f) ? f : null; }
  const r = await dialog.showOpenDialog(win, opts);
  return r.canceled || !r.filePaths.length ? null : r.filePaths[0];
}
async function askSave(opts) {
  if (TEST_DIR) return path.join(TEST_DIR, opts.defaultPath ? path.basename(opts.defaultPath) : "out");
  const r = await dialog.showSaveDialog(win, opts);
  return r.canceled || !r.filePath ? null : r.filePath;
}

ipcMain.handle("project:open", async () => {
  const f = await askOpen({ testName: "test.tooner", filters: [{ name: "Tooner project", extensions: ["tooner"] }], properties: ["openFile"] });
  return f ? { path: f, text: fs.readFileSync(f, "utf8") } : null;
});
ipcMain.handle("project:save", async (_e, text, filePath, saveAs, name) => {
  let f = filePath;
  if (!f || saveAs) f = await askSave({ defaultPath: (name || "Untitled") + ".tooner", filters: [{ name: "Tooner project", extensions: ["tooner"] }] });
  if (!f) return null;
  fs.writeFileSync(f, text, "utf8");
  return f;
});
const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", bmp: "image/bmp" };
ipcMain.handle("image:import", async () => {
  const f = await askOpen({ testName: "bg.png", filters: [{ name: "Images", extensions: Object.keys(MIME) }], properties: ["openFile"] });
  if (!f) return null;
  const ext = path.extname(f).slice(1).toLowerCase();
  return { name: path.basename(f), dataUrl: "data:" + (MIME[ext] || "image/png") + ";base64," + fs.readFileSync(f).toString("base64") };
});
// character art for rigging: SVG (Illustrator export), PSD (layers) or a single image
ipcMain.handle("art:import", async () => {
  const f = await askOpen({ testName: "art", filters: [{ name: "Character art", extensions: ["svg", "psd", "png", "jpg", "jpeg", "webp"] }], properties: ["openFile"] });
  if (!f) return null;
  const b = fs.readFileSync(f);
  return { name: path.basename(f), data: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) };
});
// audio for the timeline
const AUDIO_MIME = { mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4", aac: "audio/aac", flac: "audio/flac" };
ipcMain.handle("audio:import", async () => {
  const f = await askOpen({ testName: "audio", filters: [{ name: "Audio", extensions: Object.keys(AUDIO_MIME) }], properties: ["openFile"] });
  if (!f) return null;
  const ext = path.extname(f).slice(1).toLowerCase() || "wav";
  return { name: path.basename(f), dataUrl: "data:" + (AUDIO_MIME[ext] || "audio/wav") + ";base64," + fs.readFileSync(f).toString("base64") };
});
ipcMain.handle("shell:reveal", (_e, p) => { shell.showItemInFolder(p); });

// ---------------------------------------------------------------- offline AI (14C stage 2): depth + inpainting models
let _ai = null, _host = null;
function getAi() {         // files, downloads and model status (no native code)
  if (_ai) return _ai;
  const { createAi } = require("./ai.cjs");
  _ai = createAi({ modelsDir: path.join(app.getPath("userData"), "models"), ort: () => { throw new Error("models run in the AI worker"); } });
  return _ai;
}
function getHost() {       // running the models: in a process of their own, so a crash in the AI engine cannot close the app
  if (_host) return _host;
  const { createAiHost } = require("./aiHost.cjs"), { defaultProviders } = require("./ai.cjs");
  const unpacked = path.join(__dirname, "ai-worker.cjs").replace("app.asar" + path.sep, "app.asar.unpacked" + path.sep);
  _host = createAiHost({ modelsDir: path.join(app.getPath("userData"), "models"), providers: defaultProviders(), workerPath: fs.existsSync(unpacked) ? unpacked : path.join(__dirname, "ai-worker.cjs") });
  return _host;
}
app.on("before-quit", () => { try { _host && _host.stop(); } catch { /* ignore */ } });
const aiCall = (fn) => async (...a) => { try { return { ok: true, value: await fn(...a) }; } catch (e) { return { ok: false, error: String((e && e.message) || e) }; } };
ipcMain.handle("ai:status", aiCall(() => getAi().status()));
ipcMain.handle("ai:download", aiCall((e, name) => getAi().download(name, (p) => { try { e.sender.send("ai:progress", p); } catch { /* window closed */ } })));
ipcMain.handle("ai:pick", aiCall(async (_e, name) => {
  const f = await askOpen({ testName: "model.onnx", title: "Choose the " + name + " model file (.onnx)", filters: [{ name: "ONNX model", extensions: ["onnx"] }], properties: ["openFile"] });
  return f ? getAi().adopt(name, f) : null;
}));
ipcMain.handle("ai:info", aiCall((_e, name) => getHost().info(name)));
ipcMain.handle("ai:run", aiCall((_e, name, feeds) => getHost().run(name, feeds)));

// ---------------------------------------------------------------- export
const jobs = new Map();
let jobSeq = 0;
const EXT = { mp4: "mp4", prores: "mov", webm: "webm", gif: "gif" };
// audio tracks: temp files + a filter that trims, delays, sets volume and mixes them
function audioArgs(o, tmp) {
  const list = (o.audio || []).filter((a) => a && a.data);
  if (!list.length || o.format === "gif") return { inputs: [], map: [] };
  const inputs = [], parts = [];
  list.forEach((a, i) => {
    const f = path.join(tmp, "tooner_audio_" + process.pid + "_" + i + "." + (a.ext || "wav"));
    fs.writeFileSync(f, Buffer.from(a.data));
    inputs.push("-i", f);
    let rel = a.start - (o.t0 || 0), off = a.offset, dur = a.dur;
    if (rel < 0) { off -= rel; dur += rel; rel = 0; }
    if (dur <= 0) return;
    parts.push(`[${i + 1}:a]atrim=start=${off.toFixed(3)}:duration=${dur.toFixed(3)},asetpts=PTS-STARTPTS,adelay=${Math.round(rel * 1000)}:all=1,volume=${(a.volume ?? 1).toFixed(3)}[a${i}]`);
  });
  if (!parts.length) return { inputs, map: [] };
  const labels = parts.map((p) => p.slice(p.lastIndexOf("[")));
  const fc = parts.join(";") + ";" + labels.join("") + `amix=inputs=${labels.length}:normalize=0:duration=longest[aout]`;
  const codec = o.format === "webm" ? ["-c:a", "libopus", "-b:a", "160k"] : o.format === "prores" ? ["-c:a", "pcm_s16le"] : ["-c:a", "aac", "-b:a", "192k"];
  return { inputs, map: ["-filter_complex", fc, "-map", "0:v", "-map", "[aout]", ...codec, "-t", String(o.duration || 0)] };
}
function ffArgs(o, out) {
  const au = audioArgs(o, require("node:os").tmpdir());
  const inp = ["-y", "-hide_banner", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(o.fps), "-c:v", "png", "-i", "-", ...au.inputs, ...au.map];
  if (o.format === "mp4") return inp.concat(["-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "17", "-preset", "medium", "-movflags", "+faststart", out]);
  if (o.format === "prores") return inp.concat(["-c:v", "prores_ks", "-profile:v", "4", "-pix_fmt", o.transparent ? "yuva444p10le" : "yuv444p10le", "-vendor", "apl0", out]);
  if (o.format === "webm") return inp.concat(["-c:v", "libvpx-vp9", "-pix_fmt", o.transparent ? "yuva420p" : "yuv420p", "-b:v", "0", "-crf", "28", "-row-mt", "1", out]);
  if (o.format === "gif") return inp.concat(["-vf", "split[a][b];[a]palettegen=reserve_transparent=1[p];[b][p]paletteuse", out]);
  throw new Error("unknown format " + o.format);
}
ipcMain.handle("export:begin", async (_e, o) => {
  const id = "job" + (++jobSeq);
  if (o.format === "png") {
    const dir = o.outPath || await askSave({ defaultPath: o.name + "_frames", title: "Folder name for the PNG sequence" });
    if (!dir) return null;
    fs.mkdirSync(dir, { recursive: true });
    jobs.set(id, { o, dir, n: 0 });
    return { job: id, target: dir };
  }
  if (o.outPath) fs.mkdirSync(path.dirname(o.outPath), { recursive: true });
  const out = o.outPath || await askSave({ defaultPath: o.name + "." + EXT[o.format], filters: [{ name: o.format, extensions: [EXT[o.format]] }] });
  if (!out) return null;
  const proc = spawn(ffmpegPath(), ffArgs(o, out), { stdio: ["pipe", "ignore", "pipe"] });
  const job = { o, out, proc, err: "", done: null };
  proc.stderr.on("data", (d) => { job.err += d.toString(); });
  job.done = new Promise((r) => proc.on("close", (code) => { job.closed = true; r(code); }));
  proc.stdin.on("error", () => {});
  jobs.set(id, job);
  return { job: id, target: out };
});
ipcMain.handle("export:frame", async (_e, id, buf) => {
  const job = jobs.get(id);
  if (!job) throw new Error("no export job");
  const data = Buffer.from(buf);
  if (job.dir) { job.n++; fs.writeFileSync(path.join(job.dir, "frame_" + String(job.n).padStart(5, "0") + ".png"), data); return; }
  if (job.closed) throw new Error("FFmpeg stopped: " + job.err.slice(-400));
  if (!job.proc.stdin.write(data)) await new Promise((r) => { job.proc.stdin.once("drain", r); job.done.then(r); });
  if (job.closed) throw new Error("FFmpeg stopped: " + job.err.slice(-400));
});
ipcMain.handle("export:end", async (_e, id) => {
  const job = jobs.get(id);
  jobs.delete(id);
  if (!job) return { path: "", error: "no export job" };
  if (job.dir) return { path: job.dir };
  job.proc.stdin.end();
  const code = await job.done;
  return code === 0 ? { path: job.out } : { path: job.out, error: "FFmpeg failed (" + code + "): " + job.err.slice(-500) };
});
ipcMain.handle("export:cancel", async (_e, id) => {
  const job = jobs.get(id);
  jobs.delete(id);
  if (job && job.proc) { try { job.proc.kill(); } catch (e) { /* ignore */ } }
});
