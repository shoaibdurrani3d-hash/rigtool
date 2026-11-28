// Tooner 2 Stage 2 follow-up (owner's round 2): cast shadows from the item's own shape (off / sharp / soft, direction, from the scene light),
// edge styles (smooth / rough / sharp), symbol tools (sprayer + Alt erase, shifter, scruncher, sizer, spinner, screener) with blue outlines
// on the items in range, path scatter (on / under / above / fill), delete removes generators + erased items stay erased, folded outliner,
// sky / sun selectable and deletable, clear tool state. Real mouse / keyboard / buttons.
// Run: cd tooner2 && (npx vite --port 5200 &) ; NODE_PATH=/opt/node-tools/node_modules node tests/browser/stage2b.cjs
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
const num = (v) => Math.round(v * 100) / 100;
const cd = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const pickAsset = async (a) => { await p.evaluate((x) => window.__t2showAsset && window.__t2showAsset(x), a); await p.waitForTimeout(40); await p.click(`[data-asset="${a}"]`); };      // opens its library category first
  const st = () => S(() => { const s = window.__t2.useApp.getState(); return { sel: s.selection, n: Object.keys(s.doc.scene.nodes).length, root: s.doc.scene.root, past: s.history.past.length, tool: s.tool }; });
  const node = (id) => S((i) => window.__t2.useApp.getState().doc.scene.nodes[i], id);
  const kids = (id) => S((i) => { const sc = window.__t2.useApp.getState().doc.scene; return (sc.nodes[i]?.children ?? []).map((c) => sc.nodes[c]); }, id);
  const w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  const probe = (pts) => S((q) => window.__t2.probe(q), pts);
  const idle = async () => { for (let i = 0; i < 3; i++) { await S(() => window.__t2.idle()); await p.waitForTimeout(80); } };
  const reset = () => S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [], frame: { ...s.doc.scene.frame, bg: "#c8d8a0" }, look: { ...s.doc.scene.look, haze: { ...s.doc.scene.look.haze, strength: 0 }, bloom: { ...s.doc.scene.look.bloom, strength: 0 }, vignette: 0, grain: { ...s.doc.scene.look.grain, amount: 0 } } } }); window.__t2.useApp.setState({ selection: [], time: 0, playing: false }); });
  const lastGen = async () => { const s = await st(); return node(s.root[s.root.length - 1]); };
  const unsel = () => S(() => window.__t2.useApp.setState({ selection: [] }));
  const drag = async (pts, opts = {}) => { await p.mouse.move(...(await w2c(...pts[0]))); if (opts.alt) await p.keyboard.down("Alt"); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...(await w2c(...q)), { steps: opts.steps ?? 4 }); await p.mouse.up(); if (opts.alt) await p.keyboard.up("Alt"); await p.waitForTimeout(120); };
  const place = async (asset, x, y) => { await unsel(); await pickAsset(asset); await p.keyboard.press("t"); await p.mouse.click(...(await w2c(x, y))); await p.waitForTimeout(80); return lastGen(); };
  await p.keyboard.press("Home"); await p.waitForTimeout(150);

  // ===== (1) cast shadow: the item's own silhouette on the ground; off / sharp / soft; direction; from the scene light
  await reset();
  let g = await place("roundtree", 700, 900); await idle();
  let sh = (await kids(g.id)).find((n) => n.name.endsWith("cast shadow"));
  ok(sh && sh.geom.type === "multi" && sh.geom.parts.length >= 2, `(1) a round tree gets a cast shadow made of its own outline (${sh && sh.geom.parts && sh.geom.parts.length} silhouette parts, not a round blob)`);
  ok(sh && sh.blur > 0, "(1) the default shadow is soft (blurred)");
  const bg = (await probe([[1300, 400]]))[0];
  const shPt = [[790, 935], [830, 945], [760, 925]];
  const dark0 = await probe(shPt);
  ok(dark0.some((q) => cd(q, bg) > 12), `(1) the ground right of the tree is darkened by the shadow (${dark0.map((q) => q.slice(0, 3).join(",")).join(" / ")} vs ${bg.slice(0, 3)})`);
  await p.keyboard.press("v"); await p.mouse.click(...(await w2c(700, 760))); await p.waitForTimeout(80);
  ok(await p.locator(".gen-shadow").isVisible(), "(1) the generator editor shows the shadow controls");
  await p.click('.gen-shadow [data-v="off"]'); await idle();
  ok(!(await kids(g.id)).some((n) => n.name.endsWith("cast shadow")), "(1) Shadow: Off removes it");
  const off = await probe(shPt);
  ok(off.every((q) => cd(q, bg) < 6), "(1) ...and the ground is clean again");
  await p.click('.gen-shadow [data-v="sharp"]'); await idle();
  sh = (await kids(g.id)).find((n) => n.name.endsWith("cast shadow"));
  ok(sh && !sh.blur, "(1) Sharp = a crisp shadow (no blur)");
  // direction: point the shadow to the left; the left ground darkens, the right clears
  const setRange = (sel, v) => p.locator(sel).evaluate((el, val) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(val)); el.dispatchEvent(new Event("input", { bubbles: true })); }, v);
  await setRange('[data-shadow="angle"]', 145); await idle();      // down-left
  const ang = (await node(g.id)).gen.shadow.angle;
  const leftPt = [[610, 935], [580, 945], [640, 928]], left = await probe(leftPt), right = await probe(shPt);
  ok(ang > 100 && left.some((q) => cd(q, bg) > 12) && right.every((q) => cd(q, bg) < 12), `(1) the direction slider turns the shadow (angle ${Math.round(ang)}°: left side dark, right side clean)`);
  await p.locator(".shadow-light").check(); await idle();
  ok((await node(g.id)).gen.shadow.fromLight, "(1) 'From light' makes the shadow follow the scene light");

  // ===== (2) edges: smooth / rough / sharp
  const crown = async () => (await kids(g.id)).find((n) => n.name.endsWith("crown shadow")).geom.d;
  const smooth = await crown();
  await p.click('.gen-edges [data-v="rough"]'); await idle(); const rough = await crown();
  await p.click('.gen-edges [data-v="sharp"]'); await idle(); const sharp = await crown();
  const segs = (d, c) => (d.match(new RegExp(c, "g")) || []).length;
  ok(rough !== smooth && segs(rough, "C") > segs(smooth, "C") * 1.5, `(2) Rough edges: a wobbly outline (${segs(smooth, "C")} -> ${segs(rough, "C")} curve segments)`);
  ok(segs(sharp, "C") === 0 && segs(sharp, "L") >= 6, `(2) Sharp edges: straight facets only (${segs(sharp, "L")} lines, 0 curves)`);

  // ===== (3) symbol tools on a grass + rock area (blue outlines in range, edits kept, one undo per stroke)
  await reset();
  await pickAsset("rock"); await p.keyboard.press("f");
  await setRange(".lib-density", 3); await p.waitForTimeout(50);      // plenty of rocks (rock density is low and clusters thin it: a seed could leave too few)
  await drag([[200, 600], [1700, 1000]], { steps: 10 }); await idle();
  await setRange(".lib-density", 1);
  g = await lastGen();
  const items = async () => { const ks = await kids(g.id); const m = new Map(); for (const n of ks) if (!n.name.endsWith("cast shadow")) { const o = m.get(n.gi); if (!o) m.set(n.gi, { x: n.t.x, y: n.t.y, s: Math.abs(n.t.sx), rot: n.t.rot, op: n.opacity, name: n.name }); } return m; };
  let before = await items();
  ok(before.size >= 10, `(3) ${before.size} rocks to work on`);
  const near = (m, x, y, r) => [...m].filter(([, it]) => Math.hypot(it.x - x, it.y - y) < r).map(([k]) => k);
  // blue outlines while hovering with a symbol tool
  await p.keyboard.press("j");
  ok((await st()).tool === "shift" && (await p.locator('.t2-tools button[data-tool="shift"]').getAttribute("class")).includes("on"), "(3) J = Symbol shifter, its toolbar button is shown active");
  ok((await p.locator(".tool-badge").innerText()).includes("Symbol shifter"), "(3) the viewport badge names the active tool");
  const target = [...before.values()].sort((a, c) => Math.abs(a.x - 950) - Math.abs(c.x - 950))[0];
  await p.mouse.move(...(await w2c(target.x, target.y))); await p.waitForTimeout(150);
  const blue = await S(([x, y]) => { const c = document.querySelector(".t2-overlay"), s = window.__t2.useApp.getState(), el = document.querySelector(".t2-viewport"), dpr = devicePixelRatio; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 2] > 200 && d[i] < 120 && d[i + 1] > 130 && d[i + 3] > 200) n++; return n; }, [target.x, target.y]);
  ok(blue > 40, `(3) items inside the brush get a blue outline (${blue} blue overlay pixels)`);
  const R = 70, inRange = near(before, target.x, target.y, R * 0.6), far = near(before, target.x + 600, target.y, 2000).filter((k) => { const q = before.get(k), cx = Math.max(target.x, Math.min(target.x + 120, q.x)); return Math.hypot(q.x - cx, q.y - target.y) > R * 1.5; });      // away from the whole drag path
  const past0 = (await st()).past;
  await drag([[target.x, target.y], [target.x + 60, target.y], [target.x + 120, target.y]], { steps: 6 });
  let after = await items();
  const moved = inRange.filter((k) => after.get(k) && after.get(k).x > before.get(k).x + 5), still = far.filter((k) => after.get(k) && Math.abs(after.get(k).x - before.get(k).x) < 1e-6);
  ok(inRange.length > 0 && moved.length === inRange.length, `(3) the shifter pushed the ${moved.length}/${inRange.length} rocks under the brush to the right`);
  ok(still.length === far.length, `(3) rocks outside the brush did not move (${still.length}/${far.length})`);
  ok((await st()).past === past0 + 1, "(3) one drag = one undo step");
  // sizer / spinner / screener / scruncher
  const at = after.get(inRange[0]);
  await p.keyboard.press("i"); await drag([[at.x, at.y], [at.x + 2, at.y], [at.x + 4, at.y], [at.x + 6, at.y]], { steps: 8 });
  after = await items();
  const sz = after.get(inRange[0]);
  ok(sz.s > at.s * 1.1, `(3) the sizer made the rock bigger (${num(at.s)} -> ${num(sz.s)})`);
  await p.keyboard.down("Alt"); await drag([[sz.x, sz.y], [sz.x + 3, sz.y], [sz.x + 6, sz.y]], { steps: 8 }); await p.keyboard.up("Alt");
  ok((await items()).get(inRange[0]).s < sz.s, "(3) Alt + sizer makes it smaller again");
  await p.keyboard.press("o"); await drag([[sz.x, sz.y], [sz.x + 3, sz.y], [sz.x + 6, sz.y]], { steps: 8 });
  ok(Math.abs((await items()).get(inRange[0]).rot) > 2, `(3) the spinner turned it (${num((await items()).get(inRange[0]).rot)}°)`);
  await p.keyboard.press("l"); await drag([[sz.x, sz.y], [sz.x + 3, sz.y], [sz.x + 6, sz.y]], { steps: 8 });
  const faded = (await items()).get(inRange[0]).op;
  ok(faded < 0.95, `(3) the screener faded it (opacity ${num(faded)})`);
  const spread = (m) => { const l = near(m, sz.x, sz.y, 250).map((k) => m.get(k)); const cx = l.reduce((a, q) => a + q.x, 0) / l.length; return l.reduce((a, q) => a + Math.abs(q.x - cx), 0) / l.length; };
  await p.keyboard.press("u"); await setRange('.lib input[type=range][max="400"]', 320); await p.waitForTimeout(50);
  const sp0 = spread(await items()); for (let i = 0; i < 3; i++) await drag([[sz.x, sz.y], [sz.x + 2, sz.y], [sz.x + 4, sz.y], [sz.x + 2, sz.y]], { steps: 10 });
  ok(spread(await items()) < sp0, `(3) the scruncher pulled nearby rocks together (spread ${num(sp0)} -> ${num(spread(await items()))})`);
  // edits survive a regenerate (colour change)
  const editedBefore = (await items()).get(inRange[0]);
  await p.keyboard.press("v"); await p.mouse.click(...(await w2c(1650, 640))); await unsel();
  await S((id) => window.__t2.useApp.getState().select([id]), g.id); await p.waitForTimeout(80);
  await p.locator('[data-gc="1"]').evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, "#aa3333"); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await p.waitForTimeout(100);
  const editedAfter = (await items()).get(inRange[0]);
  ok(editedAfter && Math.abs(editedAfter.x - editedBefore.x) < 1e-6 && Math.abs(editedAfter.s - editedBefore.s) < 1e-6 && Math.abs(editedAfter.op - editedBefore.op) < 1e-6, "(3) symbol edits survive a regenerate (new colour, same moved / sized / faded rock)");
  // sprayer: paint more, Alt + drag erases items under the brush
  await unsel(); await pickAsset("grass"); await p.keyboard.press("b");
  await drag([[300, 1000], [600, 1000], [900, 1000]], { steps: 8 }); const gg = await lastGen();
  const nBefore = (await node(gg.id)).gen.points.length;
  await S((id) => window.__t2.useApp.getState().select([id]), gg.id);
  await drag([[450, 1000], [520, 1000], [600, 1000]], { alt: true, steps: 6 });
  const gg2 = await node(gg.id), erased = Object.values(gg2.gen.edits ?? {}).filter((e) => e.del).length;
  ok(nBefore > 4 && erased > 0, `(3) Alt + sprayer erased ${erased} of ${nBefore} grass clumps under the brush`);

  // ===== (4) path scatter: on / fill / under
  await reset(); await pickAsset("pine"); await p.keyboard.press("m");
  ok((await st()).tool === "path", "(4) M = Path scatter");
  const line = []; for (let i = 0; i <= 20; i++) line.push([300 + i * 60, 800 + Math.sin(i / 3) * 60]);
  await drag(line, { steps: 3 }); g = await lastGen();
  const pine = async (id) => (await kids(id)).filter((n) => n.name.endsWith("· body"));
  let ps = await pine(g.id);
  const distTo = (P, x, y) => Math.min(...P.slice(0, -1).map((a, i) => { const c = P[i + 1], dx = c[0] - a[0], dy = c[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t); }));
  ok(g.gen.mode === "path" && g.gen.pathMode === "on" && ps.length >= 5 && ps.every((n) => distTo(g.gen.path, n.t.x, n.t.y) < 40), `(4) 'On the path': ${ps.length} pines stand along the drawn line`);
  await unsel(); await p.click('.path-mode [data-v="fill"]');
  ok((await p.locator('.path-mode [data-v="fill"]').getAttribute("class")).includes("on"), "(4) the chosen path mode is shown active");
  await pickAsset("bush"); await p.keyboard.press("m");
  const ring = []; for (let i = 0; i <= 32; i++) { const a = (i / 32) * Math.PI * 2; ring.push([960 + Math.cos(a) * 420, 760 + Math.sin(a) * 250]); }
  await drag(ring, { steps: 2 }); g = await lastGen();
  const bushes = (await kids(g.id)).filter((n) => n.name.endsWith("· body"));
  const inside = bushes.every((n) => ((n.t.x - 960) / 420) ** 2 + ((n.t.y - 760) / 250) ** 2 < 1.02);
  const cen = bushes.filter((n) => ((n.t.x - 960) / 420) ** 2 + ((n.t.y - 760) / 250) ** 2 < 0.2), edge = bushes.filter((n) => ((n.t.x - 960) / 420) ** 2 + ((n.t.y - 760) / 250) ** 2 > 0.6);
  const avgS = (l) => l.reduce((a, n) => a + n.t.sy, 0) / Math.max(1, l.length);
  ok(g.gen.pathMode === "fill" && bushes.length >= 8 && inside, `(4) 'Fill shape': ${bushes.length} bushes, all inside the drawn loop`);
  ok(cen.length && edge.length && avgS(cen) > avgS(edge), `(4) ...biggest in the middle (${num(avgS(cen))}x) and smaller at the edge (${num(avgS(edge))}x)`);
  await unsel(); await p.click('.path-mode [data-v="under"]'); await pickAsset("grass"); await p.keyboard.press("m");
  await drag([[200, 600], [800, 560], [1500, 620]], { steps: 10 }); g = await lastGen();
  const gr = (await kids(g.id)).filter((n) => n.name.endsWith("· blades"));
  ok(g.gen.pathMode === "under" && gr.length > 10 && gr.every((n) => n.t.y > 540), `(4) 'Under': ${gr.length} grass clumps in a band below the line`);

  // ===== (5) delete: a generator whose items are all deleted disappears; erased items stay erased; outliner folded; sky / sun selectable
  await reset();
  g = await place("rock", 600, 950); await p.mouse.click(...(await w2c(900, 950))); await p.waitForTimeout(80);      // the generator is still selected: the second rock joins it
  g = await lastGen();
  await p.keyboard.press("v"); await p.mouse.click(...(await w2c(600, 930))); await p.waitForTimeout(80);
  await p.keyboard.press("Delete"); await p.waitForTimeout(80);
  ok((await kids(g.id)).length > 0 && (await node(g.id)).gen.edits && Object.values((await node(g.id)).gen.edits).some((e) => e.del), "(5) deleting one placed rock remembers it as erased in its generator");
  await p.click(".gen-reroll").catch(() => {});
  await S((id) => window.__t2.useApp.getState().select([id]), g.id); await p.click(".gen-reroll"); await p.waitForTimeout(80);
  ok(new Set((await kids(g.id)).map((n) => n.gi)).size === 1, "(5) a reroll does not bring the deleted rock back");
  await p.mouse.click(...(await w2c(900, 930))); await p.keyboard.press("Delete"); await p.waitForTimeout(80);
  ok(!(await node(g.id)) && (await st()).root.length === 0, "(5) deleting the last item removes the empty generator (nothing left in the outliner)");
  ok((await p.locator(".t2-outliner .row").count()) === 0, "(5) the outliner is empty");
  await p.keyboard.press("Escape"); await p.selectOption(".quick-theme", "day"); await p.click('[data-quick="forest"]'); await idle();
  const rows = await p.locator(".t2-outliner .row").count(), n = (await st()).n;
  ok(rows < 40 && rows >= 8, `(5) the outliner shows the forest's generators folded (${rows} rows for ${n} shapes)`);
  const lastRow = await p.locator(".t2-outliner .row").last().innerText();
  ok(/Sky/.test(lastRow), `(5) the sky is reachable at the bottom of the outliner ("${lastRow.trim()}")`);
  await p.keyboard.press("v");
  let s, selNames = [];
  for (const [x, y] of [[300, 120], [1000, 60], [150, 300], [1700, 420], [900, 300]]) {      // open sky (clouds drift around)
    await p.mouse.click(...(await w2c(x, y))); await p.waitForTimeout(80);
    s = await st(); selNames = await S((ids) => ids.map((i) => window.__t2.useApp.getState().doc.scene.nodes[i].name), s.sel);
    if (selNames.some((q) => /^Sky/.test(q))) break;
  }
  ok(selNames.some((x) => /^Sky/.test(x)), `(5) clicking the sky selects it (${selNames.join(", ")})`);
  await p.keyboard.press("Delete"); await p.waitForTimeout(80);
  ok(!(await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).some((n) => /^Sky/.test(n.name)))), "(5) Delete removes the sky");
  const sun = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; const n = Object.values(sc.nodes).find((q) => q.name.endsWith("· sun")); return n && [n.t.x, n.t.y]; });
  if (sun) {
    // a random cloud can sit in front of the sun (then the cloud is rightly picked): try around the sun, else hide the clouds
    let names = [];
    for (const pass of [0, 1]) {
      if (pass) { const row = p.locator(".t2-outliner .row", { hasText: "Cloud" }).first(); if (await row.count()) await row.locator("button.mini").first().click(); await p.waitForTimeout(80); }
      for (const [dx, dy] of [[0, 0], [-30, 20], [30, 20], [0, 35], [-35, -25], [35, -25]]) {
        await p.mouse.click(...(await w2c(sun[0] + dx, sun[1] + dy))); await p.waitForTimeout(60);
        s = await st(); names = await S((ids) => ids.map((i) => window.__t2.useApp.getState().doc.scene.nodes[i].name), s.sel);
        if (names.some((x) => x.endsWith("· sun"))) break;
      }
      if (names.some((x) => x.endsWith("· sun"))) break;
    }
    ok(names.some((x) => x.endsWith("· sun")), `(5) clicking the sun selects it (${names.join(", ")})`);
    await p.keyboard.press("Delete"); await p.waitForTimeout(80);
    ok(!(await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).some((n) => n.name.endsWith("· sun")))), "(5) Delete removes the sun");
  } else ok(false, "(5) the day forest has a sun");

  // ===== (6) round 3: the style kit restyles the scene (generated items too); the layout does not clip in a small window
  await p.click('button[data-mode="look"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "look");
  await p.selectOption(".kit-sel", "kids-cartoon"); await p.waitForTimeout(100);
  const outl = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; const l = Object.values(sc.nodes).filter((n) => n.kind === "shape" && n.name.includes("Pine") && n.name.endsWith("· body")); return { n: l.length, stroked: l.filter((n) => n.stroke && n.stroke.width > 0).length }; });
  ok(outl.n > 0 && outl.stroked === outl.n, `(6) Style kit "Kids Cartoon" outlines the generated pines (${outl.stroked}/${outl.n})`);
  await p.selectOption(".kit-sel", "night-flat-grain"); await p.waitForTimeout(100);
  ok(await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).every((n) => n.kind !== "shape" || !n.stroke)), "(6) switching back to a kit without outlines removes them");
  await p.click('button[data-mode="environment"]'); await p.setViewportSize({ width: 1280, height: 720 }); await p.waitForTimeout(300);
  const clipped = await S(() => { let n = 0; for (const el of document.querySelectorAll(".t2-left *, .t2-right *")) { const r = el.getBoundingClientRect(), pr = el.closest(".t2-left, .t2-right").getBoundingClientRect(); if (r.width > 0 && r.right > pr.right + 1) n++; } return n; });
  ok(clipped === 0, `(6) at 1280 x 720 nothing in the side panels is cut off (${clipped} clipped elements)`);
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
