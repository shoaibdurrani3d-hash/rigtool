// Tooner 2 phase 2 (modifier fixes + Warp): Warp from the Add menu (Arch lifts the top), Time freeze holds a keyed object, the Modifier
// handles tool drags the floor + its angle (and keys it with "Key handle drags"), Wind bends a plain shape, the needs warning + Example tab.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5d.cjs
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
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(80); await S(() => window.__t2.idle()); return S((q) => window.__t2.probe(q), pts); };
  const red = (px) => px[0] > 180 && px[1] < 120;
  const mods = () => S(() => window.__t2.useApp.getState().doc.scene.mods ?? []);
  const frame = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  const w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  const rect = (id, x, y, w, h) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w, h }, fill: { type: "solid", color: "#e03030" }, stroke: null });
  const load = (nodes, anim) => S(([n, a]) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: Object.fromEntries(n.map((q) => [q.id, q])), root: n.map((q) => q.id), anim: a, mods: undefined } }); }, [nodes, anim]);
  // (1) Warp: Arch from the Add menu lifts the middle of the top edge
  await load([rect("R", 960, 540, 600, 200)], undefined); await p.keyboard.press("Home");
  await S(() => window.__t2.useApp.setState({ selection: ["R"] })); await p.click('[data-ptab="mods"]');
  let px = await probe([[960, 420]]); ok(!red(px[0]), "(1) above the rectangle is empty before the warp");
  await p.selectOption(".mod-add", "warp:arch");
  const wm = (await mods())[0]; ok(wm.type === "warp" && wm.p.style === "arch" && wm.name.includes("Arch"), "(1) the Warp menu adds a Warp modifier with the Arch style");
  px = await probe([[960, 420], [680, 420]]); ok(red(px[0]) && !red(px[1]), "(1) Arch lifts the middle of the top edge, the corners stay");
  await p.selectOption('[data-modtype="warp"] [data-mp="style"]', "flag").catch(() => {});
  // (2) Time freeze holds a keyed object
  await load([rect("B", 200, 540, 100, 100)], { fps: 24, frames: 96, tracks: { B: { "t.x": [{ f: 0, v: 200, i: "linear", o: "linear" }, { f: 96, v: 1640, i: "linear", o: "linear" }] } } });
  await S(() => window.__t2.useApp.setState({ selection: ["B"] })); await p.click('[data-ptab="mods"]'); await p.selectOption(".mod-add", "freeze");
  await frame(24); const at24 = 200 + 15 * 24; px = await probe([[at24, 540]]); ok(red(px[0]), "(2) at frame 24 the box is where its keys put it");
  await frame(40); px = await probe([[at24, 540], [200 + 15 * 40, 540]]); ok(red(px[0]) && !red(px[1]), "(2) Time freeze: at frame 40 it is still at its frame-24 place");
  await frame(60); px = await probe([[200 + 15 * 36, 540]]); ok(red(px[0]), "(2) after the 24-frame hold it continues from the frozen pose");
  // (3) Modifier handles: drag the floor pivot down and its angle handle
  await load([{ ...rect("C", 960, 300, 80, 80) }], { fps: 24, frames: 96, tracks: {} });
  await S(() => window.__t2.useApp.setState({ selection: ["C"] })); await p.click('[data-ptab="mods"]'); await p.selectOption(".mod-add", "collide");
  await p.click(".mod-handles"); ok((await S(() => window.__t2.useApp.getState().tool)) === "modhandles", "(3) ✥ Handles on canvas picks the Modifier handles tool");
  let m = (await mods())[0]; const fy = m.p.floor, pvx = m.p.px;
  await p.mouse.move(...(await w2c(pvx, fy))); await p.mouse.down(); await p.mouse.move(...(await w2c(pvx, fy - 200)), { steps: 6 }); await p.mouse.up();
  m = (await mods())[0]; ok(Math.abs(m.p.floor - (fy - 200)) < 3, `(3) dragging the floor handle moves the floor (${fy} -> ${m.p.floor})`);
  await p.check(".mod-hkey"); await frame(10);
  const ah = [m.p.px + 260, m.p.floor]; await p.mouse.move(...(await w2c(ah[0], ah[1]))); await p.mouse.down(); await p.mouse.move(...(await w2c(m.p.px + 260, m.p.floor + 260 * Math.tan(20 * Math.PI / 180))), { steps: 6 }); await p.mouse.up();
  m = (await mods())[0]; ok(Math.abs(m.p.angle - 20) < 1.5, `(3) dragging the angle handle tilts the floor (${m.p.angle}°)`);
  const tr = await S((id) => window.__t2.useApp.getState().doc.scene.anim.tracks["mod:" + id], m.id);
  ok(tr && tr["p.angle"] && tr["p.angle"][0].f === 10, "(3) with Key handle drags on, the drag wrote a key at the playhead (frame 10)");
  await p.keyboard.press("Control+z"); m = (await mods())[0]; ok(Math.abs(m.p.angle) < 0.01, "(3) one undo per handle drag");
  await p.uncheck(".mod-hkey"); await p.keyboard.press("v");
  // (4) Wind bends a plain (non-plant) shape
  await load([rect("T", 960, 640, 40, 600)], { fps: 24, frames: 96, tracks: {} });
  await S(() => window.__t2.useApp.setState({ selection: ["T"] })); await p.click('[data-ptab="mods"]'); await p.selectOption(".mod-add", "wind");
  await S(() => window.__t2.useApp.setState({ selection: [] }));
  const top = Array.from({ length: 41 }, (_, i) => [760 + i * 10, 360]), redCx = (a) => { const xs = a.map((q, i) => (red(q) ? 760 + i * 10 : null)).filter((v) => v !== null); return xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null; };
  let maxShift = 0; for (const f of [12, 30, 48, 66]) { await frame(f); const c = redCx(await probe(top)); if (c !== null) maxShift = Math.max(maxShift, Math.abs(c - 960)); else maxShift = Math.max(maxShift, 200); }
  px = await probe([[960, 935]]);
  ok(maxShift > 15, `(4) Wind bends a plain rectangle: its top moves sideways (up to ${Math.round(maxShift)} px)`);
  ok(red(px[0]), "(4) ...while its base stays put");
  // (5) the needs warning + an Example opens in its own tab
  await load([rect("L", 960, 300, 60, 30)], undefined);
  await S(() => window.__t2.useApp.setState({ selection: ["L"] })); await p.click('[data-ptab="mods"]'); await p.selectOption(".mod-add", "drag");
  ok((await p.locator('[data-modtype="drag"] .mod-warn').textContent()).includes("Nothing moves"), "(5) Drag alone warns that nothing moves the object");
  ok((await p.locator('[data-modtype="drag"] .mod-needs').textContent()).includes("another force"), "(5) the card says what it needs");
  const tabs0 = await S(() => window.__t2.useApp.getState().tabs.length);
  await p.click('[data-modtype="drag"] .mod-example');
  const ex = await S(() => { const s = window.__t2.useApp.getState(); return { tabs: s.tabs.length, name: s.doc.meta.name, types: (s.doc.scene.mods ?? []).map((q) => q.type), playing: s.playing }; });
  ok(ex.tabs === tabs0 + 1 && ex.name.startsWith("Example") && ex.types.includes("gravity") && ex.types.includes("drag") && ex.playing, `(5) ▶ Example opens a playing demo in a new tab (${ex.types})`);
  await S(() => window.__t2.useApp.setState({ playing: false }));
  // in the example, the leaf with drag falls slower than the one without
  const ids = await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).filter((n) => n.name.startsWith("Leaf")).map((n) => n.id));
  const ph = await S((ids) => { const o = window.__t2.physicsAt(20); return ids.map((id) => o[id].dy); }, ids);
  ok(ph[0] > ph[1] * 1.5, `(5) in the example the leaf with Drag falls slower (${Math.round(ph[0])} vs ${Math.round(ph[1])} px by frame 20)`);
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
