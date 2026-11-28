// Tooner 2 Stage 3 part 4b: 3/4 ground plane (Ground tool H: click / drag sets the horizon, items shrink toward it wherever they are placed,
// the panel turns it off) and scene templates (Campsite 3/4, volcano lake, neon city...). Run: cd tooner2 && (npx vite --port 5200 &) ; NODE_PATH=/opt/node-tools/node_modules node tests/browser/stage3f.cjs
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };

(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const sc = () => S(() => { const s = window.__t2.useApp.getState().doc.scene; return { ground: s.ground, root: s.root, lights: s.lights ?? [] }; });
  const kids = (id) => S((i) => { const s = window.__t2.useApp.getState().doc.scene; return (s.nodes[i]?.children ?? []).map((c) => s.nodes[c]); }, id);
  const w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  const idle = async () => { for (let i = 0; i < 3; i++) { await S(() => window.__t2.idle()); await p.waitForTimeout(80); } };
  const click = async (x, y) => { await p.mouse.click(...(await w2c(x, y))); await p.waitForTimeout(100); };
  const drag = async (pts, steps = 8) => { await p.mouse.move(...(await w2c(...pts[0]))); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...(await w2c(...q)), { steps }); await p.mouse.up(); await p.waitForTimeout(100); };
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [], ground: undefined } }); });
  await p.keyboard.press("Home"); await p.waitForTimeout(150);

  // ===== (1) Ground tool: a click turns the 3/4 ground on with the horizon there; the grid shows
  await p.keyboard.press("h"); await click(960, 420); await idle();
  let s = await sc();
  ok(s.ground && s.ground.on && Math.abs(s.ground.horizon - 420) < 4, `(1) Ground tool click: 3/4 ground on, horizon at ${s.ground && s.ground.horizon}`);
  const ov = await S(() => { const out = []; for (let x = 200; x < 1700; x += 37) out.push(window.__t2.probeOverlay(x, 420)); return out; });
  ok(ov.filter((q) => q[3] > 0).length > 10, `(1) the horizon line + ground grid are drawn on the overlay (${ov.filter((q) => q[3] > 0).length} samples)`);

  // ===== (2) place tents near and far: the far one is smaller (no manual sizing)
  if (!(await p.locator('[data-cat]').first().isVisible())) await p.keyboard.press("v"); await p.click('[data-cat="props"]'); await p.click('[data-kind="tent"]'); await p.keyboard.press("t");
  await click(700, 1000); await idle();
  await S(() => window.__t2.useApp.setState({ selection: [] }));
  await click(1200, 560); await idle();
  s = await sc();
  const gens = (await Promise.all(s.root.map((id) => kids(id)))).map((ks) => ks.filter((n) => n.name.startsWith("Tent")).map((n) => ({ y: n.t.y, s: Math.abs(n.t.sx) }))).filter((l) => l.length);
  const all = gens.flat(), near = all.filter((q) => q.y > 900), far = all.filter((q) => q.y < 650);
  ok(near.length && far.length && far[0].s < near[0].s * 0.45, `(2) the far tent is smaller than the near one (${far[0] && far[0].s.toFixed(2)} vs ${near[0] && near[0].s.toFixed(2)})`);

  // ===== (3) drag the horizon higher: the far tent grows (it is now further below the horizon)
  const farS0 = far[0].s;
  await p.keyboard.press("h"); await drag([[960, 420], [960, 250]]); await idle();
  s = await sc();
  const all2 = (await Promise.all(s.root.map((id) => kids(id)))).flat().filter((n) => n.name.startsWith("Tent")).map((n) => ({ y: n.t.y, s: Math.abs(n.t.sx) })), far2 = all2.filter((q) => q.y < 650);
  ok(Math.abs(s.ground.horizon - 250) < 4 && far2[0].s > farS0 * 1.3, `(3) dragging the horizon up to ${s.ground.horizon}: the far tent grows (${farS0.toFixed(2)} -> ${far2[0].s.toFixed(2)})`);

  // ===== (4) the panel turns it off: both tents back to the same size
  await p.locator(".ground-on").uncheck(); await idle();
  s = await sc();
  const all3 = (await Promise.all(s.root.map((id) => kids(id)))).flat().filter((n) => n.name.startsWith("Tent")).map((n) => ({ y: n.t.y, s: Math.abs(n.t.sx) })), n3 = all3.find((q) => q.y > 900), f3 = all3.find((q) => q.y < 650);
  ok(!s.ground.on && Math.abs(n3.s - f3.s) / n3.s < 0.35, `(4) ground off: the tents are the same size again (${f3.s.toFixed(2)} / ${n3.s.toFixed(2)})`);

  // ===== (5) templates
  await p.keyboard.press("v");
  await p.click('[data-template="campsite"]'); await idle();
  s = await sc();
  const assets = await S(() => [...new Set(Object.values(window.__t2.useApp.getState().doc.scene.nodes).filter((n) => n.gen).map((n) => n.gen.asset))]);
  const used = await S(() => window.__t2.renderer().lightsUsed);
  ok(s.ground && s.ground.on && ["tent", "fire", "grass", "pine", "water", "bench"].every((a) => assets.includes(a)), "(5) Campsite template: 3/4 ground on, tents, fire, grass, pines, pond, benches");
  ok(used.filter((q) => q.auto).length >= 3, `(5) the campfire and torches light the campsite (${used.filter((q) => q.auto).length} auto lights)`);
  for (const [t, want] of [["lake-volcano", (a, L) => a.includes("water") && a.includes("mountains")], ["neon-city", (a, L) => a.includes("building") && L.some((l) => l.name === "Street glow")], ["sunrise-valley", (a) => a.includes("water")]]) {
    await p.click(`[data-template="${t}"]`); await idle();
    const a = await S(() => [...new Set(Object.values(window.__t2.useApp.getState().doc.scene.nodes).filter((n) => n.gen).map((n) => n.gen.asset))]);
    ok(want(a, (await sc()).lights), `(5) template ${t}`);
  }
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
