// Tooner 2 phase 3: Sun & time of day (Look & Light) - the sky / light follow the time, the time is keyable + Timelapse button, cast shadows
// turn away from the sun; gradient across a selection / on each object with an angle.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5e.cjs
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
  const sun = () => S(() => window.__t2.useApp.getState().doc.scene.sun);
  const setTime = (t) => S((t) => { const s = window.__t2.useApp.getState(); s.setScene({ ...s.doc.scene, sun: { ...s.doc.scene.sun, time: t } }, "t"); }, t);
  // a pole's cast shadow as a generator makes it (angle 30, length 0.8, flip 1)
  const cx = Math.cos(Math.PI / 6) * 0.8, ky = 0.8 * 0.25, m = (x, y) => [x - y * cx, -y * ky];
  const d = "M " + [[-50, 0], [50, 0], [50, -300], [-50, -300]].map(([x, y]) => m(x, y).join(" ")).join(" L ") + " Z";
  const shadow = { id: "SH", kind: "shape", name: "Pole 1 · cast shadow", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 960, y: 820, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d }, fill: { type: "solid", color: "#000000" }, stroke: null, extra: { sh: [30, 0.8, 1] } };
  await S((n) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { SH: n }, root: ["SH"], anim: undefined, mods: undefined, sun: undefined } }); }, shadow);
  await p.keyboard.press("Home");
  await p.click('button[data-mode="look"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "look");
  // (1) Sun & time on: sky colour follows the time
  await p.click(".sun-on"); ok(!!(await sun()), "(1) ☀ Use Sun & time adds the scene clock");
  await setTime(12); let px = await probe([[200, 150]]); const noon = px[0];
  await setTime(18); px = await probe([[200, 150]]); const dusk = px[0];
  await setTime(23); px = await probe([[200, 150]]); const night = px[0];
  ok(noon[2] > noon[0] + 40, `(1) noon sky is blue (${noon.slice(0, 3)})`);
  ok(dusk[0] > dusk[2], `(1) 18:00 sky is warm (${dusk.slice(0, 3)})`);
  ok(night[0] + night[1] + night[2] < (noon[0] + noon[1] + noon[2]) * 0.35, `(1) 23:00 is dark (${night.slice(0, 3)})`);
  ok((await p.locator(".sun-info").textContent()).includes("Night"), "(1) the panel says it is night");
  // (2) cast shadows turn away from the sun
  const row = Array.from({ length: 81 }, (_, i) => [560 + i * 10, 845]), darkX = (a) => { const xs = a.map((q, i) => (q[0] + q[1] + q[2] < 60 ? 560 + i * 10 : null)).filter((v) => v !== null); return xs.length ? xs.reduce((s2, v) => s2 + v, 0) / xs.length : null; };
  await setTime(8); const xm = darkX(await probe(row)); await setTime(16); const xe = darkX(await probe(row));
  ok(xm !== null && xe !== null && xm > 965 && xe < 955, `(2) the shadow points right in the morning (${Math.round(xm)}) and left in the afternoon (${Math.round(xe)})`);
  await setTime(7.0); const len7 = await (async () => { const pts = []; for (let x = 400; x <= 1700; x += 8) pts.push([x, 823]); return (await probe(pts)).filter((q) => q[0] + q[1] + q[2] < 60).length; })();
  await setTime(12); const len12 = await (async () => { const pts = []; for (let x = 400; x <= 1700; x += 8) pts.push([x, 823]); return (await probe(pts)).filter((q) => q[0] + q[1] + q[2] < 60).length; })();
  ok(len7 > 0 && len12 > 0, `(2) the shadow is there at 7:00 and at noon (${len7} / ${len12} samples)`);
  await S(() => { const s = window.__t2.useApp.getState(); s.setScene({ ...s.doc.scene, sun: { ...s.doc.scene.sun, shadows: false } }, "x"); });
  await setTime(16); const xo = darkX(await probe(row)); ok(xo !== null && xo > 965, "(2) with 'Cast shadows follow the sun' off the shadow keeps its own direction");
  await S(() => { const s = window.__t2.useApp.getState(); s.setScene({ ...s.doc.scene, sun: { ...s.doc.scene.sun, shadows: true } }, "x"); });
  // (3) the time is keyable + the Timelapse button
  await p.fill(".sun-from", "6"); await p.fill(".sun-to", "18"); await p.click(".sun-lapse-go");
  const tr = await S(() => window.__t2.useApp.getState().doc.scene.anim.tracks["sun:"].time);
  ok(tr.length === 2 && tr[0].v === 6 && tr[1].v === 18, "(3) Timelapse keys the time 06:00 -> 18:00 over the timeline");
  const A = await S(() => window.__t2.useApp.getState().doc.scene.anim.frames);
  await S((f) => window.__t2.useApp.getState().setFrame(f), A / 2); ok(Math.abs((await sun()).time - 12) < 0.1, "(3) half way through the timeline it is noon");
  ok((await p.locator('[data-k="sun-time"] .keybtn').textContent()) === "◆", "(3) the time slider shows its key button as animated");
  await S((f) => window.__t2.useApp.getState().setFrame(f), 0);
  // (4) gradient across the selection / on each object
  await p.click('button[data-mode="environment"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "environment");
  const rect = (id, x) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y: 500, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 300, h: 200 }, fill: { type: "solid", color: "#ff0000" }, stroke: null });
  await S(([a, c]) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { A: a, B: c }, root: ["A", "B"], anim: undefined, mods: undefined, sun: undefined } }); window.__t2.useApp.setState({ selection: ["A", "B"] }); }, [rect("A", 500), rect("B", 1300)]);
  await p.keyboard.press("Home");
  await p.selectOption(".fill-type", "linear");
  await p.click(".grad-all");
  let fl = await S(() => { const n = window.__t2.useApp.getState().doc.scene.nodes; return [n.A.fill, n.B.fill]; });
  ok(fl[0].type === "linear" && Math.abs(fl[0].x1 + 500 - (fl[1].x1 + 1300)) < 1, "(4) Across the selection: both shapes share one gradient line");
  await setRange(p, ".grad-angle", 0);
  px = await probe([[360, 500], [1440, 500]]);
  ok(px[0][0] > px[0][2] && px[1][2] > px[1][0] - 20, `(4) angle 0: red on the far left of A, light on the far right of B (${px[0].slice(0, 3)} / ${px[1].slice(0, 3)})`);
  await p.click(".grad-each");
  fl = await S(() => { const n = window.__t2.useApp.getState().doc.scene.nodes; return [n.A.fill, n.B.fill]; });
  ok(Math.abs(fl[0].x0 - fl[1].x0) < 1 && Math.abs(fl[0].x0 + 150) < 1, "(4) Each object: the same gradient inside each shape");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
async function setRange(p, sel, v) { await p.locator(sel).evaluate((el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(v)); el.dispatchEvent(new Event("input", { bubbles: true })); }, v); }
