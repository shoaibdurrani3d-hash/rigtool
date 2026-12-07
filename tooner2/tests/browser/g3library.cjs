// G3a: the 3D library (TOONER2_FEATURE_PLAN.md "G3 plan", mockup m14) on the owner's base character - Pose > Library [2D | 3D]
// (3D the default, remembered), a 3D pose has both angles (crossed arms swing forward), 2D as drawn; 3D Motion: Library 3D motions
// make bands marked 3D. SHOT = a screenshot path.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { if (!sessionStorage.getItem("g3")) { localStorage.setItem("t2.libMode", ""); sessionStorage.setItem("g3", "1"); } localStorage.setItem("t2.charMode", "object"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  const addBase = () => p.evaluate(async () => {
    const [doc, anim, ci, ch, base, ed] = await Promise.all(["/src/core/doc.ts", "/src/core/anim.ts", "/src/core/charImport.ts", "/src/modes/character.tsx", "/src/data/baseCharacter.ts", "/src/ui/charEditor.tsx"].map((u) => import(u)));
    let s = { ...doc.emptyScene(), frame: { ...doc.emptyScene().frame, bg: "#ece6d8" }, anim: { ...anim.newAnim(), frames: 150 } };
    const r = ch.importCharacter(s, base.BASE_CHARACTER_SVG, "biped"); s = ci.attachRest(ed.autoFitPerson(r.scene, r.id), r.id).scene;
    const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: s }); const nd = window.__t2.useApp.getState().doc.scene.nodes[r.id]; window.__t2.useApp.getState().select([r.id]); window.__t2.useApp.getState().setView({ cx: nd.t.x, cy: nd.t.y - 150, zoom: 0.8 }); return r.id;
  });
  const cid = await addBase();
  await wait(300); await p.click('[data-cmode="pose"]'); await p.waitForSelector(".lib-item", { timeout: 15000 });
  const rigNow = () => S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig, cid);
  ok(await p.$eval('.lib-mode button[data-mode="3d"]', (e) => e.classList.contains("on")), "(1) Pose > Library: [2D | 3D], 3D on by default");
  ok((await p.$$(".lib-item .lib-badge")).length > 20, "(1) 3D entries carry the auto / checked badge");
  await p.uncheck(".lib-key"); await p.fill(".lib-search", "crossed"); await wait(100);
  await p.click('.lib-item[data-lib="armscrossed"]'); await wait(100); const r3 = await rigNow();
  ok(Math.abs(r3.fw.faR || 0) > 5 && Math.abs(r3.fw.faL || 0) > 5, `(2) 3D Arms Crossed: the forearms swing forward too (faR ${(r3.fw.faR || 0).toFixed(1)}, faL ${(r3.fw.faL || 0).toFixed(1)})`);
  await S((c) => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, nd = sc.nodes[c]; a.setScene({ ...sc, nodes: { ...sc.nodes, [c]: { ...nd, extra: { ...nd.extra, rig: { ...nd.extra.rig, view: 150 } } } } }, "view"); }, cid); await wait(200);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.click('.lib-mode button[data-mode="2d"]'); await wait(100);
  ok((await p.$$(".lib-item .lib-badge")).length === 0 && (await S(() => localStorage.getItem("t2.libMode"))) === "2d", "(3) 2D: no badges, the choice remembered");
  await p.click('.lib-item[data-lib="armscrossed"]'); await wait(100); const r2 = await rigNow();
  ok(!r2.fw.faR && !r2.fw.faL, "(3) 2D Arms Crossed: as drawn (no forward swing)");
  await p.reload(); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  ok((await S(() => localStorage.getItem("t2.libMode"))) === "2d", "(3) still 2D after a reload");
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  const cid2 = await addBase(); await wait(300);
  if (cid2) {
    await p.click('[data-cmode="pose"]'); await p.waitForSelector(".lib-mode", { timeout: 15000 });
    ok(await p.$eval('.lib-mode button[data-mode="2d"]', (e) => e.classList.contains("on")), "(3) the switch shows 2D after the reload");
    await p.click('.lib-mode button[data-mode="3d"]');
    // 3D Motion: Library 3D -> the band is marked 3D, both angles keyed
    await p.click(".lib-3d"); await p.waitForSelector(".m3-libmode"); await wait(300);
    ok(await p.$eval('.m3-libmode button[data-mode="3d"]', (e) => e.classList.contains("on")), "(4) 3D Motion: Library 3D on (the same setting)");
    await p.click(".m3-item"); await wait(500); await p.click(".m3-apply"); await wait(300);
    const band = await S((c) => { const r = window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig; return r.m3 && r.m3.bands[0]; }, cid2);
    ok(band && band.src.d3 === true, "(4) the band of a Library 3D motion is marked 3D: " + (band && band.name));
  } else ok(false, "(3) a character is there after the reload (to check the switch)");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
