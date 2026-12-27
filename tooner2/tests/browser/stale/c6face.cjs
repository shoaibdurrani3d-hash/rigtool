// Face rig (C6): add a face to a stick person (replaces its plain head, on the head bone), styles, Age buttons (baby / young man / elder
// by sliders only), an expression keys its sliders, a slider's ◆ key, the face follows the view (one eye from the side), the demo plays.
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
  const cid = await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.extra && n.extra.rig).id);
  await p.click('.face-style[data-face="western"]'); await p.waitForTimeout(100);
  const st = await S((c) => { const sc = window.__t2.useApp.getState().doc.scene, ch = sc.nodes[c], f = ch.children.map((k) => sc.nodes[k]).find((n) => n.extra && n.extra.face); return { fid: f && f.id, bone: f && ch.extra.rig.parts.find((q) => q.node === f.id)?.bone, head: ch.children.some((k) => sc.nodes[k].name === "Head"), kids: f ? f.children.length : 0 }; }, cid);
  ok(st.fid && st.bone === "head" && !st.head && st.kids > 5, "(1) Face added on the head bone, the plain head replaced: " + JSON.stringify(st));
  const fid = st.fid, F = () => S((f) => window.__t2.useApp.getState().doc.scene.nodes[f].extra.face, fid);
  const eye = () => S((f) => { const sc = window.__t2.useApp.getState().doc.scene; return sc.nodes[f].children.filter((k) => k.includes("Eye_white")).map((k) => sc.nodes[k].geom.d).join("|"); }, fid);
  const e0 = await eye(); await p.click('.face-age[data-age="baby"]'); await p.waitForTimeout(60); const fb = await F(), e1 = await eye();
  ok(fb.age === 0 && e1 !== e0, "(2) Age: Baby - the same face, age slider 0, bigger eyes");
  await p.click('.face-age[data-age="elder"]'); await p.waitForTimeout(60); const fe = await F();
  const parts = await S((f) => window.__t2.useApp.getState().doc.scene.nodes[f].children, fid);
  ok(fe.age === 1 && parts.some((k) => k.includes("Forehead_line")) && parts.some((k) => k.includes("Glasses")), "(2) Elder: wrinkles + glasses from the same face");
  await S(() => window.__t2.useApp.getState().setFrame(12)); await p.click('.face-expr[data-expr="happy"]'); await p.waitForTimeout(60);
  const tr = await S((f) => Object.keys(window.__t2.useApp.getState().doc.scene.anim?.tracks[f] || {}), fid);
  ok(tr.includes("face.smile") && tr.includes("face.open"), "(3) Expression Happy keyed its sliders at the playhead: " + tr.join(","));
  await p.click('.face-tab[data-part="eyes"]'); await p.click('.face-slider .keybtn[data-p="face.eyeSize"]'); await p.waitForTimeout(60);
  const k = await S((f) => (window.__t2.useApp.getState().doc.scene.anim.tracks[f]["face.eyeSize"] || []).map((q) => q.f), fid);
  ok(k.includes(12), "(4) Eye size ◆ key at frame 12");
  await S((c) => window.__t2.useApp.getState().setScene((() => { const s = window.__t2.useApp.getState().doc.scene, n = s.nodes[c]; return { ...s, nodes: { ...s.nodes, [c]: { ...n, extra: { ...n.extra, rig: { ...n.extra.rig, view: 90 } } } } }; })(), "view"), cid);
  await p.waitForTimeout(80); const n = await S((f) => window.__t2.useApp.getState().doc.scene.nodes[f].children.filter((k) => k.includes("Eye_white")).length, fid);
  ok(n === 1, "(5) side view: one eye (the far one hides) - " + n);
  await p.screenshot({ path: process.env.SHOT || "/tmp/c6face.png" });
  await p.click('.char-demo-btn[data-ex="face"]'); await p.waitForTimeout(600);
  const demo = await S(() => { const s = window.__t2.useApp.getState(); return { faces: Object.values(s.doc.scene.nodes).filter((n) => n.extra && n.extra.face).length, playing: s.playing }; });
  ok(demo.faces === 3 && demo.playing, "(6) the face demo opens and plays (3 faces: baby, young man, elder)");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
