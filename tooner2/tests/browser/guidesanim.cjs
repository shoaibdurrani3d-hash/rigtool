// Visual guides stage 4 (Animate): Free bones pictures bent by the real bones modifier, springs that play, timeline eases from the
// timeline's own key functions, 📖 on the Animate card / timeline / bone panels, ▶ Try it puts a spring preset on an object's bones.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1500, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const open = (id) => S((id) => import("/src/ui/guideView.tsx").then((m) => m.openGuide(id)), id);
  const pics = (row, cls) => S(([row, cls]) => { const r = [...document.querySelectorAll(".guide-opts tr")].find((q) => q.querySelector("th").textContent === row); return r ? [...r.querySelectorAll("canvas." + cls)].map((c) => c.toDataURL()) : []; }, [row, cls]);
  await open("fb-subdiv"); await wait(800);      // owner 2026-12-10: Subdivision has its own guide (📖 on the Subdivision bar)
  const sm = await pics("Density", "gx-bones");
  ok(sm.length === 3 && new Set(sm).size === 3, "(1) Bone Editor › Subdivision › Density Low / Medium / High: three different wireframes");
  await open("fb-pose"); await wait(800);
  const tp = await pics("Drag a bone (FK)", "gx-bones");
  ok(tp.length === 3 && new Set(tp).size === 3, "(2) Pose bones: rest / bend / S curve pictures differ");
  await open("spring-editor"); await wait(600);
  const a1 = await pics("Presets", "gx-bones"); await wait(500); const a2 = await pics("Presets", "gx-bones");
  ok(a1.length === 5 && a1.some((q, i) => q !== a2[i]), "(3) Spring presets: 5 pictures, and they play (the object slides, the stalk wobbles)");
  await open("timeline"); await wait(300);
  const ez = await S(() => { const r = [...document.querySelectorAll(".guide-opts tr")].find((q) => q.querySelector("th").textContent.startsWith("Keys: Linear")); return r.querySelectorAll("canvas.gx-move").length; });
  ok(ez === 5, "(4) Timeline: 5 key eases (Linear, Easy ease, Ease in, Ease out, Hold) drawn");
  await S(() => import("/src/ui/guideView.tsx").then((m) => m.useGuide.setState({ id: null })));
  // 📖 in Animate
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await wait(300);
  await S(() => { window.__t2.useApp.setState({ timeline: true }); }); await wait(300);
  const ids = await S(() => [...document.querySelectorAll(".guide-btn")].map((q) => q.dataset.guide));
  ok(ids.includes("animate") && ids.includes("timeline"), `(5) 📖 on the Animate card and the timeline (${ids.join(", ")})`);
  // ▶ Try it: a spring on an object that has free bones
  await S(async () => { const T = window.__t2, st = T.useApp.getState(), M = await import("/src/core/mods.ts"), m = M.newMod("bones", ["o"]);
    m.p = { ...m.p, bones: JSON.stringify([{ id: "b1", n: "B1", par: null, h: [0, 50], t: [0, 0] }, { id: "b2", n: "B2", par: "b1", h: [0, 0], t: [0, -50] }]), pins: "[]" };
    st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, nodes: { o: { id: "o", kind: "shape", name: "o", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 500, y: 400, rot: 0, sx: 1, sy: 1 }, children: [], geom: { type: "rect", w: 30, h: 100 }, fill: { type: "solid", color: "#3d7fe0" }, stroke: null } }, root: ["o"], mods: [m] } }); T.useApp.getState().select(["o"]); });
  await open("spring-editor"); await wait(500);
  await p.locator(".guide-card", { hasText: "Heavy tail" }).locator(".guide-try").click(); await wait(300);
  const spr = await S(() => { const m = window.__t2.useApp.getState().doc.scene.mods[0]; return JSON.parse(m.p.spr || "[]").map((g) => g.preset + ":" + g.bones.join(",")); });
  ok(spr.length === 1 && spr[0] === "weighted:b1,b2", `(6) ▶ Try it (Heavy tail) puts the Weighted spring on the object's bones (${spr.join(" ")})`);
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(process.exitCode ? "FAILED" : "all ok");
})();
