// Animation 2D library (owner 2026-12-12: no 2D / 3D switch, no 3D Motion inside): Pose > Library on the owner's base character.
// The library carries depth (core/lib3d.ts), so a pose is as drawn from its own view and still right when turned; Animations tab opens
// the 2D animation grid; Angle turns the character (and keys the turn). SHOT = a screenshot path.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "object"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  const addBase = () => p.evaluate(async () => {
    const [doc, anim, ci, ch, base, ed] = await Promise.all(["/src/core/doc.ts", "/src/core/anim.ts", "/src/core/charImport.ts", "/src/modes/character.tsx", "/tests/fixtures/baseCharacter.ts", "/src/ui/charEditor.tsx"].map((u) => import(u)));
    let s = { ...doc.emptyScene(), frame: { ...doc.emptyScene().frame, bg: "#ece6d8" }, anim: { ...anim.newAnim(), frames: 150 } };
    const r = ch.importCharacter(s, base.BASE_CHARACTER_SVG, "biped"); s = ci.attachRest(ed.autoFitPerson(r.scene, r.id), r.id).scene;
    const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: s }); const nd = window.__t2.useApp.getState().doc.scene.nodes[r.id]; window.__t2.useApp.getState().select([r.id]); window.__t2.useApp.getState().setView({ cx: nd.t.x, cy: nd.t.y - 150, zoom: 0.8 }); return r.id;
  });
  const cid = await addBase();
  await wait(300); await p.click('[data-cmode="pose"]'); await p.waitForSelector(".lib-item", { timeout: 15000 });
  const rigNow = () => S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig, cid);
  const tracks = () => S((c) => { const sc = window.__t2.useApp.getState().doc.scene; return (sc.anim && sc.anim.tracks[c]) || {}; }, cid);
  ok(!(await p.$(".lib-mode")) && !(await p.$(".lib-3d")) && (await p.$$(".lib-item .lib-badge")).length === 0, "(1) no 2D / 3D switch, no 3D Motion button, no badges");
  const tabs = await p.$$eval(".lib-tabs button", (bs) => bs.map((x) => x.textContent)); ok(tabs.length === 2 && /Poses/.test(tabs[0]) && /Animations/.test(tabs[1]), "(1) two tabs: " + tabs.join(" / "));
  await p.uncheck(".lib-key"); await p.fill(".lib-search", "crossed"); await wait(100);
  await p.click('.lib-item[data-lib="armscrossed"]'); await wait(100); const r3 = await rigNow();
  ok(Math.abs(r3.fw.faR || 0) > 5 && Math.abs(r3.fw.faL || 0) > 5, `(2) Arms Crossed carries depth: the forearms swing forward too (faR ${(r3.fw.faR || 0).toFixed(1)}, faL ${(r3.fw.faL || 0).toFixed(1)})`);
  // Angle 135: the character turns, keyed with Key it
  await p.check(".lib-key"); await S(() => window.__t2.useApp.getState().setFrame(5)); await p.click('.lib-angle button[data-angle="135"]'); await p.click('.lib-item[data-lib="armscrossed"]'); await wait(150);
  let tr = await tracks(); ok((await rigNow()).view === 135 && (tr["rig.view"] || []).some((k) => k.f === 5 && k.v === 135), "(3) Angle 135: turned to 135 and the turn keyed at frame 5");
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  // As drawn: a side pose turns to 90
  await p.click('.lib-angle button[data-angle="drawn"]'); await p.fill(".lib-search", "tiptoe"); await wait(80); await S(() => window.__t2.useApp.getState().setFrame(10)); await p.click('.lib-item[data-lib="tiptoe"]'); await wait(120);
  ok((await rigNow()).view === 90, "(3) As drawn: Tiptoe (drawn from the side) turns the character to 90");
  // Animations tab: the 2D grid opens; Walk at 270 is keyed from the playhead with its turn
  await p.fill(".lib-search", ""); await p.click('.lib-tabs button[data-tab="anims"]'); await wait(150);
  ok(await p.$eval('.lib-tabs button[data-tab="anims"]', (e) => e.classList.contains("on")) && (await p.$$(".lib-item")).length > 20 && !!(await p.$(".lib-loops")), "(4) the Animations tab opens: the animation grid with Loops / Speed");
  await p.fill(".lib-search", ""); await p.selectOption(".lib-cat", "Locomotion"); await p.click('.lib-angle button[data-angle="270"]'); await S(() => window.__t2.useApp.getState().setFrame(30)); await p.click('.lib-item[data-lib="walk"]'); await wait(200);
  tr = await tracks(); const th = tr["rig.f.thR"] || [];
  ok((tr["rig.view"] || []).some((k) => k.f === 30 && k.v === 270) && th.some((k) => k.f === 30) && th.length > 6, `(4) Walk at Angle 270: view keyed at 30, ${th.length} thigh keys from frame 30`);
  ok((tr["t.x"] || []).length >= 2, "(4) it travels (side view): " + (tr["t.x"] || []).map((k) => Math.round(k.v)).join(" -> "));
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
