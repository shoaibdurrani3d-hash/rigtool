// K5 (TOONER2_FEATURE_PLAN.md "K plan"): presets under "User Created" - the old lists move in (brushes, light setups, FFD), Save preset
// keeps a JSON preset, ⬇ exports it as a file, Import reads it back, ✕ (twice) deletes. Brushes (Brush Settings in the Create step) and
// light setups (Look & Light). Poses / animations / 3D Motion: not run here (owner: creation first).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "t2k5-"));
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true }), p = await ctx.newPage(), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { if (!sessionStorage.getItem("k5")) { for (const k of Object.keys(localStorage)) if (k.startsWith("t2.presets")) localStorage.removeItem(k);
    localStorage.setItem("t2.brushPresets", JSON.stringify([{ name: "Old brush", s: { size: 12, hardness: 0.5 } }]));
    localStorage.setItem("t2.mysetups", JSON.stringify([{ id: "my-old", label: "Old setup", note: "", bg: "#223344", custom: true, autoLights: false, look: {}, lights: [] }]));
    sessionStorage.setItem("k5", "1"); } localStorage.setItem("t2.charMode", "object"); window.__t2NoPicker = true; } catch {} });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), ls = (k) => S((k) => JSON.parse(localStorage.getItem(k) || "[]"), k);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  // brushes: the Create step's Brush Settings
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await p.click(".char-new"); await p.waitForSelector(".cc-tools"); await p.click('.cc-tools [data-ctool="paintbrush"]'); await p.click(".cc-brush-settings"); await wait(200);
  ok(!!(await p.$('.bs-win .uc-head[data-uc="brush"]')) && !!(await p.$('.bs-win .uc-list [data-preset="Old brush"]')), "(1) Brush Settings: User Created, with the brush saved before K5 moved in");
  await p.fill(".bs-name", "Test brush"); await p.click(".bs-save"); await wait(250);
  let list = await ls("t2.presets.brush");
  ok(!!(await p.$('.bs-win .uc-list [data-preset="Test brush"]')) && list.some((q) => q.name === "Test brush" && q.format === "tooner2-preset" && q.kind === "brush" && q.data.size > 0), "(2) Save brush: listed under User Created, kept as a preset (JSON)");
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click('.bs-win .uc-list [data-preset="Test brush"] .uc-export')]);
  const file = path.join(dir, dl.suggestedFilename()); await dl.saveAs(file); const exp = JSON.parse(fs.readFileSync(file, "utf8"));
  ok(dl.suggestedFilename() === "Test brush (brush).t2preset.json" && exp.name === "Test brush" && exp.kind === "brush", "(3) ⬇ Export: a JSON file " + dl.suggestedFilename());
  await p.click('.bs-win .uc-list [data-preset="Test brush"] .uc-del'); await p.click('.bs-win .uc-list [data-preset="Test brush"] .uc-del'); await wait(200);
  ok(!(await p.$('.bs-win .uc-list [data-preset="Test brush"]')) && !(await ls("t2.presets.brush")).some((q) => q.name === "Test brush"), "(4) ✕ twice: deleted");
  const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.click('.bs-win .uc-head[data-uc="brush"] .uc-import')]); await fc.setFiles(file); await wait(300);
  ok(!!(await p.$('.bs-win .uc-list [data-preset="Test brush"]')), "(5) 📂 Import: the file's brush is back under User Created");
  await p.click('.bs-win .uc-list [data-preset="Old brush"]'); await wait(100);
  ok((await p.$eval('.bs-row[data-k="size"] code', (e) => e.textContent)).startsWith("12"), "(6) clicking a User Created brush uses it (size 12)");
  await p.click(".bs-x"); await p.click(".ced-cancel"); if (await p.$('.t2-dialog.ask [data-ask="Don\'t save"]')) await p.click('.t2-dialog.ask [data-ask="Don\'t save"]'); await wait(200);
  // light setups: Look & Light
  await p.click('button[data-mode="look"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await wait(200);
  const sec = await p.$('.t2-leftpanel [data-uc="light"]'); if (!sec) { const h = await p.$("text=💡 Light setups"); if (h) await h.click(); await wait(200); }
  ok(!!(await p.$('[data-uc="light"]')) && !!(await p.$('[data-mysetup="Old setup"]')), "(7) Light setups: User Created, with the setup saved before K5 moved in");
  await p.fill(".setup-name", "Night test"); await p.click(".save-setup"); await wait(250);
  list = await ls("t2.presets.light");
  ok(!!(await p.$('[data-mysetup="Night test"]')) && list.some((q) => q.name === "Night test" && q.kind === "light" && Array.isArray(q.data.lights)), "(8) Save preset: the scene's lights + look as a light preset");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
