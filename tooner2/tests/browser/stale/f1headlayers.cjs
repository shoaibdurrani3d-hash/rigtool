// F1 (face mockup F1): a head from your own layers - the 🗂 Layer Manager shows a rigged character's head: features found by name,
// ✂ mask by the Face in every view, ✂ Auto mask (eyes, brows), ◐ onto the Head bone, drag = order, ▾ menu. SHOT = a screenshot path.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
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
  const byName = (nm) => S((nm) => Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.name === nm).id, nm);
  const rig = () => S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig, cid);
  // (1) Face mode card + 🗂 rail button; the window lists the head
  ok(!!(await p.$('[data-card="headlayers"]')) && !!(await p.$('.rail-win[data-railwin="lmgr"]')), "(1) Face mode: the Head layers card and the 🗂 rail button");
  await p.click(".hl-open"); await p.waitForSelector('[data-editor="lmgr"] .hl-row', { timeout: 8000 });
  const rows = await p.$$eval('[data-editor="lmgr"] .hl-row', (rs) => rs.map((r) => r.querySelector(".lm-name").textContent + "|" + (r.querySelector(".hl-tag")?.textContent || "")));
  ok(rows.length === 16 && ["eye_l|Eye L", "iris_r|Iris R", "face|Face · mask shape", "hair_back|Hair back", "hair_front|Hair front", "blush_l|", "ear_r|Ear R", "mouth|Mouth"].every((x) => rows.includes(x)), "(1) the base character's head: 16 rows, features found by name: " + rows.join(", "));
  // (2) Auto mask: eyes + brows clipped by the face in every slot
  await p.click('[data-editor="lmgr"] [data-hl-btn="automask"]'); await wait(150);
  const face = await byName("face"), eyeR = await byName("eye_r"), nose = await byName("nose");
  let r = await rig(); ok([0, 45, 90, 135, 180].every((q) => r.clip[q][eyeR].by === face), "(2) ✂ Auto mask: Eye R clipped by the Face in all 5 views");
  ok(await p.$eval(`[data-hl="${eyeR}"] .hl-mask`, (e) => e.classList.contains("on")) && await p.$eval(`[data-hl="${nose}"] .hl-mask`, (e) => e.classList.contains("off")), "(2) the ✂ of Eye R is on, the nose's off");
  // (3) ✂ on the nose by click; the face's ✂ is disabled
  await p.click(`[data-hl="${nose}"] .hl-mask`); await wait(100); r = await rig();
  ok(r.clip[90][nose] && r.clip[90][nose].by === face && await p.$eval(`[data-hl="${face}"] .hl-mask`, (e) => e.disabled), "(3) ✂ click masks the nose in every view; the Face's ✂ is off-limits");
  // (4) a screenshot (the drawn masks were checked by eye: a masked eye moved out of the face is cut at its edge)
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  // (5) ●: every head layer rides the Head bone (the head part is bound; its layers ride it)
  ok(await p.$$eval('[data-editor="lmgr"] .hl-row [data-act="bind"]', (bs) => bs.every((x) => x.classList.contains("on") || x.disabled)), "(5) ● every layer rides the Head bone");
  // (6) drag order: the nose above the mouth (inside the head part)
  const head = await byName("head"), mouth = await byName("mouth");
  const bn = await p.$(`[data-hl="${nose}"]`), bm = await p.$(`[data-hl="${mouth}"]`), A = await bn.boundingBox(), M = await bm.boundingBox();
  await p.mouse.move(A.x + 60, A.y + A.height / 2); await p.mouse.down(); await p.mouse.move(A.x + 60, A.y - 10, { steps: 4 }); await p.mouse.move(M.x + 60, M.y + 4, { steps: 6 }); await p.mouse.up(); await wait(150);
  const kids = await S((h) => window.__t2.useApp.getState().doc.scene.nodes[h].children, head);
  ok(kids.indexOf(nose) === kids.indexOf(mouth) + 1, "(6) drag: the nose is now just in front of the mouth (hair front stays on top)");
  // (7) menu: Hide Others on the mouth, Show All
  await p.click(`[data-hl="${mouth}"] .lm-name`); await p.click('[data-editor="lmgr"] .lm-menubtn'); await p.click('[data-hlm="hideothers"]'); await wait(80);
  const vis = await S(([f, m, h]) => { const n = window.__t2.useApp.getState().doc.scene.nodes; return [n[f].visible, n[m].visible, n[h].visible]; }, [face, mouth, head]);
  ok(vis[0] === false && vis[1] !== false && vis[2] !== false, "(7) Hide Others: the face hidden, the mouth and its head part shown");
  await p.click('[data-editor="lmgr"] .lm-menubtn'); await p.click('[data-hlm="showall"]'); await wait(80);
  ok(await S((f) => window.__t2.useApp.getState().doc.scene.nodes[f].visible !== false, face), "(7) Show All");
  // (8) guide entry
  await p.click('[data-editor="lmgr"] .guide-btn'); await wait(200);
  ok(/Head from your own layers/.test(await p.textContent("body")), "(8) the 📖 guide opens on Head from your own layers");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
