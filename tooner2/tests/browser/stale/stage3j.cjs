// Tooner 2 fix round (round 7): group / ungroup, shape brushes, Turntable views, water details along the path, path smoothing / pen mode,
// snapping. Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage3j.cjs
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
  const st = () => S(() => { const s = window.__t2.useApp.getState(); return { root: s.doc.scene.root, nodes: s.doc.scene.nodes, sel: s.selection, tool: s.tool }; });
  const w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  const click = async (x, y, mod) => { if (mod) await p.keyboard.down(mod); await p.mouse.click(...(await w2c(x, y))); if (mod) await p.keyboard.up(mod); await p.waitForTimeout(120); };
  const drag = async (pts, steps = 6) => { await p.mouse.move(...(await w2c(...pts[0]))); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...(await w2c(...q)), { steps }); await p.mouse.up(); await p.waitForTimeout(150); };
  const load = (nodes, root) => S(([n, r]) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: n, root: r, ground: undefined } }); window.__t2.useApp.setState({ selection: [] }); }, [nodes, root]);
  const rect = (id, x, y, w = 200, h = 140, color = "#e05050") => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w, h }, fill: { type: "solid", color }, stroke: null });
  await p.keyboard.press("Home"); await p.waitForTimeout(150);

  // (1) group / ungroup
  await load({ A: rect("A", 600, 400), B: rect("B", 1000, 400), C: rect("C", 800, 800) }, ["A", "B", "C"]);
  await p.keyboard.press("v"); await click(600, 400); await click(1000, 400, "Shift");
  await p.keyboard.press("Control+g"); let s = await st();
  const gid = s.root.find((id) => s.nodes[id].kind === "group");
  ok(gid && s.nodes[gid].children.join() === "A,B" && s.root.length === 2 && s.sel[0] === gid, "(1) Ctrl+G groups the two shapes (the group is selected)");
  await drag([[600, 400], [700, 450]]); s = await st();
  ok(Math.abs(s.nodes[gid].t.x - 100) < 0.5 && s.nodes.A.t.x === 600, "(1) dragging the group moves both");
  await p.keyboard.press("Control+Shift+g"); s = await st();
  ok(!s.nodes[gid] && s.root.join() === "A,B,C" && Math.abs(s.nodes.A.t.x - 700) < 0.5 && Math.abs(s.nodes.B.t.y - 450) < 0.5, "(1) Ctrl+Shift+G ungroups; the shapes stay where they were moved");
  await p.click(".ol-group"); s = await st(); ok(s.root.length === 2, "(1) the Group button in the Scene list works too");

  // (2) path scatter: Pen mode (sharp corners), Smooth, Use selected path
  const lastGen = () => S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; return Object.values(sc.nodes).filter((n) => n.kind === "group" && n.gen).pop(); });
  const maxTurn = (P) => { let m = 0; for (let i = 1; i < P.length - 1; i++) { const a = Math.atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0]), b = Math.atan2(P[i + 1][1] - P[i][1], P[i + 1][0] - P[i][0]); let d = Math.abs(b - a); if (d > Math.PI) d = 2 * Math.PI - d; m = Math.max(m, d); } return (m * 180) / Math.PI; };
  await load({}, []); if (!(await p.locator('[data-cat]').first().isVisible())) await p.keyboard.press("v"); await p.click('[data-cat="roads"]'); await p.click('[data-kind="road"]'); await p.keyboard.press("m"); await p.click('.path-input [data-v="pen"]');
  await click(300, 800); await click(900, 800); await click(900, 300); await p.keyboard.press("Enter"); await p.waitForTimeout(200);
  let g = await lastGen();
  ok(g && g.gen.asset === "road" && g.gen.path.some((q) => Math.abs(q[0] - 900) < 2 && Math.abs(q[1] - 800) < 2) && maxTurn(g.gen.path) > 80, `(2) Pen mode: a road with a sharp 90° corner (${g && Math.round(maxTurn(g.gen.path))}°)`);
  await load({}, []); await p.click('.path-input [data-v="draw"]'); if (!(await p.locator('[data-cat]').first().isVisible())) await p.keyboard.press("v"); await p.click('[data-cat="trees"]'); await p.click('[data-kind="pine"]'); await p.keyboard.press("m");
  const zig = []; for (let i = 0; i <= 12; i++) zig.push([300 + i * 80, 600 + (i % 2 ? -60 : 60)]);
  const setSmooth = (v) => p.locator(".path-smooth").evaluate((el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(v)); el.dispatchEvent(new Event("input", { bubbles: true })); }, v);
  await setSmooth(0); await drag(zig, 3); const t0 = maxTurn((await lastGen()).gen.path);
  await setSmooth(1); await drag(zig.map(([x, y]) => [x, y + 300]), 3); const t1 = maxTurn((await lastGen()).gen.path);
  ok(t1 < t0 * 0.6, `(2) Smooth rounds the drawn path (sharpest turn ${Math.round(t0)}° -> ${Math.round(t1)}°)`);
  await load({ C: { ...rect("C", 900, 550, 600, 300), geom: { type: "ellipse", rx: 300, ry: 150 } } }, ["C"]); await p.keyboard.press("v"); await click(900, 550); await p.keyboard.press("m");
  await p.click(".path-from-sel"); await p.waitForTimeout(200); s = await st(); g = await lastGen();
  ok(g && !s.nodes.C && g.gen.path.length > 12 && Math.max(...g.gen.path.map((q) => q[0])) > 1190, "(2) Use selected path: the ellipse became the path of the trees (the shape is replaced)");

  // (3) shape brushes: make from the selection, draw with them
  const leaf = { ...rect("L", 400, 300, 60, 24, "#3a9a40"), geom: { type: "ellipse", rx: 30, ry: 12 } };
  const stroke = async (y) => { const pts = []; for (let i = 0; i <= 10; i++) pts.push([500 + i * 70, y + Math.sin(i / 2) * 60]); await drag(pts, 3); return S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene, g = sc.nodes[s.selection[0]]; return g ? { name: g.name, kind: g.kind, n: (g.children || []).length, xs: (g.children || []).map((c) => sc.nodes[c].geom.d) } : null; }); };
  for (const [kind, y] of [["scatter", 250], ["art", 500], ["pattern", 750]]) {
    await load({ L: leaf }, ["L"]); await p.keyboard.press("v"); await click(400, 300);
    await p.keyboard.press("Shift+B"); await p.click(`.brush-mk-kind [data-v="${kind}"]`); await p.fill(".brush-mk-name", "Leaf " + kind); await p.click(".brush-make-btn"); await p.waitForTimeout(100);
    const r = await stroke(y);
    const okN = kind === "art" ? r && r.n === 1 : r && r.n >= 5;
    ok(r && r.kind === "group" && okN && (await p.isVisible(`.t2-modepanel .bl-item[data-brush="Leaf ${kind}"]`)), `(3) ${kind} brush from a leaf shape: "${r && r.name}" with ${r && r.n} shape(s), preset listed`);
  }
  await p.click('.t2-modepanel .bl-item[data-brush="Hard round"]'); const hr = await stroke(900);
  ok(hr && hr.kind === "shape", "(3) back to a paint preset: a normal brush stroke again");

  // (4) snapping: the pen jumps to another shape's corner, onto its edge, to an alignment guide; Ctrl+; turns it off
  await load({ A: rect("A", 700, 500, 300, 200) }, ["A"]); await p.keyboard.press("v"); await S(() => window.__t2.useApp.setState({ selection: [] }));
  const zoom = await S(() => window.__t2.useApp.getState().view.zoom), off = 4 / zoom;      // 4 screen pixels away
  await p.keyboard.press("p"); await click(850 + off, 400 + off); await click(1200, 401 + off * 0.5); await click(851 + off * 0.7, 520); await p.keyboard.press("Enter"); await p.waitForTimeout(150);
  s = await st(); const pathId = s.root.find((id) => id !== "A"); const W = await S((id) => window.__t2.anchorsOf(id), pathId);
  ok(W.length === 3 && Math.abs(W[0][0] - 850) < 0.01 && Math.abs(W[0][1] - 400) < 0.01, `(4) pen click near the corner lands exactly on it (${W[0] && W[0].map((v) => v.toFixed(1))})`);
  ok(Math.abs(W[1][1] - 400) < 0.01, `(4) smart guide: a click level with the corner snaps to its height (y ${W[1] && W[1][1].toFixed(2)})`);
  ok(Math.abs(W[2][0] - 850) < 0.01 && Math.abs(W[2][1] - 520) < 3, `(4) edge: a click next to the right side lands on it (x ${W[2] && W[2][0].toFixed(2)})`);
  await p.keyboard.press("Control+;"); ok(!(await p.locator(".snap-toggle.on").count()), "(4) Ctrl+; turns snapping off");
  await load({ A: rect("A", 700, 500, 300, 200) }, ["A"]); await p.keyboard.press("p"); await click(850 + off, 400 + off); await click(1200, 900); await p.keyboard.press("Enter"); await p.waitForTimeout(150);
  s = await st(); const W2 = await S((id) => window.__t2.anchorsOf(id), s.root.find((id) => id !== "A"));
  ok(Math.abs(W2[0][0] - 850) > 0.5, "(4) ...and the pen goes exactly where you click again");
  await p.keyboard.press("Control+;");

  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
