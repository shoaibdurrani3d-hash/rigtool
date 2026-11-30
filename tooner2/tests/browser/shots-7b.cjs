// Screenshot for round 7 phase 7b (callouts, map pins, route draw-on, corner badge, date tag, perspective sign) made through the UI.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/shots-7b.cjs  -> docs/shots/ui/callouts.png
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 })).newPage();
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), w2c = (x, y) => S(([x, y]) => window.__t2.worldToClient(x, y), [x, y]);
  const sh = (id, x, y, geom, c, extra = {}) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: { type: "solid", color: c }, stroke: null, ...extra });
  const ns = [sh("Night", 960, 540, { type: "rect", w: 1920, h: 1080 }, "#1e2433"), sh("Map", 520, 560, { type: "rect", w: 880, h: 640, r: 18 }, "#d9c79f", { stroke: { color: "#6a4a2a", width: 8 } }),
    sh("Sea", 300, 700, { type: "ellipse", rx: 260, ry: 170 }, "#8fb6c4"), sh("Land", 640, 470, { type: "ellipse", rx: 230, ry: 150 }, "#b9c38c"),
    sh("Route", 0, 0, { type: "path", d: "M 330 330 C 420 420 560 330 640 470 C 700 580 520 640 380 690" }, "#000000", { fill: null, stroke: { color: "#c0281e", width: 7, dash: 20 }, extra: { drawOn: { at: 0, dur: 30 } } }),
    sh("Sentinel", 1420, 820, { type: "rect", w: 150, h: 300, r: 50 }, "#4a5a70"), sh("Helmet", 1420, 640, { type: "ellipse", rx: 70, ry: 62 }, "#7c8ca0"),
    sh("Truck", 1340, 380, { type: "rect", w: 560, h: 200, r: 24 }, "#7a3a8a")];
  await S((ns) => { const s = window.__t2.useApp.getState(), o = {}; for (const n of ns) o[n.id] = n; s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: o, root: ns.map((n) => n.id), lights: [], anim: { fps: 24, frames: 120, tracks: {} }, mods: undefined, sun: undefined } }); window.__t2.useApp.setState({ tool: "select" }); }, ns);
  await p.keyboard.press("Home"); await p.waitForTimeout(300);
  const text = async (t) => { await p.click('.tm-tabs [data-v="text"]'); await p.fill(".tm-text", t); };
  // two map pins
  for (const [x, y, t] of [[380, 690, "Docks"], [330, 330, "Old town"]]) { await S(() => document.activeElement && document.activeElement.blur()); await p.keyboard.press("Shift+X"); const [cx, cy] = await w2c(x, y); await p.mouse.click(cx, cy); await text(t); }
  // a callout on the sentinel
  await S(() => document.activeElement && document.activeElement.blur()); await p.keyboard.press("Shift+X"); let [x0, y0] = await w2c(1420, 640), [x1, y1] = await w2c(1180, 560); await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move(x1, y1, { steps: 6 }); await p.mouse.up(); await text("Night sentinels");
  // a painted sign on the truck, a corner badge, a date tag
  await S(() => document.activeElement && document.activeElement.blur()); await p.keyboard.press("Alt+t"); [x0, y0] = await w2c(1330, 380); await p.mouse.click(x0, y0); await p.click('.tm-tabs [data-v="text"]'); await p.click('.tm-tabs [data-v="text"]'); await p.click('[data-look="sign"]', { modifiers: ["Shift"] }); await p.click('.tm-tabs [data-v="style"]'); await p.fill(".tm-size", "120");
  await S(() => document.activeElement && document.activeElement.blur()); await p.keyboard.press("Alt+t"); [x0, y0] = await w2c(960, 100); await p.mouse.click(x0, y0); await p.click('.tm-tabs [data-v="text"]'); await p.click('.tm-tabs [data-v="text"]'); await p.click('[data-look="badge"]', { modifiers: ["Shift"] }); await text("Chapter II · 1986"); await p.click('.tm-tabs [data-v="place"]'); await p.click('[data-corner="1,-1"]');
  await S(() => document.activeElement && document.activeElement.blur()); await p.keyboard.press("Alt+t"); [x0, y0] = await w2c(200, 100); await p.mouse.click(x0, y0); await p.click('.tm-tabs [data-v="text"]'); await p.click('.tm-tabs [data-v="text"]'); await p.click('[data-look="datetag"]', { modifiers: ["Shift"] }); await p.click('.tm-tabs [data-v="place"]'); await p.click('[data-corner="-1,-1"]');
  await S(() => { window.__t2.useApp.getState().select([]); window.__t2.useApp.setState({ tool: "select" }); window.__t2.useApp.getState().setFrame(90); });
  await S(() => window.__t2.idle()); await p.waitForTimeout(600); await S(() => window.__t2.idle());
  await p.screenshot({ path: "docs/shots/ui/callouts.png" });
  await b.close();
})();
