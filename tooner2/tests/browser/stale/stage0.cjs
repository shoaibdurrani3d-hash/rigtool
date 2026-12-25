// Tooner 2 Stage 0: real mouse / keyboard / file events in headless Chromium against the dev server (or a build: URL=http://localhost:5201/).
// Run: cd tooner2 && (npx vite --port 5200 &) ; NODE_PATH=/opt/node-tools/node_modules node tests/browser/stage0.cjs      SHOTS=docs/shots/stage0 writes screenshots.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const URL = process.env.URL || "http://localhost:5200/", SHOTS = process.env.SHOTS || "";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
const num = (v) => Math.round(v * 10) / 10;
// JSON with sorted keys: the same document compares equal whatever the key order
const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((q) => [q, x[q]])) : x));

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("dialog", (d) => d.accept());
  const requests = [];
  p.on("request", (r) => requests.push(r.url()));
  const T0 = Date.now();
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const bootMs = Date.now() - T0;
  await p.evaluate(() => { window.__t2NoPicker = true; });
  const S = (f) => p.evaluate(f);
  const st = () => S(() => { const s = window.__t2.useApp.getState(); return { sel: s.selection, n: Object.keys(s.doc.scene.nodes).length, root: s.doc.scene.root, view: s.view, mode: s.mode, tool: s.tool, past: s.history.past.length }; });
  const node = (id) => S(`window.__t2.useApp.getState().doc.scene.nodes[${JSON.stringify(id)}]`);
  const w2c = (x, y) => S(`window.__t2.worldToClient(${x}, ${y})`);
  const c2w = (x, y) => S(`window.__t2.clientToWorld(${x}, ${y})`);
  const vpBox = await p.locator(".t2-viewport").boundingBox();
  const drag = async (a, z, o = {}) => { await p.mouse.move(a[0], a[1]); await p.mouse.down({ button: o.button || "left" }); await p.mouse.move(z[0], z[1], { steps: o.steps || 8 }); if (o.before) await o.before(); await p.mouse.up({ button: o.button || "left" }); await p.waitForTimeout(80); };

  // ---- (1) boot: only the Environment mode is loaded
  const chunk = (name) => requests.some((u) => new RegExp(`/(src/modes/)?${name}[^/]*\\.(tsx|js)`).test(u));
  ok(errors.length === 0, `(1) the app boots without errors (${bootMs} ms to ready in headless Chromium)`);
  ok(chunk("environment") && !["character", "animate", "vfx", "camera", "export", "look"].some(chunk), "(1) at start only the Environment mode code was loaded (no Character / Animate / VFX / Camera / Export / Look code requested)");
  ok((await S(() => window.__t2.loadedModes())).join() === "environment", "(1) mode registry: loaded = [environment]");

  // ---- (2) create shapes with real keys + drags
  await p.keyboard.press("r");
  ok((await st()).tool === "rect", "(2) R picks the Rectangle tool");
  const a0 = await w2c(300, 300), a1 = await w2c(500, 420);
  await drag(a0, a1);
  let s = await st();
  const r1 = await node(s.sel[0]);
  ok(s.n === 1 && r1 && r1.geom.type === "rect" && Math.abs(r1.geom.w - 200) < 3 && Math.abs(r1.geom.h - 120) < 3 && Math.abs(r1.t.x - 400) < 3, `(2) dragging made a 200 x 120 rectangle centred at 400,360 (got ${r1 && num(r1.geom.w)} x ${r1 && num(r1.geom.h)} at ${r1 && num(r1.t.x)},${r1 && num(r1.t.y)})`);
  await p.keyboard.press("e"); await drag(await w2c(800, 300), await w2c(1000, 500));
  await p.keyboard.press("y"); await drag(await w2c(1300, 400), await w2c(1400, 400));
  await p.keyboard.press("s"); await drag(await w2c(600, 750), await w2c(680, 750));
  s = await st();
  const kinds = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; return sc.root.map((id) => sc.nodes[id].geom.type + (sc.nodes[id].geom.star ? "*" : "")); });
  ok(s.n === 4 && kinds.join() === "rect,ellipse,polygon,polygon*", "(2) E / Y / S + drag made an ellipse, a polygon and a star (" + kinds.join(", ") + ")");
  ok(s.past === 4, "(2) every created shape is one undo step (" + s.past + ")");
  await p.keyboard.press("v");

  // ---- (3) select, shift-toggle, marquee, move, cancel with Esc, undo / redo
  const idR = s.root[0], idE = s.root[1];
  await p.mouse.click(...(await w2c(400, 360)));
  ok((await st()).sel.join() === idR, "(3) click on the rectangle selects it");
  await p.keyboard.down("Shift"); await p.mouse.click(...(await w2c(900, 400))); await p.keyboard.up("Shift");
  ok((await st()).sel.length === 2, "(3) Shift+click adds the ellipse");
  await p.mouse.click(...(await w2c(1700, 950)));
  ok((await st()).sel.length === 0, "(3) click on empty space clears the selection");
  await drag(await w2c(250, 250), await w2c(1050, 550));
  ok((await st()).sel.length === 2, "(3) a marquee drag over empty space selects the rectangle and the ellipse");
  const before = await node(idR), past0 = (await st()).past;
  await drag(await w2c(400, 360), await w2c(500, 410), { steps: 12 });
  const moved = await node(idR), movedE = await node(idE);
  ok(Math.abs(moved.t.x - before.t.x - 100) < 2 && Math.abs(moved.t.y - before.t.y - 50) < 2 && Math.abs(movedE.t.x - 900 - 100) < 2, `(3) dragging moves both selected shapes by the mouse distance (+${num(moved.t.x - before.t.x)}, +${num(moved.t.y - before.t.y)})`);
  ok((await st()).past === past0 + 1, "(3) the whole drag is ONE undo step");
  await drag(await w2c(500, 410), await w2c(700, 600), { before: () => p.keyboard.press("Escape") });
  ok(Math.abs((await node(idR)).t.x - moved.t.x) < 0.01, "(3) Esc during a drag cancels it (shape back where it was)");
  await p.keyboard.press("Control+z");
  ok(Math.abs((await node(idR)).t.x - before.t.x) < 0.01, "(3) Ctrl+Z undoes the move");
  await p.keyboard.press("Control+Shift+z");
  ok(Math.abs((await node(idR)).t.x - moved.t.x) < 0.01, "(3) Ctrl+Shift+Z redoes it");

  // ---- (4) context-sensitive inspector, typing a value
  await p.mouse.click(...(await w2c(1700, 950)));
  ok((await p.getAttribute(".t2-inspector", "data-context")) === "scene", "(4) nothing selected: the inspector shows the Scene panel");
  await p.mouse.click(...(await w2c(500, 410)));
  ok((await p.getAttribute(".t2-inspector", "data-context")) === "shape", "(4) a shape selected: the inspector shows the Shape panel");
  const xField = p.locator(".t2-inspector label.prop", { hasText: /^X/ }).locator("input");
  const pastBefore = (await st()).past;
  await xField.click({ clickCount: 3 }); await p.keyboard.type("777");
  ok(Math.abs((await node(idR)).t.x - 777) < 0.01, "(4) typing 777 into X moves the shape to x = 777");
  ok((await st()).past === pastBefore + 1, "(4) typing the digits is merged into one undo step (" + ((await st()).past - pastBefore) + ")");
  await p.locator(".t2-viewport").click({ position: { x: 5, y: 5 } });

  // ---- (5) pan (middle drag, Space + drag), zoom at the cursor (wheel)
  let v0 = (await st()).view;
  await drag([vpBox.x + 600, vpBox.y + 400], [vpBox.x + 400, vpBox.y + 300], { button: "middle" });
  let v1 = (await st()).view;
  ok(Math.abs((v1.cx - v0.cx) * v0.zoom - 200) < 2 && Math.abs((v1.cy - v0.cy) * v0.zoom - 100) < 2, "(5) middle-button drag pans the view by the mouse distance");
  await p.keyboard.down("Space"); await drag([vpBox.x + 400, vpBox.y + 300], [vpBox.x + 600, vpBox.y + 400]); await p.keyboard.up("Space");
  v0 = (await st()).view;
  ok(Math.abs(v0.cx - (v1.cx - 200 / v1.zoom)) < 2, "(5) Space + left drag pans too");
  const at = [vpBox.x + 300, vpBox.y + 250], w0 = await c2w(...at);
  await p.mouse.move(...at); await p.mouse.wheel(0, -400); await p.waitForTimeout(150);
  const w1 = await c2w(...at); v1 = (await st()).view;
  ok(v1.zoom > v0.zoom * 1.5 && Math.hypot(w1[0] - w0[0], w1[1] - w0[1]) < 1, `(5) wheel zooms in (${num(v0.zoom * 100)}% -> ${num(v1.zoom * 100)}%) keeping the point under the cursor fixed`);
  await p.keyboard.press("Home");

  // ---- (6) modes: lazy load, leave = deactivate, shortcut switch
  await p.click('button[data-mode="character"]');
  await p.waitForFunction(() => window.__t2.useApp.getState().mode === "character" && window.__t2.useApp.getState().modeReady);
  const log1 = await S(() => window.__t2.modeLog.map((m) => ({ ...m })));
  ok(chunk("character") && (await S(() => window.__t2.loadedModes())).join() === "environment,character", "(6) clicking Character loads its code only now (loaded: environment, character)");
  await p.keyboard.press("Control+1");
  await p.waitForFunction(() => window.__t2.useApp.getState().mode === "environment" && window.__t2.useApp.getState().modeReady);
  const log2 = await S(() => window.__t2.modeLog.map((m) => ({ ...m })));
  const back = log2[log2.length - 1];
  ok(back.id === "environment" && !back.first, `(6) Ctrl+1 goes back to Environment without loading it again (${num(back.ms)} ms)`);
  const firstChar = log1[log1.length - 1];
  for (const k of [2, 3, 4, 5, 6, 7]) { await p.keyboard.press("Control+" + k); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); }
  const all = await S(() => window.__t2.loadedModes());
  ok(all.length === 7, "(6) Ctrl+2 .. Ctrl+7 reach all 7 modes (" + all.join(", ") + ")");
  const sw = (await S(() => window.__t2.modeLog.filter((m) => !m.first).map((m) => m.ms)));
  console.log(`     mode switch: first load of Character ${num(firstChar.ms)} ms, later switches max ${num(Math.max(...sw))} ms (${URL})`);
  await p.keyboard.press("Control+1"); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);

  // ---- (7) customisable shortcuts (real keys in the dialog)
  await p.keyboard.press("F1");
  ok(await p.locator(".t2-dialog.shortcuts").isVisible(), "(7) F1 opens the shortcuts dialog");
  await p.locator('.krow[data-action="duplicate"] button').click(); await p.keyboard.press("Shift+D");
  ok((await p.locator('.krow[data-action="duplicate"] button').innerText()) === "Shift+D", "(7) Duplicate rebound to Shift+D by pressing the keys");
  await p.locator('.krow[data-action="tool.environment.rect"] button').click(); await p.keyboard.press("e");
  const ell = await p.locator('.krow[data-action="tool.environment.ellipse"] button').innerText();
  ok((await p.locator('.krow[data-action="tool.environment.rect"] button').innerText()) === "E" && ell === "—", "(7) giving E to the Rectangle tool takes it away from the Ellipse tool (conflict resolved, ellipse now: " + ell + ")");
  await p.keyboard.press("Escape");
  await p.mouse.click(...(await w2c(777, 410)));
  const n0 = (await st()).n;
  await p.keyboard.press("Shift+D");
  ok((await st()).n === n0 + 1, "(7) Shift+D now duplicates the selected shape");
  await p.keyboard.press("e");
  ok((await st()).tool === "rect", "(7) E now picks the Rectangle tool");
  const saved = await S(() => localStorage.getItem("t2.keymap"));
  ok(/Shift\+D/.test(saved || ""), "(7) the custom keymap is saved (localStorage t2.keymap)");
  await p.keyboard.press("F1"); await p.locator(".t2-dialog button", { hasText: "Reset all" }).click(); await p.keyboard.press("Escape");
  await p.keyboard.press("v");

  // ---- (8) save + open (real Ctrl+S download, real Ctrl+O file chooser)
  const before8 = canon(await S(() => window.__t2.useApp.getState().doc.scene));
  const [dl] = await Promise.all([p.waitForEvent("download"), p.keyboard.press("Control+s")]);
  const file = path.join(os.tmpdir(), "t2-test-" + Date.now() + ".t2.json");
  await dl.saveAs(file);
  const txt = fs.readFileSync(file, "utf8"), j = JSON.parse(txt);
  ok(j.format === "tooner2" && j.version === 3 && Object.keys(j.scene.nodes).length === (await st()).n, `(8) Ctrl+S saves the scene as open JSON (format tooner2 v3, ${Object.keys(j.scene.nodes).length} nodes, ${txt.length} bytes)`);
  await p.waitForTimeout(100);
  ok((await S(() => window.__t2.useApp.getState().dirty)) === false, "(8) after saving the document is clean");
  await p.keyboard.press("Control+Alt+n");
  ok((await st()).n === 0, "(8) Ctrl+Alt+N starts a new empty scene");
  const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.keyboard.press("Control+o")]);
  await fc.setFiles(file); await p.waitForTimeout(300);
  ok(canon(await S(() => window.__t2.useApp.getState().doc.scene)) === before8, "(8) Ctrl+O re-opens the file: the scene is exactly the same");

  // ---- (9) speed: the sample + 1000 shapes, real middle-button pan, measured frame by frame
  if (!(await p.locator("button.sample").count())) await p.click('[data-sec="samples"] .sec-head');      // Stage 2 round 3: samples live in a folded section
  await p.click("button.sample"); await p.click("button.stress");
  await S(() => window.__t2.idle()); await p.waitForTimeout(200); await S(() => window.__t2.idle());
  const count = (await st()).n;
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, "2-sample-plus-1000-shapes.png") }); }
  const panFps = async () => {
    const box = await p.locator(".t2-viewport").boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    await S(() => { const tok = (window.__tok = {}); window.__frames = []; const f = (t) => { if (window.__tok !== tok) return; window.__frames.push(t); if (window.__frames.length < 3000) requestAnimationFrame(f); }; requestAnimationFrame(f); });
    await p.mouse.move(cx, cy); await p.mouse.down({ button: "middle" });
    for (let i = 0; i < 100; i++) await p.mouse.move(cx + 200 * Math.sin(i / 12), cy + 100 * Math.cos(i / 9));
    await p.mouse.up({ button: "middle" });
    return S(() => { window.__tok = null; const f = window.__frames, d = []; for (let i = 1; i < f.length; i++) d.push(f[i] - f[i - 1]); d.sort((a, b) => a - b); const el = document.querySelector(".t2-viewport"); return { n: d.length, med: d[d.length >> 1], p95: d[Math.floor(d.length * 0.95)], cpu: window.__t2.live.frameMs, drawn: window.__t2.live.drawn, calls: window.__t2.live.calls, w: el.clientWidth, h: el.clientHeight }; });
  };
  const big = await panFps();
  console.log(`     PERF pan, ${count} shapes, viewport ${big.w}x${big.h}: median frame ${num(big.med)} ms (${num(1000 / big.med)} fps), p95 ${num(big.p95)} ms; renderer CPU ${num(big.cpu)} ms per frame; ${big.drawn} quads in ${big.calls} draw call`);
  await p.setViewportSize({ width: 900, height: 600 }); await p.waitForTimeout(300); await S(() => window.__t2.idle());
  const small = await panFps();
  console.log(`     PERF pan, ${count} shapes, viewport ${small.w}x${small.h}: median frame ${num(small.med)} ms (${num(1000 / small.med)} fps)`);
  await p.setViewportSize({ width: 1600, height: 900 }); await p.waitForTimeout(300);
  ok(count >= 1000 && big.cpu < 8 && big.calls <= 2, `(9) ${count} shapes: the renderer needs ${num(big.cpu)} ms of CPU per frame; ${big.calls} draw calls (the whole scene in one, the frame border + dimmed outside in one) (budget for 60 fps: 16.7 ms)`);
  ok(small.med < 20, `(9) panning ${count} shapes runs at ${num(1000 / small.med)} fps in a ${small.w}x${small.h} viewport; ${num(1000 / big.med)} fps at ${big.w}x${big.h} (this container has NO GPU: the software rasteriser's cost grows with the viewport area, the CPU work does not)`);
  const cx = vpBox.x + vpBox.width / 2, cy = vpBox.y + vpBox.height / 2;
  const z0 = Date.now(); await p.mouse.move(cx, cy); await p.mouse.wheel(0, -500); await p.waitForTimeout(50); await S(() => window.__t2.idle());
  console.log(`     PERF zoom in x2 with ${count} shapes: re-rasterised in the workers in ${Date.now() - z0} ms (old bitmaps shown scaled meanwhile)`);
  const mem = await S(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1);
  console.log(`     MEMORY JS heap ${mem} MB with ${count} shapes`);
  ok(mem > 0 && mem < 300, `(9) JS memory ${mem} MB (target: whole app under 300 MB)`);
  // pixels: the frame shows the drawn art (not just the background colour)
  await p.keyboard.press("Home"); await p.waitForTimeout(200);
  const shot = await p.locator(".t2-viewport").screenshot();
  ok(shot.length > 20000, "(9) the viewport shows the scene (screenshot " + shot.length + " bytes)");
  if (SHOTS) {
    fs.writeFileSync(path.join(SHOTS, "3-viewport-fit.png"), shot);
    await p.keyboard.press("F1"); await p.waitForTimeout(150); await p.screenshot({ path: path.join(SHOTS, "4-shortcuts-dialog.png") }); await p.keyboard.press("Escape");
    await p.click('button[data-mode="character"]'); await p.waitForTimeout(300); await p.screenshot({ path: path.join(SHOTS, "5-character-mode-placeholder.png") });
  }
  ok(errors.length === 0, "no page errors during the whole run" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
