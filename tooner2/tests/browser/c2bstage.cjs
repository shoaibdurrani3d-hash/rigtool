// Phase C2b in the app: a 3D street from the Character mode, a stick person standing in it (placed under its feet), the Stage tool (real
// drag on the ground), a keyed walk diagonally toward the camera then away with "turn to where it walks" (3/4 front -> back), on threes,
// the 3D camera keyed (tracking) on ones. SHOTS=dir writes frames.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.addInitScript(() => { try { localStorage.setItem("t2.charTab", "all"); } catch {} }); await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  await p.keyboard.press("Escape");
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: undefined, world: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.waitForSelector(".char-new");
  await p.click(".char-new").then(() => p.click(".ced-stick")).then(() => p.click(".ced-done")); await p.waitForTimeout(300);
  await p.click('[data-sec="ch-stage"] .sec-head'); await p.waitForTimeout(100);
  await p.click(".char-make-world"); await p.waitForTimeout(400);
  const st = () => S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); return { id: ch.id, t: ch.t, rig: ch.extra.rig, world: !!sc.world?.on, cam: sc.world?.cam }; });
  let s = await st();
  ok(s.world, "(1) Make a 3D street: the world is on");
  await p.check(".char-stage-on"); await p.waitForTimeout(200); s = await st();
  ok(s.rig.stage?.on && s.rig.stage.depth > 0 && s.rig.view === 0, `(2) stands in the 3D world under its feet (depth ${Math.round(s.rig.stage?.depth)}), facing the camera = front view`);
  // Stage tool: drag the feet to the right on the ground
  await p.keyboard.press("g"); await p.waitForTimeout(100);
  const x0 = s.rig.stage.x; let [cx, cy] = await w2c(s.t.x, s.t.y - 40), [tx] = await w2c(s.t.x + 200, s.t.y);
  await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(tx, cy, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(150); s = await st();
  ok(s.rig.stage.x > x0 + 50, `(3) Stage tool drag moves it on the ground (x ${Math.round(x0)} -> ${Math.round(s.rig.stage.x)})`);
  // a keyed walk: diagonally toward the camera, then away; turn to where it walks; on threes; the camera tracks (yaw keyed) on ones
  await S(([id]) => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, c = sc.world.cam, ch = sc.nodes[id], r = ch.extra.rig, x = r.stage.x, z = r.stage.z;
    const nr = { ...r, step: 3, stage: { ...r.stage, auto: true } };
    a.setScene({ ...sc, nodes: { ...sc.nodes, [id]: { ...ch, extra: { ...ch.extra, rig: nr } } }, anim: { fps: 24, frames: 72, camStep: 1, tracks: {
      [id]: { "rig.stage.x": [{ f: 0, v: x + 300 }, { f: 36, v: x }, { f: 72, v: x }], "rig.stage.z": [{ f: 0, v: z + 300 }, { f: 36, v: z }, { f: 72, v: z + 900 }] },
      "wcam:": { yaw: [{ f: 0, v: c.yaw }, { f: 72, v: c.yaw + 10 }] } } } }, "walk");
    a.setFrame(0); }, [s.id]);
  const at = async (f) => { await S((k) => window.__t2.useApp.getState().setFrame(k), f); await p.waitForTimeout(60); return st(); };
  const f10 = await at(10), f11 = await at(11), f12 = await at(12), f13 = await at(13), f50 = await at(50);
  ok(f10.rig.view > 290 && f10.rig.view < 340, `(4) walking diagonally toward the camera (to its left): 3/4 front view (${Math.round(f10.rig.view)}°)`);
  ok(Math.abs(f50.rig.view - 190) < 15, `(4) walking away: back view (${Math.round(f50.rig.view)}°, the camera turned 10°)`);
  ok(f12.rig.stage.x === f13.rig.stage.x && f12.rig.stage.x !== f10.rig.stage.x, "(5) the character on threes: the pose holds 3 frames");
  ok(f10.cam.yaw !== f11.cam.yaw, "(5) the camera on ones: moves every frame");
  ok(f50.t.sy < f10.t.sy, `(6) walking away it gets smaller (${f10.t.sy.toFixed(3)} -> ${f50.t.sy.toFixed(3)})`);
  if (process.env.SHOTS) { require("fs").mkdirSync(process.env.SHOTS, { recursive: true }); for (const f of [0, 20, 40, 60]) { await at(f); await p.waitForTimeout(2500); const vb = await p.locator(".t2-viewport").boundingBox(); await p.screenshot({ path: `${process.env.SHOTS}/f${f}.png`, clip: vb }); } }
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
