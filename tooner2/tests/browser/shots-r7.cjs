// Screenshots for round 7 (phases 1-2): Edit points on a shape inside a group (double-click), timeline with light + FX layer rows.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/shots-r7.cjs   -> docs/shots/ui/r7-*.png
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 })).newPage();
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const sh = (id, x, y, geom, c, parent = null) => ({ id, kind: "shape", name: id, parent, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: { type: "solid", color: c }, stroke: null });
  // (1) a group (like an imported SVG): double-click one shape inside it -> Edit points
  const g = { id: "G", kind: "group", name: "Imported SVG", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: ["Body", "Hat"] };
  const ns = [sh("Bg", 960, 540, { type: "rect", w: 1920, h: 1080 }, "#22304a"), g, sh("Body", 960, 640, { type: "polygon", sides: 6, radius: 220 }, "#e0a030", "G"), sh("Hat", 960, 360, { type: "polygon", sides: 5, radius: 120, star: 0.5 }, "#e05050", "G")];
  await S((ns) => { const s = window.__t2.useApp.getState(), o = {}; for (const n of ns) o[n.id] = n; s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: o, root: ["Bg", "G"], anim: undefined, mods: undefined, lights: [] } }); }, ns);
  await p.keyboard.press("Home"); await p.waitForTimeout(300);
  let [x, y] = await S(() => window.__t2.worldToClient(960, 640)); await p.mouse.dblclick(x, y); await p.waitForTimeout(200);
  [x, y] = await S(() => window.__t2.worldToClient(960 + 190.5, 530)); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 70, y - 40, { steps: 5 }); await p.mouse.up();
  await S(() => window.__t2.idle()); await p.waitForTimeout(300); await p.screenshot({ path: "docs/shots/ui/r7-edit-points.png" });
  // (2) timeline: a light and an FX layer with keyed settings
  const L = { id: "L1", type: "point", name: "Street lamp", on: true, x: 1300, y: 500, angle: 0, color: "#ffcc88", intensity: 0.8, radius: 500, spread: 30, rim: 0, halo: 0.3, link: "all", ids: [] };
  const fx = { id: "FX1", kind: "group", name: "🪟 Portal light", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: ["FXS"], extra: { fx: { kind: "portal", p: { x: 500, y: 300, w: 200, h: 240, angle: 60, length: 800, spread: 1.6, color: "#fff1c8", intensity: 0.7 } } } };
  const fxs = { ...sh("FXS", 500, 300, { type: "rect", w: 10, h: 10 }, "#ffffff"), parent: "FX1", locked: true, opacity: 0.01 };
  const k = (a, b2) => [{ f: 0, v: a, i: "ease", o: "ease" }, { f: 36, v: b2, i: "ease", o: "ease" }, { f: 72, v: a, i: "ease", o: "ease" }];
  await S(([L, fx, fxs, k1, k2, k3]) => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.loadDoc({ ...s.doc, scene: { ...sc, nodes: { ...sc.nodes, FX1: fx, FXS: fxs }, root: [...sc.root, "FX1"], lights: [L], anim: { fps: 24, frames: 96, tracks: { "light:L1": { intensity: k1, color: [{ f: 0, v: "#ffcc88", i: "linear", o: "linear" }, { f: 72, v: "#88ccff", i: "linear", o: "linear" }] }, "fx:FX1": { "p.angle": k2 }, Body: { "t.y": k3 } } } } }); window.__t2.useApp.setState({ timeline: true }); }, [L, fx, fxs, k(0.3, 1.4), k(40, 80), k(640, 520)]);
  await p.waitForSelector(".t2-timeline"); await p.click('[data-layer="light:L1"] .tw'); await p.click('[data-layer="fx:FX1"] .tw');
  await S(() => window.__t2.useApp.getState().setFrame(36)); await S(() => window.__t2.idle()); await p.waitForTimeout(400);
  await p.screenshot({ path: "docs/shots/ui/r7-timeline-lights.png" });
  await b.close();
})();
