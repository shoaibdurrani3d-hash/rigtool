// Tooner 2 round 7 phase 7d: sound - timeline Sound section (+ effect at the playhead, import a file, waveform bars, drag, mute / volume),
// playback schedules the sounds, Text Motion / card sounds, WebM export with an audio track.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5r.cjs   (SHOTS=1: docs/shots/ui/sound.png)
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
function wav(sec = 0.5, f = 440) { const sr = 22050, n = Math.round(sec * sr), b = Buffer.alloc(44 + n * 2); b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((2 * Math.PI * f * i) / sr) * 12000 * (1 - i / n)), 44 + i * 2); return b; }
(async () => {
  const b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, acceptDownloads: true }), p = await ctx.newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const bg = { id: "Bg", kind: "shape", name: "Bg", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 960, y: 540, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 1920, h: 1080 }, fill: { type: "solid", color: "#2a3048" }, stroke: null };
  await S((bg) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { Bg: bg }, root: ["Bg"], lights: [], anim: { fps: 24, frames: 48, tracks: {} }, mods: undefined, sun: undefined } }); window.__t2.useApp.setState({ tool: "select", timeline: true }); }, bg);
  await p.keyboard.press("Home"); await p.waitForSelector(".t2-timeline");
  const clips = () => S(() => (window.__t2.useApp.getState().doc.scene.audio ?? { clips: [] }).clips);
  // (1) + effect at the playhead
  await S(() => window.__t2.useApp.getState().setFrame(12)); await p.selectOption(".au-add", "pop");
  let c = await clips(); ok(c.length === 1 && c[0].sfx === "pop" && c[0].at === 12, `(1) + effect adds a sound clip at the playhead (frame ${c[0] && c[0].at})`);
  const bar = p.locator(".au-bar").first(); ok(await bar.isVisible() && (await bar.locator("path").getAttribute("d")).length > 20, "(1) it shows as a bar with its waveform");
  // (2) drag the bar later; one undo puts it back
  const bb = await bar.boundingBox(), lane = await p.locator(".tl-right").boundingBox(), pxF = (lane.width - 16) / 48;
  await p.mouse.move(bb.x + 4, bb.y + 8); await p.mouse.down(); await p.mouse.move(bb.x + 4 + pxF * 10, bb.y + 8, { steps: 5 }); await p.mouse.up();
  c = await clips(); ok(c[0].at === 22, `(2) dragging the bar moves the sound (frame ${c[0].at})`);
  await p.keyboard.press("Control+z"); c = await clips(); ok(c[0].at === 12, "(2) one undo moves it back");
  // (3) volume / mute
  await p.fill(".au-vol", "50"); await p.click(".auclip .sw"); c = await clips(); ok(c[0].vol === 0.5 && c[0].mute, "(3) volume and mute per sound");
  await p.click(".auclip .sw");
  // (4) import a sound file: a voice clip with its waveform once decoded
  await S(() => window.__t2.useApp.getState().setFrame(2)); await p.setInputFiles(".au-import input", { name: "line one.wav", mimeType: "audio/wav", buffer: wav(0.6) });
  await p.waitForFunction(() => (window.__t2.useApp.getState().doc.scene.audio?.clips ?? []).length === 2);
  c = await clips(); const fc = c.find((q) => q.kind === "file"); ok(fc && fc.track === "voice" && fc.at === 2 && fc.name === "line one", "(4) importing a file adds a voice clip at the playhead");
  await p.waitForTimeout(500); const fbar = p.locator(`.au-bar[data-clip="${fc.id}"]`); const fw = (await fbar.boundingBox()).width;
  ok(fw > pxF * 24 * 0.5 && (await fbar.locator("path").getAttribute("d")).length > 40, `(4) its bar is as long as the sound (${fw.toFixed(0)} px for 0.6 s) with a waveform`);
  // (5) playing schedules the sounds (WebAudio sources started)
  await S(() => { window.__starts = 0; const o = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { window.__starts++; return o.apply(this, a); }; });
  await S(() => { window.__t2.useApp.getState().setFrame(0); window.__t2.useApp.setState({ playing: true }); }); await p.waitForTimeout(400); await S(() => window.__t2.useApp.setState({ playing: false }));
  ok((await S(() => window.__starts)) >= 2, `(5) play starts the sounds on the timeline (${await S(() => window.__starts)} sources)`);
  // (6) a Text Motion look brings its sound; the panel can change it
  await p.keyboard.press("Alt+t"); const [cx, cy] = await S(() => window.__t2.worldToClient(960, 400)); await p.mouse.click(cx, cy); await p.click('[data-look="typewriter"]');
  const snd = await S(() => { const s = window.__t2.useApp.getState(); return s.doc.scene.nodes[s.selection[0]].extra.tm.sound; }); ok(snd && snd.sfx === "type" && snd.each, "(6) the Typewriter look types with key clicks (one per letter)");
  await p.click('.tm-tabs [data-v="anim"]'); await p.selectOption(".tm-sfx", "ding"); ok((await S(() => { const s = window.__t2.useApp.getState(); return s.doc.scene.nodes[s.selection[0]].extra.tm.sound.sfx; })) === "ding", "(6) the Animation tab changes the sound");
  // (7) WebM export carries an audio track
  await p.click('button[data-mode="export"]'); await p.waitForFunction(() => window.__t2.useApp.getState().mode === "export" && window.__t2.useApp.getState().modeReady);
  await p.selectOption('[data-k="format"] select', "webm"); await p.fill('[data-k="to"] input', "30"); await p.selectOption('[data-k="scale"] select', { index: 0 });
  const dl = p.waitForEvent("download", { timeout: 120000 }).catch(() => null); await p.click(".export-go"); const d = await dl;
  let audioTrack = false, size = 0; if (d) { const fs = require("fs"), path = await d.path(); const buf = fs.readFileSync(path); size = buf.length; audioTrack = buf.includes(Buffer.from("A_OPUS")); }
  ok(d && audioTrack, `(7) the WebM export has an Opus audio track (${size} bytes)`);
  if (process.env.SHOTS) { await p.click('button[data-mode="environment"]'); await p.waitForFunction(() => window.__t2.useApp.getState().mode === "environment" && window.__t2.useApp.getState().modeReady); await S(() => window.__t2.useApp.getState().select([])); await p.selectOption(".au-add", "whoosh"); await S(() => window.__t2.useApp.getState().setFrame(30)); await p.selectOption(".au-add", "impact"); await p.waitForTimeout(400); await p.screenshot({ path: "docs/shots/ui/sound.png" }); }
  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails ? `${fails} FAILED` : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
