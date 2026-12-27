// Tooner 2 round 7 phase 3: every number field is a scrub slider (drag left / right) with a multiplier (x0.1 / x1 / x10 / x100 in the
// status bar, Shift x10, Alt x0.1), arrow keys use it too, a drag is one undo step, a click still types.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5k.cjs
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
  const mk = { id: "A", kind: "shape", name: "A", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 500, y: 400, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 120, h: 120 }, fill: { type: "solid", color: "#e03030" }, stroke: null };
  await S((a) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { A: a }, root: ["A"], anim: undefined, mods: undefined } }); s.select(["A"]); }, mk);
  const x = () => S(() => window.__t2.useApp.getState().doc.scene.nodes.A.t.x);
  const field = p.locator('label.prop:has(> span:text-is("X")) input[type="number"]').first();
  await field.waitFor();
  const drag = async (dx, mods = []) => { const bb = await field.boundingBox(), cx = bb.x + bb.width / 2, cy = bb.y + bb.height / 2; for (const m of mods) await p.keyboard.down(m); await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + dx / 2, cy, { steps: 4 }); await p.mouse.move(cx + dx, cy, { steps: 4 }); await p.mouse.up(); for (const m of mods) await p.keyboard.up(m); };
  ok((await p.locator(".scrub-mult button").count()) === 4, "(0) the status bar has the multiplier buttons ×0.1 ×1 ×10 ×100");
  ok((await field.evaluate((el) => getComputedStyle(el).cursor)) === "ew-resize", "(0) number fields show a left-right cursor");
  // (1) drag right 40 px at x1 -> +40, one undo step
  await p.click('.scrub-mult [data-mult="1"]'); const h0 = await S(() => window.__t2.useApp.getState().history.past.length);
  await drag(40); let v = await x(); ok(Math.abs(v - 540) < 1, `(1) dragging the X field 40 px right at ×1 adds 40 (${v})`);
  ok((await S(() => window.__t2.useApp.getState().history.past.length)) === h0 + 1, "(1) the whole drag is one undo step");
  await p.keyboard.press("Control+z"); ok(Math.abs((await x()) - 500) < 0.01, "(1) one undo goes back to the start");
  // (2) x10 multiplier, Shift and Alt
  await p.click('.scrub-mult [data-mult="10"]'); await drag(-20); v = await x(); ok(Math.abs(v - 300) < 1, `(2) at ×10 a 20 px drag left subtracts 200 (${v})`);
  await p.click('.scrub-mult [data-mult="1"]'); await drag(20, ["Shift"]); v = await x(); ok(Math.abs(v - 500) < 1, `(2) Shift = ×10 more (${v})`);
  await drag(20, ["Alt"]); v = await x(); ok(Math.abs(v - 502) < 0.5, `(2) Alt = ×0.1 (${v})`);
  // (3) arrow keys use the multiplier; a plain click still lets you type
  await field.click(); await p.click('.scrub-mult [data-mult="100"]'); await field.focus(); await p.keyboard.press("ArrowUp"); v = await x(); ok(Math.abs(v - 602) < 0.5, `(3) ArrowUp steps by the multiplier (${v})`);
  await field.fill("123"); v = await x(); ok(Math.abs(v - 123) < 0.01, `(3) clicking and typing still works (${v})`);
  ok((await S(() => localStorage.getItem("t2.scrubMult"))) === "100", "(3) the multiplier is remembered");
  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails ? `${fails} FAILED` : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
