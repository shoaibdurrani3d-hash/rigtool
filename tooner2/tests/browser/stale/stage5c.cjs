// Tooner 2 timeline pro (phase 1): box-select keys, S scales keys, Space plays (timeline focused only), keys under the playhead light up,
// Ctrl+wheel zoom, easing presets (bounce), graph Bezier handles, ghost frames, per-layer motion blur.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5c.cjs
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
  const keys = (id, pr) => S(([id, pr]) => window.__t2.useApp.getState().doc.scene.anim.tracks[id][pr], [id, pr]);
  const frame = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  const mk = (id, y, c) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 200, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 120, h: 120 }, fill: { type: "solid", color: c }, stroke: null });
  const lin = (a, b2) => [{ f: 0, v: a, i: "linear", o: "linear" }, { f: 24, v: b2, i: "linear", o: "linear" }];
  await S(([a, c, l1, l2]) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { A: a, B: c }, root: ["A", "B"], anim: { fps: 24, frames: 48, tracks: { A: { "t.x": l1 }, B: { "t.x": l2 } } }, mods: undefined } }); }, [mk("A", 400, "#e03030"), mk("B", 750, "#30a0e0"), lin(200, 1400), lin(200, 1400)]);
  await p.keyboard.press("Home"); await p.click(".timeline-toggle"); await p.waitForSelector(".t2-timeline");
  await p.click('[data-layer="A"] .tw'); await p.click('[data-layer="B"] .tw');
  // (1) box select: drag a box over the frame-24 keys of both layers
  const kA = await p.locator('[data-kf="A|t.x|24"]').boundingBox(), kB = await p.locator('[data-kf="B|t.x|24"]').boundingBox();
  await p.mouse.move(kA.x - 15, kA.y - 6); await p.mouse.down(); await p.mouse.move(kB.x + 25, kB.y + 18, { steps: 8 }); await p.mouse.up();
  ok((await p.locator(".kf.sel").count()) === 2, `(1) a box drag selects the keys inside it (${await p.locator(".kf.sel").count()} selected)`);
  // (2) S scales the selected keys: select all four, S, mouse right 200 px (x2 from frame 0), click
  const ln = await p.locator(".tl-right").boundingBox();
  await p.mouse.move(ln.x + 2, kA.y - 6); await p.mouse.down(); await p.mouse.move(kB.x + 25, kB.y + 18, { steps: 8 }); await p.mouse.up();
  ok((await p.locator(".kf.sel").count()) === 4, "(2) a bigger box selects all four keys");
  const mx = kB.x, my = Math.min(980, kB.y + 4); await p.mouse.move(mx, my); await p.keyboard.press("s");
  ok(await p.locator(".tl-scaleinfo").isVisible(), "(2) S starts scaling (hint shown)");
  await p.mouse.move(mx + 200, my, { steps: 5 }); await p.mouse.click(mx + 200, my);
  let ka = await keys("A", "t.x"); ok(ka.map((k) => k.f).join() === "0,48", `(2) keys scaled x2 from the first one (${ka.map((k) => k.f)})`);
  await p.keyboard.press("Control+z"); ka = await keys("A", "t.x"); ok(ka[1].f === 24, "(2) one undo puts them back");
  // (3) Space plays only with the timeline focused
  await p.click(".tl-ruler", { position: { x: 30, y: 5 } });
  await p.keyboard.press("Space"); ok(await S(() => window.__t2.useApp.getState().playing), "(3) Space in the timeline plays");
  await p.keyboard.press("Space"); ok(!(await S(() => window.__t2.useApp.getState().playing)), "(3) ...and Space again pauses");
  // (4) keys under the playhead light up
  await frame(24); await p.waitForTimeout(50);
  ok((await p.locator(".kf.now").count()) >= 2, `(4) keys at the playhead are highlighted (${await p.locator(".kf.now").count()})`);
  // (5) Ctrl+wheel zooms the time axis
  const lane = await p.locator(".tl-right").boundingBox(); await p.mouse.move(lane.x + lane.width / 2, lane.y + 60);
  await p.keyboard.down("Control"); await p.mouse.wheel(0, -300); await p.mouse.wheel(0, -300); await p.keyboard.up("Control");
  ok(await p.locator(".tl-zoominfo").isVisible(), "(5) Ctrl+wheel zooms in (zoom bar shown)");
  const k24 = await p.locator('[data-kf="A|t.x|24"]').boundingBox(), k0 = await p.locator('[data-kf="A|t.x|0"]').boundingBox();
  ok(k24 && k0 && k24.x - k0.x > kA.x - ln.x, `(5) keys spread out (${k0 && Math.round(k24.x - k0.x)} px apart, was ${Math.round(kA.x - ln.x)})`);
  await p.click(".tl-zoominfo button");
  ok(!(await p.locator(".tl-zoominfo").isVisible()), "(5) Fit shows the whole timeline again");
  // (6) easing preset: bounce on A's first key
  await p.click('[data-kf="A|t.x|0"]'); await p.selectOption(".tl-fxk", "bounce"); await p.click(".tl-fxapply");
  ka = await keys("A", "t.x"); ok(ka[0].fx && ka[0].fx.k === "bounce", "(6) Apply sets the Bounce preset on the key");
  ok(!(await keys("B", "t.x"))[0].fx, "(6) ...only on the clicked key (a click inside a bigger selection selects just that key)");
  const xs = []; for (let f = 0; f <= 24; f += 2) { await frame(f); xs.push(await S(() => window.__t2.useApp.getState().doc.scene.nodes.A.t.x)); }
  let backs = 0; for (let i = 1; i < xs.length; i++) if (xs[i] < xs[i - 1] - 1) backs++;
  ok(backs >= 1 && Math.max(...xs) <= 1400.01, `(6) the box hits x 1400 and bounces back (${xs.map(Math.round)})`);
  // (7) graph handles: B's curve, click key 0, drag its out handle up -> overshoot
  await p.click('[data-prop="B|t.x"] .pl'); await p.click(".tl-graph");
  ok((await p.locator(".tl-graph-area text").textContent()).startsWith("B"), "(7) the graph shows B's position curve");
  const g0 = await p.locator('[data-gk="0"]').boundingBox(); await p.mouse.click(g0.x + g0.width / 2, g0.y + g0.height / 2);
  await p.waitForSelector(".gh"); const gh = await p.locator('.gh[data-gh="o"]').boundingBox();
  await p.mouse.move(gh.x + 5, gh.y + 5); await p.mouse.down(); await p.mouse.move(gh.x + 5, Math.max(5, gh.y - 400), { steps: 6 }); await p.mouse.up();
  const kb = await keys("B", "t.x"); ok(kb[0].ho && kb[0].ho[1] > 100, `(7) dragging the handle stores a Bezier handle (${kb[0].ho})`);
  const xb = []; for (let f = 0; f <= 24; f += 2) { await frame(f); xb.push(await S(() => window.__t2.useApp.getState().doc.scene.nodes.B.t.x)); }
  ok(Math.max(...xb) > 1400.5, `(7) the curve now overshoots the last key (${Math.round(Math.max(...xb))})`);
  await p.click(".tl-graph");
  // (8) ghost frames: at frame 12 (A at ~x800 with the bounce... use B: linear-ish) show B 4 frames before, faint
  await S(() => window.__t2.useApp.setState({ selection: ["A"] }));
  await S((l) => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.setScene({ ...sc, anim: { ...sc.anim, tracks: { ...sc.anim.tracks, A: { "t.x": l } } } }, "reset A"); }, lin(200, 1400));
  await frame(12); const ghostAt = 200 + (1200 * 8) / 24;      // frame 8 (12 - 2 * step 2)
  const bg = (await probe([[ghostAt - 80, 400]]))[0];
  let px = await probe([[ghostAt - 40, 400]]); const before = px[0];
  await p.check(".tl-ghost-on"); px = await probe([[ghostAt - 40, 400]]);
  ok(px[0][0] > before[0] + 15 && px[0][0] < 200, `(8) ghost frames: a faint copy of A where it was 4 frames ago (${before.slice(0, 3)} -> ${px[0].slice(0, 3)})`);
  await p.uncheck(".tl-ghost-on"); px = await probe([[ghostAt - 40, 400]]); ok(Math.abs(px[0][0] - before[0]) < 6, "(8) ...gone when switched off");
  void bg;
  // (9) motion blur on A: the leading edge gets a soft partial colour
  await S(() => window.__t2.useApp.setState({ selection: [] }));
  const edge = 800 + 60 + 8;      // A at x 800 (frame 12), half width 60, 8 px beyond the edge (50 px / frame, 180 deg = 25 px blur)
  px = await probe([[edge, 400]]); const sharp = px[0];
  await p.click('[data-layer="A"] .mb');
  px = await probe([[edge, 400]]);
  ok(px[0][0] > sharp[0] + 25 && px[0][0] < 230, `(9) motion blur: the leading edge is smeared (${sharp.slice(0, 3)} -> ${px[0].slice(0, 3)})`);
  ok((await S(() => window.__t2.useApp.getState().doc.scene.anim.layers.A.mb)) === true, "(9) the layer switch is saved in the scene");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
