// Owner fix round 2026-12-08 (Create step): the editor fills the window; a clean slate (no other character, no bend-mesh grids of the
// scene, even with Mesh view on); clicks pick the drawn shape (never the whole draft) and Delete can't remove the draft; the Curvature
// pen lights up the point / edge under the pointer (and an unselected shape's outline); a gradient / freeform fill follows Liquify and
// FFD. Creation only (no poses / motion). SHOT = screenshot folder.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOT;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "object"); localStorage.setItem("t2.meshView", "1"); } catch {} });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await S(() => { const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: { ...a.doc.scene, nodes: {}, root: [], anim: { fps: 24, frames: 100, tracks: {} } } }); }); await wait(200);
  await p.click('.char-lib-item[data-ready="base"]'); await wait(300); await p.click('.char-lib-item[data-ready="stick"]'); await wait(300);
  const warped = await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).filter((n) => n.warp).length);
  await p.click(".char-new"); await p.waitForSelector(".step-create .cc-canvas .t2-viewport", { timeout: 10000 }); await wait(600);
  const box = await p.$eval(".ced-win", (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
  ok(box[0] === 0 && box[1] === 0 && box[2] === 1600 && box[3] === 1000, "(1) the editor fills the whole window: " + box.join(","));
  const A = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; return Object.values(sc.nodes).find((n) => n.extra && n.extra.draft).extra.draft.axis; });
  const W = (x, y) => S(([x, y]) => window.__t2.worldToClient(x, y), [x, y]);
  // overlay pixels away from the symmetry axis (the only thing an empty draft shows)
  const stray = () => p.evaluate(async (A) => { const c = document.querySelector(".cc-canvas .t2-overlay"), x = c.getContext("2d"), d = x.getImageData(0, 0, c.width, c.height).data, r = c.getBoundingClientRect(), k = c.width / r.width, [ax] = window.__t2.worldToClient(A, 0), axc = (ax - r.x) * k; let n = 0; for (let y = 0; y < c.height; y += 2) for (let i = 0; i < c.width; i += 2) if (d[(y * c.width + i) * 4 + 3] > 20 && Math.abs(i - axc) > 6 * k) n++; return n; }, A);
  const s0 = await stray();
  ok(warped > 0 && s0 === 0, `(2) a clean slate: Mesh view on and ${warped} bending shapes in the scene, yet no grid / overlay on the empty draft (${s0} stray pixels)`);
  const click = async (x, y, n = 1) => { const [cx, cy] = await W(x, y); await p.mouse.click(cx, cy, { clickCount: n }); await wait(60); };
  const dragW = async (x0, y0, x1, y1, steps = 8) => { const a = await W(x0, y0), c = await W(x1, y1); await p.mouse.move(a[0], a[1]); await p.mouse.down(); await p.mouse.move(c[0], c[1], { steps }); await p.mouse.up(); await wait(250); };
  const sel = () => S(() => window.__t2.useApp.getState().selection.slice());
  const node = (id) => S((id) => window.__t2.useApp.getState().doc.scene.nodes[id], id);
  await p.click('.cc-tools [data-ctool="rect"]'); await dragW(A - 260, 400, A - 60, 640); const rect = (await sel())[0];
  await p.click('.cc-tools [data-ctool="select"]'); await S(() => window.__t2.useApp.getState().select([])); await click(A - 160, 520);
  ok((await sel()).join() === rect, "(3) Select tool: a click picks the drawn shape, not the whole draft");
  const draft = await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.extra && n.extra.draft).id);
  await S((d) => window.__t2.useApp.getState().select([d]), draft); await p.keyboard.press("Delete"); await wait(150);
  ok(!!(await node(draft)) && !!(await node(rect)), "(3) Delete with the draft selected: the draft (and its parts) stay");
  // the Curvature pen: hover a point / an edge of an unselected shape
  await S(() => window.__t2.useApp.getState().select([])); await p.click('.cc-tools [data-ctool="curve"]'); await wait(100);
  const yellow = (wx, wy, r) => p.evaluate(async ([wx, wy, r]) => { const c = document.querySelector(".cc-canvas .t2-overlay"), x = c.getContext("2d"), q = c.getBoundingClientRect(), k = c.width / q.width, [cx, cy] = window.__t2.worldToClient(wx, wy), X = Math.round((cx - q.x) * k), Y = Math.round((cy - q.y) * k), R = Math.round(r * k), d = x.getImageData(X - R, Y - R, 2 * R, 2 * R).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 220 && d[i + 1] > 190 && d[i + 2] < 120 && d[i + 3] > 150) n++; return n; }, [wx, wy, r]);
  const corner = (await S((id) => window.__t2.anchorsOf(id), rect))[0];
  { const [cx, cy] = await W(corner[0] + 4, corner[1] + 3); await p.mouse.move(cx, cy); await wait(150); }
  const y1 = await yellow(corner[0], corner[1], 12);
  ok(y1 > 20, `(4) Curvature pen near a point (not even selected): it is picked and lit (${y1} highlight pixels)`);
  if (SHOT) await p.screenshot({ path: SHOT + "/k2fix-point.png" });
  const a2 = (await S((id) => window.__t2.anchorsOf(id), rect)); const e0 = a2[0], e1 = a2[1], em = [(e0[0] + e1[0]) / 2, (e0[1] + e1[1]) / 2];
  { const [cx, cy] = await W(em[0], em[1] + 3); await p.mouse.move(cx, cy); await wait(150); }
  const y2 = await yellow(em[0], em[1], 14), yEnd = await yellow((e0[0] + em[0]) / 2, (e0[1] + em[1]) / 2, 6);
  ok(y2 > 20 && yEnd > 5, `(4) near an edge: the whole edge is lit + where the new point goes (${y2} / ${yEnd} pixels)`);
  if (SHOT) await p.screenshot({ path: SHOT + "/k2fix-edge.png" });
  const n0 = (await S((id) => window.__t2.anchorsOf(id), rect)).length; { const [cx, cy] = await W(em[0], em[1] + 3); await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx, cy - 25, { steps: 4 }); await p.mouse.up(); await wait(200); }
  ok((await S((id) => window.__t2.anchorsOf(id), rect)).length === n0 + 1 && (await sel()).join() === rect, "(4) drag that edge: the shape is picked and gets a new smooth point");
  // fills follow Liquify and FFD
  await p.click('.cc-tools [data-ctool="select"]'); await S((id) => window.__t2.useApp.getState().select([id]), rect); await wait(150);
  await p.selectOption(".cc-paint .fill-type", "linear"); await wait(150); const f0 = (await node(rect)).fill;
  await p.click('.cc-tools [data-ctool="liquify"]'); await wait(100);
  const wf = await S((id) => { const t = window.__t2; const sc = t.useApp.getState().doc.scene, n = sc.nodes[id]; return [n.t.x + n.fill.x0, n.t.y + n.fill.y0]; }, rect);
  await dragW(wf[0], wf[1], wf[0] + 60, wf[1] + 20, 12); const f1 = (await node(rect)).fill;
  ok(f1.type === "linear" && Math.hypot(f1.x0 - f0.x0, f1.y0 - f0.y0) > 3, `(5) Liquify: the gradient's end moves with the outline (${Math.round(f0.x0)},${Math.round(f0.y0)} -> ${Math.round(f1.x0)},${Math.round(f1.y0)})`);
  await p.click('.cc-tools [data-ctool="select"]'); await S((id) => window.__t2.useApp.getState().select([id]), rect); await p.selectOption(".cc-paint .fill-type", "freeform"); await wait(150);
  const ff0 = JSON.stringify((await node(rect)).fill.points.map((q) => [Math.round(q.x), Math.round(q.y)]));
  await p.click('.cc-tools [data-ctool="viewffd"]'); await wait(150); await S((id) => window.__t2.useApp.getState().select([id]), rect); await wait(100);
  await p.click(".cc-opts .vffd-apply"); await wait(250); const ff = (await node(rect)).fill;
  ok(ff.type === "freeform" && JSON.stringify(ff.points.map((q) => [Math.round(q.x), Math.round(q.y)])) !== ff0, "(6) FFD preset: the freeform colour points move with the shape");
  if (SHOT) await p.screenshot({ path: SHOT + "/k2fix-ffd.png" });
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
