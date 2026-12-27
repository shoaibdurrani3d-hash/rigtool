// BR2b (TOONER2_FEATURE_PLAN.md "BR plan", mockup m16 A + B): the Brushes panel (4 built-in sets, ~40 brushes, stroke thumbnails painted by
// the brush, search), the Brush options bar (mode, opacity / flow, keys 1..0 / Shift+1..0 / [ ], smoothing options), Import .abr (a v6
// file written here in Photoshop's layout: a picture tip + its preset settings) -> a set of yours, the picture tip painted on the canvas,
// Tip from selection, New set + drag a brush onto it, the bar in the Create step. SHOT = folder.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOT;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
// a Photoshop v6 .abr: one 24 x 24 sampled tip (a ring) + one preset "Test ring" using it
class W { constructor() { this.b = []; } u8(x) { this.b.push(x & 255); return this; } u16(x) { return this.u8(x >> 8).u8(x); } u32(x) { return this.u16((x >>> 16) & 0xffff).u16(x & 0xffff); } i32(x) { return this.u32(x >>> 0); }
  f64(x) { const d = new DataView(new ArrayBuffer(8)); d.setFloat64(0, x); for (let i = 0; i < 8; i++) this.u8(d.getUint8(i)); return this; } s4(s) { for (const c of s) this.u8(c.charCodeAt(0)); return this; }
  uni(s) { this.u32(s.length + 1); for (const c of s) this.u16(c.charCodeAt(0)); return this.u16(0); } key(k) { return k.length === 4 ? this.u32(0).s4(k) : this.u32(k.length).s4(k); } raw(a) { a.forEach((x) => this.u8(x)); return this; } }
function abr() {
  const uuid = "$12345678-aaaa-bbbb-cccc-1234567890ab", N = 24, px = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const d = Math.hypot(x - 11.5, y - 11.5); px.push(d > 7 && d < 11 ? 255 : 0); }
  const it = new W().u8(uuid.length).s4(uuid); while (it.b.length < 47) it.u8(0); it.i32(0).i32(0).i32(N).i32(N).u16(8).u8(0).raw(px);
  const item = new W().u32(it.b.length).raw(it.b); while ((item.b.length - 4) % 4) item.u8(0);
  const d = new W().u32(16), val = (t, f) => { d.s4(t); f(); };
  d.uni("").key("null").u32(1).key("Brsh"); val("VlLs", () => { d.u32(1); val("Objc", () => {
    d.uni("").key("brushPreset").u32(3);
    d.key("Nm  "); val("TEXT", () => d.uni("Test ring"));
    d.key("Brsh"); val("Objc", () => { d.uni("").key("sampledBrush").u32(3); d.key("Dmtr"); val("UntF", () => d.s4("#Pxl").f64(40)); d.key("Spcn"); val("UntF", () => d.s4("#Prc").f64(60)); d.key("sampledData"); val("TEXT", () => d.uni(uuid)); });
    d.key("useScatter"); val("bool", () => d.u8(1));
  }); });
  const w = new W().u16(6).u16(1).s4("8BIM").s4("samp").u32(item.b.length).raw(item.b).s4("8BIM").s4("desc").u32(d.b.length).raw(d.b);
  return Buffer.from(w.b);
}
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [], ground: undefined, frame: { ...s.doc.scene.frame, bg: "#ffffff" } } }); window.__t2.useApp.setState({ selection: [], fillColor: "#203060" }); });
  await p.keyboard.press("Home"); await wait(200);
  const W2 = (x, y) => S(([x, y]) => window.__t2.worldToClient(x, y), [x, y]);
  const last = () => S(() => { const s = window.__t2.useApp.getState(), r = s.doc.scene.root; return s.doc.scene.nodes[r[r.length - 1]]; });
  const draw = async (y0, x0 = 700) => { const c = []; for (let i = 0; i < 12; i++) c.push(await W2(x0 + i * 50, y0 + Math.sin(i / 2) * 25)); await p.mouse.move(...c[0]); await p.mouse.down(); for (const q of c.slice(1)) await p.mouse.move(q[0], q[1], { steps: 3 }); await p.mouse.up(); await wait(250); return last(); };
  const B = () => S(async () => { const m = await import("/src/ui/brushTool.tsx"); return JSON.parse(JSON.stringify({ ...m.brush, r: m.recipeOf(m.brush) })); });
  await p.keyboard.press("Shift+B"); await wait(300);
  const sets = await p.$$eval(".t2-modepanel .bl-set", (e) => e.map((q) => q.getAttribute("data-set")));
  const nBuilt = await p.$$eval(".t2-modepanel .bl-item:not([draggable=true])", (e) => e.length);
  ok(!!(await p.$(".t2-center .brush-bar")) && ["General", "Dry media", "Wet media", "Special effects", "User Created"].every((s) => sets.includes(s)) && nBuilt >= 40, `(1) Shift+B: the options bar over the canvas; the Brushes panel: ${sets.join(", ")} (${nBuilt} built-in brushes)`);
  const inked = await p.$eval('.t2-modepanel .bl-item[data-brush="Chalk"] canvas.bl-stroke', (c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n; });
  ok(inked > 60, `(1) each brush shows a stroke painted by itself (Chalk: ${inked} painted pixels)`);
  await p.fill(".t2-modepanel .bl-search", "char"); await wait(100);
  const found = await p.$$eval(".t2-modepanel .bl-item", (e) => e.map((q) => q.getAttribute("data-brush")));
  ok(found.join() === "Charcoal,Charcoal pencil", "(2) Search \"char\": " + found.join(", "));
  await p.fill(".t2-modepanel .bl-search", ""); await p.click('.t2-modepanel .bl-item[data-brush="Autumn leaves"]'); await wait(100);
  const s1 = await draw(220); ok(s1.stroke.brush.r.color.on && s1.stroke.brush.r.tip === "leaf", "(3) picking Autumn leaves: the stroke has its leaf tip + colour dynamics");
  // options bar
  await p.click('.t2-modepanel .bl-item[data-brush="Hard round"]');
  await p.selectOption(".brush-bar .bb-mode", "multiply"); const s2 = await draw(330);
  ok(s2.blend === "multiply", "(4) Mode Multiply: the new stroke blends multiply");
  await p.selectOption(".brush-bar .bb-mode", "normal");
  await p.mouse.move(300, 900); await p.keyboard.press("3"); await p.keyboard.press("Shift+Digit5"); const sz0 = (await B()).size; await p.keyboard.press("BracketRight");
  const b1 = await B(); ok(Math.abs(b1.opacity - 0.3) < 1e-6 && Math.abs(b1.r.flow - 0.5) < 1e-6 && b1.size > sz0, `(4) keys: 3 = opacity 30%, Shift+5 = flow 50%, ] = bigger (${Math.round(sz0)} -> ${Math.round(b1.size)})`);
  ok((await p.$eval('.brush-bar .bb-num[data-k="opacity"] input', (e) => e.value)) === "30", "(4) the bar shows the new opacity");
  await p.click('.brush-bar [data-k="smoothOpts"]'); ok((await p.$$(".brush-bar .bb-smooth input[type=checkbox]")).length === 4, "(5) Smoothing options: Pulled String, Stroke Catch-up, Catch-up on Stroke End, Adjust for Zoom"); await p.click('.brush-bar [data-k="smoothOpts"]');
  await p.keyboard.press("1"); await p.keyboard.press("Shift+Digit0");
  if (SHOT) await p.screenshot({ path: SHOT + "/br2b-panel.png" });
  // Import .abr
  await p.setInputFiles(".t2-modepanel .bl-row input[type=file]", { name: "Rings.abr", mimeType: "application/octet-stream", buffer: abr() }); await wait(600);
  ok(!!(await p.$('.t2-modepanel .bl-set[data-set="Rings"]')) && !!(await p.$('.t2-modepanel .bl-item[data-brush="Test ring"]')), "(6) Import .abr: a set \"Rings\" with the file's brush \"Test ring\"");
  await p.click('.t2-modepanel .bl-item[data-brush="Test ring"]'); await wait(200);
  const b2 = await B(); ok(b2.r.tip.startsWith("img:") && b2.r.tipImg && b2.size === 40 && Math.abs(b2.r.spacing - 0.6) < 1e-6 && b2.r.scat.on, `(6) its picture tip + settings (size ${b2.size}, spacing ${b2.r.spacing}, scattering on)`);
  const s3 = await draw(470); await wait(800);
  const a = await W2(660, 400), c = await W2(1300, 540), buf = await p.screenshot({ clip: { x: a[0], y: a[1], width: c[0] - a[0], height: c[1] - a[1] } });
  const ink = await S(async (b64) => { const im = new Image(); im.src = "data:image/png;base64," + b64; await im.decode(); const cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height; const x = cv.getContext("2d"); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 400) n++; return n; }, buf.toString("base64"));
  ok(s3.stroke.brush.r.tipImg && ink > 200, `(6) a stroke with the imported tip is painted (${ink} ink pixels)`);
  if (SHOT) await p.screenshot({ path: SHOT + "/br2b-abr.png" });
  // Tip from selection
  await S(() => { const s = window.__t2.useApp.getState(), n = { id: "TS", kind: "shape", name: "Star art", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 300, y: 800, rot: 0, sx: 1, sy: 1 }, geom: { type: "polygon", sides: 5, radius: 60, star: 0.45 }, fill: { type: "solid", color: "#000" }, stroke: null }; s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { ...s.doc.scene.nodes, TS: n }, root: [...s.doc.scene.root, "TS"] } }); s.select(["TS"]); });
  await p.click(".t2-modepanel .bl-tipsel"); await wait(500);
  const b3 = await B(); ok(b3.r.tip.startsWith("img:") && !!(await p.$('.t2-modepanel .bl-item[data-brush^="Tip "]')), "(7) Tip from selection: a picture tip from the star, saved under User Created");
  // New set + drag a brush of yours onto it
  await p.click(".t2-modepanel .bl-newsetbtn"); await p.fill(".t2-modepanel .bl-newset", "Inks"); await p.keyboard.press("Enter"); await wait(200);
  await S(() => { const src = document.querySelector('.t2-modepanel .bl-item[data-brush="Test ring"]'), tgt = document.querySelector('.t2-modepanel .bl-set[data-set="Inks"]'), dt = new DataTransfer(); src.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt })); tgt.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt })); tgt.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt })); }); await wait(400);
  const setOf = await S(() => (JSON.parse(localStorage.getItem("t2.presets.brush") || "[]").find((q) => q.name === "Test ring") || {}).data?.set);
  ok(setOf === "Inks", "(8) New set \"Inks\" + drag Test ring onto it: it moves there (" + setOf + ")");
  // the Create step shows the bar too
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.click(".char-new"); await p.waitForSelector(".step-create .cc-canvas .t2-viewport"); await p.click('.cc-tools [data-ctool="paintbrush"]'); await wait(200);
  ok(!!(await p.$(".cc-canvas .brush-bar")), "(9) the Create step: the Brush options bar over its canvas");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
