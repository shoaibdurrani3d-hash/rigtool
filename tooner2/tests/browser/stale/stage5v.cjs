// Tooner 2 round 8d + 8e.
// 8d: modifier anchors like After Effects - ⌖ on a modifier card, then click on the canvas to place the centre / floor / water line /
//     spot; works in every mode (here: Look & Light); ✥ Handles shows only that modifier's handles and they drag in any mode.
// 8e: liquify animation - ⏺ Motion record keys the outline while you brush (the playhead runs), ◆ Key shape + liquify at another frame
//     keys it again; the outline morphs between keys.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5v.cjs   (SHOTS=1 saves docs/shots/ui/liquify-record.png)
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
  const st = () => S(() => window.__t2.useApp.getState());
  const w2c = (x, y) => S(([x, y]) => window.__t2.worldToClient(x, y), [x, y]);
  const mode = async (m) => { await p.click(`[data-mode="${m}"]`); await p.waitForTimeout(300); };
  const mods = () => S(() => window.__t2.useApp.getState().doc.scene.mods || []);
  const P = { id: "P", kind: "shape", name: "Blob", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 900, y: 520, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 300, h: 220 }, fill: { type: "solid", color: "#d07040" }, stroke: null };
  await S((P) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { P }, root: ["P"], anim: undefined, mods: undefined, lights: [] } }); }, P);
  await p.keyboard.press("Home"); await p.waitForTimeout(250);
  // ===== 8d: in Look & Light (not Environment)
  await mode("look"); await S(() => window.__t2.useApp.getState().select(["P"]));
  await p.click('[data-ptab="mods"]'); await p.selectOption(".mod-add", "attract"); await p.waitForTimeout(150);
  const card = '.modcard[data-modtype="attract"]';
  ok(await p.locator(`${card} .mod-anchor`).count() === 1 && await p.locator(`${card} .mod-own-handles`).count() === 1, "(1) the Attractor card has ⌖ Centre and ✥ Handles");
  await p.click(`${card} .mod-anchor`);
  ok((await S(() => window.__t2.useApp.getState().tool)) === "modpick", "(1) ⌖ Centre: the next click places it (works in Look & Light)");
  let [cx, cy] = await w2c(400, 300); await p.mouse.move(cx, cy); await p.mouse.click(cx, cy); await p.waitForTimeout(100);
  let m = (await mods())[0]; ok(Math.abs(m.p.cx - 400) < 4 && Math.abs(m.p.cy - 300) < 4, `(1) the centre is where I clicked (${m.p.cx}, ${m.p.cy})`);
  ok((await S(() => window.__t2.useApp.getState().tool)) !== "modpick", "(1) and the tool goes back");
  await p.click(`${card} .mod-anchor`); await p.keyboard.press("Escape"); ok((await S(() => window.__t2.useApp.getState().tool)) !== "modpick" && (await mods())[0].p.cx === m.p.cx, "(2) Esc cancels placing");
  await p.selectOption(".mod-add", "buoyancy"); await p.waitForTimeout(150);
  await p.click('.modcard[data-modtype="buoyancy"] .mod-anchor'); [cx, cy] = await w2c(700, 820); await p.mouse.click(cx, cy);
  ok(Math.abs((await mods())[1].p.surface - 820) < 4, `(3) ⌖ Water line: a height (${(await mods())[1].p.surface})`);
  // ✥ Handles on the attractor only: drag its centre in Look & Light
  await p.click(`${card} .mod-own-handles`); ok((await S(() => window.__t2.useApp.getState().tool)) === "modhandles", "(4) ✥ Handles: the handle tool, in Look & Light too");
  [cx, cy] = await w2c(400, 300); let [tx, ty] = await w2c(620, 360);
  await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(tx, ty, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(100);
  m = (await mods())[0]; ok(Math.abs(m.p.cx - 620) < 6 && Math.abs(m.p.cy - 360) < 6, `(4) dragging the handle moves the centre (${m.p.cx}, ${m.p.cy})`);
  // the water line handle is hidden while only the attractor's handles show: a drag on it changes nothing
  [cx, cy] = await w2c(960, 820); [tx, ty] = await w2c(960, 700); await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(tx, ty, { steps: 6 }); await p.mouse.up();
  ok(Math.abs((await mods())[1].p.surface - 820) < 4, "(4) only this modifier's handles show (the water line did not move)");
  await p.click(".mod-handles"); [cx, cy] = await w2c(960, 820); await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(tx, ty, { steps: 6 }); await p.mouse.up();
  ok(Math.abs((await mods())[1].p.surface - 700) < 6, `(4) ✥ All handles: the water line drags too (${(await mods())[1].p.surface})`);
  await S(() => { const s = window.__t2.useApp.getState(); s.setScene({ ...s.doc.scene, mods: [] }, "clear mods"); });
  // ===== 8e: liquify motion record
  await mode("environment"); await p.keyboard.press("Escape"); await S(() => window.__t2.useApp.getState().select(["P"])); await S(() => window.__t2.useApp.getState().setFrame(0));
  await p.keyboard.press("Shift+Q"); ok((await S(() => window.__t2.useApp.getState().tool)) === "liquify", "(5) Shift+Q = Liquify");
  await p.fill(".liq-size", "200"); await p.check(".liq-record"); ok(await p.locator(".liq-every").isVisible(), "(5) ⏺ Motion record shows Key every / speed");
  await p.fill(".liq-every", "2");
  [cx, cy] = await w2c(900, 430); await p.mouse.move(cx, cy); await p.mouse.down();
  for (let i = 1; i <= 30; i++) { const [x, y] = await w2c(900 + i * 4, 430 - i * 3); await p.mouse.move(x, y); await p.waitForTimeout(40); }
  await p.mouse.up(); await p.waitForTimeout(150);
  const keys = await S(() => (window.__t2.useApp.getState().doc.scene.anim?.tracks.P || {})["geom.d"] || []);
  const fr = keys.map((k) => k.f);
  ok(keys.length >= 4 && fr[0] === 0 && fr[fr.length - 1] >= 8, `(5) the brushing became shape keys over time (${keys.length} keys, frames ${fr[0]}-${fr[fr.length - 1]})`);
  ok(fr.slice(1, -1).every((f) => f % 2 === 0), "(5) a key every 2 frames");
  ok((await S(() => window.__t2.useApp.getState().frame)) === fr[fr.length - 1], "(5) the playhead ran along");
  const dAt = (f) => S((f) => { const s = window.__t2.useApp.getState(); s.setFrame(f); return s.doc.scene.nodes.P.geom.d; }, f);
  const d0 = await dAt(0), dEnd = await dAt(fr[fr.length - 1]), dMid = await dAt(fr[1] + 1);
  ok(d0 !== dEnd, "(6) playing back: the outline at the end is the liquified one, at the start the original");
  ok(dMid !== (await dAt(fr[1])) && dMid !== (await dAt(fr[2])), "(6) between two keys the outline morphs (not a jump)");
  ok(await p.locator('.tl-row.tlprop[data-prop="P|geom.d"]').count() + (await p.locator('.tl-layer[data-layer="P"]').count()) >= 1, "(6) the shape has a timeline row");
  // ◆ Key shape + liquify at another frame = an automatic key there
  await p.uncheck(".liq-record"); await S(() => window.__t2.useApp.getState().setFrame(40)); await p.click(".liq-key");
  let k2 = await S(() => window.__t2.useApp.getState().doc.scene.anim.tracks.P["geom.d"].map((k) => k.f)); ok(k2.includes(40), "(7) ◆ Key shape: a key at the playhead");
  await S(() => window.__t2.useApp.getState().setFrame(60)); await p.waitForTimeout(100);
  [cx, cy] = await w2c(1040, 520); await p.mouse.move(cx, cy); await p.mouse.down(); for (let i = 1; i <= 10; i++) { const [x, y] = await w2c(1040 + i * 6, 520); await p.mouse.move(x, y); await p.waitForTimeout(20); } await p.mouse.up();
  k2 = await S(() => window.__t2.useApp.getState().doc.scene.anim.tracks.P["geom.d"].map((k) => k.f)); ok(k2.includes(60), `(7) liquify at frame 60 keys it there by itself (${k2.slice(-3)})`);
  if (process.env.SHOTS) { await S(() => window.__t2.useApp.getState().setFrame(12)); await p.waitForTimeout(400); await p.screenshot({ path: "docs/shots/ui/liquify-record.png" }); }
  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails ? `${fails} FAILED` : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
