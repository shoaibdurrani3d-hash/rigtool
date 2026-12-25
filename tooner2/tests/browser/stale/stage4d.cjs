// Tooner 2 animation A4: physics modifiers from the Modifiers tab - gravity + collision (falls, lands on the floor on screen), the floor
// guide, attractor centre from the selection, Bake to keys. Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage4d.cjs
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
  const w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  const mods = () => S(() => window.__t2.useApp.getState().doc.scene.mods ?? []);
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(80); return S((q) => window.__t2.probe(q), pts); };
  const red = (px) => px[0] > 180 && px[1] < 120;
  const ball = (id, x, y) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx: 50, ry: 50 }, fill: { type: "solid", color: "#e03030" }, stroke: null });
  await S(([a, c]) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { A: a, B: c }, root: ["A", "B"], anim: undefined, mods: undefined } }); }, [ball("A", 600, 200), ball("B", 1300, 300)]);
  await p.keyboard.press("Home"); await p.keyboard.press("v"); await S(() => window.__t2.useApp.setState({ selection: ["A", "B"] }));
  await p.click('[data-ptab="mods"]');
  await p.selectOption(".mod-add", "gravity"); await p.selectOption(".mod-add", "collide");
  let M = await mods(); ok(M.length === 2 && M[0].targets.join() === "A,B" && M[1].p.floor === 1080, "(1) Gravity + Collision added for both balls; the floor starts at the frame bottom");
  ok(await S(() => window.__t2.useApp.getState().timeline), "(1) adding physics opens the timeline");
  await S(() => window.__t2.useApp.getState().setFrame(120)); await S(() => window.__t2.useApp.setState({ selection: [] }));
  const ph = await S(() => window.__t2.physicsAt(120));
  ok(Math.abs(200 + ph.A.dy - 1030) < 6, `(2) at frame 120 ball A rests on the floor (y ${Math.round(200 + ph.A.dy)}, floor 1080 - radius 50)`);
  let px = await probe([[600, 200], [600, 1030]]);
  ok(!red(px[0]) && red(px[1]), "(2) on screen: it has fallen to the floor");
  await S(() => window.__t2.useApp.getState().setFrame(0)); px = await probe([[600, 200]]); ok(red(px[0]), "(2) scrub back to frame 0: it is up again (cached simulation)");
  ok((await S(() => getComputedStyle(document.querySelector(".t2-overlay")).display)) !== "none", "(2) the floor guide is drawn on the overlay");
  // attractor centre from the selection
  await p.mouse.click(...(await w2c(1300, 300))); await p.click('[data-ptab="mods"]'); await p.selectOption(".mod-add", "attract");
  await p.click('[data-modtype="attract"] .mod-center'); M = await mods(); const at = M.find((m) => m.type === "attract");
  ok(at.p.cx === 1300 && at.p.cy === 300, "(3) ⇐ sel puts the attractor's centre on the selected object");
  // bake
  await p.click(".phys-bake"); M = await mods();
  const tr = await S(() => window.__t2.useApp.getState().doc.scene.anim.tracks.A);
  ok(M.filter((m) => ["gravity", "collide", "attract"].includes(m.type)).every((m) => !m.on) && tr["t.y"].length > 100, `(4) Bake to keys: ${tr["t.y"].length} keys for ball A, the physics modifiers switched off`);
  await S(() => window.__t2.useApp.getState().setFrame(120)); const y = await S(() => window.__t2.useApp.getState().doc.scene.nodes.A.t.y);
  ok(Math.abs(y - (200 + ph.A.dy)) < 2, "(4) the baked keys give the same motion");
  await p.keyboard.press("Control+z"); M = await mods(); ok(M.some((m) => m.type === "gravity" && m.on), "(4) undo brings the live physics back");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
