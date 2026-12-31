// a crash: the app is killed with unsaved work, the next start gives it back; a fault in one panel stays in that panel
const { chromium } = require("playwright"); const URL = process.env.T2_URL || "http://localhost:5200/"; let bad = 0; const ok = (n, v, x = "") => { console.log((v ? "ok   " : "FAIL ") + n, x); if (!v) bad++; };
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] }), c = await b.newContext({ viewport: { width: 1500, height: 900 } });
  const boot = async () => { const p = await c.newPage(); await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady); return p; };
  let p = await boot(); ok("a clean start asks nothing", !(await p.locator(".t2-dialog.ask").count()));
  await p.evaluate(() => { const r = window.__t2.ffd.addStickPerson(window.__t2.useApp.getState().doc.scene, 900, 500); window.__t2.useApp.getState().setScene(r.scene, "Add"); });
  await p.evaluate(() => window.__t2.keepWork());
  const n0 = await p.evaluate(() => Object.keys(window.__t2.useApp.getState().doc.scene.nodes).length);
  const two = await boot(); await two.waitForTimeout(400); ok("a second window does not take an open window's work", !(await two.locator(".t2-dialog.ask").count())); await two.close();
  await p.close({ runBeforeUnload: false }); p = await boot();
  await p.waitForSelector(".t2-dialog.ask", { timeout: 5000 }).catch(() => 0); ok("after the crash it offers the work", /unsaved work/i.test(await p.locator(".t2-dialog.ask").innerText().catch(() => "")));
  await p.click('[data-ask="Restore"]'); await p.waitForTimeout(400); const st = await p.evaluate(() => { const s = window.__t2.useApp.getState(); return { n: Object.keys(s.doc.scene.nodes).length, dirty: s.dirty }; }); ok("the work is back, still marked unsaved", st.n === n0 && st.dirty, JSON.stringify(st));
  // a broken panel
  await p.evaluate(() => window.__t2.useApp.setState({ mode: "animate", timeline: true })); await p.waitForTimeout(500);
  await p.evaluate(() => { const s = window.__t2.useApp.getState(); window.__good = s.doc; window.__t2.useApp.setState({ doc: { ...s.doc, scene: { ...s.doc.scene, anim: { fps: 24, frames: 48, tracks: { [s.doc.scene.root[0]]: { "t.x": 7 } } } } }, selection: [s.doc.scene.root[0]] }); }); await p.waitForTimeout(500);
  const g = await p.evaluate(() => ({ app: !!document.querySelector(".t2-top"), canvas: !!document.querySelector(".t2-gl"), guards: [...document.querySelectorAll("[data-guard]")].map((e) => e.dataset.guard) })); ok("a fault stays in its panel", g.app && g.canvas && g.guards.length > 0 && !g.guards.includes("Tooner"), JSON.stringify(g));
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.evaluate(() => window.__t2.useApp.setState({ doc: window.__good })); for (let i = 0; i < 6 && (await p.locator(".guard-again").count()); i++) await p.evaluate(() => document.querySelector(".guard-again").click()); await p.waitForTimeout(300);
  ok("Try again brings it back", !(await p.locator("[data-guard]").count()) && !!(await p.locator(".t2-timeline, .tl-body, [class*=timeline]").count()));
  // saved = nothing kept
  await p.evaluate(async () => { window.__t2.useApp.setState({ dirty: false }); await window.__t2.keepWork(); }); await p.close({ runBeforeUnload: false }); p = await boot(); await p.waitForTimeout(500); ok("saved work is not offered again", !(await p.locator(".t2-dialog.ask").count()));
  await b.close(); process.exit(bad ? 1 : 0);
})();
