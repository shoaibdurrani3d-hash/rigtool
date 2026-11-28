// Tooner 2 Stage 2 (Nature + motion): nature library, Place / Area fill / Scatter brush (mouse + tablet pen), generators (click selects the whole item,
// reroll, variation, colours, lock, bake), quick scenes (Forest / Meadow / Mountains: speed, every reroll differs), wind sway / drift / twinkle
// on the GPU (no re-rasterising while playing), playback (K), speed. Real mouse / keyboard / slider / pen events.
// Run: cd tooner2 && (npx vite --port 5200 &) ; NODE_PATH=/opt/node-tools/node_modules node tests/browser/stage2.cjs      SHOTS=docs/shots/stage2 writes screenshots.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const URL = process.env.URL || "http://localhost:5200/", SHOTS = process.env.SHOTS || "";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
const num = (v) => Math.round(v * 10) / 10;
const cd = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  p.on("dialog", (d) => d.accept());
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const pickAsset = async (a) => { await p.evaluate((x) => window.__t2showAsset && window.__t2showAsset(x), a); await p.waitForTimeout(40); await p.click(`[data-asset="${a}"]`); };      // opens its library category first
  const st = () => S(() => { const s = window.__t2.useApp.getState(); return { sel: s.selection, n: Object.keys(s.doc.scene.nodes).length, root: s.doc.scene.root, past: s.history.past.length, tool: s.tool, time: s.time, playing: s.playing }; });
  const node = (id) => S((i) => window.__t2.useApp.getState().doc.scene.nodes[i], id);
  const kids = (id) => S((i) => { const sc = window.__t2.useApp.getState().doc.scene; return sc.nodes[i].children.map((c) => sc.nodes[c]); }, id);
  const w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  const probe = (pts) => S((q) => window.__t2.probe(q), pts);
  const idle = async () => { for (let i = 0; i < 3; i++) { await S(() => window.__t2.idle()); await p.waitForTimeout(80); } };
  const reset = () => S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [], frame: { ...s.doc.scene.frame, bg: "#1b2a4a" } } }); window.__t2.useApp.setState({ selection: [], time: 0, playing: false }); });
  const drag = async (a, z, steps = 10) => { await p.mouse.move(...(await w2c(...a))); await p.mouse.down(); await p.mouse.move(...(await w2c(...z)), { steps }); await p.mouse.up(); await p.waitForTimeout(80); };
  const lastGen = async () => { const s = await st(); return node(s.root[s.root.length - 1]); };
  const sliderClick = async (loc, f) => { await loc.scrollIntoViewIfNeeded(); const bb = await loc.boundingBox(); await p.mouse.click(bb.x + bb.width * f, bb.y + bb.height / 2); await p.waitForTimeout(40); };
  await p.keyboard.press("Home"); await p.waitForTimeout(150);

  // ===== (1) library + Place tool: a click puts a pine on the ground; it is a generator group whose parts are ordinary shapes
  await reset();
  await pickAsset("pine");
  ok((await st()).tool === "place", "(1) picking a library item switches to the Place tool");
  const bgBefore = (await probe([[700, 760]]))[0];
  await p.mouse.click(...(await w2c(700, 900))); await p.waitForTimeout(100); await idle();
  let g = await lastGen();
  ok(g && g.kind === "group" && g.gen && g.gen.asset === "pine" && g.gen.mode === "single" && g.children.length >= 4, `(1) one click made a pine generator with ${g && g.children.length} parts`);
  const onTree = (await probe([[700, 760]]))[0];
  ok(cd(onTree, bgBefore) > 40 && onTree[1] > onTree[0], `(1) the pine is drawn where it was placed (pixel ${onTree.slice(0, 3)} vs background ${bgBefore.slice(0, 3)})`);
  // drag up = size; a second click with the pine generator selected joins it
  await drag([1100, 950], [1100, 550]);
  g = await lastGen();
  const pts = g.gen.points;
  ok((await st()).root.length === 1 && pts.length === 2, `(1) the second pine joined the selected generator (${pts.length} points, ${(await st()).root.length} generator)`);
  ok(Math.abs(pts[1].s * g.gen.size - 400) < 6, `(1) dragging up 400 units placed a pine 400 units tall (${num(pts[1].s * g.gen.size)})`);
  await p.keyboard.press("Control+z"); await p.waitForTimeout(60);
  ok((await lastGen()).gen.points.length === 1, "(1) one undo removes the second pine");

  // ===== (2) clicking a generated item selects all of its parts; reroll / variation / colour / lock / bake
  await p.keyboard.press("v");
  await p.mouse.click(...(await w2c(700, 800))); await p.waitForTimeout(80);
  let s = await st();
  const parts = (await kids(g.id)).filter((n) => n.gi === 0).map((n) => n.id);
  ok(s.sel.length === parts.length && parts.every((id) => s.sel.includes(id)), `(2) a click on the pine selects its whole item (${s.sel.length}/${parts.length} parts)`);
  ok(await p.locator(".gen-editor").isVisible(), "(2) the generator editor appears for a selected item");
  const geo0 = JSON.stringify((await kids(g.id)).map((n) => n.geom));
  await p.click(".gen-reroll"); await p.waitForTimeout(80);
  const geo1 = JSON.stringify((await kids(g.id)).map((n) => n.geom));
  ok(geo1 !== geo0, "(2) Reroll gives the pine a different shape");
  await p.click(".gen-reroll"); await p.waitForTimeout(80);
  ok(JSON.stringify((await kids(g.id)).map((n) => n.geom)) !== geo1, "(2) and every reroll differs again");
  await p.locator('[data-gc="1"]').evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, "#ff0000"); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await p.waitForTimeout(80); await idle();
  const col = []; for (let y = 640; y <= 880; y += 8) col.push([700, y], [690, y], [712, y]);      // a column through the tree (each pine has its own shape)
  const red = (await probe(col)).some((q) => q[0] > 120 && q[1] < 90);
  ok(red, "(2) changing a generator colour recolours the pine on screen");
  await p.keyboard.press("Control+z");

  // area fill: a box filled with items, far items smaller
  await reset(); await pickAsset("roundtree"); await p.keyboard.press("f");
  ok((await st()).tool === "area", "(3) F picks Area fill");
  await drag([100, 600], [1800, 1050], 12); await idle();
  g = await lastGen();
  const trees = (await kids(g.id)).filter((n) => n.name.endsWith("crown"));
  const far = trees.filter((n) => n.t.y < 700), near = trees.filter((n) => n.t.y > 950), avg = (l) => l.reduce((a, n) => a + n.t.sy, 0) / Math.max(1, l.length);
  ok(g.gen.mode === "area" && trees.length >= 8, `(3) dragging a box filled it with ${trees.length} round trees`);
  ok(far.length && near.length && avg(far) < avg(near) * 0.8, `(3) far trees are smaller (${num(avg(far))}x) than near ones (${num(avg(near))}x)`);
  ok(trees.every((n, i) => i === 0 || n.t.y >= trees[i - 1].t.y - 1e-6), "(3) items are drawn back to front (sorted by ground line)");
  // variation slider: fewer distinct variants at 0
  const uniq = async () => new Set((await kids(g.id)).filter((n) => n.name.endsWith("crown")).map((n) => JSON.stringify(n.geom))).size;
  const u1 = await uniq();
  await p.mouse.click(...(await w2c(...[trees[0].t.x, trees[0].t.y - 150]))); await p.keyboard.press("v");
  await p.mouse.click(...(await w2c(trees[3].t.x, trees[3].t.y - 120 * trees[3].t.sy))); await p.waitForTimeout(80);
  await sliderClick(p.locator('[data-gen="variation"]'), 0.01); await p.waitForTimeout(80);
  const u0 = await uniq();
  ok(u0 < u1 && u0 <= 3, `(3) Variation 0 uses ${u0} tree shapes (was ${u1}): instances reuse a few variants`);
  // lock one tree, reroll: it stays
  s = await st();
  const lockedIds = s.sel.slice();
  await p.click(".gen-lock"); await p.waitForTimeout(60);
  await p.click(".gen-reroll"); await p.waitForTimeout(80);
  const after = (await kids(g.id)).map((n) => n.id);
  ok(lockedIds.length > 0 && lockedIds.every((id) => after.includes(id)), `(3) a locked tree (${lockedIds.length} parts) survives a reroll`);
  await p.click(".gen-bake"); await p.waitForTimeout(60);
  ok(!(await node(g.id)).gen, "(3) Bake turns the generator into an ordinary group");

  // ===== (4) scatter brush with the mouse: items appear WHILE painting; one undo removes the stroke
  await reset(); await pickAsset("flowers"); await p.keyboard.press("b");
  ok((await st()).tool === "brush", "(4) B picks the Scatter brush");
  await p.mouse.move(...(await w2c(200, 900))); await p.mouse.down();
  for (let i = 1; i <= 20; i++) await p.mouse.move(...(await w2c(200 + i * 40, 900 + Math.sin(i / 3) * 40)));
  await p.waitForTimeout(60);
  const mid = await st();
  await p.mouse.up(); await p.waitForTimeout(80);
  g = await lastGen();
  ok(mid.n > 5, `(4) flowers appear while the brush is still down (${mid.n} shapes mid-stroke)`);
  ok(g.gen.mode === "brush" && g.gen.points.length >= 8, `(4) the stroke painted ${g.gen.points.length} flower clumps`);
  const spacing = Math.min(...g.gen.points.flatMap((a, i) => g.gen.points.slice(i + 1).map((c) => Math.hypot(a.x - c.x, a.y - c.y))));
  ok(spacing > 10, `(4) brushed items keep a minimum spacing (${num(spacing)} units)`);
  const pastBefore = (await st()).past;
  await p.keyboard.press("Control+z"); await p.waitForTimeout(60);
  ok((await st()).n === 0 && pastBefore >= 1, "(4) one undo removes the whole brush stroke");
  // tablet pen: pressure = size
  await pickAsset("grass"); await p.keyboard.press("b");
  const cdp = await ctx.newCDPSession(p);
  const penStroke = async (y, force) => {
    const a = await w2c(300, y), z = await w2c(1500, y);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: a[0], y: a[1], pointerType: "pen", force: 0 });
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: a[0], y: a[1], button: "left", clickCount: 1, pointerType: "pen", force });
    for (let i = 1; i <= 30; i++) await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: a[0] + ((z[0] - a[0]) * i) / 30, y: a[1], button: "left", buttons: 1, pointerType: "pen", force });
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: z[0], y: z[1], button: "left", clickCount: 1, pointerType: "pen", force: 0 });
    await p.waitForTimeout(100);
  };
  await penStroke(800, 0.15); const light = (await lastGen()).gen.points;
  await S(() => window.__t2.useApp.setState({ selection: [] }));
  await penStroke(1000, 1.0); const hard = (await lastGen()).gen.points;
  const mean = (l) => l.reduce((a, q) => a + q.s, 0) / l.length;
  ok(light.length > 3 && hard.length > 3 && mean(hard) > mean(light) * 1.5, `(4) tablet pressure sets the size: light pen ${num(mean(light))}x, hard pen ${num(mean(hard))}x`);

  // ===== (5) wind: sway bends trees on the GPU, rocks stay still, no re-rasterising while playing; K plays / pauses
  await reset();
  await pickAsset("roundtree"); await drag([960, 980], [960, 580]);
  await S(() => window.__t2.useApp.setState({ selection: [] }));
  await pickAsset("rock"); await p.mouse.click(...(await w2c(400, 980))); await p.waitForTimeout(80);
  await S(() => window.__t2.useApp.setState({ selection: [] }));
  await idle();
  const line = []; for (let y = 590; y <= 820; y += 10) for (let x = 700; x <= 1220; x += 6) line.push([x, y]);      // a grid over the crown
  const rockPts = []; for (let x = 360; x <= 440; x += 4) rockPts.push([x, 960]);
  const at = async (t) => { await S((v) => window.__t2.useApp.setState({ time: v }), t); return probe([...line, ...rockPts]); };
  const a0 = await at(0), texBefore = await S(() => window.__t2.renderer().stats.textures);
  let moved = 0, rockMoved = 0;
  for (const t of [0.7, 1.4, 2.1]) { const a1 = await at(t); moved = Math.max(moved, a1.slice(0, line.length).filter((q, i) => cd(q, a0[i]) > 30).length); rockMoved = Math.max(rockMoved, a1.slice(line.length).filter((q, i) => cd(q, a0[line.length + i]) > 30).length); }
  const texAfter = await S(() => window.__t2.renderer().stats.textures);
  ok(moved >= 10, `(5) the tree crown sways: ${moved} probe pixels across the crown changed between t = 0 and later times`);
  ok(rockMoved === 0, `(5) the rock does not move (${rockMoved} changed pixels)`);
  ok(texAfter === texBefore, `(5) swaying does not rasterise anything new (${texBefore} -> ${texAfter} bitmaps)`);
  if (!(await p.locator('[data-wind="strength"]').count())) await p.click('[data-sec="wind"] .sec-head');
  await sliderClick(p.locator('[data-wind="strength"]'), 0.0);
  const calm0 = await at(0), calm1 = await at(1.5);
  ok(calm1.slice(0, line.length).every((q, i) => cd(q, calm0[i]) < 3), "(5) wind strength 0 = the tree stands still");
  await sliderClick(p.locator('[data-wind="strength"]'), 0.6);
  await S(() => window.__t2.useApp.setState({ time: 0 }));
  await p.mouse.move(...(await w2c(1700, 300)));
  await p.keyboard.press("k"); await p.waitForTimeout(800);
  const pl = await st();
  await p.keyboard.press("k"); await p.waitForTimeout(100);
  const ps = await st(); await p.waitForTimeout(300);
  ok(pl.playing && pl.time > 0.4, `(5) K plays the motion preview (clock ${num(pl.time)} s after 0.8 s)`);
  ok(!ps.playing && Math.abs((await st()).time - ps.time) < 1e-9, "(5) K again pauses (the clock stops)");
  await p.click(".play"); await p.waitForTimeout(300); ok((await st()).playing, "(5) the ▶ button plays too"); await p.click(".play");

  // ===== (6) quick scenes: speed, every reroll differs, clouds drift and stars twinkle; playback frame rate
  const quick = async (id, theme) => {
    await p.keyboard.press("Escape");      // the quick scenes are in the Select tool's panel (UI rebuild: one tool panel at a time)
    await p.keyboard.press("Escape"); await p.selectOption(".quick-theme", theme);
    const T0 = Date.now(); await p.click(`[data-quick="${id}"]`); await p.waitForTimeout(50); await idle();
    return { ms: Date.now() - T0, n: (await st()).n, pos: await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).filter((n) => n.kind === "shape").slice(0, 300).map((n) => Math.round(n.t.x)).join()) };
  };
  const results = {};
  for (const [id, theme] of [["forest", "day"], ["meadow", "golden"], ["mountains", "night"]]) {
    const r1 = await quick(id, theme), r2 = await quick(id, theme);
    results[id] = r1;
    ok(r1.n > 200 && r1.ms < 4000, `(6) ${id} (${theme}): ${r1.n} shapes generated + drawn in ${r1.ms} ms`);
    ok(r1.pos !== r2.pos, `(6) ${id}: making it again gives a different scene`);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.keyboard.press("Home"); await p.waitForTimeout(150); await idle(); const fr = await S(() => { const a = window.__t2.worldToClient(0, 0), c = window.__t2.worldToClient(1920, 1080); return [a[0], a[1], c[0], c[1]]; }); await p.screenshot({ path: path.join(SHOTS, `quick-${id}-${theme}.png`), clip: { x: fr[0], y: fr[1], width: fr[2] - fr[0], height: fr[3] - fr[1] } }); }
  }
  // mountains night has stars: some stars change brightness over time (twinkle); a cloud drifts
  const starNodes = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; return Object.values(sc.nodes).filter((n) => n.kind === "shape" && n.motion && n.motion[0].type === "twinkle").length; });
  ok(starNodes > 20, `(6) the night scene has ${starNodes} twinkling stars`);
  await reset(); await pickAsset("cloud"); await p.keyboard.press("t"); await p.mouse.click(...(await w2c(600, 300))); await p.waitForTimeout(80); await S(() => window.__t2.useApp.setState({ selection: [] })); await idle();
  const cl0 = await S(() => { const R = window.__t2.renderer(), s = window.__t2.useApp.getState(), el = document.querySelector(".t2-viewport"); return [0, 10].map((t) => { R.render(s.doc.scene, s.view, el.clientWidth, el.clientHeight, 1, undefined, t); return 0; }); });
  const cA = await probe([[560, 280], [600, 280], [640, 280]]); await S(() => window.__t2.useApp.setState({ time: 30 })); const cB = await probe([[560, 280], [600, 280], [640, 280]]);
  ok(cl0 && cA.some((q, i) => cd(q, cB[i]) > 30), "(6) the cloud drifts away from where it was after 30 s");

  // speed while playing the forest: CPU per frame + frame rate (headless Chromium renders WebGL in software: the GPU part is slow here)
  await S(() => window.__t2.useApp.setState({ time: 0 }));
  await p.keyboard.press("Escape"); await p.selectOption(".quick-theme", "day"); await p.click('[data-quick="forest"]'); await idle(); await p.keyboard.press("Home"); await p.waitForTimeout(200); await idle();
  const texF0 = await S(() => window.__t2.renderer().stats.textures);
  const cpu = await S(() => { const R = window.__t2.renderer(), s = window.__t2.useApp.getState(), el = document.querySelector(".t2-viewport"); const T = []; for (let i = 0; i < 30; i++) { const t0 = performance.now(); R.render(s.doc.scene, s.view, el.clientWidth, el.clientHeight, 1, undefined, i / 60); T.push(performance.now() - t0); } T.sort((a, b) => a - b); return { ms: T[15], n: R.stats.items, drawn: R.stats.drawn, calls: R.stats.calls, tex: R.stats.textures, pages: R.stats.pages }; });
  await p.keyboard.press("k"); await p.waitForTimeout(2200);
  const fpsBig = await S(() => window.__t2.live.fps), texF1 = await S(() => window.__t2.renderer().stats.textures);
  await p.keyboard.press("k");
  const mem = await S(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1));
  console.log(`     PERF forest playing: ${cpu.n} shapes (${cpu.drawn} drawn), renderer CPU ${num(cpu.ms)} ms per frame, ${cpu.calls} draw calls, ${cpu.tex} bitmaps in ${cpu.pages} atlas pages, JS heap ${mem} MB, ${fpsBig} fps at ${await S(() => document.querySelector(".t2-viewport").clientWidth)} px wide (software GPU)`);
  ok(cpu.ms < 8, `(6) playing the forest costs ${num(cpu.ms)} ms of CPU per frame (60 fps budget 16.7 ms)`);
  ok(texF1 === texF0, `(6) playing rasterises nothing new (${texF0} -> ${texF1} bitmaps): the atlas is the bake cache`);
  // a small viewport shows what the GPU part costs without the software-renderer fill-rate limit
  const small = await b.newContext({ viewport: { width: 900, height: 600 } }), q = await small.newPage();
  await q.goto(URL); await q.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  await q.keyboard.press("Escape"); await q.selectOption(".quick-theme", "day"); await q.click('[data-quick="forest"]'); for (let i = 0; i < 4; i++) { await q.evaluate(() => window.__t2.idle()); await q.waitForTimeout(150); }
  await q.keyboard.press("Home"); await q.waitForTimeout(300); await q.keyboard.press("k"); await q.waitForTimeout(2200);
  const fpsSmall = await q.evaluate(() => window.__t2.live.fps), vw = await q.evaluate(() => document.querySelector(".t2-viewport").clientWidth);
  console.log(`     PERF forest playing in a ${vw} px wide viewport: ${fpsSmall} fps`);
  // headless Chromium draws WebGL on the CPU (SwiftShader, ~20 us per quad here): 60 fps on a real GPU cannot be measured in this sandbox
  ok(fpsSmall >= 30, `(6) wind plays at ${fpsSmall} fps in a ${vw} px viewport on the SOFTWARE renderer (a real GPU is not available here)`);
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, "app-forest.png") });
  await small.close();

  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
