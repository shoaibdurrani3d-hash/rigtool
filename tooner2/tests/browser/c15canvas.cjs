// Bug fixes 2026-12-05 (owner: "rig shows for some time and then hides"; "pose library not showing on our rig"):
// (1) opening / closing the Character Editor 24 times never makes the main canvas lose its WebGL context (the editor releases its own);
// (2) a character whose skeleton lost a bone still gets the library (a visible notice names the missing bone, Help off).
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [], warn = [];
  p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => { if (/Too many active WebGL contexts/.test(m.text())) warn.push(m.text()); });
  await p.addInitScript(() => { try { localStorage.setItem("t2.charTab", "build"); localStorage.removeItem("t2.help"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [], anim: { fps: 24, frames: 48, tracks: {} } } }); });
  await p.click(".char-new").then(() => p.click(".ced-stick")).then(() => p.click(".ced-done")); await p.waitForTimeout(300);
  await p.click('.char-mode[data-cmode="object"]');      // V2: the Character Editor button is in ⬚ Object mode
  for (let i = 0; i < 24; i++) { await p.click(".char-open-editor"); await p.waitForSelector(".ced-win"); await p.waitForTimeout(80); await p.click(".ced-done"); await p.waitForTimeout(40); }
  const lost = await S(() => document.querySelector("canvas.t2-gl").getContext("webgl2").isContextLost());
  const canv = await S(() => document.querySelectorAll("canvas").length);
  ok(!lost && !warn.length, `(1) 24 editor opens: main canvas context lost = ${lost}, "too many contexts" warnings ${warn.length}, canvases on the page ${canv}`);
  // remove the left foot bone (as the editor's Delete bone does), then the library tab
  await S(() => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig), r = ch.extra.rig;
    a.setScene({ ...sc, nodes: { ...sc.nodes, [ch.id]: { ...ch, extra: { ...ch.extra, rig: { ...r, bones: r.bones.filter((x) => x.id !== "ftL"), parts: r.parts.map((q) => (q.bone === "ftL" ? { ...q, bone: "shL" } : q)) } } } } }, "remove foot bone"); a.select([ch.id]); });
  await p.click('.char-mode[data-cmode="pose"]'); await p.waitForSelector(".lib-tabs", { timeout: 8000 }).catch(() => null);
  const note = await p.$eval(".lib-notice", (e) => e.textContent).catch(() => null), tabs = !!(await p.$(".lib-tabs")), vis = note ? await p.isVisible(".lib-notice") : false;
  ok(tabs && note && /Foot L/.test(note) && vis, `(2) skeleton without Foot L: library shown (${tabs}), visible notice "${note}"`);
  await p.click('.lib-item >> nth=3'); await p.waitForTimeout(300);
  const posed = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); return Object.values(ch.extra.rig.pose).filter((v) => v).length + Object.values(ch.extra.rig.fw || {}).filter((v) => v).length; });
  ok(posed > 3, `(3) a library pose applies to it (${posed} bone values set)`);
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
