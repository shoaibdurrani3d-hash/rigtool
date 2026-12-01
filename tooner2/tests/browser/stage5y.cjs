// Tooner 2 round 9a + 9b: surface lighting. Look & Light -> Surface lighting on; an object's Surface (Own, profile, depth, shine);
// the key light shades the far side, a lamp lights the side facing it, a rim-only light lights the edges facing it, a multiply light
// darkens; light shape / shadow shape buttons; generators get a surface by kind.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5y.cjs   (SHOTS=1 saves docs/shots/ui/surface-*.png)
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
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(200); await S(() => window.__t2.idle()); await p.waitForTimeout(100); return S((q) => window.__t2.probe(q), pts); };
  const lum = (q) => q[0] + q[1] + q[2];
  const mode = async (m) => { await p.click(`[data-mode="${m}"]`); await p.waitForTimeout(300); };
  const shot = async (name) => { if (!process.env.SHOTS) return; await S(() => window.__t2.useApp.getState().select([])); await p.waitForTimeout(500); await S(() => window.__t2.idle()); const r = await S(() => { const a = window.__t2.worldToClient(0, 0), c = window.__t2.worldToClient(1920, 1080); return [a[0], a[1], c[0] - a[0], c[1] - a[1]]; }); await p.screenshot({ path: `docs/shots/ui/${name}.png`, clip: { x: r[0], y: r[1], width: r[2], height: r[3] } }); };
  const sh = (id, x, y, geom, c, depth = 1) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: { type: "solid", color: c }, stroke: null });
  const ns = [sh("Floor", 960, 540, { type: "rect", w: 1920, h: 1080 }, "#3a4a5a", 0), sh("Ball", 700, 520, { type: "ellipse", rx: 220, ry: 220 }, "#b03030"), sh("Box", 1350, 520, { type: "rect", w: 360, h: 300 }, "#3070c0")];
  await S((ns) => { const s = window.__t2.useApp.getState(), o = {}; for (const n of ns) o[n.id] = n; s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: o, root: ns.map((n) => n.id), lights: [], anim: undefined, mods: undefined, sun: undefined } }); }, ns);
  await p.keyboard.press("Home"); await p.waitForTimeout(300);
  const TL = [560, 380], BR = [840, 660], C = [700, 520];
  const flat = await probe([TL, BR]);
  // (1) scene switch
  await mode("look"); if (!(await p.locator(".surf-on").count())) await p.locator("text=Surface lighting (normal maps)").first().click();
  await p.check(".surf-on"); ok((await S(() => window.__t2.useApp.getState().doc.scene.surface.on)) === true, "(1) Look & Light: Surface lighting on");
  ok(await p.locator('[data-k="surfElev"]').isVisible() && await p.locator(".surf-amb").count() === 1, "(1) key light height, shade, rim, ambient settings");
  // (2) the ball gets its own round surface: the key light (top-left) shades the far side
  await mode("environment"); await S(() => window.__t2.useApp.getState().select(["Ball"])); await p.waitForTimeout(150);
  await p.click('.surf-mode [data-v="own"]'); await p.click('.surf-profile [data-v="round"]');
  ok((await S(() => window.__t2.useApp.getState().doc.scene.nodes.Ball.extra.surf.profile)) === "round", "(2) Surface: Own, Round");
  const lit = await probe([TL, BR, C]);
  ok(lum(lit[1]) < lum(flat[1]) - 50 && lum(lit[0]) > lum(lit[1]) + 60, `(2) the side away from the key light gets darker, the lit side stays bright (TL ${lum(lit[0])}, BR ${lum(flat[1])} -> ${lum(lit[1])})`);
  await p.click('.surf-profile [data-v="flat"]'); const fl = await probe([[700, 520], [880, 520]]);
  ok(Math.abs(lum(fl[0]) - lum(flat[0])) < 40, `(2) Flat + edge: the middle stays as drawn (${lum(fl[0])} vs ${lum(flat[0])})`);
  await p.click('.surf-profile [data-v="round"]');
  await shot("surface-ball-key");
  // (3) a lamp low on the right: the right side brighter than the left (key shade off to see the lamp alone)
  await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.setScene({ ...sc, surface: { ...sc.surface, shade: 0, rim: 0 }, lights: [{ id: "L", type: "point", name: "Lamp", on: true, x: 1050, y: 520, angle: 0, color: "#ffd890", intensity: 1, radius: 900, spread: 30, rim: 0, halo: 0, link: "all", ids: [], shadow: { height: 120 } }] }, "lamp"); });
  const lp = await probe([[520, 520], [880, 520]]);
  ok(lum(lp[1]) > lum(lp[0]) + 60, `(3) a lamp on the right lights the side facing it (left ${lum(lp[0])}, right ${lum(lp[1])})`);
  // (4) light settings: rim only, multiply
  await mode("look"); await p.click('.light-row[data-light="L"]'); await p.waitForTimeout(150);
  ok(await p.locator(".light-surf h5").isVisible(), "(4) the light has a Surfaces section");
  const edge = [912, 520], mid = [800, 520];
  const e0 = await probe([edge, mid]);
  await p.check(".lsurf-rimonly"); await p.locator('[data-k="lsurfRim"] input').fill("3");
  const e1 = await probe([edge, mid]);
  ok(lum(e1[1]) < lum(e0[1]) - 30 && lum(e1[0]) - lum(e1[1]) > lum(e0[0]) - lum(e0[1]), `(4) Rim light only: the middle loses the lamp, the edge facing it keeps a bright rim (edge ${lum(e1[0])}, middle ${lum(e1[1])})`);
  await p.uncheck(".lsurf-rimonly"); await p.click('.lsurf-blend [data-v="multiply"]');
  await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.setScene({ ...sc, lights: sc.lights.map((L) => ({ ...L, color: "#202040" })) }, "dark light"); });
  const m1 = await probe([mid, [1350, 520]]);
  ok(lum(m1[0]) < lum(flat[0]) - 40, `(4) Multiply (negative light): darkens what it reaches (${lum(flat[0])} -> ${lum(m1[0])})`);
  await p.click('.lsurf-blend [data-v="add"]');
  // (5) light shape / shadow shape buttons
  await mode("environment"); await S(() => window.__t2.useApp.getState().select(["Box"])); await p.waitForTimeout(150);
  await p.click(".make-shadow-shape"); let bx = await S(() => window.__t2.useApp.getState().doc.scene.nodes.Box);
  ok(bx.blend === "multiply" && /shadow shape$/.test(bx.name) && bx.blur >= 24, "(5) ◐ Shadow shape: multiply, soft edge");
  await p.click(".make-light-shape"); bx = await S(() => window.__t2.useApp.getState().doc.scene.nodes.Box);
  ok(bx.blend === "add" && /light shape$/.test(bx.name), "(5) ✦ Light shape: adds light");
  // (6) generators: Auto by kind
  await p.keyboard.press("Escape"); await p.selectOption(".quick-theme", "day"); await p.click('[data-quick="forest"]'); await p.waitForTimeout(1500);
  await S(() => { const s = window.__t2.useApp.getState(); s.setScene({ ...s.doc.scene, surface: { on: true } }, "surface on"); });
  const pine = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; return sc.root.find((id) => sc.nodes[id].gen && sc.nodes[id].gen.asset === "pine"); });
  await S((g) => window.__t2.useApp.getState().select([g]), pine); await p.waitForTimeout(200); await p.click('[data-ptab="object"]').catch(() => {});
  ok(await p.locator('.surf-mode [data-v="auto"].on').count() === 1, "(6) a pine generator: Surface Auto (round, by its kind)");
  await shot("surface-forest");
  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails ? `${fails} FAILED` : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
