// Tooner 2 phase 5: cast shadow on any object + "falls on" (receiver), Shatter (pieces fly, the object's place empties), exact collisions
// (a tilted box tips flat), Point jiggle (the top lags), generator Far / near switch in the panel.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5g.cjs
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
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(100); await S(() => window.__t2.idle()); return S((q) => window.__t2.probe(q), pts); };
  const sum = (q) => q[0] + q[1] + q[2];
  const frame = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  const sh = (id, x, y, geom, color, extra) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: { type: "solid", color }, stroke: null, ...(extra ? { extra } : {}) });
  const load = (n, anim, mods) => S(([n, a, m]) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#c8d8e8" }, nodes: Object.fromEntries(n.map((q) => [q.id, q])), root: n.map((q) => q.id), anim: a, mods: m, sun: undefined } }); }, [n, anim, mods]);
  // (1) cast shadow on a plain object, then only onto a table
  await load([sh("Table", 960, 760, { type: "rect", w: 500, h: 40 }, "#b08050"), sh("Cup", 960, 690, { type: "rect", w: 60, h: 100 }, "#e03030")]);
  await p.keyboard.press("Home");
  const row = Array.from({ length: 30 }, (_, i) => [900 + i * 8, 752]), darkN = (arr, ref) => arr.filter((q) => sum(q) < ref - 40).length;      // the shadow lies on the table in front of the cup's base (y 740)
  const before = darkN(await probe(row), 176 + 128 + 80);
  await S(() => window.__t2.useApp.setState({ selection: ["Cup"] })); await p.check(".cast-on");
  const after = darkN(await probe(row), 176 + 128 + 80);
  ok(before === 0 && after > 3, `(1) Cast shadow: a shadow appears on the table in front of the cup (${after} dark samples)`);
  // a cup standing on a table edge: its shadow reaches past the table; with "falls on Table" it stops at the table's edge
  await S(() => { const s = window.__t2.useApp.getState(); s.setScene({ ...s.doc.scene, nodes: { ...s.doc.scene.nodes, Cup: { ...s.doc.scene.nodes.Cup, t: { ...s.doc.scene.nodes.Cup.t, x: 1190 } } } }, "move cup"); });
  const past = [[1250, 752], [1265, 752], [1280, 754]], bgS = 200 + 216 + 232;
  const offBefore = (await probe(past)).filter((q) => sum(q) < bgS - 40).length;
  await p.selectOption(".cast-editor .shadow-onto", "Table");
  const offAfter = (await probe(past)).filter((q) => sum(q) < bgS - 40).length, onT = darkN(await probe(Array.from({ length: 14 }, (_, i) => [1170 + i * 3, 745])), 176 + 128 + 80);
  ok(offBefore > 0 && offAfter === 0, `(1) Falls on Table: the part of the shadow past the table's edge disappears (${offBefore} -> ${offAfter})`);
  ok(onT > 2, `(1) ...while it still shows on the table (${onT})`);
  // (2) shatter
  await load([sh("Pane", 960, 500, { type: "rect", w: 400, h: 300 }, "#3070e0")], { fps: 24, frames: 96, tracks: {} }, undefined);
  await S(() => window.__t2.useApp.setState({ selection: ["Pane"] })); await p.click('[data-ptab="mods"]'); await p.selectOption(".mod-add", "shatter");
  await S(() => window.__t2.useApp.setState({ selection: [] }));
  await frame(20); let px = await probe([[960, 500], [1300, 300]]); ok(px[0][2] > 180 && px[0][0] < 100, "(2) before frame 24 the pane is whole");
  await frame(40); const grid = []; for (let x = 780; x <= 1140; x += 30) for (let y = 370; y <= 630; y += 30) grid.push([x, y]);
  const inside = (await probe(grid)).filter((q) => q[2] > 180 && q[0] < 100).length;
  const wide = []; for (let x = 300; x <= 1620; x += 40) for (let y = 100; y <= 1000; y += 40) wide.push([x, y]);
  const out = (await probe(wide)).filter((q) => q[2] > 180 && q[0] < 100).length;
  ok(inside < grid.length * 0.5 && out > 10, `(2) after the break the pieces have flown apart (${inside}/${grid.length} still at its place, ${out} blue samples spread around)`);
  // (3) exact collisions: a tilted box ends up flat
  await load([{ ...sh("Box", 960, 300, { type: "rect", w: 160, h: 160 }, "#e0c030"), t: { x: 960, y: 300, rot: 30, sx: 1, sy: 1 } }], { fps: 24, frames: 240, tracks: {} }, undefined);
  await S(() => window.__t2.useApp.setState({ selection: ["Box"] })); await p.click('[data-ptab="mods"]'); await p.selectOption(".mod-add", "gravity"); await p.selectOption(".mod-add", "collide");
  ok((await S(() => window.__t2.useApp.getState().doc.scene.mods.find((m) => m.type === "collide").p.exact)) === true, "(3) new Collision modifiers use exact shapes");
  const rot = await S(() => window.__t2.physicsAt(230)[Object.keys(window.__t2.physicsAt(230))[0]].drot), r = ((30 + rot) % 90 + 90) % 90;
  ok(Math.min(r, 90 - r) < 6, `(3) the tilted box tipped over and rests flat (${(30 + rot).toFixed(1)}°)`);
  // (4) point jiggle via its example
  await S(() => window.__t2.useApp.setState({ selection: ["Box"] })); await p.selectOption(".mod-add", "jiggle");
  await p.click('[data-modtype="jiggle"] .mod-example');
  await S(() => window.__t2.useApp.setState({ playing: false, selection: [] }));
  await frame(0); const still = (await probe([[300, 620]]))[0];
  await frame(24); const jrow = Array.from({ length: 60 }, (_, i) => [1250 + i * 10, 640]);
  const pink = (await probe(jrow)).map((q, i) => (q[0] > 200 && q[1] < 150 ? 1250 + i * 10 : null)).filter((v) => v !== null);
  ok(still[0] > 200 && pink.length && Math.max(...pink) > 1650, `(4) Point jiggle: after stopping at x 1500 the jelly's top swings past it (${pink.length ? Math.max(...pink) : "-"})`);
  // (5) generator far / near switch (brush / single modes)
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
