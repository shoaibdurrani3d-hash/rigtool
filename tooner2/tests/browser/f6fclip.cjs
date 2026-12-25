// F6 (Cartoon Animator's Facial Clip track): a Face Puppet take recorded as ONE clip on the 🎬 Facial Clip row; it drives the face while it
// plays; drag = move, right edge = loop, Ctrl + edge = speed; a key added inside its range wins; Break / Flatten / Delete in the Face Puppet
// window; the guide - on the owner's base character (charExamples.addLayeredHead360).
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
  const cid = await S(async () => {
    const [doc, anim, ex] = await Promise.all(["/src/core/doc.ts", "/src/core/anim.ts", "/tests/fixtures/charExamples.ts"].map((u) => import(u)));
    const s0 = { ...doc.emptyScene(), frame: { ...doc.emptyScene().frame, bg: "#ece6d8" }, anim: { ...anim.newAnim(), frames: 120 } }, r = ex.addLayeredHead360(s0);
    const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: r.scene }); window.__t2.useApp.getState().select([r.id]); window.__t2.useApp.getState().setView({ zoom: 2.4 }); return r.id;
  });
  await wait(300);
  const rig = () => S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig, cid);
  const clips = () => S(() => window.__t2.useApp.getState().doc.scene.anim.fclips || []);
  const frame = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  // (1) Character › Face › 🎎 Face Puppet; Look Around; record from frame 10 as a clip (the default)
  await p.click(".fp-open"); await p.waitForSelector('[data-editor="fpup"] [data-preset="Look Around"]', { timeout: 8000 }); await p.click('[data-editor="fpup"] [data-preset="Look Around"]');
  ok(await p.isChecked('[data-editor="fpup"] [data-fp="asclip"]'), "(1) Record as a clip is on by default");
  await frame(10); await p.mouse.move(1500, 150); await p.keyboard.press("Control+Enter");
  for (let i = 0; i < 10; i++) { await p.mouse.move(1500 - i * 120, 150 + i * 50, { steps: 3 }); await wait(55); } await wait(150); await p.keyboard.press("Escape"); await wait(350);
  let cl = await clips(), tr = await S((c) => window.__t2.useApp.getState().doc.scene.anim.tracks[c] || {}, cid);
  ok(cl.length === 1 && cl[0].at === 10 && cl[0].len > 8 && cl[0].keys["rig.hx"].length > 2 && !(tr["rig.hx"] || []).length, `(1) the take is ONE clip "${cl[0] && cl[0].name}" at 10, ${cl[0] && cl[0].len} frames - no keys on the Head row`);
  const c0 = cl[0], mid = 10 + Math.floor(c0.len / 2), want = c0.keys["rig.hx"].find((k) => k.f >= Math.floor(c0.len / 2));
  // (2) it drives the face while it plays, neutral before it
  await frame(mid); let r = await rig(); const hxMid = r.hx; await frame(4); r = await rig();
  ok(Math.abs(hxMid) > 0.05 && r.hx === 0, `(2) while the clip plays the head follows the take (hx ${hxMid.toFixed(2)} at ${mid}); before it neutral`);
  // (3) the timeline: 🎬 Facial Clip row with the bar; drag = move 10 frames later
  await S(() => window.__t2.useApp.setState({ timeline: true })); await S((c) => window.__t2.useApp.getState().select([c]), cid); await wait(400);
  const pxF = await S(() => { const t = [...document.querySelector(".tl-ruler").querySelectorAll(".tick")]; return (t[1].getBoundingClientRect().left - t[0].getBoundingClientRect().left) / (+t[1].textContent - +t[0].textContent); });
  let bar = await p.$(`[data-fcbar="${c0.id}"]`); ok(!!bar && /Facial Clip/.test(await S(() => document.querySelector('[data-prop$="|fclip"]')?.textContent || "")), "(3) timeline: the 🎬 Facial Clip row shows the take as one bar");
  let bb = await bar.boundingBox(); await p.mouse.move(bb.x + 20, bb.y + bb.height / 2); await p.mouse.down(); await p.mouse.move(bb.x + 20 + pxF * 5, bb.y + bb.height / 2, { steps: 3 }); await p.mouse.move(bb.x + 20 + pxF * 10, bb.y + bb.height / 2, { steps: 3 }); await p.mouse.up(); await wait(250);
  cl = await clips(); ok(cl[0].at >= 19 && cl[0].at <= 21, `(3) drag the bar: the clip moved to ${cl[0].at}`);
  // (4) right edge = loop, Ctrl + edge = speed
  bar = await p.$(`[data-fcedge="${c0.id}"]`); bb = await bar.boundingBox(); const len = cl[0].len;
  await p.mouse.move(bb.x + 2, bb.y + bb.height / 2); await p.mouse.down(); await p.mouse.move(bb.x + 2 + pxF * len * 0.5, bb.y + bb.height / 2, { steps: 3 }); await p.mouse.move(bb.x + 2 + pxF * len, bb.y + bb.height / 2, { steps: 3 }); await p.mouse.up(); await wait(250);
  cl = await clips(); const loops = cl[0].loop; ok(loops >= 1.75 && loops <= 2.25, `(4) right edge dragged one length further = ${loops} loops`);
  // back to 1 loop so the edge stays left of the right panel, then Ctrl + drag it to half the length
  await S(async (id) => { const F = await import("/src/core/faceClips.ts"), a = window.__t2.useApp.getState(); a.setScene(F.setFClip(a.doc.scene, id, { loop: undefined }), "loop 1"); }, c0.id);
  await wait(300); bar = await p.$(`[data-fcedge="${c0.id}"]`); bb = await bar.boundingBox();
  await p.keyboard.down("Control"); await p.mouse.move(bb.x + 2, bb.y + bb.height / 2); await p.mouse.down(); await p.mouse.move(bb.x + 2 - pxF * len * 0.25, bb.y + bb.height / 2, { steps: 4 }); await p.mouse.move(bb.x + 2 - pxF * len * 0.5, bb.y + bb.height / 2, { steps: 4 }); await p.mouse.up(); await p.keyboard.up("Control"); await wait(250);
  cl = await clips();
  ok(cl[0].speed > 1.8 && cl[0].speed < 2.2, `(4) Ctrl + edge dragged to half as long = speed ${Math.round(cl[0].speed * 100)} %`);
  // (5) a key added inside its range wins for that value
  await S((c) => { const a = window.__t2.useApp.getState(); a.setFrame(30); }, cid); await S(async (c) => { const F = await import("/src/core/faceKeys.ts"), a = window.__t2.useApp.getState(); a.setScene(F.keyMany(a.doc.scene, c, 30, { "rig.hx": -0.9 }), "key"); a.setFrame(36); }, cid); await wait(150);
  r = await rig(); ok(r.hx === -0.9, "(5) a head key added inside the clip's range wins there (the take still drives the rest)");
  // (6) the window: speed / loops numbers, Break at the playhead, Flatten, Delete
  await S(() => window.__t2.useApp.getState().setTool("fpup")); await p.waitForSelector(`[data-editor="fpup"] [data-fclip="${c0.id}"]`); await p.fill(`[data-editor="fpup"] [data-fclip="${c0.id}"] [data-fc="speed"]`, "100"); await wait(150);
  await p.fill(`[data-editor="fpup"] [data-fclip="${c0.id}"] [data-fc="loop"]`, "1"); await wait(150); cl = await clips(); ok((cl[0].speed ?? 1) === 1 && (cl[0].loop ?? 1) === 1, "(6) the window: Speed 100 %, Loops 1 typed");
  await frame(cl[0].at + 4); await p.click(`[data-editor="fpup"] [data-fclip="${c0.id}"] [data-fcb="break"]`); await wait(200); cl = await clips();
  ok(cl.length === 2 && cl[1].at === cl[0].at + 4, `(6) ✂ Break at the playhead: two clips (${cl.map((q) => q.at + "+" + q.len).join(", ")})`);
  await p.click(`[data-editor="fpup"] [data-fclip="${cl[1].id}"] [data-fcb="flatten"]`); await wait(200); cl = await clips(); tr = await S((c) => window.__t2.useApp.getState().doc.scene.anim.tracks[c] || {}, cid);
  ok(cl.length === 1 && (tr["rig.hx"] || []).some((k) => k.f > cl[0].at + 4), "(6) ⇣ Flatten: the second clip is now keys on the Head row");
  await p.click(`[data-editor="fpup"] [data-fclip="${cl[0].id}"] [data-fcb="del"]`); await wait(150); ok((await clips()).length === 0, "(6) ✕ Delete");
  if (process.env.SHOT) { await S((c) => { const a = window.__t2.useApp.getState(); a.undo(); a.undo(); a.undo(); }, cid); await wait(300); await p.screenshot({ path: process.env.SHOT }); }
  await p.click('[data-editor="fpup"] .guide-btn'); await wait(200); ok(/Record as a clip/.test(await p.textContent("body")) && /Facial clips/.test(await p.textContent("body")), "(7) the 📖 guide explains facial clips");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  console.log(fails ? fails + " FAILED" : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
