// Tooner 2 Stage 3 part 3: buildings (house / apartment / tower, lit windows with glow, style + lit controls), skyline layers,
// street lamps (light cone + pool lights the ground), bench, fence tiled along a drawn path, tent; quick scenes City / Town / Park.
// Real mouse / keyboard / sliders. Run: cd tooner2 && (npx vite --port 5200 &) ; NODE_PATH=/opt/node-tools/node_modules node tests/browser/stage3c.cjs
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
const lum = (q) => 0.3 * q[0] + 0.59 * q[1] + 0.11 * q[2];

(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const pickAsset = async (a) => { await p.evaluate((x) => window.__t2showAsset && window.__t2showAsset(x), a); await p.waitForTimeout(40); await p.click(`[data-asset="${a}"]`); };      // opens its library category first
  const st = () => S(() => { const s = window.__t2.useApp.getState(); return { root: s.doc.scene.root, tool: s.tool }; });
  const node = (id) => S((i) => window.__t2.useApp.getState().doc.scene.nodes[i], id);
  const kids = (id) => S((i) => { const sc = window.__t2.useApp.getState().doc.scene; return (sc.nodes[i]?.children ?? []).map((c) => sc.nodes[c]); }, id);
  const w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  const probe = (pts) => S((q) => window.__t2.probe(q), pts);
  const idle = async () => { for (let i = 0; i < 3; i++) { await S(() => window.__t2.idle()); await p.waitForTimeout(80); } };
  const lastGen = async () => { const s = await st(); return node(s.root[s.root.length - 1]); };
  const unsel = () => S(() => window.__t2.useApp.setState({ selection: [] }));
  const reset = (bg) => S((c) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [], frame: { ...s.doc.scene.frame, bg: c }, look: { ...s.doc.scene.look, haze: { ...s.doc.scene.look.haze, strength: 0 }, bloom: { ...s.doc.scene.look.bloom, strength: 0 }, grain: { ...s.doc.scene.look.grain, amount: 0 }, vignette: 0 } } }); window.__t2.useApp.setState({ selection: [], time: 0 }); }, bg);
  const drag = async (pts, steps = 8) => { await p.mouse.move(...(await w2c(...pts[0]))); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...(await w2c(...q)), { steps }); await p.mouse.up(); await p.waitForTimeout(100); };
  const setRange = (sel, v) => p.locator(sel).evaluate((el, val) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(val)); el.dispatchEvent(new Event("input", { bubbles: true })); }, v);
  const place = async (asset, x, y, up = 0) => { await unsel(); await pickAsset(asset); await p.keyboard.press("t"); if (up) await drag([[x, y], [x, y - up]]); else { await p.mouse.click(...(await w2c(x, y))); await p.waitForTimeout(80); } await idle(); return lastGen(); };
  await p.keyboard.press("Home"); await p.waitForTimeout(150);

  // ===== (1) a building: style, lit windows that glow, the style / lit controls
  await reset("#1a1630");
  let g = await place("building", 960, 950, 500);
  ok(g && g.gen.asset === "building" && (await kids(g.id)).some((n) => n.name.endsWith("walls")), "(1) Place: a building stands where it was dragged");
  await S((id) => window.__t2.useApp.getState().select([id]), g.id); await p.waitForTimeout(80);
  await p.click('.bld-style [data-v="tower"]'); await setRange('[data-gen="lit"]', 1); await p.waitForTimeout(120); await idle();
  let ks = await kids(g.id);
  const litW = ks.find((n) => n.name.endsWith("lit windows"));
  ok(litW && litW.glow && !ks.some((n) => n.name.endsWith("· windows")), "(1) Towers with Lit windows 1: every window lit, with a glow");
  const box = ks.find((n) => n.name.endsWith("walls")), cx = box.t.x;
  const grid = []; for (let y = 520; y <= 930; y += 12) for (let x = cx - 60; x <= cx + 60; x += 12) grid.push([x, y]);
  const bright = (await probe(grid)).filter((q) => q[0] > 200 && q[1] > 150 && q[2] < 160).length;
  await setRange('[data-gen="lit"]', 0); await p.waitForTimeout(120); await idle();
  const darkN = (await probe(grid)).filter((q) => q[0] > 200 && q[1] > 150 && q[2] < 160).length;
  ok(bright > 10 && darkN < bright / 4, `(1) lit windows show as warm light on screen (${bright} warm pixels lit, ${darkN} with Lit windows 0)`);
  await p.click('.bld-style [data-v="house"]'); await p.waitForTimeout(120);
  ks = await kids(g.id);
  ok(["roof", "door", "chimney"].every((x) => ks.some((n) => n.name.endsWith("· " + x))), "(1) Style Houses: roof, door, chimney");
  await p.click(".gen-reroll"); await p.waitForTimeout(100);
  ok(JSON.stringify((await kids(g.id)).map((n) => n.geom)) !== JSON.stringify(ks.map((n) => n.geom)), "(1) Reroll: a different house");

  // ===== (2) area of buildings: several styles and wall colours; skyline layers
  await reset("#cfe0f0"); await unsel(); await pickAsset("building"); await p.keyboard.press("f");
  await setRange(".lib-density", 3); await drag([[60, 700], [1860, 960]], 10); await setRange(".lib-density", 1); await idle();
  g = await lastGen(); ks = await kids(g.id);
  const walls = ks.filter((n) => n.name.endsWith("· walls")), cols = new Set(walls.map((n) => JSON.stringify(n.fill)));
  ok(walls.length >= 6 && cols.size >= 3, `(2) area fill: ${walls.length} buildings with ${cols.size} different wall colours`);
  await unsel(); await pickAsset("skyline"); await p.keyboard.press("f"); await drag([[0, 300], [1920, 700]], 6); await idle();
  g = await lastGen();
  ok(g.gen.asset === "skyline" && (await kids(g.id)).length >= 2, "(2) a skyline band (layers) from Area fill");

  // ===== (3) lamp: the light cone and pool brighten the ground; bench + tent
  await reset("#141a30");
  const ground = [[1045, 975], [955, 975]];      // beside the pole, inside the light pool
  const before = await probe(ground);
  g = await place("lamp", 1000, 990, 260);
  const after = await probe(ground);
  ok(lum(after[0]) > lum(before[0]) + 15, `(3) a street lamp lights the ground under it (${Math.round(lum(before[0]))} -> ${Math.round(lum(after[0]))})`);
  ok((await kids(g.id)).some((n) => n.name.endsWith("lamp glass") && n.glow), "(3) the lamp glass glows");
  await S((id) => window.__t2.useApp.getState().select([id]), g.id); await p.waitForTimeout(60);
  await setRange('[data-gen="cone"]', 0); await p.waitForTimeout(120); await idle();
  const offL = lum((await probe(ground))[0]), gnow = await node(g.id);
  ok(offL < lum(after[0]) - 10, `(3) Light cone 0 turns the light off the ground (${Math.round(offL)}; cone ${gnow.gen.opts?.cone}; parts ${(await kids(g.id)).map((n) => n.name.split(" · ")[1] + ":" + n.opacity.toFixed(2)).join(",")})`);
  g = await place("bench", 600, 990); ok((await kids(g.id)).some((n) => n.name.endsWith("seat slats")), "(3) a bench");
  g = await place("tent", 1400, 990); ok((await kids(g.id)).some((n) => n.name.endsWith("door") && n.glow), "(3) a tent with a lit door");

  // ===== (4) fence along a drawn path: panels end to end (no gaps), following a slope
  await reset("#cfe0b0"); await unsel(); await pickAsset("fence"); await p.keyboard.press("m");
  await p.click('.path-mode [data-v="on"]');
  await drag([[200, 900], [900, 900], [1700, 800]], 10); await idle();
  g = await lastGen(); ks = await kids(g.id);
  const panels = ks.filter((n) => n.name.endsWith("iron fence")).sort((a, c) => a.t.x - c.t.x), step = g.gen.size * 1.2;
  const gaps = panels.slice(1).filter((n, i) => Math.hypot(n.t.x - panels[i].t.x, n.t.y - panels[i].t.y) > step * 1.02).length;
  ok(panels.length >= 12 && gaps === 0, `(4) ${panels.length} fence panels along the path with no gaps`);
  ok(panels.some((n) => Math.abs(n.t.rot) > 3), "(4) on the slope the panels turn to follow the path");

  // ===== (5) quick scenes City / Town / Park
  for (const [q, th, assets] of [["city", "dusk", ["skyline", "building", "lamp"]], ["town", "day", ["building", "roundtree", "lamp"]], ["park", "night", ["fence", "lamp", "bench", "skyline"]]]) {
    await p.keyboard.press("Escape"); await p.selectOption(".quick-theme", th); await p.click(`[data-quick="${q}"]`); await idle();
    const have = await S(() => [...new Set(Object.values(window.__t2.useApp.getState().doc.scene.nodes).filter((n) => n.gen).map((n) => n.gen.asset))]);
    ok(assets.every((a) => have.includes(a)), `(5) Quick scene ${q} (${th}): ${assets.join(", ")}`);
  }
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
