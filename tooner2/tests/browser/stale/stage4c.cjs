// Tooner 2 animation A3: modifier stack - add from the Modifiers tab with the selection as its affect list, the object moves on screen
// (pixel probe), on / off, affect list editing, keyable settings (auto-key), timeline row, Wind modifier, saved with the file.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage4c.cjs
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
  const mods = () => S(() => window.__t2.useApp.getState().doc.scene.mods ?? []);
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(80); await S(() => window.__t2.idle()); return S((q) => window.__t2.probe(q), pts); };
  const red = (px) => px[0] > 180 && px[1] < 120;
  const rect = (id, x, y, c) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 120, h: 120 }, fill: { type: "solid", color: c }, stroke: null });
  await S(([a, bb]) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { A: a, B: bb }, root: ["A", "B"], anim: undefined, mods: undefined } }); }, [rect("A", 500, 500, "#e03030"), rect("B", 1200, 500, "#30a0e0")]);
  await p.keyboard.press("Home"); await p.keyboard.press("v"); await p.mouse.click(...(await w2c(500, 500))); await p.waitForTimeout(100);
  await p.click('[data-ptab="mods"]'); ok(await p.isVisible(".t2-mods"), "(1) the 🧩 Modifiers tab");
  await p.selectOption(".mod-add", "wave"); let M = await mods();
  ok(M.length === 1 && M[0].type === "wave" && M[0].targets.join() === "A", "(1) adding a Wave: its affect list = the selected object");
  const card = '[data-modtype="wave"]';
  await p.locator(`${card} [data-mp="prop"]`).selectOption("x");
  const setRange = (sel, v) => p.locator(sel).evaluate((el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(v)); el.dispatchEvent(new Event("input", { bubbles: true })); }, v);
  await setRange(`${card} [data-mp="amp"]`, 200); await setRange(`${card} [data-mp="freq"]`, 1);
  await S(() => window.__t2.useApp.setState({ time: 0.25, selection: [] }));      // a quarter wave: +200 px to the right
  let px = await probe([[500, 500], [700, 500]]);
  ok(!red(px[0]) && red(px[1]), `(2) on screen the red square has moved 200 px right at t = 0.25 s`);
  await p.click('[data-ptab="mods"]').catch(() => {});
  await p.locator(`${card} .mod-on`).uncheck(); px = await probe([[500, 500], [700, 500]]);
  ok(red(px[0]) && !red(px[1]), "(2) switched off: back in place");
  await p.locator(`${card} .mod-on`).check();
  await p.mouse.click(...(await w2c(1200, 500))); await p.click('[data-ptab="mods"]'); await p.click(`${card} .mod-addsel`); M = await mods();
  ok(M[0].targets.join() === "A,B", "(3) + Add selected puts B in the list too");
  await p.click(`${card} .mod-setsel`); M = await mods(); ok(M[0].targets.join() === "B", "(3) Set to selected: only B");
  await p.click(`${card} .chip button`); M = await mods(); ok(M[0].targets.length === 0, "(3) × removes it from the list");
  // keyable settings
  await p.keyboard.press("Shift+T"); await S(() => window.__t2.useApp.getState().setFrame(0));
  await p.click(`${card} [data-keybtn="p.amp"]`); await S(() => window.__t2.useApp.getState().setFrame(40)); await setRange(`${card} [data-mp="amp"]`, 20);
  const tr = await S(() => window.__t2.useApp.getState().doc.scene.anim.tracks["mod:" + window.__t2.useApp.getState().doc.scene.mods[0].id]["p.amp"]);
  ok(tr.map((k) => k.f + ":" + k.v).join() === "0:200,40:20", `(4) a modifier setting keyed: ◆ at frame 0, auto-key at 40 (${tr.map((k) => k.f + ":" + k.v).join()})`);
  await S(() => window.__t2.useApp.getState().setFrame(20)); M = await mods(); ok(Math.abs(M[0].p.amp - 110) < 1, `(4) at frame 20 the amount is in between (${M[0].p.amp})`);
  ok(await p.locator('.tl-layer[data-layer^="mod:"]').count() === 1, "(4) the modifier has its row in the timeline");
  // wind
  await p.selectOption(".mod-add", "wind"); M = await mods(); ok(M.length === 2 && M[1].type === "wind" && M[1].targets.join() === "B", "(5) a Wind modifier for the selection");
  // saved with the file
  const back = await S(() => { const s = window.__t2.useApp.getState(); return JSON.parse(JSON.stringify(s.doc.scene.mods)); });
  ok(back.length === 2 && back[0].p.prop === "x", "(6) the modifiers are part of the document (saved with it)");
  await p.click(`${card} .mod-del`); M = await mods(); ok(M.length === 1 && M[0].type === "wind", "(6) 🗑 deletes a modifier");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
