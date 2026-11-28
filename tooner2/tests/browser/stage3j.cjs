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

  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
