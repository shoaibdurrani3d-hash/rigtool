// 3D-A: the 🔄 360 Angle Creator window as drawn (mockup 3D-A sheets 1 + 2): opens from Pose › Animation 3D; parts list; pad with
// thumbnails + states; pick a point (the part shows it, the camera turns to its column); Transform numbers; test pose + camera; Generate
// all; ▶ Pose check (35 pictures, ✓ / ✗ marks); 📖 guide; closing puts the character's own pose back. Example 27.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1700, height: 1050 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "pose"); localStorage.removeItem("t2.editorWins.v2"); localStorage.setItem("t2.poseTab", "3d"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), W = '[data-editor="a360"]';
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  const id = await S(async () => { const m = await import("/tests/fixtures/charExamples.ts"), ex = m.CHAR_EXAMPLES.find((q) => q.id === "a360"), r = m.exampleDoc(ex), a = window.__t2.useApp.getState(); a.newTab(r.doc); a.select([r.select]); return r.select; });
  await wait(700);
  const rig = () => S((id) => { const r = window.__t2.useApp.getState().doc.scene.nodes[id].extra.rig; return { view: r.view, ed: r.a3ed || null, pads: Object.keys(r.a360 || {}).length, pose: JSON.stringify(r.pose), chk: r.a3chk || {}, pts: r.a360 }; }, id);
  const r0 = await rig(); ok(r0.pads === 4, `(1) example 27: the right Ben has ${r0.pads} pads (legs + feet)`);
  // (2) open from Pose › Animation 3D
  await p.waitForSelector('[data-m3b="a360"]', { timeout: 8000 }); await p.click('[data-m3b="a360"]'); await p.waitForSelector(W, { timeout: 5000 });
  const nParts = await p.$$eval(`${W} .a3-part`, (e) => e.length); ok(nParts >= 8, `(2) the window opens from Pose › Animation 3D: ${nParts} parts listed`);
  // (3) Foot: the pad with thumbnails, one point edited
  await p.click(`${W} [data-a3part="ftL"]`); await p.waitForSelector(`${W} .a3-pad`);
  const cells = await p.$$eval(`${W} .a3-cell`, (e) => e.map((x) => x.className)); ok(cells.length === 15 && cells.filter((c) => c.includes("edited")).length === 1 && cells.filter((c) => c.includes("gen")).length === 14 && (await p.$$(`${W} .a3-cell svg path`)).length > 10, `(3) Foot pad 5 × 3: ${cells.length} points, 1 edited, thumbnails drawn`);
  // (4) pick 90° side · level: the part shows it, the camera turns to 90
  await p.click(`${W} [data-a3pt="90:0"]`); await wait(300); let r = await rig();
  ok(r.ed && r.ed.key === "90:0" && Math.abs(r.view - 90) < 1e-6 && (await p.textContent(`${W} .a3-card-h`)).includes("90° side"), `(4) point picked: a3ed ${r.ed && r.ed.key}, view ${r.view}, card "${(await p.textContent(`${W} .a3-card-h b`))}"`);
  // (5) Transform: Move Y = -7 at that point
  const inp = (await p.$$(`${W} .a3-xf input[type=number]`))[1]; await inp.fill("-7"); await inp.press("Enter"); await wait(300); r = await rig();
  const foot = await S((id) => window.__t2.useApp.getState().doc.scene.nodes[id].extra.rig.parts.find((q) => q.bone === "ftL").node, id);
  ok(r.pts[foot].pts["90:0"].xf && r.pts[foot].pts["90:0"].xf.y === -7, "(5) Transform Move Y -7 stored at 90° side");
  // (6) test pose + camera: Reach at 45, the own pose kept for later
  await p.selectOption(`${W} [data-a3="test"]`, "reach"); await wait(300); await p.selectOption(`${W} [data-a3="cam"]`, "45"); await wait(300); r = await rig();
  ok(!r.ed && r.view === 45 && r.pose !== r0.pose && (await p.$(`${W} [data-a3b="ownpose"]`)), `(6) test pose Reach at 45°: pose changed, ↩ Own pose offered`);
  // (7) Generate all: every part gets a pad
  await p.click(`${W} [data-a3b="gen-all"]`); await wait(1500); r = await rig(); ok(r.pads === nParts, `(7) ⚡ Generate all: ${r.pads} / ${nParts} parts have pads`);
  // (8) Pose check: 35 pictures, ✗ on Kneel 0
  await p.click(`${W} [data-a3b="posecheck"]`); await p.waitForFunction(() => document.querySelectorAll('[data-editor="a360"] .a3-chkpic img').length === 35, null, { timeout: 30000 });
  await p.click(`${W} [data-a3bad="kneel@0"]`); await wait(300); r = await rig(); ok(r.chk["kneel@0"] === "bad", "(8) ▶ Pose check: 35 pictures; ✗ on Kneel 0° kept in the rig");
  await p.click(`${W} [data-a3cell="kneel@0"]`); await wait(400); r = await rig(); ok(r.view === 0 && r.pose !== r0.pose, "(8) clicking the cell shows Kneel at 0°");
  // (9) the guide
  await p.click(`${W} [data-guide="ch-angle360"]`); await p.waitForSelector('[data-guide-open="ch-angle360"]', { timeout: 5000 });
  const gt = await p.textContent('[data-guide-open="ch-angle360"]'); ok(/Sprite/.test(gt) && /Smooth/.test(gt) && /Pose check/.test(gt), "(9) 📖 opens the 360 Angle Creator guide");
  await S(async () => (await import("/src/ui/guideView.tsx")).useGuide.setState({ id: null }));
  // (10) close: the own pose back, no point being edited
  await p.click(`${W} .ew-close`); await wait(500); r = await rig(); ok(!r.ed && r.pose === r0.pose && r.view === r0.view, "(10) ✕ close: the character's own pose and view back");
  await p.screenshot({ path: process.env.SHOT || "/tmp/a3d_angle360.png" });
  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.slice(0, 2).join(" | ") : ""));
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
