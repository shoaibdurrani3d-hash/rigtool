// Turntable test grid: square, face, pine, round tree, house, apartment, tent, bench -> 8 views each, one screenshot per object.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/tools/turntable-grid.cjs <out dir>
const { chromium } = require("playwright");
const OUT = process.argv[2];
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
  await p.goto("http://localhost:5200/"); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady);
  const S = (f, a) => p.evaluate(f, a); const w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  const shape = (id, geom, x, y, color, name) => ({ id, kind: "shape", name: name || id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: { type: "solid", color }, stroke: null });
  const load = (nodes) => S((n) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: n, root: Object.keys(n), ground: undefined } }); window.__t2.useApp.setState({ selection: [] }); }, nodes);
  const cases = [
    ["square", { Q: shape("Q", { type: "rect", w: 160, h: 160 }, 150, 250, "#d08040") }],
    ["face", { H: shape("H", { type: "ellipse", rx: 80, ry: 100 }, 150, 250, "#f0c8a0", "head"), E1: shape("E1", { type: "ellipse", rx: 10, ry: 14 }, 120, 230, "#222", "eye L"), E2: shape("E2", { type: "ellipse", rx: 10, ry: 14 }, 180, 230, "#222", "eye R"), M: shape("M", { type: "rect", w: 60, h: 10 }, 150, 300, "#a03030", "mouth") }],
    ["pine", "trees:pine"], ["roundtree", "trees:roundtree"], ["houses", "buildings:houses"], ["apartments", "buildings:apartments"], ["tent", "props:tent"], ["bench", "props:bench"],
  ];
  for (const [name, c] of cases) {
    await load({}); await p.keyboard.press("Home"); await p.waitForTimeout(100);
    if (typeof c === "string") { const [cat, kind] = c.split(":"); await p.click(`[data-cat="${cat}"]`); await p.click(`[data-kind="${kind}"]`); await p.keyboard.press("t"); await p.mouse.click(...(await w2c(150, 380))); await p.waitForTimeout(250); await p.keyboard.press("v"); await p.mouse.click(...(await w2c(150, 330))); }
    else { await load(c); await S(() => { const s = window.__t2.useApp.getState(); s.select(s.doc.scene.root); }); }
    await p.keyboard.press("q"); await p.waitForTimeout(80);
    await p.locator(".turn-set [data-v=around]").click(); await p.locator(".turn-make").click(); await p.waitForTimeout(250);
    await S(() => window.__t2.useApp.setState({ selection: [] })); await p.keyboard.press("v");
    await p.waitForTimeout(250); await S(() => window.__t2.idle()); await p.waitForTimeout(200);
    const msg = await S(() => window.__t2.useApp.getState().message); console.log(name, "|", msg);
    const vp = await p.locator(".t2-viewport").boundingBox();
    await p.screenshot({ path: `${OUT}/grid-${name}.png`, clip: vp });
  }
  await b.close();
})();
