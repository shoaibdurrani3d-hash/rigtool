// Tooner 2 round 7 phase 5: Light & shadow on every object - inner shade (soft / edge / two-colour edge / auto tone) from the lights,
// on shapes and groups (imported SVG); cast shadows from each nearby light (far + near), soft / sharp, onto the object below.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5m.cjs   (SHOTS=1 saves docs/shots/ui/light-shadow.png)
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
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(120); await S(() => window.__t2.idle()); return S((q) => window.__t2.probe(q), pts); };
  const lum = (q) => q[0] + q[1] + q[2];
  const sh = (id, x, y, geom, c, parent = null) => ({ id, kind: "shape", name: id, parent, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: { type: "solid", color: c }, stroke: null });
  const G = { id: "G", kind: "group", name: "Imported SVG", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: ["G1", "G2"] };
  const ns = [sh("Sky", 960, 360, { type: "rect", w: 1920, h: 720 }, "#808890"), sh("Ground", 960, 900, { type: "rect", w: 1920, h: 360 }, "#8a9a7a"), sh("Ball", 700, 450, { type: "ellipse", rx: 120, ry: 120 }, "#c8c8c8"),
    sh("Box", 1200, 780, { type: "rect", w: 120, h: 160 }, "#a07050"), G, sh("G1", 300, 560, { type: "ellipse", rx: 80, ry: 80 }, "#c04040", "G"), sh("G2", 300, 680, { type: "rect", w: 140, h: 80 }, "#4060c0", "G"),
    sh("Table", 1650, 820, { type: "rect", w: 300, h: 40 }, "#d0b080"), sh("Cup", 1600, 770, { type: "rect", w: 50, h: 60 }, "#e0e0e0")];
  const L = { id: "L", type: "point", name: "Lamp", on: true, x: 260, y: 160, angle: 0, color: "#ffffff", intensity: 0.6, radius: 2600, spread: 30, rim: 0, halo: 0, link: "all", ids: [], falloff: "constant" };
  await S(([ns, L]) => { const s = window.__t2.useApp.getState(), o = {}; for (const n of ns) o[n.id] = n; s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: o, root: ["Sky", "Ground", "Ball", "Box", "G", "Table", "Cup"], lights: [L], anim: undefined, mods: undefined, sun: undefined } }); }, [ns, L]);
  await p.keyboard.press("Home"); await p.waitForTimeout(300);
  // light at upper-left of the ball: far side (lower-right) vs near side (upper-left)
  const far = [790, 510], near = [620, 400], mid = [700, 450];
  const base = await probe([far, near, mid]);
  await S(() => window.__t2.useApp.getState().select(["Ball"]));
  ok(await p.locator(".light-shadow h5").isVisible(), "(0) the object panel has a Light & shadow section");
  await p.check(".shade-on"); let q = await probe([far, near, mid]);
  ok(lum(q[0]) < lum(base[0]) - 40 && Math.abs(lum(q[1]) - lum(base[1])) < 12, `(1) Soft shade darkens the side away from the light, not the lit side (${lum(base[0])} -> ${lum(q[0])}, lit ${lum(base[1])} -> ${lum(q[1])})`);
  await p.click('.shade-type [data-v="edge"]'); const qe = await probe([[805, 520], [745, 485]]);
  ok(lum(qe[0]) < lum(base[0]) - 60, `(2) Edge: a hard dark crescent at the far edge (${lum(qe[0])})`);
  await p.click('.shade-type [data-v="duo"]'); await p.locator('.shade-editor label.prop:has(> span:text-is("Rim colour (lit side)")) input[type=color]').fill("#ff00ff");
  const qd = await probe([[605, 385], far]); ok(qd[0][1] < qd[0][0] - 40 && qd[0][1] < qd[0][2] - 40 && lum(qd[1]) < lum(base[0]) - 40, `(3) Two-colour edge: rim colour on the lit side + shade on the far side (${qd[0].slice(0, 3)})`);
  await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.setScene({ ...sc, nodes: { ...sc.nodes, Ball: { ...sc.nodes.Ball, fill: { type: "solid", color: "#c03030" } } } }, "red"); });
  await p.uncheck(".shade-on"); const red0 = (await probe([[785, 505]]))[0]; await p.check(".shade-on");
  await p.click('.shade-type [data-v="tone"]'); const qt = await probe([[785, 505], [605, 385], mid]);
  ok(lum(qt[0]) < lum(red0) - 20 && qt[0][0] > qt[0][2] * 1.8, `(4) Auto tone: the far side is the object's own red, darker (${qt[0].slice(0, 3)} vs ${red0.slice(0, 3)})`);
  ok(qt[1][0] > red0[0] + 8 || qt[1][1] > red0[1] + 8, `(4) ...and the lit side lighter (${qt[1].slice(0, 3)})`);
  // (5) a group (imported SVG): the shade applies to the shapes inside
  const g0 = await probe([[355, 615]]); await S(() => window.__t2.useApp.getState().select(["G"])); await p.check(".shade-on"); const g1 = await probe([[355, 615]]);
  ok(lum(g1[0]) < lum(g0[0]) - 30, `(5) shade on a group shades its shapes (${lum(g0[0])} -> ${lum(g1[0])})`);
  // (6) cast shadow from the lamp: to the right of the box (away from the light), near + far
  const gr = [[1400, 872], [1000, 872], [1262, 862]], c0 = await probe(gr);
  await S(() => window.__t2.useApp.getState().select(["Box"])); await p.check(".cast-on");
  ok(await p.locator(".cast-lights").isChecked(), "(6) Shadows from nearby lights is on by default when the scene has lights");
  let c1 = await probe(gr); ok(lum(c1[0]) < lum(c0[0]) - 25 && Math.abs(lum(c1[1]) - lum(c0[1])) < 10, `(6) the box's shadow falls away from the lamp (right ${lum(c0[0])} -> ${lum(c1[0])}, left ${lum(c0[1])} -> ${lum(c1[1])})`);
  await p.uncheck(".cast-far"); let c2 = await probe(gr); ok(lum(c2[0]) > lum(c1[0]) + 15 && lum(c2[2]) < lum(c0[2]) - 25, `(6) Near only: the contact shadow at the base stays, the long one goes (${lum(c2[0])}, base ${lum(c2[2])})`);
  await p.check(".cast-far"); await p.click('.cast-kind [data-v="sharp"]'); ok((await S(() => window.__t2.useApp.getState().doc.scene.nodes.Box.extra.cast.kind)) === "sharp" && !(await p.locator('.cast-editor label.prop:has(> span:text-is("Softness"))').count()), "(7) Sharp shadows (no softness)");
  // (8) onto the object below: the cup's shadow only on the table
  await S(() => window.__t2.useApp.getState().select(["Cup"])); await p.check(".cast-on"); await p.selectOption(".cast-editor .shadow-onto", "@below");
  const cupScene = await S(() => window.__t2.useApp.getState().doc.scene.nodes.Cup.extra.cast.onto); ok(cupScene === "@below", "(8) Falls on: the object below it");
  const t1 = await probe([[1680, 815], [1760, 860]]); await p.selectOption(".cast-editor .shadow-onto", ""); const t2 = await probe([[1680, 815], [1760, 860]]);
  ok(lum(t1[0]) < lum(t2[0]) + 8 && lum(t1[1]) >= lum(t2[1]) - 2, `(8) on the table it shows, past the table's edge it doesn't (${lum(t1[0])}/${lum(t1[1])} vs ground ${lum(t2[1])})`);
  if (process.env.SHOTS) { await S(() => window.__t2.useApp.getState().select(["Box"])); await p.selectOption(".cast-editor .shadow-onto", "@below").catch(() => {}); await S(() => window.__t2.useApp.getState().select(["Ball"])); await S(() => window.__t2.idle()); await p.waitForTimeout(400); await p.screenshot({ path: "docs/shots/ui/light-shadow.png" }); }
  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails ? `${fails} FAILED` : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
