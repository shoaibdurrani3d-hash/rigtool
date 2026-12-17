// Tutorial 4 pictures: a head from your own layers (Layer Manager, masks) + the 360 Head Creator, on Ben.
// run from tooner2: node docs/tutorials/t4/shots.cjs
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

(async () => { const { p, S, shot, done } = await T.open(__dirname, { mode: "character" });
  const H = '[data-editor="h360"] ', L = '[data-editor="lmgr"] ';
  await p.click('[data-ready="ben"]'); await p.waitForTimeout(2500);
  // 1 Ben + Face mode
  await p.click('[data-cmode="face"]'); await p.waitForTimeout(800);
  await shot("01_face", [mk(await box(p, '[data-cmode="face"]', 0.92, 0.1), "1"), [240, 397, "2"], mk(await box(p, ".hl-open", 0.96, 0.5), "3")]);
  // 2 the Layer Manager
  await p.click(".hl-open"); await p.waitForTimeout(1000);
  const eyeR = await idOf(p, "eye_r"), eyeL = await idOf(p, "eye_l");
  await shot("02_lmgr", [[L + ".hl-row.d0", "1"], mk(await box(p, L + `[data-hl="${eyeR}"] .hl-tag`, 1, 0.5, 14), "2"), [L + `[data-hl="${eyeR}"] [data-act="bind"]`, "3"], [L + `[data-hl="${eyeL}"] [data-act="mask"]`, "4"]]);
  // 3 the 360 Head Creator (Ben's own setup), Discard 360
  await p.click(".h3-open"); await p.waitForTimeout(1000); await focusFace(p, 2.4, 650, 450);
  await shot("03_h360", [mk(await box(p, H + ".ew-tb b", 1, 0.5, 14), "1"), [H + '[data-pt="1:0"]', "2"], mk(await box(p, H + '[data-h3b="discard"]', 0.92, 0.1), "3")]);
  await p.click(H + '[data-h3b="discard"]'); await p.waitForTimeout(800);
  // 4 Quick Head Turn Setup: the sliders (Right 60 shown live)
  await p.click(H + ".h3-start"); await p.waitForTimeout(800);
  await slider(p, H + `[data-q="r"]`, 41); await p.waitForTimeout(300); await slider(p, H + `[data-q="r"]`, 40); await p.waitForTimeout(900);
  await shot("04_quick", [[H + '[data-q="r"]', "1"], [H + '[data-q="l"]', "2"], await at(p, "face", 0.5, 0.15).then((q) => [q[0], q[1], "3"])]);
  // 5 the checkboxes, Apply
  await shot("05_checks", [[372, 333, "1"], [372, 358, "2"], [372, 383, "3"], mk(await box(p, H + '[data-q="apply"]', 0.92, 0.1), "4")]);
  await p.click(H + '[data-q="apply"]'); await p.waitForTimeout(800);
  // 6 the pad: click Right
  const edgeF = await at(p, "face", 1, 0.4); await p.click(H + '[data-pt="1:0"]'); await p.waitForTimeout(900);
  await shot("06_right", [[H + '[data-pt="1:0"]', "1"], mk(await box(p, H + '[data-h3="pt"]', 1, 0.5, 60), "2"), [edgeF[0] + 4, edgeF[1], "3"]]);
  // 7 Layer order at a point (the Layer Manager shows the point)
  await p.click(H + '[data-h3tab="order"]'); await p.evaluate(async () => (await import("/src/ui/editorWindows.tsx")).wm.float("lmgr", 392, 70)); await p.waitForTimeout(800);
  await shot("07_order", [mk(await box(p, H + '[data-h3tab="order"]', 0.92, 0.1), "1"), mk(await box(p, L + ".hl-pt", 1, 0.5, -12), "2"), mk(await box(p, H + '[data-h3b="lmgr"]', 0.92, 0.1), "3"), [H + '[data-h3="weight"]', "4"]]);
  await p.click(H + '[data-h3tab="xf"]'); await p.waitForTimeout(300);
  // 8 Transform at Right: the mouth narrower
  await closeWin(p, "lmgr"); await p.waitForTimeout(300);
  const mouthAt = await at(p, "mouth", 0.5, 0.6); await p.mouse.click(mouthAt[0], mouthAt[1]); await p.waitForTimeout(500);
  const wIn = p.locator(H + ".h3-num", { hasText: "Width" }).locator("input"); await wIn.fill("85"); await wIn.press("Enter"); await p.waitForTimeout(800);
  await shot("08_xf", [mk(await box(p, H + ".h3-layer", 0, 0.5, 150), "1"), mk(await box(p, H + '.h3-num:has-text("Width") input', 1, 0.5, 28), "2"), await at(p, "mouth", 1, 0.5).then((q) => [q[0] + 22, q[1], "3"])]);
  // 9 Deform at Right: the far eye (eye_r) narrower at its far side (2×2), seen close
  await S((i) => window.__t2.useApp.getState().select([i]), eyeR); await p.click(H + '[data-h3tab="deform"]'); await p.waitForTimeout(400);
  await p.click(H + '[data-grid="2"]'); await p.waitForTimeout(400);
  await focusOn(p, "eye_r", 7, 640, 430);
  const hp = await S(async () => { const m = await import("/src/ui/head360.tsx"), a = window.__t2.useApp.getState(), s = a.doc.scene, c = m.charNow(s), hn = m.handlesNow(s, c, a.selection[0]); return hn.pts.map(([x, y]) => window.__t2.worldToClient(x, y).map(Math.round)); });
  for (const k of [1, 3]) { await p.mouse.move(hp[k][0], hp[k][1]); await p.mouse.down(); await p.mouse.move(hp[k][0] - 16, hp[k][1], { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(500); }
  await shot("09_deform", [mk(await box(p, H + '[data-h3tab="deform"]', 0.92, 0.1), "1"), mk(await box(p, H + '[data-grid="2"]', 0.5, 1, 0, 10), "2"), [hp[1][0] - 16, hp[1][1], "3"], [hp[3][0] - 16, hp[3][1], "4"]]);
  await focusFace(p, 2.4, 650, 450);
  // 10 Sprite: the nose shows its side drawing at Right; Weight
  await S(async () => { const s = window.__t2.useApp.getState().doc.scene; window.__t2.useApp.getState().select([Object.values(s.nodes).find((n) => n.name === "nose" && n.kind === "group").id]); });
  await p.click(H + '[data-h3tab="sprite"]'); await p.waitForTimeout(400); await p.click(H + '[data-el="1"]'); await p.waitForTimeout(800);
  await shot("10_sprite", [mk(await box(p, H + '[data-h3tab="sprite"]', 0.92, 0.1), "1"), mk(await box(p, H + '[data-el="1"]', 0.85, 0.15), "2"), await at(p, "nose").then((q) => [q[0] + 34, q[1], "3"]), [H + '[data-h3="weight"]', "4"]]);
  // 11 Mirror every right point onto the left; at Left the nose takes its left drawing
  await p.click(H + '[data-h3b="mirror-r"]'); await p.waitForTimeout(500); await p.click(H + '[data-pt="-1:0"]'); await p.waitForTimeout(800);
  await p.click(H + '[data-el="2"]'); await p.waitForTimeout(800);
  await shot("11_mirror", [mk(await box(p, H + '[data-h3b="mirror-r"]', 0.92, 0.1), "1"), [H + '[data-pt="-1:0"]', "2"], mk(await box(p, H + '[data-el="2"]', 0.85, 0.15), "3"), await at(p, "nose").then((q) => [q[0] - 34, q[1], "4"])]);
  // 12 the whole turn: five angles, onion off
  await p.click(H + '.h3-turnbtns input[type="checkbox"]'); await p.waitForTimeout(300);
  const tiles = [];
  const ben = await S(() => window.__t2.useApp.getState().selection[0] && Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.name === "Ben").id);
  for (const [kk, nm] of [["-1:0", "left"], ["0:1", "up"], ["0:0", "front"], ["0:-1", "down"], ["1:0", "right"]]) { await S((b) => window.__t2.useApp.getState().select([b]), ben); await p.waitForTimeout(200); await p.click(H + `[data-pt="${kk}"]`); await p.waitForTimeout(500); await S(() => window.__t2.useApp.getState().select([])); await p.waitForTimeout(500); await shot("t_" + nm); tiles.push(path.join(__dirname, "t_" + nm + ".png")); }
  execSync(`convert ${tiles.map((f) => `"${f}" -crop 400x450+450+180 +repage`).map((q) => "\\( " + q + " \\)").join(" ")} +append "${path.join(__dirname, "12_turn.png")}"`);
  for (const f of tiles) require("fs").unlinkSync(f);
  { const fs = require("fs"), j = path.join(__dirname, "shots.json"), d = JSON.parse(fs.readFileSync(j, "utf8")); for (const k of Object.keys(d)) if (k.startsWith("t_")) delete d[k]; fs.writeFileSync(j, JSON.stringify(d, null, 1)); }
  await S((b) => window.__t2.useApp.getState().select([b]), ben); await p.waitForTimeout(300); await p.click(H + '[data-pt="0:0"]'); await p.waitForTimeout(300);
  await done(); })();
