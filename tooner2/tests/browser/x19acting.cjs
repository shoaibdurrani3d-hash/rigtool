// 🎭 Acting by real clicks: styles, three poses in a row on the Motion layer, a beat changed (the row moves along), a beat taken out,
// "As it is now", it plays without errors
const { chromium } = require("playwright"); const URL = process.env.T2_URL || process.env.URL || "http://localhost:5200/"; let bad = 0; const ok = (n, v, x = "") => { console.log((v ? "ok   " : "FAIL ") + n, x); if (!v) bad++; };
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] }), p = await (await b.newContext({ viewport: { width: 1700, height: 1000 } })).newPage(), er = []; p.on("pageerror", (e) => er.push(e.message)); p.on("console", (m) => m.type() === "error" && !/404|favicon/.test(m.text()) && er.push(m.text().slice(0, 300)));
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady); p.setDefaultTimeout(8000);
  await p.evaluate(() => { window.A = window.__t2.useApp; A.setState({ mode: "character" }); }); await p.waitForSelector("[data-ready=zara]", { state: "attached" }); await p.evaluate(() => document.querySelector("[data-ready=zara]").click()); await p.waitForFunction(() => A.getState().doc.scene.root.length > 0); await p.waitForTimeout(500);
  await p.evaluate(() => A.setState({ mode: "animate", timeline: false })); await p.waitForFunction(() => A.getState().modeReady); await p.waitForTimeout(400); await p.evaluate(() => { const s = A.getState().doc.scene; window.cid = s.root.find((q) => s.nodes[q].extra?.rig); A.getState().select([cid]); });
  const C = () => p.evaluate(() => (A.getState().doc.scene.anim?.mclips ?? []).slice().sort((a, b) => a.at - b.at).map((c) => ({ id: c.id, n: c.name, at: c.at, len: c.len, act: c.act, move: c.blendIn, follow: !!c.moff, keys: (c.keys["rig.r.uaR"] ?? []).length }))), arm = (f) => p.evaluate((f) => { A.getState().setFrame(f); return A.getState().doc.scene.nodes[cid].extra.rig.pose.uaR ?? 0; }, f);
  const pose = async (q) => { await p.fill(".act-search", q); await p.waitForTimeout(250); await p.locator("[data-actpose]").first().click(); await p.waitForTimeout(350); };
  await p.locator(".t2-viewport").hover(); await p.keyboard.press("Alt+a"); await p.waitForSelector("[data-acting]"); await p.waitForSelector("[data-actpose]");
  ok("six ways of getting there", (await p.$$eval("[data-act]", (l) => l.length)) === 6);
  await pose("relaxed standing"); await p.click("[data-act=overshoot]"); await pose("waving"); await p.click("[data-act=windup]"); await p.fill(".act-hold", "30"); await pose("cheer"); let c = await C();
  ok("three beats, one after the other, each with its style", c.length === 3 && c[0].at === 0 && c[1].at === c[0].at + c[0].len && c[2].at === c[1].at + c[1].len && c.map((q) => q.act).join() === "smooth,overshoot,windup" && c[2].len === 12 + 30, JSON.stringify(c));
  ok("limbs follow and a moving hold are on", c[1].follow && c[1].keys > 1 && (await p.evaluate(() => A.getState().timeline)));
  const a0 = await arm(c[1].at - 1), a1 = await arm(c[1].at + c[1].len - 2), seq = []; for (let f = c[1].at; f < c[1].at + 14; f++) seq.push(await arm(f)); const dir = Math.sign(a1 - a0), past = Math.max(...seq.map((v) => (v - a1) * dir));
  ok("Overshoot: the arm goes past the pose and comes back", Math.abs(a1 - a0) > 20 && past > 1.5, `${a0.toFixed(1)} -> ${a1.toFixed(1)}, past by ${past.toFixed(1)}`);
  // the first beat holds longer: the row moves along
  await p.locator('[data-beat] [data-bf="hold"]').first().fill("40"); await p.waitForTimeout(250); const d = await C(); ok("a beat holds longer: the beats after it move along", d[0].len === c[0].len + 22 && d[1].at === c[1].at + 22 && d[2].at === c[2].at + 22, JSON.stringify(d.map((q) => [q.at, q.len])));
  await p.locator('[data-beat] [data-bf="style"]').nth(1).selectOption("bounce"); await p.waitForTimeout(250); ok("its style is changed in the row", (await C())[1].act === "bounce" && (await C())[1].move === 14);
  await p.locator("[data-beat] .act-del").nth(1).click(); await p.waitForTimeout(250); const e = await C(); ok("a beat is taken out: the row closes up", e.length === 2 && e[1].at === e[0].at + e[0].len && e[1].n === d[2].n, JSON.stringify(e.map((q) => [q.n, q.at])));
  await p.click(".act-now"); await p.waitForTimeout(300); ok("＋ As it is now: the pose of this moment is the next beat", (await C()).length === 3 && (await C())[2].n === "As it is now");
  await p.keyboard.press("Control+z"); await p.waitForTimeout(200); ok("undo", (await C()).length === 2);
  await p.evaluate(() => { A.getState().setFrame(0); A.setState({ playing: true }); }); await p.waitForTimeout(1500); await p.evaluate(() => A.setState({ playing: false })); ok("it plays", (await p.evaluate(() => A.getState().frame)) > 5);
  ok("no errors", er.length === 0, er.join(" | ")); await b.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log("FAIL crashed", e.message.slice(0, 400)); process.exit(1); });
