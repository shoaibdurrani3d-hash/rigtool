// Tooner 2 lights fix: Reset bar (back to before setups / lights / effects / background / all), light options like 3ds Max / Blender
// (falloff types, near = full strength, oval + rotation, spot hotspot, area light), sections with large bold labels.
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5h.cjs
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
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(100); await S(() => window.__t2.idle()); return S((q) => window.__t2.probe(q), pts); };
  const sum = (q) => q[0] + q[1] + q[2];
  const sc = () => S(() => { const s = window.__t2.useApp.getState().doc.scene; return { bg: s.frame.bg, lights: (s.lights ?? []).length, bloom: s.look.bloom.strength, tint: s.look.grade.tintAmount, base: !!s.lookBase }; });
  const wall = { id: "W", kind: "shape", name: "Wall", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 960, y: 540, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 1920, h: 1080 }, fill: { type: "solid", color: "#505868" }, stroke: null };
  await S((w) => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: { W: w }, root: ["W"], lights: [], anim: undefined, mods: undefined, sun: undefined } }); }, wall);
  await p.keyboard.press("Home");
  await p.click('button[data-mode="look"]'); await p.waitForFunction(() => window.__t2.useApp.getState().mode === "look" && window.__t2.useApp.getState().modeReady);
  const s0 = await sc();
  // labels: bold + 5px larger
  const fs = await p.locator(".lightarea .sec-head").first().evaluate((el) => [getComputedStyle(el).fontWeight, getComputedStyle(el).fontSize]);
  ok(+fs[0] >= 700 && parseFloat(fs[1]) >= 16, `(0) section labels are bold and larger (${fs})`);
  // (1) setup then back to before
  if (!(await p.locator(".setup-card").first().isVisible())) await p.click('[data-sec="la-setups"] .sec-head');
  await p.locator(".setup-card").first().click(); await p.locator(".setup-card").nth(2).click();
  const s1 = await sc(); ok(s1.lights > 0 && s1.bg !== s0.bg && s1.base, "(1) two light setups change lights + background (the scene before is remembered)");
  await p.click(".reset-before");
  const s2 = await sc(); ok(s2.lights === 0 && s2.bg === s0.bg && s2.bloom === s0.bloom && s2.tint === s0.tint && !s2.base, "(1) ↶ Back to before setups: no lights, original background and effects");
  // (2) individual resets after a setup
  await p.locator(".setup-card").first().click();
  await p.click(".reset-lights"); let s3 = await sc(); ok(s3.lights === 0 && s3.bg !== s0.bg, "(2) Reset Lights removes only the lights");
  await p.click(".reset-look"); s3 = await sc(); ok(s3.bloom === 0 && s3.tint === 0, "(2) Reset Effects turns the look effects off");
  await p.click(".reset-bg"); s3 = await sc(); ok(s3.bg === s0.bg, "(2) Reset Background brings the original colour back");
  await p.locator(".setup-card").first().click(); await p.click(".reset-all"); s3 = await sc(); ok(s3.lights === 0 && s3.bg === s0.bg && s3.bloom === 0, "(2) Reset All = plain");
  // (3) light options: near (full strength plateau), constant falloff (hard edge), oval, area, spot hotspot
  const setL = (L) => S((L) => { const s = window.__t2.useApp.getState(); s.setScene({ ...s.doc.scene, lights: [{ id: "L", name: "L", on: true, link: "all", ids: [], rim: 0, halo: 0, spread: 30, angle: 90, x: 960, y: 540, color: "#ffffff", intensity: 1, radius: 300, ...L }] }, "light"); }, L);
  const base = sum((await probe([[100, 100]]))[0]);
  await setL({ type: "point", falloff: "smooth", near: 0 }); let a = (await probe([[960 + 150, 540]]))[0];
  await setL({ type: "point", falloff: "smooth", near: 0.6 }); let c2 = (await probe([[960 + 150, 540]]))[0];
  ok(sum(c2) > sum(a) + 20, `(3) Near: full strength reaches farther (${sum(a)} -> ${sum(c2)})`);
  await setL({ type: "point", falloff: "constant" }); const ins = (await probe([[960 + 280, 540]]))[0], outs = (await probe([[960 + 320, 540]]))[0];
  ok(sum(ins) > base + 40 && Math.abs(sum(outs) - base) < 6, `(3) Constant falloff: bright right up to the range, nothing past it (${sum(ins)} / ${sum(outs)}, base ${base})`);
  await setL({ type: "point", falloff: "smooth", aspect: 3, rot: 0 }); const ax = (await probe([[960 + 120, 540]]))[0], ay = (await probe([[960, 540 + 120]]))[0];
  ok(sum(ax) > sum(ay) + 30, `(3) Oval: light reaches farther along its long axis (${sum(ax)} vs ${sum(ay)})`);
  await setL({ type: "point", falloff: "smooth", aspect: 3, rot: 90 }); const bx = (await probe([[960 + 120, 540]]))[0], by = (await probe([[960, 540 + 120]]))[0];
  ok(sum(by) > sum(bx) + 30, "(3) Rotation 90°: the oval turns");
  await setL({ type: "area", w: 600, h: 100, radius: 120, falloff: "smooth" }); const ar = await probe([[960 + 280, 540], [960, 540 + 160]]);
  ok(sum(ar[0][0] !== undefined ? ar[0] : [0, 0, 0]) > base + 60 && sum(ar[1]) < sum(ar[0]) - 40, "(3) Area light: the whole rectangle is bright, it fades beyond");
  await setL({ type: "spot", angle: 90, spread: 30, inner: 0, radius: 600, y: 200 }); const sp0 = (await probe([[960 + 120, 520]]))[0];
  await setL({ type: "spot", angle: 90, spread: 30, inner: 28, radius: 600, y: 200 }); const sp1 = (await probe([[960 + 120, 520]]))[0];
  ok(sum(sp1) > sum(sp0) + 15, `(3) Spot hotspot: a bigger inner cone = full strength nearer the edge (${sum(sp0)} -> ${sum(sp1)})`);
  // (4) the editor shows the new options
  await S(() => window.__t2.useApp.setState({ lightSel: "L" }));
  ok(await p.locator('.light-edit .light-falloff').isVisible() && await p.locator('.light-edit [data-k="lightIn"]').isVisible(), "(4) the light editor has falloff and hotspot settings");
  await p.click('.add-light[data-type="area"]');
  ok((await S(() => window.__t2.useApp.getState().doc.scene.lights.some((q) => q.type === "area"))), "(4) + Area adds an area light");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : "\nall ok");
  process.exit(fails ? 1 : 0);
})();
