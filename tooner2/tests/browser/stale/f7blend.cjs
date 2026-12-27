// F7 (blending facial clips): two takes on the 🎬 Facial Clip row - overlap = crossfade, Blend in / out typed and dragged on the bar,
// ↔ Blend into the next joins them, Ease / Linear curve, the in-between frames really mix the two takes, the guide - on the base character.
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
  const cid = await S(async () => {      // the base character + two takes: A looks right (frames 10-40), B looks left (50-80)
    const [doc, anim, ex, FC] = await Promise.all(["/src/core/doc.ts", "/src/core/anim.ts", "/tests/fixtures/charExamples.ts", "/src/core/faceClips.ts"].map((u) => import(u)));
    const s0 = { ...doc.emptyScene(), frame: { ...doc.emptyScene().frame, bg: "#ece6d8" }, anim: { ...anim.newAnim(), frames: 120 } }, r = ex.addLayeredHead360(s0);
    const fr = (v) => Array.from({ length: 30 }, () => ({ "rig.hx": v, "rig.e.mouth.Open": v > 0 ? 0.6 : 0 }));
    let s = FC.addFClip(r.scene, { ...FC.clipFromFrames(r.id, "Right", 10, fr(1)), id: "ca" }); s = FC.addFClip(s, { ...FC.clipFromFrames(r.id, "Left", 50, fr(-1)), id: "cb" });
    const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: s }); window.__t2.useApp.getState().select([r.id]); return r.id;
  });
  await wait(300);
  const hxAt = (f) => S(([c, f]) => { const a = window.__t2.useApp.getState(); a.setFrame(f); return window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.hx; }, [cid, f]);
  const clip = (id) => S((id) => (window.__t2.useApp.getState().doc.scene.anim.fclips || []).find((q) => q.id === id), id);
  ok(await hxAt(45) === 0 && await hxAt(50) === -1, "(0) apart: between the takes neutral, then a cut into Left");
  // (1) the Face Puppet window: ↔ Blend into the next over 8 frames from Right = Left moves up to touch it and fades in
  await p.click(".fp-open"); await p.waitForSelector('[data-editor="fpup"] [data-fclip="ca"]', { timeout: 8000 });
  await p.fill('[data-editor="fpup"] [data-fclip="ca"] [data-fc="into"]', "8"); await p.click('[data-editor="fpup"] [data-fclip="ca"] [data-fcb="into"]'); await wait(200);
  let B = await clip("cb"); ok(B.at === 40 && B.blendIn === 8, `(1) ↔ Blend into the next: Left now starts at ${B.at} (touching Right) with Blend in ${B.blendIn}`);
  const h40 = await hxAt(40), h44 = await hxAt(44), h48 = await hxAt(48);
  ok(h40 === 1 && h44 > -0.2 && h44 < 0.2 && h48 === -1, `(1) frames 40 / 44 / 48: ${h40} → ${h44.toFixed(2)} → ${h48} (Right's last pose eases into Left, no cut)`);
  // (2) Linear curve: a quarter of the way = 1 - 2 × 0.25
  await p.selectOption('[data-editor="fpup"] [data-fclip="cb"] [data-fc="curve"]', "linear"); await wait(150); const h42 = await hxAt(42);
  ok(Math.abs(h42 - 0.5) < 1e-6, `(2) Linear curve: frame 42 = ${h42.toFixed(2)} (even fade)`);
  // (3) overlap = crossfade by itself: move Left to start at 30 (10 frames over Right)
  await S(async () => { const FC = await import("/src/core/faceClips.ts"), a = window.__t2.useApp.getState(); a.setScene(FC.setFClip(a.doc.scene, "cb", { at: 30, blendIn: undefined, curve: undefined }), "move"); }); await wait(150);
  const o = await p.textContent('[data-editor="fpup"] [data-fclip="cb"]'), h35 = await hxAt(35);
  ok(/crossfades 10 f/.test(o) && Math.abs(h35) < 1e-6, `(3) overlapping 10 frames: the window says it crossfades over the overlap; frame 35 = ${h35.toFixed(2)} (half way, ease)`);
  // (4) Blend out typed on Left = it fades back to neutral at its end
  await p.fill('[data-editor="fpup"] [data-fclip="cb"] [data-fc="bout"]', "6"); await wait(150); const e = (await clip("cb")).at + 30;
  const hA = await hxAt(e - 7), hB = await hxAt(e - 1); ok(hA === -1 && hB === 0 && (await clip("cb")).blendOut === 6, `(4) Blend out 6: ${hA} six frames before the end, ${hB} on its last frame`);
  // (5) the timeline: ramps + drag the Blend in dot on Right 5 frames = Blend in 5
  await S(() => window.__t2.useApp.setState({ timeline: true })); await S((c) => window.__t2.useApp.getState().select([c]), cid); await wait(400);
  ok((await p.$$(".fc-ramp")).length >= 2, "(5) the fades show as ramps on the clip bars");
  const pxF = await S(() => { const t = [...document.querySelector(".tl-ruler").querySelectorAll(".tick")]; return (t[1].getBoundingClientRect().left - t[0].getBoundingClientRect().left) / (+t[1].textContent - +t[0].textContent); });
  const dot = await p.$('[data-fcbin="ca"]'); await dot.scrollIntoViewIfNeeded(); await wait(150); const db = await dot.boundingBox();
  await p.mouse.move(db.x + 4, db.y + 4); await p.mouse.down(); await p.mouse.move(db.x + 4 + pxF * 2.5, db.y + 4, { steps: 3 }); await p.mouse.move(db.x + 4 + pxF * 5, db.y + 4, { steps: 3 }); await p.mouse.up(); await wait(200);
  const A = await clip("ca"); ok(A.blendIn >= 4 && A.blendIn <= 6 && A.at === 10, `(5) dragging Right's gold dot: Blend in ${A.blendIn}, the clip did not move`);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.click('[data-editor="fpup"] .guide-btn'); await wait(200); ok(/Blending clips/.test(await p.textContent("body")) && /Blend into the next/.test(await p.textContent("body")), "(6) the 📖 guide explains blending clips");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  console.log(fails ? fails + " FAILED" : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
