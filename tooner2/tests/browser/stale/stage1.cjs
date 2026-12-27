// Tooner 2 Stage 1 (Look) + the owner's round-1 fixes: no flicker while creating / editing shapes (live preview + frame), Pen / Curve pen / Freehand
// (mouse + tablet pressure through CDP pen events), gradients (linear / radial / freeform / pattern, on-canvas handles), blend modes, glow,
// depth haze, 2D camera parallax, bloom / rays / fog / grain / vignette / grade, moods, palette tools, the campfire benchmark, speed.
// Real mouse / keyboard / select / slider events. Run: cd tooner2 && (npx vite --port 5200 &) ; NODE_PATH=/opt/node-tools/node_modules node tests/browser/stage1.cjs
// SHOTS=docs/shots/stage1 writes screenshots; REF=<reference png> adds the side-by-side benchmark sheet.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const URL = process.env.URL || "http://localhost:5200/", SHOTS = process.env.SHOTS || "";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
const num = (v) => Math.round(v * 10) / 10;
const cd = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hexv = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  await p.addInitScript(() => { try { localStorage.setItem("t2.sections", JSON.stringify({ "la-sun": true, "la-setups": true, "la-lights": true, "la-moods": true, "la-air": true, "la-finish": true, "la-palette": true })); } catch { /* fine */ } });      // Look & Light sections open (they fold since the lights fix)
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("dialog", (d) => d.accept());
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  await p.evaluate(() => { window.__t2NoPicker = true; });
  const S = (f, a) => p.evaluate(f, a);
  const st = () => S(() => { const s = window.__t2.useApp.getState(); return { sel: s.selection, n: Object.keys(s.doc.scene.nodes).length, root: s.doc.scene.root, past: s.history.past.length, tool: s.tool, mode: s.mode }; });
  const node = (id) => S((i) => window.__t2.useApp.getState().doc.scene.nodes[i], id);
  const lastNode = async () => { const s = await st(); return node(s.root[s.root.length - 1]); };
  const w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  const probe = (pts) => S((q) => window.__t2.probe(q), pts);
  const setFill = (c) => S((v) => window.__t2.useApp.setState({ fillColor: v }), c);
  const reset = () => S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [] } }); window.__t2.useApp.setState({ selection: [] }); });
  const click = async (x, y) => { await p.mouse.click(...(await w2c(x, y))); await p.waitForTimeout(40); };
  const drag = async (a, z, steps = 8) => { await p.mouse.move(...(await w2c(...a))); await p.mouse.down(); await p.mouse.move(...(await w2c(...z)), { steps }); await p.mouse.up(); await p.waitForTimeout(60); };
  const toMode = async (m) => { if ((await st()).mode === m) return; await p.click(`button[data-mode="${m}"]`); await p.waitForFunction((x) => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === x, m); };
  // shapes are drawn with the Environment mode's Rectangle tool (real drag), then we return to the mode we were in
  const rect = async (x0, y0, x1, y1, color) => { const back = (await st()).mode; await toMode("environment"); await setFill(color); await p.keyboard.press("r"); await drag([x0, y0], [x1, y1]); await p.keyboard.press("v"); const n = await lastNode(); await toMode(back); return n; };
  const sliderClick = async (loc, f) => { await loc.scrollIntoViewIfNeeded(); const bb = await loc.boundingBox(); await p.mouse.click(bb.x + bb.width * f, bb.y + bb.height / 2); await p.waitForTimeout(30); };
  await p.keyboard.press("Home");

  // ===== (1) creating a shape: live preview + frame on the overlay, no flicker, the document only changes on release
  await setFill("#ff5a1f"); await p.keyboard.press("r");
  const n0 = (await st()).n;
  await p.mouse.move(...(await w2c(400, 300))); await p.mouse.down();
  let liveOk = 0, docUnchanged = true, steps = 0;
  for (let i = 1; i <= 12; i++) {
    const x = 400 + i * 25, y = 300 + i * 15;
    await p.mouse.move(...(await w2c(x, y)));
    await p.waitForTimeout(30);
    const mid = await S(([a, c]) => window.__t2.probeOverlay(a, c), [(400 + x) / 2, (300 + y) / 2]);
    if (mid[3] > 200 && cd(mid, hexv("#ff5a1f")) < 40) liveOk++;
    if ((await st()).n !== n0) docUnchanged = false;
    steps++;
  }
  const frameLabel = await S(() => { const c = document.querySelector(".t2-overlay"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let blue = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 120 && d[i + 1] > 140 && d[i + 2] > 230 && d[i + 3] > 200) blue++; return blue; });
  await p.mouse.up(); await p.waitForTimeout(16);
  ok(liveOk === steps, `(1) while dragging a new rectangle the live shape is drawn on every one of ${steps} mouse moves (${liveOk}/${steps}); it never disappears`);
  ok(docUnchanged, "(1) the document is not changed (no temporary shape) until the mouse is released");
  ok(frameLabel > 100, `(1) a blue frame with corner handles is shown around the shape being drawn (${frameLabel} frame pixels)`);
  const made = await lastNode();
  ok((await st()).n === n0 + 1 && Math.abs(made.geom.w - 300) < 2, `(1) on release the rectangle is created (${num(made.geom.w)} x ${num(made.geom.h)})`);
  const pix = await probe([[made.t.x, made.t.y]]);
  ok(cd(pix[0], hexv("#ff5a1f")) < 30, "(1) the very next GPU frame already shows the new shape (rasterised on the spot, not after a worker round trip)");
  // edit: typing a new width is visible in the next frame too
  const syncBefore = await S(() => window.__t2.renderer().prof.syncJobs + (window.__t2.renderer().prof.gpuJobs || 0));      // drawn on the spot: CPU (sync) or GPU
  const wField = p.locator(".t2-inspector label.prop", { hasText: /^Width/ }).locator("input");
  await wField.click({ clickCount: 3 }); await p.keyboard.type("500"); await p.waitForTimeout(16);
  const edgePix = await probe([[made.t.x + 240, made.t.y]]);
  ok(cd(edgePix[0], hexv("#ff5a1f")) < 30 && (await S(() => window.__t2.renderer().prof.syncJobs + (window.__t2.renderer().prof.gpuJobs || 0))) > syncBefore, "(1) typing width 500: the wider shape is drawn in the next frame (no blank frame while it rasterises)");

  // ===== (2) Pen: click = corner, drag = smooth, click the first point = close; Enter finishes an open path; Backspace removes the last point
  await reset(); await setFill("#3fa3a0");
  await p.keyboard.press("p");
  ok((await st()).tool === "pen", "(2) P picks the Pen tool");
  await click(300, 300);
  await p.mouse.move(...(await w2c(500, 250))); await p.mouse.down(); await p.mouse.move(...(await w2c(600, 250)), { steps: 5 }); await p.mouse.up();
  await click(550, 500);
  await p.mouse.move(...(await w2c(310, 305)), { steps: 3 });
  const closeHint = await S(() => window.__t2.probeOverlay(300, 300));
  await click(300, 300);
  let pen = await lastNode();
  ok(pen && pen.geom.type === "bezier" && pen.geom.closed && pen.geom.nodes.length === 3, `(2) three clicks (one dragged) + a click on the first point make a closed pen shape (${pen && pen.geom.nodes.length} nodes)`);
  ok(pen && Math.abs(pen.geom.nodes[1].ox - 100) < 2 && Math.abs(pen.geom.nodes[1].ix + 100) < 2, `(2) the dragged point got smooth, opposite handles (out ${pen && num(pen.geom.nodes[1].ox)}, in ${pen && num(pen.geom.nodes[1].ix)})`);
  ok(closeHint[0] > 200 && closeHint[1] > 180 && closeHint[2] < 120, "(2) hovering the first point highlights it (close hint)");
  ok(pen && pen.fill && pen.fill.color === "#3fa3a0", "(2) a closed pen shape is filled with the current colour");
  await p.keyboard.press("p");
  await click(700, 300); await click(800, 400); await click(900, 300); await click(1000, 420);
  await p.keyboard.press("Backspace"); await p.keyboard.press("Enter");
  pen = await lastNode();
  ok(pen.geom.type === "bezier" && !pen.geom.closed && pen.geom.nodes.length === 3 && pen.fill === null && pen.stroke, "(2) four clicks, Backspace, Enter: an open path of 3 points drawn as a stroke");
  ok((await st()).n === 2, "(2) Backspace did not delete the selected shape while a path was being drawn (the pen got the key)");

  // ===== (3) Curve pen: smooth through the clicks, Alt+click = corner
  await p.keyboard.press("Shift+P");
  ok((await st()).tool === "curve", "(3) Shift+P picks the Curve pen");
  for (const [x, y] of [[300, 700], [450, 600], [600, 720]]) await click(x, y);
  await p.keyboard.down("Alt"); await click(750, 600); await p.keyboard.up("Alt");
  await click(900, 700); await p.keyboard.press("Enter");
  const cv = await lastNode();
  const smooth = cv.geom.nodes[1], corner = cv.geom.nodes[3];
  ok(cv.geom.type === "bezier" && cv.geom.nodes.length === 5, "(3) five clicks + Enter = a 5-point curve");
  ok(Math.hypot(smooth.ox, smooth.oy) > 20 && Math.abs(smooth.ox + smooth.ix) < 0.01 && corner.ox === 0 && corner.ix === 0, "(3) normal clicks are smooth points (opposite handles), the Alt+click point is a corner (no handles)");

  // ===== (4) Freehand: mouse loop -> a closed smooth shape with few nodes
  await reset(); await setFill("#f6c35b");
  await p.keyboard.press("n");
  const cx = 800, cy = 500;
  await p.mouse.move(...(await w2c(cx + 150, cy))); await p.mouse.down();
  for (let i = 1; i <= 60; i++) { const a = (i / 60) * Math.PI * 2; await p.mouse.move(...(await w2c(cx + 150 * Math.cos(a) + (i % 3) - 1, cy + 110 * Math.sin(a)))); }
  await p.mouse.up(); await p.waitForTimeout(60);
  const fh = await lastNode();
  ok(fh && fh.geom.type === "bezier" && fh.geom.closed && fh.fill, `(4) a freehand loop ending at its start becomes a closed filled shape ("${fh && fh.name}")`);
  ok(fh && fh.geom.nodes.length < 20, `(4) 60 mouse samples were fitted to ${fh && fh.geom.nodes.length} smooth curve nodes`);

  // ===== (5) Freehand with a TABLET: CDP pen events with pressure (force) -> the brush width follows the pressure
  const cdp = await ctx.newCDPSession(p);
  const penStroke = async (y, force) => {
    const pts = []; for (let i = 0; i <= 30; i++) pts.push(await w2c(400 + i * 20, y));
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: pts[0][0], y: pts[0][1], pointerType: "pen", force: 0 });
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: pts[0][0], y: pts[0][1], button: "left", clickCount: 1, pointerType: "pen", force });
    for (const q of pts.slice(1)) await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: q[0], y: q[1], button: "left", buttons: 1, pointerType: "pen", force });
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: pts[30][0], y: pts[30][1], button: "left", clickCount: 1, pointerType: "pen", force: 0 });
    await p.waitForTimeout(80);
    return lastNode();
  };
  const light = await penStroke(250, 0.15), heavy = await penStroke(450, 1.0);
  const hgt = (n) => { const ys = n.geom.nodes.map((q) => q.y); return Math.max(...ys) - Math.min(...ys); };
  ok(light.name === "Brush stroke" && heavy.name === "Brush stroke", "(5) tablet pen strokes become filled brush strokes");
  ok(hgt(heavy) > hgt(light) * 3, `(5) pen pressure sets the width: light stroke ${num(hgt(light))} units thick, heavy stroke ${num(hgt(heavy))}`);

  // ===== (6) gradients: linear / radial / freeform / pattern, on-canvas handles with the Gradient tool (G)
  await reset();
  const g = await rect(300, 200, 700, 600, "#204080");
  await click(500, 400);
  await p.locator(".fill-type").selectOption("linear"); await p.waitForTimeout(30);
  let px = await probe([[500, 220], [500, 580]]);
  ok(cd(px[0], px[1]) > 80, `(6) Fill type "linear": top and bottom of the shape differ (${px[0].slice(0, 3)} vs ${px[1].slice(0, 3)})`);
  const pastG = (await st()).past;
  await p.keyboard.press("g");
  await drag([500, 600], [700, 400], 6);      // drag the end handle (bottom centre) to the right edge
  let gn = await node(g.id);
  ok(Math.abs(gn.fill.x1 - 200) < 3 && Math.abs(gn.fill.y1) < 3 && (await st()).past === pastG + 1, `(6) dragging the gradient's end handle moves it (now ${num(gn.fill.x1)}, ${num(gn.fill.y1)} in the shape) in one undo step`);
  await drag([320, 400], [680, 400], 6);      // drag on the shape (not a handle): a new linear gradient left -> right
  gn = await node(g.id);
  ok(Math.abs(gn.fill.x0 + 180) < 3 && Math.abs(gn.fill.x1 - 180) < 3, "(6) dragging across the shape with G draws a new gradient direction");
  await p.keyboard.press("v"); await click(500, 400);
  await p.locator(".fill-type").selectOption("radial"); await p.waitForTimeout(30);
  px = await probe([[500, 400], [310, 210]]);
  ok(cd(px[0], px[1]) > 60, "(6) radial: centre and corner differ");
  await p.locator(".fill-type").selectOption("freeform"); await p.waitForTimeout(30);
  await setFill("#ff3030"); await p.keyboard.press("g"); await click(500, 400);
  gn = await node(g.id);
  px = await probe([[500, 400]]);
  ok(gn.fill.type === "freeform" && gn.fill.points.length === 4 && px[0][0] > 150, `(6) freeform: a click with G adds a red colour point (${gn.fill.points.length} points) and the area around it turns red`);
  await p.keyboard.press("v"); await click(500, 400);
  await p.locator(".fill-type").selectOption("pattern"); await p.waitForTimeout(30);
  const row = await probe(Array.from({ length: 400 }, (_, i) => [320 + (i % 20) * 18, 220 + Math.floor(i / 20) * 18]));
  const lum = row.map((q) => q[0] + q[1] + q[2]), spread = Math.max(...lum) - Math.min(...lum);
  ok(spread > 200, `(6) pattern (dots): pixels over the shape alternate ink / paper (brightness spread ${spread})`);

  // ===== (7) blend modes (exact maths on the GPU) + glow
  await reset();
  const bot = await rect(300, 300, 700, 700, "#ff8040"), top = await rect(400, 400, 600, 600, "#808080");
  await click(500, 500);
  const blendAt = async (mode) => { await p.locator(".blend-sel").selectOption(mode); await p.waitForTimeout(20); return (await probe([[500, 500]]))[0]; };
  const mul = await blendAt("multiply"), scr = await blendAt("screen"), ovl = await blendAt("overlay"), nrm = await blendAt("normal");
  ok(cd(mul, [128, 64, 32]) < 6, `(7) multiply: #808080 over #ff8040 = ${mul.slice(0, 3)} (expected 128,64,32)`);
  ok(cd(scr, [255, 192, 160]) < 6, `(7) screen = ${scr.slice(0, 3)} (expected 255,192,160)`);
  ok(cd(ovl, [255, 129, 64]) < 8, `(7) overlay = ${ovl.slice(0, 3)} (expected 255,129,64)`);
  ok(cd(nrm, [128, 128, 128]) < 4, "(7) back to normal");
  const out0 = (await probe([[610, 500]]))[0];
  await p.locator(".glow-on").check(); await p.waitForTimeout(40); await S(() => window.__t2.idle());
  const out1 = (await probe([[610, 500]]))[0];
  ok(out1[0] + out1[1] + out1[2] > out0[0] + out0[1] + out0[2] + 30, `(7) glow on: just outside the shape gets brighter (${out0.slice(0, 3)} -> ${out1.slice(0, 3)})`);

  // ===== (8) depth haze (Look mode slider) + depth slider in the inspector
  await reset();
  const near = await rect(300, 300, 500, 500, "#102040"), far = await rect(700, 300, 900, 500, "#102040");
  await click(800, 400);
  await sliderClick(p.locator(".depth-slider input"), 0.3);
  const farDepth = (await node(far.id)).depth;
  ok(farDepth > 0.1 && farDepth < 0.6, `(8) clicking the inspector's depth slider sets depth ${num(farDepth * 100) / 100}`);
  await p.click('button[data-mode="look"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "look");
  await sliderClick(p.locator('[data-k="haze"] input'), 0.8);
  px = await probe([[400, 400], [800, 400]]);
  const hazeC = hexv(await S(() => window.__t2.useApp.getState().doc.scene.look.haze.color));
  ok(cd(px[1], hazeC) < cd(px[0], hazeC) - 40 && cd(px[0], [16, 32, 64]) < 6, `(8) haze strength ${num(await S(() => window.__t2.useApp.getState().doc.scene.look.haze.strength))}: the far shape moves toward the haze colour (${px[1].slice(0, 3)}), the main-plane one keeps its colour (${px[0].slice(0, 3)})`);

  // ===== (9) 2D camera parallax (Camera mode slider)
  await reset();
  const sky = await rect(200, 200, 300, 300, "#00ff00"), main = await rect(900, 200, 1000, 300, "#ff0000");
  await S(([a, c]) => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.setScene({ ...sc, nodes: { ...sc.nodes, [a]: { ...sc.nodes[a], depth: 0 }, [c]: { ...sc.nodes[c], depth: 1 } } }, "depths"); }, [sky.id, main.id]);
  await toMode("camera");
  await sliderClick(p.locator('[data-k="camX"] input'), 0.5 + 0.125);      // ~ +200
  const camX = await S(() => window.__t2.useApp.getState().doc.scene.camera.x);
  px = await probe([[250, 250], [950 - camX, 250], [950, 250]]);
  ok(Math.abs(camX) > 100, `(9) the Camera mode Pan X slider moved the camera (x = ${camX})`);
  ok(cd(px[0], [0, 255, 0]) < 10 && cd(px[1], [255, 0, 0]) < 10 && cd(px[2], [255, 0, 0]) > 50, `(9) parallax: the depth-0 shape stays (fixed to the frame), the depth-1 shape moved by ${camX} units`);
  // hit testing follows the camera: a click on the moved shape selects it
  await click(950 - camX, 250);
  ok((await st()).sel[0] === main.id, "(9) clicking where the depth-1 shape is drawn now selects it (picking follows the camera)");
  await p.locator(".cam-reset").click();

  // ===== (10) post effects: bloom, rays, fog, grain, vignette, grade (Look mode), moods, presets
  await toMode("look");
  await reset();
  await S(() => { const s = window.__t2.useApp.getState(); s.setScene({ ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#203050" } }, "bg"); });
  await rect(940, 520, 980, 560, "#ffffff");
  const base = await probe([[960, 575], [100, 100], [960, 540], [960, 1050], [300, 300]]);
  const clickSlider = (k, f) => sliderClick(p.locator(`[data-k="${k}"] input`), f);
  await clickSlider("bloom", 0.6);
  let px2 = await probe([[960, 575]]);
  ok(px2[0][0] > base[0][0] + 10, `(10) bloom: the area around the white square glows (${base[0].slice(0, 3)} -> ${px2[0].slice(0, 3)})`);
  await clickSlider("bloom", 0); await clickSlider("vignette", 0.9);
  px2 = await probe([[100, 100], [960, 540]]);
  ok(px2[0][0] + px2[0][1] + px2[0][2] < base[1][0] + base[1][1] + base[1][2] - 30, `(10) vignette: the frame corner gets darker (${base[1].slice(0, 3)} -> ${px2[0].slice(0, 3)})`);
  await clickSlider("vignette", 0); await clickSlider("fog", 0.9);
  px2 = await probe([[960, 1050], [960, 100]]);
  ok(cd(px2[0], hexv("#c8d8f0")) < cd(base[3], hexv("#c8d8f0")) - 60 && cd(px2[1], base[1]) < 12, "(10) fog: the bottom of the frame turns misty, the top stays clear");
  await clickSlider("fog", 0); await clickSlider("grain", 0.8);
  const strip = await probe(Array.from({ length: 30 }, (_, i) => [300 + i * 3.3, 300]));
  const lv = strip.map((q) => q[0] + q[1] + q[2]); const gs = Math.max(...lv) - Math.min(...lv);
  ok(gs > 15, `(10) grain: a flat area now varies pixel to pixel (spread ${gs})`);
  await clickSlider("grain", 0); await clickSlider("saturation", 0);
  px2 = await probe([[300, 300]]);
  ok(Math.abs(px2[0][0] - px2[0][2]) < 8, `(10) saturation -1: the blue background turns grey (${px2[0].slice(0, 3)})`);
  await p.locator('button[data-preset="clean-flat"]').click(); await p.waitForTimeout(30);
  const L0 = await S(() => window.__t2.useApp.getState().doc.scene.look);
  ok(L0.bloom.strength === 0 && L0.grain.amount === 0 && L0.grade.saturation === 0, "(10) 'Clean flat' render preset turns all finishing effects off");
  // rays: a bright light at the rays' source point streaks outward
  const sun = await rect(1400, 176, 1480, 256, "#ffffff");
  const r0 = await probe([[1440, 420]]);
  await clickSlider("rays", 0.8);
  const r1 = await probe([[1440, 420]]);
  ok(r1[0][0] + r1[0][1] + r1[0][2] > r0[0][0] + r0[0][1] + r0[0][2] + 20, `(10) light rays: below the bright light the air lights up (${r0[0].slice(0, 3)} -> ${r1[0].slice(0, 3)})`);
  await clickSlider("rays", 0);
  await S((id) => { const s = window.__t2.useApp.getState(), sc = s.doc.scene, nodes = { ...sc.nodes }; delete nodes[id]; s.setScene({ ...sc, nodes, root: sc.root.filter((x) => x !== id) }, "rm"); }, sun.id);
  await p.locator('button[data-mood="campfire-night"]').click(); await p.waitForTimeout(40);
  const mood = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; return { bg: sc.frame.bg, bloom: sc.look.bloom.strength, pal: sc.palette }; });
  ok(mood.bg === "#0f1d3d" && mood.bloom > 0 && mood.pal.includes("#ffb347"), "(10) the 'Campfire night' mood sets background, bloom / haze / grain / vignette and its palette in one click");
  await p.keyboard.press("Control+z");
  ok((await S(() => window.__t2.useApp.getState().doc.scene.frame.bg)) !== "#0f1d3d", "(10) a mood is one undo step (Ctrl+Z restores the previous look)");
  await p.keyboard.press("Control+Shift+z");

  // ===== (11) palette tools: harmony, extract, swap
  await reset();
  await rect(200, 200, 900, 700, "#c03030"); await rect(1000, 200, 1100, 300, "#30c030");
  await p.locator(".harmony-sel").selectOption("triadic"); await p.locator(".make-harmony").click();
  let pal = await S(() => window.__t2.useApp.getState().doc.scene.palette);
  ok(pal.length >= 6, `(11) harmony "triadic" makes a palette of ${pal.length} colours`);
  await p.locator(".extract").click();
  pal = await S(() => window.__t2.useApp.getState().doc.scene.palette);
  ok(pal.includes("#c03030"), "(11) 'Extract palette from the scene' finds the big red shape's colour (" + pal.join(" ") + ")");
  await p.locator(".make-harmony").click(); await p.locator(".swap").click();
  const used = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; return Object.values(sc.nodes).map((n) => n.fill.color); });
  pal = await S(() => window.__t2.useApp.getState().doc.scene.palette);
  ok(used.every((c) => pal.includes(c)), "(11) 'Apply palette to the scene' recolours every shape with palette colours");

  // ===== (12) save: version 2 file with look + camera
  const [dl] = await Promise.all([p.waitForEvent("download"), p.keyboard.press("Control+s")]);
  const file = path.join(os.tmpdir(), "t2s1-" + Date.now() + ".t2.json"); await dl.saveAs(file);
  const j = JSON.parse(fs.readFileSync(file, "utf8"));
  ok(j.version >= 2 && j.scene.look && j.scene.camera && Array.isArray(j.scene.palette), "(12) the saved file is version 2+ with look, camera and palette");

  // ===== (13) the campfire benchmark + speed
  await toMode("environment");
  await reset(); if (!(await p.locator("button.sample2").count())) await p.click('[data-sec="samples"] .sec-head');
  await p.locator("button.sample2").click(); await S(() => window.__t2.idle()); await p.waitForTimeout(200); await S(() => window.__t2.idle());
  await p.keyboard.press("Home"); await p.waitForTimeout(200);
  const perf = await S(() => { const R = window.__t2.renderer(), s = window.__t2.useApp.getState(), el = document.querySelector(".t2-viewport"); const T = []; for (let i = 0; i < 12; i++) { const t0 = performance.now(); R.render(s.doc.scene, { ...s.view, cx: s.view.cx + i * 0.3 }, el.clientWidth, el.clientHeight, 1); T.push(performance.now() - t0); } T.sort((a, b) => a - b); return { ms: T[6], calls: R.stats.calls, post: R.stats.post, n: R.stats.items }; });
  console.log(`     PERF campfire benchmark (${perf.n} shapes, post effects ${perf.post ? "on" : "off"}): renderer CPU ${num(perf.ms)} ms per frame, ${perf.calls} draw calls`);
  ok(perf.post && perf.ms < 10, `(13) the benchmark scene with bloom / grain / vignette needs ${num(perf.ms)} ms of CPU per frame`);
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    const vb = await p.locator(".t2-viewport").boundingBox();
    const fr = await S(() => { const a = window.__t2.worldToClient(0, 0), c = window.__t2.worldToClient(1920, 1080); return [a[0], a[1], c[0], c[1]]; });
    await p.screenshot({ path: path.join(SHOTS, "campfire-tooner2.png"), clip: { x: fr[0], y: fr[1], width: fr[2] - fr[0], height: fr[3] - fr[1] } });
    await p.screenshot({ path: path.join(SHOTS, "app-campfire.png") });
  }
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
