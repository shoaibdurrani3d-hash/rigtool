// Tooner 2 Stage 3 part 4: Lights 2.0 + light setups + depth sort. Sun rim light on the edge facing the light, point light brightens what is near it,
// light linking (All except selected), Light tool (click adds, drag moves), auto light from lamps, premade setups (recolour + lights), Save as my setup,
// depth sort across generators. Real mouse / keyboard / sliders. Run: cd tooner2 && (npx vite --port 5200 &) ; NODE_PATH=/opt/node-tools/node_modules node tests/browser/stage3d.cjs
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
const lum = (q) => 0.3 * q[0] + 0.59 * q[1] + 0.11 * q[2];

(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  await p.addInitScript(() => { try { localStorage.setItem("t2.sections", JSON.stringify({ "la-sun": true, "la-setups": true, "la-lights": true, "la-moods": true, "la-air": true, "la-finish": true, "la-palette": true })); } catch { /* fine */ } });      // Look & Light sections open (they fold since the lights fix)
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const pickAsset = async (a) => { await p.evaluate((x) => window.__t2showAsset && window.__t2showAsset(x), a); await p.waitForTimeout(40); await p.click(`[data-asset="${a}"]`); };      // opens its library category first
  const st = () => S(() => { const s = window.__t2.useApp.getState(); return { root: s.doc.scene.root, lights: s.doc.scene.lights ?? [], bg: s.doc.scene.frame.bg }; });
  const node = (id) => S((i) => window.__t2.useApp.getState().doc.scene.nodes[i], id);
  const kids = (id) => S((i) => { const sc = window.__t2.useApp.getState().doc.scene; return (sc.nodes[i]?.children ?? []).map((c) => sc.nodes[c]); }, id);
  const w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  const probe = (pts) => S((q) => window.__t2.probe(q), pts);
  const idle = async () => { for (let i = 0; i < 3; i++) { await S(() => window.__t2.idle()); await p.waitForTimeout(80); } };
  const lastGen = async () => { const s = await st(); return node(s.root[s.root.length - 1]); };
  const unsel = () => S(() => window.__t2.useApp.setState({ selection: [] }));
  const reset = (bg) => S((c) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [], lights: [], autoLights: true, depthSort: true, frame: { ...s.doc.scene.frame, bg: c }, look: { ...s.doc.scene.look, haze: { ...s.doc.scene.look.haze, strength: 0 }, bloom: { ...s.doc.scene.look.bloom, strength: 0 }, rays: { ...s.doc.scene.look.rays, strength: 0 }, grain: { ...s.doc.scene.look.grain, amount: 0 }, vignette: 0, fog: { ...s.doc.scene.look.fog, density: 0 }, grade: { exposure: 0, contrast: 0, saturation: 0, tint: "#ffffff", tintAmount: 0 } } } }); window.__t2.useApp.setState({ selection: [], time: 0, lightSel: null }); }, bg);
  const drag = async (pts, steps = 8) => { await p.mouse.move(...(await w2c(...pts[0]))); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...(await w2c(...q)), { steps }); await p.mouse.up(); await p.waitForTimeout(100); };
  const setRange = (sel, v) => p.locator(sel).evaluate((el, val) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(val)); el.dispatchEvent(new Event("input", { bubbles: true })); }, v);
  const mode = async (m) => { await p.click(`[data-mode="${m}"]`); await p.waitForTimeout(250); };
  const place = async (asset, x, y, up = 0) => { await mode("environment"); await unsel(); await pickAsset(asset); await p.keyboard.press("t"); if (up) await drag([[x, y], [x, y - up]]); else { await p.mouse.click(...(await w2c(x, y))); await p.waitForTimeout(80); } await idle(); return lastGen(); };
  await p.keyboard.press("Home"); await p.waitForTimeout(150);

  // ===== (1) sun / key light: a sharp rim of the light colour on the edge that faces it
  await reset("#101418");
  const rock = await place("rock", 960, 800, 300);
  const row = []; for (let x = 700; x <= 1220; x += 2) row.push([x, 700]);
  const base = await probe(row), solid = base.map((q, i) => (lum(q) > lum(base[0]) + 6 ? i : -1)).filter((i) => i >= 0);
  const iL = solid[0], iR = solid[solid.length - 1];
  await mode("look"); await p.click('.add-light[data-type="sun"]'); await p.waitForTimeout(100);
  await p.locator(".light-color").evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, "#ff2020"); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await setRange('[data-k="lightRim"] input', 1); await setRange('[data-k="lightA"] input', 0); await idle();
  const redR = (q) => q[0] - (q[1] + q[2]) / 2;
  let px = await probe([row[iR - 1], row[iL + 1]]);
  ok(redR(px[0]) > redR(px[1]) + 60, `(1) sun from the right: the right edge gets a red rim (${redR(px[0]) | 0} vs left ${redR(px[1]) | 0})`);
  await setRange('[data-k="lightA"] input', 180); await idle();
  px = await probe([row[iR - 1], row[iL + 1]]);
  ok(redR(px[1]) > redR(px[0]) + 60, `(1) sun from the left: the rim moves to the left edge (${redR(px[1]) | 0} vs right ${redR(px[0]) | 0})`);
  const inner = []; for (let i = iL + Math.round((iR - iL) * 0.3); i <= iR - Math.round((iR - iL) * 0.3); i++) inner.push(i);
  const now = await probe(inner.map((i) => row[i])), changed = inner.filter((i, k) => Math.abs(lum(now[k]) - lum(base[i])) > 8).length;
  ok(changed / inner.length < 0.25, `(1) the inside of the rock stays as it was: the rim is a sharp edge light, not a wash (${changed}/${inner.length} inner pixels changed)`);
  await p.click(".del-light"); await idle();

  // ===== (2) point light (Light tool): brightens what is near it; drag moves it; linking "All except selected" skips the rock
  const centre = [row[(iL + iR) >> 1]], c0 = lum((await probe(centre))[0]);
  await p.keyboard.press("l"); await p.waitForTimeout(80);
  ok((await S(() => window.__t2.useApp.getState().tool)) === "light", "(2) L = Light tool in Look & Light");
  await p.mouse.click(...(await w2c(960, 640))); await idle();
  let s = await st();
  ok(s.lights.length === 1 && s.lights[0].type === "point" && Math.abs(s.lights[0].x - 960) < 6, "(2) clicking the canvas adds a point light there");
  const c1 = lum((await probe(centre))[0]);
  await setRange('[data-k="lightHalo"] input', 0); await idle();
  ok(c1 > c0 + 15, `(2) the point light brightens the rock next to it (${c0 | 0} -> ${c1 | 0})`);
  await drag([[960, 640], [1700, 300]]); await idle();
  s = await st(); const c2 = lum((await probe(centre))[0]);
  ok(Math.abs(s.lights[0].x - 1700) < 8 && c2 < c1 - 10, `(2) dragging the light's handle moves it away: the rock gets darker again (${c2 | 0})`);
  await drag([[1700, 300], [960, 640]]); await idle();
  await S((id) => window.__t2.useApp.getState().select([id]), (await kids(rock.id))[0].id);
  await S(async (gid) => window.__t2.useApp.getState().select([gid]), rock.id); await p.waitForTimeout(60);
  await p.click('.light-link [data-v="except"]'); await idle();
  const c3 = lum((await probe(centre))[0]);
  ok(Math.abs(c3 - c0) < 6, `(2) light linking "All except selected" (the rock): the rock is not lit (${c3 | 0} vs unlit ${c0 | 0})`);
  await p.click('.light-link [data-v="all"]'); await p.keyboard.press("v");
  await p.locator(`.light-row`).first().locator('input[type="checkbox"]').uncheck(); await idle();
  ok(Math.abs(lum((await probe(centre))[0]) - c0) < 6, "(2) the light's on / off box turns it off");

  // ===== (3) auto lights: a street lamp lights a bench beside it; the toggle turns it off
  await reset("#101428");
  const bench = await place("bench", 1060, 990);
  const bk = (await kids(bench.id)).find((n) => n.name.endsWith("seat slats")), bp = [[bk.t.x, bk.t.y - 30], [bk.t.x + 20, bk.t.y - 30], [bk.t.x - 20, bk.t.y - 30]];
  const b0 = (await probe(bp)).map(lum).reduce((a, c) => Math.max(a, c));
  await place("lamp", 960, 990, 300); await mode("look");
  const b1 = (await probe(bp)).map(lum).reduce((a, c) => Math.max(a, c));
  const used = await S(() => window.__t2.renderer().lightsUsed);
  ok(used.some((q) => q.auto) && b1 > b0 + 8, `(3) the lamp's light reaches the bench (${b0 | 0} -> ${b1 | 0}; ${used.length} auto light r ${used.map((q) => q.r | 0)} at ${used.map((q) => (q.x | 0) + "," + (q.y | 0))}; bench ${bp[0].map((v) => v | 0)})`);
  await p.locator(".auto-lights").uncheck(); await idle();
  const b2 = (await probe(bp)).map(lum).reduce((a, c) => Math.max(a, c));
  ok(b2 < b1 - 5, `(3) "Lamps and fires light their surroundings" off: the bench is darker (${b2 | 0})`);

  // ===== (4) light setups from the references: recolour, lights, look; Save as my setup
  await mode("environment"); await p.keyboard.press("Escape"); await p.selectOption(".quick-theme", "day"); await p.click('[data-quick="park"]'); await idle(); await mode("look");
  const skyCols = () => S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.gen && n.gen.asset === "sky").gen.colors);
  const sky0 = await skyCols();
  await p.click('[data-setup="blue-night-lamps"]'); await idle();
  s = await st();
  ok(s.bg === "#141c50" && s.lights.some((L) => L.type === "sun") && JSON.stringify(await skyCols()) !== JSON.stringify(sky0), "(4) Blue night setup: new background, key light + moon, the sky recoloured");
  ok((await S(() => window.__t2.renderer().lightsUsed)).some((q) => q.auto), "(4) the park's lamps light their surroundings in the setup");
  await p.locator(".setup-recolour").uncheck(); const skyN = await skyCols();
  await p.click('[data-setup="neon-backlight"]'); await idle();
  ok(JSON.stringify(await skyCols()) === JSON.stringify(skyN) && (await st()).lights.some((L) => L.name === "Street glow"), "(4) Recolour off: the setup changes only lights + look");
  await p.fill(".setup-name", "My neon"); await p.click(".save-setup"); await p.waitForTimeout(100);
  ok(await p.locator('[data-mysetup="My neon"]').count() === 1, "(4) Save as my setup: it appears under My setups");
  await p.click('[data-setup="teal-moonlit"]'); await p.click('[data-mysetup="My neon"]'); await idle();
  ok((await st()).lights.some((L) => L.name === "Street glow"), "(4) applying my setup brings its lights back");
  await p.reload(); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 }); await mode("look");
  ok(await p.locator('[data-mysetup="My neon"]').count() === 1, "(4) my setups are still there after a reload");

  // ===== (5) depth sort: a far tree added after near bushes draws behind them
  await reset("#cfe0b0"); await p.keyboard.press("Home");
  const bush = await place("bush", 960, 900, 90);
  const bb = (await kids(bush.id)).find((n) => n.name.endsWith("body")), pt = [[bush.gen.points?.[0]?.x ?? 960, 880]];
  const alone = (await probe(pt))[0];
  await place("roundtree", 975, 885, 420);
  const sorted = (await probe(pt))[0];
  await mode("look"); await p.locator(".depth-sort").uncheck(); await idle();
  const unsorted = (await probe(pt))[0];
  const dist = (a, c) => Math.abs(a[0] - c[0]) + Math.abs(a[1] - c[1]) + Math.abs(a[2] - c[2]);
  ok(dist(sorted, alone) < 20 && dist(unsorted, alone) > 30, `(5) depth sort: the bush in front of the far tree stays visible (${dist(sorted, alone)}), with depth sort off the tree covers it (${dist(unsorted, alone)})${bb ? "" : " (no body part)"}`);

  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
