// Guides (owner 2026-12-08): a 📖 button at the top left of feature section titles opens a detailed guide (options, looks, animation
// ideas, tips) with Save as PDF and a list of every guide. Checked on the Brush panel, Brush Settings sections, the options bar and the
// Character Editor's Create step. SHOT = folder.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOT;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  await p.keyboard.press("Shift+B"); await wait(300);
  const title = () => p.$eval(".guide-win .guide-hd h2", (e) => e.textContent);
  ok(!!(await p.$('.sec[data-sec="brushset"] .sec-head .guide-btn')), "(1) the Brush section title has a 📖 button at its top left");
  await p.click('.sec[data-sec="brushset"] .sec-head .guide-btn'); await wait(150);
  const t1 = await title(), rows = await p.$$eval(".guide-win .guide-opts tr", (e) => e.length), looks = await p.$$eval(".guide-win .guide-card", (e) => e.length), n = await p.$$eval(".guide-win .guide-list button", (e) => e.length);
  ok(t1.includes("Brush tool") && rows >= 5 && looks >= 5 && !!(await p.$(".guide-win .guide-pdf")) && n >= 25, `(1) the guide: "${t1}" - ${rows} options, ${looks} looks / animation ideas, Save as PDF, ${n} guides in the list`);
  if (SHOT) await p.screenshot({ path: SHOT + "/guide-brush.png" });
  await p.click('.guide-win .guide-list button:has-text("Liquify")'); ok((await title()).includes("Liquify"), "(2) the list opens another guide (Liquify)");
  await p.click(".guide-win .guide-x"); ok(!(await p.$(".guide-win")), "(2) ✕ closes it");
  await p.keyboard.press("F5"); await wait(150); await p.click('.bs-win [data-sec="scat"]');
  await p.click(".bs-win .bs-pane-hd .guide-btn"); ok((await title()).includes("Scattering"), "(3) Brush Settings: each section has its own guide (Scattering)");
  await p.click(".guide-win .guide-x"); await p.click(".bs-win .bs-x");
  await p.click(".brush-bar .guide-btn"); ok((await title()).includes("options bar"), "(4) the options bar's guide"); await p.click(".guide-win .guide-x");
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.click(".char-new"); await p.waitForSelector(".step-create .cc-canvas .t2-viewport");
  await p.click('.cc-tools [data-ctool="curve"]'); await wait(100);
  await p.click(".cc-opts h4 .guide-btn"); ok((await title()).includes("Curvature pen"), "(5) the Create step: the tool card's guide (Curvature pen)"); await p.click(".guide-win .guide-x");
  await p.click(".cc-layers h4 .guide-btn"); ok((await title()).includes("Layers"), "(5) the Layers card's guide");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
