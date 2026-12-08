// K2b (TOONER2_FEATURE_PLAN.md "K plan"): the Create step's paint + deform tools - Width tool (a line thicker where dragged) + line
// weight profiles, fills (linear gradient, freeform, pattern), Liquify, Warp, FFD presets, the Brush + Photoshop-style Brush Settings;
// clicks only reach the drawing (the hidden scene can't be picked). Creation only (no poses / motion). SHOT = screenshot folder.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOT;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "object"); } catch {} });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  // a big scene rectangle behind: hidden in Create, it must not be clickable there
  await S(() => { const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: { ...a.doc.scene, root: ["envrect"], nodes: { envrect: { id: "envrect", kind: "shape", name: "Env", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 960, y: 540, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 1900, h: 1060 }, fill: { type: "solid", color: "#3355ff" }, stroke: null } }, anim: { fps: 24, frames: 100, tracks: {} } } }); }); await wait(200);
  await p.click(".char-new"); await p.waitForSelector(".step-create .cc-canvas .t2-viewport"); await wait(500);
  const A = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; return Object.values(sc.nodes).find((n) => n.extra && n.extra.draft).extra.draft.axis; });
  const W = (x, y) => S(([x, y]) => window.__t2.worldToClient(x, y), [x, y]);
  const click = async (x, y, n = 1) => { const [cx, cy] = await W(x, y); await p.mouse.click(cx, cy, { clickCount: n }); await wait(60); };
  const dragW = async (x0, y0, x1, y1, steps = 8) => { const a = await W(x0, y0), c = await W(x1, y1); await p.mouse.move(a[0], a[1]); await p.mouse.down(); await p.mouse.move(c[0], c[1], { steps }); await p.mouse.up(); await wait(250); };
  const sel = () => S(() => window.__t2.useApp.getState().selection.slice());
  const node = (id) => S((id) => window.__t2.useApp.getState().doc.scene.nodes[id], id);
  await p.click('.cc-tools [data-ctool="select"]'); await click(A + 300, 900); ok((await sel()).length === 0, "(1) Create: a click on the hidden scene picks nothing");
  ok((await p.$$(".cc-tools button")).length === 14 && (await p.$$(".cc-tools .cc-tsep")).length === 2, "(1) the tool strip: Draw · Paint (Brush, Width, Gradient) · Deform (Warp, Liquify, FFD)");
  // a line with the Curvature pen (open: double-click the last point)
  await p.click('.cc-tools [data-ctool="curve"]'); await click(A - 300, 300); await click(A - 220, 380); await click(A - 140, 300, 2); await wait(300);
  let line = (await sel())[0], L = await node(line);
  ok(L && !L.fill && L.stroke && L.parent && (await node(L.parent)).name === "Body", "(2) an open line, into Body");
  await p.click('.cc-tools [data-ctool="width"]');
  const mid = await S((id) => { const a = window.__t2.anchorsOf(id); return a[1]; }, line);
  await dragW(mid[0], mid[1], mid[0] + 2, mid[1] - 30);
  L = await node(line); const rb = L.extra && L.extra.ribbon;
  ok(rb && L.fill && L.fill.type === "solid" && !L.stroke && Math.max(...rb.w) > 40 && Math.min(...rb.w) < 10, `(3) Width tool: the line is thicker where dragged (widths ${Math.round(Math.min(...rb.w))}..${Math.round(Math.max(...rb.w))}), blended along it`);
  await S((id) => window.__t2.useApp.getState().select([id]), line); await wait(150);
  await p.click('.cc-profiles [data-prof="taper"]'); await wait(150); L = await node(line); const w = L.extra.ribbon.w;
  ok(w[0] < w[Math.floor(w.length / 2)] * 0.3 && w[w.length - 1] < w[Math.floor(w.length / 2)] * 0.3, "(4) Line weight profile Taper: thin ends, full in the middle");
  // a rectangle: fills
  await p.click('.cc-tools [data-ctool="rect"]'); await dragW(A - 200, 450, A - 60, 650); const rect = (await sel())[0];
  await p.click('.cc-tools [data-ctool="select"]'); await S((id) => window.__t2.useApp.getState().select([id]), rect); await wait(150);
  for (const t of ["linear", "freeform", "pattern"]) { await p.selectOption(".cc-paint .fill-type", t); await wait(120); const f = (await node(rect)).fill; ok(f && f.type === t, `(5) Paint › Fill: ${t}`); }
  await p.selectOption(".cc-paint .fill-type", "solid"); await wait(100);
  if (SHOT) await p.screenshot({ path: SHOT + "/k2b-paint.png" });
  // deform: liquify, warp, FFD (each changes the outline)
  const dOf = async () => { const n = await node(rect); return JSON.stringify(n.geom); };
  let g0 = await dOf(); await p.click('.cc-tools [data-ctool="liquify"]'); await wait(100); ok(!(await p.$(".cc-opts .liq-record")), "(6) Liquify options without the animation part");
  await dragW(A - 140, 550, A - 60, 560, 12); let g1 = await dOf(); ok(g1 !== g0, "(6) Liquify (Push) changes the outline");
  await p.click('.cc-tools [data-ctool="xform"]'); await wait(100); ok(await p.$eval('.cc-opts .xmode button[data-v="warp"]', (e) => e.classList.contains("on")), "(7) Warp: the transform tool in Warp mode");
  await S((id) => window.__t2.useApp.getState().select([id]), rect); await p.click(".cc-opts .warp-apply"); await wait(200); let g2 = await dOf(); ok(g2 !== g1, "(7) Apply warp: the selection bends");
  await p.click('.cc-tools [data-ctool="viewffd"]'); await wait(150); await S((id) => window.__t2.useApp.getState().select([id]), rect); await wait(100);
  await p.click(".cc-opts .vffd-apply"); await wait(200); let g3 = await dOf(); ok(g3 !== g2, "(8) FFD: a shape preset bends the selected shape");
  // brush + Brush Settings
  await p.click('.cc-tools [data-ctool="paintbrush"]'); await p.click(".cc-brush-settings"); await wait(150);
  ok((await p.$$(".bs-secs button")).length === 5 && (await p.$$(".bs-preview path")).length >= 1, "(9) Brush Settings: Photoshop-style sections + a live preview stroke");
  const d0 = await p.$eval(".bs-preview path", (e) => e.getAttribute("d")); await p.click('.bs-secs [data-sec="tip"]'); await p.$eval('.bs-row[data-k="size"] input', (el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, "60"); el.dispatchEvent(new Event("input", { bubbles: true })); }); await wait(100);
  ok((await p.$eval(".bs-preview path", (e) => e.getAttribute("d"))) !== d0, "(9) the preview follows the settings (size 60)");
  if (SHOT) await p.screenshot({ path: SHOT + "/k2b-brush.png" });
  await p.click(".bs-x");
  const n0 = await S(() => Object.keys(window.__t2.useApp.getState().doc.scene.nodes).length); await dragW(A - 300, 760, A - 120, 820, 14);
  const bodyKids = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, d = Object.values(sc.nodes).find((n) => n.extra && n.extra.draft), body = d.children.find((c) => sc.nodes[c].name === "Body"); return { n: Object.keys(sc.nodes).length, kids: sc.nodes[body].children.length, loose: sc.root.length }; });
  ok(bodyKids.n > n0 && bodyKids.loose === 2, `(9) a brush stroke goes into Body (${bodyKids.kids} shapes there)`);
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
