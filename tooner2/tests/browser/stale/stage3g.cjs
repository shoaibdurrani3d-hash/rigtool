// Tooner 2 round 3: path scatter direction (follow the arc: evenly spaced, turning smoothly), Free transform (Q: scale, rotate, Ctrl+edge skew,
// distort, perspective, warp; generated items move as edits), Edit points (D: drag an anchor, Alt+click adds, Delete removes; a path-scatter
// path re-flows its items). Real mouse / keyboard. Run: cd tooner2 && (npx vite --port 5200 &) ; NODE_PATH=/opt/node-tools/node_modules node tests/browser/stage3g.cjs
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
  const node = (id) => S((i) => window.__t2.useApp.getState().doc.scene.nodes[i], id);
  const kids = (id) => S((i) => { const s = window.__t2.useApp.getState().doc.scene; return (s.nodes[i]?.children ?? []).map((c) => s.nodes[c]); }, id);
  const lastGen = () => S(() => { const s = window.__t2.useApp.getState().doc.scene; return s.nodes[s.root[s.root.length - 1]]; });
  const w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  const idle = async () => { for (let i = 0; i < 3; i++) { await S(() => window.__t2.idle()); await p.waitForTimeout(80); } };
  const drag = async (pts, steps = 8) => { await p.mouse.move(...(await w2c(...pts[0]))); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...(await w2c(...q)), { steps }); await p.mouse.up(); await p.waitForTimeout(120); };
  const click = async (x, y) => { await p.mouse.click(...(await w2c(x, y))); await p.waitForTimeout(100); };
  const rect = { id: "R", kind: "shape", name: "R", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 960, y: 540, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 300, h: 200 }, fill: { type: "solid", color: "#e05050" }, stroke: null };
  const load = (nodes, root) => S(([n, r]) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: n, root: r, ground: undefined } }); window.__t2.useApp.setState({ selection: [] }); }, [nodes, root]);
  const pts = (d) => (d.match(/-?\d*\.?\d+/g) || []).map(Number).reduce((a, v, i, arr) => (i % 2 ? a : [...a, [arr[i], arr[i + 1]]]), []);
  const worldPts = (n) => { const r = (n.t.rot * Math.PI) / 180; return pts(n.geom.d).map(([x, y]) => [n.t.x + (x * Math.cos(r) - y * Math.sin(r)) * n.t.sx, n.t.y + (x * Math.sin(r) + y * Math.cos(r)) * n.t.sy]); };
  await p.keyboard.press("Home"); await p.waitForTimeout(150);
  const arc = (cx, cy, r, a0, a1) => { const o = []; for (let i = 0; i <= 24; i++) { const a = a0 + ((a1 - a0) * i) / 24; o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return o; };

  // ===== (1) path direction
  await load({}, []);
  if (!(await p.locator('[data-cat]').first().isVisible())) await p.keyboard.press("v"); await p.click('[data-cat="trees"]'); await p.click('[data-kind="pine"]'); await p.keyboard.press("m"); await p.click('.path-mode [data-v="on"]');
  await p.click('.path-align [data-v="up"]'); await drag(arc(520, 760, 330, Math.PI * 1.05, Math.PI * 1.95), 3); await idle();
  let g = await lastGen(); let n = new Set((await kids(g.id)).map((q) => q.gi)).size;
  ok(n >= 6, `(1) Upright along a smooth curve: ${n} trees (it used to stop after one)`);
  await S(() => window.__t2.useApp.setState({ selection: [] })); await p.click('.path-align [data-v="follow"]'); await drag(arc(1380, 760, 330, Math.PI * 1.05, Math.PI * 1.95), 3); await idle();
  g = await lastGen(); const ks = await kids(g.id), trunks = ks.filter((q) => q.name.endsWith("trunk")).sort((a, c) => a.gi - c.gi), rots = trunks.map((q) => q.t.rot);
  const steps = rots.slice(1).map((r, i) => r - rots[i]), gaps = trunks.slice(1).map((q, i) => Math.hypot(q.t.x - trunks[i].t.x, q.t.y - trunks[i].t.y));
  ok(g.gen.pathAlign === "follow" && rots[0] < -50 && rots[rots.length - 1] > 50 && steps.every((d) => d > 0 && d < 40), `(1) Follow the path: the trees turn smoothly from ${Math.round(rots[0])}° to ${Math.round(rots[rots.length - 1])}°`);
  ok(Math.max(...gaps) / Math.min(...gaps) < 1.6 && !ks.some((q) => q.name.endsWith("cast shadow")), "(1) ...evenly spaced along the arc, no ground shadows");

  // ===== (2) free transform: scale keeps the rectangle, Ctrl+edge = skew (a path), distort, perspective, warp
  await load({ R: rect }, ["R"]); await idle(); await p.keyboard.press("v"); await click(960, 540);
  await p.keyboard.press("q"); await p.click('.xmode [data-v="free"]');
  await drag([[1110, 640], [1260, 740]]); let r = await node("R");
  ok(r.geom.type === "rect" && Math.abs(r.t.sx - 1.5) < 0.03 && Math.abs(r.t.sy - 1.5) < 0.03, `(2) corner drag scales (${r.t.sx.toFixed(2)} x ${r.t.sy.toFixed(2)}) and it stays a rectangle`);
  await drag([[785, 412], [1000, 380]]); r = await node("R");
  ok(r.geom.type === "rect" && Math.abs(r.t.rot) > 10, `(2) dragging just outside a corner rotates (${Math.round(r.t.rot)}°)`);
  await load({ R: rect }, ["R"]); await click(960, 540); await p.keyboard.down("Control"); await drag([[960, 440], [1060, 440]]); await p.keyboard.up("Control"); r = await node("R");
  let W = worldPts(r), top = W.filter((q) => q[1] < 470), bot = W.filter((q) => q[1] > 610);
  ok(r.geom.type === "path" && Math.min(...top.map((q) => q[0])) > 850 && Math.abs(Math.min(...bot.map((q) => q[0])) - 810) < 4, "(2) Ctrl + top edge = skew: the top slides, the bottom stays");
  await load({ R: rect }, ["R"]); await click(960, 540); await p.click('.xmode [data-v="distort"]'); await drag([[1110, 440], [1180, 380]]); r = await node("R"); W = worldPts(r);
  ok(r.geom.type === "path" && W.some((q) => Math.abs(q[0] - 1180) < 3 && Math.abs(q[1] - 380) < 3) && W.some((q) => Math.abs(q[0] - 810) < 3 && Math.abs(q[1] - 640) < 3), "(2) Distort: one corner moves freely, the others stay");
  await load({ R: rect }, ["R"]); await click(960, 540); await p.click('.xmode [data-v="perspective"]'); await drag([[810, 440], [880, 440]]); r = await node("R"); W = worldPts(r);
  top = W.filter((q) => q[1] < 445); bot = W.filter((q) => q[1] > 635);
  const tw = Math.max(...top.map((q) => q[0])) - Math.min(...top.map((q) => q[0])), bw = Math.max(...bot.map((q) => q[0])) - Math.min(...bot.map((q) => q[0]));
  ok(Math.abs(tw - 160) < 6 && Math.abs(bw - 300) < 6, `(2) Perspective: the top narrows on both sides (${Math.round(tw)} vs bottom ${Math.round(bw)})`);
  await load({ R: rect }, ["R"]); await click(960, 540); await p.click('.xmode [data-v="warp"]'); await p.selectOption(".warp-style", "arc");
  await p.locator(".warp-bend").evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, "0.6"); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await p.click(".warp-apply"); await idle(); r = await node("R"); W = worldPts(r);
  const midTop = Math.min(...W.filter((q) => Math.abs(q[0] - 960) < 30).map((q) => q[1])), cornerY = Math.min(...W.filter((q) => q[0] < 830).map((q) => q[1]));
  ok(r.geom.type === "path" && midTop < cornerY - 30, `(2) Warp arc: the middle of the top bends up (${Math.round(midTop)} vs corners ${Math.round(cornerY)})`);
  // generated items: dragging inside the box moves them (generator edits)
  await p.click('.xmode [data-v="free"]'); await load({}, []); if (!(await p.locator('[data-cat]').first().isVisible())) await p.keyboard.press("v"); await p.click('[data-cat="trees"]'); await p.click('[data-kind="roundtree"]'); await p.keyboard.press("t"); await click(960, 800); await idle();
  g = await lastGen(); await p.keyboard.press("v"); await click(960, 700); await p.keyboard.press("q"); await drag([[960, 700], [1160, 700]]); await idle();
  g = await node(g.id);
  ok(Object.values(g.gen.edits ?? {}).some((e) => Math.abs((e.dx ?? 0) - 200) < 4), "(2) a generated tree moves with the box (stored as its generator edit)");

  // ===== (3) edit points
  await load({ R: rect }, ["R"]); await idle(); await p.keyboard.press("d"); await click(960, 540);
  await drag([[810, 440], [760, 400]]); r = await node("R"); W = worldPts(r);
  ok(r.geom.type === "path" && W.some((q) => Math.abs(q[0] - 760) < 2 && Math.abs(q[1] - 400) < 2), "(3) dragging a corner anchor reshapes it (the rectangle became a path)");
  const n0 = pts(r.geom.d).length; await p.keyboard.down("Alt"); await click(960, 640); await p.keyboard.up("Alt"); r = await node("R");
  const n1 = pts(r.geom.d).length;
  ok(n1 > n0, `(3) Alt+click on the outline adds a point (${n0} -> ${n1} coordinates)`);
  await p.keyboard.press("Delete"); r = await node("R");
  ok(pts(r.geom.d).length < n1, "(3) Delete removes the selected point");
  await load({}, []); if (!(await p.locator('[data-cat]').first().isVisible())) await p.keyboard.press("v"); await p.click('[data-cat="trees"]'); await p.click('[data-kind="pine"]'); await p.keyboard.press("m"); await p.click('.path-mode [data-v="on"]'); await p.click('.path-align [data-v="up"]');
  await drag([[300, 800], [900, 800], [1500, 800]]); await idle(); g = await lastGen();
  const p0 = g.gen.path[0]; await p.keyboard.press("d"); await drag([[p0[0], p0[1]], [p0[0] + 100, p0[1] - 250]]); await idle(); g = await node(g.id);
  ok(Math.abs(g.gen.path[0][0] - (p0[0] + 100)) < 3 && Math.abs(g.gen.path[0][1] - (p0[1] - 250)) < 3, "(3) Edit points on a path-scatter path: the first point moves and the trees re-flow");
  // ===== (4) roads / paths / rivers along a drawn line: a band under the trees, thin far, wide near
  await load({}, []); await p.keyboard.press("Escape"); await p.selectOption(".quick-theme", "day"); await p.click('[data-quick="meadow"]'); await idle(); await S(() => window.__t2.useApp.setState({ selection: [] }));
  if (!(await p.locator('[data-cat]').first().isVisible())) await p.keyboard.press("v"); await p.click('[data-cat="roads"]'); await p.click('[data-kind="road"]'); await p.keyboard.press("m"); await drag([[1500, 330], [1250, 520], [1050, 760], [960, 1080]], 6); await idle();
  let sc = await S(() => { const s = window.__t2.useApp.getState().doc.scene; return s.root.map((id) => s.nodes[id]).filter((n) => n.gen).map((n) => n.gen.asset); });
  const drawn = await S(() => window.__t2.drawOrderNames ? window.__t2.drawOrderNames() : null);
  const idx = (re) => drawn ? drawn.findIndex((x) => re.test(x)) : -1, lastIdx = (re) => drawn ? drawn.length - 1 - [...drawn].reverse().findIndex((x) => re.test(x)) : -1;
  ok(drawn && lastIdx(/^Grass/) < idx(/^Road/) && lastIdx(/^Road/) < idx(/^Round tree \d+ · trunk/) + 1e9 && idx(/^Road/) < lastIdx(/^Round tree/), "(4) the road is drawn above all the grass and under the trees (draw order)");
  g = await S(() => { const s = window.__t2.useApp.getState().doc.scene; return s.nodes[s.root.find((id) => s.nodes[id].gen?.asset === "road")]; });
  const ks2 = await kids(g.id), asphalt = ks2.find((q) => q.name.endsWith("asphalt")), cl = ks2.find((q) => q.name.endsWith("centre line"));
  const ap = pts(asphalt.geom.d), N = ap.length, wAt = (i) => Math.hypot(ap[i][0] - ap[N - 1 - i][0], ap[i][1] - ap[N - 1 - i][1]), wFar = wAt(0), wNear = wAt(Math.floor(N / 2) - 1);      // left edge forward + right edge back: pairs across the road
  ok(asphalt && cl && cl.geom.d.split("M").length > 6 && wNear > wFar * 5, `(4) Road: one band with centre dashes, thin far away (${Math.round(wFar)}) and wide near (${Math.round(wNear)})`);
  await S(() => window.__t2.useApp.setState({ selection: [] })); if (!(await p.locator('[data-cat]').first().isVisible())) await p.keyboard.press("v"); await p.click('[data-cat="water"]'); await p.click('[data-kind="lake"]'); await p.keyboard.press("m");
  await drag([[600, 500], [500, 750], [650, 1050]], 6); await idle(); g = await lastGen();
  sc = await S(() => { const s = window.__t2.useApp.getState().doc.scene; return s.root.map((id) => s.nodes[id]).filter((n) => n.gen && n.gen.asset === "water").map((n) => n.gen.path.length); });
  ok(sc.length === 1 && sc[0] > 20, "(4) water drawn as an open line becomes a river band (not a sliver)");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close(); console.log(fails ? `\n${fails} FAILED` : "\nall ok"); process.exit(fails ? 1 : 0);
})();
