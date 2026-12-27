// A1 mesh bending (2026-12-05): skinned parts bend on the GPU (bitmap on a moved grid) instead of re-drawing their outline.
// Checks: the speed test example opens and plays (fps reported); mesh mode draws warp cells; a pose change makes NO new bitmaps in mesh mode;
// mesh picture ~= outline picture; the ▦ Mesh wireframe draws on the overlay.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charTab", "all"); localStorage.setItem("t2.bendMesh", "1"); localStorage.setItem("t2.meshView", "0"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await p.click('.char-example[data-ex="speed"]'); await p.waitForTimeout(2500);
  const play = await S(() => ({ playing: window.__t2.useApp.getState().playing, fps: window.__t2.live.fps, cells: window.__t2.renderer().prof.warpCells ?? 0,
    warped: Object.values(window.__t2.useApp.getState().doc.scene.nodes).filter((n) => n.warp).length }));
  ok(play.playing && play.fps > 0, `(1) speed test plays: ${play.fps} fps in this test browser (no graphics card here - the real number is on your PC)`);
  ok(play.warped === 12 && play.cells > 0, `(2) mesh mode: ${play.warped} limbs carry a warp, ${play.cells} grid cells drawn so far`);
  // stop, pose change at a frame: no new bitmaps in mesh mode
  await S(() => { const a = window.__t2.useApp; a.setState({ playing: false }); a.getState().setFrame(5); }); await S(() => window.__t2.idle()); await p.waitForTimeout(300);
  const ras = () => S(() => { const r = window.__t2.renderer().prof; return r.syncJobs + (r.gpuJobs ?? 0); });
  const r0 = await ras(); for (const f of [10, 15, 20, 25]) { await S((f) => window.__t2.useApp.getState().setFrame(f), f); await p.waitForTimeout(120); } await S(() => window.__t2.idle());
  const r1 = await ras();
  ok(r1 - r0 === 0, `(3) mesh mode: 4 pose changes drew ${r1 - r0} new bitmaps (should be 0: only grid corners move)`);
  const grab = async () => { const png = await p.screenshot({ clip: { x: 360, y: 300, width: 900, height: 320 } });
    return S(async (u) => { const i = new Image(); await new Promise((r) => { i.onload = r; i.src = u; }); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const x = c.getContext("2d"); x.drawImage(i, 0, 0); return Array.from(x.getImageData(0, 0, c.width, c.height).data); }, "data:image/png;base64," + png.toString("base64")); };
  const A = await grab();
  // outline mode: the old way (outlines re-drawn) - draws bitmaps on each pose change; the picture is about the same
  await p.click(".bend-mode"); await S(() => window.__t2.useApp.getState().setFrame(25)); await S(() => window.__t2.idle()); await p.waitForTimeout(300);
  const B = await grab(), r2 = await ras();
  await S(() => window.__t2.useApp.getState().setFrame(30)); await S(() => window.__t2.idle()); const r3 = await ras();
  let big = 0, any = 0; for (let i = 0; i < A.length; i += 4) { const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])); if (d > 12) any++; if (d > 96) big++; }
  let ink = 0; for (let i = 0; i < A.length; i += 4) if (A[i] + A[i + 1] + A[i + 2] < 200) ink++;
  ok(ink > 500 && ink < A.length / 8, `(4a) the picture read back is not blank (${ink} dark pixels)`);
  ok(big / (A.length / 4) < 0.02, `(4) mesh picture ~= outline picture: ${(100 * any / (A.length / 4)).toFixed(2)}% pixels differ a little, ${(100 * big / (A.length / 4)).toFixed(2)}% a lot`);
  ok(r3 - r2 > 0, `(5) outline mode (to compare): one pose change drew ${r3 - r2} bitmaps`);
  const noWarp = await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).filter((n) => n.warp).length);
  ok(noWarp === 0, `(6) Bend: outline removes every warp (${noWarp} left)`);
  // back to mesh + wireframe on
  await p.click(".bend-mode"); await p.click(".mesh-view"); await S(() => window.__t2.useApp.getState().setFrame(12)); await p.waitForTimeout(400);
  const teal = await S(() => { const c = document.querySelector(".t2-overlay"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i + 3] > 40 && d[i + 1] > 150 && d[i] < 90) n++; return n; });
  ok(teal > 200, `(7) ▦ Mesh draws the bend grids (${teal} grid pixels on the overlay)`);
  if (process.env.SHOTDIR) await p.screenshot({ path: process.env.SHOTDIR + "/mesh.png" });
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
