// Tooner 2 round 9c: blob shadows (follow the sun / lamps; per item for generators), custom caster outline, day-shaped shadows.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5z.cjs   (SHOTS=1 saves docs/shots/ui/shadows-9c-*.png)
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
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(200); await S(() => window.__t2.idle()); return S((q) => window.__t2.probe(q), pts); };
  const lum = (q) => q[0] + q[1] + q[2];
  const shot = async (name) => { if (!process.env.SHOTS) return; await S(() => window.__t2.useApp.getState().select([])); await p.waitForTimeout(500); await S(() => window.__t2.idle()); const r = await S(() => { const a = window.__t2.worldToClient(0, 0), c = window.__t2.worldToClient(1920, 1080); return [a[0], a[1], c[0] - a[0], c[1] - a[1]]; }); await p.screenshot({ path: `docs/shots/ui/${name}.png`, clip: { x: r[0], y: r[1], width: r[2], height: r[3] } }); };
  const setTime = (t) => S((t) => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.setScene({ ...sc, sun: { ...sc.sun, time: t } }, "time"); }, t);
  const sh = (id, x, y, geom, c, depth = 1) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: { type: "solid", color: c }, stroke: null });
  const load = (ns) => S((ns) => { const s = window.__t2.useApp.getState(), o = {}; for (const n of ns) o[n.id] = n; s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: o, root: ns.map((n) => n.id), lights: [], anim: undefined, mods: undefined, shadowView: "side", sun: { on: true, time: 9, warmth: 0, cloud: 0, strength: 1, horizon: 0.62, dir: 1, sky: false, shadows: true } } }); }, ns);
  // ===== (1) blob shadow on an object, follows the sun
  await load([sh("Sky", 960, 330, { type: "rect", w: 1920, h: 660 }, "#9ab8d8", 0), sh("Ground", 960, 870, { type: "rect", w: 1920, h: 420 }, "#7a9a5a"), sh("Tree", 960, 560, { type: "ellipse", rx: 110, ry: 160 }, "#2a6a2a")]);
  await p.keyboard.press("Home"); await p.waitForTimeout(300);
  const R = [1090, 724], L = [830, 724], noShadow = await probe([R, L]);
  await S(() => window.__t2.useApp.getState().select(["Tree"])); await p.waitForTimeout(150); await p.check(".cast-on"); await p.click('.cast-style [data-v="blob"]');
  ok((await S(() => window.__t2.useApp.getState().doc.scene.nodes.Tree.extra.cast.style)) === "blob", "(1) Cast shadow Style: Blob");
  const m9 = await probe([R, L]);
  ok(lum(m9[0]) < lum(noShadow[0]) - 25 && lum(m9[0]) < lum(m9[1]) - 15, `(1) 9:00, sun on the left: the blob stretches to the right (right ${lum(m9[0])}, left ${lum(m9[1])})`);
  await shot("shadows-9c-blob-morning");
  await setTime(16.5); const m16 = await probe([R, L]);
  ok(lum(m16[1]) < lum(m16[0]) - 15, `(1) 16:30, sun on the right: it swings to the left (right ${lum(m16[0])}, left ${lum(m16[1])})`);
  await setTime(12); const m12 = await probe([R, L, [960, 724]]);
  ok(lum(m12[2]) < lum(noShadow[0]) - 25 && Math.abs(lum(m12[0]) - lum(m12[1])) < 30, `(1) noon: short, under it (${lum(m12[2])}, sides ${lum(m12[0])}/${lum(m12[1])})`);
  // ===== (2) custom caster outline
  await load([sh("Sky", 960, 330, { type: "rect", w: 1920, h: 660 }, "#9ab8d8", 0), sh("Ground", 960, 870, { type: "rect", w: 1920, h: 420 }, "#7a9a5a"), sh("Box", 760, 520, { type: "rect", w: 300, h: 360 }, "#3060b0"), sh("Legs", 1300, 600, { type: "rect", w: 120, h: 80 }, "#e04040")]);
  await S(() => window.__t2.useApp.getState().select(["Box"])); await p.waitForTimeout(150); await p.check(".cast-on"); await p.click('.cast-caster [data-v="custom"]');
  ok(await p.locator(".caster-pick").isVisible(), "(2) Casts from: Outline shows how to pick it");
  await S(() => window.__t2.useApp.getState().select(["Box", "Legs"])); await p.waitForTimeout(150); await p.click(".caster-use");
  const cs = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; return { id: sc.nodes.Box.extra.cast.casterId, hid: sc.nodes.Legs.extra.isCaster }; });
  ok(cs.id === "Legs" && cs.hid === true, "(2) the top one (Legs) became Box's hidden outline");
  const lg = await probe([[1300, 600]]); ok(lum(lg[0]) > 400 && lg[0][0] < lg[0][2] + 40, `(2) the outline itself is not drawn (${lg[0].slice(0, 3)})`);
  // ===== (3) generator: blob shadows under each item
  await p.keyboard.press("Escape"); await p.selectOption(".quick-theme", "day"); await p.click('[data-quick="park"]'); await p.waitForTimeout(1500);
  const gid = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; return sc.root.find((id) => sc.nodes[id].gen && sc.nodes[id].gen.asset === "roundtree"); });
  await S((g) => window.__t2.useApp.getState().select([g]), gid); await p.waitForTimeout(200);
  await p.check(".gen-blob"); ok((await S((g) => window.__t2.useApp.getState().doc.scene.nodes[g].extra.cast.style, gid)) === "blob", "(3) Generator: Blob shadows under each item");
  await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.setScene({ ...sc, sun: { on: true, time: 8.5, warmth: 0, cloud: 0, strength: 1, horizon: 0.62, dir: 1, sky: true, shadows: true } }, "sun"); });
  await shot("shadows-9c-park-blobs");
  // ===== (4) day-shaped shadow
  await load([sh("Ground", 960, 540, { type: "rect", w: 1920, h: 1080 }, "#b8c890", 0), { ...sh("House shadow", 900, 700, { type: "rect", w: 200, h: 120 }, "#3a3550"), blend: "multiply", opacity: 0.8 }]);
  await setTime(12); await S(() => window.__t2.useApp.getState().select(["House shadow"])); await p.waitForTimeout(150);
  await p.click(".day-keep"); let keys = await S(() => window.__t2.useApp.getState().doc.scene.nodes["House shadow"].extra.day);
  ok(keys.length === 1 && keys[0].t === 12, "(4) ◆ Keep this outline for 12:00");
  await setTime(17);
  await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene, n = sc.nodes["House shadow"]; s.setScene({ ...sc, nodes: { ...sc.nodes, "House shadow": { ...n, geom: { type: "path", d: n.geom.d.replace(/(^|\s)100(?=\s)/g, "$1400") } } } }, "reshape"); });
  await p.click(".day-keep"); keys = await S(() => window.__t2.useApp.getState().doc.scene.nodes["House shadow"].extra.day);
  ok(keys.length === 2, "(4) a second outline kept for 17:00 (reshaped wider)");
  const at = async (t) => { await setTime(t); return lum((await probe([[1100, 700]]))[0]); };
  const a12 = await at(12), a17 = await at(17), a145 = await at(14.5);
  ok(a17 < a12 - 40 && a145 < a12 - 20 && a145 > a17 - 5, `(4) the shadow grows from noon to evening, half way at 14:30 (x 1100: ${a12} -> ${a145} -> ${a17})`);
  await p.click('.day-key[data-t="12"] button.mini'); ok((await S(() => window.__t2.useApp.getState().doc.scene.sun.time)) === 12, "(4) clicking a kept time moves the sun there");
  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails ? `${fails} FAILED` : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
