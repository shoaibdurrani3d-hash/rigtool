// Tooner 2 round 9 steps 1 + 2 (shadows).
// 1: cast shadows follow where the object IS (after keys, modifiers, physics) - a box falling with Gravity + Collision takes its shadow
//    down with it (it used to stay at the start).
// 2: Scene view Top: shadows fall straight AWAY from each light (a lamp in the middle: every object's shadow on its far side, like spokes),
//    longer when the light hangs lower; "Feet only" casts a small footprint; objects moving around the lamp swing their shadow.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5x.cjs   (SHOTS=1 saves docs/shots/ui/shadows-top-*.png, shadows-follow.png)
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
  const shot = async (name) => { if (!process.env.SHOTS) return; await S(() => window.__t2.useApp.getState().select([])); await p.waitForTimeout(400); const r = await S(() => { const a = window.__t2.worldToClient(0, 0), c = window.__t2.worldToClient(1920, 1080); return [a[0], a[1], c[0] - a[0], c[1] - a[1]]; }); await p.screenshot({ path: `docs/shots/ui/${name}.png`, clip: { x: r[0], y: r[1], width: r[2], height: r[3] } }); };
  const sh = (id, x, y, geom, c, cast = true) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: { type: "solid", color: c }, stroke: null, ...(cast ? { extra: { cast: { on: true, lights: true } } } : {}) });
  const load = (ns, lights, view, extra = {}) => S(([ns, lights, view, extra]) => { const s = window.__t2.useApp.getState(), o = {}; for (const n of ns) o[n.id] = n; s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: o, root: ns.map((n) => n.id), lights, shadowView: view, anim: undefined, mods: undefined, sun: undefined, ...extra } }); }, [ns, lights, view, extra]);
  const lamp = (x, y, extra = {}) => ({ id: "L", type: "point", name: "Lamp", on: true, x, y, angle: 0, color: "#fff0c8", intensity: 0.9, radius: 1500, spread: 30, rim: 0, halo: 0.3, link: "all", ids: [], ...extra });
  // ===== top view, lamp in the middle
  const floor = sh("Floor", 960, 540, { type: "rect", w: 1920, h: 1080 }, "#7fb069", false);
  const objs = [sh("Box", 560, 700, { type: "rect", w: 160, h: 110 }, "#2a5a9a"), sh("Ball", 1300, 330, { type: "ellipse", rx: 75, ry: 60 }, "#a01818"), sh("Crate", 1350, 760, { type: "rect", w: 110, h: 110 }, "#b07a40"), sh("Barrel", 600, 300, { type: "ellipse", rx: 55, ry: 55 }, "#6a4a7a")];
  await load([floor, ...objs], [lamp(960, 520)], "top"); await p.keyboard.press("Home"); await p.waitForTimeout(300);
  // each object: a point just beyond it AWAY from the lamp vs the same distance TOWARD the lamp
  const sides = async () => { const out = []; for (const o of objs) { const dx = o.t.x - 960, dy = o.t.y - 520, d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d, r = (o.geom.w ?? o.geom.rx * 2) * 0.5 + 30; const q = await probe([[o.t.x + ux * r, o.t.y + uy * r], [o.t.x - ux * r, o.t.y - uy * r]]); out.push([o.id, lum(q[0]), lum(q[1])]); } return out; };
  let sd = await sides();
  ok(sd.every(([, far, near]) => far < near - 40), `(1) top view: every shadow falls on the side away from the lamp (${sd.map(([i, f, n]) => i + " " + f + "/" + n).join(", ")})`);
  await shot("shadows-top-lamp");
  // the lamp hangs lower -> longer shadows
  const tip = async () => lum((await probe([[560 - 400 * 0.6, 700 + 180 * 0.6]]))[0]);
  const t0 = await tip();
  await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.setScene({ ...sc, lights: sc.lights.map((L) => ({ ...L, shadow: { height: 160 } })) }, "low lamp"); });
  const t1 = await tip(); ok(t1 < t0 - 25, `(2) a lower lamp gives longer shadows (far point ${t0} -> ${t1})`);
  await shot("shadows-top-low-lamp");
  // the panel controls
  await S(() => window.__t2.useApp.getState().select(["Box"])); await p.waitForTimeout(150);
  ok(await p.locator('.shadow-view [data-v="top"].on').count() === 1 && await p.locator(".cast-caster").count() === 1, "(3) the object panel: Scene view Top, Casts from (whole / feet)");
  const before = lum((await probe([[560 - 400 * 0.45, 700 + 180 * 0.45]]))[0]);
  await p.click('.cast-caster [data-v="feet"]'); const after = lum((await probe([[560 - 400 * 0.45, 700 + 180 * 0.45]]))[0]);
  ok(after > before + 20, `(3) Feet only: a small footprint shadow (a point down the old shadow gets lighter ${before} -> ${after})`);
  await p.click('.shadow-view [data-v="side"]'); ok((await S(() => window.__t2.useApp.getState().doc.scene.shadowView)) === "side", "(3) Scene view switches back to Side");
  await p.click('.shadow-view [data-v="top"]');
  await p.click('[data-mode="look"]'); await p.waitForTimeout(300); await p.click('.light-row[data-light="L"]'); ok(await p.locator('[data-k="lshH"]').isVisible(), "(3) the light's Shadows section has Light height (top view)"); await p.click('[data-mode="environment"]'); await p.waitForTimeout(300);
  // a box orbiting the lamp (keyframes): its shadow swings round
  const orb = sh("Runner", 760, 520, { type: "rect", w: 90, h: 90 }, "#e0c040");
  await load([floor, orb], [lamp(960, 520)], "top", { anim: { fps: 24, frames: 48, tracks: { Runner: { "t.x": [{ f: 0, v: 760 }, { f: 24, v: 1160 }], "t.y": [{ f: 0, v: 520 }, { f: 24, v: 520 }] } } } });
  await S(() => window.__t2.useApp.getState().setFrame(0)); const a0 = await probe([[650, 520], [870, 520]]);
  await S(() => window.__t2.useApp.getState().setFrame(24)); const a1 = await probe([[1270, 520], [1050, 520]]);
  ok(lum(a0[0]) < lum(a0[1]) - 30 && lum(a1[0]) < lum(a1[1]) - 30, `(4) moving past the lamp, the shadow swings to the other side (left ${lum(a0[0])}/${lum(a0[1])}, right ${lum(a1[0])}/${lum(a1[1])})`);
  // ===== step 1: side view, a box falling with Gravity + Collision takes its shadow down
  const box = sh("Box", 1100, 300, { type: "rect", w: 140, h: 140 }, "#2a5a9a"), ground = sh("Ground", 960, 940, { type: "rect", w: 1920, h: 280 }, "#8a9a7a", false), sky = sh("Sky", 960, 400, { type: "rect", w: 1920, h: 800 }, "#9ab8d8", false);
  await load([sky, ground, box], [lamp(500, 150)], "side");
  await S(() => window.__t2.useApp.getState().select(["Box"])); await p.click('[data-ptab="mods"]'); await p.selectOption(".mod-add", "gravity"); await p.selectOption(".mod-add", "collide"); await p.waitForTimeout(150);
  await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.setScene({ ...sc, mods: sc.mods.map((m) => (m.type === "collide" ? { ...m, p: { ...m.p, floor: 800 } } : m)) }, "floor 800"); });
  const area = (y0, y1) => { const q = []; for (let x = 1180; x <= 1380; x += 20) for (let y = y0; y <= y1; y += 4) q.push([x, y]); return q; };
  const darkest = async (y0, y1) => Math.min(...(await probe(area(y0, y1))).map(lum));
  await S(() => window.__t2.useApp.getState().setFrame(0)); const up0 = await darkest(372, 400), dn0 = await darkest(802, 826);
  await S(() => window.__t2.useApp.getState().setFrame(90)); const up1 = await darkest(372, 400), dn1 = await darkest(802, 826);
  ok(up0 < up1 - 40, `(5) before falling the shadow is up at its start, after falling it is gone from there (${up0} -> ${up1})`);
  ok(dn1 < dn0 - 40, `(5) after falling the shadow lies on the floor at its feet (${dn0} -> ${dn1})`);
  await shot("shadows-follow");
  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails ? `${fails} FAILED` : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
