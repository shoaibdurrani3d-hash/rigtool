// Tooner 2 Stage 3 part 1: My library. Import your own SVG (real file chooser), automatic variations, all generator tools on it,
// cast shadows from its silhouette, plant = sways, another drawing mixes layers, save the selection as an asset, the library survives
// a reload, export / import the library file, scene files carry the art. Real mouse / keyboard / file inputs.
// Run: cd tooner2 && (npx vite --port 5200 &) ; NODE_PATH=/opt/node-tools/node_modules node tests/browser/stage3.cjs
const { chromium } = require("playwright");
const path = require("path"), fs = require("fs"), os = require("os");
const URL = process.env.URL || "http://localhost:5200/";
const FX = (f) => path.join(__dirname, "..", "fixtures", f);
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  p.on("dialog", (d) => d.accept());
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  await p.evaluate(() => { window.__t2NoPicker = true; });
  const S = (f, a) => p.evaluate(f, a);
  const st = () => S(() => { const s = window.__t2.useApp.getState(); return { sel: s.selection, n: Object.keys(s.doc.scene.nodes).length, root: s.doc.scene.root, tool: s.tool, msg: s.message }; });
  const node = (id) => S((i) => window.__t2.useApp.getState().doc.scene.nodes[i], id);
  const kids = (id) => S((i) => { const sc = window.__t2.useApp.getState().doc.scene; return (sc.nodes[i]?.children ?? []).map((c) => sc.nodes[c]); }, id);
  const w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  const probe = (pts) => S((q) => window.__t2.probe(q), pts);
  const idle = async () => { for (let i = 0; i < 3; i++) { await S(() => window.__t2.idle()); await p.waitForTimeout(80); } };
  const lastGen = async () => { const s = await st(); return node(s.root[s.root.length - 1]); };
  const unsel = () => S(() => window.__t2.useApp.setState({ selection: [] }));
  const reset = () => S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [], lib: undefined, frame: { ...s.doc.scene.frame, bg: "#cfe0b0" } } }); window.__t2.useApp.setState({ selection: [], time: 0 }); });
  const drag = async (a, z, steps = 10) => { await p.mouse.move(...(await w2c(...a))); await p.mouse.down(); await p.mouse.move(...(await w2c(...z)), { steps }); await p.mouse.up(); await p.waitForTimeout(100); };
  await p.keyboard.press("Home"); await p.waitForTimeout(150); await reset();

  // ===== (1) import an Illustrator SVG through the real file input
  await p.setInputFiles(".lib-file", [FX("tree-illustrator.svg")]); await p.waitForTimeout(250);
  const mine = p.locator(".lib-item.mine");
  ok((await mine.count()) === 1 && (await mine.first().innerText()).includes("tree-illustrator"), "(1) the imported SVG appears in My art with its name");
  ok(/Imported 1 asset/.test((await st()).msg) && /text is not imported/.test((await st()).msg), "(1) the status line reports the import and what was skipped (text)");
  const id = await mine.first().getAttribute("data-asset");
  const thumbInk = await mine.first().locator("canvas").evaluate((c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 100) n++; return n; });
  ok(thumbInk > 200, `(1) its thumbnail shows the drawing (${thumbInk} painted pixels)`);
  ok((await st()).tool === "place" && (await mine.first().getAttribute("class")).includes("on"), "(1) it is picked, ready to place");

  // ===== (2) place one: it stands where clicked with a shadow from its own shape
  await p.mouse.click(...(await w2c(500, 950))); await p.waitForTimeout(100); await idle();
  let g = await lastGen();
  ok(g && g.gen.asset === id, "(2) a click placed the tree (a generator of your asset)");
  const sh = (await kids(g.id)).find((n) => n.name.endsWith("cast shadow"));
  ok(sh && sh.geom.type === "multi" && sh.geom.parts.length === 5, `(2) it casts a shadow made from its own 5 shapes (${sh && sh.geom.parts.length})`);
  const px = (await probe([[500, 850], [500, 925]]));      // crown middle + trunk (each copy has a random size)
  ok(px.every((q) => Math.abs(q[0] - 207) + Math.abs(q[1] - 224) + Math.abs(q[2] - 176) > 40), `(2) the crown and trunk are drawn on screen (${px.map((q) => q.slice(0, 3).join(",")).join(" / ")})`);
  ok((await S(() => window.__t2.useApp.getState().doc.scene.lib)) && (await S((i) => !!window.__t2.useApp.getState().doc.scene.lib[i], id)), "(2) the scene carries a copy of the asset (files stay complete)");

  // ===== (3) area fill: many automatic variations; reroll differs; variation 0 = exactly the drawing
  await unsel(); await p.keyboard.press("f"); await drag([100, 560], [1820, 1060]); await idle();
  g = await lastGen();
  const crowns = async () => (await kids(g.id)).filter((n) => n.name.includes("path") && n.fill && n.fill.type === "linear");
  let cr = await crowns();
  const shapes = new Set(cr.map((n) => JSON.stringify(n.geom)));
  ok(cr.length >= 8 && shapes.size >= 5, `(3) area fill: ${cr.length} trees in ${shapes.size} different shapes, made automatically from one drawing`);
  const geo0 = JSON.stringify(cr.map((n) => n.geom));
  await p.click(".gen-reroll"); await p.waitForTimeout(100);
  ok(JSON.stringify((await crowns()).map((n) => n.geom)) !== geo0, "(3) Reroll gives new variations");
  const setRange = (sel, v) => p.locator(sel).evaluate((el, val) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(val)); el.dispatchEvent(new Event("input", { bubbles: true })); }, v);
  await setRange('[data-gen="variation"]', 0); await p.waitForTimeout(100);
  ok(new Set((await crowns()).map((n) => JSON.stringify(n.geom))).size === 1, "(3) Variation 0 = every tree is exactly the drawing");
  await setRange('[data-gen="variation"]', 0.8); await p.waitForTimeout(100);
  // plant: sways; solid: still
  const motion = async () => (await kids(g.id)).some((n) => n.motion && n.motion[0].type === "sway");
  ok(await motion(), "(3) a tree is recognised as a plant (from its name): it sways in the wind");
  await p.click('.asset-kind [data-v="solid"]'); await p.waitForTimeout(150);
  ok(!(await motion()), "(3) set to Solid: it stands still (the scene's generators update)");
  await p.click('.asset-kind [data-v="plant"]'); await p.waitForTimeout(150);
  // edges + symbol tools work on it
  await p.click('.gen-edges [data-v="rough"]'); await p.waitForTimeout(150);
  ok((await node(g.id)).gen.edges === "rough", "(3) edge styles work on your art");

  // ===== (4) another drawing: layers with the same names are mixed
  await p.setInputFiles('.asset-ed input[type="file"]', [FX("tree-second.svg")]); await p.waitForTimeout(250);
  ok((await p.locator(".asset-ed .dim").last().innerText()).includes("2 drawings"), "(4) a second drawing was added to the asset");
  await setRange('[data-gen="variation"]', 0); await p.waitForTimeout(150);
  const combos = new Set((await S((gid) => { const sc = window.__t2.useApp.getState().doc.scene, ks = sc.nodes[gid].children.map((c) => sc.nodes[c]), by = new Map(); for (const n of ks) { if (n.name.endsWith("cast shadow")) continue; by.set(n.gi, (by.get(n.gi) || 0) + 1); } return [...by.values()]; }, g.id)));
  ok(combos.size >= 2, `(4) the trees now mix parts of both drawings (part counts per tree: ${[...combos].join(", ")})`);

  // ===== (5) save a selection as an asset
  await reset(); await p.keyboard.press("e"); await drag([800, 500], [1000, 650]); await p.keyboard.press("r"); await drag([880, 640], [920, 820]);
  await p.keyboard.press("v"); await p.mouse.move(...(await w2c(700, 400))); await p.mouse.down(); await p.mouse.move(...(await w2c(1100, 900)), { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(80);
  ok((await st()).sel.length === 2, "(5) two drawn shapes selected");
  if (!(await p.locator(".lib-from-sel").count())) await p.click('[data-sec="library"] .sec-head');
  await p.click(".lib-from-sel"); await p.waitForTimeout(150);
  ok((await mine.count()) === 2 && /Saved 2 shapes/.test((await st()).msg), "(5) 'Save selection as asset' adds it to My art");

  // ===== (6) the library survives a reload; export / import the library file; a saved scene keeps the art
  await p.reload(); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady); await p.evaluate(() => { window.__t2NoPicker = true; });
  ok((await p.locator(".lib-item.mine").count()) === 2, "(6) My library is still there after a restart (stored on this computer)");
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click(".lib-export")]);
  const f = path.join(os.tmpdir(), "t2lib-" + Date.now() + ".t2lib.json"); await dl.saveAs(f);
  const j = JSON.parse(fs.readFileSync(f, "utf8"));
  ok(j.format === "tooner2-library" && j.assets.length === 2, `(6) Export library writes a file with both assets (${j.assets.length})`);
  await S(() => localStorage.removeItem("t2.mylib")); await p.reload(); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady);
  ok((await p.locator(".lib-item.mine").count()) === 0, "(6) (library cleared)");
  await p.setInputFiles(".myart input[accept='.json']", [f]); await p.waitForTimeout(200);
  ok((await p.locator(".lib-item.mine").count()) === 2, "(6) Import library file brings both back");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
