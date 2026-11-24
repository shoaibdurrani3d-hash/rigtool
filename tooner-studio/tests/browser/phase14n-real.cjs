// 14N items 1 + 2 on the REAL owner file P2-02 (f224 = 7.4667 s) and P2-08:
//  (1) black silhouettes: the crowd layers (by0..by3) are #140a10 in the file itself; lighting must never add black where the unlit render has colour,
//      and a lit silhouette keeps the unlit one (coverage).
//  (2) alignment: splitting a layer into shapes / parts / flattening a group must not move a single pixel (unlit); lit coverage unchanged.
const { ok, open, mods, done } = require("./h.cjs");
const { loadReal, real, P2_02, P2_08 } = require("./real.cjs");
const OUT = process.env.SHOTS || "";
const T = 224 / 30;
const stats = (p, o) => mods(p, async (M, st, a) => {
  const R = await import("/src/engine/render.ts");
  const c = document.createElement("canvas"); c.width = 1920; c.height = 1080; const ctx = c.getContext("2d", { willReadFrequently: true });
  const draw = (opt) => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, 1920, 1080); R.renderFrame(ctx, st.getState().project, a.t, { transparent: false, ...opt }); return ctx.getImageData(0, 0, 1920, 1080).data; };
  const flat = draw({ noLights: true }), res = { presets: {} };
  const lum = (d, i) => d[i] + d[i + 1] + d[i + 2];
  for (const pr of a.presets) {
    st.getState().project.layers = st.getState().project.layers.filter((l) => l.kind !== "light"); st.getState().addLight(pr);
    const lit = draw({}); let newBlack = 0, bl = 0, bf = 0, lostCover = 0;
    for (let i = 0; i < lit.length; i += 4) { const lf = lum(flat, i), ll = lum(lit, i); if (lf > 150 && ll < 40) newBlack++; if (ll < 60) bl++; if (lf < 60) bf++; if (lit[i + 3] < 250) lostCover++; }
    res.presets[pr] = { newBlack, black: bl, blackFlat: bf, lostCover };
    if (a.shot) { ctx.putImageData(new ImageData(new Uint8ClampedArray(lit), 1920, 1080), 0, 0); res.presets[pr].png = c.toDataURL(); }
  }
  st.getState().project.layers = st.getState().project.layers.filter((l) => l.kind !== "light");
  return res;
}, o);
(async () => {
  const { b, p } = await open(1500, 900);
  // ---------- (1) P2-02 f224 black silhouettes ----------
  await loadReal(p, P2_02, T); await p.waitForTimeout(2500);          // the face module loads on the first draw
  const src = JSON.parse(real(P2_02));
  const by = src.layers.filter((l) => /char-by\d/.test(l.name || ""));
  ok(by.length === 4 && by.every((l) => l.looks.filter((k) => k && k.items.some((i) => i.kind === "fill" && i.paint.color === "#140a10")).length > 50), "the file itself paints the 4 crowd layers (by0..by3) #140a10 (dark silhouettes by design, not a lighting artefact)");
  const r = await stats(p, { t: T, presets: ["Morning", "Noon", "Sunset", "Night", "Dramatic"], shot: !!OUT });
  for (const [k, v] of Object.entries(r.presets)) {
    console.log(k, JSON.stringify({ ...v, png: undefined }));
    ok(v.newBlack < 300, `P2-02 f224 ${k}: lighting adds no black where the unlit render has colour (${v.newBlack} px)`);
    ok(v.lostCover === 0, `P2-02 f224 ${k}: lit render keeps full coverage (no holes)`);
    ok(v.black <= v.blackFlat * 1.03, `P2-02 f224 ${k}: black area ${v.black} <= unlit ${v.blackFlat}`);
    if (OUT) require("fs").writeFileSync(`${OUT}/p202_f224_${k}.png`, Buffer.from(v.png.split(",")[1], "base64"));
  }
  // ---------- (2) alignment: split / flatten must be pixel identical (unlit) ----------
  for (const [file, t] of [[P2_02, T], [P2_08, 1.0]]) {
    await loadReal(p, file, t); await p.waitForTimeout(1500);
    const d = await mods(p, async (M, st, a) => {
      const R = await import("/src/engine/render.ts");
      const c = document.createElement("canvas"); c.width = 1920; c.height = 1080; const ctx = c.getContext("2d", { willReadFrequently: true });
      const draw = () => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, 1920, 1080); R.renderFrame(ctx, st.getState().project, a.t, { transparent: false, noLights: true }); return ctx.getImageData(0, 0, 1920, 1080).data; };
      const diff = (x, y) => { let n = 0, mx = 0; for (let i = 0; i < x.length; i += 4) { const e = Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]); if (e > 24) n++; if (e > mx) mx = e; } return { n, mx }; };
      const base = draw(), out = {};
      const ids = st.getState().project.layers.filter((l) => l.kind === "shape" && (l.looks || []).length >= 2 && l.paths.length >= 2).map((l) => [l.id, l.name]);
      out.layers = ids.length; out.perLayer = {};
      for (const [id, name] of ids) {
        for (const mode of ["parts", "shapes"]) {
          const P0 = JSON.stringify(st.getState().project);
          st.getState().commit((P) => { M.split.splitLayer(P, id, mode); });
          const after = draw(); const dd = diff(base, after);
          if (dd.n > 0) out.perLayer[name + ":" + mode] = dd;
          st.getState().load(JSON.parse(P0)); st.setState({ time: a.t });
        }
      }
      return out;
    }, { t });
    console.log(file, JSON.stringify(d));
    ok(Object.keys(d.perLayer).length === 0, `${file}: splitting any of ${d.layers} vector layers (parts / shapes) moves no pixel (unlit)` + (Object.keys(d.perLayer).length ? " " + JSON.stringify(d.perLayer) : ""));
    const lit = await stats(p, { t, presets: ["Morning", "Sunset"] });
    for (const [k, v] of Object.entries(lit.presets)) ok(v.lostCover === 0 && v.newBlack < 300, `${file}: lit ${k} keeps coverage, no new black (${v.newBlack})`);
  }
  await done(b);
})();
