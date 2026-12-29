// A2 focus solo (2026-12-05): with a layer soloed, play / scrub compute only it. Checks: the status label; frame calculation is faster
// with focus than without (same solo); the soloed walker's picture is the same; solo off = every walker posed at the current frame.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charTab", "all"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await S(async () => { const m = await import("/tests/fixtures/charScenes.ts"), r = m.exampleDoc(m.CHAR_EXAMPLES.find((q) => q.id === "focus")); window.__t2.useApp.getState().loadDoc(r.doc); }); await p.waitForTimeout(1500);
  await S(() => { const a = window.__t2.useApp; a.setState({ playing: false }); a.getState().select([]); a.getState().setTool("select"); a.getState().setFrame(0); }); await p.waitForTimeout(700);
  const label = await p.$eval(".focus-stat", (e) => e.textContent).catch(() => null);
  ok(label && /Focus: 2 of 213/.test(label), `(1) status bar: "${label}"`);
  // time of the frame calculation (setFrame = keys + rigs), 48 frames, focus on vs off (both with the solo)
  const time = (on) => S((on) => { window.__t2.focusMode.on = on; const st = window.__t2.useApp.getState(), t0 = performance.now(); for (let k = 0; k < 3; k++) for (let f = 1; f <= 48; f++) st.setFrame(f); return (performance.now() - t0) / 144; }, on);
  await time(true); await time(false);
  const tOn = await time(true), tOff = await time(false);
  ok(tOn * 2 < tOff, `(2) calculating one frame: focus ${tOn.toFixed(2)} ms, without focus ${tOff.toFixed(2)} ms (${(tOff / tOn).toFixed(1)}x)`);
  // the soloed walker's picture: focus on = focus off
  const shot = async (on) => { await S(async (on) => { window.__t2.focusMode.on = on; const st = window.__t2.useApp.getState(); st.setFrame(0); st.setFrame(30); await window.__t2.idle(); }, on); await p.waitForTimeout(300); return p.screenshot({ clip: { x: 340, y: 100, width: 960, height: 560 } }); };
  const A = await shot(true), B = await shot(false);
  const diff = await S(async ([a, c]) => {
    const load = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
    const [X, Y] = await Promise.all([load(a), load(c)]), cv = document.createElement("canvas"); cv.width = X.width; cv.height = X.height; const x = cv.getContext("2d");
    x.drawImage(X, 0, 0); const da = x.getImageData(0, 0, cv.width, cv.height).data; x.drawImage(Y, 0, 0); const db = x.getImageData(0, 0, cv.width, cv.height).data;
    let n = 0, ink = 0; for (let i = 0; i < da.length; i += 4) { if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 24) n++; if (da[i] + da[i + 1] + da[i + 2] < 200) ink++; } return { n, ink };
  }, ["data:image/png;base64," + A.toString("base64"), "data:image/png;base64," + B.toString("base64")]);
  ok(diff.n === 0 && diff.ink > 300, `(3) soloed walker picture the same with / without focus (${diff.n} pixels differ, ${diff.ink} dark pixels)`);
  // solo off at frame 30 (as the ◐ button does): every walker posed at frame 30
  const arms = () => S(() => { const sc = window.__t2.useApp.getState().doc.scene; return Object.values(sc.nodes).filter((n) => n.name === "Limb uaR").map((n) => [n.t.x, n.t.y, n.t.rot].map((v) => Math.round(v * 100) / 100).join(",")); });
  await S(() => { const st = window.__t2.useApp.getState(); window.__t2.focusMode.on = false; st.setFrame(10); window.__t2.focusMode.on = true; st.setFrame(30); });      // hidden walkers left at frame 10
  const stale = await arms();
  await S(() => { const st = window.__t2.useApp.getState(), sc = st.doc.scene; st.setScene({ ...sc, anim: { ...sc.anim, layers: {} } }, "Solo"); });
  const after = await arms();
  await S(() => { window.__t2.focusMode.on = false; const st = window.__t2.useApp.getState(); st.setFrame(0); st.setFrame(30); }); const truth = await arms();
  ok(after.join("|") === truth.join("|") && stale.join("|") !== truth.join("|"), `(4) solo off: all ${after.length} walkers at frame 30 at once (while soloed ${stale.filter((v, i) => v !== truth[i]).length} were not)`);
  await p.waitForTimeout(600); ok(!(await p.$(".focus-stat")), "(5) the Focus label goes away with solo off");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
