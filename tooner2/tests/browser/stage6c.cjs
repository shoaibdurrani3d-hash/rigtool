// Tooner 2 round 9f: real 2D shadows (Unity ShadowCaster2D style): objects block a light; each throws its shadow away from it; an object
// never shadows itself; soft = light size (penumbra widens away from the caster); per object Blocks light auto / on / off.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage6c.cjs   (SHOTS=1 saves docs/shots/ui/real-shadows.png)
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
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(300); await S(() => window.__t2.idle()); return S((q) => window.__t2.probe(q), pts); };
  const lum = (q) => q[0] + q[1] + q[2];
  const sh = (id, x, y, geom, c, depth = 1) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: { type: "solid", color: c }, stroke: null });
  await S((ns) => { const s = window.__t2.useApp.getState(), o = {}; for (const n of ns) o[n.id] = n; s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: o, root: ns.map((n) => n.id), lights: [], autoLights: false, sun: undefined, mods: undefined, mapLight: undefined } }); },
    [sh("Ground", 960, 540, { type: "rect", w: 1920, h: 1080 }, "#506048"), sh("BoxL", 700, 540, { type: "rect", w: 120, h: 160 }, "#a07050"), sh("BoxR", 1220, 540, { type: "ellipse", rx: 70, ry: 70 }, "#5070a0")]);
  await p.keyboard.press("Home"); await p.waitForTimeout(200);
  const lamp = (occ) => S((occ) => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.setScene({ ...sc, lights: [{ id: "L1", type: "point", name: "Lamp", on: true, x: 960, y: 540, angle: 0, color: "#ffd8a0", intensity: 1.4, radius: 800, spread: 40, rim: 0, halo: 0, link: "all", ids: [], occ }] }, "lamp"); }, occ);
  const PTS = [[560, 540], [1360, 540], [700, 760], [770, 540], [1155, 540]];      // behind L, behind R, beside L (open), L lamp side, R lamp side
  await lamp({ on: false }); const off = await probe(PTS);
  // ===== (1) the lamp in the middle: each object's shadow falls away from it (outwards), the open ground keeps its light
  await lamp({ on: true, soft: 0.3, strength: 0.9 }); const on = await probe(PTS);
  ok(lum(on[0]) < lum(off[0]) - 25 && lum(on[1]) < lum(off[1]) - 25, `(1) both shadows fall outwards, away from the lamp in the middle (left ${lum(off[0])} -> ${lum(on[0])}, right ${lum(off[1])} -> ${lum(on[1])})`);
  ok(Math.abs(lum(on[2]) - lum(off[2])) < 8, `(1) open ground keeps the light (${lum(off[2])} / ${lum(on[2])})`);
  // ===== (2) an object never shadows itself: its lamp side stays lit
  ok(Math.abs(lum(on[3]) - lum(off[3])) < 8 && Math.abs(lum(on[4]) - lum(off[4])) < 8, `(2) the objects' lamp sides stay lit (${lum(off[3])}/${lum(on[3])}, ${lum(off[4])}/${lum(on[4])})`);
  // ===== (3) soft vs sharp: the shadow edge is wider when soft (measured across the edge far from the box)
  const edge = []; for (let y = 600; y <= 760; y += 10) edge.push([400, y]);
  const spreadOf = (q) => { const l = q.map(lum), lo = Math.min(...l), hi = Math.max(...l); return l.filter((v) => v > lo + (hi - lo) * 0.15 && v < hi - (hi - lo) * 0.15).length; };
  await lamp({ on: true, soft: 0, strength: 0.9 }); const sharp = await probe(edge);
  await lamp({ on: true, soft: 1, strength: 0.9 }); const soft = await probe(edge);
  ok(spreadOf(soft) > spreadOf(sharp), `(3) Softness (light size): a wider soft edge (${spreadOf(sharp)} -> ${spreadOf(soft)} px rows in the edge)`);
  if (process.env.SHOTS) { await lamp({ on: true, soft: 0.35, strength: 0.9 }); await probe(PTS); const r = await S(() => { const a = window.__t2.worldToClient(0, 0), z = window.__t2.worldToClient(1920, 1080); return [a[0], a[1], z[0] - a[0], z[1] - a[1]]; }); await p.screenshot({ path: "docs/shots/ui/real-shadows.png", clip: { x: r[0], y: r[1], width: r[2], height: r[3] } }); }
  // ===== (4) Blocks light: Off on one object removes its shadow
  await lamp({ on: true, soft: 0.3, strength: 0.9 });
  await S(() => window.__t2.useApp.getState().select(["BoxL"])); await p.waitForTimeout(150);
  await p.click('.caster-toggle [data-v="off"]');
  const noL = await probe(PTS);
  ok(lum(noL[0]) > lum(on[0]) + 20 && lum(noL[1]) < lum(off[1]) - 25, `(4) Blocks light Off: no shadow from that object, the other still has one (${lum(noL[0])}, ${lum(noL[1])})`);
  // ===== (5) the light's panel: the Real shadows switch
  await p.click('.caster-toggle [data-v="auto"]');
  ok((await S(() => window.__t2.useApp.getState().doc.scene.nodes.BoxL.extra?.caster)) === undefined, "(5) Blocks light back to Auto");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
