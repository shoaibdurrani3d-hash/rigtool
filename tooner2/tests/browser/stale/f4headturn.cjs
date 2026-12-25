// F4 head-turn gizmo (face mockup F4 "On the canvas"): the ring round a 360 head - blue dot = turn / up-down, orange handle = tilt, Shift =
// one direction, double-click = front, the window's numbers, H, the guide - on the owner's base character (addLayeredHead360).
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e))); p.on("dialog", (d) => d.accept());
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "face"); localStorage.removeItem("t2.editorWins.v2"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  const cid = await S(async () => {
    const [doc, anim, ex] = await Promise.all(["/src/core/doc.ts", "/src/core/anim.ts", "/tests/fixtures/charExamples.ts"].map((u) => import(u)));
    const s0 = { ...doc.emptyScene(), frame: { ...doc.emptyScene().frame, bg: "#ece6d8" }, anim: { ...anim.newAnim(), frames: 48 } }, r = ex.addLayeredHead360(s0);
    const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: r.scene }); window.__t2.useApp.getState().select([r.id]); window.__t2.useApp.getState().setView({ zoom: 2.4 }); return r.id;
  });
  await wait(200);
  await S(async () => { const T = window.__t2, a = T.useApp.getState(), m = await import("/src/ui/headTurn.tsx"), g = m.ringOf(a.doc.scene, Object.values(a.doc.scene.nodes).find((n) => n.extra && n.extra.rig).id), c = T.worldToClient(g.cx, g.cy), R = document.querySelector("canvas").getBoundingClientRect();
    a.setView({ cx: a.view.cx + (c[0] - (R.left + R.width / 2)) / a.view.zoom, cy: a.view.cy + (c[1] - (R.top + R.height / 2)) / a.view.zoom }); });
  await wait(300);
  const rig = () => S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig, cid);
  const keys = (pr) => S(([c, pr]) => (window.__t2.useApp.getState().doc.scene.anim.tracks[c] || {})[pr] || [], [cid, pr]);
  const ring = () => S(async (c) => { const T = window.__t2, m = await import("/src/ui/headTurn.tsx"), g = m.ringOf(T.useApp.getState().doc.scene, c); const k = T.worldToClient(g.cx, g.cy), e = T.worldToClient(g.cx + g.R, g.cy); return { cx: k[0], cy: k[1], R: e[0] - k[0], hb: g.hb, tilt: g.tilt }; }, cid);
  const drag = async (x0, y0, x1, y1, mods = []) => { for (const m of mods) await p.keyboard.down(m); await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 3 }); await p.mouse.move(x1, y1, { steps: 3 }); await p.mouse.up(); for (const m of mods) await p.keyboard.up(m); await wait(180); };
  // (1) Character › Face › 🎯 Head turn = Animate + the gizmo + its window
  await p.click(".ht-open"); await p.waitForSelector('[data-editor="hturn"] [data-ht="hx"]', { timeout: 8000 }); await wait(400);
  ok(await S(() => window.__t2.useApp.getState().mode) === "animate" && await S(() => window.__t2.useApp.getState().tool) === "hturn", "(1) 🎯 Head turn opens in Animate with the gizmo and its window");
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace(".png", "_front.png") });
  // (2) drag the blue dot right to the inner ring = full right, keyed at frame 0
  let g = await ring(); await drag(g.cx, g.cy, g.cx + g.R * 0.8, g.cy - g.R * 0.25);
  let r = await rig(), k = await keys("rig.hx"); ok(r.hx > 0.95 && r.hy > 0.15 && r.hy < 0.4 && k.length === 1 && k[0].f === 0, `(2) blue dot dragged right / a little up = turned right, looking up a bit; keyed at 0 (hx ${r.hx.toFixed(2)}, hy ${r.hy.toFixed(2)})`);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  // (3) Shift = one direction only (frame 12): mostly up = pure look up
  await S(() => window.__t2.useApp.getState().setFrame(12)); g = await ring(); await drag(g.cx, g.cy, g.cx + g.R * 0.15, g.cy - g.R * 0.6, ["Shift"]);
  r = await rig(); ok(r.hx === 0 && r.hy > 0.6 && (await keys("rig.hy")).some((q) => q.f === 12), `(3) Shift: a clean look up (hx 0, hy ${r.hy.toFixed(2)}) keyed at 12`);
  // (4) the orange handle along the ring = tilt
  g = await ring(); const a0 = -Math.PI / 4 + (g.tilt * Math.PI) / 180, hx0 = g.cx + Math.cos(a0) * g.R, hy0 = g.cy + Math.sin(a0) * g.R, a1 = a0 + (20 * Math.PI) / 180;
  await drag(hx0, hy0, g.cx + Math.cos(a1) * g.R, g.cy + Math.sin(a1) * g.R); r = await rig();
  ok(g.hb && Math.abs(r.pose[g.hb] - 20) < 3 && (await keys("rig.r." + g.hb)).some((q) => q.f === 12), `(4) orange handle dragged 20° round the ring = the head tilts ${r.pose[g.hb].toFixed(1)}° (Head bone key)`);
  // (5) double-click inside = the front
  g = await ring(); await p.mouse.dblclick(g.cx - g.R * 0.2, g.cy + g.R * 0.2); await wait(200); r = await rig();
  ok(r.hx === 0 && r.hy === 0 && r.pose[g.hb] === 0, "(5) double-click inside the ring = front (turn, up / down, tilt keyed 0)");
  // (6) the window: Turn 50 typed = a ¾ view key
  await p.fill('[data-editor="hturn"] [data-ht="hx"]', "50"); await p.press('[data-editor="hturn"] [data-ht="hx"]', "Enter"); await wait(150);
  r = await rig(); ok(Math.abs(r.hx - 0.5) < 1e-6, "(6) the window: Turn 50 % typed = a ¾ turn key");
  await p.click('[data-editor="hturn"] [data-htb="front"]'); await wait(100); ok((await rig()).hx === 0, "(6) ⟲ Front");
  // (7) H = the gizmo; the guide
  await S(() => window.__t2.useApp.getState().setTool("select")); await p.mouse.move(300, 500); await p.keyboard.press("h"); await wait(150);
  ok(await S(() => window.__t2.useApp.getState().tool) === "hturn", "(7) H = the head turn gizmo");
  await p.click('[data-editor="hturn"] .guide-btn'); await wait(200); ok(/Head Turn gizmo/.test(await p.textContent("body")) && /Orange handle/.test(await p.textContent("body")), "(8) the 📖 guide opens on the Head Turn gizmo");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  console.log(fails ? fails + " FAILED" : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
