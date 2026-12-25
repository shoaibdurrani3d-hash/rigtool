// Tooner 2 round 7 phase 7b: callouts (Shift+X: arrow drawn on toward an object, label follows it), map pins, corner badge pinned to the
// screen, plate, draw-on dashed route.   Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5p.cjs  (SHOTS=1: docs/shots/ui/callouts.png)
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
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(150); await S(() => window.__t2.idle()); return S((q) => window.__t2.probe(q), pts); };
  const sh = (id, x, y, geom, c, extra = {}) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: { type: "solid", color: c }, stroke: null, ...extra });
  const ns = [sh("Bg", 960, 540, { type: "rect", w: 1920, h: 1080 }, "#3a4a5a"), sh("Guard", 600, 760, { type: "rect", w: 120, h: 220, r: 30 }, "#a05040"),
    sh("Route", 0, 0, { type: "path", d: "M 1100 300 L 1400 300 L 1400 500" }, "#000000", { fill: null, stroke: { color: "#e8433a", width: 8, dash: 22 }, extra: { drawOn: { at: 0, dur: 20 } } })];
  await S((ns) => { const s = window.__t2.useApp.getState(), o = {}; for (const n of ns) o[n.id] = n; s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: o, root: ns.map((n) => n.id), lights: [], anim: { fps: 24, frames: 96, tracks: { Guard: { "t.x": [{ f: 0, v: 600, i: "linear", o: "linear" }, { f: 40, v: 1000, i: "linear", o: "linear" }] } } }, mods: undefined, sun: undefined } }); window.__t2.useApp.setState({ tool: "select" }); }, ns);
  await p.keyboard.press("Home"); await p.waitForTimeout(200);
  const w2c = (x, y) => S(([x, y]) => window.__t2.worldToClient(x, y), [x, y]);
  // (1) Shift+X: press on the guard, drag up-left, release -> a callout pointing at it
  await p.keyboard.press("Shift+X"); let [x0, y0] = await w2c(600, 740), [x1, y1] = await w2c(380, 420);
  await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await p.mouse.move(x1, y1, { steps: 4 }); await p.mouse.up();
  const gid = await S(() => window.__t2.useApp.getState().selection[0]);
  const co = await S((id) => window.__t2.useApp.getState().doc.scene.nodes[id]?.extra?.tm?.callout, gid);
  ok(co && co.target === "Guard" && co.follow && co.base, `(1) Shift+X press on an object + drag = a callout that points at it and follows it (${co && co.target})`);
  ok((await S((id) => window.__t2.useApp.getState().doc.scene.nodes[id].extra.tm.text, gid)) === "Guard", "(1) its text starts as the object's name");
  // (2) the arrow draws on: none before its delay, there after
  const grid = (dx) => { const g = []; for (let x = 420; x <= 600; x += 5) for (let y = 470; y <= 640; y += 5) g.push([x + dx, y]); return g; }, white = (q) => q.filter((c) => c[0] + c[1] + c[2] > 640).length;
  const mid = grid(0);
  await S(() => window.__t2.useApp.getState().setFrame(1)); const a1 = white(await probe(mid));
  await S(() => window.__t2.useApp.getState().setFrame(30)); await S(() => window.__t2.useApp.getState().setFrame(0)); await S(() => window.__t2.useApp.setState({ time: 0 }));
  // the label sits at the drag end; put the playhead after the draw-on but before the guard moves much: frame 20 (guard moved 200)
  await S(() => window.__t2.useApp.getState().setFrame(20)); const lab20 = await S((id) => window.__t2.useApp.getState().doc.scene.nodes[id].t, gid);
  ok(Math.abs(lab20.x - (380 + 200)) < 3, `(3) the label follows the guard's keys (frame 20: x ${lab20.x.toFixed(0)}, guard +200)`);
  const a20 = white(await probe(grid(200)));
  ok(a1 === 0 && a20 > 0, `(2) the arrow is drawn on over time (frame 1: ${a1}, frame 20: ${a20} white samples on its path)`);
  // (4) moving the label re-bases it
  await S((id) => { const s = window.__t2.useApp.getState(), sc = s.doc.scene, g = sc.nodes[id]; s.setScene({ ...sc, nodes: { ...sc.nodes, [id]: { ...g, t: { ...g.t, y: g.t.y - 50 } } } }, "move label"); }, gid);
  await S(() => window.__t2.useApp.getState().setFrame(40)); const lab40 = await S((id) => window.__t2.useApp.getState().doc.scene.nodes[id].t, gid);
  ok(Math.abs(lab40.x - 780) < 3 && Math.abs(lab40.y - (lab20.y - 50)) < 3, `(4) moved label keeps its new offset at other frames (${lab40.x.toFixed(0)}, ${lab40.y.toFixed(0)})`);
  // (5) map pin: click an empty spot
  await S(() => window.__t2.useApp.getState().setFrame(30)); [x0, y0] = await w2c(1500, 800); await p.keyboard.press("Shift+X"); await p.mouse.click(x0, y0);
  const pin = await S(() => { const s = window.__t2.useApp.getState(), id = s.selection[0]; return { c: s.doc.scene.nodes[id].extra.tm.callout, t: s.doc.scene.nodes[id].t, id }; });
  ok(pin.c && pin.c.target === null && pin.c.arrow.head === "pin" && pin.t.y < 800, "(5) a click on an empty spot = a map pin with its label above");
  await S(() => window.__t2.useApp.getState().setFrame(60)); const pinPx = await probe([[1500, 800 - 28]]); ok(pinPx[0][0] > 150 && pinPx[0][1] < 120, `(5) the pin is drawn above the spot (${pinPx[0].slice(0, 3)})`);
  // (6) corner badge: the Place tab puts it top-left, fixed to the screen, with a plate
  await p.click('.tm-tabs [data-v="place"]'); await p.click('.tm-plate [data-v="pill"]'); await p.click('[data-corner="-1,-1"]');
  const bd = await S((id) => { const s = window.__t2.useApp.getState().doc.scene, g = s.nodes[id]; return { depth: g.depth, x: g.t.x, y: g.t.y, plate: g.children.some((c) => s.nodes[c].extra.tmu.layer === "plate") }; }, pin.id);
  ok(bd.depth === 0 && bd.x < 400 && bd.y < 200 && bd.plate, `(6) a corner button pins it to the screen top-left with a plate (depth ${bd.depth}, ${bd.x.toFixed(0)}, ${bd.y.toFixed(0)})`);
  // (7) a dashed route draws on
  await S(() => window.__t2.useApp.getState().setFrame(5)); const r5 = await probe([[1150, 300], [1390, 300], [1400, 450]]);
  await S(() => window.__t2.useApp.getState().setFrame(30)); const r30 = await probe([[1150, 300], [1390, 300], [1400, 450]]);
  const red = (c) => c[0] > 170 && c[1] < 120; ok(red(r5[0]) && !red(r5[2]) && (red(r30[2]) || red(r30[1])), `(7) the dashed route draws itself on (frame 5: start only; frame 30: the end too)`);
  if (process.env.SHOTS) {
    await S(() => window.__t2.useApp.getState().select([])); await S(() => window.__t2.useApp.getState().setFrame(30)); await probe([[0, 0]]); await p.waitForTimeout(400); await p.screenshot({ path: "docs/shots/ui/callouts.png" });
  }
  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails ? `${fails} FAILED` : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
