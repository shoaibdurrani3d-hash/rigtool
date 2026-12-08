// K3 (TOONER2_FEATURE_PLAN.md "K plan"): the new order Create -> 360 views (optional) -> Skeleton + IK/FK -> Attach -> Bend & mesh ->
// Finish; the views step = the View Studio inside the editor (one canvas): the view strip, the Curvature pen, copy a view / paste it into
// another, a reference picture behind the view, the page colour; Next goes on to the skeleton (front view again). Creation only.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOT;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "t2k3-")), png = path.join(dir, "side-ref.png");
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "object"); } catch {} });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  fs.writeFileSync(png, Buffer.from(await S(() => { const c = document.createElement("canvas"); c.width = 200; c.height = 400; const x = c.getContext("2d"); x.fillStyle = "#e0d0b0"; x.fillRect(0, 0, 200, 400); x.fillStyle = "#c04040"; x.beginPath(); x.arc(100, 80, 50, 0, 7); x.fill(); x.fillRect(60, 140, 80, 200); return c.toDataURL("image/png").split(",")[1]; }), "base64"));      // a side-view sketch
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await S(() => { const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: { ...a.doc.scene, nodes: {}, root: [], anim: { fps: 24, frames: 100, tracks: {} } } }); }); await wait(200);
  await p.click(".char-new"); await p.waitForSelector(".step-create .cc-canvas .t2-viewport"); await wait(400);
  const steps = await p.$$eval(".ced-step", (e) => e.map((q) => q.dataset.step));
  ok(steps.join() === "import,views,skeleton,attach,bend,finish", "(1) the order: Create, 360 views (optional), Skeleton + IK/FK, Attach, Bend & mesh, Finish: " + steps.join(","));
  const A = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; return Object.values(sc.nodes).find((n) => n.extra && n.extra.draft).extra.draft.axis; });
  const W = (x, y) => S(([x, y]) => window.__t2.worldToClient(x, y), [x, y]);
  const dragW = async (x0, y0, x1, y1) => { const a = await W(x0, y0), c = await W(x1, y1); await p.mouse.move(a[0], a[1]); await p.mouse.down(); await p.mouse.move(c[0], c[1], { steps: 6 }); await p.mouse.up(); await wait(250); };
  await p.click('.cc-tools [data-ctool="rect"]'); await dragW(A - 90, 420, A + 90, 700);
  await p.click('.cc-row.part[data-layer="Head"]'); await p.click('.cc-tools [data-ctool="ellipse"]'); await dragW(A - 70, 250, A + 70, 410);
  await p.click(".cc-next"); await p.waitForSelector(".cv-stage .studio-bar", { timeout: 10000 }); await wait(600);
  const cid = await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.extra && n.extra.rig).id);
  ok(!!(await p.$('.ced-step[data-step="views"].on')) && (await p.$$(".t2-viewport")).length === 1 && !!(await p.$(".cv-stage .t2-viewport")), "(2) Next: the 360 views step - the View Studio inside the editor, on the one canvas");
  ok(!!(await p.$('.cv-stage .studio-tool[data-tool="curve"]')) && !(await p.$(".cv-stage .studio-done")) && !(await p.$(".t2-center .studio-bar")), "(2) its tools include the Curvature pen; no second bar above the app");
  await p.click('.cv-stage .studio-view[data-slot="90"]'); await wait(300);
  ok((await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.view, cid)) === 90, "(3) the strip: Side view");
  if (SHOT) await p.screenshot({ path: SHOT + "/k3-views.png" });
  // copy the front view, paste it into the side
  await p.selectOption(".cv-copy-from", "0"); await wait(100); await p.click(".cv-paste"); await wait(200);
  const own = await S((c) => { const sc = window.__t2.useApp.getState().doc.scene, out = []; const walk = (id) => { const n = sc.nodes[id]; if (!n) return; if (n.kind === "shape") out.push(!!(n.extra && n.extra.views && n.extra.views[90])); else n.children.forEach(walk); }; walk(c); return out; }, cid);
  ok(own.length >= 2 && own.every(Boolean), `(4) Copy from Front + Paste into this view: every shape has its own Side drawing (${own.length})`);
  // a reference picture behind the side view
  await p.setInputFiles(".cv-ref-file", png); await wait(500);
  const ref = await S((c) => { const sc = window.__t2.useApp.getState().doc.scene, r = (sc.nodes[c].extra.viewRefs || {})[90]; return r ? { ...r, tex: !!(sc.textures && sc.textures[r.tex]) } : null; }, cid);
  ok(ref && ref.tex && ref.op > 0 && ref.h > 100, "(5) Reference picture: kept with the character for the Side view, sized to it");
  await p.$eval(".cv-ref-op", (el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, "0.8"); el.dispatchEvent(new Event("input", { bubbles: true })); }); await wait(100);
  ok((await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.viewRefs[90].op, cid)) === 0.8, "(5) its opacity");
  await p.click('.cv-stage .studio-view[data-slot="0"]'); await wait(200);
  ok(!(await S((c) => (window.__t2.useApp.getState().doc.scene.nodes[c].extra.viewRefs || {})[0], cid)) && !!(await p.$(".cv-ref .cv-upload")), "(5) the Front view has its own (none yet)");
  await p.click('.cv-bg .cv-sw[style*="236, 230, 216"]'); await wait(150);
  ok((await p.$eval(".cv-canvas", (e) => e.style.background)).includes("236, 230, 216") && (await S(() => window.__t2.useApp.getState().doc.scene.frame.bg)) !== "#ece6d8", "(6) Background: the page colour while drawing (the scene keeps its own)");
  await p.click('.cv-stage .studio-view[data-slot="90"]'); await wait(200); if (SHOT) await p.screenshot({ path: SHOT + "/k3-ref.png" });
  // Next: the skeleton (front again), the canvas back in the app; Skeleton + IK/FK tabs
  await p.click(".ced-next"); await wait(400);
  ok(!!(await p.$('.ced-step[data-step="skeleton"].on')) && !(await p.$(".cv-stage")) && !(await p.$(".t2-vp-away")) && (await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.view, cid)) === 0, "(7) Next: Skeleton + IK/FK, from the front; the canvas back in the app");
  await p.click('.ced-skel-tabs [data-sub="bones"]'); await wait(200);
  ok(!!(await p.$('.ced-step[data-step="skeleton"].on')) && !!(await p.$(".ced-win.step-bones")), "(7) the IK / FK tab inside the same step");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
