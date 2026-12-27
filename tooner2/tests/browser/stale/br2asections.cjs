// BR2a (TOONER2_FEATURE_PLAN.md "BR plan"): the rest of Photoshop's sections in Brush Settings - Texture (grain, Each Tip, modes), Dual
// Brush, Color Dynamics, Brush Pose, Noise, Wet Edges, Build-up, Protect Texture - each changes the painted stroke. SHOT = folder.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOT;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [], ground: undefined, frame: { ...s.doc.scene.frame, bg: "#ffffff" } } }); window.__t2.useApp.setState({ selection: [], fillColor: "#c03030" }); });
  await p.keyboard.press("Home"); await wait(200);
  const W = (x, y) => S(([x, y]) => window.__t2.worldToClient(x, y), [x, y]);
  const last = () => S(() => { const s = window.__t2.useApp.getState(), r = s.doc.scene.root; return s.doc.scene.nodes[r[r.length - 1]]; });
  const draw = async (y0) => { const c = []; for (let i = 0; i < 14; i++) c.push(await W(900 + i * 50, y0 + Math.sin(i / 2) * 25)); await p.mouse.move(...c[0]); await p.mouse.down(); for (const q of c.slice(1)) await p.mouse.move(q[0], q[1], { steps: 3 }); await p.mouse.up(); await wait(250); return last(); };
  // ink + how many different hues in a band of the screen (the stroke drawn there)
  const look = async (y0) => {
    await wait(600); const a = await W(840, y0 - 70), c = await W(1640, y0 + 70);
    const buf = await p.screenshot({ clip: { x: a[0], y: a[1], width: c[0] - a[0], height: c[1] - a[1] } });
    return S(async (b64) => {
      const im = new Image(); im.src = "data:image/png;base64," + b64; await im.decode();
      const cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height; const x = cv.getContext("2d"); x.drawImage(im, 0, 0);
      const d = x.getImageData(0, 0, cv.width, cv.height).data; let n = 0, sum = 0; const hues = new Set();
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], bl = d[i + 2], mx = Math.max(r, g, bl), mn = Math.min(r, g, bl);
        sum += mx - mn + (255 - mx);
        if (mx - mn > 60 || mx < 200) { n++; if (mx - mn > 60) { const h = mx === r ? ((g - bl) / (mx - mn)) % 6 : mx === g ? (bl - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4; hues.add(Math.round(((h * 60 + 360) % 360) / 20)); } }
      }
      return { n, s: sum, hues: hues.size };
    }, buf.toString("base64"));
  };
  const setRange = (k, v) => p.$eval(`.bs-win .bs-row[data-k="${k}"] input`, (el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(v)); el.dispatchEvent(new Event("input", { bubbles: true })); }, v);
  const tick = (sec, on = true) => p.$eval(`.bs-win [data-sec="${sec}"] input.bs-tick`, (el, on) => { if (el.checked !== on) el.click(); }, on);
  await p.keyboard.press("Shift+B"); await p.click('.t2-modepanel .bl-item[data-brush="Hard round"]');
  await S(async () => { const m = await import("/src/ui/brushTool.tsx"); m.brush.size = 30; m.brush.stabilizer = 0; });
  await p.keyboard.press("F5"); await wait(150);
  await p.addStyleTag({ content: ".bs-win { left: 4px !important; right: auto !important; top: 60px !important; }" });      // the window beside the strokes (it can be dragged)
  await draw(170); const L0 = await look(170);
  await p.click('.bs-win [data-sec="texture"]');
  ok((await p.$$(".bs-win .bs-grain")).length === 6 && (await p.$$('.bs-win .bs-row[data-k="tmode"] option')).length === 10, "(1) Texture: 6 grains, 10 modes, Each Tip, depth / jitter");
  await p.click('.bs-win .bs-grain[data-grain="burlap"]'); await setRange("depth", 1);
  const s1 = await draw(340), L1 = await look(340); await tick("texture", false);
  ok(s1.stroke.brush.r.tex.on && s1.stroke.brush.r.tex.grain === "burlap" && L1.s < L0.s * 0.85, `(1) a burlap grain takes paint away (paint ${Math.round(L1.s / 1000)}k vs ${Math.round(L0.s / 1000)}k)`);
  await p.click('.bs-win [data-sec="dual"]'); await p.click('.bs-win .bs-tip[data-dtip="spatter"]');
  const s2 = await draw(510), L2 = await look(510); await tick("dual", false);
  ok(s2.stroke.brush.r.dual.on && L2.n < L0.n * 0.8, `(2) Dual Brush (spatter): paint only where both tips are (${L2.n} ink pixels)`);
  await tick("color", true); await p.click('.bs-win [data-sec="color"]'); await setRange("hueJ", 0.6);
  const s3 = await draw(680), L3 = await look(680); await tick("color", false);
  ok(s3.stroke.brush.r.color.on && L3.hues >= 4 && L0.hues <= 2, `(3) Color Dynamics: hue jitter = many colours (${L3.hues} hue bands vs ${L0.hues})`);
  if (SHOT) await p.screenshot({ path: SHOT + "/br2a-sections.png" });
  await tick("wet", true); await tick("noise", true); await tick("build", true); await tick("pose", true);
  const s4 = await draw(850), r4 = s4.stroke.brush.r;
  ok(r4.wet && r4.noise && r4.build && r4.pose.on, "(4) Wet Edges, Noise, Build-up, Brush Pose: kept in the stroke's recipe");
  await p.click('.bs-win [data-sec="texture"]'); await p.click('.bs-win .bs-grain[data-grain="wood"]'); await tick("protect", true);
  const prot = await S(async () => { const m = await import("/src/core/brushEngine.ts"); return m.PROTECT.tex && m.PROTECT.tex.grain; });
  await p.click('.bs-win [data-preset="Chalk"]'); await tick("texture", true); await tick("protect", true);
  const s5 = await draw(930);
  ok(prot === "wood" && s5.stroke.brush.r.tex.grain === "wood", `(5) Protect Texture: another brush paints with the shared grain (${prot} / ${s5.stroke.brush.r.tex.grain})`);
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
