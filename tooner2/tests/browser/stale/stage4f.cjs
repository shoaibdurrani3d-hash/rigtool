// Tooner 2 animation A6: time + style effects and export - Posterize time (whole scene), Echo trail, Pixelate, Colour split, and Export as a
// PNG sequence (zip) and a WebM video. Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage4f.cjs
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true })).newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(80); await S(() => window.__t2.idle()); return S((q) => window.__t2.probe(q), pts); };
  const red = (px) => px[0] > 180 && px[1] < 120;
  const setMods = (mods) => S((m) => { const s = window.__t2.useApp.getState(); s.setScene({ ...s.doc.scene, mods: m }, "test mods"); }, mods);
  const frame = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  const box = { id: "B", kind: "shape", name: "Box", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 200, y: 540, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 100, h: 100 }, fill: { type: "solid", color: "#e03030" }, stroke: null };
  const anim = { fps: 24, frames: 48, tracks: { B: { "t.x": [{ f: 0, v: 200, i: "linear", o: "linear" }, { f: 24, v: 1400, i: "linear", o: "linear" }] } } };
  await S(([a, an]) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { B: a }, root: ["B"], anim: an, mods: undefined } }); }, [box, anim]);
  await p.keyboard.press("Home");
  await frame(3); let px = await probe([[350, 540], [200, 540]]); if (!px.length) console.log("probe empty", errors);
  ok(red(px[0]) && !red(px[1]), "(0) frame 3 without effects: the box has moved to x 350");
  // (1) posterize with an empty list = the whole scene on 6 fps
  await setMods([{ id: "m1", type: "posterize", name: "Posterize", on: true, targets: [], p: { fps: 6 } }]);
  px = await probe([[350, 540], [200, 540]]); ok(!red(px[0]) && red(px[1]), "(1) Posterize 6 fps (whole scene): frame 3 still shows the frame-0 pose");
  await frame(4); px = await probe([[400, 540]]); ok(red(px[0]), "(1) ...and jumps on at frame 4 (the next 6 fps step)");
  await S(() => window.__t2.useApp.setState({ selection: ["B"] })); await p.click('[data-ptab="mods"]');
  ok((await p.locator('[data-modtype="posterize"] .mod-whole').textContent()).includes("whole scene"), "(1) the panel says it affects the whole scene");
  // (2) echo trail on the box
  await setMods([{ id: "m2", type: "echo", name: "Echo", on: true, targets: ["B"], p: { count: 3, delay: 4, decay: 0.6 } }]);
  await frame(12); px = await probe([[800, 540], [600, 540], [400, 540], [1000, 540]]);
  ok(red(px[0]), "(2) Echo: the box itself at x 800");
  ok(px[1][0] > 80 && px[1][0] < px[0][0] - 20 && px[2][0] < px[1][0], `(2) ...fainter copies behind it, each one fainter (${px[1][0]}, ${px[2][0]})`);
  ok(!red(px[3]), "(2) ...nothing ahead of it");
  // (3) pixelate on a gradient strip: neighbouring samples collapse into blocks
  const strip = { id: "G", kind: "shape", name: "Strip", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 800, y: 300, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 800, h: 120 }, fill: { type: "linear", x0: -400, y0: 0, x1: 400, y1: 0, stops: [{ at: 0, color: "#000000" }, { at: 1, color: "#ffffff" }] }, stroke: null };
  await S((g) => { const s = window.__t2.useApp.getState(); s.setScene({ ...s.doc.scene, nodes: { ...s.doc.scene.nodes, G: g }, root: [...s.doc.scene.root, "G"], mods: [] }, "strip"); }, strip);
  const row = Array.from({ length: 24 }, (_, i) => [600 + i * 3, 300]);
  const distinct = (a) => new Set(a.map((q) => q[0])).size;
  const before = distinct(await probe(row));
  await setMods([{ id: "m3", type: "pixelate", name: "Pixelate", on: true, targets: ["G"], p: { size: 40 } }]);
  const after = distinct(await probe(row));
  ok(before > 8 && after <= 3, `(3) Pixelate: a smooth gradient turns into blocks (${before} -> ${after} distinct values over 72 units)`);
  // (4) colour split: red / blue fringes at the strip's top and bottom edges... use the box's left / right edges instead
  await setMods([{ id: "m4", type: "chroma", name: "Colour split", on: true, targets: ["B"], p: { shift: 8, glitch: 0, pulse: false, rate: 1 } }]);
  await frame(0); px = await probe([[147, 540], [253, 540]]);      // box spans 150..250 at frame 0
  const fringe = (q) => Math.abs(q[0] - q[2]);
  const bg = (await probe([[100, 700]]))[0];
  ok(fringe(px[0]) > fringe(bg) + 40 || fringe(px[1]) > fringe(bg) + 40, `(4) Colour split: coloured fringes just outside the box edges (${px[0].slice(0, 3)} / ${px[1].slice(0, 3)})`);
  // (5) export: PNG sequence (zip download) and WebM
  await setMods([]); await p.keyboard.press("Escape");
  await p.click('[data-mode="export"]'); await p.waitForSelector(".export-panel");
  await p.selectOption('.export-panel [data-k="format"] select', "png");
  await p.fill('.export-panel [data-k="from"] input', "0"); await p.fill('.export-panel [data-k="to"] input', "6");
  ok((await p.locator(".export-info").textContent()).includes("7 frames"), "(5) the panel shows 7 frames for 0..6");
  let [dl] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), p.click(".export-go")]);
  const fs = require("fs"), zp = await dl.path(), zb = fs.readFileSync(zp);
  const ents = []; for (let o = 0; o + 30 < zb.length && zb.readUInt32LE(o) === 0x04034b50;) { const n = zb.readUInt32LE(o + 18), nl = zb.readUInt16LE(o + 26); ents.push({ name: zb.slice(o + 30, o + 30 + nl).toString(), data: zb.slice(o + 30 + nl, o + 30 + nl + n) }); o += 30 + nl + n; }
  ok(dl.suggestedFilename().endsWith("_frames.zip") && ents.length === 7 && ents[3].name === "frame_0004.png", `(5) PNG sequence: a zip with 7 frames (${ents.length}, ${ents[3] && ents[3].name})`);
  const pix = await S(async ([b64, pts]) => { const im = new Image(); im.src = "data:image/png;base64," + b64; await im.decode(); const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const x = c.getContext("2d"); x.drawImage(im, 0, 0); return { w: im.width, h: im.height, px: pts.map(([a, b]) => [...x.getImageData(a, b, 1, 1).data]) }; }, [ents[3].data.toString("base64"), [[350, 540], [200, 540], [2, 2]]]);
  ok(pix.w === 1920 && pix.h === 1080, `(5) frames are the full frame size (${pix.w}x${pix.h})`);
  ok(red(pix.px[0]) && !red(pix.px[1]), "(5) frame 4 of the sequence = scene frame 3 (box at x 350)");
  ok(pix.px[2][0] < 60 && pix.px[2][2] > 50, `(5) no frame border in the export: the corner is the sky colour (${pix.px[2].slice(0, 3)})`);
  const vid = await S(() => typeof VideoEncoder === "function");
  if (vid) {
    await p.selectOption('.export-panel [data-k="format"] select', "webm");
    [dl] = await Promise.all([p.waitForEvent("download", { timeout: 90000 }), p.click(".export-go")]);
    const vb = fs.readFileSync(await dl.path());
    ok(dl.suggestedFilename().endsWith(".webm") && vb.readUInt32BE(0) === 0x1a45dfa3 && vb.length > 2000, `(6) WebM video: an EBML file (${vb.length} bytes)`);
  } else console.log("skip (6) no VideoEncoder in this browser");
  ok((await p.locator(".export-msg").textContent()).startsWith("Saved"), "(7) the panel reports the saved file");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
