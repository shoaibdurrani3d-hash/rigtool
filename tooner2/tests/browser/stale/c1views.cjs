// Character views studio: open it from the Character Editor ⑥ (V4), the strip shows the 5 views (click = that view), pick a part, start the view from
// the nearest one (drawn ✓), a freehand stroke goes into the part (only in that view), the morph check turns and comes back, the other
// parts are faint, Done closes.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charTab", "all"); } catch {} }); await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#ece6d8" }, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: undefined, world: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.click(".char-new").then(() => p.click(".ced-stick")).then(() => p.click(".ced-done"));
  await p.click(".char-open-editor"); await p.click('.ced-tab[data-tab="views"]'); await p.click(".ced-studio"); await p.waitForSelector(".studio-bar");      // V4: from the Character Editor ⑥
  const cid = await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.extra && n.extra.rig).id);
  const view = () => S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.view, cid);
  ok((await p.$$(".studio-view img")).length === 5, "(1) the strip shows the 5 views as pictures");
  ok(!(await p.$(".ced-bg")) && (await p.$('[data-cmode="edit"].on')), "(1) Character Editor ⑥ › Views studio: the editor closes, Edit mode, the studio bar on top");
  await p.click('.studio-view[data-slot="90"]'); await p.waitForTimeout(150);
  ok((await view()) === 90 && await p.$eval('.studio-view[data-slot="90"]', (e) => e.classList.contains("on")), "(2) clicking Side in the strip shows the side view");
  await S(() => window.__t2.useApp.getState().setView({ cx: 960, cy: 900 * 0.6, zoom: 1.4 })); await p.waitForTimeout(100);
  const ua = await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].children.find((k) => window.__t2.useApp.getState().doc.scene.nodes[k].name === "Upper arm R"), cid);
  await p.click(`.studio-part[data-part="${ua}"]`); await p.waitForTimeout(100);
  ok(await p.$eval(`.studio-part[data-part="${ua}"]`, (e) => e.classList.contains("on") && e.dataset.state === "inherited"), "(3) part Upper arm R picked (not drawn in the side view yet: ~)");
  await p.click(".studio-start"); await p.waitForTimeout(100);
  ok(await p.$eval(`.studio-part[data-part="${ua}"]`, (e) => e.dataset.state === "drawn"), "(3) Start from nearest view: drawn ✓ in the side view");
  const prog = await p.textContent('.studio-view[data-slot="90"] em'); ok(/^[1-9]/.test(prog.trim()), "(3) the strip counts it: " + prog);
  // a freehand stroke goes into the part, only in this view
  await p.click('.studio-tool[data-tool="pen"]'); await p.keyboard.press("n"); await p.waitForTimeout(50);
  const tool = await S(() => window.__t2.useApp.getState().tool);
  const [x0, y0] = await S(() => window.__t2.worldToClient(990, 640));
  await p.mouse.move(x0, y0); await p.mouse.down(); for (let i = 1; i <= 10; i++) await p.mouse.move(x0 + i * 6, y0 + Math.sin(i / 2) * 12); await p.mouse.up(); await p.waitForTimeout(250);
  const into = await S(([c, ua]) => { const sc = window.__t2.useApp.getState().doc.scene, ch = sc.nodes[c], g = ch.children.map((k) => sc.nodes[k]).find((n) => n.kind === "group" && n.name === "Upper arm R"); if (!g) return null; const kids = g.children.map((k) => sc.nodes[k]); const nw = kids.find((k) => k.id !== ua); return { n: kids.length, v: nw && nw.extra && nw.extra.views ? Object.fromEntries(Object.entries(nw.extra.views).map(([k, v]) => [k, !!v])) : null, root: sc.root.length }; }, [cid, ua]);
  ok(into && into.n === 2 && into.v && into.v[90] && !into.v[0] && into.root === 1, `(4) a ${tool} stroke went into Upper arm R, only in the side view: ` + JSON.stringify(into));
  // morph check: the slider turns the view, letting go comes back
  const sl = await p.$(".studio-morph"), bb = await sl.boundingBox();
  await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down(); await p.mouse.move(bb.x + bb.width * 0.75, bb.y + bb.height / 2, { steps: 4 }); await p.waitForTimeout(80);
  const mid = await view(); await p.mouse.up(); await p.waitForTimeout(120); const back = await view();
  ok(mid > 90 && mid < 135 && back === 90, `(5) morph check turns toward 3/4 back (${mid.toFixed(1)}) and comes back (${back})`);
  await p.screenshot({ path: process.env.SHOT || "/tmp/c1views.png" });
  await p.click(".studio-done"); await p.waitForTimeout(100);
  ok(!(await p.$(".studio-bar")), "(6) Done closes the views bar");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
