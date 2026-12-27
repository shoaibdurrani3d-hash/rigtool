// Owner 2026-12-08: on a character, Shift+click selects its PARTS (several), Alt+click takes a part out of the selection.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "object"); } catch {} });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await S(() => { const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: { ...a.doc.scene, nodes: {}, root: [] } }); }); await wait(200);
  await p.click('.char-lib-item[data-ready="base"]'); await wait(400);
  // two parts' centres on screen
  const info = await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); const parts = ch.children.map((id) => sc.nodes[id]).filter((n) => n.visible); const shapes = (id) => { const n = sc.nodes[id]; return !n ? [] : n.kind === "shape" ? [id] : n.children.flatMap(shapes); }; const ctr = (id) => { const a = shapes(id).flatMap((q) => window.__t2.anchorsOf(q)); if (!a.length) return null; const xs = a.map((q) => q[0]), ys = a.map((q) => q[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; }; return { ch: ch.id, parts: parts.map((n) => ({ id: n.id, name: n.name, c: ctr(n.id) })).filter((q) => q.c) }; });
  const head = info.parts.find((q) => /head/i.test(q.name)) ?? info.parts[0], body = info.parts.find((q) => /body|torso|chest/i.test(q.name)) ?? info.parts[1];
  const at = (q) => S(([x, y]) => window.__t2.worldToClient(x, y), q.c);
  await p.keyboard.press("v"); await S(() => window.__t2.useApp.getState().select([]));
  const sel = () => S(() => window.__t2.useApp.getState().selection.slice());
  await p.keyboard.down("Shift"); await p.mouse.click(...(await at(head))); await p.mouse.click(...(await at(body))); await p.keyboard.up("Shift"); await wait(100);
  let s1 = await sel(); ok(s1.length === 2 && s1.includes(head.id) && s1.includes(body.id), `(1) Shift+click two parts (${head.name}, ${body.name}): both selected, not the whole character`);
  await p.keyboard.down("Alt"); await p.mouse.click(...(await at(head))); await p.keyboard.up("Alt"); await wait(100);
  s1 = await sel(); ok(s1.length === 1 && s1[0] === body.id, "(2) Alt+click a selected part: it leaves the selection");
  await S(() => window.__t2.useApp.getState().select([])); await p.mouse.click(...(await at(head))); await wait(100);
  s1 = await sel(); ok(s1.length === 1 && s1[0] === info.ch, "(3) a plain click still selects the whole character");
  await p.keyboard.down("Shift"); await p.mouse.click(...(await at(body))); await p.keyboard.up("Shift"); await wait(100);
  s1 = await sel(); ok(s1.length === 1 && s1[0] === body.id, "(3) Shift+click a part of the selected character: that part instead of the whole character");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
