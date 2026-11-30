// Tooner 2 round 7 phase 7e: captions from a script lined up to a voice clip (speech found in the sound), karaoke highlight, punch style,
// picked-out words, emotion tags, name cards, SRT import.   Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5s.cjs  (SHOTS=1: docs/shots/ui/captions-*.png)
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
// a "voice": two spoken bursts (0.4-1.6 s and 2.2-3.4 s) with silence around
function voice() { const sr = 22050, n = Math.round(4 * sr), b = Buffer.alloc(44 + n * 2); b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const t = i / sr, on = (t > 0.4 && t < 1.6) || (t > 2.2 && t < 3.4); b.writeInt16LE(Math.round((on ? Math.sin(2 * Math.PI * 180 * t) * (0.6 + 0.4 * Math.sin(t * 20)) * 11000 : 0)), 44 + i * 2); } return b; }
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 })).newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(150); await S(() => window.__t2.idle()); return S((q) => window.__t2.probe(q), pts); };
  const bg = { id: "Bg", kind: "shape", name: "Bg", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 960, y: 540, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 1920, h: 1080 }, fill: { type: "solid", color: "#30405a" }, stroke: null };
  await S((bg) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { Bg: bg }, root: ["Bg"], lights: [], anim: { fps: 24, frames: 120, tracks: {} }, mods: undefined, sun: undefined } }); window.__t2.useApp.setState({ tool: "select", timeline: true }); }, bg);
  await p.keyboard.press("Home"); await p.waitForSelector(".t2-timeline");
  const spec = () => S(() => { const s = window.__t2.useApp.getState().doc.scene; const g = s.root.map((id) => s.nodes[id]).find((n) => n.extra?.captions); return g ? g.extra.captions : null; });
  // (1) import the voice at frame 0, CC on its row
  await S(() => window.__t2.useApp.getState().setFrame(0)); await p.setInputFiles(".au-import input", { name: "narration.wav", mimeType: "audio/wav", buffer: voice() });
  await p.waitForSelector(".au-ccv"); await p.click(".au-ccv");
  let sp = await spec(); ok(sp && sp.voice && (await p.locator(".cap-editor").isVisible()), "(1) CC on a voice clip makes a Captions layer for it, with its editor");
  // (2) the script lines up to where the speech is
  await p.fill(".cap-script", "Zeus had one rule. [shocked] Gods can't fight gods!"); await p.click(".cap-make");
  await p.waitForFunction(() => { const s = window.__t2.useApp.getState().doc.scene; const g = s.root.map((id) => s.nodes[id]).find((n) => n.extra?.captions); return g && g.extra.captions.words.length === 8; }, null, { timeout: 10000 });
  sp = await spec(); const w = sp.words;
  ok(Math.abs(w[0].t0 - 0.4) < 0.1 && w[3].t1 < 1.75 && w[4].t0 > 2.1 && Math.abs(w[7].t1 - 3.4) < 0.15, `(2) words fall where the voice speaks (first ${w[0].t0.toFixed(2)} s, sentence 1 ends ${w[3].t1.toFixed(2)} s, sentence 2 starts ${w[4].t0.toFixed(2)} s)`);
  ok(w[4].emo === "shocked" && w[7].emo === "shocked", "(2) [shocked] tags the second sentence");
  // (3) karaoke: the caption is on screen at the bottom, the word being said is yellow
  const row = Array.from({ length: 60 }, (_, k) => [500 + k * 15, 907]), yellow = (q) => q.filter((c) => c[0] > 200 && c[1] > 170 && c[2] < 110).length, bright = (q) => q.filter((c) => c[0] + c[1] + c[2] > 600).length;
  const fAt = (t) => S((f) => window.__t2.useApp.getState().setFrame(f), Math.round(t * 24));
  await fAt(0.1); const r0 = await probe(row); await fAt((w[1].t0 + w[1].t1) / 2); const r1 = await probe(row);
  ok(bright(r0) === 0 && bright(r1) + yellow(r1) > 8, `(3) no caption before the voice; a caption while it speaks (${bright(r1) + yellow(r1)} lit samples)`);
  ok(yellow(r1) > 0, `(3) karaoke: the word being said is highlighted (${yellow(r1)} yellow samples)`);
  // (4) punch style: 1-3 words per caption
  await p.click('.cap-style [data-v="punch"]'); sp = await spec();
  const pages = await S(() => { const s = window.__t2.useApp.getState().doc.scene; const g = s.root.map((id) => s.nodes[id]).find((n) => n.extra?.captions); return g.children.map((c) => s.nodes[c]).filter((n) => n.name.startsWith("caption")).map((n) => n.extra.tm.text); });
  ok(pages.every((t) => t.split(" ").length <= 2), `(4) Punch: short captions (${pages.join(" | ")})`);
  // (5) click a word with the "tag: angry" brush; "pick out" toggles emphasis
  await p.selectOption(".cap-brush", "angry"); await p.click('.cap-w[data-i="2"]'); sp = await spec(); ok(sp.words[2].emo === "angry", "(5) the emotion brush tags a word");
  await p.selectOption(".cap-brush", "emph"); const was = await p.locator('.cap-w[data-i="0"]').getAttribute("class"); await p.click('.cap-w[data-i="0"]');
  ok((await p.locator('.cap-w[data-i="0"]').getAttribute("class")) !== was, "(5) clicking a word picks it out (or not)");
  // (6) name cards
  await p.click(".cap-add-name"); await p.fill(".cn-name", "Zeus"); await p.fill(".cn-title", "king of the gods");
  const nc = await S(() => { const s = window.__t2.useApp.getState().doc.scene; return Object.values(s.nodes).filter((n) => n.name === "name card · Zeus").length; });
  ok(nc === 1, "(6) a listed name brings a name card when it is said");
  if (process.env.SHOTS) {
    await p.click('.cap-style [data-v="karaoke"]'); await S(() => window.__t2.useApp.getState().select([])); await fAt((w[1].t0 + w[1].t1) / 2); await probe([[0, 0]]); await p.waitForTimeout(400); await p.screenshot({ path: "docs/shots/ui/captions-karaoke.png" });
    const g = await S(() => window.__t2.useApp.getState().doc.scene.root.find((id) => window.__t2.useApp.getState().doc.scene.nodes[id].extra?.captions)); await S((id) => window.__t2.useApp.getState().select([id]), g);
    await p.click('.cap-style [data-v="punch"]'); await S(() => window.__t2.useApp.getState().select([])); await fAt(w[5].t0 + 0.05); await probe([[0, 0]]); await p.waitForTimeout(400); await p.screenshot({ path: "docs/shots/ui/captions-punch.png" });
    await S((id) => window.__t2.useApp.getState().select([id]), g);
  }
  // (7) SRT import replaces the words with its times
  await p.setInputFiles(".cap-srt input", { name: "subs.srt", mimeType: "text/plain", buffer: Buffer.from("1\n00:00:05,000 --> 00:00:06,000\nHello there\n") });
  await p.waitForFunction(() => { const s = window.__t2.useApp.getState().doc.scene; const g = s.root.map((id) => s.nodes[id]).find((n) => n.extra?.captions); return g && g.extra.captions.words.length === 2; });
  sp = await spec(); ok(Math.abs(sp.words[0].t0 - 5) < 0.01 && Math.abs(sp.words[1].t1 - 6) < 0.01, "(7) an SRT file gives the words their times");
  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails ? `${fails} FAILED` : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
