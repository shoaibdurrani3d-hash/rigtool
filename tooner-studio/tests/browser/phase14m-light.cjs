// 14M item 5: SVG layer scenes. (a) split a layer into shapes / flatten a group (real button clicks, undo), (b) a group is lit ONCE as one object
// (single consistent shade across its box), a compound object is shaded over its whole shape, and no pixels are lost to clipping. Pixel based (renderFrame).
const { ok, open, mods, done } = require("./h.cjs");

const setup = async (p, groupParts = true) => mods(p, async (M, st, a) => {
  const svg = await (await fetch("/examples/assets/forum-columns.svg")).text();
  const pr = M.project.newProject(); pr.layers = [];
  const L = M.vl.vectorLayersWithGroups(pr, M.vl.importSvgLayers(svg, "forum.svg"), { parallax: false, groupParts: a.groupParts });
  pr.layers.push(...L); st.setState({ project: pr, time: 0, selection: null, multi: [], past: [], future: [] });
  if (a.light) st.getState().addLight(a.light);
  return pr.layers.map((l) => l.name);
}, { groupParts, light: "Morning" });

// render the project to a canvas and sample it: returns luminance at the points and a few stats
const sample = (p, opts) => mods(p, async (M, st, a) => {
  const R = await import("/src/engine/render.ts");
  const P = st.getState().project, c = document.createElement("canvas"); c.width = P.width; c.height = P.height;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  const draw = (o) => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height); R.renderFrame(ctx, P, 0, { transparent: true, ...o }); return ctx.getImageData(0, 0, c.width, c.height); };
  const lum = (d, x, y) => { const i = (Math.round(y) * c.width + Math.round(x)) * 4; return 0.299 * d.data[i] + 0.587 * d.data[i + 1] + 0.114 * d.data[i + 2]; };
  const lit = draw({}), flat = draw({ noLights: true });
  const out = { pts: a.pts.map(([x, y]) => [lum(lit, x, y), lum(flat, x, y)]) };
  if (a.box) {
    const [x0, y0, x1, y1] = a.box; let n = 0, shaded = 0, third = 0, thirdN = 0, rightN = 0, rightShaded = 0, lost = 0, solid = 0;
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
      const i = (y * c.width + x) * 4, fa = flat.data[i + 3];
      if (fa >= 250) { solid++; if (lit.data[i + 3] < 200) lost++; }
      if (fa < 250) continue;
      const lr = lum(lit, x, y), fr = lum(flat, x, y) || 1; if (fr < 25) continue;       // skip the dark outlines
      n++; const sh = lr / fr < 0.96; if (sh) shaded++;
      if (x < x0 + (x1 - x0) / 3) { thirdN++; if (sh) third++; }
      if (x > x1 - (x1 - x0) / 6) { rightN++; if (sh) rightShaded++; }
    }
    Object.assign(out, { n, shaded, third, thirdN, rightN, rightShaded, lost, solid });
  }
  return out;
}, opts);

(async () => {
  const { b, p } = await open();

  // ---------- (b) a group of three columns lit as one ----------
  const names = await setup(p);
  ok(names.includes("ForumBack"), `import builds the group (${names.join(", ")})`);
  const xs = [310, 345, 366, 510, 545, 566, 710, 745, 766].map((x) => [x, 560]);      // each column: its left edge, its middle, near its right (not on the rim light)
  let r = await sample(p, { pts: xs });
  const lit1 = r.pts.map((q) => q[0]), base = r.pts.map((q) => q[1]);
  console.log("one object :", lit1.map((v) => v.toFixed(0)).join(" "), " unlit:", base.map((v) => v.toFixed(0)).join(" "));
  ok(Math.max(...base) - Math.min(...base) < 2, "unlit columns are one flat colour");
  const mono = lit1.every((v, i) => i === 0 || v >= lit1[i - 1] - 1.5);
  ok(mono, "lit as one: the shade runs ONE way across all three columns (no restart at each column)");
  ok(lit1[8] - lit1[0] > 15 || lit1[7] - lit1[0] > 15, `the shadow side is clearly darker than the lit side (${lit1[0].toFixed(0)} -> ${lit1[8].toFixed(0)})`);
  ok(lit1[0] < lit1[1] - 3 && lit1[3] >= lit1[1] - 1 && lit1[6] >= lit1[3] - 1.5, "the first column carries the shadow side, the others carry on (no new shadow edge on columns 2 and 3)");
  // the old per-layer look (Light as one object OFF): each column restarts
  await mods(p, (M, st) => { st.getState().commit((P) => { const g = P.layers.find((q) => q.kind === "group"); g.lightOne = false; }); });
  r = await sample(p, { pts: xs });
  const lit0 = r.pts.map((q) => q[0]);
  console.log("per layer  :", lit0.map((v) => v.toFixed(0)).join(" "));
  ok(!lit0.every((v, i) => i === 0 || v >= lit0[i - 1] - 1.5), "with 'Light as one object' off, each column is shaded on its own (restart per column)");
  await mods(p, (M, st) => { st.getState().commit((P) => { const g = P.layers.find((q) => q.kind === "group"); delete g.lightOne; }); });

  // ---------- (b) the house: one layer made of several shapes, shaded over the whole shape ----------
  const hp = [1120, 1200, 1260, 1420, 1500, 1560].map((x) => [x, 700]), rp = [1200, 1340, 1480].map((x) => [x, 500]);
  r = await sample(p, { pts: [...hp, ...rp], box: [1060, 330, 1620, 820] });
  const hw = r.pts.slice(0, 6).map((q) => q[0]), rf = r.pts.slice(6).map((q) => q[0]);
  console.log("walls:", hw.map((v) => v.toFixed(0)).join(" "), " roof:", rf.map((v) => v.toFixed(0)).join(" "));
  ok(hw.every((v, i) => i === 0 || v >= hw[i - 1] - 1) && hw[5] - hw[0] > 12, "walls: one smooth shade from the dark side to the lit side");
  ok(rf.every((v, i) => i === 0 || v >= rf[i - 1] - 1) && rf[2] - rf[0] > 8, "roof: the same shade carries on over the roof");
  ok(r.thirdN > 0 && r.third / r.thirdN > 0.55, `the shadow third of the house is shaded over its area (${((100 * r.third) / r.thirdN).toFixed(0)} %; the old thin edge band covered ~5 %)`);
  ok(r.shaded / r.n > 0.35 && r.shaded / r.n < 0.95, `shading covers ${(100 * r.shaded / r.n).toFixed(0)} % of the shape, not just its left edge`);
  ok(r.rightShaded / r.rightN < 0.4, "the lit side stays bright");
  // ---------- no clipping: nothing that is solid when unlit gets cut when lit ----------
  for (const L of ["Morning", "Sunset", "Noon"]) {
    await mods(p, (M, st, a) => { const s = st.getState(); s.commit((P) => { P.layers = P.layers.filter((q) => q.kind !== "light" && !/Sky/.test(q.name)); }); s.addLight(a.L); }, { L });
    const q = await sample(p, { pts: [[0, 0]], box: [240, 300, 1660, 830] });
    ok(q.solid > 1000 && q.lost / q.solid < 0.002, `${L} light: no solid pixel is lost to clipping (${q.lost} of ${q.solid})`);
  }

  // ---------- (a) split a layer into shapes with the real button, undo, flatten ----------
  await setup(p);
  const base0 = await sample(p, { pts: [[1150, 620], [1340, 400], [1340, 700], [1500, 620], [345, 560]], box: [240, 300, 1660, 830] });
  await mods(p, (M, st) => { st.setState({ time: 0 }); const h = st.getState().project.layers.find((l) => l.name === "07-mid-House"); st.getState().select(h.id); });
  await p.waitForTimeout(300);
  const nBefore = await p.evaluate(() => window.__tooner.getState().project.layers.length);
  await p.getByRole("button", { name: /Ungroup SVG into shapes/ }).first().click(); await p.waitForTimeout(300);
  const after = await p.evaluate(() => { const L = window.__tooner.getState().project.layers; const g = L.find((l) => l.kind === "group" && l.name === "07-mid-House"); return { n: L.length, g: !!g, kids: g ? L.filter((l) => l.parent === g.id).length : 0 }; });
  ok(after.g && after.kids === 5 && after.n === nBefore + 5, `Ungroup SVG into shapes: the house is now a group with ${after.kids} child layers`);
  const split = await sample(p, { pts: [[1150, 620], [1340, 400], [1340, 700], [1500, 620], [345, 560]], box: [240, 300, 1660, 830] });
  ok(split.pts.every((q, i) => Math.abs(q[1] - base0.pts[i][1]) < 2) && Math.abs(split.solid - base0.solid) / base0.solid < 0.01, "after the split every shape is exactly where it was (unlit pixels match)");
  await p.evaluate(() => window.__tooner.getState().undo());
  const undone = await p.evaluate(() => window.__tooner.getState().project.layers.map((l) => l.name).join("|"));
  ok(!/shape 1/.test(undone) && undone.includes("07-mid-House") && !(await p.evaluate(() => window.__tooner.getState().project.layers.some((l) => l.kind === "group" && l.name === "07-mid-House"))), "undo puts the single SVG layer back in one step");
  await p.evaluate(() => window.__tooner.getState().redo());
  // flatten the group back with the Group panel button
  const gid = await p.evaluate(() => window.__tooner.getState().project.layers.find((l) => l.kind === "group" && l.name === "07-mid-House").id);
  await p.evaluate((id) => window.__tooner.getState().select(id), gid); await p.waitForTimeout(300);
  await p.getByRole("button", { name: /Flatten into one layer/ }).first().click(); await p.waitForTimeout(300);
  const flat = await p.evaluate(() => { const L = window.__tooner.getState().project.layers; return { n: L.length, groups: L.filter((l) => l.kind === "group" && l.name === "07-mid-House").length, one: L.filter((l) => l.kind === "shape" && /07-mid-House|shape 1/.test(l.name)).length, paths: Math.max(...L.filter((l) => l.kind === "shape").map((l) => l.paths.length)) }; });
  ok(flat.groups === 0 && flat.n === nBefore && flat.paths === 5, `Flatten: back to ONE layer with ${flat.paths} shapes (layers ${flat.n} = ${nBefore})`);
  const merged = await sample(p, { pts: [[1150, 620], [1340, 400], [1340, 700], [1500, 620], [345, 560]], box: [240, 300, 1660, 830] });
  ok(merged.pts.every((q, i) => Math.abs(q[1] - base0.pts[i][1]) < 2) && Math.abs(merged.solid - base0.solid) / base0.solid < 0.01, "the flattened layer looks exactly like the original");
  // merge selected layers (Shift+click set) with the real button
  await mods(p, (M, st) => { st.getState().undo(); st.getState().redo(); });
  await done(b);
})();
