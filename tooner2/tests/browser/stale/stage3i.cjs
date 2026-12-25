// Tooner 2 round 6: F5 / Ctrl+R do not reload, UI text not selectable, Pen adds / deletes points on the selected shape, Add / Delete anchor
// tools, a generated tree becomes editable with the pen. Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage3i.cjs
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
  const w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  const click = async (x, y) => { await p.mouse.click(...(await w2c(x, y))); await p.waitForTimeout(120); };
  const load = (nodes, root) => S(([n, r]) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: n, root: r, ground: undefined } }); window.__t2.useApp.setState({ selection: [] }); }, [nodes, root]);
  const count = () => S(() => window.__t2.anchorsOf("R").length);
  await p.keyboard.press("Home"); await p.waitForTimeout(150);

  // (1) no reload, no text selection
  const boot = await S(() => window.__t2.boot);
  await p.keyboard.press("F5"); await p.keyboard.press("Control+r"); await p.waitForTimeout(600);
  ok((await S(() => window.__t2 && window.__t2.boot)) === boot, "(1) F5 and Ctrl+R do not reload the app");
  if (await p.$(".bs-win")) await p.keyboard.press("F5");      // BR1: F5 = Brush Settings (as in Photoshop): closed again
  ok((await S(() => getComputedStyle(document.querySelector(".t2-app")).userSelect)) === "none", "(1) the UI text is not selectable");

  // (2) pen on the selected shape: outline click adds, anchor click deletes
  const rect = { id: "R", kind: "shape", name: "R", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 960, y: 540, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 300, h: 200 }, fill: { type: "solid", color: "#e05050" }, stroke: null };
  await load({ R: rect }, ["R"]); await p.keyboard.press("v"); await click(960, 540);
  await p.keyboard.press("p"); await click(960, 440); let r = await node("R");
  ok(r.geom.type === "path" && (await count()) === 5 && (await S(() => window.__t2.useApp.getState().doc.scene.root.length)) === 1, `(2) Pen: a click on the outline adds a point (${(await count())} points), no new path`);
  await click(810, 640); r = await node("R");
  ok((await count()) === 4, `(2) Pen: a click on an anchor deletes it (${(await count())} points)`);
  await p.keyboard.press("Shift+="); ok((await S(() => window.__t2.useApp.getState().tool)) === "addpt", "(3) Shift+= = Add anchor point tool");
  await click(1110, 540); r = await node("R"); ok((await count()) === 5, "(3) Add anchor point: click on the outline");
  await p.keyboard.press("Shift+-"); ok((await S(() => window.__t2.useApp.getState().tool)) === "delpt", "(3) Shift+- = Delete anchor point tool");
  await click(1110, 540); r = await node("R"); ok((await count()) === 4, "(3) Delete anchor point: click on an anchor");

  // (4) a generated tree: Edit with the pen = it becomes plain shapes in its own group
  await load({}, []);
  if (!(await p.locator('[data-cat]').first().isVisible())) await p.keyboard.press("v"); await p.click('[data-cat="trees"]'); await p.click('[data-kind="pine"]'); await p.keyboard.press("t"); await click(960, 700); await p.waitForTimeout(300);
  await p.keyboard.press("v"); await click(960, 600);
  const part = await S(() => { const s = window.__t2.useApp.getState(); return s.doc.scene.nodes[s.selection[0]]; });
  await S((id) => window.__t2.useApp.setState({ selection: [id] }), part.id);
  await p.keyboard.press("p");
  ok(part.gi !== undefined, "(4) a part of a generated pine is selected");
  const anchor = await S((id) => window.__t2.anchorsOf(id)[0], part.id);
  await click(anchor[0], anchor[1]);
  const after = await S(() => { const s = window.__t2.useApp.getState(), n = s.doc.scene.nodes[s.selection[0]]; return { n, parent: n && s.doc.scene.nodes[n.parent] }; });
  ok(after.n && after.n.gi === undefined && after.parent && !after.parent.gen, `(4) Pen on the tree: it became plain shapes in its own group ("${after.parent && after.parent.name}")`);
  // (5) files: tabs, copy in one file + paste in another, close asks to save
  await load({ R: rect }, ["R"]); await p.keyboard.press("v"); await click(960, 540); await p.keyboard.press("Control+c");
  await p.click(".file-new"); await p.waitForTimeout(150);
  let st = await S(() => { const s = window.__t2.useApp.getState(); return { tabs: s.tabs.length, active: s.active, n: s.doc.scene.root.length }; });
  ok(st.tabs === 2 && st.active === 1 && st.n === 0, `(5) New opens an empty file in a new tab (${st.tabs} tabs)`);
  await p.keyboard.press("Control+v"); await p.waitForTimeout(100);
  st = await S(() => { const s = window.__t2.useApp.getState(); return { n: s.doc.scene.root.length, dirty: s.dirty, w: s.doc.scene.nodes[s.doc.scene.root[0]]?.geom?.w }; });
  ok(st.n === 1 && st.w === 300 && st.dirty, "(5) the rectangle copied in file 1 pastes into file 2");
  await p.click('.t2-tab[data-tab="0"]'); await p.waitForTimeout(100);
  ok((await S(() => window.__t2.useApp.getState().doc.scene.nodes.R?.name)) === "R", "(5) clicking tab 1 shows file 1 again");
  await p.click('.t2-tab[data-tab="1"] .x'); await p.waitForTimeout(150);
  ok(await p.isVisible('.t2-dialog.ask'), "(5) closing an unsaved file asks: Save / Don't save / Cancel");
  await p.click('[data-ask="Cancel"]'); await p.waitForTimeout(100);
  ok((await S(() => window.__t2.useApp.getState().tabs.length)) === 2, "(5) Cancel keeps it open");
  await p.click('.t2-tab[data-tab="1"] .x'); await p.waitForTimeout(150); await p.click(`[data-ask="Don't save"]`); await p.waitForTimeout(100);
  st = await S(() => { const s = window.__t2.useApp.getState(); return { tabs: s.tabs.length, r: !!s.doc.scene.nodes.R }; });
  ok(st.tabs === 1 && st.r, "(5) Don't save closes it; file 1 stays");
  await S(() => { window.__t2NoPicker = true; window.__t2.useApp.setState({ dirty: true }); });
  await p.click(".save"); await p.waitForTimeout(300);
  ok((await S(() => window.__t2.useApp.getState().dirty)) === false, "(5) Save clears the unsaved mark");

  // (6) Liquify: push drags the outline along
  await load({ R: rect }, ["R"]); await p.keyboard.press("v"); await click(960, 540);
  await p.keyboard.press("Shift+Q"); ok((await S(() => window.__t2.useApp.getState().tool)) === "liquify", "(6) Shift+Q = Liquify");
  await p.click('.liq-mode [data-v="push"]');
  await p.mouse.move(...(await w2c(1100, 540))); await p.mouse.down(); for (let i = 1; i <= 8; i++) await p.mouse.move(...(await w2c(1100 + i * 15, 540))); await p.mouse.up(); await p.waitForTimeout(150);
  const xs = await S(() => window.__t2.anchorsOf("R").map((q) => q[0]));
  ok((await node("R")).geom.type === "path" && Math.max(...xs) > 1150 && Math.min(...xs) > 805, `(6) Push: the right edge is dragged out to x = ${Math.round(Math.max(...xs))}, the left edge stays`);
  ok((await S(() => window.__t2.useApp.getState().history.past.length)) > 0, "(6) one undo step");

  // (7) Brush: presets (hard .. soft), a stroke = one shape, my own preset
  await load({}, []); await p.keyboard.press("Shift+B"); ok((await S(() => window.__t2.useApp.getState().tool)) === "paintbrush", "(7) Shift+B = Brush");
  await p.click('.t2-modepanel .bl-item[data-brush="Soft round"]');
  const strokeOf = async () => { await p.mouse.move(...(await w2c(700, 500))); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(...(await w2c(700 + i * 30, 500 + Math.sin(i / 2) * 40))); await p.mouse.up(); await p.waitForTimeout(120); return S(() => { const s = window.__t2.useApp.getState(); return s.doc.scene.nodes[s.doc.scene.root[s.doc.scene.root.length - 1]]; }); };
  let st1 = await strokeOf();
  ok(st1 && st1.name === "Brush stroke" && st1.stroke && st1.stroke.brush && st1.stroke.brush.r.hardness < 0.5 && Math.abs(st1.opacity - 0.85) < 0.01, `(7) Soft round: one brush stroke with a soft tip (BR1: hardness ${st1 && st1.stroke && st1.stroke.brush && st1.stroke.brush.r.hardness}, opacity ${st1 && st1.opacity})`);
  await p.click('.t2-modepanel .bl-item[data-brush="Hard round"]'); st1 = await strokeOf();
  ok(st1 && st1.stroke.brush.r.hardness === 1 && st1.opacity === 1, "(7) Hard round: a crisp tip");
  await p.click('.t2-modepanel .bl-item[data-brush="Calligraphy"]'); await p.click(".bl-new"); await p.fill(".bl-newname", "My nib"); await p.keyboard.press("Enter"); await p.waitForTimeout(100);
  ok(await p.isVisible('.t2-modepanel .bl-item[data-brush="My nib"]'), "(7) a custom brush preset is saved and listed (BR2b: ＋ New brush, User Created)");

  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
