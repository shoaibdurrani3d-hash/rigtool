// F10 (lip key strength) on Examples 23 (Ben says "Hello!" whispered / said / shouted: 45 / 100 / 170 %): the keys carry their strength,
// the mouth drawing is really drawn smaller / bigger for the same shape (Sprite Mode), the 💪 Strength controls (presets, slider = one undo
// step, All the voice's keys, 🔊 From the voice's loudness), a shape click keeps the key's strength, the timeline label, the guide.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e))); p.on("dialog", (d) => d.accept());
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "face"); localStorage.removeItem("t2.editorWins.v2"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  const id = await S(async () => { const ex = await import("/tests/fixtures/charExamples.ts"), r = ex.exampleDoc(ex.CHAR_EXAMPLES.find((q) => q.id === "lipstr")), a = window.__t2.useApp.getState();
    a.loadDoc({ ...a.doc, scene: r.doc.scene }); window.__t2.useApp.getState().select([r.select]); return r.select; });
  await wait(300);
  const keys = () => S(async (c) => { const L = await import("/src/core/lips.ts"); return (window.__t2.useApp.getState().doc.scene.anim.tracks[c]["rig.lip"] || []).map((k) => ({ f: k.f, i: L.lipIndex(k.v), pct: L.lipStrength(k.v) })); }, id);
  const voices = () => S(() => window.__t2.useApp.getState().doc.scene.audio.clips.filter((c) => c.track === "voice").map((c) => ({ at: c.at, name: c.name })));
  const frame = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  // (1) three lines, their keys at 45 / 100 / 170 %
  const V = await voices(); let K = await keys(); const rng = (j) => K.filter((k) => k.i && k.f >= V[j].at && k.f < (V[j + 1]?.at ?? 1e9));
  ok(V.length === 3 && [45, 100, 170].every((v, j) => rng(j).length > 2 && rng(j).every((k) => k.pct === v)), `(1) Examples 23: ${V.map((q) => q.name).join(" · ")} - keys at ${[0, 1, 2].map((j) => rng(j)[0]?.pct).join(" / ")} %`);
  // (2) the same shape is drawn smaller / bigger: the mouth layer's size at an AEI key in each line
  const shape = rng(0).map((k) => k.i).find((i) => [1, 2].every((j) => rng(j).some((k) => k.i === i)));
  const size = async (f) => { await frame(f); return S(async (c) => { const L = await import("/src/core/lips.ts"), FS = await import("/src/core/faceSetup.ts"), s = window.__t2.useApp.getState().doc.scene, m = FS.featureLayer(s, c, "mouth"); return s.nodes[m.id].t.sy; }, id); };
  const sz = []; for (let j = 0; j < 3; j++) sz.push(await size(rng(j).find((k) => k.i === shape).f));
  ok(sz[0] < sz[1] && sz[1] < sz[2], `(2) the same mouth shape at 45 / 100 / 170 %: drawn ${sz.map((v) => v.toFixed(2)).join(" < ")} tall`);
  // (3) 💪 Strength in 👄 Voice & Lips: a key of the middle line shows 100; click 50 = that key 50 %; Ctrl+Z back
  await p.click(".lips-open"); await p.waitForSelector('[data-editor="lips"] [data-lips="str"]', { timeout: 8000 });
  const k1 = rng(1)[1]; await frame(k1.f); await wait(200);
  ok(+(await p.inputValue('[data-editor="lips"] [data-lips="str"]')) === 100 && /frame/.test(await p.textContent('[data-editor="lips"] .lips-str')), `(3) the window shows the key at ${k1.f}: 100 %`);
  await p.click('[data-editor="lips"] [data-lipstr="50"]'); await wait(150); K = await keys();
  ok(K.find((k) => k.f === k1.f).pct === 50 && K.find((k) => k.f === k1.f).i === k1.i && /50 %/.test(await p.textContent('[data-editor="lips"] .lips-strv')), "(3) click 50: that key is 50 % (same shape)");
  await S(() => window.__t2.useApp.getState().undo()); await wait(150); ok((await keys()).find((k) => k.f === k1.f).pct === 100, "(3) Ctrl+Z: back to 100 %");
  // (4) dragging the slider = one undo step
  const sl = await (await p.$('[data-editor="lips"] [data-lips="str"]')).boundingBox(), y = sl.y + sl.height / 2;
  await p.mouse.move(sl.x + sl.width * 0.5, y); await p.mouse.down(); await p.mouse.move(sl.x + sl.width * 0.6, y, { steps: 4 }); await p.mouse.move(sl.x + sl.width * 0.75, y, { steps: 4 }); await p.mouse.up(); await wait(200);
  const dragged = (await keys()).find((k) => k.f === k1.f).pct; await S(() => window.__t2.useApp.getState().undo()); await wait(150);
  ok(dragged >= 135 && dragged <= 165 && (await keys()).find((k) => k.f === k1.f).pct === 100, `(4) a slider drag to ${dragged} % is one undo step`);
  // (5) All the voice's keys (the linked voice = the third line): 120
  const k2 = rng(2)[1]; await frame(k2.f); await wait(150); await p.click('[data-editor="lips"] [data-lipstr="150"]'); await wait(100);
  await p.click('[data-editor="lips"] [data-lipsb="strall"]'); await wait(150); K = await keys();
  ok(rng(2).every((k) => k.pct === 150) && rng(1).every((k) => k.pct === 100), "(5) All the voice's keys → 150 %: every key of the third line (the others untouched)");
  // (6) 🔊 From the voice's loudness: varied, 55-140
  await p.click('[data-editor="lips"] [data-lipsb="strloud"]');
  for (let t = 0; t < 40; t++) { await wait(150); K = await keys(); if (rng(2).some((k) => k.pct !== 150)) break; }
  const lv = rng(2).map((k) => k.pct); ok(new Set(lv).size >= 2 && lv.every((v) => v >= 55 && v <= 140), `(6) 🔊 From the voice's loudness: ${lv.join(", ")} %`);
  // (7) clicking a mouth shape on a key keeps its strength
  const k3 = rng(0)[1]; await frame(k3.f); await wait(150); await p.click('[data-editor="lips"] [data-lip="O"]'); await wait(150); K = await keys(); const k3n = K.find((k) => k.f === k3.f);
  ok(k3n.i === 10 && k3n.pct === 45, `(7) a shape click on a 45 % key: O at ${k3n.pct} %`);
  // (8) the timeline's Lips row: the strength next to the shape
  await S(() => window.__t2.useApp.setState({ timeline: true })); await wait(500);
  const lbl = await p.$$eval(".lip-lbl", (l) => l.map((q) => q.textContent)); ok(lbl.some((t) => /45%/.test(t)), `(8) the 👄 Lips row labels: ${lbl.slice(0, 6).join(" · ")}`);
  await p.click('[data-editor="lips"] .guide-btn'); await wait(200); ok(/Strength \(0 - 200 %\)/.test(await p.textContent("body")), "(9) the 📖 guide explains the strength");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  console.log(fails ? fails + " FAILED" : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
