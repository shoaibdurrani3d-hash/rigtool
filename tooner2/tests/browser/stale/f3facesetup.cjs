// F3 (face mockup F3): the 🙂 Facial Animation Setup - expressions made from defaults, the 12-point box on the canvas (Mirror points),
// Transform numbers, Mirror Options, Sprite / Smooth Mode, Element switch, Preview / Reset / Clear, the guide. SHOT = a screenshot path.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e))); p.on("dialog", (d) => d.accept());
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "face"); localStorage.removeItem("t2.editorWins.v2"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  const cid = await S(async () => {      // the owner's base character with its head as named face layers (charExamples.addLayeredCharacter)
    const [doc, anim, ex] = await Promise.all(["/src/core/doc.ts", "/src/core/anim.ts", "/tests/fixtures/charExamples.ts"].map((u) => import(u)));
    const s0 = { ...doc.emptyScene(), frame: { ...doc.emptyScene().frame, bg: "#ece6d8" }, anim: { ...anim.newAnim(), frames: 48 } }, r = ex.addLayeredCharacter(s0);
    const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: r.scene }); window.__t2.useApp.getState().select([r.id]);
    window.__t2.useApp.getState().setView({ zoom: 3 }); return r.id;
  });
  await wait(200); await S(async () => {      // the face in the middle of the canvas
    const G = await import("/src/core/geom.ts"), T = window.__t2, a = T.useApp.getState(), s = a.doc.scene, f = Object.values(s.nodes).find((n) => n.name === "face"), sh = s.nodes[f.children[0]], m = T.worldAff(s, sh), b = G.geomBox(sh.geom);
    const c = T.worldToClient(m[0] * (b.x0 + b.x1) / 2 + m[2] * (b.y0 + b.y1) / 2 + m[4], m[1] * (b.x0 + b.x1) / 2 + m[3] * (b.y0 + b.y1) / 2 + m[5]), R = document.querySelector("canvas").getBoundingClientRect();
    a.setView({ cx: a.view.cx + (c[0] - (R.left + R.width / 2)) / a.view.zoom, cy: a.view.cy + (c[1] - (R.top + R.height / 2)) / a.view.zoom }); });
  await wait(200);
  await wait(300);
  const id = (nm) => S((nm) => Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.name === nm).id, nm);
  const fx = () => S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.fx, cid);
  const node = (i) => S((i) => window.__t2.useApp.getState().doc.scene.nodes[i], i);
  const geo = (i) => S((i) => { const sc = window.__t2.useApp.getState().doc.scene, w = (q) => { const n = sc.nodes[q]; return n.kind === "shape" ? JSON.stringify(n.geom) : n.children.map(w).join("|"); }; return w(i); }, i);
  const eyeR = await id("eye_r"), browL = await id("brow_l"), browR = await id("brow_r"), mouth = await id("mouth"), aei = await id("AEI"), bmp = await id("BMP");
  const g0 = await geo(eyeR);
  // (1) open + make the expressions
  await p.click(".fas-open"); await p.waitForSelector('[data-editor="fas"] .fas-start', { timeout: 8000 }); ok(await S(() => window.__t2.useApp.getState().tool) === "fas", "(1) 🙂 Facial Animation Setup opens with its tool");
  await p.click('[data-editor="fas"] .fas-start'); await wait(200); let f = await fx();
  ok(f && f.mode.eye === "sprite" && f.mode.mouth === "sprite" && Object.keys(f.exp.eyeL).length === 18 && Object.keys(f.exp.mouth).length === 23, "(1) made: eyes 18 / mouth 23 (Sprite Mode: they hold several drawings)");
  // (2) Eye R › Blink shows on the character
  await p.click('[data-feat="eyeR"]'); await p.click('[data-exp="Blink"]'); await wait(200);
  ok((await geo(eyeR)) !== g0 && /lid/.test(await p.textContent('[data-editor="fas"] .fas-hint')), "(2) Blink shows (the eye is bent) and the guide line says what it is");
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  // (3) drag a box handle with Mirror points
  const handles = () => S(async (c) => { const m = await import("/src/ui/faceSetup.tsx"), T = window.__t2, r = m.boxNow(T.useApp.getState().doc.scene, c); return r.pts.map(([x, y]) => T.worldToClient(x, y)); }, cid);
  let hp = await handles(); await S((dy) => { const a = window.__t2.useApp.getState(); a.setView({ cy: a.view.cy + dy / a.view.zoom }); }, hp[0][1] - 450); await wait(200); hp = await handles();      // the head in view
  ok(hp.length === 12, "(3) the 12-point box on the canvas");
  const before = (await fx()).exp.eyeR.Blink.layers[eyeR].dv.slice();
  await p.mouse.move(hp[0][0], hp[0][1]); await p.mouse.down(); await p.mouse.move(hp[0][0] - 10, hp[0][1] - 8, { steps: 5 }); await p.mouse.up(); await wait(150);
  const after = (await fx()).exp.eyeR.Blink.layers[eyeR].dv;
  ok(after[0] < before[0] - 0.05 && Math.abs(after[6] + after[0]) < 1e-6, `(3) dragging the top-left handle moves it, Mirror points moves the top-right the other way (${after[0].toFixed(2)} / ${after[6].toFixed(2)})`);
  // (4) Transform numbers on Brow L › Raise, then Mirror Options -> Brow R
  await p.click('[data-feat="browL"]'); await p.click('[data-exp="Raise"]'); await p.click('[data-adj="transform"]'); await wait(80);
  const my = p.locator('[data-editor="fas"] .h3-num', { hasText: "Move Y" }).locator("input"); await my.fill("-20"); await my.press("Enter"); await wait(120);
  f = await fx(); ok(f.exp.browL.Raise.layers[browL].xf.y === -20 && (await node(browL)).t.y !== undefined, "(4) Move Y −20 stored for Brow L › Raise");
  await p.click('[data-fasb="mirror"]'); await wait(100); f = await fx(); ok(f.exp.browR.Raise.layers[browR].xf.y === -20, "(4) ◫ Mirror Options → Brow R gets it");
  // (5) Element: Mouth › BMP shows the BMP drawing (made by itself from the name); Smooth Mode for the mouth (asks, list 11)
  await p.click('[data-feat="mouth"]'); await p.click('[data-exp="BMP"]'); await wait(150);
  ok((await node(bmp)).visible === true && (await node(aei)).visible === false, "(5) Mouth › BMP switches to the BMP drawing");
  await p.click('[data-adj="element"]'); await p.click('[data-fel="1"]'); await wait(120); ok((await node(aei)).visible === true, "(5) Element: pick AEI for BMP -> it shows");
  await p.click('[data-fmode="smooth"]'); await wait(150); f = await fx(); ok(f.mode.mouth === "smooth" && Object.keys(f.exp.mouth).length === 11, "(5) Smooth Mode: the mouth has 11 expressions");
  // (6) Preview / Clear / Reset / Neutral
  await p.click('[data-exp="Smile"]'); await p.click('[data-fasb="preview"]'); await wait(1800);
  await p.click('[data-fasb="clear"]'); await wait(80); f = await fx(); ok(Object.keys(f.exp.mouth.Smile.layers).length === 0, "(6) ✕ Clear = neutral");
  await p.click('[data-fasb="reset"]'); await wait(80); f = await fx(); ok(f.exp.mouth.Smile.layers[mouth] && f.exp.mouth.Smile.layers[mouth].dv, "(6) ↺ Reset = the made default again");
  await p.click('[data-fasb="neutral"]'); await wait(120); ok(Object.keys((await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.fv, cid)) || {}).length === 0, "(6) Neutral shows no expression");
  await p.click('[data-editor="fas"] .guide-btn'); await wait(200); const body = await p.textContent("body");
  ok(/Facial Animation Setup/.test(body) && /12-point box/.test(body) && /Smooth Mode/.test(body), "(7) the 📖 guide explains the setup");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
