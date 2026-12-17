const { chromium } = require("playwright"); const out = process.argv[2];
(async () => { const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "object"); localStorage.removeItem("t2.editorWins.v2"); localStorage.setItem("t2.poseTab", "2d"); } catch {} });
  await p.goto("http://localhost:5200/"); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 90000 });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.waitForTimeout(800);
  const S = (f, a) => p.evaluate(f, a), shot = async (n, clip) => { await p.waitForTimeout(700); await p.screenshot({ path: `${out}/${n}.png`, ...(clip ? { clip } : {}) }); };
  await p.click('[data-ready="ben"]'); await p.waitForTimeout(2500); await shot("01_ben");
  await p.click('[data-cmode="pose"]'); await p.waitForTimeout(600); await p.click('[data-ptab2="3d"]'); await p.waitForTimeout(1500); await shot("02_lib");
  await p.fill(".m3-search", "walk"); await p.waitForTimeout(400); await shot("03_search");
  await p.click('.m3-tile[data-m3="walk"]'); await p.waitForTimeout(2500); await shot("04_window");
  await p.click('[data-proj="45"]'); await p.waitForTimeout(1500); await shot("05_proj45");
  await p.click('.m3-tabs3 [data-tab="body"]'); await p.waitForTimeout(800); await shot("06_body");
  await p.click('.m3-tabs3 [data-tab="proj"]'); await p.waitForTimeout(400);
  await p.click(".m3-apply"); await p.waitForTimeout(2000); await S(() => window.__t2.useApp.setState({ timeline: true, playing: false })); await p.waitForTimeout(800); await shot("07_applied");
  // second motion: Wave at frame 30 with a blend
  await S(() => window.__t2.useApp.getState().setFrame(30)); await p.fill(".m3-search", "wave"); await p.waitForTimeout(400); await p.click('.m3-tile[data-m3="wave"]'); await p.waitForTimeout(2500);
  await p.click('[data-proj="45"]'); await p.waitForTimeout(1200); await shot("08_wave");
  await p.click(".m3-apply"); await p.waitForTimeout(2000); await S(() => window.__t2.useApp.setState({ playing: false })); await shot("09_two");
  console.log(await S(() => JSON.stringify((window.__t2.useApp.getState().doc.scene.anim.mclips || []).map((q) => [q.name, q.at, q.len, q.loop]))));
  await S(() => { const a = window.__t2.useApp.getState(); a.select([]); a.setTool("select"); }); 
  for (const f of [0, 6, 12, 18, 36, 44]) { await S((f) => window.__t2.useApp.getState().setFrame(f), f); await shot("f_" + f); }
  console.log(errs.join("\n") || "no page errors"); await b.close(); })();
