// Visual guides stage 2 (Character): pictures drawn by the real rig (poses, bend shapes, turn views, Edit fade), 📖 on the Character
// cards and Character Editor cards, ▶ Try it puts a pose / bend shape on the selected character.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1500, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "pose"); } catch {} });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const open = (id) => S((id) => import("/src/ui/guideView.tsx").then((m) => m.openGuide(id)), id);
  const svgs = (row) => S((row) => { const r = [...document.querySelectorAll(".guide-opts tr")].find((q) => q.querySelector("th").textContent === row); return r ? [...r.querySelectorAll("svg.gx-char")].map((s) => s.innerHTML) : []; }, row);
  await open("ced-bend"); await p.waitForFunction(() => document.querySelectorAll("svg.gx-char path").length > 50, null, { timeout: 15000 }); await wait(500);
  const bend = await svgs("Bend shape");
  ok(bend.length === 3 && bend.every((h) => (h.match(/<path/g) || []).length > 10), "(1) Bend shape: 3 pictures of the posed base character");
  ok(new Set(bend).size === 3, "(2) Elbow / Round / Rubber pictures are different outlines (the rig really bends the arm 3 ways)");
  await open("char-modes"); await wait(2500);
  const fade = await S(() => { const r = [...document.querySelectorAll(".guide-opts tr")].find((q) => q.querySelector("th").textContent === "Edit (Tab)"); return [...r.querySelectorAll("svg.gx-char path")].map((q) => +q.getAttribute("opacity")); });
  ok(fade.some((o) => o < 0.5) && fade.some((o) => o > 0.9), "(3) Edit mode picture: the other parts are faded, the picked part is not");
  const pose = await S(() => { const r = [...document.querySelectorAll(".guide-opts tr")].find((q) => q.querySelector("th").textContent === "Pose (Ctrl+Tab)"); return r.querySelectorAll("svg.gx-char line").length; });
  ok(pose >= 10, `(4) Pose mode picture draws the skeleton (${pose} bones)`);
  await open("ch-turns"); await wait(2500);
  const turn = await svgs("Body turn");
  ok(turn.length === 6 && new Set(turn).size === 6, "(5) Body turn: 6 views of the stick person, all different");
  await S(() => import("/src/ui/guideView.tsx").then((m) => m.useGuide.setState({ id: null })));
  // the Character cards carry their 📖
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await S(() => { const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: { ...a.doc.scene, nodes: {}, root: [], mods: [] } }); }); await wait(200);
  await S(() => { localStorage.setItem("t2.charMode", "object"); }); await p.click('button[data-cmode="object"]').catch(() => {}); await wait(200);
  await p.click('.char-lib-item[data-ready="base"]'); await wait(500);
  await p.click('button[data-cmode="pose"]'); await wait(300);
  const btns = await S(() => [...document.querySelectorAll(".char-card .guide-btn")].map((q) => q.dataset.guide));
  ok(btns.includes("ch-pose") && btns.includes("ch-lib") && btns.includes("ch-turns"), `(6) Pose cards have their 📖 (${btns.join(", ")})`);
  // ▶ Try it on the selected character
  const ch = await S(() => window.__t2.useApp.getState().selection[0]);
  await p.click('.guide-btn[data-guide="ch-pose"]'); await wait(1500);
  await p.locator(".guide-card", { hasText: "Hands up" }).locator(".guide-try").click(); await wait(600);
  const pz = await S((ch) => window.__t2.useApp.getState().doc.scene.nodes[ch].extra.rig.pose, ch);
  ok(pz.uaR === -160 && pz.uaL === 160, `(7) ▶ Try it (Hands up) poses the selected character (${JSON.stringify(pz)})`);
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(process.exitCode ? "FAILED" : "all ok");
})();
