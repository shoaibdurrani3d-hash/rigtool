// Tooner 2 round 9d: object maps (Unity 2D style lighting). One normal map (the object's form) + one mask (rim strip) per object; the key
// light shades the side away from it, lamps light the side facing them and put a rim there; night is the global light, lamps add on top.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage6a.cjs
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
  await p.addInitScript(() => { try { localStorage.setItem("t2.sections", JSON.stringify({ "la-moods": true, "la-maps": true })); } catch (e) {} });
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(250); await S(() => window.__t2.idle()); return S((q) => window.__t2.probe(q), pts); };
  const lum = (q) => q[0] + q[1] + q[2];
  const sh = (id, x, y, geom, c, depth = 1) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: { type: "solid", color: c }, stroke: null });
  const load = (ns, extra = {}) => S(([ns, extra]) => { const s = window.__t2.useApp.getState(), o = {}; for (const n of ns) o[n.id] = n; s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: o, root: ns.map((n) => n.id), lights: [], autoLights: false, anim: undefined, mods: undefined, sun: undefined, mapLight: undefined, ...extra } }); }, [ns, extra]);
  const lamp = (x, y, c, extra = {}) => ({ id: "L" + x, type: "point", name: "Lamp", on: true, x, y, angle: 0, color: c, intensity: 1.2, radius: 800, spread: 40, rim: 0, halo: 0, link: "all", ids: [], ...extra });
  const setLights = (L) => S((L) => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.setScene({ ...sc, lights: L }, "lights"); }, L);
  // ===== (1) the Maps section switches an object's maps on
  await load([sh("Bg", 960, 540, { type: "rect", w: 1920, h: 1080 }, "#30303a", 0), sh("Ball", 960, 540, { type: "ellipse", rx: 220, ry: 220 }, "#8a6a4a")]);
  await p.keyboard.press("Home"); await p.waitForTimeout(300);
  const Lp = [800, 540], Rp = [1120, 540], Re = [1172, 540], Le = [748, 540];
  await setLights([lamp(1500, 540, "#ff4fd0")]);
  const flat = await probe([Lp, Rp]);
  await S(() => window.__t2.useApp.getState().select(["Ball"])); await p.waitForTimeout(150);
  await p.check(".maps-on");
  ok((await S(() => window.__t2.useApp.getState().doc.scene.nodes.Ball.extra.maps.on)) === true, "(1) shape inspector: Maps on");
  // ===== (2) a lamp on the right lights the right side, the left side gets little; rim on the right edge in the lamp's colour
  await S(() => window.__t2.useApp.getState().select([]));
  await setLights([]); const nol = await probe([Lp, Rp]); await setLights([lamp(1500, 540, "#ff4fd0")]);
  const lit = await probe([Lp, Rp, Re, Le]);
  ok(lum(lit[1]) - lum(nol[1]) > lum(lit[0]) - lum(nol[0]) + 60, `(2) lamp on the right: it lights the right side, not the left (+${lum(lit[1]) - lum(nol[1])} vs +${lum(lit[0]) - lum(nol[0])})`);
  ok(lit[2][0] > lit[2][1] + 40 && lit[2][2] > lit[2][1] + 30 && lum(lit[2]) > lum(lit[3]) + 120, `(2) pink rim on the right edge only (${lit[2].slice(0, 3)} vs left edge ${lit[3].slice(0, 3)})`);
  await setLights([lamp(420, 540, "#ffc070")]);
  const lit2 = await probe([Lp, Rp]);
  ok(lum(lit2[0]) > lum(lit2[1]) + 60, `(2) lamp moved to the left: the shading follows (${lum(lit2[0])} vs ${lum(lit2[1])})`);
  // Soft vs sharp: the change from lit to unlit across the ball is steeper when sharp
  const row = []; for (let x = 760; x <= 1160; x += 40) row.push([x, 540]);
  const spread = (q) => { const l = q.map(lum), d = l.slice(1).map((v, i) => Math.abs(v - l[i])); return Math.max(...d) / Math.max(1, d.reduce((a, c) => a + c, 0)); };
  const soft = await probe(row);
  await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.setScene({ ...sc, nodes: { ...sc.nodes, Ball: { ...sc.nodes.Ball, extra: { maps: { on: true, sharp: 1 } } } } }, "sharp"); });
  const sharp = await probe(row);
  ok(spread(sharp) > spread(soft) + 0.1, `(2) Soft ↔ Sharp: the light-to-shadow edge gets sharper (${spread(soft).toFixed(2)} -> ${spread(sharp).toFixed(2)})`);
  // ===== (3) map view: the normal map (flat centre = blue-violet, right side = more red)
  await S(() => { const r = window.__t2.renderer(); r.mapView = 1; }); await setLights([lamp(420, 541, "#ffc070")]);
  const nv = await probe([[960, 540], Rp]);
  ok(nv[0][2] > 200 && Math.abs(nv[0][0] - 128) < 30 && nv[1][0] > nv[0][0] + 40, `(3) Normal view: centre faces the viewer (${nv[0].slice(0, 3)}), right side faces right (${nv[1].slice(0, 3)})`);
  await S(() => { const r = window.__t2.renderer(); r.mapView = 0; }); await setLights([lamp(420, 540, "#ffc070")]);
  // ===== (4) night is the global light: the scene darkens, a lamp still lights what faces it
  await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.setScene({ ...sc, sun: { on: true, time: 22, warmth: 0, cloud: 0, strength: 1, horizon: 0.62, dir: 1, sky: false, shadows: false } }, "night"); });
  const night = await probe([Lp, Rp, [200, 200]]);
  await setLights([]); const dark = await probe([Lp, Rp]);
  ok(lum(night[0]) > lum(dark[0]) + 80 && lum(night[0]) > lum(night[1]) + 60, `(4) night: the lamp still lights the side facing it (${lum(night[0])} vs unlit night ${lum(dark[0])}, far side ${lum(night[1])})`);
  // ===== (5) light settings: rim only, height
  await setLights([lamp(1500, 540, "#ff4fd0", { surf: { rimOnly: true } })]);
  const ro = await probe([Rp, Re]);
  ok(lum(ro[0]) < lum(night[0]) && ro[1][0] > ro[1][1] + 30, `(5) Rim light only: no fill on the side (${lum(ro[0])}), rim on the edge (${ro[1].slice(0, 3)})`);
  // ===== (6) light setups and moods set the map shadow tint; the scene switch gives generators maps by kind
  await p.keyboard.press("Escape");
  const tint0 = await S(() => window.__t2.useApp.getState().doc.scene.mapLight?.tint);
  await p.click('button[data-mode="look"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.waitForTimeout(300);
  await p.locator('button[data-mood="moonlit-blue"]').click();
  const tint1 = await S(() => window.__t2.useApp.getState().doc.scene.mapLight?.tint);
  ok(tint1 === "#1f3a73" && tint1 !== tint0, `(6) a mood sets the shadow tint (${tint1})`);
  await p.check(".maplight-auto"); ok((await S(() => window.__t2.useApp.getState().doc.scene.mapLight.auto)) === true, "(6) Look & Light: maps on every object by kind");
  // ===== (7) an imported SVG drawing: each part tagged with its object (trees / rocks own maps; big backgrounds flat)
  const objs = await S(() => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#8ac"/><g id="tree"><g><ellipse cx="100" cy="100" rx="40" ry="50" fill="#264"/><rect x="95" y="150" width="10" height="60" fill="#642"/></g></g><g><polygon points="250,250 300,150 350,250" fill="#777"/><polygon points="280,250 300,200 320,250" fill="#000" opacity=".3"/></g></svg>`;
    return window.__t2.svgObjects ? window.__t2.svgObjects(svg) : null;
  });
  ok(Array.isArray(objs) && objs[0] === "-" && objs[1] === objs[2] && objs[1] !== "-" && objs[3] !== objs[1] && objs[3] !== "-" && objs[4] === objs[3] + "~", `(7) SVG import: sky flat, tree parts one object, rock its own, see-through shading lit by the rock's map (${JSON.stringify(objs)})`);
  // ===== (8) HDR light buffer: a brighter lamp keeps getting brighter (no hard clip at white), Soft tone mapping keeps the art's colour where unlit
  await load([sh("Bg", 960, 540, { type: "rect", w: 1920, h: 1080 }, "#30303a", 0), sh("Card", 960, 540, { type: "rect", w: 500, h: 400 }, "#c08060")]);
  const unlit = await probe([[960, 540]]);
  const at = async (I) => { await setLights([lamp(960, 540, "#ffd8a0", { intensity: I, radius: 900 })]); return (await probe([[960, 540], [1180, 700]])); };
  const i1 = await at(0.4), i2 = await at(1.2), i3 = await at(4);
  ok(lum(i1[0]) < 700 && lum(i2[0]) > lum(i1[0]) + 60 && lum(i3[0]) >= lum(i2[0]) && i2[0][2] > i1[0][2] + 40, `(8) HDR: a brighter lamp keeps getting brighter and heads to white (no flat clip of one colour) (${lum(i1[0])} -> ${lum(i2[0])} -> ${lum(i3[0])})`);
  ok(Math.abs(unlit[0][0] - 0xc0) < 6 && Math.abs(unlit[0][1] - 0x80) < 6, `(8) no lights: the art's colour unchanged (${unlit[0].slice(0, 3)})`);
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
