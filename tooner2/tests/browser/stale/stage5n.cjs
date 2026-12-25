// Tooner 2 round 7 phase 6: Recolor dialog (like Illustrator's Recolor Artwork): colours of the selection on a wheel, linked drag turns them
// all, current -> new list with Keep, harmony rules, reduce colours, global sliders; live preview, Apply = one undo, Cancel / Esc = back.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5n.cjs   (SHOTS=1 saves docs/shots/ui/recolor.png)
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
  const sh = (id, x, y, geom, c, parent = null) => ({ id, kind: "shape", name: id, parent, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: { type: "solid", color: c }, stroke: null });
  const G = { id: "G", kind: "group", name: "Flower", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: ["P1", "P2", "C"] };
  const ns = [sh("Bg", 960, 540, { type: "rect", w: 1920, h: 1080 }, "#202838"), G, sh("P1", 820, 540, { type: "ellipse", rx: 140, ry: 90 }, "#e04060", "G"), sh("P2", 1100, 540, { type: "ellipse", rx: 140, ry: 90 }, "#e04060", "G"), sh("C", 960, 540, { type: "ellipse", rx: 80, ry: 80 }, "#f0c030", "G"),
    { ...sh("Leaf", 960, 760, { type: "rect", w: 300, h: 80, r: 40 }, "#40a050"), stroke: { color: "#1a3020", width: 6 } }];
  await S((ns) => { const s = window.__t2.useApp.getState(), o = {}; for (const n of ns) o[n.id] = n; s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: o, root: ["Bg", "G", "Leaf"], lights: [], anim: undefined, mods: undefined, sun: undefined } }); s.select(["G", "Leaf"]); }, ns);
  await p.keyboard.press("Home"); await p.waitForTimeout(200);
  const cols = () => S(() => { const n = window.__t2.useApp.getState().doc.scene.nodes; return { p1: n.P1.fill.color, c: n.C.fill.color, leaf: n.Leaf.fill.color, line: n.Leaf.stroke.color, bg: n.Bg.fill.color }; });
  const c0 = await cols(), h0 = await S(() => window.__t2.useApp.getState().history.past.length);
  await p.click(".recolor-open"); await p.waitForSelector(".t2-dialog.recolor");
  ok((await p.locator(".rc-row[data-c]").count()) === 4 && (await p.locator(".rc-mark").count()) === 4, `(1) the dialog lists the selection's 4 colours (fills + outline) with a wheel marker each (${await p.locator(".rc-row[data-c]").count()})`);
  // (2) linked drag: move the pink marker a quarter turn -> every colour turns, live
  const m = await p.locator('.rc-mark[data-i="0"]').boundingBox(), wb = await p.locator(".rc-wheel").boundingBox(), cx = wb.x + wb.width / 2, cy = wb.y + wb.height / 2;
  const mx = m.x + m.width / 2, my = m.y + m.height / 2, ang = Math.atan2(my - cy, mx - cx) + Math.PI / 2, rr = Math.hypot(mx - cx, my - cy);
  await p.mouse.move(mx, my); await p.mouse.down(); await p.mouse.move(cx + Math.cos(ang - 0.7) * rr, cy + Math.sin(ang - 0.7) * rr, { steps: 4 }); await p.mouse.move(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr, { steps: 4 }); await p.mouse.up();
  let c1 = await cols(); ok(c1.p1 !== c0.p1 && c1.c !== c0.c && c1.leaf !== c0.leaf && c1.bg === c0.bg, `(2) Linked: dragging one marker turns every colour of the selection, live (${c0.p1}->${c1.p1}, ${c0.c}->${c1.c}); the background (not selected) stays`);
  ok(c1.p1 === (await S(() => window.__t2.useApp.getState().doc.scene.nodes.P2.fill.color)), "(2) the same colour changes everywhere it is used");
  // (3) Cancel -> back, no undo step
  await p.click(".rc-cancel"); let c2 = await cols(); ok(JSON.stringify(c2) === JSON.stringify(c0) && (await S(() => window.__t2.useApp.getState().history.past.length)) === h0, "(3) Cancel puts every colour back (no undo step)");
  // (4) harmony + keep + apply
  await p.click(".recolor-open"); await p.selectOption(".rc-rule", "triad"); await p.fill(".rc-base", "#3060ff"); await p.click(".rc-harmony");
  const leafRow = p.locator(`.rc-row[data-c="${c0.leaf}"] .rc-keep`); await leafRow.check();
  c1 = await cols(); ok(c1.p1 !== c0.p1 && c1.leaf === c0.leaf, `(4) Harmony (triad from blue) recolours; Keep leaves the leaf green (${c1.p1}, ${c1.leaf})`);
  await p.click(".rc-apply"); ok(!(await p.locator(".t2-dialog.recolor").count()) && (await S(() => window.__t2.useApp.getState().history.past.length)) === h0 + 1, "(4) Apply = one undo step");
  await p.keyboard.press("Control+z"); ok(JSON.stringify(await cols()) === JSON.stringify(c0), "(4) one undo brings the old colours back");
  // (5) reduce to 1 colour, global brightness, Esc reverts
  await p.click(".recolor-open"); await p.selectOption(".rc-reduce", "1"); c1 = await cols(); ok(c1.p1 === c1.c && c1.c === c1.leaf && c1.leaf === c1.line, `(5) Colours: 1 -> every colour becomes one (${c1.p1})`);
  await p.click(".rc-reset"); await p.locator(".rc-bright").fill("0.5"); c1 = await cols();
  const L = (h) => { const v = parseInt(h.slice(1, 7), 16); return ((v >> 16) & 255) + ((v >> 8) & 255) + (v & 255); }; ok(L(c1.p1) > L(c0.p1) + 60, `(5) Brightness slider lightens everything (${c0.p1} -> ${c1.p1})`);
  if (process.env.SHOTS) { await p.locator(".rc-bright").fill("0"); await p.selectOption(".rc-rule", "split"); await p.fill(".rc-base", "#20b0a0"); await p.click(".rc-harmony"); await S(() => window.__t2.idle()); await p.waitForTimeout(400); await p.screenshot({ path: "docs/shots/ui/recolor.png" }); }
  await p.keyboard.press("Escape"); ok(!(await p.locator(".t2-dialog.recolor").count()) && JSON.stringify(await cols()) === JSON.stringify(c0), "(5) Esc closes and puts the colours back");
  // (6) the Palette section opens it for the whole scene when nothing is selected
  await S(() => window.__t2.useApp.getState().select([])); await p.click('button[data-mode="look"]'); await p.waitForFunction(() => window.__t2.useApp.getState().mode === "look" && window.__t2.useApp.getState().modeReady);
  if (!(await p.locator(".recolor-scene").isVisible())) await p.click('[data-sec="la-palette"] .sec-head');
  await p.click(".recolor-scene"); ok((await p.locator(".t2-dialog.recolor h3").textContent()).includes("whole scene") && (await p.locator(".rc-row[data-c]").count()) === 5, "(6) from the Palette section with nothing selected: the whole scene (5 colours)");
  await p.click(".rc-cancel");
  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails ? `${fails} FAILED` : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
