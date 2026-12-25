// F9 (Cartoon Animator's Create Script: Record + Text to Speech) on Examples 22 (Ben + Sam, the base character twice): the example's two
// spoken lines (voice clips + Lips keys), 🗣 Text to speech › Say it (a Built-in voice; clip + lips in ONE undo step), ▶ Listen, 🎙 Record
// with Chromium's fake microphone (clip at the start frame + lips from the sound; ✕ Cancel keeps nothing; the timeline plays while
// recording when asked), the guide.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
  const p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e))); p.on("dialog", (d) => d.accept());
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "face"); localStorage.removeItem("t2.editorWins.v2"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  const ids = await S(async () => {
    const ex = await import("/tests/fixtures/charExamples.ts"), r = ex.exampleDoc(ex.CHAR_EXAMPLES.find((q) => q.id === "tts")), a = window.__t2.useApp.getState();
    a.loadDoc({ ...a.doc, scene: r.doc.scene }); window.__t2.useApp.getState().select([r.select]);
    const sc = window.__t2.useApp.getState().doc.scene; return { ben: r.select, sam: Object.values(sc.nodes).find((n) => n.name === "Sam").id };
  });
  await wait(300);
  const voices = () => S(() => (window.__t2.useApp.getState().doc.scene.audio?.clips || []).filter((c) => c.track === "voice").map((c) => ({ id: c.id, name: c.name, at: c.at, asset: c.asset })));
  const lipKeys = (c) => S((c) => (window.__t2.useApp.getState().doc.scene.anim.tracks[c] || {})["rig.lip"] || [], c);
  const link = (c) => S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.voice, c);
  const sel = (c) => S((c) => window.__t2.useApp.getState().select([c]), c), frame = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  // (1) the example: two spoken lines, each the character's voice with its lips
  let V = await voices(), lb = await lipKeys(ids.ben), ls = await lipKeys(ids.sam), kb = await link(ids.ben), ks = await link(ids.sam);
  ok(V.length === 2 && lb.length > 8 && ls.length > 5 && kb && ks && kb.clip === V[0].id && ks.clip === V[1].id && ks.at > kb.at, `(1) Examples 22: ${V.map((q) => `"${q.name}" at ${q.at}`).join(", ")} - Ben ${lb.length} lips keys, Sam ${ls.length}`);
  const audioOk = await S(async (asset) => { const a = window.__t2.useApp.getState().doc.scene.audio.assets[asset]; const buf = await (await fetch(a.data)).arrayBuffer(); const ac = new AudioContext(); const d = await ac.decodeAudioData(buf); return d.duration; }, V[0].asset);
  ok(audioOk > 1.2, `(1) Ben's line is real sound (a WAV of ${audioOk.toFixed(2)} s)`);
  // (2) the window: Record + Text to speech sections, the Built-in voices
  await p.click(".lips-open"); await p.waitForSelector('[data-editor="lips"] [data-vt="text"]', { timeout: 8000 }); await wait(300);
  const opts = await p.$$eval('[data-editor="lips"] [data-vt="voice"] option', (o) => o.map((q) => q.textContent));
  ok(!!(await p.$('[data-editor="lips"] [data-vtb="rec"]')) && opts.filter((q) => /Built-in/.test(q)).length === 4, `(2) 👄 Voice & Lips: ● Record + 🗣 Text to speech, voices: ${opts.join(" / ")}`);
  // (3) 🗣 Say it on Sam at 110 with Built-in: woman; one undo step takes away the clip AND its lips
  await sel(ids.sam); await frame(110); await wait(200);
  await p.fill('[data-editor="lips"] [data-vt="text"]', "Hello there, my friend."); await p.selectOption('[data-editor="lips"] [data-vt="voice"]', "builtin:woman");
  const ls0 = (await lipKeys(ids.sam)).length; await p.click('[data-editor="lips"] [data-vtb="say"]'); await p.waitForFunction((n) => (window.__t2.useApp.getState().doc.scene.audio?.clips || []).filter((c) => c.track === "voice").length === n, 3, { timeout: 8000 }); await wait(200);
  V = await voices(); const nv = V.find((q) => q.at === 110), ls1 = await lipKeys(ids.sam), k3 = await link(ids.sam);
  ok(nv && /Hello there/.test(nv.name) && k3.clip === nv.id && ls1.length > ls0 + 4 && ls1.some((k) => k.f >= 110), `(3) 🗣 Say it: "${nv && nv.name}" at 110 on Sam's Voice row, ${ls1.length - ls0} new lips keys`);
  await S(() => window.__t2.useApp.getState().undo()); await wait(150);
  ok((await voices()).length === 2 && (await lipKeys(ids.sam)).length === ls0, "(3) one Ctrl+Z takes the spoken line and its lips away together");
  // (4) ▶ Listen plays it (nothing changes)
  await p.click('[data-editor="lips"] [data-vtb="listen"]'); await wait(700); const st = await p.textContent('[data-editor="lips"] [data-vtb="listen"]');
  ok(/Stop/.test(st) && (await voices()).length === 2, `(4) ▶ Listen: it plays ("${st.trim()}"), no clip added`);
  await p.click('[data-editor="lips"] [data-vtb="listen"]'); await wait(150);
  // (5) 🎙 Record (the fake microphone) on Ben at 60 for ~1.6 s; ■ Stop = "Recording 1" at 60 + lips from the sound
  await sel(ids.ben); await frame(60); await wait(200); await p.uncheck('[data-editor="lips"] [data-vt="trim"]');
  await p.click('[data-editor="lips"] [data-vtb="rec"]'); await p.waitForSelector('[data-editor="lips"] [data-vtb="stop"]', { timeout: 8000 });
  let lvMax = 0; for (let i = 0; i < 16; i++) { await wait(100); lvMax = Math.max(lvMax, await S(async () => (await import("/src/ui/voiceTools.tsx")).useVT.getState().level)); }
  ok(lvMax > 0.01, `(5) the level meter moves while recording (peak ${lvMax.toFixed(2)})`);
  const recTxt = await p.textContent('[data-editor="lips"] [data-vtb="stop"]'); await p.click('[data-editor="lips"] [data-vtb="stop"]');
  await p.waitForFunction(() => (window.__t2.useApp.getState().doc.scene.audio?.clips || []).some((c) => c.name === "Recording 1"), null, { timeout: 10000 }); await wait(200);
  V = await voices(); const rc = V.find((q) => q.name === "Recording 1"), lr = (await lipKeys(ids.ben)).filter((k) => k.f >= 60 && k.f < 110), kr = await link(ids.ben);
  const rd = await S(async (asset) => { const a = window.__t2.useApp.getState().doc.scene.audio.assets[asset]; const d = await new AudioContext().decodeAudioData(await (await fetch(a.data)).arrayBuffer()); return d.duration; }, rc.asset);
  ok(/Stop \(1\.\d s\)|Stop \(2\.\d s\)/.test(recTxt) && rc.at === 60 && kr.clip === rc.id && rd > 1.2 && rd < 2.6, `(5) 🎙 Record → ■ Stop: "Recording 1" at 60 (${rd.toFixed(2)} s, button said "${recTxt.trim()}"), Ben's voice now`);
  ok(lr.length >= 1 && kr.len > 25, `(5) lips keyed from the recording (${lr.length} keys in 60-110, ${kr.len} frames)`);
  // (6) ✕ Cancel keeps nothing
  await p.click('[data-editor="lips"] [data-vtb="rec"]'); await p.waitForSelector('[data-editor="lips"] [data-vtb="cancel"]'); await wait(700); await p.click('[data-editor="lips"] [data-vtb="cancel"]'); await wait(800);
  ok((await voices()).length === 3, "(6) ✕ Cancel: no new clip");
  // (7) Play the timeline while I talk: the playhead moves during the recording; the clip starts where it began
  await frame(10); await p.check('[data-editor="lips"] [data-vt="playtl"]'); await p.click('[data-editor="lips"] [data-vtb="rec"]'); await p.waitForSelector('[data-editor="lips"] [data-vtb="stop"]'); await wait(1000);
  const fNow = await S(() => window.__t2.useApp.getState().frame); await p.click('[data-editor="lips"] [data-vtb="stop"]');
  await p.waitForFunction(() => (window.__t2.useApp.getState().doc.scene.audio?.clips || []).some((c) => c.name === "Recording 2"), null, { timeout: 10000 });
  const r2 = (await voices()).find((q) => q.name === "Recording 2"), playing = await S(() => window.__t2.useApp.getState().playing);
  ok(fNow > 20 && r2.at === 10 && !playing, `(7) with the timeline playing: the playhead was at ${fNow} after 1 s, "Recording 2" starts at 10, playback stopped with ■`);
  await p.click('[data-editor="lips"] .guide-btn'); await wait(200); const body = await p.textContent("body");
  ok(/Record voice/.test(body) && /Text to speech/.test(body) && /Built-in voices/.test(body), "(8) the 📖 guide explains Record and Text to speech");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  console.log(fails ? fails + " FAILED" : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
