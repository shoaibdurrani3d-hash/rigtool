// Props in hands: the Props section adds a cup to the right hand (it follows the hand when the arm turns), the grip slider moves it,
// it moves to the left hand, Visible is keyable, an own object attaches, Detach frees it, the props demo opens and plays.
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
  const pos = (id) => S((id) => { const sc = window.__t2.useApp.getState().doc.scene; let n = sc.nodes[id], x = 0, y = 0; const ch = sc.nodes[n.parent]; return [ch.t.x + n.t.x * ch.t.sx, ch.t.y + n.t.y * ch.t.sy]; }, id);
  await p.click('.prop-kind[data-prop="cup"]'); await p.waitForTimeout(100);
  const pid = await S((c) => { const sc = window.__t2.useApp.getState().doc.scene; return sc.nodes[c].children.find((k) => sc.nodes[k].name === "Cup"); }, cid);
  ok(!!pid, "(1) Cup added into the character");
  const p0 = await pos(pid);
  await S((c) => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, ch = sc.nodes[c]; a.setScene({ ...sc, nodes: { ...sc.nodes, [c]: { ...ch, extra: { ...ch.extra, rig: { ...ch.extra.rig, pose: { uaR: 80 } } } } } }, "raise"); }, cid); await p.waitForTimeout(80);
  const p1 = await pos(pid); ok(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 30, `(2) the cup follows the raised arm (${Math.round(p0)} -> ${Math.round(p1)})`);
  await p.$eval(".prop-grip-x", (el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, "30"); el.dispatchEvent(new Event("input", { bubbles: true })); }); await p.waitForTimeout(80);
  const p2 = await pos(pid); ok(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) > 10, "(3) the grip slider moves it in the hand");
  await p.selectOption(`.prop-row[data-pid="${pid}"] .prop-move`, "haL"); await p.waitForTimeout(80);
  const bone = await S(([c, pid]) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.parts.find((q) => q.node === pid).bone, [cid, pid]); ok(bone === "haL", "(4) moved to the left hand");
  await S(() => window.__t2.useApp.getState().setFrame(12)); await p.click(`.prop-row[data-pid="${pid}"] .keybtn`); await p.waitForTimeout(60);
  const k = await S(([c, pid]) => Object.keys(window.__t2.useApp.getState().doc.scene.anim.tracks[pid] || {}), [cid, pid]); ok(k.includes("opacity"), "(5) Visible is keyable (opacity key)");
  // an own object
  await S(() => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, id = "box1"; a.setScene({ ...sc, nodes: { ...sc.nodes, [id]: { id, kind: "shape", name: "My box", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 900, y: 600, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 30, h: 30, r: 3 }, fill: { type: "solid", color: "#ff0000" }, stroke: null } }, root: [...sc.root, id] }, "box"); });
  await S((c) => window.__t2.useApp.getState().select([c]), cid); await p.waitForTimeout(80);
  await p.selectOption(".prop-obj", "box1"); await p.click(".prop-attach"); await p.waitForTimeout(80);
  let st = await S((c) => { const sc = window.__t2.useApp.getState().doc.scene; return { parent: sc.nodes.box1.parent, root: sc.root.includes("box1") }; }, cid);
  ok(st.parent === cid && !st.root, "(6) My box attached to the character");
  await p.click('.prop-row[data-pid="box1"] .prop-detach').catch(async () => { await p.click('.prop-row[data-pid="box1"] button'); await p.click('.prop-row[data-pid="box1"] .prop-detach'); }); await p.waitForTimeout(80);
  st = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; return { parent: sc.nodes.box1.parent, root: sc.root.includes("box1") }; });
  ok(st.parent === null && st.root, "(7) Detach: a plain object again");
  await p.screenshot({ path: process.env.SHOT || "/tmp/c3props.png" });
  await p.click('.char-demo-btn[data-ex="props"]'); await p.waitForTimeout(600);
  const demo = await S(() => { const s = window.__t2.useApp.getState(); return { props: Object.values(s.doc.scene.nodes).filter((n) => n.extra && n.extra.prop).length, playing: s.playing }; });
  ok(demo.props === 3 && demo.playing, "(8) the props demo opens and plays (cup, broom, sword)");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
