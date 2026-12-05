// Character Editor E2 (2026-12-05): the ② Bones & IK tab with the real mouse - select / rename a bone, IK drag of a hand (the wrist
// reaches), bend direction, FK mode (no handle), limits clamp, lock, pin a foot + move the body (the foot stays), mirror pose, rest pose;
// Done keeps the bone SETTINGS and drops the test pose. SHOTDIR = screenshots.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOTDIR;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charTab", "all"); localStorage.removeItem("t2.cedDisp"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), shot = async (n) => { if (SHOT) await p.screenshot({ path: `${SHOT}/bones-${n}.png` }); }, wait = (ms) => p.waitForTimeout(ms);
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await p.click('.char-example[data-ex="import"]'); await wait(1200);
  await S(() => { const a = window.__t2.useApp; a.setState({ playing: false }); a.getState().setFrame(0); }); await wait(200);
  await S(() => { const a = window.__t2.useApp, st = a.getState(), sc = st.doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); st.setScene({ ...sc, anim: { ...sc.anim, tracks: {} } }, "no keys"); st.select([ch.id]); });      // a still character (no walk keys)
  await p.click(".char-open-editor"); await p.waitForSelector(".ced-win"); await p.click('.ced-tab[data-tab="bones"]'); await wait(400);
  const rig = () => S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); return ch.extra.rig; });
  const pt = (bone, at) => S(([q, a]) => window.__t2ced.bone(q, a), [bone, at]);
  const open0 = JSON.stringify((await S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); return ch.extra.rig; })).pose);      // the pose it had when the editor opened
  await p.click(".ced-rest"); await p.waitForTimeout(100);
  const tools = await p.$$eval(".ced-tool", (e) => e.map((q) => q.dataset.tool));
  ok(tools.join() === "pose,addbone,pin,fit" && !(await p.isVisible(".ced-slots")) && JSON.stringify((await rig()).pose) === "{}", `(1) Bones & IK tab: tools ${tools.join(" ")}, no part slots; ↺ Rest pose = every bone at rest`); await shot("1-tab");
  // select + rename the right forearm
  let q = await pt("faR", 0.5); await p.mouse.click(q[0], q[1]); await wait(150);
  const nm0 = await p.$eval(".ced-bone-name", (e) => e.value); await p.fill(".ced-bone-name", "Elbow R"); await p.press(".ced-bone-name", "Enter"); await wait(150);
  ok(nm0 === "Forearm R" && (await rig()).bones.find((x) => x.id === "faR").name === "Elbow R", `(2) click a bone = its settings ("${nm0}"); renamed to Elbow R`);
  // IK drag of the right hand: the wrist reaches the pointer
  const ikTo = async (dx, dy) => { const h = await pt("haR", 1), t = [h[0] + dx, h[1] + dy]; await p.mouse.move(h[0], h[1]); await p.mouse.down(); await p.mouse.move(t[0], t[1], { steps: 10 }); await p.mouse.up(); await wait(120); return t; };
  let t = await ikTo(70, -110); let w = await pt("haR", 0);
  ok(Math.hypot(w[0] - t[0], w[1] - t[1]) < 4 && Object.keys((await rig()).pose).length > 0, `(3) IK: dragging the hand's ○ - the wrist is ${Math.hypot(w[0] - t[0], w[1] - t[1]).toFixed(1)} px from the pointer`); await shot("2-ik");
  // bend direction: elbow on one side, then the other (same target)
  await p.click(".ced-rest"); q = await pt("haR", 0.5); await p.mouse.click(q[0], q[1]); await p.click(".ced-bend-cw"); await wait(100);
  t = await ikTo(40, -120); const e1 = await pt("faR", 0);
  await p.click(".ced-rest"); await p.click(".ced-bend-ccw"); await wait(100); await ikTo(40, -120); const e2 = await pt("faR", 0);
  const mid = (t[0] + (await pt("uaR", 0))[0]) / 2;
  ok(Math.sign(e1[0] - mid) !== Math.sign(e2[0] - mid) && Math.abs(e1[0] - e2[0]) > 8, `(4) bend direction ↻ / ↺: elbow x ${e1[0].toFixed(0)} vs ${e2[0].toFixed(0)}`); await shot("3-bend");
  // FK mode for the hand: no handle; dragging its end turns only the hand
  await p.click(".ced-rest"); await p.click(".ced-fk"); await wait(100);
  const h = await pt("haR", 0.9); await p.mouse.move(h[0], h[1]); await p.mouse.down(); await p.mouse.move(h[0] + 30, h[1] + 5, { steps: 6 }); await p.mouse.up(); await wait(100);
  let r = await rig(); ok(r.bones.find((x) => x.id === "haR").ik === false && (r.pose.haR ?? 0) !== 0 && !r.pose.uaR, `(5) FK mode on the hand: only the hand turned (haR ${(r.pose.haR ?? 0).toFixed(0)}°, upper arm ${r.pose.uaR ?? 0})`);
  // limits on the forearm (Elbow R): turn it far - clamped
  await p.click(".ced-rest"); q = await pt("faR", 0.5); await p.mouse.click(q[0], q[1]); await p.click(".ced-lim"); await wait(100);
  await p.fill(".ced-min", "-10"); await p.press(".ced-min", "Tab"); await p.fill(".ced-max", "10"); await p.press(".ced-max", "Tab"); await wait(100);
  const f0 = await pt("faR", 0.95), f1 = await pt("faR", 0); await p.mouse.move(f0[0], f0[1]); await p.mouse.down(); await p.mouse.move(f1[0] + 120, f1[1] + 10, { steps: 10 }); await p.mouse.up(); await wait(100);
  r = await rig(); ok(Math.abs(r.pose.faR ?? 0) <= 10.01 && Math.abs(r.pose.faR ?? 0) > 5, `(6) limits -10..10: a big turn stopped at ${(r.pose.faR ?? 0).toFixed(1)}°`);
  // lock the upper arm: dragging it does nothing
  await p.click(".ced-rest"); q = await pt("uaR", 0.5); await p.mouse.click(q[0], q[1]); await p.click(".ced-lock"); await wait(100);
  q = await pt("uaR", 0.9); await p.mouse.move(q[0], q[1]); await p.mouse.down(); await p.mouse.move(q[0] + 80, q[1], { steps: 6 }); await p.mouse.up(); await wait(100);
  r = await rig(); ok(!r.pose.uaR && r.bones.find((x) => x.id === "uaR").lock, `(7) locked upper arm does not turn (${r.pose.uaR ?? 0})`); await shot("4-settings");
  // pin the left foot, drag the body handle down: the left foot stays, the right foot moves
  await p.click('.ced-tool[data-tool="pin"]'); const fl = await pt("ftL", 1); await p.mouse.click(fl[0], fl[1]); await wait(100);
  ok(!!(await rig()).pins?.ftL, "(8) 📍 pin tool: the left foot is pinned"); 
  await p.click('.ced-tool[data-tool="pose"]'); const fl0 = await pt("ftL", 0), fr0 = await pt("ftR", 0), root = await pt("hips", 0);
  await p.mouse.move(root[0], root[1]); await p.mouse.down(); await p.mouse.move(root[0] + 40, root[1] + 60, { steps: 10 }); await p.mouse.up(); await wait(150);
  const fl1 = await pt("ftL", 0), fr1 = await pt("ftR", 0); 
  ok(Math.hypot(fl1[0] - fl0[0], fl1[1] - fl0[1]) < 3 && Math.hypot(fr1[0] - fr0[0], fr1[1] - fr0[1]) > 30, `(9) body handle moved: pinned left foot moved ${Math.hypot(fl1[0] - fl0[0], fl1[1] - fl0[1]).toFixed(1)} px, right foot ${Math.hypot(fr1[0] - fr0[0], fr1[1] - fr0[1]).toFixed(0)} px`); await shot("5-pin");
  // mirror pose
  await p.click(".ced-rest"); await ikTo(-60, -140); const pre = (await rig()).pose; await p.click(".ced-mirror"); await wait(100); r = await rig();
  ok(pre.haR && Math.abs(r.pose.haL + pre.haR) < 1e-6 && r.pose.haR === undefined, `(10) ⇋ Mirror pose: the right hand's ${pre.haR?.toFixed(0)}° is now the left hand's ${r.pose.haL?.toFixed(0)}°`); await shot("6-mirror");
  // display: one colour + size; Done keeps the settings, drops the test pose and pins
  await p.click(".ced-d-one"); await p.locator(".ced-d-size").fill("1.8"); await wait(100);
  const disp = await S(() => JSON.parse(localStorage.getItem("t2.cedDisp") || "{}")); ok(disp.color === "one" && disp.size === 1.8, `(11) bone display saved: ${JSON.stringify(disp)}`);
  await p.click(".ced-done"); await wait(150); r = await rig();
  ok(JSON.stringify(r.pose) === open0 && !r.pins && r.bones.find((x) => x.id === "faR").name === "Elbow R" && r.bones.find((x) => x.id === "faR").max === 10 && r.bones.find((x) => x.id === "uaR").lock && r.bones.find((x) => x.id === "haR").ik === false && r.bones.find((x) => x.id === "faR").bend === -1,
    `(12) Done: back to the pose it had when the editor opened, no pins; settings kept (name, limits, lock, FK hand, bend)`);
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
