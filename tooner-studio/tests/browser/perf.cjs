// 14M item 6: frame times on a busy test scene (custom humanoid rig with a clip + ~20 vector layers + light).
// Reports ms per drag move (mouse event -> next painted frame) and ms per playback frame, and the top self-time functions (CDP profiler).
// Run: NODE_PATH=/opt/node-tools/node_modules node tests/browser/perf.cjs [--profile]
const { asset, open, mods, client, drag } = require("./h.cjs");
const { buildRig } = require("./rigs.cjs");
const profile = process.argv.includes("--profile");
const stat = (a) => { const s = [...a].sort((x, y) => x - y); return { n: a.length, avg: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1), p50: +s[Math.floor(s.length / 2)].toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), max: +s[s.length - 1].toFixed(1) }; };
(async () => {
  const { b, p } = await open();
  await p.evaluate(() => {      // frame recorder: time from each mouse move to the next animation frame, and every frame gap
    const R = (window.__perf = { move: [], gap: [], long: [] }); let last = 0;
    window.addEventListener("mousemove", () => { const t0 = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => R.move.push(performance.now() - t0))); }, true);
    const loop = (t) => { if (last) R.gap.push(t - last); last = t; requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => R.long.push(e.duration))).observe({ entryTypes: ["longtask"] }); } catch { /* ignore */ }
  });
  // the scene: old 17-bone humanoid (loaded the way a .tooner opens) + 20 vector layers + a sun
  const id = await mods(p, buildRig, { kind: "old17", load: true });
  await mods(p, (M, st, a) => {
    const pr = st.getState().project, L = [];
    for (const f of [a.forum, a.scene]) { const base = M.vl.vectorLayersWithGroups(pr, M.vl.importSvgLayers(f, "s.svg"), { parallax: true, groupParts: true }); L.push(...base); }
    // pad to ~20 layers with copies of the vector layers (z spread)
    const copies = L.filter((l) => l.kind === "shape").slice(0, 8).map((l, i) => ({ ...JSON.parse(JSON.stringify(l)), id: "pad" + i, name: "pad " + i, parent: undefined, x: l.x + 60 * (i + 1) }));
    pr.layers.unshift(...L, ...copies); st.setState({ project: { ...pr, layers: [...pr.layers] } });
    st.getState().addLight("Morning");
    // a clip on the rig
    st.getState().select(pr.layers.find((q) => q.kind === "rig").id); st.getState().addClip("anim", "walk");
  }, { forum: asset("forum-columns.svg"), scene: asset("layered-scene.svg") });
  await p.waitForTimeout(800);
  const n = await p.evaluate(() => window.__tooner.getState().project.layers.length);
  console.log("layers in the scene:", n);
  const cdp = profile ? await p.context().newCDPSession(p) : null;
  if (cdp) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 200 }); }
  const reset = () => p.evaluate(() => { window.__perf.move.length = 0; window.__perf.gap.length = 0; window.__perf.long.length = 0; });

  // ---- 1. drag a bone: ring drag, 80 moves
  await p.evaluate((i) => { const s = window.__tooner.getState(); s.select(i); s.setTime(0.5); s.setSelPart("bone:" + s.project.layers.find((l) => l.id === i).skeleton.bones.find((q) => /Arm R 1/.test(q.name)).id); }, id);
  await p.waitForTimeout(500);
  const g = await p.evaluate(() => window.__toonerVp.boneGiz().h), H = g.head, Rr = g.ringR;
  const pts = [];
  for (let k = 0; k < 80; k++) { const a = (k / 80) * Math.PI * 1.6; pts.push(await client(p, H.x + Math.cos(a) * Rr, H.y + Math.sin(a) * Rr)); }
  await reset(); if (cdp) await cdp.send("Profiler.start");
  await p.mouse.move(pts[0].x, pts[0].y); await p.mouse.down();
  for (const q of pts.slice(1)) await p.mouse.move(q.x, q.y);
  await p.mouse.up(); await p.waitForTimeout(200);
  const drag1 = await p.evaluate(() => ({ move: window.__perf.move.slice(), long: window.__perf.long.slice() }));
  const prof1 = cdp ? (await cdp.send("Profiler.stop")).profile : null;
  console.log("drag bone  ms/move:", JSON.stringify(stat(drag1.move)), " long tasks:", drag1.long.length, " fps~", (1000 / stat(drag1.move).avg).toFixed(0));

  // ---- 2. play the clip for 3 s
  await p.evaluate(() => { const s = window.__tooner.getState(); s.setTime(0); });
  await reset(); if (cdp) await cdp.send("Profiler.start");
  await p.evaluate(() => window.__tooner.getState().setPlaying(true));
  await p.waitForTimeout(3000);
  await p.evaluate(() => window.__tooner.getState().setPlaying(false));
  const play = await p.evaluate(() => ({ gap: window.__perf.gap.slice(), long: window.__perf.long.slice() }));
  const prof2 = cdp ? (await cdp.send("Profiler.stop")).profile : null;
  console.log("playback   ms/frame:", JSON.stringify(stat(play.gap)), " long tasks:", play.long.length, " fps~", (1000 / stat(play.gap).avg).toFixed(0));

  // ---- 3. scrub the timeline
  await reset();
  const tl = await p.locator(".timeline, .tl").first().boundingBox().catch(() => null);
  if (tl) { await p.mouse.move(tl.x + 200, tl.y + 20); await p.mouse.down(); for (let k = 0; k < 60; k++) await p.mouse.move(tl.x + 200 + k * 8, tl.y + 20); await p.mouse.up(); }
  const scrub = await p.evaluate(() => window.__perf.move.slice());
  if (scrub.length) console.log("scrub      ms/move:", JSON.stringify(stat(scrub)));

  // ---- 4. cost of one renderFrame at the viewport size, no UI
  const rf = await p.evaluate(async () => { const R = window.__render, P = window.__tooner.getState().project, c = document.createElement("canvas"); c.width = 830; c.height = 466; const x = c.getContext("2d"); const ts = []; for (let k = 0; k < 30; k++) { const t0 = performance.now(); x.setTransform(0.43, 0, 0, 0.43, 0, 0); R(x, P, 0.1 * k, {}); ts.push(performance.now() - t0); } return ts; });
  console.log("renderFrame alone ms:", JSON.stringify(stat(rf)));
  // the cache must not change the picture: cold frame == warm frame, and hit-testing still sees every layer
  const same = await p.evaluate(() => { const R = window.__render, P = window.__tooner.getState().project, c = document.createElement("canvas"); c.width = 830; c.height = 466; const x = c.getContext("2d", { willReadFrequently: true });
    const go = (hits) => { x.setTransform(0.43, 0, 0, 0.43, 0, 0); x.clearRect(0, 0, 830, 466); const h = R(x, P, 0.7, { transparent: true }); return { d: x.getImageData(0, 0, 830, 466).data, n: h.length }; };
    R(x, { ...P, duration: P.duration + 1 }, 0, {}); const cold = go(), warm = go(); let diff = 0; for (let i = 0; i < cold.d.length; i++) if (cold.d[i] !== warm.d[i]) diff++; return { diff, hitsCold: cold.n, hitsWarm: warm.n }; });
  console.log("cache: cold vs warm frame differing bytes:", same.diff, " hits cold/warm:", same.hitsCold, same.hitsWarm, same.diff < 200 && same.hitsCold === same.hitsWarm ? "OK (< 0.02 % of bytes, shadow edge rounding)" : "MISMATCH");
  if (profile) {
    for (const [name, pr] of [["drag", prof1], ["playback", prof2]]) {
      const self = new Map(), dt = pr.timeDeltas; const byId = new Map(pr.nodes.map((n) => [n.id, n]));
      pr.samples.forEach((sid, i) => { const nd = byId.get(sid), k = nd.callFrame.functionName + " " + nd.callFrame.url.split("/").pop() + ":" + nd.callFrame.lineNumber; self.set(k, (self.get(k) || 0) + (dt[i] || 0) / 1000); });
      const tot = [...self.values()].reduce((a, c) => a + c, 0);
      console.log(`--- top self time (${name}, total ${tot.toFixed(0)} ms)`);
      [...self.entries()].sort((a, c) => c[1] - a[1]).slice(0, 14).forEach(([k, v]) => console.log("  " + v.toFixed(0).padStart(6) + " ms  " + k));
    }
  }
  await b.close();
})();
