// The timeline shows a character's rows: view, body, the selected bone (side to side / forward / back), keyed bones; the value field and
// the diamond key them, the keys play back, "All bones" lists every bone.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charTab", "all"); } catch {} }); await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: undefined, world: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.click(".char-new").then(() => p.click(".ced-stick")).then(() => p.click(".ced-done"));
  await p.click(".char-timeline"); await p.waitForSelector(".t2-timeline");
  const cid = await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.extra && n.extra.rig).id);
  const row = (pid) => `.tl-row[data-prop="${cid}|${pid}"]`;
  ok(!!(await p.$(row("rig.view"))) && !!(await p.$(row("rig.root.y"))), "(1) character rows: view, body up / down");
  ok(!(await p.$(row("rig.r.thR"))), "(1) no bone rows before a bone is selected");
  // click the right thigh's bone with the Pose tool: its rows appear
  await p.click('.char-mode[data-cmode="pose"]'); await p.waitForTimeout(100);
  const [x, y] = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig), r = ch.extra.rig, th = r.bones.find((q) => q.id === "thR").rest[0], sh = r.bones.find((q) => q.id === "shR").rest[0];
    return window.__t2.worldToClient(ch.t.x + ((th.x + sh.x) / 2) * ch.t.sx, ch.t.y + ((th.y + sh.y) / 2) * ch.t.sy); });
  await p.mouse.click(x, y); await p.waitForTimeout(200);
  ok(!!(await p.$(row("rig.r.thR"))) && !!(await p.$(row("rig.f.thR"))), "(2) selected bone Thigh R: side to side + forward / back rows");
  // key forward / back: the diamond at 0, then a new value at 12 (an animated property keys itself)
  const setV = async (pid, v) => { const inp = await p.$(row(pid) + " input.pv"); await inp.fill(String(v)); await inp.press("Tab"); };
  await S(() => window.__t2.useApp.getState().setFrame(0)); await setV("rig.f.thR", 0); await p.click(row("rig.f.thR") + " .addk");
  await S(() => window.__t2.useApp.getState().setFrame(12)); await p.waitForTimeout(50); await setV("rig.f.thR", 50);      // the property is animated: the edit keys itself
  const keys = await S((c) => ((window.__t2.useApp.getState().doc.scene.anim.tracks[c] || {})["rig.f.thR"] || []).map((k) => [k.f, k.v]), cid);
  ok(keys.length === 2 && keys[1][1] === 50, "(3) two keys on Thigh R forward / back: " + JSON.stringify(keys));
  ok((await p.$$(`.tl-lane .kf[data-kf^="${cid}|rig.f.thR|"]`)).length === 2, "(3) the diamonds show in its lane");
  await S(() => window.__t2.useApp.getState().setFrame(6)); await p.waitForTimeout(100);
  const mid = await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.fw.thR, cid);
  ok(mid > 5 && mid < 45, "(4) frame 6 plays the in-between: " + mid.toFixed(1));
  // click empty canvas (no bone): the keyed bone keeps its rows; All bones lists every bone
  await p.mouse.click(420, 300); await p.waitForTimeout(150);
  ok(!!(await p.$(row("rig.f.thR"))), "(5) a keyed bone keeps its rows");
  await p.check(".tl-allbones input"); await p.waitForTimeout(100);
  ok(!!(await p.$(row("rig.f.haL"))) && !!(await p.$(row("rig.r.head"))), "(5) All bones: every bone has rows");
  await p.screenshot({ path: process.env.SHOT || "/tmp/c1timeline.png" });
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
