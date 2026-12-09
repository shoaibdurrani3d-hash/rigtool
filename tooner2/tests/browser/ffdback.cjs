// Owner 2026-12-09: leave Animate after FFD work and come back - the FFD Editor is still the tool, every FFD'd object shows its lattice,
// a click inside one picks it up again; a click on its FFD row in the timeline selects it and opens the FFD Editor (from any mode).
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 950 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  await S(() => { const T = window.__t2, st = T.useApp.getState(), nodes = {};
    const sq = (id, x) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y: 300, rot: 0, sx: 1, sy: 1 }, children: [], geom: { type: "rect", w: 160, h: 160 }, fill: { type: "solid", color: "#3d7fe0" }, stroke: null });
    nodes.boxA = sq("boxA", 300); nodes.boxB = sq("boxB", 700);
    st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, nodes, root: ["boxA", "boxB"], mods: [], anim: { fps: 24, frames: 48, tracks: {} } } }); });
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await S(() => { const T = window.__t2, s = T.useApp.getState(); const r = T.ffd.addFfdLayer(s.doc.scene, "boxA", "FFD 1", {}); s.setScene(r.scene, "ffd"); s.setView({ cx: 500, cy: 300, zoom: 1 }); s.select(["boxA"]); s.setTool("ffd"); });
  await wait(200);
  await p.click('button[data-mode="environment"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await S(() => window.__t2.useApp.getState().select([]));
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await wait(200);
  ok(await S(() => window.__t2.useApp.getState().tool) === "ffd", "(1) back in Animate: the FFD Editor is still the tool");
  const [cx, cy] = await S(() => window.__t2.worldToClient(310, 310));
  await p.mouse.move(cx, cy); await p.mouse.click(cx, cy); await wait(150);
  ok(JSON.stringify(await S(() => window.__t2.useApp.getState().selection)) === '["boxA"]', "(2) nothing selected: a click inside the FFD box picks that object up again");
  await p.click('button[data-mode="environment"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await S(() => { window.__t2.useApp.setState({ timeline: true }); window.__t2.useApp.getState().select(["boxB"]); }); await wait(300);
  await p.locator(".tl-row.modrow .nm").first().click(); await p.waitForFunction(() => window.__t2.useApp.getState().mode === "animate" && window.__t2.useApp.getState().modeReady); await wait(200);
  const st = await S(() => { const s = window.__t2.useApp.getState(); return { tool: s.tool, sel: s.selection }; });
  ok(st.tool === "ffd" && st.sel.length === 1 && st.sel[0] === "boxA", `(3) a click on the FFD row in the timeline: Animate, FFD Editor, its object selected (${JSON.stringify(st)})`);
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(process.exitCode ? "FAILED" : "all ok");
})();
