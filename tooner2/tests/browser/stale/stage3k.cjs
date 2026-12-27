// Tooner 2 UI rebuild: tool rail with flyouts, only the active tool's panel, Properties tabs (Object hides when nothing is selected,
// Generator tab for generators, Scene always), help toggle, Depth view (cards by depth / stack order; drag = change depth / order).
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage3k.cjs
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
  const load = (nodes, root) => S(([n, r]) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: n, root: r, ground: undefined } }); window.__t2.useApp.setState({ selection: [] }); }, [nodes, root]);
  const rect = (id, x, y, depth = 1) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 300, h: 200 }, fill: { type: "solid", color: "#e05050" }, stroke: null });
  const tool = () => S(() => window.__t2.useApp.getState().tool);
  await p.keyboard.press("Home");

  // (1) rail + flyout
  ok(await p.locator(".rail-btn").count() >= 8 && !(await p.isVisible('.t2-tools button[data-tool="area"]')), "(1) the toolbar is a rail of feature icons (child tools hidden; K4: Draw · Paint · Deform are one button each)");
  await p.click('.rail-btn[data-rail="Generate"]', { button: "right" }); await p.waitForTimeout(100);
  ok(await p.isVisible('.t2-fly button[data-tool="area"]'), "(1) right-click a feature icon: its tools in a flyout");
  await p.click('.t2-fly button[data-tool="area"]'); ok((await tool()) === "area" && !(await p.isVisible(".t2-fly")), "(1) picking one makes it the tool, the flyout closes");
  await p.keyboard.press("v"); await p.click('.rail-btn[data-rail="Generate"]'); ok((await tool()) === "area", "(1) a click on the icon = its last-used tool");
  await p.keyboard.press("Shift+Q");
  // (2) the left panel shows only the tool's panel
  const secs = async () => p.locator(".t2-modepanel [data-sec]").evaluateAll((els) => els.map((e) => e.getAttribute("data-sec")));
  ok((await secs()).join() === "liquify", `(2) Liquify: only its panel on the left (${(await secs()).join()})`);
  await p.keyboard.press("v"); ok((await secs()).join() === "library,quick", "(2) Select: the library + quick scenes");
  await p.keyboard.press("Shift+B"); ok((await secs()).includes("brushset") && !(await secs()).includes("library"), "(2) Brush: the colour + brush panels only");
  // (3) Properties tabs
  await p.keyboard.press("v"); await load({ A: rect("A", 700, 500) }, ["A"]);
  ok(!(await p.locator('[data-ptab="object"]').count()) && (await p.getAttribute(".t2-props", "data-tab")) === "scene", "(3) nothing selected: only the Scene tab");
  await p.mouse.click(...(await w2c(700, 500))); await p.waitForTimeout(100);
  ok((await p.getAttribute(".t2-props", "data-tab")) === "object" && await p.isVisible('.t2-inspector[data-context="shape"]'), "(3) a shape selected: the Object tab with its settings");
  await p.keyboard.press("Escape"); await p.waitForTimeout(100);
  ok(!(await p.locator('[data-ptab="object"]').count()), "(3) deselect: the object settings hide");
  if (!(await p.locator('[data-cat]').first().isVisible())) await p.keyboard.press("v"); await p.click('[data-cat="trees"]'); await p.click('[data-kind="pine"]'); await p.keyboard.press("t"); await p.mouse.click(...(await w2c(1300, 700))); await p.waitForTimeout(200);
  await p.keyboard.press("v"); await p.mouse.click(...(await w2c(1300, 640))); await p.waitForTimeout(150);
  ok((await p.getAttribute(".t2-props", "data-tab")) === "generator" && await p.isVisible('[data-gen="size"]'), "(3) a generated tree: its Generator tab opens first");
  // (4) help toggle
  ok(!(await p.locator(".t2-leftpanel p.dim").first().isVisible().catch(() => false)), "(4) help texts hidden by default");
  await p.click(".help-toggle"); await p.keyboard.press("Escape"); ok(await p.locator(".t2-leftpanel p.dim").first().isVisible(), "(4) ? shows them");
  await p.click(".help-toggle");
  // (5) depth view
  await load({ A: rect("A", 500, 500, 0.3), B: rect("B", 1300, 500, 1) }, ["A", "B"]);
  await p.click(".depth-toggle"); await p.waitForTimeout(300);
  ok(await p.isVisible(".t2-depth canvas"), "(5) Depth view opens under the canvas");
  const box = await p.locator(".t2-depth-body").boundingBox();
  // find card B's centre through the layout used by the view
  const pos = await S(([W, H]) => { const s = window.__t2.useApp.getState(); return window.__t2.depthLayout(s.doc.scene, "depth", W, H).map((c) => ({ id: c.id, x: c.x, y: c.y })); }, [box.width, box.height]);
  const cb = pos.find((q) => q.id === "B"), ca = pos.find((q) => q.id === "A");
  ok(cb.x > ca.x, "(5) the nearer layer (depth 1) stands right of the far one (0.3)");
  await p.mouse.click(box.x + cb.x, box.y + cb.y); await p.waitForTimeout(100);
  ok((await S(() => window.__t2.useApp.getState().selection)).join() === "B", "(5) clicking a card selects that layer");
  await p.mouse.move(box.x + cb.x, box.y + cb.y); await p.mouse.down(); await p.mouse.move(box.x + cb.x - 150, box.y + cb.y, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(100);
  const dB = await S(() => window.__t2.useApp.getState().doc.scene.nodes.B.depth);
  ok(dB < 0.95, `(5) dragging its card left makes it farther (depth ${dB})`);
  await p.click('.depth-mode [data-v="stack"]'); await p.waitForTimeout(200);
  const pos2 = await S(([W, H]) => { const s = window.__t2.useApp.getState(); return window.__t2.depthLayout(s.doc.scene, "stack", W, H).map((c) => ({ id: c.id, x: c.x, y: c.y })); }, [box.width, box.height]);
  const sb = pos2.find((q) => q.id === "B"), sa = pos2.find((q) => q.id === "A");
  await p.mouse.move(box.x + sb.x, box.y + sb.y); await p.mouse.down(); await p.mouse.move(box.x + sa.x - 20, box.y + sb.y, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(100);
  ok((await S(() => window.__t2.useApp.getState().doc.scene.root)).join() === "B,A", "(5) Stack order: dragging B's card behind A moves it back in the stack");
  await p.keyboard.press("Control+Shift+d"); ok(!(await p.isVisible(".t2-depth")), "(5) Ctrl+Shift+D closes it");

  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
