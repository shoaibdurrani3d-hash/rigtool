// Owner round 2026-12-05: the Character panel has icon tabs (Build & rig / Poses & animation / Face rig), each showing only its own
// sections; the active tool's options show wherever it is used (Liquify: every mode, size, strength); double-click edits a part even
// with the Pose tool active (a face shape -> its points, the head -> Liquify).
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#ece6d8" }, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: { fps: 24, frames: 48, tracks: {} }, world: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await p.click(".char-new").then(() => p.click(".ced-stick")).then(() => p.click(".ced-done")); await p.waitForTimeout(80); await p.click('.char-mode[data-cmode="object"]'); await p.waitForTimeout(80);
  const secs = async () => p.$$eval(".char-body .t2-section, .char-body section, .char-body [data-section]", (e) => e.length).catch(() => 0);
  const has = (sel) => p.$(sel).then((x) => !!x);
  ok(await has(".char-new") && !(await has(".lib-tabs")) && !(await has(".face-box, .face-style")), "(1) ⬚ Object mode: new character / turn / props - no library, no face");
  await p.click('.char-mode[data-cmode="pose"]'); await p.waitForTimeout(80);
  ok(await has(".lib-tabs, .lib-loading") && !(await has(".char-new")) && !(await has(".face-style")), "(1) 🦴 Pose mode: pose, bone, library, stage only");
  await p.click('.char-mode[data-cmode="face"]'); await p.waitForTimeout(80);
  ok(await has(".face-style") && !(await has(".char-new")) && !(await has(".lib-tabs")), "(1) 🙂 Face: the face only");
  await p.click('.face-style[data-face="round"]'); await p.waitForSelector(".face-step");
  const fid = await p.$eval(".face-box", (e) => e.dataset.faceId);
  // the Pose tool is active (a character is picked): double-click the nose -> edit its points; the head -> Liquify
  await S(() => { const a = window.__t2.useApp.getState(); a.setTool("bones"); a.select([]); a.setView({ cx: 960, cy: 600, zoom: 1 }); }); await p.waitForTimeout(150);
  const at = (id) => S((nid) => { const sc = window.__t2.useApp.getState().doc.scene, n = sc.nodes[nid], W = window.__t2.worldAff(sc, n, false), g = n.geom; let x = 0, y = 0; if (g.type === "path") { const m = g.d.match(/-?\d*\.?\d+/g).map(Number); x = (Math.min(...m.filter((_, i) => i % 2 === 0)) + Math.max(...m.filter((_, i) => i % 2 === 0))) / 2; y = (Math.min(...m.filter((_, i) => i % 2)) + Math.max(...m.filter((_, i) => i % 2))) / 2; } return window.__t2.worldToClient(W[0] * x + W[2] * y + W[4], W[1] * x + W[3] * y + W[5]); }, id);
  await S(() => window.__t2.useApp.getState().setView({ cx: 960, cy: 600, zoom: 2.5 }));
  const [hx, hy] = await at(fid + "~Head"); await S(([x, y]) => window.__t2.useApp.getState().setView({ cx: window.__t2.useApp.getState().view.cx, cy: window.__t2.useApp.getState().view.cy, zoom: 2.5 }), [hx, hy]);
  const head = await S((f) => { const sc = window.__t2.useApp.getState().doc.scene, W = window.__t2.worldAff(sc, sc.nodes[f + "~Head"], false); return [W[4], W[5]]; }, fid);
  await S(([x, y]) => window.__t2.useApp.getState().setView({ cx: x, cy: y, zoom: 4 }), head); await p.waitForTimeout(150);
  const [nx, ny] = await at(fid + "~Nose"); await p.mouse.dblclick(nx, ny); await p.waitForTimeout(120);
  let st = await S(() => { const s = window.__t2.useApp.getState(); return { tool: s.tool, sel: s.selection }; });
  ok(st.tool === "direct" && st.sel.length === 1 && /~/.test(st.sel[0]), "(2) Pose tool on: double-click a face shape opens its points: " + JSON.stringify(st));
  await S(() => window.__t2.useApp.getState().setTool("bones")); await p.waitForTimeout(80);
  const [cx, cy] = await S((f) => { const sc = window.__t2.useApp.getState().doc.scene, W = window.__t2.worldAff(sc, sc.nodes[f + "~Head"], false), R = sc.nodes[f].extra.face.size; return window.__t2.worldToClient(W[4] - R * 0.75, W[5] - R * 0.2); }, fid);
  await p.mouse.dblclick(cx, cy); await p.waitForTimeout(120);
  st = await S(() => { const s = window.__t2.useApp.getState(); return { tool: s.tool, sel: s.selection }; });
  ok(st.tool === "liquify" && st.sel[0] === fid + "~Head", "(3) double-click the head: Liquify on the head: " + JSON.stringify(st));
  const modes = await p.$$eval(".char-body .liq-mode button", (e) => e.map((x) => x.textContent));
  ok(modes.length >= 6 && (await has(".char-body .liq-size")) && (await has(".char-body .liq-strength")), "(4) Liquify's options show on the character (all modes, size, strength): " + modes.join(", "));
  await p.screenshot({ path: process.env.SHOT || "/tmp/c9tabs.png" });
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
