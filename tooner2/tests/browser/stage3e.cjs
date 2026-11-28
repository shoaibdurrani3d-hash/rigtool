// Tooner 2 Stage 3 part 4 round 2: Ctrl+] / Ctrl+[ layer order, a locked group locks its inside, layers (mountains / hills / water) as pieces with the
// sprayer + path scatter + symbol tools, texture fills (uploaded picture + pattern made from shapes), library categories with kinds (your SVGs too),
// new kinds: volcano, river, pond, torch, candle, bonfire. Real mouse / keyboard. Run: cd tooner2 && (npx vite --port 5200 &) ; NODE_PATH=/opt/node-tools/node_modules node tests/browser/stage3e.cjs
const { chromium } = require("playwright");
const path = require("path");
const URL = process.env.URL || "http://localhost:5200/";
const FX = (f) => path.join(__dirname, "..", "fixtures", f);
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
const lum = (q) => 0.3 * q[0] + 0.59 * q[1] + 0.11 * q[2];

(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const st = () => S(() => { const s = window.__t2.useApp.getState(); return { root: s.doc.scene.root, sel: s.selection, tex: s.doc.scene.textures ?? {} }; });
  const node = (id) => S((i) => window.__t2.useApp.getState().doc.scene.nodes[i], id);
  const kids = (id) => S((i) => { const sc = window.__t2.useApp.getState().doc.scene; return (sc.nodes[i]?.children ?? []).map((c) => sc.nodes[c]); }, id);
  const w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  const probe = (pts) => S((q) => window.__t2.probe(q), pts);
  const idle = async () => { for (let i = 0; i < 3; i++) { await S(() => window.__t2.idle()); await p.waitForTimeout(80); } };
  const lastGen = async () => { const s = await st(); return node(s.root[s.root.length - 1]); };
  const unsel = () => S(() => window.__t2.useApp.setState({ selection: [] }));
  const drag = async (pts, steps = 8) => { await p.mouse.move(...(await w2c(...pts[0]))); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...(await w2c(...q)), { steps }); await p.mouse.up(); await p.waitForTimeout(100); };
  const click = async (x, y) => { await p.mouse.click(...(await w2c(x, y))); await p.waitForTimeout(100); };
  const rect = (id, x, y, w, h, color, parent = null) => ({ id, kind: "shape", name: id, parent, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w, h }, fill: { type: "solid", color }, stroke: null });
  const load = (nodes, root, bg = "#202028") => S(([n, r, c]) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: n, root: r, lights: [], textures: {}, frame: { ...s.doc.scene.frame, bg: c }, look: { ...s.doc.scene.look, haze: { ...s.doc.scene.look.haze, strength: 0 }, bloom: { ...s.doc.scene.look.bloom, strength: 0 }, grain: { ...s.doc.scene.look.grain, amount: 0 }, vignette: 0 } } }); window.__t2.useApp.setState({ selection: [], time: 0 }); }, [nodes, root, bg]);
  const kind = async (cat, k) => { await unsel(); if (!(await p.locator('[data-cat]').first().isVisible())) await p.keyboard.press("v"); await p.click(`[data-cat="${cat}"]`); await p.click(`[data-kind="${k}"]`); };
  await p.keyboard.press("Home"); await p.waitForTimeout(150);
  const red = (q) => q[0] > 180 && q[1] < 80, blue = (q) => q[2] > 180 && q[0] < 80;

  // ===== (1) layer order: Ctrl+] / Ctrl+[ / Ctrl+Shift+]
  await load({ A: rect("A", 900, 500, 300, 300, "#ff2020"), B: rect("B", 1000, 560, 300, 300, "#2020ff") }, ["A", "B"]); await idle();
  ok(blue((await probe([[1000, 560]]))[0]), "(1) B (added last) is on top");
  await click(780, 380); await p.keyboard.press("Control+BracketRight"); await idle();
  ok(JSON.stringify((await st()).root) === '["B","A"]' && red((await probe([[1000, 560]]))[0]), "(1) Ctrl+] brings A forward: it covers B");
  await p.keyboard.press("Control+BracketLeft"); await idle();
  ok(JSON.stringify((await st()).root) === '["A","B"]', "(1) Ctrl+[ sends it back");
  await p.keyboard.press("Control+Shift+BracketRight"); await idle();
  ok(JSON.stringify((await st()).root) === '["B","A"]', "(1) Ctrl+Shift+] = bring to front");

  // ===== (2) lock a group: everything inside is locked (no click select, no select all, no move); unlock = selectable again
  await load({ G: { id: "G", kind: "group", name: "Group", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: ["A", "B"] }, A: rect("A", 700, 500, 200, 200, "#ff2020", "G"), B: rect("B", 1200, 500, 200, 200, "#2020ff", "G"), C: rect("C", 960, 850, 200, 120, "#20c040") }, ["G", "C"]); await idle();
  await p.locator('.t2-outliner .row[data-id="G"] .mini.lock').click(); await idle();
  ok((await node("G")).locked && !(await node("A")).locked, "(2) the lock button locks the group (its children keep their own flag)");
  await unsel(); await click(700, 500);
  ok((await st()).sel.length === 0, "(2) a shape inside the locked group cannot be clicked");
  await p.keyboard.press("Control+a"); await p.waitForTimeout(80);
  ok(JSON.stringify((await st()).sel) === '["C"]', "(2) Select all skips everything in the locked group");
  ok(await p.locator('.t2-outliner .row[data-id="A"].locked').count() === 1, "(2) the outliner shows the children as locked (inherited)");
  await unsel(); await drag([[700, 500], [800, 600]]);
  ok((await node("A")).t.x === 700, "(2) dragging over it does not move it");
  await p.locator('.t2-outliner .row[data-id="G"] .mini.lock').click(); await unsel(); await click(700, 500);
  ok((await st()).sel.includes("G"), "(2) unlocked: it can be selected again (a click selects its group; Ctrl+click the shape inside)");

  // ===== (3) layers as pieces: sprayer mountains, path scatter hills, symbol sizer on the pieces
  await load({}, [], "#bcd4ea");
  await kind("mountains", "alps"); await p.keyboard.press("b"); await drag([[200, 500], [900, 520], [1700, 480]], 16); await idle();
  let g = await lastGen(), items = new Set((await kids(g.id)).map((n) => n.gi)).size;
  ok(g.gen.asset === "mountains" && g.gen.mode === "brush" && items >= 3, `(3) the sprayer paints mountain peaks (${items} pieces)`);
  await kind("mountains", "hills"); await p.keyboard.press("m"); await p.click('.path-mode [data-v="on"]'); await drag([[100, 750], [900, 700], [1800, 760]], 12); await idle();
  g = await lastGen(); items = new Set((await kids(g.id)).map((n) => n.gi)).size;
  ok(g.gen.asset === "hills" && g.gen.mode === "path" && items >= 3, `(3) path scatter places hill mounds along the path (${items})`);
  await S((id) => window.__t2.useApp.getState().select([id]), g.id); await p.keyboard.press("i");
  await drag(g.gen.path.map((q) => [q[0], q[1]]), 30); await idle();      // brush along the whole path: over every mound
  g = await node(g.id);
  ok(Object.values(g.gen.edits ?? {}).some((e) => (e.s ?? 1) > 1.05), "(3) the Symbol sizer works on hill pieces");

  // ===== (4) texture fills: an uploaded picture, a pattern made from shapes
  await load({ R: rect("R", 960, 540, 600, 400, "#808080"), D: { ...rect("D", 300, 300, 60, 60, "#ffd040"), geom: { type: "polygon", sides: 5, radius: 30, star: 0.45 } } }, ["R", "D"]); await idle();
  await p.click('[data-mode="environment"]');
  await S(() => window.__t2.useApp.getState().select(["R"])); await p.waitForTimeout(100);
  await p.selectOption(".fill-type", "texture"); await p.waitForTimeout(100);
  await p.setInputFiles('.tex-edit input[type="file"]', [FX("checker.png")]); await p.waitForTimeout(600); await idle(); await p.waitForTimeout(300); await idle();
  let r = await node("R"), tex = (await st()).tex;
  const grid = []; for (let y = 380; y <= 700; y += 23) for (let x = 700; x <= 1220; x += 23) grid.push([x, y]);
  let px = await probe(grid), yellow = px.filter((q) => q[0] > 180 && q[1] > 140 && q[2] < 120).length, navy = px.filter((q) => q[2] > 120 && q[0] < 90).length;
  ok(r.fill.type === "texture" && tex[r.fill.tex]?.kind === "image" && yellow > 10 && navy > 10, `(4) an uploaded picture tiles inside the shape (${yellow} yellow / ${navy} blue samples)`);
  await S(() => window.__t2.useApp.getState().select(["D"])); await p.waitForTimeout(80);
  await S(() => window.__t2.useApp.getState().select(["R"])); await p.waitForTimeout(80);
  await S(() => window.__t2.useApp.getState().select(["D"])); await p.waitForTimeout(80);
  // make the pattern from the star (the star is selected), then give it to the rectangle
  await S(() => window.__t2.useApp.getState().select(["R"])); await p.waitForTimeout(80);
  await S(() => window.__t2.useApp.setState({ selection: ["D"] })); await p.waitForTimeout(80);
  ok(await p.locator(".fill-type").count() === 1, "(4) the star's fill editor is open");
  await p.selectOption(".fill-type", "texture"); await p.waitForTimeout(80);
  await p.click(".tex-from-sel"); await p.waitForTimeout(100);
  tex = (await st()).tex; const vec = Object.values(tex).find((t) => t.kind === "vector");
  ok(vec && vec.shapes.length === 1 && Math.abs(vec.w - 60) < 4, "(4) Make pattern from selection: a vector tile from the star");
  await S(() => window.__t2.useApp.setState({ selection: ["R"] })); await p.waitForTimeout(100);
  await p.click(`[data-tex="${vec.id}"]`); await idle(); await p.waitForTimeout(200); await idle();
  r = await node("R"); px = await probe(grid);
  yellow = px.filter((q) => q[0] > 200 && q[1] > 160 && q[2] < 120).length;
  const clear = px.filter((q) => Math.abs(q[0] - 32) + Math.abs(q[1] - 32) + Math.abs(q[2] - 40) < 30).length;
  ok(r.fill.tex === vec.id && yellow > 5 && clear > 5, `(4) the rectangle is filled with repeated stars (${yellow} star samples, ${clear} gaps)`);

  // ===== (5) categories: parent tiles open their kinds; your SVG goes into the open category and can move to another
  await load({}, [], "#cfe0b0"); if (!(await p.locator('[data-cat]').first().isVisible())) await p.keyboard.press("v"); await p.click('[data-cat="mountains"]'); await p.waitForTimeout(80);
  ok(await p.locator('.kind-panel[data-open-cat="mountains"] [data-kind="volcano"]').count() === 1 && await p.locator('[data-kind="pine"]').count() === 0, "(5) Mountains opens its kinds (volcano...), other categories' kinds are hidden");
  if (!(await p.locator('[data-cat]').first().isVisible())) await p.keyboard.press("v"); await p.click('[data-cat="trees"]'); await p.setInputFiles(".lib-file", [FX("tree-illustrator.svg")]); await p.waitForTimeout(300);
  ok(await p.locator('.kind-panel[data-open-cat="trees"] .lib-item.mine').count() === 1, "(5) an SVG imported while Trees is open shows among the tree kinds");
  await p.selectOption(".asset-cat", "rocks"); await p.waitForTimeout(100);
  ok(await p.locator('.kind-panel[data-open-cat="rocks"] .lib-item.mine').count() === 1, "(5) changing its category moves it to Rocks");
  if (!(await p.locator('[data-cat]').first().isVisible())) await p.keyboard.press("v"); await p.click('[data-cat="trees"]'); await p.waitForTimeout(60);
  ok(await p.locator('.kind-panel[data-open-cat="trees"] .lib-item.mine').count() === 0, "(5) ...and it is no longer under Trees");

  // ===== (6) new kinds from the references
  await load({}, [], "#2a1a50");
  await kind("mountains", "volcano"); await p.keyboard.press("t"); await click(960, 640); await idle();
  g = await lastGen(); let ks = await kids(g.id);
  ok(g.gen.opts.style === "fuji" && ks.filter((n) => n.name.endsWith("· range")).length === 1 && ks.some((n) => n.name.endsWith("· snow")), "(6) Volcano: one wide cone with a snow cap");
  await kind("water", "river"); await drag([[900, 700], [860, 800], [1000, 900], [940, 1070]], 10); await idle();
  g = await lastGen();
  const xs = (y) => g.gen.path.filter((q) => Math.abs(q[1] - y) < 40).map((q) => q[0]), wid = (y) => Math.max(...xs(y)) - Math.min(...xs(y));
  ok(g.gen.asset === "water" && g.gen.path.length > 20 && wid(1040) > wid(720) * 2.5, `(6) River: the drawn line becomes water that widens toward you (${Math.round(wid(720))} -> ${Math.round(wid(1040))})`);
  await kind("water", "pond"); await p.keyboard.press("t"); await click(400, 980); await idle();
  g = await lastGen(); ks = await kids(g.id);
  ok(g.gen.mode === "single" && ks.some((n) => n.water), "(6) Pond: one pond placed with a click (reflecting water)");
  for (const [k, part] of [["torch", "pole"], ["candle", "wax"], ["bonfire", "logs"]]) {
    await kind("fire", k); await p.keyboard.press("t"); await click(1300 + Math.random() * 400, 1000); await idle();
    g = await lastGen(); ks = await kids(g.id);
    ok(ks.some((n) => n.name.endsWith("· " + part)) && ks.some((n) => n.name.endsWith("· flame")), `(6) ${k}: ${part} + flame`);
  }
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
