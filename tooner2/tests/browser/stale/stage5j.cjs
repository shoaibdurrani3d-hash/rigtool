// Tooner 2 round 7 phase 2: key copy / paste (Ctrl+C / Ctrl+V at the playhead, onto another selected layer), Alt+drag duplicates keys,
// lights and FX layer settings are timeline layers with keyable settings.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5j.cjs
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const keys = (id, pr) => S(([id, pr]) => (window.__t2.useApp.getState().doc.scene.anim.tracks[id] ?? {})[pr] ?? [], [id, pr]);
  const frame = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  const mk = (id, y, c) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 200, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 120, h: 120 }, fill: { type: "solid", color: c }, stroke: null });
  const lin = (a, b2) => [{ f: 0, v: a, i: "linear", o: "linear" }, { f: 10, v: b2, i: "linear", o: "hold" }];
  const light = { id: "L1", type: "point", name: "Lamp", on: true, x: 960, y: 540, angle: 0, color: "#ffcc88", intensity: 0.5, radius: 400, spread: 30, rim: 0, halo: 0, link: "all", ids: [] };
  await S(([a, c, l1, L]) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { A: a, B: c }, root: ["A", "B"], lights: [L], anim: { fps: 24, frames: 60, tracks: { A: { "t.x": l1 } } }, mods: undefined } }); }, [mk("A", 400, "#e03030"), mk("B", 750, "#30a0e0"), lin(200, 600), light]);
  await p.keyboard.press("Home"); await p.click(".timeline-toggle"); await p.waitForSelector(".t2-timeline");
  await p.click('[data-layer="A"] .tw'); await p.click('[data-layer="B"] .tw');
  // (1) copy two keys, paste at frame 30 on the same layer
  await p.click('[data-kf="A|t.x|0"]'); await p.click('[data-kf="A|t.x|10"]', { modifiers: ["Shift"] });
  await p.keyboard.press("Control+c"); await frame(30); await S(() => window.__t2.useApp.getState().select([]));
  await p.click(".tl-ruler", { position: { x: 5, y: 5 } }); await frame(30);
  await p.keyboard.press("Control+v");
  let k = await keys("A", "t.x"); ok(JSON.stringify(k.map((q) => q.f)) === "[0,10,30,40]" && k[3].o === "hold" && k[3].v === 600, `(1) Ctrl+C / Ctrl+V pastes the keys at the playhead with their spacing and easing (${k.map((q) => q.f)})`);
  ok((await S(() => Object.keys(window.__t2.useApp.getState().doc.scene.nodes).length)) === 2, "(1) Ctrl+C in the timeline does not copy objects");
  // (2) paste onto another selected layer
  await S(() => window.__t2.useApp.getState().select(["B"])); await frame(5); await p.click(".tl-ruler", { position: { x: 5, y: 5 } }); await frame(5);
  await p.keyboard.press("Control+v"); k = await keys("B", "t.x"); ok(JSON.stringify(k.map((q) => [q.f, q.v])) === "[[5,200],[15,600]]", `(2) with another layer selected, paste puts the keys on it (${JSON.stringify(k.map((q) => [q.f, q.v]))})`);
  // (3) Alt+drag duplicates
  await p.locator('[data-kf="B|t.x|5"]').waitFor(); await p.click('[data-kf="B|t.x|5"]');
  const kb = await p.locator('[data-kf="B|t.x|5"]').boundingBox(), k30 = await p.locator('[data-kf="A|t.x|30"]').boundingBox(), k0 = await p.locator('[data-kf="A|t.x|0"]').boundingBox(), pxF = (k30.x - k0.x) / 30;
  await p.keyboard.down("Alt"); await p.mouse.move(kb.x + kb.width / 2, kb.y + kb.height / 2); await p.mouse.down(); await p.mouse.move(kb.x + kb.width / 2 + pxF * 20, kb.y + kb.height / 2, { steps: 6 }); await p.mouse.up(); await p.keyboard.up("Alt");
  k = await keys("B", "t.x"); ok(JSON.stringify(k.map((q) => q.f)) === "[5,15,25]", `(3) Alt+drag leaves the key and drops a copy 20 frames later (${k.map((q) => q.f)})`);
  // (4) the light is a timeline layer: key its intensity at 0 and 20, pose at 10
  ok(await p.locator('[data-layer="light:L1"]').isVisible(), "(4) the light has a row in the timeline");
  await p.click('[data-layer="light:L1"] .tw'); await frame(0);
  await p.click('[data-prop="light:L1|intensity"] .sw');
  await frame(20); await p.fill('[data-prop="light:L1|intensity"] .pv', "1.5");
  k = await keys("light:L1", "intensity"); ok(k.length === 2 && k[1].f === 20 && k[1].v === 1.5, `(4) stopwatch + edit at another frame keys the light (${JSON.stringify(k.map((q) => [q.f, q.v]))})`);
  await frame(10); const li = await S(() => window.__t2.useApp.getState().doc.scene.lights[0].intensity); ok(Math.abs(li - 1) < 0.01, `(4) the light's intensity animates (frame 10: ${li})`);
  await p.click('[data-prop="light:L1|color"] .sw'); ok((await keys("light:L1", "color")).length === 1, "(4) the light's colour is keyable too");
  // (5) FX layer settings in the timeline
  await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene;      // a point-light FX layer (its shape is rebuilt from the settings)
    const g = { id: "FX1", kind: "group", name: "💡 Point light", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: ["FXS"], extra: { fx: { kind: "point", p: { x: 900, y: 500, radius: 300, color: "#ffcf80", intensity: 0.8, falloff: 0.25 } } } };
    const c = { id: "FXS", kind: "shape", name: "light", parent: "FX1", visible: true, locked: true, opacity: 0.8, depth: 1, t: { x: 900, y: 500, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx: 300, ry: 300 }, fill: { type: "solid", color: "#ffcf80" }, stroke: null, blend: "add" };
    s.setScene({ ...sc, nodes: { ...sc.nodes, FX1: g, FXS: c }, root: [...sc.root, "FX1"] }, "fx"); });
  const fxId = await S(() => { const s = window.__t2.useApp.getState().doc.scene; return s.root.find((id) => s.nodes[id].extra?.fx); });
  {
    await p.click(`[data-layer="fx:${fxId}"] .tw`); await frame(0); await p.click(`[data-prop="fx:${fxId}|p.radius"] .sw`);
    await frame(20); await p.fill(`[data-prop="fx:${fxId}|p.radius"] .pv`, "100");
    const r0 = await S((id) => window.__t2.useApp.getState().doc.scene.nodes[id].extra.fx.p.radius, fxId); await frame(0);
    const r1 = await S((id) => window.__t2.useApp.getState().doc.scene.nodes[id].extra.fx.p.radius, fxId);
    ok(r0 === 100 && r1 !== 100 && (await keys("fx:" + fxId, "p.radius")).length === 2, `(5) FX layer settings key and animate (radius ${r1} -> ${r0})`);
  }
  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails ? `${fails} FAILED` : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
