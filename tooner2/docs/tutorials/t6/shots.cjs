// Tutorial 6 pictures: Face Key Editor (Morph, head keys, templates, Detail Settings, Default Key), the head-turn gizmo, Face Puppet + record, Head / Face / Eye rows.
// run from tooner2: node docs/tutorials/t6/shots.cjs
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
const drag = async (p, a, b, steps = 10) => { await p.mouse.move(a[0], a[1]); await p.mouse.down(); await p.mouse.move(b[0], b[1], { steps }); await p.mouse.up(); await p.waitForTimeout(600); };
const frame = async (p, f) => { await p.evaluate((f) => window.__t2.useApp.getState().setFrame(f), f); await p.waitForTimeout(400); };
const ring = (p) => p.evaluate(async () => { const m = await import("/src/ui/headTurn.tsx"), fk = await import("/src/ui/faceKeys.tsx"), s = window.__t2.useApp.getState().doc.scene, g = m.ringOf(s, fk.faceChar(s)), W = (x, y) => window.__t2.worldToClient(x, y).map(Math.round);
  const a = -Math.PI / 4 + (g.tilt * Math.PI) / 180; return { c: W(g.cx, g.cy), dot: W(g.cx + (g.hx / g.max) * g.R * 0.8, g.cy - g.hy * g.R * 0.8), tilt: W(g.cx + Math.cos(a) * g.R, g.cy + Math.sin(a) * g.R), r: W(g.cx + g.R, g.cy)[0] - W(g.cx, g.cy)[0] }; });
const key = (f, prop = "rig.hx") => `.kf[data-kf$="|${prop}|${f}"]`;

(async () => { const { p, S, shot, done } = await T.open(__dirname, { mode: "character" });
  const K = '[data-editor="fke"] ', HT = '[data-editor="hturn"] ', P = '[data-editor="fpup"] ';
  await p.click('[data-ready="ben"]'); await p.waitForTimeout(2500);
  await p.click('[data-cmode="face"]'); await p.waitForTimeout(800);
  await p.click(".fk-open"); await p.waitForFunction(() => window.__t2.useApp.getState().mode === "animate" && window.__t2.useApp.getState().modeReady); await p.waitForTimeout(1500);
  await S(() => window.__t2.useApp.setState({ timeline: true, playing: false })); await p.waitForTimeout(800);
  await focusFace(p, 2.2, 830, 370);
  // 1 the Face Key Editor in Animate
  await shot("01_open", [['button[data-mode="animate"]', "1"], mk(await box(p, K + ".ew-tb b", 1, 0.5, 14), "2"), mk(await box(p, K + ".fk-frame", 0, 0.5, -8), "3")]);
  // 2 Default Key at frame 0
  await p.click(K + '[data-fkb="default"]'); await p.waitForTimeout(800);
  await shot("02_default", [await tr(p, K + '[data-fkb="default"]', "1"), [key(0), "2"]]);
  // 3 Morph at frame 12: pick the mouth on the dummy, drag right + down = an open smile
  await frame(p, 12); await p.click(K + '[data-fk="mouth"]'); await p.waitForTimeout(400);
  const pane = await box(p, K + "[data-fk-pane]", 0.5, 0.35); await drag(p, pane, [pane[0] + 40, pane[1] + 95]);
  await shot("03_morph", [mk(await box(p, K + '[data-fk="mouth"]', 0.5, 0.5, 0, 14), "1"), [pane[0] + 40, pane[1] + 95, "2"], await at(p, "mouth").then((q) => [q[0] + 50, q[1], "3"])]);
  // 4 Head Orientation at frame 12: drag right = the head turns right
  await p.click(K + '[data-fkb="turn"]'); await p.waitForTimeout(300); await drag(p, pane, [pane[0] + 28, pane[1] - 6]);
  await shot("04_head", [await tr(p, K + '[data-fkb="turn"]', "1"), [pane[0] + 28, pane[1] - 6, "2"], await at(p, "face", 0.5, 0.1).then((q) => [q[0], q[1], "3"]), [key(12), "4"]]);
  await p.click(K + '[data-fkb="clear"]'); await p.waitForTimeout(200);
  // 5 a template at frame 24: Surprise
  await frame(p, 24); await p.click(K + '[data-fktab="template"]'); await p.waitForTimeout(300); await p.click(K + '[data-tpl="Surprise"]'); await p.waitForTimeout(800);
  await shot("05_template", [await tr(p, K + '[data-fktab="template"]', "1"), [K + '[data-fk="style"]', "2"], await tr(p, K + '[data-tpl="Surprise"]', "3"), [K + '[data-fk="strength"]', "4"]]);
  // 6 frame 36: Happy, then Detail Settings › Eye L › Blink 100 = a happy wink
  await frame(p, 36); await p.click(K + '[data-tpl="Happy"]'); await p.waitForTimeout(500); await p.click(K + '.fk-tpls ~ .row [data-fkb="detail"]').catch(() => p.click(K + '[data-fkb="detail"]')); await p.waitForTimeout(500);
  await slider(p, K + '[data-fks="rig.e.eyeL.Blink"]', 100); await p.waitForTimeout(800);
  await shot("06_detail", [await tr(p, K + '.fk-tpls ~ .row [data-fkb="detail"]', "1"), [K + '[data-fks="rig.e.eyeL.Blink"]', "2"], await at(p, "eye_l").then((q) => [q[0], q[1] + 28, "3"])]);
  // 7 the head-turn gizmo (H) at frame 48: look up-left, tilt
  await closeWin(p, "fke"); await frame(p, 48); await p.keyboard.press("h"); await p.waitForTimeout(800);
  if ((await S(() => window.__t2.useApp.getState().tool)) !== "hturn") { console.log("H did not pick the tool"); await S(() => window.__t2.useApp.getState().setTool("hturn")); await p.waitForTimeout(600); }
  let g = await ring(p); await drag(p, g.dot, [g.c[0] - g.r * 0.2, g.c[1] - g.r * 0.22]); g = await ring(p); await drag(p, g.tilt, [g.c[0] + g.r * Math.cos(-Math.PI / 4 - 0.25), g.c[1] + g.r * Math.sin(-Math.PI / 4 - 0.25)]); g = await ring(p);
  await shot("07_gizmo", [[g.dot[0], g.dot[1] - 18, "1"], [g.tilt[0] + 16, g.tilt[1] - 12, "2"], [HT + '[data-ht="hx"]', "3"], await tr(p, HT + '[data-htb="front"]', "4")]);
  await closeWin(p, "hturn");
  // 8 the Head / Face / Eye rows
  await S(() => window.__t2.useApp.getState().setTool("select")); await p.waitForTimeout(300);
  await p.evaluate(() => { const r = document.querySelector('[data-prop$="|rig.hx"]'); if (!r) return; r.scrollIntoView({ block: "start" }); let c = r.parentElement; while (c && c.scrollHeight <= c.clientHeight + 2) c = c.parentElement; if (c) c.scrollTop -= 24; }); await p.waitForTimeout(500);
  await shot("08_rows", [mk(await box(p, '[data-prop$="|rig.hx"] .sw', 0.5, 0.5, -16), "1"), mk(await box(p, '[data-prop$="|rig.e.browL.Angry"] .sw', 0.5, 0.5, -16), "2"), [key(48, "rig.hy"), "3"]]);
  // 9 the Face Puppet window (tool on the rail / Character › Face › 🎎 Face Puppet)
  await frame(p, 60); await S(() => window.__t2.useApp.getState().setTool("fpup")); await p.waitForTimeout(1000);
  await shot("09_puppet", [[P + '[data-fp="profile"]', "1"], await tr(p, P + '[data-preset="Talk"]', "2"), mk(await box(p, P + ".fp-feats", 0.97, 0.5), "3"), await tr(p, P + '[data-fpb="record"]', "4")]);
  // 10 record a take: Ctrl+Enter, the mouse moves for ~2 s, Space stops
  await p.mouse.move(800, 400); await p.keyboard.press("Control+Enter"); await p.waitForTimeout(150);
  const t0 = Date.now(); while (Date.now() - t0 < 2600) { const t = (Date.now() - t0) / 1000; await p.mouse.move(800 + 520 * Math.sin(t * 2.6), 450 + 260 * Math.sin(t * 3.9 + 0.5), { steps: 1 }); await p.waitForTimeout(16); }
  await p.keyboard.press("Space"); await p.waitForTimeout(1200);
  console.log("clips", await S(() => JSON.stringify((window.__t2.useApp.getState().doc.scene.anim.fclips || []).map((c) => [c.name, c.at, c.frames ? c.frames.length : c.len]))));
  await S(() => window.__t2.useApp.setState({ playing: false }));
  const pick = { r: [72, -1], l: [84, -1] };      // the take's frames with the head turned right / left and the mouth open most
  for (let f = 61; f <= 90; f++) { await frame(p, f); const [hx, op] = await S(() => { const s = window.__t2.useApp.getState().doc.scene, r = Object.values(s.nodes).find((n) => n.name === "Ben").extra.rig; return [r.hx || 0, (r.fv || {})["mouth.Open"] || 0]; });
    if (hx > 0.15 && op > pick.r[1]) pick.r = [f, op]; if (hx < -0.15 && op > pick.l[1]) pick.l = [f, op]; }
  console.log("puppet frames", JSON.stringify(pick));
  await frame(p, 70);
  await p.evaluate(() => { const r = document.querySelector('[data-prop$="|fclip"]'); if (!r) return; r.scrollIntoView({ block: "start" }); let c = r.parentElement; while (c && c.scrollHeight <= c.clientHeight + 2) c = c.parentElement; if (c) c.scrollTop -= 66; }); await p.waitForTimeout(500);
  await shot("10_take", [mk(await box(p, "[data-fcbar]", 0.5, 0.5), "1"), mk(await box(p, '[data-prop$="|fclip"] .pl', 0, 0.5, -16), "2"), mk(await box(p, P + "[data-fclip]", 0.95, 0.2), "3")]);
  // 11 play it: frames
  await closeWin(p, "fpup"); await S(() => { const a = window.__t2.useApp.getState(); a.setTool("select"); a.select([]); }); await p.waitForTimeout(400);
  const tiles = [];
  for (const f of [0, 12, 24, 36, 48, pick.r[0], pick.l[0]]) { await frame(p, f); await p.waitForTimeout(400); const n = "t_" + f; await shot(n); tiles.push(path.join(__dirname, n + ".png")); }
  execSync(`convert ${tiles.map((f) => `\\( "${f}" -crop 300x330+680+190 +repage \\)`).join(" ")} +append "${path.join(__dirname, "11_play.png")}"`);
  for (const f of tiles) require("fs").unlinkSync(f);
  { const fs = require("fs"), j = path.join(__dirname, "shots.json"), d = JSON.parse(fs.readFileSync(j, "utf8")); for (const k of Object.keys(d)) if (k.startsWith("t_")) delete d[k]; fs.writeFileSync(j, JSON.stringify(d, null, 1)); }
  await done(); })();
