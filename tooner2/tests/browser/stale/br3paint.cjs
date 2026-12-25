// BR3 (TOONER2_FEATURE_PLAN.md "BR plan", owner: "x2"): raster Paint layers + the Eraser. Output Raster paints into a Paint layer (made on
// the first stroke: a frame-sized picture at 2x), the next strokes go into the same layer, the Eraser (Shift+E) clears pixels with the
// brush, undo brings them back, Lock transparency paints only over pixels, Rasterize turns vector strokes into pixels, Expand turns one
// into a filled shape. SHOT = folder.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOT;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [], textures: {}, ground: undefined, frame: { ...s.doc.scene.frame, bg: "#ffffff" } } }); window.__t2.useApp.setState({ selection: [], fillColor: "#304080" }); });
  await p.keyboard.press("Home"); await wait(200);
  const W = (x, y) => S(([x, y]) => window.__t2.worldToClient(x, y), [x, y]);
  const draw = async (y0, x0 = 500, n = 14) => { const c = []; for (let i = 0; i < n; i++) c.push(await W(x0 + i * 60, y0 + Math.sin(i / 2) * 30)); await p.mouse.move(...c[0]); await p.mouse.down(); for (const q of c.slice(1)) await p.mouse.move(q[0], q[1], { steps: 3 }); await p.mouse.up(); await wait(700); };
  const layers = () => S(() => { const sc = window.__t2.useApp.getState().doc.scene; return Object.values(sc.nodes).filter((n) => n.extra && n.extra.paint).map((n) => ({ id: n.id, tex: n.fill.tex, has: !!(sc.textures || {})[n.fill.tex], w: (sc.textures || {})[n.fill.tex]?.w, n: Object.keys(sc.textures || {}).length })); });
  // painted pixels of the layer's picture
  const pixels = () => S(async () => { const sc = window.__t2.useApp.getState().doc.scene, n = Object.values(sc.nodes).find((q) => q.extra && q.extra.paint); if (!n) return 0; const t = sc.textures[n.fill.tex], im = new Image(); im.src = t.data; await im.decode(); const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const x = c.getContext("2d"); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 3; i < d.length; i += 16) if (d[i] > 30) k++; return k; });
  await p.keyboard.press("Shift+B"); await p.click('.t2-modepanel .bl-item[data-brush="Hard round"]'); await S(async () => { const m = await import("/src/ui/brushTool.tsx"); m.brush.size = 40; m.brush.stabilizer = 0; m.brushChanged(); });
  await p.click('.brush-bar .bb-out [data-v="raster"]'); await wait(100);
  ok(!!(await p.$(".brush-bar .bb-rmode")) && (await p.$$(".brush-bar .bb-rmode option")).length === 19 && !!(await p.$('.brush-bar [data-k="lock"]')), "(1) Output Raster: Photoshop's paint modes (19, Behind / Clear...) + Lock transparency in the bar");
  await draw(300); let L = await layers(); const px1 = await pixels();
  const fw = await S(() => window.__t2.useApp.getState().doc.scene.frame.w);
  ok(L.length === 1 && L[0].has && L[0].w < fw * 2 && px1 > 300, `(2) the first raster stroke makes a Paint layer as big as the stroke (picture ${L[0] && L[0].w} px wide at 2x, not ${fw * 2}) with the paint (${px1} samples)`);
  const t1 = L[0].tex; await draw(500); L = await layers(); const px2 = await pixels();
  ok(L.length === 1 && L[0].tex !== t1 && L[0].n === 1 && px2 > px1 * 1.5 && L[0].w > 0, `(3) the next stroke goes into the same layer, which grows to fit (a new picture, the old one left the file: ${L[0].n} picture) (${px2} samples)`);
  if (SHOT) await p.screenshot({ path: SHOT + "/br3-paint.png" });
  await p.keyboard.press("Shift+E"); ok((await S(() => window.__t2.useApp.getState().tool)) === "eraser" && !!(await p.$(".brush-bar")), "(4) Shift+E = the Eraser (the same options bar)");
  await S(async () => { const m = await import("/src/ui/brushTool.tsx"); m.brush.size = 120; m.brushChanged(); });
  await draw(300, 500, 14); const px3 = await pixels();
  ok(px3 < px2 * 0.75, `(4) erasing along the first stroke clears its pixels (${px2} -> ${px3})`);
  await p.keyboard.press("Control+z"); await wait(500); const px4 = await pixels();
  ok(px4 === px2, `(5) undo brings them back (${px4})`);
  if (SHOT) await p.screenshot({ path: SHOT + "/br3-erase.png" });
  await p.keyboard.press("Shift+B"); await S(async () => { const m = await import("/src/ui/brushTool.tsx"); m.brush.size = 40; m.brushChanged(); });
  await p.click('.brush-bar [data-k="lock"]'); await draw(800); const px5 = await pixels();
  ok(px5 === px4, `(6) Lock transparency: a stroke where there are no pixels paints nothing (${px4} -> ${px5})`);
  await p.click('.brush-bar [data-k="lock"]');
  // vector strokes -> Rasterize / Expand
  await p.click('.brush-bar .bb-out [data-v="vector"]'); await draw(850); const v1 = await S(() => { const s = window.__t2.useApp.getState(); return s.selection[0]; });
  ok(!!(await p.$(".brush-strokes .brush-rasterize")), "(7) a selected vector stroke: Rasterize / Expand in the Brush panel");
  await p.click(".brush-strokes .brush-rasterize"); await wait(900); const px6 = await pixels();
  ok(!(await S((id) => !!window.__t2.useApp.getState().doc.scene.nodes[id], v1)) && px6 > px5 * 1.2, `(7) Rasterize: the stroke becomes pixels of the Paint layer (${px5} -> ${px6})`);
  await draw(950, 500, 8); await p.click(".brush-strokes .brush-expand"); await wait(200);
  const ex = await S(() => { const s = window.__t2.useApp.getState(), n = s.doc.scene.nodes[s.selection[0]]; return n && { f: n.fill && n.fill.type, st: n.stroke, closed: n.geom.closed }; });
  ok(ex && ex.f === "solid" && !ex.st && ex.closed, "(8) Expand: the stroke becomes one filled shape");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
