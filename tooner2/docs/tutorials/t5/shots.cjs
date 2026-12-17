// Tutorial 5 pictures: Facial Animation Setup - Ben's expressions (deform, transform, drawings, Sprite / Smooth Mode, mirror).
// run from tooner2: node docs/tutorials/t5/shots.cjs
const T = require("../lib.cjs"), { execSync } = require("child_process"), path = require("path");
// --- helpers: the view on Ben's face, a named layer's point on the screen, a range slider, close a window ---
async function focusFace(p, z, cx, cy) {
  await p.evaluate((z) => window.__t2.useApp.getState().setView({ zoom: z }), z); await p.waitForTimeout(250);
  await p.evaluate(async ([cx, cy]) => {
    const G = await import("/src/core/geom.ts"), T = window.__t2, a = T.useApp.getState(), s = a.doc.scene, f = Object.values(s.nodes).find((n) => n.name === "face" && n.kind === "group"), sh = s.nodes[f.children[0]], m = T.worldAff(s, sh), b = G.geomBox(sh.geom);
    const c = T.worldToClient(m[0] * (b.x0 + b.x1) / 2 + m[2] * (b.y0 + b.y1) / 2 + m[4], m[1] * (b.x0 + b.x1) / 2 + m[3] * (b.y0 + b.y1) / 2 + m[5]);
    a.setView({ cx: a.view.cx + (c[0] - cx) / a.view.zoom, cy: a.view.cy + (c[1] - cy) / a.view.zoom }); }, [cx, cy]);
  await p.waitForTimeout(300);
}
const at = (p, name, fx = 0.5, fy = 0.5) => p.evaluate(async ([name, fx, fy]) => { const G = await import("/src/core/geom.ts"), T = window.__t2, s = T.useApp.getState().doc.scene; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const walk = (q) => { const n = s.nodes[q]; if (!n || n.visible === false) return; if (n.kind === "group") return n.children.forEach(walk); if (n.kind !== "shape") return; const m = T.worldAff(s, n), bb = G.geomBox(n.geom); for (const [x, y] of [[bb.x0, bb.y0], [bb.x1, bb.y1], [bb.x0, bb.y1], [bb.x1, bb.y0]]) { const X = m[0] * x + m[2] * y + m[4], Y = m[1] * x + m[3] * y + m[5]; x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); } };
  walk(Object.values(s.nodes).find((n) => n.name === name).id); const c = T.worldToClient(x0 + (x1 - x0) * fx, y0 + (y1 - y0) * fy); return [Math.round(c[0]), Math.round(c[1])]; }, [name, fx, fy]);
const slider = (p, sel, v) => p.$eval(sel, (el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(v)); el.dispatchEvent(new Event("input", { bubbles: true })); }, v);
const closeWin = (p, id) => p.evaluate(async (id) => (await import("/src/ui/editorWindows.tsx")).wm.close(id), id);
async function focusOn(p, name, z, cx, cy) {
  await p.evaluate((z) => window.__t2.useApp.getState().setView({ zoom: z }), z); await p.waitForTimeout(250);
  const c = await at(p, name); await p.evaluate(([c, cx, cy]) => { const a = window.__t2.useApp.getState(); a.setView({ cx: a.view.cx + (c[0] - cx) / a.view.zoom, cy: a.view.cy + (c[1] - cy) / a.view.zoom }); }, [c, cx, cy]); await p.waitForTimeout(300);
}
const box = async (p, sel, fx = 0.5, fy = 0.5, dx = 0, dy = 0) => { const b = await p.locator(sel).first().boundingBox(); return [Math.round(b.x + b.width * fx + dx), Math.round(b.y + b.height * fy + dy)]; };
const mk = (q, n) => [q[0], q[1], n];
const idOf = (p, nm) => p.evaluate((nm) => Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.name === nm).id, nm);

const tr = async (p, sel, n) => mk(await box(p, sel, 0.92, 0.1), n);      // a mark on a button's top-right corner (its label stays readable)
const boxPts = (p) => p.evaluate(async () => { const m = await import("/src/ui/faceSetup.tsx"), h = await import("/src/ui/head360.tsx"), s = window.__t2.useApp.getState().doc.scene, b = m.boxNow(s, h.charNow(s)); return b.pts.map(([x, y]) => window.__t2.worldToClient(x, y).map(Math.round)); });
const drag = async (p, a, dx, dy) => { await p.mouse.move(a[0], a[1]); await p.mouse.down(); await p.mouse.move(a[0] + dx, a[1] + dy, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(500); };

(async () => { const { p, S, shot, done } = await T.open(__dirname, { mode: "character" });
  const F = '[data-editor="fas"] ';
  p.on("dialog", (d) => d.accept());      // Smooth Mode asks first
  await p.click('[data-ready="ben"]'); await p.waitForTimeout(2500);
  await p.click('[data-cmode="face"]'); await p.waitForTimeout(800);
  await p.click(".fas-open"); await p.waitForTimeout(1000);
  await p.evaluate(async () => (await import("/src/ui/editorWindows.tsx")).wm.float("fas", 305, 70)); await p.waitForTimeout(500);
  await focusFace(p, 2.6, 990, 450);
  // 1 the window, opened from the Face card
  await shot("01_open", [[".fas-open", "1"], mk(await box(p, F + ".ew-tb b", 1, 0.5, 14), "2")]);
  // 2 face parts, modes, the expressions
  await p.click(F + '[data-feat="eyeL"]'); await p.waitForTimeout(500);
  await shot("02_parts", [await tr(p, F + '[data-feat="eyeL"]', "1"), await tr(p, F + '[data-fmode="sprite"]', "2"), mk(await box(p, F + '[data-exp="Wide"]', 0.9, 0.5), "3")]);
  // 3 pick an expression: Blink
  await p.click(F + '[data-exp="Blink"]'); await p.waitForTimeout(900);
  await shot("03_blink", [await tr(p, F + '[data-exp="Blink"]', "1"), await at(p, "eye_l", 0.5, 0.5).then((q) => [q[0] - 48, q[1], "2"]), mk(await box(p, F + ".fas-hint", 0.85, 0.5), "3")]);
  // 4 Deform: Mouth › Smile, the top corners pulled up (Mirror points)
  await p.click(F + '[data-feat="mouth"]'); await p.waitForTimeout(300); await p.click(F + '[data-exp="Smile"]'); await p.waitForTimeout(600); await focusOn(p, "mouth", 5, 990, 470);
  let pts = await boxPts(p); await drag(p, pts[0], -2, -9); pts = await boxPts(p);
  await shot("04_deform", [await tr(p, F + '[data-adj="deform"]', "1"), [pts[0][0] - 14, pts[0][1] - 12, "2"], [F + '.fas-deform input[type="checkbox"]', "3"], [F + '[data-fas="area"]', "4"]]);
  // 5 stronger
  await p.click(F + '[data-fasb="plus"]'); await p.waitForTimeout(500);
  await shot("05_strength", [await tr(p, F + '[data-fasb="plus"]', "1"), await tr(p, F + '[data-fasb="minus"]', "2"), await tr(p, F + '[data-fasb="flip"]', "3"), await tr(p, F + '[data-fasb="copy"]', "4")]);
  await focusFace(p, 2.6, 990, 450);
  // 6 Transform: Brow L › Angry turned further (25°)
  await p.click(F + '[data-feat="browL"]'); await p.waitForTimeout(300); await p.click(F + '[data-exp="Angry"]'); await p.waitForTimeout(400); await p.click(F + '[data-adj="transform"]'); await p.waitForTimeout(400);
  const my = p.locator(F + ".h3-num", { hasText: "Turn" }).locator("input"); await my.click(); await my.fill("25"); await my.press("Enter"); await p.waitForTimeout(800);
  await shot("06_transform", [await tr(p, F + '[data-adj="transform"]', "1"), mk(await box(p, F + '.h3-num:has-text("Turn") input', 1, 0.5, 26), "2"), await at(p, "brow_l", 0.5, 0.5).then((q) => [q[0] - 48, q[1] - 8, "3"])]);
  // 7 Element (Sprite Mode): Mouth › Surprise shows the O drawing
  await p.click(F + '[data-feat="mouth"]'); await p.waitForTimeout(300); await p.click(F + '[data-exp="Surprise"]'); await p.waitForTimeout(400); await p.click(F + '[data-adj="element"]'); await p.waitForTimeout(800);
  await shot("07_element", [await tr(p, F + '[data-adj="element"]', "1"), mk(await box(p, F + ".h3-el.on", 0.85, 0.15), "2"), await tr(p, F + '[data-fasb="noel"]', "3"), await at(p, "mouth", 0.5, 0.5).then((q) => [q[0] + 40, q[1], "4"])]);
  // 8 Smooth Mode for the eyes: Blink moves the lid
  await p.click(F + '[data-feat="eyeL"]'); await p.waitForTimeout(300); await p.click(F + '[data-fmode="smooth"]'); await p.waitForTimeout(900); await p.click(F + '[data-exp="Blink"]'); await p.waitForTimeout(500);
  await p.click(F + '[data-adj="transform"]'); await p.mouse.move(1000, 750); await p.mouse.move(1010, 760); await p.waitForTimeout(900);
  await shot("08_smooth", [await tr(p, F + '[data-fmode="smooth"]', "1"), mk(await box(p, F + '.fas-layers button:has-text("lid_l")', 1, 0.5, 14), "2"), await at(p, "eye_l", 0.5, 0.5).then((q) => [q[0] - 48, q[1], "3"])]);
  // 9 Mirror Options
  await p.click(F + '[data-fasb="mirror"]'); await p.waitForTimeout(600);
  await shot("09_mirror", [mk(await box(p, F + '.fas-mirror label:nth-of-type(1) input', 1, 0.5, 132), "1"), mk(await box(p, F + '.fas-mirror label:nth-of-type(2)', 0, 0.5, -12), "2"), mk(await box(p, F + '[data-fasb="mirror"]', 1, 0.5, 13), "3")]);
  // 10 Preview / Reset / Clear / Neutral
  await shot("10_buttons", [mk(await box(p, F + '[data-fasb="preview"]', 0.5, 1, 0, 10), "1"), mk(await box(p, F + '[data-fasb="reset"]', 0.5, 1, 0, 10), "2"), mk(await box(p, F + '[data-fasb="clear"]', 0.5, 1, 0, 10), "3"), mk(await box(p, F + '[data-fasb="neutral"]', 0.5, 1, 0, 10), "4")]);
  // 11 some of Ben's expressions (the window shows one at a time)
  const tiles = [];
  for (const [f, e] of [["mouth", null], ["eyeL", "Blink"], ["browL", "Angry"], ["mouth", "Smile Open"], ["mouth", "Surprise"], ["mouth", "Open"]]) {
    await p.click(F + `[data-feat="${f}"]`); await p.waitForTimeout(300); await p.click(e ? F + `[data-exp="${e}"]` : F + '[data-fasb="neutral"]').catch(() => p.click(F + `[data-exp="Smile"]`).then(() => p.click(F + '[data-fasb="neutral"]'))); await p.waitForTimeout(900);
    await S(() => window.__t2.useApp.getState().setTool("select")); await p.waitForTimeout(500);
    const n = "t_" + tiles.length; await shot(n); tiles.push(path.join(__dirname, n + ".png")); await S(() => window.__t2.useApp.getState().setTool("fas")); }
  execSync(`convert ${tiles.map((f) => `\\( "${f}" -crop 330x350+825+262 +repage \\)`).join(" ")} +append "${path.join(__dirname, "11_faces.png")}"`);
  for (const f of tiles) require("fs").unlinkSync(f);
  { const fs = require("fs"), j = path.join(__dirname, "shots.json"), d = JSON.parse(fs.readFileSync(j, "utf8")); for (const k of Object.keys(d)) if (k.startsWith("t_")) delete d[k]; fs.writeFileSync(j, JSON.stringify(d, null, 1)); }
  await done(); })();
