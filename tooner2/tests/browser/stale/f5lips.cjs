// F5 (Cartoon Animator's Voice Clip / Lips tracks): the 👄 Voice & Lips window - import a voice (it becomes the character's Voice row),
// lip-sync from it (Lips keys), a mouth-shape key by hand (the mouth's own drawing shows), lips from text, the timeline's Voice / Lips rows
// (double-click = the window there), moving the voice clip carries its lips, delete / step keys, the guide - on the layered base character.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
// a made "voice": loud vowel-like tones, hiss and silences (2 s, 16 kHz mono WAV)
function wav() {
  const sr = 16000, n = sr * 2, d = new Int16Array(n);
  for (let i = 0; i < n; i++) { const t = i / sr, seg = Math.floor(t * 6) % 6; let v = 0;
    if (seg === 0 || seg === 3) v = 0.7 * (Math.sin(2 * Math.PI * 180 * t) + 0.5 * Math.sin(2 * Math.PI * 360 * t) + 0.3 * Math.sin(2 * Math.PI * 540 * t)) / 1.8;      // dark vowel
    else if (seg === 1) v = 0.6 * (Math.sin(2 * Math.PI * 220 * t) + 0.6 * Math.sin(2 * Math.PI * 1100 * t) + 0.5 * Math.sin(2 * Math.PI * 1800 * t)) / 2.1;      // open vowel
    else if (seg === 4) v = 0.35 * (Math.random() * 2 - 1);      // hiss
    d[i] = Math.round(Math.max(-1, Math.min(1, v)) * 32000); }
  const b = Buffer.alloc(44 + n * 2); b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(d[i], 44 + i * 2); return b;
}
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e))); p.on("dialog", (d) => d.accept());
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "face"); localStorage.removeItem("t2.editorWins.v2"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  const cid = await S(async () => {
    const [doc, anim, ex] = await Promise.all(["/src/core/doc.ts", "/src/core/anim.ts", "/tests/fixtures/charExamples.ts"].map((u) => import(u)));
    const s0 = { ...doc.emptyScene(), frame: { ...doc.emptyScene().frame, bg: "#ece6d8" }, anim: { ...anim.newAnim(), frames: 120 } }, r = ex.addLayeredHead360(s0);
    const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: r.scene }); window.__t2.useApp.getState().select([r.id]); window.__t2.useApp.getState().setView({ zoom: 2.4 }); return r.id;
  });
  await wait(300);
  const rig = () => S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig, cid);
  const lips = () => S((c) => ((window.__t2.useApp.getState().doc.scene.anim.tracks[c] || {})["rig.lip"] || []).map((k) => [k.f, k.v]), cid);
  const LIPS = ["None", "AEI", "L", "QW", "TH", "N", "CDGKNRSTXYZ", "BMP", "FV", "EE", "O", "U", "CHJSH"];
  const frame = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  // (1) Character › Face › 👄 Voice & Lips = Animate + the window
  await p.click(".lips-open"); await p.waitForSelector('[data-editor="lips"] [data-lips="voice"]', { timeout: 8000 }); await wait(300);
  ok(await S(() => window.__t2.useApp.getState().mode) === "animate", "(1) 👄 Voice & Lips opens in Animate");
  // (2) import a voice at frame 6: it lands on the voice track and is the character's voice
  await frame(6); await p.setInputFiles('[data-editor="lips"] [data-lips="import"]', { name: "hello.wav", mimeType: "audio/wav", buffer: wav() }); await wait(600);
  let r = await rig(); const clip = await S(() => (window.__t2.useApp.getState().doc.scene.audio.clips || []).find((c) => c.track === "voice"));
  ok(clip && clip.name === "hello" && clip.at === 6 && r.voice && r.voice.clip === clip.id, "(2) 📂 Import voice: hello.wav on the voice track at frame 6, linked to the character");
  // (3) lip-sync from the voice
  await p.click('[data-editor="lips"] [data-lipsb="sync"]'); await p.waitForFunction((c) => { const t = window.__t2.useApp.getState().doc.scene.anim.tracks[c]; return t && t["rig.lip"] && t["rig.lip"].length > 3; }, cid, { timeout: 8000 }); await wait(200);
  let L = await lips(); r = await rig(); const names = [...new Set(L.map((k) => LIPS[k[1]]))];
  ok(L[0][0] >= 6 && r.voice.len >= 46 && names.includes("BMP") && names.length >= 3 && L.at(-1)[1] === 0, `(3) 🗣 Lip-sync from the voice: ${L.length} Lips keys from frame ${L[0][0]}, shapes ${names.join(" ")} (rest at the end)`);
  // (4) a mouth shape by hand: O at frame 30 -> the mouth's own O drawing shows
  await frame(30); await p.click('[data-editor="lips"] [data-lip="O"]'); await wait(200); L = await lips();
  const vis = await S(() => { const s = window.__t2.useApp.getState().doc.scene, m = Object.values(s.nodes).find((n) => n.name === "mouth"); return m.children.filter((c) => s.nodes[c].visible !== false).map((c) => s.nodes[c].name); });
  ok(L.some((k) => k[0] === 30 && LIPS[k[1]] === "O") && vis.length === 1 && vis[0] === "O", `(4) mouth shape O keyed at 30 (replacing the synced one): the mouth shows its drawing ${vis.join(",")}`);
  // (5) lips from text at frame 80
  await frame(80); await p.fill('[data-editor="lips"] [data-lips="text"]', "she said hello"); await p.click('[data-editor="lips"] [data-lipsb="text"]'); await wait(200); L = await lips();
  ok(L.some((k) => k[0] === 80 && LIPS[k[1]] === "CHJSH") && L.filter((k) => k[0] >= 80).length >= 5, "(5) ✍ Lips from text: 'she said hello' from frame 80 (SH first)");
  if (process.env.SHOT) { await frame(30); await wait(200); await p.screenshot({ path: process.env.SHOT }); }
  // (6) the timeline rows: Voice (wave) + Lips (names); double-click the Lips row = the window at that frame
  await S(() => window.__t2.useApp.setState({ timeline: true })); await S((c) => window.__t2.useApp.getState().select([c]), cid); await wait(400);
  const rows = await S(() => [...document.querySelectorAll(".tl-row.tlprop")].map((e) => e.textContent).filter((t) => /Voice|Lips/.test(t)));
  const lbls = await S(() => [...document.querySelectorAll(".lip-lbl")].map((e) => e.textContent).slice(0, 6));
  ok(rows.some((t) => /🗣 Voice · hello/.test(t)) && rows.some((t) => /👄 Lips/.test(t)) && !!(await p.$(".au-bar.voice")) && lbls.length >= 3, `(6) timeline: 🗣 Voice · hello (its wave) + 👄 Lips with shape names (${lbls.join(" ")})`);
  const ln = await p.$(".lips-lane"), lb = await ln.boundingBox(), fx = await S(() => window.__t2.useApp.getState().frame);
  await p.mouse.dblclick(lb.x + Math.min(lb.width - 20, 300), lb.y + lb.height / 2); await wait(250);
  ok(await S(() => window.__t2.useApp.getState().frame) !== fx && !!(await p.$('[data-editor="lips"] [data-lips="voice"]')), "(6) double-click on the Lips row: the playhead goes there, the 👄 window is open");
  // (7) drag the voice clip 10 frames later: its lips move along (the hand-made text lips at 80+ stay)
  const before = await lips(), bar = await p.$(`.au-bar[data-clip="${clip.id}"]`); await bar.scrollIntoViewIfNeeded(); await wait(150); const bb = await bar.boundingBox(), pxF = await S(() => { const r = document.querySelector(".tl-ruler"), t = [...r.querySelectorAll(".tick")]; return (t[1].getBoundingClientRect().left - t[0].getBoundingClientRect().left) / (+t[1].textContent - +t[0].textContent); });
  await p.mouse.move(bb.x + 8, bb.y + bb.height / 2); await p.mouse.down(); await p.mouse.move(bb.x + 8 + pxF * 5, bb.y + bb.height / 2, { steps: 3 }); await p.mouse.move(bb.x + 8 + pxF * 10, bb.y + bb.height / 2, { steps: 3 }); await p.mouse.up(); await wait(300);
  const after = await lips(), c2 = await S((id) => window.__t2.useApp.getState().doc.scene.audio.clips.find((c) => c.id === id).at, clip.id), d = c2 - 6;
  ok(d >= 9 && d <= 11 && after[0][0] === before[0][0] + d && after.filter((k) => k[0] >= 80).length === before.filter((k) => k[0] >= 80).length && (await rig()).voice.at === c2, `(7) the voice clip moved ${d} frames: its Lips keys moved with it, the text lips stayed`);
  // (8) step + delete
  await frame(0); await p.click('[data-editor="lips"] [data-lipsb="next"]'); await wait(100); const f1 = await S(() => window.__t2.useApp.getState().frame);
  await p.click('[data-editor="lips"] [data-lipsb="del"]'); await wait(150);
  ok(f1 === after[0][0] && !(await lips()).some((k) => k[0] === f1), `(8) key ▶ steps to the first Lips key (${f1}), ✕ Delete key removes it`);
  await p.click('[data-editor="lips"] .guide-btn'); await wait(200); ok(/Voice & Lips/.test(await p.textContent("body")) && /Lips from text/.test(await p.textContent("body")), "(9) the 📖 guide opens on Voice & Lips");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  console.log(fails ? fails + " FAILED" : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
