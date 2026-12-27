// Tooner 2 round 7 phase 4: gradient / light FX layers on the canvas - a pin per layer (pick it even behind objects, drag to move),
// light handles (point radius), gradient handles (linear end = angle + length, radial = radius), linear / radial type, custom colour
// points on a gradient bar (click adds, drag moves, Alt+click removes) for FX gradients and object fills.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5l.cjs   (SHOTS=1 saves docs/shots/ui/fx-handles*.png)
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 })).newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const sh = (id, x, y, w, h, c, depth = 1, geom) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: geom ?? { type: "rect", w, h }, fill: { type: "solid", color: c }, stroke: null });
  const fxg = (id, kind, prm) => ({ id, kind: "group", name: kind, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: [id + "s"], extra: { fx: { kind, p: prm } } });
  const kid = (id, x, y) => ({ ...sh(id + "s", x, y, 10, 10, "#ffffff"), parent: id, locked: true, opacity: 0.01 });
  const nodes = [sh("Sky", 960, 540, 1920, 1080, "#26324f"), fxg("G1", "gradient", { angle: 90, r0: 0, r1: 100, c0: "#ffb070", a0: 0.9, c1: "#4a2a80", a1: 0, blend: "normal" }), kid("G1", 960, 540),
    sh("Hill", 960, 900, 1700, 500, "#2f5a3a", 1, { type: "ellipse", rx: 900, ry: 260 }), fxg("P1", "point", { x: 1300, y: 820, radius: 260, color: "#ffd27a", intensity: 0.9, falloff: 0.3 }), kid("P1", 1300, 820), sh("House", 700, 700, 220, 180, "#a05a40")];
  await S((ns) => { const s = window.__t2.useApp.getState(), o = {}; for (const n of ns) o[n.id] = n; s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: o, root: ["Sky", "G1", "Hill", "P1", "House"], anim: undefined, mods: undefined, lights: [] } }); s.select([]); window.__t2.useApp.setState({ tool: "select" }); }, nodes);
  await p.keyboard.press("Home"); await p.waitForTimeout(300);
  const fx = (id) => S((id) => window.__t2.useApp.getState().doc.scene.nodes[id].extra.fx.p, id);
  const at = (wx, wy) => S(([x, y]) => window.__t2.worldToClient(x, y), [wx, wy]);
  const dragW = async (a, bb) => { const [x0, y0] = await at(a[0], a[1]), [x1, y1] = await at(bb[0], bb[1]); await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 5 }); await p.mouse.move(x1, y1, { steps: 5 }); await p.mouse.up(); };
  // (1) the light layer's pin sits on the hill (the hill is in front): clicking it selects the light layer, not the hill
  let [cx, cy] = await at(1300, 820); await p.mouse.click(cx, cy);
  ok(JSON.stringify(await S(() => window.__t2.useApp.getState().selection)) === '["P1"]', "(1) clicking the pin picks the light layer even though the hill covers it");
  ok(await p.locator('.fx-editor[data-fx="point"]').isVisible(), "(1) its settings show in Properties");
  // (2) drag the pin = move the light; (3) the radius handle
  await dragW([1300, 820], [1450, 760]); let q = await fx("P1"); ok(Math.abs(q.x - 1450) < 3 && Math.abs(q.y - 760) < 3, `(2) dragging the pin moves the light (${q.x}, ${q.y})`);
  await dragW([1450 + 260, 760], [1450 + 400, 760]); q = await fx("P1"); ok(Math.abs(q.radius - 400) < 3, `(3) dragging the radius handle sets its range (${q.radius})`);
  const shapeR = await S(() => { const s = window.__t2.useApp.getState().doc.scene; return s.nodes[s.nodes.P1.children[0]].geom.rx; }); ok(Math.abs(shapeR - 400) < 3, "(3) the light's shape is rebuilt");
  await p.keyboard.press("Control+z"); q = await fx("P1"); ok(Math.abs(q.radius - 260) < 1, "(3) one undo per handle drag");
  await p.keyboard.press("Control+y"); 
  // (4) gradient layer: pick its pin (frame centre), drag the end handle (bottom) to set angle + length, then radial + radius
  await dragW([960, 540], [960, 500]); ok(JSON.stringify(await S(() => window.__t2.useApp.getState().selection)) === '["G1"]', "(4) the gradient layer is picked by its pin and moved");
  q = await fx("G1"); ok(Math.abs(q.cy - 500) < 3, `(4) its centre moved (${q.cx}, ${q.cy})`);
  await dragW([960, 500 + 540], [960 + 300, 500 + 300]); q = await fx("G1"); ok(Math.abs(q.angle - 45) < 2 && Math.abs(q.len - 424) < 4, `(4) the end handle sets angle and length (${q.angle}°, ${q.len})`);
  await p.selectOption(".fx-mode", "radial"); q = await fx("G1"); ok(q.mode === "radial", "(4) Type: radial");
  await dragW([960 + q.len, 500], [960 + 350, 500]); q = await fx("G1"); ok(Math.abs(q.len - 350) < 3, `(4) radial: the square sets the radius (${q.len})`);
  // (5) custom colour points: click the bar to add, Alt+click removes
  const bar = await p.locator(".fx-editor .gbar").boundingBox(); await p.mouse.click(bar.x + bar.width * 0.5, bar.y + 4);
  q = await fx("G1"); let st = JSON.parse(q.stops || "[]"); ok(st.length === 3 && Math.abs(st[1].at - 0.5) < 0.03, `(5) clicking the bar adds a colour point (${st.length} points)`);
  await p.fill(".fx-editor .gstop-color", "#30e0c0"); q = await fx("G1"); st = JSON.parse(q.stops); ok(st.some((s) => s.color.startsWith("#30e0c0")), "(5) the new point's colour can be set");
  ok(!(await p.locator('.fx-editor label.prop:has(> span:text-is("Start colour"))').count()), "(5) custom points replace the start / end colour fields");
  if (process.env.SHOTS) { await S(() => window.__t2.idle()); await p.waitForTimeout(400); await p.screenshot({ path: "docs/shots/ui/fx-handles.png" }); }
  const g2 = await p.locator(".fx-editor .gstop").nth(1).boundingBox(); await p.keyboard.down("Alt"); await p.mouse.click(g2.x + g2.width / 2, g2.y + g2.height / 2); await p.keyboard.up("Alt");
  st = JSON.parse((await fx("G1")).stops); ok(st.length === 2, `(5) Alt+click removes a point (${st.length})`);
  // (6) object fills get the same bar
  await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.setScene({ ...sc, nodes: { ...sc.nodes, House: { ...sc.nodes.House, fill: { type: "linear", x0: -110, y0: 0, x1: 110, y1: 0, stops: [{ at: 0, color: "#ff0000" }, { at: 1, color: "#0000ff" }] } } } }, "grad"); s.select(["House"]); });
  const bar2 = await p.locator(".stops .gbar").boundingBox(); await p.mouse.click(bar2.x + bar2.width * 0.25, bar2.y + 4);
  const hs = await S(() => window.__t2.useApp.getState().doc.scene.nodes.House.fill.stops); ok(hs.length === 3 && Math.abs(hs[1].at - 0.25) < 0.03, `(6) object gradients: clicking the bar adds a stop (${hs.length})`);
  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails ? `${fails} FAILED` : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
