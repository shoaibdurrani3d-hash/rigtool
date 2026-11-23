// 14P (option A): "3D cards". Every art part of a flat-art skeleton character is a real flat card in the 3D scene (engine/cards3d.ts + render.ts cardsPosed).
// Real owner file P2-02 (rigs auc, thaA, kid1). Real mouse / keyboard / select clicks for the UI, engine measurements in the page for geometry.
// SHOTS=docs/shots14p writes the screenshots + sheets.   Run: cd tooner-studio && (npx vite --port 5199 &) ; NODE_PATH=/opt/node-tools/node_modules node tests/browser/phase14p-cards.cjs
const { ok, open, mods, done } = require("./h.cjs");
const { loadReal, P2_02 } = require("./real.cjs");
const zero = require("./zero14o.cjs");
const fs = require("fs"), SHOTS = process.env.SHOTS || "";
const RIGS = ["auc", "thaA", "kid1"];
// in-page library
const LIB = `async () => {
  const R = await import("/src/engine/render.ts"), CM = await import("/src/engine/camera.ts"), HQ = await import("/src/engine/renderHQ.ts"), C3 = await import("/src/engine/cards3d.ts");
  const SRm = await import("/src/core/sr.ts"), SR = SRm.SR || SRm.default, PRJ = await import("/src/engine/project.ts");
  const st = window.__tooner;
  const mk = (o) => {                      // o: { mode: "2d"|"3d", cam: yaw, yaw: {rig: deg}, tr: {rig: {key: deg}}, clip: "Walk" }
    const P = JSON.parse(JSON.stringify(st.getState().project)); P.camera.keys = {}; P.camera.base.yaw = o.cam || 0;
    for (const L of P.layers) if (L.kind === "rig") {
      L.cards3d = o.mode === "3d" ? true : undefined;
      if (o.clear) for (const k of Object.keys(L.tracks)) if (/^(rot|len|mx|my|mz|rx|ry)\./.test(k)) delete L.tracks[k];
      if (o.yaw && o.yaw[L.name] !== undefined) L.yaw = [{ t: 0, v: o.yaw[L.name], ease: "linear" }];
      if (o.tr && o.tr[L.name]) for (const [k, v] of Object.entries(o.tr[L.name])) L.tracks[k] = [{ t: 0, v, ease: "linear" }];
      if (o.clip) { const a = Object.values(SR.ANIMS).find((q) => q.n === o.clip); L.skeleton.library = true; L.skeleton.clipOwns = true; L.clips = [PRJ.makeClip("anim", a.id, 0)]; }
    }
    return P;
  };
  const camOf = (P, t) => CM.makeProjector(CM.cameraStateAt(P.camera, t), P.width, P.height);
  const boneId = (L, n) => L.skeleton.bones.find((q) => q.name === n).id;
  // jacobian determinant of a posed part at its art centre
  const jac = (pp) => { const B = C3.itemBox(pp.part.items[0]); const cx = B ? (B.x0 + B.x1) / 2 : 0, cy = B ? (B.y0 + B.y1) / 2 : 0, c = pp.map ? pp.map(cx, cy) : null; if (!c) return { det: Math.abs(pp.aff[0] * pp.aff[3] - pp.aff[1] * pp.aff[2]), c: [0, 0] }; const a = pp.map(cx + 1, cy), b = pp.map(cx, cy + 1); return { det: Math.abs((a[0] - c[0]) * (b[1] - c[1]) - (a[1] - c[1]) * (b[0] - c[0])), c, ax: Math.hypot(a[0] - c[0], a[1] - c[1]), ay: Math.hypot(b[0] - c[0], b[1] - c[1]) }; };
  const jacAt = (pp, x, y) => { const f = pp.map || ((u, v) => [pp.aff[0] * u + pp.aff[2] * v + pp.aff[4], pp.aff[1] * u + pp.aff[3] * v + pp.aff[5]]), c = f(x, y), a = f(x + 1, y), b = f(x, y + 1); return { det: Math.abs((a[0] - c[0]) * (b[1] - c[1]) - (a[1] - c[1]) * (b[0] - c[0])), ax: Math.hypot(a[0] - c[0], a[1] - c[1]), ay: Math.hypot(b[0] - c[0], b[1] - c[1]) }; };
  const ubox = (part) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const it of part.items) { const B = C3.itemBox(it); if (B) { x0 = Math.min(x0, B.x0); y0 = Math.min(y0, B.y0); x1 = Math.max(x1, B.x1); y1 = Math.max(y1, B.y1); } } return { x0, y0, x1, y1 }; };
  const pname = (lay, re) => lay.parts.find((q) => re.test(q.name));
  const byPart = (pr, part) => pr.parts.find((q) => q.part.id === part.id);
  // the exact world geometry, projected straight through the camera: the width of a card's x axis at its part centre, as a ratio of the front view at the same place
  const RP = null;
  const expectAx = async (name, partRe, cam, yaw, ry) => { const RPm = await import("/src/rig/rigpose.ts"); const P = mk({ mode: "3d", cam, yaw: { [name]: yaw || 0 } }), lay = P.layers.find((l) => l.name === name), part = pname(lay, partRe), B = ubox(part), place = R.placementOf(lay, P, 0), c = camOf(P, 0), k = place.scale ?? lay.scale;
    const ang = (lay.art.view === "side" ? -1 : 1) * (place.yaw || 0) * Math.PI / 180, cy = Math.cos(ang), sy = Math.sin(ang), ax0 = lay.joints.hip[0], ay0 = RPm.groundOf(lay.parts, lay.joints.ankleR[1]);
    const X = (B.x0 + B.x1) / 2 - ax0, Y = (B.y0 + B.y1) / 2 - ay0, W0 = [place.x + k * cy * X, place.y + k * Y, place.z + k * sy * X], e = [k * cy, 0, k * sy];
    const a = c.project(W0), b = c.project([W0[0] + e[0], W0[1] + e[1], W0[2] + e[2]]); return Math.hypot(b.x - a.x, b.y - a.y); };
  // exact geometry of a bone turned about Y (deg) about its head, straight through the camera: the area of a part's card at its centre
  const expectArm = async (armName, partRe, cam, deg) => { const RPm = await import("/src/rig/rigpose.ts"); const P = mk({ mode: "3d", cam, clear: true }), lay = P.layers.find((l) => l.name === "auc"), part = pname(lay, partRe), B = ubox(part), place = R.placementOf(lay, P, 0), c = camOf(P, 0), k = place.scale ?? lay.scale, hd = lay.skeleton.bones.find((q) => q.name === armName).head, ax0 = lay.joints.hip[0], ay0 = RPm.groundOf(lay.parts, lay.joints.ankleR[1]), cb = Math.cos(deg * Math.PI / 180), sb = Math.sin(deg * Math.PI / 180);
    const f = (x, y) => { const rel = x - hd[0], v = [hd[0] + cb * rel, y, -sb * rel], q = c.project([place.x + k * (v[0] - ax0), place.y + k * (v[1] - ay0), place.z - k * v[2]]); return [q.x, q.y]; };
    const cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2, o = f(cx, cy), a = f(cx + 1, cy), b = f(cx, cy + 1); return Math.abs((a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])); };
  const posed = (P, name, t) => { const L = P.layers.find((l) => l.name === name); return { L, pr: R.rigPosed(L, P, t, camOf(P, t), false) }; };
  const partOf = (pr, L, boneName) => pr.parts.find((q) => q.part.bone === boneId(L, boneName));
  const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  // the character alone (+ its face) on white / transparent; returns the canvas
  const shot = (P, name, t, bg) => { const Q = JSON.parse(JSON.stringify(P)); Q.layers = Q.layers.filter((l) => l.name === name || l.name === name + " face"); const c = canvas(1920, 1080), x = c.getContext("2d", { willReadFrequently: true }); if (bg) { x.fillStyle = "#fff"; x.fillRect(0, 0, 1920, 1080); } R.renderFrame(x, Q, t, { transparent: !bg, noLights: true }); return c; };
  window.__L = { expectArm, jacAt, ubox, pname, byPart, expectAx, R, CM, HQ, C3, SR, PRJ, mk, camOf, boneId, jac, posed, partOf, canvas, shot };
  return true;
}`;
(async () => {
  const { b, p } = await open(2200, 1000);
  await loadReal(p, P2_02, 0); await p.waitForTimeout(2500);
  await mods(p, eval(LIB));
  const ev = (src, arg) => p.evaluate(([s, a]) => (0, eval)("(" + s + ")")(a, window.__L), [src.toString(), arg]);

  // ---------- (1) render mode in the rig panel, real clicks
  const old = await ev((a, L) => window.__tooner.getState().project.layers.filter((l) => l.kind === "rig").map((l) => l.cards3d === true));
  ok(old.every((x) => !x), "(1) the real P2-02 file loads in Flat 2D (cards3d unset) = old projects unchanged");
  const info = await ev((a, L) => { const l = window.__tooner.getState().project.layers.find((q) => q.name === "auc"); window.__tooner.setState({ selection: l.id, selPart: null, tool: "select" }); return l.id; });
  await p.waitForTimeout(400);
  const sw = p.locator(".cards3d-sw select").first();
  ok((await sw.count()) === 1, "(1) the Rig panel has a 'Render' dropdown (Flat 2D / 3D cards)");
  if (await sw.count()) {
    await sw.selectOption("3d"); await p.waitForTimeout(300);
    const m1 = await ev((a, L) => window.__tooner.getState().project.layers.filter((l) => l.kind === "rig").map((l) => l.name + ":" + (l.cards3d === true)));
    ok(m1.includes("auc:true") && m1.includes("thaA:false"), "(1) choosing '3D cards' sets only auc (" + m1.join(" ") + ")");
    await p.locator(".cards3d-sw button", { hasText: "All characters" }).click(); await p.waitForTimeout(300);
    const m2 = await ev((a, L) => window.__tooner.getState().project.layers.filter((l) => l.kind === "rig").every((l) => l.cards3d === true));
    ok(m2, "(1) the 'All characters' quick toggle sets every skeleton character to 3D cards");
    await sw.selectOption("2d"); await p.locator(".cards3d-sw button", { hasText: "All characters" }).click(); await p.waitForTimeout(300);
    const m3 = await ev((a, L) => window.__tooner.getState().project.layers.filter((l) => l.kind === "rig").every((l) => !l.cards3d));
    ok(m3, "(1) ... and back to Flat 2D for all (saved in the project as cards3d, absent = 2D)");
  }
  const newRig = await ev((a, L) => { const r = L.PRJ.makeRigLayer ? 1 : 0; return r; });
  // a newly built rig defaults to 3D cards (engine/project.ts)
  const src = fs.readFileSync(__dirname + "/../../src/engine/project.ts", "utf8");
  ok(/kind: "rig"[^\n]*cards3d: true/.test(src), "(1) newly created rigs default to 3D cards (project.ts)");

  // ---------- (2) camera orbit -90..90: rigid 3D object, nothing separates, face on the head
  const ORB = [-90, -75, -60, -45, -30, -15, 0, 15, 30, 45, 60, 75, 90];
  const rows = await ev((a, L) => {
    const out = [];
    for (const name of a.rigs) for (const clip of [null, "Walk"]) for (const cam of a.orb) {
      const P = L.mk({ mode: "3d", cam, clip }), { L: lay, pr } = L.posed(P, name, clip ? 0.4 : 0), K = P.layers.find((l) => l.kind === "facekit" && l.attach && l.attach.layer === lay.id);
      let worst = 0, wn = "";
      // pairs that touch in the drawing (the hip legs hang on the lower torso 80 px below the upper torso's end: a real gap of the rig, not a separation)
      const P0 = L.mk({ mode: "3d", cam: 0, clip }), pr0 = L.posed(P0, name, clip ? 0.4 : 0).pr;
      for (const bn of lay.skeleton.bones) if (bn.parent) { const h = pr.J["h:" + bn.id], tp = pr.J["t:" + bn.parent], h0 = pr0.J["h:" + bn.id], t0 = pr0.J["t:" + bn.parent]; if (!h || !tp) continue; if (Math.hypot(h0.x - t0.x, h0.y - t0.y) > 1) continue; const d = Math.hypot(h.x - tp.x, h.y - tp.y); if (d > worst) { worst = d; wn = bn.name; } }
      const headPart = L.R.rigHeadPart(lay), pp = pr.parts.find((q) => q.part === headPart), B = L.ubox(headPart);
      let inside = null;
      if (K && pp) {
        const place = L.R.kitPlaceOf(K, P, clip ? 0.4 : 0, L.camOf(P, clip ? 0.4 : 0));
        const q = [[B.x0, B.y0], [B.x1, B.y0], [B.x1, B.y1], [B.x0, B.y1]].map(([x, y]) => pp.map(x, y));
        const sgn = (A, Bb, Cc) => (A[0] - Cc[0]) * (Bb[1] - Cc[1]) - (Bb[0] - Cc[0]) * (A[1] - Cc[1]), pt = [place.x, place.y];
        const d = q.map((_, i) => sgn(pt, q[i], q[(i + 1) % 4])); inside = !(d.some((v) => v < 0) && d.some((v) => v > 0));
      }
      out.push({ name, clip, cam, worst: +worst.toFixed(2), wn, inside, back: pp ? pp.card.back : null });
    }
    return out;
  }, { rigs: RIGS, orb: ORB });
  for (const name of RIGS) for (const clip of [null, "Walk"]) {
    const mine = rows.filter((r) => r.name === name && r.clip === clip), w = mine.reduce((m, r) => (r.worst > m.worst ? r : m), mine[0]);
    const base0 = mine.find((r) => r.cam === 0);
    ok(w.worst <= 2, `(2a) ${name}${clip ? " + Walk" : ""}: camera orbit -90..90 (13 angles): every child joint stays within 2 px of its parent's end joint (worst ${w.worst.toFixed(2)} px at ${w.wn}, cam ${w.cam})`);
    const bad = mine.filter((r) => r.inside === false);
    ok(bad.length === 0, `(2b) ${name}${clip ? " + Walk" : ""}: the face stays on the head card at every orbit angle` + (bad.length ? " FAIL at " + bad.map((r) => r.cam).join(",") : ""));
  }
  // rigid: the torso card foreshortens like cos(orbit), seen through the real perspective camera
  const cosRows = await ev(async (a, L) => {
    const out = [];
    for (const name of a.rigs) { const P0 = L.mk({ mode: "3d", cam: 0 }), { L: lay, pr: pr0 } = L.posed(P0, name, 0), part = L.pname(lay, /^torso$/), B = L.ubox(part), j0 = L.jacAt(L.byPart(pr0, part), (B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2), e0 = await L.expectAx(name, /^torso$/, 0, 0);
      for (const cam of [30, 60, -60]) { const P = L.mk({ mode: "3d", cam }), { pr } = L.posed(P, name, 0), j = L.jacAt(L.byPart(pr, part), (B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2); out.push({ name, cam, ax: j.ax / j0.ax, want: (await L.expectAx(name, /^torso$/, cam, 0)) / e0 }); } }
    return out;
  }, { rigs: RIGS });
  for (const r of cosRows) ok(Math.abs(r.ax - r.want) < 0.06, `(2c) ${r.name}: torso card width at camera yaw ${r.cam} = ${r.ax.toFixed(2)} of front; the exact 3D geometry projected through the real camera gives ${r.want.toFixed(2)} (cos ${Math.cos((r.cam * Math.PI) / 180).toFixed(2)} + perspective): a real rigid 3D turn`);
  // no gaps: the character's silhouette stays ONE piece at +-60 (largest connected blob >= 97 % of the opaque area)
  const blobs = await ev((a, L) => {
    const out = [];
    for (const name of a.rigs) for (const cam of [0, 60, -60]) {
      const P = L.mk({ mode: "3d", cam }), c = L.shot(P, name, 0, false), W = 1920, H = 1080, d = c.getContext("2d").getImageData(0, 0, W, H).data, S = 4, w = W / S, h = H / S;
      const m = new Uint8Array(w * h); let tot = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 40) { m[((y / S) | 0) * w + ((x / S) | 0)] = 1; }
      // dilate 1 cell so hairline seams do not count
      const m2 = new Uint8Array(w * h); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (m[y * w + x] || m[y * w + x - 1] || m[y * w + x + 1] || m[(y - 1) * w + x] || m[(y + 1) * w + x]) m2[y * w + x] = 1;
      const lab = new Int32Array(w * h); let best = 0, n = 0; const sizes = [];
      for (let i = 0; i < w * h; i++) if (m2[i] && !lab[i]) { n++; let sz = 0; const st = [i]; lab[i] = n; while (st.length) { const k = st.pop(); sz++; for (const q of [k - 1, k + 1, k - w, k + w]) if (q >= 0 && q < w * h && m2[q] && !lab[q]) { lab[q] = n; st.push(q); } } sizes.push(sz); best = Math.max(best, sz); tot += sz; }
      out.push({ name, cam, frac: best / Math.max(1, tot), blobs: n });
    }
    return out;
  }, { rigs: RIGS });
  for (const r of blobs) ok(r.frac >= 0.97, `(2d) ${r.name} camera yaw ${r.cam}: no part separates (largest piece ${(r.frac * 100).toFixed(1)} % of the character, ${r.blobs} pieces)`);

  // ---------- (3) layer yaw turns the whole character as a rigid 3D object (2D mode ignores it)
  const yawRows = await ev(async (a, L) => {
    const out = [];
    for (const name of a.rigs) for (const mode of ["2d", "3d"]) {
      const P0 = L.mk({ mode, cam: 0 }), { L: lay, pr: pr0 } = L.posed(P0, name, 0), part = L.pname(lay, /^torso$/), B = L.ubox(part), cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2, j0 = L.jacAt(L.byPart(pr0, part), cx, cy), e0 = await L.expectAx(name, /^torso$/, 0, 0);
      for (const [cam, yaw] of [[0, 45], [0, 90], [45, 45], [-45, 45]]) { const P = L.mk({ mode, cam, yaw: { [name]: yaw } }), { pr } = L.posed(P, name, 0), j = L.jacAt(L.byPart(pr, part), cx, cy); out.push({ name, mode, cam, yaw, ax: j.ax / j0.ax, want: (await L.expectAx(name, /^torso$/, cam, yaw)) / e0 }); }
    }
    return out;
  }, { rigs: RIGS });
  for (const r of yawRows.filter((x) => x.mode === "3d")) ok(Math.abs(r.ax - r.want) < 0.06, `(3) ${r.name} 3D cards, layer yaw ${r.yaw} + camera yaw ${r.cam}: torso width ${r.ax.toFixed(2)} (exact 3D geometry: ${r.want.toFixed(2)}) = the character turned as a rigid 3D object, layer yaw and view orbit combine`);
  for (const r of yawRows.filter((x) => x.mode === "2d" && x.yaw === 90)) ok(r.ax > 0.9, `(3) ${r.name} Flat 2D (old look): layer yaw 90 does not turn the body (width ${r.ax.toFixed(2)})`);

  // ---------- (4) bone rotation in 3D cards: arm L1 about Y: real R, Y keys, then edge-on from the front, full from the side
  await p.evaluate((id) => window.__tooner.setState({ selection: id, selPart: null }), info);
  await ev((a, L) => { const P = window.__tooner.getState().project; for (const l of P.layers) if (l.name === "auc") window.__tooner.getState().updateLayer(l.id, (q) => { q.cards3d = true; }); });
  const armId = await ev((a, L) => { const l = window.__tooner.getState().project.layers.find((q) => q.name === "auc"); return L.boneId(l, "Arm L 1"); });
  await p.evaluate(([l, bn]) => window.__tooner.setState({ selection: l, selPart: "bone:" + bn, tool: "select" }), [info, armId]); await p.waitForTimeout(300);
  const box = await p.locator(".viewport canvas").first().boundingBox();
  const cx = box.x + 150, cy = box.y + 260;
  await p.mouse.move(cx, cy, { steps: 3 }); await p.keyboard.press("r"); await p.keyboard.press("y"); await p.mouse.move(cx + 110, cy, { steps: 5 }); await p.waitForTimeout(150);
  await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(250);
  const ry = await ev((a, L) => { const l = window.__tooner.getState().project.layers.find((q) => q.name === "auc"); const k = l.tracks["ry." + a][0]; return k ? k.v : 0; }, armId);
  ok(Math.abs(ry) > 20, `(4a) a real R, Y + mouse drag on Arm L 1 turned it about Y (${ry.toFixed(0)} deg) in 3D cards mode`);
  const armRows = await ev(async (a, L) => {
    const out = [];
    for (const mode of ["2d", "3d"]) {
      const P0 = L.mk({ mode, cam: 0, clear: true }), { L: lay, pr: pr0 } = L.posed(P0, "auc", 0), part = L.pname(lay, /^lower_arm_L$/), B = L.ubox(part), cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2, d0 = L.jacAt(L.byPart(pr0, part), cx, cy);
      for (const cam of [0, 90, -90]) for (const deg of [0, 45, 90]) {
        const P = L.mk({ mode, cam, clear: true, tr: { auc: { ["ry." + a.arm]: deg } } }), { pr } = L.posed(P, "auc", 0), j = L.jacAt(L.byPart(pr, part), cx, cy), want = (await L.expectArm("Arm L 1", /^lower_arm_L$/, cam, deg)) / (await L.expectArm("Arm L 1", /^lower_arm_L$/, 0, 0));
        out.push({ mode, cam, deg, det: j.det / d0.det, ax: j.ax / d0.ax, ay: j.ay / d0.ay, want });
      }
    }
    return out;
  }, { arm: armId });
  const A = (m, c, d) => armRows.find((r) => r.mode === m && r.cam === c && r.deg === d);
  ok(A("3d", 0, 90).det < 0.2 && Math.abs(A("3d", 0, 90).det - A("3d", 0, 90).want) < 0.04, `(4b) 3D cards: Arm L 1 rotated 90 about Y (its lower-arm card) viewed from the FRONT is edge-on (area ${A("3d", 0, 90).det.toFixed(3)} of rest; exact 3D geometry ${A("3d", 0, 90).want.toFixed(3)})`);
  ok(A("2d", 0, 90).det > 0.25, `(4b) (before) Flat 2D never goes edge-on (area ${A("2d", 0, 90).det.toFixed(2)}: the 14O 35 % floor)`);
  ok(Math.abs(A("3d", 0, 45).det - A("3d", 0, 45).want) < 0.06, `(4c) rotate Y 45 from the front: area ${A("3d", 0, 45).det.toFixed(2)} = exact 3D geometry ${A("3d", 0, 45).want.toFixed(2)}`);
  const sideBest = [90, -90].map((c) => A("3d", c, 90)).sort((x, y) => y.det - x.det)[0];
  ok(sideBest.det > 0.6 && Math.abs(sideBest.det - sideBest.want) < 0.15 * Math.max(1, sideBest.want), `(4d) the same arm seen from the SIDE (view orbit +-90) shows its card again (area ${sideBest.det.toFixed(2)} of rest, exact ${sideBest.want.toFixed(2)}): the view rotation shows it consistently`);
  // restore the arm (the real R, Y drag left a key on it)
  await ev((a, L) => { const st = window.__tooner; for (const l of st.getState().project.layers) if (l.name === "auc") st.getState().updateLayer(l.id, (q) => { delete q.tracks["ry." + a]; q.cards3d = undefined; }); }, armId);

  // ---------- (5) depth order
  const ord = await ev((a, L) => {
    const out = {};
    for (const name of a.rigs) {
      const lay = window.__tooner.getState().project.layers.find((q) => q.name === name), flat = L.posed(L.mk({ mode: "2d", cam: 0 }), name, 0).pr.parts.map((q) => q.part.id).join(","), cards = L.posed(L.mk({ mode: "3d", cam: 0 }), name, 0).pr.parts.map((q) => q.part.id).join(",");
      const idx = (cam, re) => { const P = L.mk({ mode: "3d", cam }), lay2 = P.layers.find((q) => q.name === name), pt = L.pname(lay2, re), pr = L.posed(P, name, 0).pr; return pr.parts.findIndex((q) => q.part.id === pt.id); };
      const r = {}; for (const cam of [60, -60]) r[cam] = { torso: idx(cam, /^torso$/), aL: idx(cam, /^lower_arm_L$/), aR: idx(cam, /^lower_arm_R$/) };
      out[name] = { same: flat === cards, r };
    }
    return out;
  }, { rigs: RIGS });
  for (const name of RIGS) {
    ok(ord[name].same, `(5a) ${name}: at the rest camera + yaw 0 the 3D-card part order is exactly the 2D order (existing look unchanged)`);
    const r60 = ord[name].r[60], rm = ord[name].r[-60];
    const farBehind = (r) => (r.aL < r.torso) !== (r.aR < r.torso);      // exactly one arm behind the torso: the far one
    ok(farBehind(r60) && farBehind(rm) && ((r60.aL < r60.torso) !== (rm.aL < rm.torso)), `(5b) ${name}: turned +-60 the far arm is behind the torso, the near arm in front, and it swaps with the turn direction (arm L index ${r60.aL}/${rm.aL}, torso ${r60.torso}/${rm.torso})`);
  }

  // ---------- (6) export uses the same cards
  const hq = await ev((a, L) => {
    const P = L.mk({ mode: "3d", cam: 35 }), c1 = L.canvas(960, 540), c2 = L.canvas(960, 540), c3 = L.canvas(960, 540);
    L.HQ.renderHQFrame(c1, P, 0, { width: 960, height: 540, fps: 30, transparent: false, aa: 1 });
    L.HQ.renderHQFrame(c2, P, 0, { width: 960, height: 540, fps: 30, transparent: false, aa: 2 });
    const x = c3.getContext("2d"); x.setTransform(960 / P.width, 0, 0, 540 / P.height, 0, 0); L.R.renderFrame(x, P, 0, { transparent: false });
    const g = (c) => c.getContext("2d").getImageData(0, 0, 960, 540).data; const d1 = g(c1), d2 = g(c2), d3 = g(c3); let same = 0, diff = 0, n = 0;
    for (let i = 0; i < d1.length; i += 4) { n++; if (d1[i] === d3[i] && d1[i + 1] === d3[i + 1] && d1[i + 2] === d3[i + 2]) same++; diff += Math.abs(d1[i] - d2[i]) + Math.abs(d1[i + 1] - d2[i + 1]) + Math.abs(d1[i + 2] - d2[i + 2]); }
    const flat = L.canvas(960, 540), P2 = L.mk({ mode: "2d", cam: 35 }); const fx = flat.getContext("2d"); fx.setTransform(960 / P2.width, 0, 0, 540 / P2.height, 0, 0); L.R.renderFrame(fx, P2, 0, { transparent: false });
    const fd = g(flat); let cd = 0; for (let i = 0; i < d1.length; i += 4) cd += Math.abs(d1[i] - fd[i]);
    return { same: same / n, aa: diff / n / 3, cardsVsFlat: cd / n };
  });
  ok(hq.same > 0.999, `(6) export path (renderHQFrame aa 1) draws the same cards as the viewport renderFrame (${(hq.same * 100).toFixed(2)} % identical pixels)`);
  ok(hq.aa < 12, `(6) AA 2x export of the cards is close to the 1x one (mean abs diff ${hq.aa.toFixed(2)} / 255) and ${hq.cardsVsFlat > 0.05 ? "differs from" : "equals"} the flat 2D render (${hq.cardsVsFlat.toFixed(2)})`);

  // ---------- (7) performance: ms per frame for P2-02 with its 3 rigs
  const perf = await ev((a, L) => {
    const time = (mode, cam, clip) => { const P = L.mk({ mode, cam, clip }), c = L.canvas(1920, 1080), x = c.getContext("2d"); const N = 14, T = []; L.R.renderFrame(x, P, 0.3, { transparent: false }); const t0 = performance.now(); for (let i = 0; i < N; i++) { x.setTransform(1, 0, 0, 1, 0, 0); L.R.renderFrame(x, P, 0.3 + i * 0.033, { transparent: false }); } return (performance.now() - t0) / N; };
    return { flat0: time("2d", 0, "Walk"), cards0: time("3d", 0, "Walk"), flat45: time("2d", 45, "Walk"), cards45: time("3d", 45, "Walk") };
  });
  console.log("PERF ms/frame (3 rigs, Walk, headless no GPU):", JSON.stringify(Object.fromEntries(Object.entries(perf).map(([k, v]) => [k, +v.toFixed(1)]))));
  ok(perf.cards0 < perf.flat0 * 2.5 + 15 && perf.cards45 < perf.flat45 * 2.5 + 25, `(7) 3D cards cost ${perf.cards0.toFixed(1)} ms/frame at yaw 0 and ${perf.cards45.toFixed(1)} ms at camera 45 (flat 2D ${perf.flat0.toFixed(1)} / ${perf.flat45.toFixed(1)})`);

  // ---------- real viewport: Alt+drag orbit with the real mouse in 3D cards mode, and the joints are still connected
  await ev((a, L) => { const st = window.__tooner; for (const l of st.getState().project.layers) if (l.kind === "rig") st.getState().updateLayer(l.id, (q) => { q.cards3d = true; q.tracks && delete q.tracks["ry." + a]; }); }, armId);
  await p.evaluate(() => { const st = window.__tooner, l = st.getState().project.layers.find((q) => q.name === "auc"); st.setState({ selection: l.id, selPart: null }); }); await p.waitForTimeout(400);
  const vb = await p.locator(".viewport canvas").first().boundingBox();
  if (SHOTS) await p.screenshot({ path: SHOTS + "/viewport-0-3dcards-rest.png", clip: vb });
  const vcx = vb.x + vb.width / 2, vcy = vb.y + vb.height / 2;
  await p.keyboard.down("Alt"); await p.mouse.move(vcx + 200, vcy + 150); await p.mouse.down(); await p.mouse.move(vcx - 120, vcy + 150, { steps: 14 }); await p.mouse.up(); await p.keyboard.up("Alt"); await p.waitForTimeout(500);
  const camYaw = await p.evaluate(() => window.__tooner.getState().project.camera.base.yaw);
  ok(Math.abs(camYaw) > 10, `(2) a real Alt+drag orbited the viewport camera (yaw ${camYaw.toFixed(1)})`);
  if (SHOTS) await p.screenshot({ path: SHOTS + "/viewport-1-after-alt-orbit.png", clip: vb });
  const alt = await ev((a, L) => { const P = JSON.parse(JSON.stringify(window.__tooner.getState().project)), P0 = JSON.parse(JSON.stringify(P)); P0.camera.base.yaw = 0; P0.camera.keys = {}; const out = []; for (const name of a.rigs) { const { L: lay, pr } = L.posed(P, name, 0), pr0 = L.posed(P0, name, 0).pr; let w = 0; for (const bn of lay.skeleton.bones) if (bn.parent) { const h = pr.J["h:" + bn.id], tp = pr.J["t:" + bn.parent], h0 = pr0.J["h:" + bn.id], t0 = pr0.J["t:" + bn.parent]; if (h && tp && Math.hypot(h0.x - t0.x, h0.y - t0.y) < 1) w = Math.max(w, Math.hypot(h.x - tp.x, h.y - tp.y)); } out.push({ name, w, cards: lay.cards3d }); } return out; }, { rigs: RIGS });
  for (const r of alt) ok(r.cards && r.w < 2, `(2) ${r.name}: after the real Alt+drag orbit (camera yaw ${camYaw.toFixed(0)}) the worst child-to-parent joint distance is ${r.w.toFixed(2)} px`);

  // ---------- screenshots / sheets
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    const sheets = await ev((a, L) => {
      const out = {};
      const crop = (P, name, t, box) => { const c = L.shot(P, name, t, true), o = L.canvas(box[2], box[3]); o.getContext("2d").drawImage(c, box[0], box[1], box[2], box[3], 0, 0, box[2], box[3]); return o; };
      const boxOf = (name) => { const P = L.mk({ mode: "3d", cam: 0 }), c = L.shot(P, name, 0, false), d = c.getContext("2d").getImageData(0, 0, 1920, 1080).data; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; for (let y = 0; y < 1080; y += 2) for (let x = 0; x < 1920; x += 2) if (d[(y * 1920 + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } const w = Math.max(x1 - x0, y1 - y0) * 1.25 | 0; const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; return [Math.max(0, cx - w / 2 | 0), Math.max(0, cy - w / 2 | 0), w, w]; };
      const label = (c, s) => { const x = c.getContext("2d"); x.fillStyle = "#000"; x.font = "bold 22px sans-serif"; x.fillText(s, 8, 26); return c; };
      for (const name of a.rigs) {
        const box = boxOf(name), cols = [-90, -45, 0, 45, 90], S = 300, sheet = L.canvas(S * cols.length, S * 2), sx = sheet.getContext("2d"); sx.fillStyle = "#fff"; sx.fillRect(0, 0, sheet.width, sheet.height);
        cols.forEach((cam, i) => { for (const [r, mode] of [[0, "2d"], [1, "3d"]]) { const c = crop(L.mk({ mode, cam }), name, 0, box); sx.drawImage(c, 0, 0, c.width, c.height, i * S, r * S, S, S); sx.fillStyle = "#c00"; sx.font = "bold 20px sans-serif"; sx.fillText((mode === "2d" ? "BEFORE 2D" : "AFTER 3D cards") + "  orbit " + cam, i * S + 6, r * S + 22); } });
        out["sheet-orbit-" + name] = sheet.toDataURL();
      }
      // arm Rotate Y 0 / 45 / 90 from the front and from the side (auc)
      const lay = window.__tooner.getState().project.layers.find((q) => q.name === "auc"), arm = L.boneId(lay, "Arm L 1"), box = boxOf("auc"), S = 360, sheet = L.canvas(S * 3, S * 2), sx = sheet.getContext("2d"); sx.fillStyle = "#fff"; sx.fillRect(0, 0, sheet.width, sheet.height);
      [0, 45, 90].forEach((deg, i) => [[0, 0], [1, 90]].forEach(([r, cam]) => { const c = crop(L.mk({ mode: "3d", cam, tr: { auc: { ["ry." + arm]: deg } } }), "auc", 0, box); sx.drawImage(c, 0, 0, c.width, c.height, i * S, r * S, S, S); sx.fillStyle = "#c00"; sx.font = "bold 20px sans-serif"; sx.fillText("Arm L 1 Rotate Y " + deg + (r ? "  SIDE view" : "  FRONT view"), i * S + 6, r * S + 22); }));
      out["sheet-arm-rotY"] = sheet.toDataURL();
      // layer yaw sheet
      const S2 = 300, sh2 = L.canvas(S2 * 4, S2 * 2), s2 = sh2.getContext("2d"); s2.fillStyle = "#fff"; s2.fillRect(0, 0, sh2.width, sh2.height);
      [0, 30, 60, 90].forEach((yaw, i) => ["2d", "3d"].forEach((mode, r) => { const c = crop(L.mk({ mode, cam: 0, yaw: { auc: yaw } }), "auc", 0, box); s2.drawImage(c, 0, 0, c.width, c.height, i * S2, r * S2, S2, S2); s2.fillStyle = "#c00"; s2.font = "bold 20px sans-serif"; s2.fillText((mode === "2d" ? "BEFORE 2D" : "AFTER 3D") + " layer yaw " + yaw, i * S2 + 6, r * S2 + 22); }));
      out["sheet-layer-yaw"] = sh2.toDataURL();
      // walk + orbit 45 (cards)
      const sh3 = L.canvas(300 * 3, 300), s3 = sh3.getContext("2d"); s3.fillStyle = "#fff"; s3.fillRect(0, 0, sh3.width, 300);
      [-45, 0, 45].forEach((cam, i) => { const c = crop(L.mk({ mode: "3d", cam, clip: "Walk" }), "auc", 0.4, box); s3.drawImage(c, 0, 0, c.width, c.height, i * 300, 0, 300, 300); });
      out["sheet-walk-orbit"] = sh3.toDataURL();
      return out;
    }, { rigs: RIGS });
    for (const [k, v] of Object.entries(sheets)) fs.writeFileSync(`${SHOTS}/${k}.png`, Buffer.from(v.split(",")[1], "base64"));
  }
  await zero.check(p, ok);
  await done(b);
})();
