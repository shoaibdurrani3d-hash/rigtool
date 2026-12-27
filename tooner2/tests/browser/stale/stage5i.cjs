// Tooner 2 round 7 phase 1: Illustrator-like editing - with a group / imported SVG selected the Pen adds a point on the outline under the
// cursor (a child shape), removes a point, Alt+click converts corner <-> smooth; double-click an object = edit its points, Esc = Select;
// Warp Detail gives smooth curves (no corners).
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5i.cjs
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
  const node = (id) => S((id) => window.__t2.useApp.getState().doc.scene.nodes[id], id);
  const nAnchors = (id) => S((id) => window.__t2.anchorsOf(id).length, id);
  // an "imported SVG": a group with two shapes
  const kid = (id, x, c) => ({ id, kind: "shape", name: id, parent: "G", visible: true, locked: false, opacity: 1, depth: 1, t: { x, y: 500, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: "M -100 -100 L 100 -100 L 100 100 L -100 100 Z" }, fill: { type: "solid", color: c }, stroke: null });
  const G = { id: "G", kind: "group", name: "Imported SVG", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: ["A", "B"] };
  await S(([g, a, c]) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { G: g, A: a, B: c }, root: ["G"], anim: undefined, mods: undefined, sun: undefined } }); }, [G, kid("A", 600, "#e03030"), kid("B", 1200, "#3070e0")]);
  await p.keyboard.press("Home");
  // select the group with a click, then the Pen
  await p.mouse.click(...(await w2c(1200, 500))); ok((await S(() => window.__t2.useApp.getState().selection)).join() === "G", "(1) a click selects the whole group (like an imported SVG)");
  await p.keyboard.press("p"); ok((await S(() => window.__t2.useApp.getState().tool)) === "pen", "(1) P = Pen");
  const before = await nAnchors("B");
  await p.mouse.move(...(await w2c(1200, 400))); await p.mouse.click(...(await w2c(1200, 400)));      // the middle of B's top edge
  ok((await nAnchors("B")) === before + 1, `(1) Pen click on the outline of a shape INSIDE the selected group adds a point (${before} -> ${await nAnchors("B")})`);
  const shapes = await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).filter((n) => n.kind === "shape").length);
  ok(shapes === 2, "(1) ...and does not start a new path");
  await p.mouse.click(...(await w2c(1300, 600)));      // B's bottom-right corner
  ok((await nAnchors("B")) === before, "(1) Pen click on a point removes it");
  await p.keyboard.down("Alt"); await p.mouse.click(...(await w2c(1100, 600))); await p.keyboard.up("Alt");      // bottom-left corner -> smooth
  let gm = (await node("B")).geom; const sm = gm.type === "bezier" ? gm.nodes.some((q) => Math.hypot(q.ix, q.iy) > 5) : /C/.test(gm.d || "");
  ok(sm, "(1) Alt+click with the Pen turns a corner into a smooth point");
  await p.keyboard.down("Alt"); await p.mouse.click(...(await w2c(1100, 600))); await p.keyboard.up("Alt");
  gm = (await node("B")).geom; ok(gm.type === "bezier" ? gm.nodes.every((q) => !q.ix && !q.iy) : !/C/.test(gm.d), "(1) ...and again back to a corner");
  // (2) double-click edits points
  await p.keyboard.press("Escape"); await p.keyboard.press("v");
  await p.mouse.dblclick(...(await w2c(600, 500)));
  const st = await S(() => ({ sel: window.__t2.useApp.getState().selection, tool: window.__t2.useApp.getState().tool }));
  ok(st.sel.join() === "A" && st.tool === "direct", `(2) double-click a shape inside the group = edit its points (${st.sel} / ${st.tool})`);
  await p.mouse.move(...(await w2c(700, 600))); await p.mouse.down(); await p.mouse.move(...(await w2c(760, 660)), { steps: 5 }); await p.mouse.up();
  const pts = await S(() => window.__t2.anchorsOf("A")); ok(pts.some((q) => Math.abs(q[0] - 760) < 3 && Math.abs(q[1] - 660) < 3), "(2) ...and dragging a point moves it");
  await p.keyboard.press("Escape"); await p.keyboard.press("Escape");
  ok((await S(() => window.__t2.useApp.getState().tool)) === "select", "(2) Esc goes back to Select");
  // (3) warp detail: smooth result
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { R: { id: "R", kind: "shape", name: "R", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 960, y: 500, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 600, h: 200 }, fill: { type: "solid", color: "#e0c030" }, stroke: null } }, root: ["R"] } }); window.__t2.useApp.setState({ selection: ["R"] }); });
  await p.keyboard.press("q"); await p.click('.xmode [data-v="warp"]'); await p.waitForSelector(".warp-detail");
  ok(await p.locator(".warp-detail").isVisible(), "(3) the Warp settings have a Detail slider");
  await p.locator(".warp-detail").evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, "4"); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await p.click(".warp-apply");
  const g = (await node("R")).geom;
  const curveSegs = (g.d.match(/C/g) || []).length, lineSegs = (g.d.match(/L/g) || []).length;
  ok(curveSegs >= 12 && lineSegs === 0, `(3) the warped rectangle is made of smooth curves, no straight corners (${curveSegs} curves, ${lineSegs} lines)`);
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
