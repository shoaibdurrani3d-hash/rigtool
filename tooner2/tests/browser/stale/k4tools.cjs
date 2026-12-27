// K4 (TOONER2_FEATURE_PLAN.md "K plan"; owner 2026-12-08 "the side tool strip in all modes: particle system, Animate, Character"): the
// same Draw · Paint · Deform tools, one button each, in the left rail of Environment, Character (Edit), Animate and VFX; the old "Curve
// pen" is the Curvature pen; Add / Delete anchor point only as shortcuts; each mode keeps its own keys. Creation tools only (no motion).
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOT;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
const STRIP = ["direct", "pen", "curve", "freehand", "rect", "ellipse", "polygon", "star", "paintbrush", "width", "gradient", "xform", "liquify"];
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "edit"); } catch {} });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), tool = () => S(() => window.__t2.useApp.getState().tool);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  for (const [mode, extra] of [["environment", "cage"], ["character", null], ["animate", "ffd"], ["vfx", null]]) {
    await p.click(`button[data-mode="${mode}"]`); await p.waitForFunction((m) => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === m, mode); await wait(200);
    const vis = await p.$$eval(".t2-tools.rail .tgroup.strip .rail-tool", (els) => els.filter((e) => e.offsetParent).map((e) => e.getAttribute("data-tool")));
    const groups = await p.$$eval(".t2-tools.rail .tgroup.strip", (els) => els.map((e) => e.getAttribute("data-group")));
    ok(STRIP.every((t) => vis.includes(t)) && (!extra || vis.includes(extra)) && groups.join() === "Draw,Paint,Deform" && !vis.includes("addpt"), `(1) ${mode}: Draw · Paint · Deform, one button each (${vis.length} tools${extra ? ", + " + extra : ""})`);
    const labels = await S(() => document.querySelector('.rail-tool[data-tool="curve"]').title);
    ok(labels.startsWith("Curvature pen"), `(1) ${mode}: the Curve pen is the Curvature pen`);
    await p.click('.rail-tool[data-tool="liquify"]'); ok((await tool()) === "liquify" && (await p.$eval('.rail-tool[data-tool="liquify"]', (e) => e.classList.contains("on"))), `(2) ${mode}: a click picks the tool (lit)`);
    if (mode === "animate" || mode === "vfx") ok(!!(await p.$(".t2-modepanel .liq-mode, .t2-modepanel [data-sec='dt-liq']")), `(2) ${mode}: Liquify's options on the left`);
    if (SHOT && mode !== "environment") await p.screenshot({ path: `${SHOT}/k4-${mode}.png` });
  }
  // keys: each mode keeps its own
  await p.click('button[data-mode="animate"]'); await wait(300); await p.mouse.click(800, 500); await p.keyboard.press("p"); ok((await tool()) === "fpose", "(3) Animate: P stays Pose bones");
  await p.keyboard.press("Shift+P"); ok((await tool()) === "curve", "(3) Animate: Shift+P = the Curvature pen");
  await p.click('button[data-mode="environment"]'); await wait(300); await p.keyboard.press("Shift+="); ok((await tool()) === "addpt", "(3) Environment: Shift+= = Add anchor point (shortcut only)");
  await p.keyboard.press("g"); ok((await tool()) === "gradient", "(3) Environment: G = Gradient");
  // VFX: draw with the strip
  await p.click('button[data-mode="vfx"]'); await wait(300); await p.click('.rail-tool[data-tool="ellipse"]');
  const n0 = await S(() => Object.keys(window.__t2.useApp.getState().doc.scene.nodes).length);
  await p.mouse.move(700, 400); await p.mouse.down(); await p.mouse.move(800, 480, { steps: 5 }); await p.mouse.up(); await wait(200);
  ok((await S(() => Object.keys(window.__t2.useApp.getState().doc.scene.nodes).length)) === n0 + 1, "(4) VFX: the Ellipse tool draws");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
