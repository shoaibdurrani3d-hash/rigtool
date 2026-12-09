// Visual guides stage 3 (Environment / Look & Light): scene pictures drawn by the real renderer (offscreen, one shared WebGL context),
// a setting really changes the picture, ▶ Try it puts the look on the scene, 📖 on the Look & Light sections.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1500, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const open = (id) => S((id) => import("/src/ui/guideView.tsx").then((m) => m.openGuide(id)), id);
  // the pictures of one option row: how much of each is painted (not blank) + its pixels' fingerprint
  const row = (name) => S((name) => { const r = [...document.querySelectorAll(".guide-opts tr")].find((q) => q.querySelector("th").textContent === name); return r ? [...r.querySelectorAll("canvas.gx-scene")].map((c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0, sum = 0; for (let i = 0; i < d.length; i += 4 * 13) { if (d[i + 3] > 0) n++; sum += d[i] * 3 + d[i + 1] * 5 + d[i + 2] * 7; } return { n, sum }; }) : []; }, name);
  await open("la-finish"); await wait(9000);
  let sat = await row("Saturation");
  ok(sat.length === 3 && sat.every((q) => q.n > 500), `(1) Finish & colour grade: 3 Saturation pictures rendered (${sat.map((q) => q.n).join(", ")} painted samples)`);
  ok(new Set(sat.map((q) => q.sum)).size === 3, "(2) the 3 Saturation values give 3 different pictures");
  await open("la-air"); await wait(9000);
  const fog = await row("Fog (ground mist)");
  ok(fog.length === 3 && fog.every((q) => q.n > 500) && new Set(fog.map((q) => q.sum)).size === 3, "(3) Fog: 3 different rendered pictures");
  const lb = await S(() => [...document.querySelectorAll(".sec-head .guide-btn, .guide-btn")].length);
  // ▶ Try it (Noir) on the current scene
  await open("la-finish"); await wait(1500);
  await p.locator(".guide-card", { hasText: "Noir" }).locator(".guide-try").click(); await wait(800);
  const g = await S(() => window.__t2.useApp.getState().doc.scene.look.grade);
  ok(g.saturation === -1 && Math.abs(g.contrast - 0.35) < 1e-6, `(4) ▶ Try it (Noir) puts the grade on the scene (${JSON.stringify(g)})`);
  // 📖 on the Look & Light sections
  await p.click('button[data-mode="look"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await wait(400);
  const ids = await S(() => [...document.querySelectorAll(".lightarea .guide-btn")].map((q) => q.dataset.guide));
  ok(["la-sun", "la-setups", "la-lights", "la-maps", "la-moods", "la-air", "la-finish", "la-palette"].every((k) => ids.includes(k)), `(5) every Look & Light section has its 📖 (${ids.join(", ")})`);
  void lb;
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(process.exitCode ? "FAILED" : "all ok");
})();
