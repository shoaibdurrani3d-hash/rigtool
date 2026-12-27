// Face rig v2 (owner brief 2026-12-05): the step flow - 1 face type, 2 detail, 3 gender + age, 4 features from the SVG sets (picker +
// morph slider, position / size / turn / opacity, line <-> shape, pen edits stay), 5 lip-sync mouth shapes, head shapes (erase / add).
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#ece6d8" }, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: { fps: 24, frames: 48, tracks: {} }, world: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.click(".char-new").then(() => p.click(".ced-stick")).then(() => p.click(".ced-done"));
  await p.click('.char-mode[data-cmode="face"]'); await p.click('.face-style[data-face="round"]'); await p.waitForSelector(".face-step");
  const fid = await p.$eval(".face-box", (e) => e.dataset.faceId);
  const F = () => S((f) => window.__t2.useApp.getState().doc.scene.nodes[f].extra.face, fid);
  const kids = () => S((f) => { const sc = window.__t2.useApp.getState().doc.scene; return sc.nodes[f].children.map((k) => sc.nodes[k]).filter(Boolean).map((n) => ({ id: n.id, name: n.name, d: n.geom && n.geom.d, fill: n.fill, stroke: n.stroke, op: n.opacity })); }, fid);
  const steps = await p.$$eval(".face-step > summary", (e) => e.map((x) => x.textContent));
  ok(steps.length >= 6 && /Face type/.test(steps[0]) && /Detail/.test(steps[1]) && /Age and gender/.test(steps[2]) && /Features/.test(steps[3]) && /lip-sync/i.test(steps[4]), "(1) the step flow: " + steps.join(" | "));
  await p.click('.face-type[data-type="chibi"]'); await p.waitForTimeout(60); ok((await F()).head === "chibi", "(2) step 1: face type Chibi");
  await p.click('.face-detail[data-detail="0"]'); await p.waitForTimeout(60); const flat = await kids();
  await p.click('.face-detail[data-detail="1"]'); await p.waitForTimeout(60); const det = await kids();
  ok(!flat.some((k) => /^Shine/.test(k.name)) && det.some((k) => /^Lower lash/.test(k.name)), `(3) step 2: Flat (no shine, ${flat.length} shapes) .. Full detail (lashes, ${det.length} shapes)`);
  await p.click('.face-gender[data-gender="female"]'); await p.waitForTimeout(60); ok((await F()).gender === "female" && (await kids()).some((k) => /^Lash /.test(k.name)), "(4) step 3: Female (lashes at full detail)");
  // step 4: hair from the chibi set
  await p.click('.face-tab[data-part="hair"]'); await p.waitForSelector(".face-set-hair"); await p.selectOption(".face-set-hair", "chibi-hair"); await p.waitForSelector(".face-set-item");
  const nItems = await p.$$eval(".face-set-item", (e) => e.length); ok(nItems === 40, "(5) step 4: the chibi hair set: 40 drawings in the picker (" + nItems + ")");
  await p.click('.face-set-item[data-i="1"]'); await p.waitForTimeout(80); let k = await kids();
  ok((await F()).hairV === 1 && k.some((q) => /^Set hair/.test(q.name)) && !k.some((q) => q.name === "Hair"), "(5) picking a drawing puts it on the face (the made hair goes)");
  const h1 = k.filter((q) => /^Set hair/.test(q.name)).map((q) => q.d).join("|");
  await p.$eval(".face-drawing-hair", (el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, "1.5"); el.dispatchEvent(new Event("input", { bubbles: true })); }); await p.waitForTimeout(80);
  const h15 = (await kids()).filter((q) => /^Set hair/.test(q.name)).map((q) => q.d).join("|"); ok(h15 !== h1, "(6) the Drawing slider morphs between drawings (1.5)");
  // part transform + line mode on the eyes
  await p.click('.face-tab[data-part="eyes"]'); await p.waitForTimeout(40);
  const e0 = (await kids()).find((q) => q.name === "Eye white L");
  await p.$eval(".face-eyesSc", (el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, "1.6"); el.dispatchEvent(new Event("input", { bubbles: true })); }); await p.waitForTimeout(60);
  const e1 = (await kids()).find((q) => q.name === "Eye white L"); ok(e0 && e1 && e0.d !== e1.d, "(7) Eyes: size slider scales the eyes");
  await p.click('.face-line[data-part="eyes"]'); await p.waitForTimeout(60); const eL = (await kids()).find((q) => q.name === "Eye white L");
  ok(eL && !eL.fill && eL.stroke, "(8) Eyes: Shapes -> Lines (no fill, outline)");
  await S((f) => { const a = window.__t2.useApp.getState(); a.setFrame(10); }, fid); await p.click('.face-slider .keybtn[data-p="face.eyesSc"]'); await p.waitForTimeout(40);
  ok(await S((f) => !!window.__t2.useApp.getState().doc.scene.anim.tracks[f]["face.eyesSc"], fid), "(9) Eyes: size has its ◆ key");
  // a hand edit to a piece stays (pen / transform): move the nose shape
  const nose = (await kids()).find((q) => q.name === "Nose");
  await S(([f, nid]) => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, n = sc.nodes[nid]; a.setScene({ ...sc, nodes: { ...sc.nodes, [nid]: { ...n, t: { ...n.t, x: n.t.x + 6 } } } }, "move nose"); }, [fid, nose.id]);
  await p.click('.face-detail[data-detail="0.5"]'); await p.waitForTimeout(60);
  const st = await F(), nose2 = (await kids()).find((q) => q.name === "Nose");
  ok(st.edits && st.edits.Nose && nose2 && nose2.d !== nose.d, "(10) a hand edit (moved nose) becomes part of the face and survives other changes");
  // step 5: lip-sync mouth shapes
  await p.click('.face-tab[data-part="mouth"]'); await p.selectOption(".face-set-mouth", "lipsync"); await p.waitForSelector(".face-viseme");
  ok((await p.$$(".face-viseme")).length === 12, "(11) step 5: the 12 lip-sync mouth shapes (your LipSync sheet)");
  await S(() => window.__t2.useApp.getState().setFrame(20)); await p.click('.face-viseme[data-v="O"]'); await p.waitForTimeout(60);
  const mk = await S((f) => (window.__t2.useApp.getState().doc.scene.anim.tracks[f]["face.mouthV"] || []).map((q) => [q.f, q.v, q.o]), fid);
  ok(mk.some((q) => q[0] === 20 && q[1] === 9 && q[2] === "hold"), "(11) clicking O keys mouth shape O at frame 20 (hold): " + JSON.stringify(mk));
  // head shapes: erase a circle from the head
  await p.click(".face-cutadd"); await p.waitForSelector(".build-cut");
  await S((f) => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, fn = sc.nodes[f], g = { id: "cutme", kind: "shape", name: "c", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx: 8, ry: 8 }, fill: { type: "solid", color: "#000" }, stroke: null };
    // place it on the head top (world position of the face + up)
    const { worldAff } = window.__t2; const W = worldAff ? worldAff(sc, fn, false) : null; if (W) { g.t.x = W[4]; g.t.y = W[5] - fn.extra.face.size; }
    a.setScene({ ...sc, nodes: { ...sc.nodes, cutme: g }, root: [...sc.root, "cutme"] }, "draw"); }, fid);
  await p.waitForTimeout(80); await p.click(".build-cut"); await p.waitForTimeout(80);
  const hs = await F(), head = (await S((f) => window.__t2.useApp.getState().doc.scene.nodes[f + "~Head"].extra, fid));
  ok(hs.headShapes && hs.headShapes.length === 1 && hs.headShapes[0].mode === "cut" && head.mask && head.mask.invert, "(12) head shape: the circle is erased from the head (masked, with its edge outlined)");
  await p.screenshot({ path: process.env.SHOT || "/tmp/c8facev2.png" });
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
