// Tooner 2 round 5: 3D-look world (camera presets / orbit tool, place objects on the ground, buildings show different faces from different
// angles, lakes with depth + mirror reflection, templates), Turntable of selected art, 2D drawn lakes with depth.
// Run: cd tooner2 && (npx vite --port 5200 &) ; NODE_PATH=/opt/node-tools/node_modules node tests/browser/stage3h.cjs
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  const idle = async () => { for (let i = 0; i < 4; i++) { await S(() => window.__t2.idle()); await p.waitForTimeout(100); } };
  const world = () => S(() => window.__t2.useApp.getState().doc.scene.world);
  const names = () => S(() => { const s = window.__t2.useApp.getState().doc.scene; return Object.values(s.nodes).map((n) => n.name); });
  const count = async (re) => (await names()).filter((n) => re.test(n)).length;
  const drag = async (pts, steps = 8) => { await p.mouse.move(...(await w2c(...pts[0]))); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...(await w2c(...q)), { steps }); await p.mouse.up(); await p.waitForTimeout(150); };
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [] } }); });
  await p.keyboard.press("Home"); await p.keyboard.press("c"); await p.waitForTimeout(200);

  // ===== (1) start a world, place a building, see different faces from different camera turns
  await p.click(".world-start"); await idle();
  ok((await world())?.on && (await count(/^ground$/)) === 1 && (await count(/^sky$/)) === 1, "(1) Start a 3D world: sky + ground through the camera");
  if (!(await p.locator('[data-cat]').first().isVisible())) await p.keyboard.press("v"); await p.click('[data-cat="buildings"]'); await p.click('[data-kind="houses"]'); await p.keyboard.press("w");
  await p.mouse.click(...(await w2c(960, 760))); await idle();
  let w = await world();
  ok(w.objs.length === 1 && w.objs[0].kind === "building", "(1) World place: a click on the ground puts a building there");
  const front = await count(/^front wall$/);
  for (let i = 0; i < 4; i++) { await p.click('[data-campreset="right"]'); await idle(); }
  ok(front === 1 && (await count(/^front wall$/)) === 0 && (await count(/^wall$/)) >= 1, "(1) turning the camera 180° shows the building's other sides (the front is hidden)");
  await p.click('[data-campreset="top"]'); await idle(); w = await world();
  ok(w.cam.pitch > 80 && (await count(/^roof$/)) >= 1, "(1) Top 90°: the roof shows");
  await p.click('[data-campreset="worm"]'); await idle(); w = await world();
  ok(w.cam.pitch < 0 && w.cam.h < 60, "(1) Worm's eye: low camera looking up");
  // camera tool: drag = orbit
  await p.click('[data-campreset="eye"]'); await idle(); const yaw0 = (await world()).cam.yaw; await p.keyboard.press("c");
  await drag([[900, 500], [1100, 500]]); w = await world();
  ok(Math.abs(w.cam.yaw - yaw0) > 20, `(1) Camera tool: dragging orbits the camera (${Math.round(yaw0)}° -> ${Math.round(w.cam.yaw)}°)`);

  // ===== (2) templates: street, lakeside with a mirror reflection, campsite
  await p.click('[data-wtemplate="w-street"]'); await idle();
  ok((await count(/^asphalt$/)) > 0 && (await count(/^front wall$|^wall$/)) > 10 && (await count(/^crosswalk$/)) > 3, "(2) 3D street: road with crosswalk, buildings on both sides");
  await p.click('[data-wtemplate="w-lakeside"]'); await idle();
  ok((await count(/^lake depth$/)) === 3 && (await count(/^reflections$/)) === 1 && (await count(/reflection$/)) > 10 && (await count(/^ground \(around the water\)$/)) === 1, "(2) Lakeside: lake with 3 depth bands, reflections of the trees and house, the ground masks them to the water");
  await p.click('[data-wtemplate="w-campsite"]'); await idle();
  ok((await count(/^tent front$|^tent$/)) >= 4 && (await S(() => window.__t2.renderer().lightsUsed)).some((q) => q.auto), "(2) Campsite: tents around a fire that lights the scene");

  // ===== (3) draw a lake of any shape in the world
  if (!(await p.locator('[data-cat]').first().isVisible())) await p.keyboard.press("v"); await p.click('[data-cat="water"]'); await p.click('[data-kind="lake"]'); await p.keyboard.press("w");
  const nLakes = (await world()).objs.filter((o) => o.kind === "lake").length;
  await drag([[700, 760], [900, 720], [1150, 760], [1000, 860], [760, 850], [700, 770]], 6); await idle();
  ok((await world()).objs.filter((o) => o.kind === "lake").length === nLakes + 1, "(3) World place with water: dragging around draws a new lake");

  // ===== (4) Turntable of selected art: 4 more views added
  await S(() => { const s = window.__t2.useApp.getState(); const sc = { ...s.doc.scene, nodes: {}, root: [], world: undefined }; s.loadDoc({ ...s.doc, scene: sc }); });
  const head = { id: "H", kind: "shape", name: "head", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 500, y: 500, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx: 100, ry: 120 }, fill: { type: "solid", color: "#f6d2ae" }, stroke: null };
  const eye = { ...head, id: "E", name: "eye", t: { x: 540, y: 480, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx: 14, ry: 18 }, fill: { type: "solid", color: "#222222" } };
  await S(([a, e]) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { H: a, E: e }, root: ["H", "E"] } }); s.select(["H", "E"]); }, [head, eye]);
  await p.keyboard.press("q"); await p.click('.turn-mode [data-v="round"]'); await p.click(".turn-make"); await idle();
  const groups = await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).filter((n) => n.kind === "group" && n.name.startsWith("Turntable")).map((n) => ({ name: n.name, kids: n.children.length })));
  ok(groups.length === 4 && groups.find((g) => /Back/.test(g.name)).kids === 1 && groups.find((g) => /3\/4 right/.test(g.name)).kids === 2, `(4) Turntable: 4 views added; the back hides the face detail (${groups.map((g) => g.name.replace("Turntable: ", "") + ":" + g.kids).join(", ")})`);

  // ===== (5) a drawn 2D lake has depth bands
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [] } }); });
  await p.keyboard.press("v"); if (!(await p.locator('[data-cat]').first().isVisible())) await p.keyboard.press("v"); await p.click('[data-cat="water"]'); await p.click('[data-kind="lake"]'); await p.keyboard.press("m");
  await drag([[600, 700], [900, 650], [1300, 720], [1100, 900], [700, 880], [600, 705]], 6); await idle();
  ok((await count(/· deep water$/)) === 3 && (await count(/· shore line$/)) === 1, "(5) a lake drawn in 2D has deep-water bands and a shore line");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close(); console.log(fails ? `\n${fails} FAILED` : "\nall ok"); process.exit(fails ? 1 : 0);
})();
