// BR1 (TOONER2_FEATURE_PLAN.md "BR plan", mockup m16): the brush engine - a Brush stroke is its centre path + the brush (recipe + pen
// samples), painted by stamping the tip; Brush Settings (F5) with Photoshop's sections (BR1: Tip Shape, Shape Dynamics, Scattering,
// Transfer, Smoothing; the BR2 ones listed, off); Apply repaints selected strokes; the Curvature pen / Liquify edit the path and the stroke
// stays a brush stroke; Smoothing: Pulled String + Catch-up on stroke end; Join into one shape = the older filled outline. SHOT = folder.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOT;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [], ground: undefined, frame: { ...s.doc.scene.frame, bg: "#ffffff" } } }); window.__t2.useApp.setState({ selection: [], fillColor: "#202030" }); });
  await p.keyboard.press("Home"); await wait(200);
  const W = (x, y) => S(([x, y]) => window.__t2.worldToClient(x, y), [x, y]);
  const last = () => S(() => { const s = window.__t2.useApp.getState(), r = s.doc.scene.root; return s.doc.scene.nodes[r[r.length - 1]]; });
  const draw = async (pts) => { const c = []; for (const [x, y] of pts) c.push(await W(x, y)); await p.mouse.move(...c[0]); await p.mouse.down(); for (const q of c.slice(1)) await p.mouse.move(q[0], q[1], { steps: 3 }); await p.mouse.up(); await wait(200); return last(); };
  const wave = (y0) => Array.from({ length: 16 }, (_, i) => [600 + i * 45, y0 + Math.sin(i / 2.2) * 50]);
  // ink count in a box of the screen (the rendered stroke)
  const ink = async (x0, y0, x1, y1) => { const a = await W(x0, y0), c = await W(x1, y1); const buf = await p.screenshot({ clip: { x: a[0], y: a[1], width: c[0] - a[0], height: c[1] - a[1] } }); return S(async (b64) => { const im = new Image(); im.src = "data:image/png;base64," + b64; await im.decode(); const cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height; const x = cv.getContext("2d"); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 300) n++; return n; }, buf.toString("base64")); };
  await p.keyboard.press("Shift+B"); await wait(100);
  await p.click('[data-preset="Hard round"]'); await S(() => window.__t2.useApp.getState());
  const h = await draw(wave(300));
  ok(h && h.name === "Brush stroke" && !h.fill && h.stroke && h.stroke.brush && h.geom.type === "bezier" && !h.geom.closed && h.stroke.brush.pr.length === 48, "(1) a brush stroke = its open centre path + the brush (recipe + 48 pen samples), no filled outline");
  await wait(600); const inkHard = await ink(560, 230, 1340, 370);
  ok(inkHard > 1200, `(1) it is painted on the canvas (${inkHard} ink pixels)`);
  await p.click('[data-preset="Spatter"]'); const sp = await draw(wave(600)); await wait(600); const inkSp = await ink(560, 520, 1340, 680);
  ok(sp.stroke.brush.r.tip === "spatter" && sp.stroke.brush.r.scat.on && inkSp > 80 && inkSp < inkHard * 0.8, `(2) Spatter: scattered spatter dabs (${inkSp} ink pixels vs ${inkHard} for Hard round)`);
  if (SHOT) await p.screenshot({ path: SHOT + "/br1-strokes.png" });
  // F5: Brush Settings
  await p.keyboard.press("F5"); await wait(200);
  const secs = await p.$$eval(".bs-win .bs-secs [data-sec]", (els) => els.map((e) => [e.getAttribute("data-sec"), e.disabled]));
  const off = secs.filter((q) => q[1]).map((q) => q[0]);
  ok(!!(await p.$(".bs-win")) && secs.length === 16 && ["texture", "dual", "color", "pose", "noise", "wet", "build", "protect"].every((k) => off.includes(k)) && !off.includes("dyn"), `(3) F5 = Brush Settings: Photoshop's 13 sections + vector options + brush from art (${secs.length}; BR2 ones off: ${off.join(",")})`);
  await p.click('[data-preset="Hard round"]'); await wait(100);
  ok((await p.$$(".bs-win .bs-tip")).length === 16, "(3) Brush Tip Shape: 16 tips");
  const pv = () => p.$eval(".bs-win canvas.bs-preview", (c) => c.toDataURL());
  const pv0 = await pv(); await p.click('.bs-win .bs-tip[data-tip="star"]'); await wait(100);
  ok((await S(() => 1)) && (await pv()) !== pv0, "(3) picking the Star tip repaints the preview");
  await p.click('.bs-win [data-sec="dyn"]'); const ctl = await p.$$eval('.bs-win .bs-row[data-k="angC"] option', (o) => o.map((q) => q.textContent));
  ok(ctl.join() === "Off,Fade,Pen Pressure,Pen Tilt,Stylus Wheel,Rotation,Initial Direction,Direction", "(4) Shape Dynamics › Angle Control: " + ctl.join(", "));
  // Apply to the selected strokes
  await S((id) => window.__t2.useApp.getState().select([id]), h.id); await wait(150);
  await p.click(".bs-win .bs-apply"); await wait(200);
  const h2 = await S((id) => window.__t2.useApp.getState().doc.scene.nodes[id], h.id);
  ok(h2.stroke.brush.r.tip === "star" && h2.stroke.brush.pr.length === 48, "(5) Apply to selected: the stroke repaints with the Star tip (its path + pen samples kept)");
  if (SHOT) await p.screenshot({ path: SHOT + "/br1-settings.png" });
  await p.click(".bs-win .bs-x");
  // the Curvature pen edits the path; it stays a brush stroke
  const a0 = await S((id) => window.__t2.anchorsOf(id), h.id);
  await p.keyboard.press("Shift+P"); await S(() => window.__t2.useApp.getState().select([])); await wait(100);
  { const q = a0[Math.floor(a0.length / 2)], c = await W(q[0], q[1]); await p.mouse.move(c[0], c[1]); await p.mouse.down(); await p.mouse.move(c[0], c[1] + 40, { steps: 5 }); await p.mouse.up(); await wait(200); }
  const h3 = await S((id) => window.__t2.useApp.getState().doc.scene.nodes[id], h.id), a1 = await S((id) => window.__t2.anchorsOf(id), h.id);
  ok(JSON.stringify(a1) !== JSON.stringify(a0) && h3.stroke && h3.stroke.brush && h3.stroke.brush.r.tip === "star", "(6) Curvature pen: drag a point of the stroke - the path changes, it stays a brush stroke");
  // Smoothing: Pulled String with a long string; Catch-up on stroke end reaches the cursor
  await p.keyboard.press("Shift+B"); await p.click('[data-preset="Hard round"]');
  await S(async () => { const m = await import("/src/ui/brushTool.tsx"); Object.assign(m.brush, { stabilizer: 1, pulled: true, catchEnd: false, zoomAdj: true }); });
  const z = await S(() => window.__t2.useApp.getState().view.zoom);
  const s1 = await draw([[600, 820], [700, 820], [800, 820], [900, 820]]);
  const end1 = await S((id) => { const a = window.__t2.anchorsOf(id); return Math.max(...a.map((q) => q[0])); }, s1.id);
  await S(async () => { const m = await import("/src/ui/brushTool.tsx"); m.brush.catchEnd = true; });
  const s2 = await draw([[600, 900], [700, 900], [800, 900], [900, 900]]);
  const end2 = await S((id) => { const a = window.__t2.anchorsOf(id); return Math.max(...a.map((q) => q[0])); }, s2.id);
  ok(end1 < 900 - 20 / z && Math.abs(end2 - 900) < 3, `(7) Pulled String: the stroke lags by the string (${Math.round(end1)}); Catch-up on stroke end reaches the cursor (${Math.round(end2)})`);
  await S(async () => { const m = await import("/src/ui/brushTool.tsx"); Object.assign(m.brush, { stabilizer: 0.3, pulled: false, catchEnd: false, join: true }); });
  const j = await draw(wave(450));
  ok(j.fill && !j.stroke && j.geom.closed, "(8) Join into one shape: the older filled outline");
  await S(async () => { const m = await import("/src/ui/brushTool.tsx"); m.brush.join = false; });
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
