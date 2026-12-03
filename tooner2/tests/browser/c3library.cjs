// Pose + animation library (Tooner Studio's 665 poses / 164 animations): the section loads with pictures, search + category filter,
// clicking a pose poses the character and keys it, clicking an animation writes its keys at the playhead (loops), the demo opens.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#ece6d8" }, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: undefined, world: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.click(".char-add-stick");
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
  await p.screenshot({ path: process.env.SHOT || "/tmp/c3library.png" });
  await p.click('.char-demo-btn[data-ex="library"]'); await p.waitForTimeout(500);
  const demo = await S(() => { const s = window.__t2.useApp.getState(); return { chars: Object.values(s.doc.scene.nodes).filter((n) => n.extra && n.extra.rig).length, playing: s.playing }; });
  ok(demo.chars === 2 && demo.playing, "(5) the library demo opens and plays (2 characters)");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
