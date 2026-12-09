// Visual guides (owner 2026-12-09): the Brush / FFD guides show pictures drawn by the engines (not blank), strips of values, looping
// FFD clips; ▶ Try it sets the brush / puts an FFD clip on the selected object.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1500, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const open = (id) => S((id) => import("/src/ui/guideView.tsx").then((m) => m.openGuide(id)), id);
  // how many example pictures have paint on them (pixels that are not the paper colour)
  const drawn = () => S(() => [...document.querySelectorAll(".guide-win canvas.gx-pic")].map((c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4 * 7) if (Math.abs(d[i] - 251) + Math.abs(d[i + 1] - 248) + Math.abs(d[i + 2] - 241) > 40) n++; return n; }));
  await open("bs-tip"); await wait(800);
  let px = await drawn(); ok(px.length >= 20 && px.every((n) => n > 20), `(1) Brush Tip Shape guide: ${px.length} engine-drawn pictures, none blank`);
  const sp = await S(() => { const c = [...document.querySelectorAll(".guide-opts tr")].find((r) => r.querySelector("th").textContent === "Spacing"); return c ? c.querySelectorAll("figure").length : 0; });
  ok(sp === 3, "(2) Spacing has a strip of 3 values (5% / 50% / 150%)");
  // the two Spacing pictures differ (the value really changes the stroke)
  const diff = await S(() => { const r = [...document.querySelectorAll(".guide-opts tr")].find((q) => q.querySelector("th").textContent === "Spacing"), cs = [...r.querySelectorAll("canvas")]; return cs[0].toDataURL() !== cs[2].toDataURL(); });
  ok(diff, "(3) the low and high Spacing pictures are different strokes");
  await p.locator(".guide-card", { hasText: "Dotted line" }).locator(".guide-try").click(); await wait(200);
  const br = await S(() => import("/src/ui/brushTool.tsx").then((m) => ({ sp: m.brush.dab && m.brush.dab.spacing, tool: window.__t2.useApp.getState().tool })));
  ok(br.sp === 1.5 && br.tool === "paintbrush", `(4) ▶ Try it (Dotted line): the brush gets Spacing 150% and the Brush tool is on (${JSON.stringify(br)})`);
  // FFD clips: playing (the picture changes over time) + Try it on a selected object
  await S(() => { const T = window.__t2, st = T.useApp.getState(); st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, nodes: { box: { id: "box", kind: "shape", name: "box", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 400, y: 300, rot: 0, sx: 1, sy: 1 }, children: [], geom: { type: "rect", w: 120, h: 120 }, fill: { type: "solid", color: "#3d7fe0" }, stroke: null } }, root: ["box"], mods: [] } }); T.useApp.getState().select(["box"]); });
  await open("ffd-clips"); await wait(600);
  px = await drawn(); ok(px.length >= 6 && px.every((n) => n > 20), `(5) Motion clips guide: ${px.length} pictures drawn by the FFD engine`);
  const a1 = await S(() => document.querySelector(".guide-card.anim canvas").toDataURL()); await wait(500); const a2 = await S(() => document.querySelector(".guide-card.anim canvas").toDataURL());
  ok(a1 !== a2, "(6) a clip card plays (its picture changes over time)");
  await p.locator(".guide-card", { hasText: "Wiggle" }).locator(".guide-try").click(); await wait(300);
  const ff = await S(() => { const s = window.__t2.useApp.getState(), m = (s.doc.scene.mods ?? []).find((q) => q.type === "ffd"); return { m: m && { t: m.targets[0], clip: m.p.clip }, mode: s.mode, tool: s.tool }; });
  ok(ff.m && ff.m.t === "box" && ff.m.clip === "wiggle", `(7) ▶ Try it (Wiggle) puts the clip on the selected object (${JSON.stringify(ff)})`);
  ok(await p.locator(".guide-bg").count() === 0, "(8) the guide closes after Try it");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(process.exitCode ? "FAILED" : "all ok");
})();
