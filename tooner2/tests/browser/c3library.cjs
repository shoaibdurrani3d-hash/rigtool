// Pose + animation library (Tooner Studio's 665 poses / 164 animations): the section loads with pictures, search + category filter,
// clicking a pose poses the character and keys it, clicking an animation writes its keys at the playhead (loops), the demo opens.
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
  await p.waitForSelector(".lib-item", { timeout: 15000 });
  const cid = await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.extra && n.extra.rig).id);
  const tabs = await p.$$eval(".lib-tabs button", (bs) => bs.map((x) => x.textContent));
  ok(tabs[0].includes("665") && tabs[1].includes("164"), "(1) Poses (665) and Animations (164) tabs: " + tabs.join(" / "));
  ok((await p.$$(".lib-item img")).length >= 30, "(1) the pose pictures show");
  await p.fill(".lib-search", "tiptoe"); await p.waitForTimeout(100);
  const found = await p.$$eval(".lib-item", (bs) => bs.map((x) => x.dataset.lib)); ok(found.includes("tiptoe"), "(2) search finds Tiptoe: " + found.slice(0, 5).join(","));
  await S(() => window.__t2.useApp.getState().setFrame(10)); await p.click('.lib-item[data-lib="tiptoe"]'); await p.waitForTimeout(100);
  let st = await S((c) => { const sc = window.__t2.useApp.getState().doc.scene; return { fw: sc.nodes[c].extra.rig.fw, tr: Object.keys((sc.anim && sc.anim.tracks[c]) || {}), msg: window.__t2.useApp.getState().message }; }, cid);
  ok(st.fw && Object.values(st.fw).some((v) => Math.abs(v) > 1), "(3) clicking Tiptoe (a side pose) poses the character (forward / back angles)");
  ok(st.tr.includes("rig.f.shR") && st.tr.includes("rig.root.y"), "(3) and keys it at the playhead: " + st.msg);
  ok(await p.$eval('.lib-item[data-lib="tiptoe"]', (e) => e.classList.contains("on")), "(3) the used pose is highlighted");
  // animations: Walk at frame 20, 2 loops
  await p.click('.lib-tabs button[data-tab="anims"]'); await p.fill(".lib-search", ""); await p.selectOption(".lib-cat", "Locomotion"); await p.waitForTimeout(100);
  await S(() => window.__t2.useApp.getState().setFrame(20)); await p.click('.lib-item[data-lib="walk"]'); await p.waitForTimeout(150);
  st = await S((c) => { const sc = window.__t2.useApp.getState().doc.scene, t = sc.anim.tracks[c]["rig.f.thR"]; return { n: t.length, first: t.find((k) => k.f >= 20).f, last: t[t.length - 1].f, frames: sc.anim.frames, msg: window.__t2.useApp.getState().message }; }, cid);
  ok(st.first === 20 && st.last === 68, `(4) Walk keyed from frame 20 to 68 (2 loops): ${st.msg}`);
  await S(() => window.__t2.useApp.getState().setFrame(26)); await p.waitForTimeout(80);
  const th = await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.fw.thR, cid); ok(Math.abs(th) > 1, "(4) it plays (thigh swing at frame 26: " + th.toFixed(1) + ")");
  // the Tooner for Blender settings: exaggerate, mirror, body parts, my poses, in-betweens
  await p.click('.lib-tabs button[data-tab="poses"]'); await p.selectOption(".lib-cat", ""); await p.fill(".lib-search", "woo"); await p.waitForTimeout(80);
  const slide = async (sel, v) => { await p.$eval(sel, (el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(v)); el.dispatchEvent(new Event("input", { bubbles: true })); }, v); await p.waitForTimeout(40); };
  const rigNow = () => S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig, cid);
  await p.uncheck(".lib-key"); await p.click('.lib-item[data-lib="woo"]'); const r1 = await rigNow();
  await slide(".lib-exag", 1.5); await p.click('.lib-item[data-lib="woo"]'); const r2 = await rigNow();
  ok(Math.abs(r2.pose.uaR - r1.pose.uaR * 1.5) < 0.01, `(6) Exaggerate 1.5: arm ${r1.pose.uaR.toFixed(1)} -> ${r2.pose.uaR.toFixed(1)}`);
  await slide(".lib-exag", 1); await p.check(".lib-mirror"); await p.click('.lib-item[data-lib="woo"]'); const r3 = await rigNow();
  ok(Math.abs(r3.pose.uaR + r1.pose.uaL) < 0.01, "(6) Mirror: the right arm does the left arm's move");
  await p.uncheck(".lib-mirror");
  for (const g of ["body", "head", "hands", "legs", "feet"]) await p.click(`.lib-groups button[data-g="${g}"]`);
  await S((c) => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, ch = sc.nodes[c]; a.setScene({ ...sc, nodes: { ...sc.nodes, [c]: { ...ch, extra: { ...ch.extra, rig: { ...ch.extra.rig, pose: { thR: 21 }, fw: {} } } } } }, "x"); }, cid);
  await p.click('.lib-item[data-lib="woo"]'); const r4 = await rigNow();
  ok(r4.pose.thR === 21 && Math.abs(r4.pose.uaR - r1.pose.uaR) < 0.01, "(7) Arms only: the arms take the pose, the legs keep theirs");
  for (const g of ["body", "head", "hands", "legs", "feet"]) await p.click(`.lib-groups button[data-g="${g}"]`);
  await p.fill(".lib-save-name", "Test pose"); await p.fill(".lib-save-tags", "testtag"); await p.click(".lib-save-btn"); await p.fill(".lib-search", "testtag"); await p.waitForTimeout(80);
  const mineId = await p.$eval(".lib-item.mine", (e) => e.dataset.lib).catch(() => null); ok(!!mineId, "(8) Save current pose: it shows in the library (found by its tag)");
  // in-between: hold (breaks) adds a holding key; the move is snappy (overshoot)
  await p.check(".lib-key"); await p.fill(".lib-search", "relaxed"); await S(() => window.__t2.useApp.getState().setFrame(80)); await p.click('.lib-item[data-lib="relaxed"]');
  await slide(".lib-hold", 0.5); await slide(".lib-overlap", 0); await p.fill(".lib-search", "woo"); await S(() => window.__t2.useApp.getState().setFrame(100)); await p.click('.lib-item[data-lib="woo"]'); await p.waitForTimeout(80);
  const tk = await S((c) => window.__t2.useApp.getState().doc.scene.anim.tracks[c]["rig.r.uaR"].filter((k) => k.f >= 80).map((k) => [k.f, k.fx ? k.fx.k : k.o || ""]), cid);
  ok(tk.some((k) => k[0] === 90) && tk.some((k) => k[0] === 100), "(9) In-between hold 0.5: a holding key half way (90), the pose at 100: " + JSON.stringify(tk));
  ok(tk.some((k) => k[0] === 90 && k[1] === "overshoot"), "(9) the move into the pose is Snappy (overshoot)");
  await p.screenshot({ path: process.env.SHOT || "/tmp/c3library.png" });
  await p.click('.char-demo-btn[data-ex="library"]'); await p.waitForTimeout(500);
  const demo = await S(() => { const s = window.__t2.useApp.getState(); return { chars: Object.values(s.doc.scene.nodes).filter((n) => n.extra && n.extra.rig).length, playing: s.playing }; });
  ok(demo.chars === 2 && demo.playing, "(5) the library demo opens and plays (2 characters)");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
