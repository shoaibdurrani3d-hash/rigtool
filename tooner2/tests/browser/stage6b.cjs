// Tooner 2 round 9e: Normal map / Light map modifiers + the map painter (brush, pen, gradient, dome / spot, eraser), live relighting.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage6b.cjs   (SHOTS=1 saves docs/shots/ui/map-painter.png)
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 })).newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(300); await S(() => window.__t2.idle()); return S((q) => window.__t2.probe(q), pts); };
  const lum = (q) => q[0] + q[1] + q[2];
  const sh = (id, x, y, geom, c, depth = 1) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: { type: "solid", color: c }, stroke: null });
  await S((ns) => { const s = window.__t2.useApp.getState(), o = {}; for (const n of ns) o[n.id] = n; s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: o, root: ns.map((n) => n.id), lights: [], autoLights: false, sun: undefined, mapLight: undefined, anim: undefined,
    mods: [{ id: "mN", type: "normalmap", name: "Normal map", on: true, targets: ["Ball"], p: { depth: 1, sharp: 0.5, painted: true, paint: 1 } }, { id: "mL", type: "lightmap", name: "Light map", on: true, targets: ["Ball"], p: { rim: 1, rimW: 0.02, inner: 0.8, paint: 1 } }] } }); },
    [sh("Bg", 960, 540, { type: "rect", w: 1920, h: 1080 }, "#30303a", 0), sh("Ball", 960, 540, { type: "ellipse", rx: 220, ry: 220 }, "#8a6a4a")]);
  await p.keyboard.press("Home"); await p.waitForTimeout(300);
  const L = [820, 540];      // the ball's left side
  await S(() => { window.__t2.renderer().mapView = 1; });
  const n0 = await probe([L]);
  ok(n0[0][0] < 110, `(1) Normal map modifier: the ball's left side faces left in the normal view (${n0[0].slice(0, 3)})`);
  // ===== (2) the painter: paint the left half facing right with the brush
  await S(() => window.__t2.openPainter("Ball", "normal"));
  await p.waitForSelector(".map-painter"); ok(await p.locator(".map-painter").isVisible(), "(2) Draw normal map opens the painter");
  await p.click('.mp-dirs button:has-text("→")'); await p.locator(".mp-size").fill("90"); await p.locator(".mp-op").fill("1");
  const cv = await p.locator(".mp-canvas").boundingBox(), P = (u, v) => [cv.x + u * cv.width, cv.y + v * cv.height];
  await p.mouse.move(...P(0.2, 0.3)); await p.mouse.down(); await p.mouse.move(...P(0.25, 0.5), { steps: 8 }); await p.mouse.move(...P(0.2, 0.7), { steps: 8 }); await p.mouse.up();
  const mp = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, m = sc.nodes.Ball.extra?.mapPaint; return m ? { n: m.n, has: !!sc.textures?.[m.n] } : null; });
  ok(mp && mp.n && mp.has, "(2) the stroke is saved as the object's painted normal layer");
  const n1 = await probe([L]);
  ok(n1[0][0] > n0[0][0] + 60, `(2) the painted part now faces right in the object's normal map (${n0[0].slice(0, 3)} -> ${n1[0].slice(0, 3)})`);
  // ===== (3) live relighting: a lamp on the right now lights the painted (left) part
  await S(() => { window.__t2.renderer().mapView = 0; const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.setScene({ ...sc, mapLight: { shade: 0 }, lights: [{ id: "L1", type: "point", name: "Lamp", on: true, x: 1240, y: 540, angle: 0, color: "#ffd0a0", intensity: 1.2, radius: 900, spread: 40, rim: 0, halo: 0, link: "all", ids: [] }] }, "lamp"); });
  const litPaint = await probe([L]);
  await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.setScene({ ...sc, mods: sc.mods.map((m) => (m.id === "mN" ? { ...m, p: { ...m.p, paint: 0 } } : m)) }, "no paint"); });
  const litNo = await probe([L]);
  ok(lum(litPaint[0]) > lum(litNo[0]) + 30, `(3) painted strength 1 vs 0 (key light off): the lamp on the right lights the painted part (${lum(litPaint[0])} vs ${lum(litNo[0])})`);
  await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.setScene({ ...sc, mods: sc.mods.map((m) => (m.id === "mN" ? { ...m, p: { ...m.p, paint: 1 } } : m)) }, "paint"); });
  // ===== (4) dome, gradient, pen all paint without errors
  await p.click('.mp-tools [data-v="dome"]'); await p.mouse.click(...P(0.7, 0.4));
  await p.click('.mp-tools [data-v="gradient"]'); await p.mouse.move(...P(0.4, 0.2)); await p.mouse.down(); await p.mouse.move(...P(0.6, 0.8), { steps: 5 }); await p.mouse.up();
  await p.click('.mp-tools [data-v="pen"]'); for (const [u, v] of [[0.5, 0.5], [0.7, 0.55], [0.6, 0.75]]) await p.mouse.click(...P(u, v)); await p.click(".mp-fill");
  const hist = await S(() => window.__t2.useApp.getState().doc.scene.nodes.Ball.extra.mapPaint.n);
  ok(hist && hist !== mp.n, "(4) Dome, Gradient and Pen fill each paint (a new layer saved)");
  if (process.env.SHOTS) await p.screenshot({ path: "docs/shots/ui/map-painter.png" });
  // ===== (5) the light map: a highlight painted where there was none shows in the mask view
  await S(() => window.__t2.openPainter("Ball", "light")); await p.waitForSelector('.map-painter[data-mode="light"]');
  await p.click('.mp-ch [data-v="high"]'); await p.locator(".mp-size").fill("60");
  const cv2 = await p.locator(".mp-canvas").boundingBox(), Q = (u, v) => [cv2.x + u * cv2.width, cv2.y + v * cv2.height];
  await p.mouse.move(...Q(0.5, 0.45)); await p.mouse.down(); await p.mouse.move(...Q(0.55, 0.5), { steps: 4 }); await p.mouse.up();
  await S(() => { const r = window.__t2.renderer(); r.mapView = 2; r.onDirty(); });
  const mk = await probe([[960, 520]]);
  ok(mk[0][1] > 150, `(5) Light map painter: the painted highlight is in the object's mask (green ${mk[0][1]})`);
  // ===== (6) undo brings the previous painting back
  await S(() => { window.__t2.renderer().mapView = 0; });
  const before = await S(() => window.__t2.useApp.getState().doc.scene.nodes.Ball.extra.mapPaint.m);
  await S(() => window.__t2.useApp.getState().undo()); await p.waitForTimeout(200);
  const after = await S(() => window.__t2.useApp.getState().doc.scene.nodes.Ball.extra.mapPaint?.m);
  ok(after !== before, "(6) Ctrl+Z undoes the last stroke");
  await p.click(".mp-close"); ok(!(await p.locator(".map-painter").count()), "(6) the painter closes");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
