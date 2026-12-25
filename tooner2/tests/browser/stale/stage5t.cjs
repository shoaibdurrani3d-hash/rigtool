// Tooner 2 round 8a + 8b: shadows ruled by the lights + keyable light / gradient-layer settings.
// 8a: the soft inner shade is one smooth ramp (no hard bands); one cast shadow per light (no near + far pair), sharp / soft, strength,
//     colour from the light's own Shadows settings; inner shade size / strength / colour from the light (objects can tick "own settings").
// 8b: light settings (X, Y, intensity, colour, range...) have ◇ key buttons; gradient / light layers from the Depth view key their
//     settings, and the timeline shows their settings rows instead of move / rotate / scale.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5t.cjs   (SHOTS=1 saves docs/shots/ui/light-shadows-8a.png)
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 })).newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(150); await S(() => window.__t2.idle()); return S((q) => window.__t2.probe(q), pts); };
  const lum = (q) => q[0] + q[1] + q[2];
  const mode = async (m) => { await p.click(`[data-mode="${m}"]`); await p.waitForTimeout(300); };
  const sh = (id, x, y, geom, c) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: { type: "solid", color: c }, stroke: null });
  const ns = [sh("Sky", 960, 360, { type: "rect", w: 1920, h: 720 }, "#808890"), sh("Ground", 960, 900, { type: "rect", w: 1920, h: 360 }, "#8a9a7a"), sh("Ball", 700, 450, { type: "ellipse", rx: 160, ry: 160 }, "#c8c8c8"),
    sh("Box", 1200, 780, { type: "rect", w: 120, h: 160 }, "#a07050")];
  const L = { id: "L", type: "point", name: "Lamp", on: true, x: 260, y: 160, angle: 0, color: "#ffffff", intensity: 0.6, radius: 2600, spread: 30, rim: 0, halo: 0, link: "all", ids: [], falloff: "constant" };
  await S(([ns, L]) => { const s = window.__t2.useApp.getState(), o = {}; for (const n of ns) o[n.id] = n; s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: o, root: ["Sky", "Ground", "Ball", "Box"], lights: [L], anim: undefined, mods: undefined, sun: undefined } }); }, [ns, L]);
  await p.keyboard.press("Home"); await p.waitForTimeout(300);
  // ===== (1) soft inner shade: a smooth ramp from the far edge inward (the old one was 6 hard bands)
  await S(() => window.__t2.useApp.getState().select(["Ball"])); await p.check(".shade-on");
  ok(await p.locator(".shade-from-light").waitFor({ state: "attached", timeout: 3000 }).then(() => true, () => false), "(1) the shade says its size / strength / colour come from the light");
  const ux = 0.6, uy = 0.8, line = Array.from({ length: 40 }, (_, i) => [700 + ux * (155 - i * 2.5), 450 + uy * (155 - i * 2.5)]);      // far edge -> 100 px in, away from the light
  const ramp = (await probe(line)).map(lum);
  const steps = ramp.slice(1).map((v, i) => v - ramp[i]), big = Math.max(...steps.map(Math.abs)), levels = new Set(ramp.map((v) => Math.round(v / 3))).size;
  ok(ramp[ramp.length - 1] > ramp[0] + 40 && big < 22 && levels >= 12, `(1) the shade fades smoothly (no bands): ${ramp[0]} -> ${ramp[ramp.length - 1]}, biggest step ${big}, ${levels} levels`);
  // ===== (2) the light rules the shade: its Inner shade colour / strength
  await mode("look"); await p.click('.light-row[data-light="L"]'); await p.waitForTimeout(150);
  ok(await p.locator(".light-shadows h5").isVisible(), "(2) the light has a Shadows section");
  const far0 = (await probe([[700 + ux * 140, 450 + uy * 140]]))[0];
  await p.locator(".lsh-shade-color").fill("#ff0000"); await p.locator('[data-k="lshShadeOp"] input').fill("1");
  const far1 = (await probe([[700 + ux * 140, 450 + uy * 140]]))[0];
  ok(far1[0] > far1[2] + 60 && far1[0] > far0[0] - 5, `(2) the light's inner shade colour + strength reach the ball (${far0.slice(0, 3)} -> ${far1.slice(0, 3)})`);
  await mode("environment"); await S(() => window.__t2.useApp.getState().select(["Ball"])); await p.click('[data-tab="object"]').catch(() => {});
  await p.check(".shade-own"); const far2 = (await probe([[700 + ux * 140, 450 + uy * 140]]))[0];
  ok(Math.abs(far2[0] - far2[2]) < 25, `(2) "Own settings" on the object: its own shade again (${far2.slice(0, 3)})`);
  // ===== (3) cast shadow: ONE per light, from the light's settings
  const gr = [[1300, 866], [1400, 875], [1000, 872]], c0 = await probe(gr);
  await S(() => window.__t2.useApp.getState().select(["Box"])); await p.check(".cast-on");
  ok(!(await p.locator(".cast-near").count()) && !(await p.locator(".cast-far").count()), "(3) no Near / Far pair any more");
  ok(await p.locator(".cast-from-lights").waitFor({ state: "attached", timeout: 3000 }).then(() => true, () => false) && !(await p.locator(".cast-kind").count()), "(3) the object's cast panel points to the light's settings");
  const c1 = await probe(gr);
  ok(lum(c1[1]) < lum(c0[1]) - 20 && Math.abs(lum(c1[2]) - lum(c0[2])) < 10, `(3) the box's shadow falls away from the lamp (right ${lum(c0[1])} -> ${lum(c1[1])}, left ${lum(c1[2])})`);
  await mode("look"); await p.click('.light-row[data-light="L"]'); await p.click('.lsh-kind [data-v="sharp"]');
  const c2 = await probe(gr);
  ok(Math.abs(lum(c2[0]) - lum(c2[1])) < 14, `(3) one shadow: as dark at the base as further out (base ${lum(c2[0])}, out ${lum(c2[1])}; a near + far pair is darker at the base)`);
  ok(!(await p.locator('[data-k="lshSoft"]').count()), "(3) Sharp: no softness slider");
  await p.locator(".lsh-color").fill("#0000c0"); const c3 = await probe(gr);
  ok(c3[1][2] > c3[1][0] + 25, `(3) the light's shadow colour (${c3[1].slice(0, 3)})`);
  await p.locator('[data-k="lshOp"] input').fill("0"); const c4 = await probe(gr);
  ok(Math.abs(lum(c4[1]) - lum(c0[1])) < 8, `(3) shadow strength 0: no shadow (${lum(c4[1])} vs ${lum(c0[1])})`);
  await p.uncheck(".lsh-on"); ok((await S(() => window.__t2.useApp.getState().doc.scene.lights[0].shadow.on)) === false, "(3) a light can throw no shadows / shade at all");
  await p.check(".lsh-on"); await p.locator('[data-k="lshOp"] input').fill("0.6");
  // ===== (4) 8b: keyable light settings
  ok(await p.locator('[data-k="lightI"] .keybtn').isVisible() && await p.locator(".light-xy .keybtn").count() === 2, "(4) key buttons on intensity and on the new X / Y fields");
  await p.locator('[data-k="lightI"] .keybtn').click();
  await S(() => window.__t2.useApp.getState().setFrame(48)); await p.waitForTimeout(100);
  await p.locator(".light-x").fill("900");
  let tr = await S(() => window.__t2.useApp.getState().doc.scene.anim.tracks["light:L"]);
  ok(tr && tr.intensity?.length === 1, "(4) ◇ Intensity: a key at the playhead");
  await p.locator(".light-xy .keybtn").first().click(); await S(() => window.__t2.useApp.getState().setFrame(0)); await p.waitForTimeout(80); await p.locator(".light-x").fill("260");
  tr = await S(() => window.__t2.useApp.getState().doc.scene.anim.tracks["light:L"]);
  ok(tr.x?.length === 2 && tr.x.find((k) => k.f === 48)?.v === 900 && tr.x.find((k) => k.f === 0)?.v === 260, `(4) X keyed at 0 and 48 (${JSON.stringify(tr.x?.map((k) => [k.f, k.v]))})`);
  await S(() => window.__t2.useApp.getState().setFrame(24)); await p.waitForTimeout(150);
  const mx = await S(() => window.__t2.useApp.getState().doc.scene.lights[0].x); ok(mx > 300 && mx < 880, `(4) the light moves between the keys (x at frame 24 = ${Math.round(mx)})`);
  await p.locator('.lsh-kind [data-v="soft"]').click();
  ok(await p.locator('label.prop:has(> span:text-is("Colour")) .keybtn').count() === 1, "(4) the colour has a key button too");
  // ===== (5) 8b: a gradient layer from the Depth view keys its SETTINGS; the timeline shows them, not move / rotate / scale
  await mode("environment"); await S(() => window.__t2.useApp.getState().select(["Ball"]));
  await p.click(".depth-toggle"); await p.waitForTimeout(300); await p.click(".depth-add-gradient"); await p.waitForTimeout(250);
  const gid = await S(() => { const s = window.__t2.useApp.getState().doc.scene; return s.root.find((id) => s.nodes[id].extra && s.nodes[id].extra.fx); });
  ok(!!gid, "(5) a gradient layer was added from the Depth view");
  await p.click(".depth-toggle"); await S((id) => window.__t2.useApp.getState().select([id]), gid); await p.waitForTimeout(200);
  const kb = p.locator(".fx-editor .keybtn"); ok(await kb.count() >= 4, `(5) its settings have key buttons (${await kb.count()})`);
  await kb.first().click();
  const ftr = await S((id) => window.__t2.useApp.getState().doc.scene.anim.tracks["fx:" + id], gid); ok(ftr && Object.keys(ftr).length === 1, "(5) ◇ keys that setting (" + (ftr ? Object.keys(ftr) : "") + ")");
  if (!(await S(() => window.__t2.useApp.getState().timeline))) await p.keyboard.press("Shift+T");
  await p.waitForTimeout(250);
  ok(!(await p.locator(`.tl-layer[data-layer="${gid}"]`).count()) && await p.locator(`.tl-layer[data-layer="fx:${gid}"]`).count() === 1, "(5) the timeline shows the gradient layer as its settings row (no move / rotate / scale row)");
  ok(await p.locator('.tl-layer[data-layer="light:L"]').count() === 1, "(5) ...and the light's row (X, Y, intensity, colour, range)");
  if (process.env.SHOTS) {
    await S((id) => { const s = window.__t2.useApp.getState(); const sc = s.doc.scene; const r = sc.root.filter((q) => q !== id); s.setScene({ ...sc, root: r, nodes: Object.fromEntries(Object.entries(sc.nodes).filter(([k]) => k !== id)) }, "rm"); s.setFrame(0); }, gid);
    await S(() => window.__t2.useApp.getState().select(["Box"])); await p.uncheck(".shade-own").catch(() => {}); await mode("look"); await p.click('.light-row[data-light="L"]'); await S(() => window.__t2.idle()); await p.waitForTimeout(500);
    await p.screenshot({ path: "docs/shots/ui/light-shadows-8a.png" });
  }
  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails ? `${fails} FAILED` : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
