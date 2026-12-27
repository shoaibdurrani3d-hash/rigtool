// Tooner 2 Stage 3 part 2: water (real mirrored reflection of what is behind it, moving ripples, reflection slider, lake shapes drawn with
// Path scatter, glints) and fire (flicker + licking flames, rising embers, glow, campfire / flame-only, no re-rasterising while it plays),
// quick scenes with a lake / campfire. Real mouse / keyboard / sliders.
// Run: cd tooner2 && (npx vite --port 5200 &) ; NODE_PATH=/opt/node-tools/node_modules node tests/browser/stage3b.cjs
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
const cd = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const pickAsset = async (a) => { await p.keyboard.press("v"); await p.evaluate((x) => window.__t2showAsset && window.__t2showAsset(x), a); await p.waitForTimeout(40); await p.click(`[data-asset="${a}"]`); };      // opens its library category first
  const st = () => S(() => { const s = window.__t2.useApp.getState(); return { sel: s.selection, root: s.doc.scene.root, tool: s.tool }; });
  const node = (id) => S((i) => window.__t2.useApp.getState().doc.scene.nodes[i], id);
  const kids = (id) => S((i) => { const sc = window.__t2.useApp.getState().doc.scene; return (sc.nodes[i]?.children ?? []).map((c) => sc.nodes[c]); }, id);
  const w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  const probe = (pts) => S((q) => window.__t2.probe(q), pts);
  const at = async (t, pts) => { await S((v) => window.__t2.useApp.setState({ time: v }), t); return probe(pts); };
  const idle = async () => { for (let i = 0; i < 3; i++) { await S(() => window.__t2.idle()); await p.waitForTimeout(80); } };
  const lastGen = async () => { const s = await st(); return node(s.root[s.root.length - 1]); };
  const unsel = () => S(() => window.__t2.useApp.setState({ selection: [] }));
  const reset = (bg = "#e8eef4") => S((c) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [], frame: { ...s.doc.scene.frame, bg: c }, look: { ...s.doc.scene.look, haze: { ...s.doc.scene.look.haze, strength: 0 }, bloom: { ...s.doc.scene.look.bloom, strength: 0 }, grain: { ...s.doc.scene.look.grain, amount: 0 }, vignette: 0 } } }); window.__t2.useApp.setState({ selection: [], time: 0, playing: false }); }, bg);
  const drag = async (pts, steps = 6) => { await p.mouse.move(...(await w2c(...pts[0]))); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...(await w2c(...q)), { steps }); await p.mouse.up(); await p.waitForTimeout(100); };
  const setRange = (sel, v) => p.locator(sel).evaluate((el, val) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(val)); el.dispatchEvent(new Event("input", { bubbles: true })); }, v);
  await p.keyboard.press("Home"); await p.waitForTimeout(150);

  // ===== (1) water reflects what is drawn behind it, mirrored around its top edge
  await reset();
  await p.keyboard.press("r"); await S(() => window.__t2.useApp.setState({ fillColor: "#e02020" })); await drag([[860, 500], [1060, 690]]);      // a red block standing on the water line (y 700)
  await unsel(); await pickAsset("water"); await p.keyboard.press("f");
  ok((await st()).tool === "area", "(1) Water / lake in the library: Area fill");
  await drag([[0, 700], [1920, 1000]], 10); await idle();
  let g = await lastGen();
  const body = (await kids(g.id)).find((n) => n.water);
  ok(g.gen.asset === "water" && body && body.water.reflect > 0, "(1) a water body with a reflection effect was made");
  await S(() => window.__t2.useApp.setState({ selection: [] }));
  const mirror = [[960, 740], [960, 780]], away = [[300, 740], [300, 780]];
  const r0 = await at(0, mirror), w0 = await at(0, away);
  const red = (q) => q[0] - (q[1] + q[2]) / 2;
  ok(r0.every((q, i) => red(q) > red(w0[i]) + 25), `(1) under the red block the water shows its red reflection (${r0.map((q) => q.slice(0, 3).join(",")).join(" / ")} vs plain water ${w0[0].slice(0, 3)})`);
  // reflection slider
  await S((id) => window.__t2.useApp.getState().select([id]), g.id); await p.waitForTimeout(80);
  await setRange('[data-gen="reflect"]', 0); await p.waitForTimeout(120);
  const rOff = await at(0, mirror);
  ok(rOff.every((q, i) => Math.abs(red(q) - red(w0[i])) < 10), `(1) Reflection 0: no mirror image (plain water colour) (${rOff.map((q) => q.slice(0, 3).join(",")).join(" / ")} vs ${w0[0].slice(0, 3)}; reflect = ${(await node(g.id)).gen.opts?.reflect})`);
  await setRange('[data-gen="reflect"]', 0.8); await p.waitForTimeout(120);
  // ripples move with time: the mirrored block's edge wobbles
  const edge = []; for (let y = 715; y <= 900; y += 6) edge.push([860, y], [1060, y]);
  const e0 = await at(0, edge); let moved = 0;
  for (const t of [0.4, 0.9, 1.6]) { const e1 = await at(t, edge); moved = Math.max(moved, e1.filter((q, i) => cd(q, e0[i]) > 20).length); }
  ok(moved >= 3, `(1) ripples move: ${moved} pixels along the reflected edges change over time`);
  // glints
  const gl = (await kids(g.id)).filter((n) => n.name.endsWith("glint"));
  ok(gl.length >= 5 && gl.every((n) => n.motion && n.motion[0].type === "twinkle"), `(1) ${gl.length} light glints that twinkle on the surface`);

  // ===== (2) a lake with your own shore: Path scatter draws the shape
  await reset(); await unsel(); await pickAsset("water"); await p.keyboard.press("m");
  const ring = []; for (let i = 0; i <= 36; i++) { const a = (i / 36) * Math.PI * 2; ring.push([960 + Math.cos(a) * 500, 820 + Math.sin(a) * 160]); }
  await drag(ring, 2); await idle(); g = await lastGen();
  ok(g.gen.asset === "water" && g.gen.mode === "path" && g.gen.pathMode === "fill", "(2) M with water selected: the drawn loop becomes a lake");
  const inside = await probe([[960, 820]]), outside = await probe([[960, 600], [300, 820]]);
  ok(cd(inside[0], [232, 238, 244]) > 25 && outside.every((q) => cd(q, [232, 238, 244]) < 8), "(2) the lake fills exactly the drawn shape");

  // ===== (3) fire: flames flicker and lick, embers rise, glow; nothing is re-rasterised while it burns
  await reset("#1a2238"); await unsel(); await pickAsset("fire"); await p.keyboard.press("t");
  await drag([[960, 900], [960, 760]]); await idle(); g = await lastGen();
  const parts = await kids(g.id), names = parts.map((n) => n.name.split(" · ")[1]);
  ok(["logs", "stones", "flame", "flame mid", "flame core", "light pool"].every((x) => names.includes(x)) && names.filter((x) => x === "ember").length >= 5, `(3) a campfire: logs, stone ring, 3 flame layers, light pool, ${names.filter((x) => x === "ember").length} embers`);
  ok(parts.filter((n) => n.name.includes("flame")).every((n) => n.motion && n.motion[0].type === "flicker"), "(3) the flames flicker");
  ok(parts.find((n) => n.name.endsWith("· flame")).glow, "(3) the outer flame glows");
  const flameBox = []; for (let y = 760; y <= 900; y += 8) for (let x = 900; x <= 1020; x += 8) flameBox.push([x, y]);
  const tex0 = await S(() => window.__t2.renderer().stats.textures);
  const f0 = await at(0, flameBox); let fl = 0;
  for (const t of [0.2, 0.5, 0.9]) { const f1 = await at(t, flameBox); fl = Math.max(fl, f1.filter((q, i) => cd(q, f0[i]) > 30).length); }
  ok(fl >= 8, `(3) over time the flames change shape (${fl} pixels in the fire area change)`);
  ok((await S(() => window.__t2.renderer().stats.textures)) === tex0, "(3) the fire burns without rasterising anything new");
  const emberY = async (t) => S((tt) => { const s = window.__t2.useApp.getState(), sc = s.doc.scene, R = window.__t2.renderer(), el = document.querySelector(".t2-viewport"); R.render(sc, s.view, el.clientWidth, el.clientHeight, 1, undefined, tt); return 0; }, t);
  await emberY(0);
  const emb = parts.filter((n) => n.name.endsWith("ember"));
  ok(emb.every((n) => n.motion[0].type === "rise" && n.motion[0].height > 0), "(3) embers rise (and fade) in a loop");
  await setRange('[data-gen="flicker"]', 0); await p.waitForTimeout(100);
  const s0 = await at(0, flameBox), s1 = await at(0.7, flameBox);
  const changedStill = s1.filter((q, i) => cd(q, s0[i]) > 30).length;
  ok(changedStill < fl, `(3) Flicker 0 calms the flames (${changedStill} changing pixels, only embers left)`);
  await p.click('.fire-style [data-v="flame"]'); await p.waitForTimeout(100);
  ok(!(await kids(g.id)).some((n) => n.name.endsWith("logs")), "(3) 'Flame only' (torch / candle): no logs or stones");

  // ===== (4) quick scenes: the mountains get a lake that mirrors them; a night forest gets a campfire
  await p.keyboard.press("Escape"); await p.selectOption(".quick-theme", "day"); await p.click('[data-quick="mountains"]'); await idle();
  ok(await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).some((n) => n.gen && n.gen.asset === "water")), "(4) Quick scene Mountains has a lake");
  await p.keyboard.press("Escape"); await p.selectOption(".quick-theme", "night"); await p.click('[data-quick="forest"]'); await idle();
  ok(await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).some((n) => n.gen && n.gen.asset === "fire")), "(4) a night Forest has a campfire");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
