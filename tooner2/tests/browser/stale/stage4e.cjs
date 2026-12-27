// Tooner 2 animation A5: deformers + stroke modifiers from the Modifiers tab - Bend (pixels move), Repeater copies, Lattice cage dragged on
// the canvas, Trim paths draw-on keyed, Taper. Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage4e.cjs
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
  const setRange = (sel, v) => p.locator(sel).evaluate((el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(v)); el.dispatchEvent(new Event("input", { bubbles: true })); }, v);
  const pole = { id: "P", kind: "shape", name: "Pole", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 500, y: 600, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 60, h: 600 }, fill: { type: "solid", color: "#e03030" }, stroke: null };
  const line = { id: "L", kind: "shape", name: "Line", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d: "M 1000 200 L 1600 200" }, fill: null, stroke: { color: "#e03030", width: 24 } };
  await S(([a, c]) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { P: a, L: c }, root: ["P", "L"], anim: undefined, mods: undefined } }); }, [pole, line]);
  await p.keyboard.press("Home"); await S(() => window.__t2.useApp.setState({ selection: ["P"] }));
  await p.click('[data-ptab="mods"]'); await p.selectOption(".mod-add", "bend");
  let px = await probe([[500, 320], [620, 340]]);
  ok(!red(px[0]) || red(px[1]), "(1) Bend: the top of the pole leans over (pixels moved), the base stays");
  px = await probe([[500, 880]]); ok(red(px[0]), "(1) ...its base stays in place");
  await p.locator('[data-modtype="bend"] .mod-on').uncheck();
  // repeater
  await p.selectOption(".mod-add", "repeater"); await setRange('[data-modtype="repeater"] [data-mp="count"]', 3); await setRange('[data-modtype="repeater"] [data-mp="dx"]', 200); await setRange('[data-modtype="repeater"] [data-mp="scale"]', 1); await setRange('[data-modtype="repeater"] [data-mp="fade"]', 0);
  px = await probe([[700, 600], [900, 600], [1100, 600]]); ok(red(px[0]) && red(px[1]) && !red(px[2]), "(2) Repeater: 2 copies 200 px apart (3 poles)");
  await p.locator('[data-modtype="repeater"] .mod-del').click();
  // lattice + cage on the canvas
  await p.selectOption(".mod-add", "lattice"); await p.click('[data-modtype="lattice"] .mod-cage');
  ok((await S(() => window.__t2.useApp.getState().tool)) === "cage", "(3) Edit cage on canvas = the Cage warp tool");
  await p.mouse.move(...(await w2c(530, 900))); await p.mouse.down(); await p.mouse.move(...(await w2c(830, 900)), { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(100);
  const lat = (await mods()).find((m) => m.type === "lattice"); const pts = JSON.parse(lat.p.pts);
  ok(pts[8] && pts[8][0] > 3, `(3) dragging the bottom-right cage point stored its offset (${pts[8] && pts[8][0]})`);
  px = await probe([[760, 870]]); ok(red(px[0]), "(3) the pole's bottom is pulled out to the right on screen");
  await p.keyboard.press("Control+z"); ok(!(JSON.parse((await mods()).find((m) => m.type === "lattice").p.pts || "[]")[8]), "(3) one undo for the drag");
  // trim paths on the line, keyed draw-on
  await p.keyboard.press("v"); await S(() => window.__t2.useApp.setState({ selection: ["L"] })); await p.click('[data-ptab="mods"]');
  await p.selectOption(".mod-add", "trim"); await setRange('[data-modtype="trim"] [data-mp="end"]', 50);
  await S(() => window.__t2.useApp.setState({ selection: [] }));
  px = await probe([[1100, 200], [1500, 200]]); ok(red(px[0]) && !red(px[1]), "(4) Trim paths End 50%: only the first half of the line shows");
  await S(() => window.__t2.useApp.setState({ selection: ["L"] })); await p.click('[data-ptab="mods"]');
  await p.selectOption(".mod-add", "taper"); await p.locator('[data-modtype="trim"] .mod-on').uncheck();
  await S(() => window.__t2.useApp.setState({ selection: [] })); px = await probe([[1020, 209], [1580, 209]]);      // 9 px off the centre line
  ok(!red(px[0]) && red(px[1]), "(5) Taper: thin at the start, thick at the end");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
