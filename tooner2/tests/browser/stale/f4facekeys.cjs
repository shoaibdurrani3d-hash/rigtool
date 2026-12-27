// F4 (face mockup F4): the 😀 Face Key Editor (Morph dummy + drag, head keys, Template + strength, Detail Settings, Default Key,
// Transform / Deform at a frame, Ctrl+K) and the 🎎 Face Puppet (preset, Preview with Space, Record with Ctrl+Enter), the timeline's
// Head / Face / Eye rows, the guides - on the owner's base character with a layered head (charExamples.addLayeredHead360). SHOT = a path.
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
  const cid = await S(async () => {
    const [doc, anim, ex] = await Promise.all(["/src/core/doc.ts", "/src/core/anim.ts", "/tests/fixtures/charExamples.ts"].map((u) => import(u)));
    const s0 = { ...doc.emptyScene(), frame: { ...doc.emptyScene().frame, bg: "#ece6d8" }, anim: { ...anim.newAnim(), frames: 120 } }, r = ex.addLayeredHead360(s0);
    const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: r.scene }); window.__t2.useApp.getState().select([r.id]); window.__t2.useApp.getState().setView({ zoom: 3 }); return r.id;
  });
  const centre = () => S(async () => {
    const G = await import("/src/core/geom.ts"), T = window.__t2, a = T.useApp.getState(), s = a.doc.scene, f = Object.values(s.nodes).find((n) => n.name === "face"), sh = s.nodes[f.children[0]], m = T.worldAff(s, sh), b = G.geomBox(sh.geom);
    const c = T.worldToClient(m[0] * (b.x0 + b.x1) / 2 + m[2] * (b.y0 + b.y1) / 2 + m[4], m[1] * (b.x0 + b.x1) / 2 + m[3] * (b.y0 + b.y1) / 2 + m[5]), R = document.querySelector("canvas").getBoundingClientRect();
    a.setView({ cx: a.view.cx + (c[0] - (R.left + R.width / 2)) / a.view.zoom, cy: a.view.cy + (c[1] - (R.top + R.height / 2)) / a.view.zoom }); });
  await wait(200); await centre(); await wait(300);
  const id = (nm) => S((nm) => Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.name === nm).id, nm);
  const rig = () => S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig, cid);
  const keys = (pr) => S(([c, pr]) => (window.__t2.useApp.getState().doc.scene.anim.tracks[c] || {})[pr] || [], [cid, pr]);
  const node = (i) => S((i) => window.__t2.useApp.getState().doc.scene.nodes[i], i);
  const frame = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  const mouth = await id("mouth"), browL = await id("brow_l");
  // (1) Character › Face › 😀 Face Key Editor = Animate + the editor
  await p.click(".fk-open"); await p.waitForSelector('[data-editor="fke"] [data-fk-pane]', { timeout: 8000 }); await wait(300);
  ok(await S(() => window.__t2.useApp.getState().mode) === "animate" && await S(() => window.__t2.useApp.getState().tool) === "fke", "(1) 😀 Face Key Editor opens in Animate (the Stage) with its tool");
  const pane = await p.$('[data-editor="fke"] [data-fk-pane]'), pb = await pane.boundingBox();
  const dragPane = async (dx, dy) => { const x = pb.x + pb.width / 2, y = pb.y + pb.height * 0.9; await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx / 2, y + dy / 2, { steps: 3 }); await p.mouse.move(x + dx, y + dy, { steps: 3 }); await p.mouse.up(); await wait(150); };
  // (2) Morph: pick both brows on the dummy, drag up in the pane = raised, keyed at frame 0
  await frame(0); const by0 = (await node(browL)).t.y;
  await p.click('[data-editor="fke"] [data-fk="browL"]'); await p.click('[data-editor="fke"] [data-fk="browR"]'); await wait(100);
  ok((await p.$$('[data-editor="fke"] .fk-feat.on')).length === 2, "(2) two features picked on the dummy (Solo Feature Selection)");
  await dragPane(0, -pb.height * 0.3); let r = await rig(), k = await keys("rig.e.browL.Raise");
  ok(r.fv["browL.Raise"] > 0.4 && r.fv["browR.Raise"] > 0.4 && k.length === 1 && k[0].f === 0 && (await node(browL)).t.y < by0 - 0.3, `(2) drag up = both brows raised and keyed at frame 0 (${r.fv["browL.Raise"].toFixed(2)})`);
  // (3) Head Orientation at frame 10: drag right = turned right (a head key)
  await frame(10); await p.click('[data-editor="fke"] [data-fkb="clear"]'); await p.click('[data-editor="fke"] [data-fkb="turn"]'); await dragPane(pb.width * 0.3, 0);
  r = await rig(); k = await keys("rig.hx"); ok(r.hx > 0.4 && k.some((q) => q.f === 10), `(3) Head Orientation: drag right = the head turns right, keyed at 10 (hx ${r.hx.toFixed(2)})`);
  // (4) Template: Happy at frame 20 (strength 80), then strength 40
  await frame(20); await p.click('[data-editor="fke"] [data-fktab="template"]'); await p.click('[data-editor="fke"] [data-tpl="Happy"]'); await wait(150);
  r = await rig(); ok(Math.abs(r.fv["mouth.Smile Open"] - 0.8) < 0.01 && (await keys("rig.e.mouth.Smile Open")).some((q) => q.f === 20), "(4) Template Happy at 80 keys the whole expression at frame 20");
  await p.$eval('[data-editor="fke"] [data-fk="strength"]', (el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, "40"); el.dispatchEvent(new Event("input", { bubbles: true })); }); await wait(150);
  r = await rig(); ok(Math.abs(r.fv["mouth.Smile Open"] - 0.4) < 0.01, "(4) Expression strength 40 re-keys it at 40 %");
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  // (5) Detail Settings: Eye L › Blink 100 (a wink) at frame 20
  await p.click('[data-editor="fke"] [data-fkb="detail"]'); await p.waitForSelector('[data-fks="rig.e.eyeL.Blink"]');
  await p.$eval('[data-fks="rig.e.eyeL.Blink"]', (el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, "100"); el.dispatchEvent(new Event("input", { bubbles: true })); }); await wait(150);
  r = await rig(); ok(r.fv["eyeL.Blink"] === 1 && (await keys("rig.e.eyeL.Blink")).some((q) => q.f === 20), "(5) Detail Settings: Eye L › Blink 100 keyed (a wink)");
  // (6) Default Key at 30 = neutral head + face
  await frame(30); await p.click('[data-editor="fke"] [data-fkb="default"]'); await wait(150);
  r = await rig(); ok(r.hx === 0 && r.fv["mouth.Smile Open"] === 0 && (await keys("rig.hx")).some((q) => q.f === 30), "(6) Default Key: neutral Head / Face / Eye keyed at 30");
  // (7) Transform: the mouth 130 % at frame 30 (typed)
  await p.click('[data-editor="fke"] [data-fktab="transform"]'); await p.click('[data-editor="fke"] [data-fp="mouth"]'); const sx0 = (await node(mouth)).t.sx;
  await p.fill('[data-editor="fke"] [data-fkn="W"]', "130"); await p.press('[data-editor="fke"] [data-fkn="W"]', "Enter"); await wait(150);
  r = await rig(); ok(Math.abs(r.fk[`k.${mouth}.sx`] - 0.3) < 1e-6 && (await node(mouth)).t.sx > sx0 * 1.25, "(7) Transform: mouth W 130 % (lock ratio) = a key, drawn bigger");
  // (8) Deform: drag a box handle on the canvas = the mouth bends at this frame
  await p.click('[data-editor="fke"] [data-fktab="deform"]'); await wait(150);
  const hs = await S(async (c) => { const T = window.__t2, m = await import("/src/ui/faceKeys.tsx"); void m; const sc = T.useApp.getState().doc.scene, F = await import("/src/core/faceKeys.ts"); const lay = F.fpickLayer(sc, c, "mouth"), fr = (await import("/src/core/head360.ts")).latticeFrame((q) => sc.nodes[q], c, sc.nodes[c].extra.rig.h360, lay, 0, 0), H = sc.nodes[sc.nodes[c].extra.rig.h360.frame]; const G = await import("/src/core/geom.ts"); const W = G.affMul(T.worldAff(sc, H), fr.T); return [0, 1, 2, 3].map((i) => T.worldToClient(...G.affApply(W, fr.x0 + fr.w * [0, 1 / 3, 2 / 3, 1][i], fr.y0))); }, cid);
  const gm0 = JSON.stringify((await S((m) => { const sc = window.__t2.useApp.getState().doc.scene; return sc.nodes[sc.nodes[m].children.find((c) => sc.nodes[c].visible !== false)]; }, mouth)));
  // (the box is scaled by the 130 % transform round its centre: take the live handle from the tool's box)
  const h1 = await S(async (c) => { const T = window.__t2; const sc = T.useApp.getState().doc.scene; const ex = await import("/src/core/faceSetup.ts"), F = await import("/src/core/faceKeys.ts"), H3 = await import("/src/core/head360.ts"), G = await import("/src/core/geom.ts"); const r = sc.nodes[c].extra.rig, lay = F.fpickLayer(sc, c, "mouth"), fr = H3.latticeFrame((q) => sc.nodes[q], c, r.h360, lay, r.hx, r.hy), all = ex.mergeFrameKeys(ex.exprOut(r.fx, r.fv), r.fk).xf.get(lay), cx = fr.x0 + fr.w / 2, cy = fr.y0 + fr.h / 2; const M = G.affMul(G.affMul(T.worldAff(sc, sc.nodes[r.h360.frame]), fr.T), H3.xfAff({ ...H3.ZERO, ...all }, cx, cy)); return T.worldToClient(...G.affApply(M, fr.x0 + fr.w / 3, fr.y0 + fr.h)); }, cid);
  void hs; await p.mouse.move(h1[0], h1[1]); await p.mouse.down(); await p.mouse.move(h1[0], h1[1] + 12, { steps: 4 }); await p.mouse.up(); await wait(150);
  r = await rig(); const dk = Object.keys(r.fk).filter((q) => q.startsWith(`d.${mouth}.`) && Math.abs(r.fk[q]) > 0.01);
  ok(dk.length >= 1 && (await keys(`rig.d.${mouth}.17`)).some((q) => q.f === 30), `(8) Deform: dragging a box handle bends the mouth at frame 30 (${dk.join(", ")})`);
  void gm0;
  // (9) the timeline's Head / Face / Eye / Face motion rows
  await S(() => window.__t2.useApp.setState({ timeline: true })); await S((c) => window.__t2.useApp.getState().select([c]), cid); await wait(300);
  const groups = await S(() => [...document.querySelectorAll(".tl-row[data-group]")].map((e) => e.getAttribute("data-group")));
  ok(["Head", "Face", "Face motion"].every((g) => groups.includes(g)), "(9) timeline rows: " + groups.filter((g) => ["Head", "Face", "Eye", "Face motion"].includes(g)).join(", "));
  // (10) Ctrl+K opens it again from another tool
  await S(() => window.__t2.useApp.getState().setTool("select")); await p.mouse.move(300, 300); await p.keyboard.press("Control+k"); await wait(200);
  ok(await S(() => window.__t2.useApp.getState().tool) === "fke", "(10) Ctrl+K = the Face Key Editor");
  await p.click('[data-editor="fke"] .guide-btn'); await wait(200); ok(/Face Key Editor/.test(await p.textContent("body")) && /Head Orientation/.test(await p.textContent("body")), "(10) the 📖 guide opens on the Face Key Editor");
  await p.mouse.click(4, 996); await wait(150);      // close the guide (its dark background)
  // (11) Face Puppet: Talk, Space = preview (the mouse drives the head), Space stops
  await frame(40); await S(() => window.__t2.useApp.getState().setTool("fpup")); await wait(300); await p.waitForSelector('[data-editor="fpup"] [data-preset="Talk"]'); await p.click('[data-editor="fpup"] [data-preset="Look Around"]');
  const hx0 = (await rig()).hx; await p.mouse.move(1500, 200); await p.keyboard.press("Space"); await wait(150); await p.mouse.move(1550, 150, { steps: 4 }); await wait(250);
  const st = await S(async () => (await import("/src/ui/facePuppet.tsx")).useFP.getState().state); const hxP = (await rig()).hx;
  await p.keyboard.press("Space"); await wait(150);
  ok(st === "preview" && hxP > 0.5 && Math.abs((await rig()).hx - hx0) < 1e-6, `(11) Puppet preview: the mouse at the top right turns the head (hx ${hxP.toFixed(2)}); Space stops and the face comes back`);
  // (12) Ctrl+Enter = record from frame 40 (Record as a clip off here: keys every frame, thinned, one undo - the clip way is f6fclip)
  await p.click('[data-editor="fpup"] [data-fp="asclip"]'); await wait(80);
  await p.keyboard.press("Control+Enter"); for (let i = 0; i < 8; i++) { await p.mouse.move(1500 - i * 150, 200 + i * 60, { steps: 3 }); await wait(60); } await wait(200); await p.keyboard.press("Escape"); await wait(300);
  k = await keys("rig.hx"); const recK = k.filter((q) => q.f >= 40), hist = await S(() => { const h = window.__t2.useApp.getState().history; return (h.past || h.undo || []).map((q) => q.label).slice(-2); });
  ok(recK.length >= 2 && recK.some((q) => q.v > 0.3) && recK.some((q) => q.v < 0), `(12) Record (as keys): the head turn keyed from frame 40 (${recK.length} keys after thinning) - undo: ${JSON.stringify(hist)}`);
  await p.click('[data-editor="fpup"] .guide-btn'); await wait(200); ok(/Face Puppet/.test(await p.textContent("body")) && /Blend data on next recording/.test(await p.textContent("body")), "(13) the 📖 guide opens on the Face Puppet");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  console.log(fails ? fails + " FAILED" : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
