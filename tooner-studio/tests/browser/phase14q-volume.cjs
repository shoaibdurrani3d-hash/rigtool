// 14Q (option B): "3D volume". Parts of a flat-art skeleton character are real 3D slabs (front + back surface + side walls), bent in 3D along their bone chains, in one z-buffer
// (engine/volume3d.ts + render.ts cardsPosed / drawRigVolume). Real owner file P2-02 (rigs auc, thaA, kid1). Real mouse / keyboard / select events for the UI, engine measurements + pixel
// measurements of renderFrame in the page for the geometry. SHOTS=docs/shots14q writes the screenshots + sheets. PORT=5198 runs it against another dev server (the 14P code, to see it FAIL).
// Run: cd tooner-studio && (npx vite --port 5199 &) ; NODE_PATH=/opt/node-tools/node_modules node tests/browser/phase14q-volume.cjs
const { ok, open, mods, done } = require("./h.cjs");
const { loadReal, P2_02 } = require("./real.cjs");
const zero = require("./zero14o.cjs");
const fs = require("fs"), SHOTS = process.env.SHOTS || "";
const RIGS = ["auc", "thaA", "kid1"];
const LIB = `async () => {
  const R = await import("/src/engine/render.ts"), CM = await import("/src/engine/camera.ts"), HQ = await import("/src/engine/renderHQ.ts"), C3 = await import("/src/engine/cards3d.ts");
  const SRm = await import("/src/core/sr.ts"), SR = SRm.SR || SRm.default, PRJ = await import("/src/engine/project.ts");
  const st = window.__tooner;
  const mk = (o) => {                      // o: { mode: "2d"|"3d"|"vol", cam: yaw, yaw: {rig: deg}, tr: {rig: {key: v}}, clip, clear, hide: {rig: [part re]}, only: {rig: [part re]}, thick: {rig: {part: n}} }
    const P = JSON.parse(JSON.stringify(st.getState().project)); P.camera.keys = {}; P.camera.base.yaw = o.cam || 0;
    for (const L of P.layers) if (L.kind === "rig") {
      L.cards3d = o.mode === "3d" || o.mode === "vol" ? true : undefined; L.volume3d = o.mode === "vol" ? true : undefined;
      if (o.clear) for (const k of Object.keys(L.tracks)) if (/^(rot|len|mx|my|mz|rx|ry)\\./.test(k)) delete L.tracks[k];
      if (o.yaw && o.yaw[L.name] !== undefined) L.yaw = [{ t: 0, v: o.yaw[L.name], ease: "linear" }];
      if (o.tr && o.tr[L.name]) for (const [k, v] of Object.entries(o.tr[L.name])) L.tracks[k] = [{ t: 0, v, ease: "linear" }];
      if (o.hide && o.hide[L.name]) for (const q of L.parts) if (o.hide[L.name].some((re) => new RegExp(re).test(q.name))) q.visible = false;
      if (o.only && o.only[L.name]) for (const q of L.parts) if (!o.only[L.name].some((re) => new RegExp(re).test(q.name))) q.visible = false;
      if (o.thick && o.thick[L.name]) for (const q of L.parts) if (o.thick[L.name][q.name] !== undefined) q.thick = o.thick[L.name][q.name];
      if (o.clip) { const a = Object.values(SR.ANIMS).find((q) => q.n === o.clip); L.skeleton.library = true; L.skeleton.clipOwns = true; L.clips = [PRJ.makeClip("anim", a.id, 0)]; }
    }
    return P;
  };
  const camOf = (P, t) => CM.makeProjector(CM.cameraStateAt(P.camera, t), P.width, P.height);
  const boneId = (L, n) => L.skeleton.bones.find((q) => q.name === n).id;
  const pname = (lay, re) => lay.parts.find((q) => re.test(q.name));
  const posed = (P, name, t) => { const L = P.layers.find((l) => l.name === name); return { L, pr: R.rigPosed(L, P, t, camOf(P, t), false) }; };
  const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  // the character alone (+ its face) on white / transparent
  const shot = (P, name, t, bg, noFace) => { const Q = JSON.parse(JSON.stringify(P)); Q.layers = Q.layers.filter((l) => l.name === name || (!noFace && l.name === name + " face")); const c = canvas(1920, 1080), x = c.getContext("2d", { willReadFrequently: true }); if (bg) { x.fillStyle = "#fff"; x.fillRect(0, 0, 1920, 1080); } R.renderFrame(x, Q, t, { transparent: !bg, noLights: true }); return c; };
  const area = (c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1; for (let y = 0; y < c.height; y += 1) for (let x = 0; x < c.width; x += 1) if (d[(y * c.width + x) * 4 + 3] > 40) { n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { n, w: x1 - x0 + 1, h: y1 - y0 + 1, x0, y0, x1, y1 }; };
  const px = (c, x, y, r) => { const d = c.getContext("2d").getImageData(Math.round(x) - r, Math.round(y) - r, 2 * r + 1, 2 * r + 1).data; let s = [0, 0, 0, 0], n = 0; for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; s[3] += d[i + 3]; n++; } return s.map((v) => v / n); };
  window.__L = { R, CM, HQ, C3, SR, PRJ, mk, camOf, boneId, pname, posed, canvas, shot, area, px };
  return true;
}`;
(async () => {
  const { b, p } = await open(2200, 1000);
  await loadReal(p, P2_02, 0); await p.waitForTimeout(2500);
  await mods(p, eval(LIB));
  const ev = (src, arg) => p.evaluate(([s, a]) => (0, eval)("(" + s + ")")(a, window.__L), [src.toString(), arg]);

  // ---------- (1) the render mode in the Rig panel: real select events + real typing
  const old = await ev(() => window.__tooner.getState().project.layers.filter((l) => l.kind === "rig").map((l) => !!l.volume3d));
  ok(old.every((x) => !x), "(1) the real P2-02 file loads without volume3d = old projects unchanged (Flat 2D)");
  const info = await ev(() => { const l = window.__tooner.getState().project.layers.find((q) => q.name === "auc"); window.__tooner.setState({ selection: l.id, selPart: null, tool: "select" }); return l.id; });
  await p.waitForTimeout(400);
  const sw = p.locator(".cards3d-sw select").first();
  const opts = (await sw.count()) ? await sw.locator("option").allTextContents() : [];
  ok(opts.includes("3D volume"), "(1) the Rig panel 'Render' dropdown offers Flat 2D / 3D cards / 3D volume (" + opts.join(" | ") + ")");
  if (opts.includes("3D volume")) {
    await sw.selectOption("vol"); await p.waitForTimeout(300);
    const m1 = await ev(() => window.__tooner.getState().project.layers.filter((l) => l.kind === "rig").map((l) => l.name + ":" + !!l.cards3d + ":" + !!l.volume3d));
    ok(m1.includes("auc:true:true") && m1.includes("thaA:false:false"), "(1) choosing '3D volume' sets only auc (" + m1.join(" ") + ")");
    const saved = await ev(() => { const s = JSON.parse(JSON.stringify(window.__tooner.getState().project)); return s.layers.find((q) => q.name === "auc").volume3d === true && s.layers.find((q) => q.name === "thaA").volume3d === undefined; });
    ok(saved, "(1) the mode is saved in the project (volume3d: true on auc; absent on the others)");
    await p.locator(".cards3d-sw button", { hasText: "All characters" }).click(); await p.waitForTimeout(300);
    ok(await ev(() => window.__tooner.getState().project.layers.filter((l) => l.kind === "rig").every((l) => l.cards3d === true && l.volume3d === true)), "(1) 'All characters' sets every skeleton character to 3D volume");
    await sw.selectOption("3d"); await p.waitForTimeout(200);
    ok(await ev(() => { const l = window.__tooner.getState().project.layers.find((q) => q.name === "auc"); return l.cards3d === true && !l.volume3d; }), "(1) '3D cards' (14P) still works: cards on, volume off");
    await sw.selectOption("vol"); await p.waitForTimeout(200);
    // the per-part thickness: real click on the part row, real typing
    const row = p.locator(".rig-part").filter({ has: p.locator(".nm", { hasText: /^torso$/ }) }).first();
    await row.locator(".nm").click(); await p.waitForTimeout(200);
    const inp = row.locator(".thick-in");
    ok((await inp.count()) === 1, "(1) every part row has a Thickness field in 3D volume mode");
    if (await inp.count()) {
      await inp.click(); await p.keyboard.type("77"); await p.waitForTimeout(250);
      const th = await ev(() => window.__tooner.getState().project.layers.find((q) => q.name === "auc").parts.find((q) => q.name === "torso").thick);
      ok(th === 77, "(1) typing 77 into the torso's Thickness sets part.thick = " + th);
      await inp.fill(""); await p.waitForTimeout(150);
      ok((await ev(() => window.__tooner.getState().project.layers.find((q) => q.name === "auc").parts.find((q) => q.name === "torso").thick)) === undefined, "(1) clearing the field goes back to the automatic thickness");
    }
    await sw.selectOption("2d"); await p.locator(".cards3d-sw button", { hasText: "All characters" }).click(); await p.waitForTimeout(250);
    ok(await ev(() => window.__tooner.getState().project.layers.filter((l) => l.kind === "rig").every((l) => !l.cards3d && !l.volume3d)), "(1) back to Flat 2D for all");
  }

  // ---------- (2) seen from the side a part has volume (cards = a sliver)
  const side = await ev((a, L) => {
    const out = [];
    for (const name of a.rigs) for (const cam of [-90, -75, 75, 90]) {
      const c3 = L.area(L.shot(L.mk({ mode: "3d", cam }), name, 0, false)), cv = L.area(L.shot(L.mk({ mode: "vol", cam }), name, 0, false)), c0 = L.area(L.shot(L.mk({ mode: "3d", cam: 0 }), name, 0, false));
      out.push({ name, cam, cards: c3.n, vol: cv.n, front: c0.n, w3: c3.w, wv: cv.w });
    }
    return out;
  }, { rigs: RIGS });
  for (const r of side.filter((q) => Math.abs(q.cam) === 90)) ok(r.vol > 3 * Math.max(r.cards, 1) && r.wv >= 3 * Math.max(1, r.w3) && r.wv >= 12, `(2) ${r.name} orbit ${r.cam}: 3D volume covers ${r.vol} px (${(100 * r.vol / r.front).toFixed(0)} % of its front view) and ${r.wv} px wide; 3D cards ${r.cards} px, ${r.w3} px wide (a sliver)`);
  for (const r of side.filter((q) => Math.abs(q.cam) === 75)) ok(r.vol > r.cards && r.wv > r.w3, `(2) ${r.name} orbit ${r.cam}: 3D volume is already deeper than 3D cards (${r.vol} vs ${r.cards} px, ${r.wv} vs ${r.w3} px wide)`);
  // the front view is the same picture (front surfaces coplanar, listed order breaks the ties)
  const frontSame = await ev((a, L) => {
    const out = [];
    for (const name of a.rigs) { const A = L.shot(L.mk({ mode: "3d", cam: 0 }), name, 0, true), B = L.shot(L.mk({ mode: "vol", cam: 0 }), name, 0, true), d1 = A.getContext("2d").getImageData(0, 0, 1920, 1080).data, d2 = B.getContext("2d").getImageData(0, 0, 1920, 1080).data; let n = 0, big = 0; for (let i = 0; i < d1.length; i += 4) { const e = Math.abs(d1[i] - d2[i]) + Math.abs(d1[i + 1] - d2[i + 1]) + Math.abs(d1[i + 2] - d2[i + 2]); if (e > 90) big++; if (d1[i + 3] > 40) n++; } out.push({ name, frac: big / Math.max(1, n) }); }
    return out;
  }, { rigs: RIGS });
  for (const r of frontSame) ok(r.frac < 0.04, `(2) ${r.name}: from the front 3D volume looks like 3D cards (${(r.frac * 100).toFixed(2)} % of the character's pixels differ clearly)`);
  // the thickness setting is real: a deeper torso is wider from the side, a thin one narrower
  const thick = await ev((a, L) => {
    const f = (v) => L.area(L.shot(L.mk({ mode: "vol", cam: 90, only: { auc: ["^torso$"] }, thick: { auc: { torso: v } } }), "auc", 0, false)).w;
    return { t10: f(10), t40: f(40), t80: f(80) };
  });
  ok(thick.t80 > thick.t40 * 1.5 && thick.t40 > thick.t10 * 1.5, `(2) per-part thickness: the torso seen from the side is ${thick.t10} px wide at 10, ${thick.t40} at 40, ${thick.t80} at 80`);

  // ---------- (3) bend parts are skinned in 3D along the chain (knee turned about Y): the surface stays ONE smooth piece
  const bend = await ev((a, L) => {
    const out = [];
    for (const name of ["auc", "thaA"]) for (const deg of [30, 70]) for (const mode of ["3d", "vol"]) {
      const P0 = L.mk({ mode, cam: 0 }), lay0 = P0.layers.find((l) => l.name === name), knee = L.boneId(lay0, "Leg R 2"), hip = lay0.skeleton.bones.find((q) => q.name === "Leg R 1");
      const P = L.mk({ mode, cam: 25, tr: { [name]: { ["ry." + knee]: deg } } }), { L: lay, pr } = L.posed(P, name, 0), pp = pr.parts.find((q) => q.part.name === "leg_R"), kb = lay.skeleton.bones.find((q) => q.id === knee);
      const f = mode === "vol" && pp.card.V ? (x, y) => { const r = pp.card.V(x, y, 0); return r ? [r[0], r[1]] : null; } : (x, y) => { const r = pp.card.P3(x, y); return r ? [r[0], r[1]] : null; };
      // walk across the knee along a line parallel to the leg at +-w from the axis: consecutive points 1 art unit apart (rest space) must stay close on screen
      const hx = hip.head[0], hy = hip.head[1], kx = kb.head[0], ky = kb.head[1], L0 = Math.hypot(kx - hx, ky - hy), ux = (kx - hx) / L0, uy = (ky - hy) / L0, nx = -uy, ny = ux;
      let worst = 0, ref = 0;
      for (const w of [-14, 14]) { let prev = null; for (let s = -40; s <= 40; s += 1) { const q = f(kx + ux * s + nx * w, ky + uy * s + ny * w); if (q && prev) { const d = Math.hypot(q[0] - prev[0], q[1] - prev[1]); worst = Math.max(worst, d); } prev = q; } }
      const q0 = f(kx, ky), q1 = f(kx + ux, ky + uy); ref = q0 && q1 ? Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) : 1;
      out.push({ name, deg, mode, worst, ref });
    }
    return out;
  });
  for (const name of ["auc", "thaA"]) for (const deg of [30, 70]) {
    const c = bend.find((r) => r.name === name && r.deg === deg && r.mode === "3d"), v = bend.find((r) => r.name === name && r.deg === deg && r.mode === "vol");
    ok(v.worst < 3 * v.ref + 1.5, `(3) ${name} knee turned ${deg} deg about Y: 3D volume surface across the knee is continuous (largest step between points 1 art unit apart ${v.worst.toFixed(2)} px, a normal step is ${v.ref.toFixed(2)})`);
    if (deg === 70) ok(c.worst > 2 * v.worst, `(3) ... while 3D cards tear there (largest step ${c.worst.toFixed(2)} px vs ${v.worst.toFixed(2)} for the volume)`);
  }
  // the bend also works in depth: seen from the SIDE the shin goes toward / away from the camera and the silhouette stays one piece
  const blobs = await ev((a, L) => {
    const out = [];
    for (const cam of [0, 90, -90]) for (const deg of [0, 45, 90]) {
      const P0 = L.mk({ mode: "vol", cam }), knee = L.boneId(P0.layers.find((l) => l.name === "auc"), "Leg R 2");
      const P = L.mk({ mode: "vol", cam, tr: { auc: { ["ry." + knee]: deg } }, only: { auc: ["^leg_R$"] } }), c = L.shot(P, "auc", 0, false, true), W = 1920, H = 1080, d = c.getContext("2d").getImageData(0, 0, W, H).data, S = 3, w = W / S, h = H / S;
      const m = new Uint8Array(w * h); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 40) m[((y / S) | 0) * w + ((x / S) | 0)] = 1;
      const m2 = new Uint8Array(w * h); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (m[y * w + x] || m[y * w + x - 1] || m[y * w + x + 1] || m[(y - 1) * w + x] || m[(y + 1) * w + x]) m2[y * w + x] = 1;
      const lab = new Int32Array(w * h); let n = 0, best = 0, tot = 0;
      for (let i = 0; i < w * h; i++) if (m2[i] && !lab[i]) { n++; let sz = 0; const st = [i]; lab[i] = n; while (st.length) { const k = st.pop(); sz++; for (const q of [k - 1, k + 1, k - w, k + w]) if (q >= 0 && q < w * h && m2[q] && !lab[q]) { lab[q] = n; st.push(q); } } best = Math.max(best, sz); tot += sz; }
      out.push({ cam, deg, frac: best / Math.max(1, tot), n, ar: L.area(c) });
    }
    return out;
  });
  for (const r of blobs) ok(r.frac >= 0.97 && r.ar.n > 200, `(3) leg alone, knee turned ${r.deg} about Y, view orbit ${r.cam}: one connected piece (${(r.frac * 100).toFixed(1)} %, ${r.n} pieces, ${r.ar.n} px)`);
  // knee bent about X (the real knee bend, in DEPTH): seen from the side the shin swings out horizontally, from the front it shortens; the surface stays smooth
  const kx = await ev((a, L) => {
    const out = [];
    for (const mode of ["3d", "vol"]) for (const deg of [0, 60]) for (const cam of [0, 90]) {
      const P0 = L.mk({ mode, cam }), knee = L.boneId(P0.layers.find((l) => l.name === "auc"), "Leg R 2");
      const P = L.mk({ mode, cam, tr: { auc: { ["rx." + knee]: deg } }, only: { auc: ["^leg_R$"] } }), c = L.shot(P, "auc", 0, false, true), { L: lay, pr } = L.posed(P, "auc", 0), pp = pr.parts.find((q) => q.part.name === "leg_R"), kb = lay.skeleton.bones.find((q) => q.id === knee), hip = lay.skeleton.bones.find((q) => q.name === "Leg R 1");
      const f = mode === "vol" && pp.card.V ? (x, y) => { const r = pp.card.V(x, y, 0); return r ? [r[0], r[1]] : null; } : (x, y) => { const r = pp.card.P3(x, y); return r ? [r[0], r[1]] : null; };
      const hx = hip.head[0], hy = hip.head[1], kx0 = kb.head[0], ky0 = kb.head[1], L0 = Math.hypot(kx0 - hx, ky0 - hy), ux = (kx0 - hx) / L0, uy = (ky0 - hy) / L0, nx = -uy, ny = ux;
      let worst = 0; for (const w of [-14, 14]) { let prev = null; for (let s2 = -40; s2 <= 40; s2 += 1) { const q = f(kx0 + ux * s2 + nx * w, ky0 + uy * s2 + ny * w); if (q && prev) worst = Math.max(worst, Math.hypot(q[0] - prev[0], q[1] - prev[1])); prev = q; } }
      out.push({ mode, deg, cam, w: L.area(c).w, h: L.area(c).h, worst });
    }
    return out;
  });
  const K = (m, d, c) => kx.find((r) => r.mode === m && r.deg === d && r.cam === c);
  ok(K("vol", 60, 90).w > 2 * K("vol", 0, 90).w, `(3) knee bent 60 about X, seen from the SIDE: the leg (volume) is ${K("vol", 60, 90).w} px wide (straight leg ${K("vol", 0, 90).w} px): the bend works in depth`);
  ok(K("vol", 60, 0).h < K("vol", 0, 0).h * 0.97, `(3) ... and from the FRONT the shin foreshortens (leg height ${K("vol", 0, 0).h} -> ${K("vol", 60, 0).h} px)`);
  ok(K("vol", 60, 90).worst < 2.5, `(3) ... the skin across the knee stays smooth (largest step ${K("vol", 60, 90).worst.toFixed(2)} px per art unit; 3D cards ${K("3d", 60, 90).worst.toFixed(2)})`);

  // ---------- (4) real per-pixel depth: an arm swung across the chest passes IN FRONT of or BEHIND the torso, by its real depth (not by a part-level rule)
  const dep = await ev((a, L) => {
    const out = [];
    for (const name of ["auc", "thaA", "kid1"]) {
      const P0 = L.mk({ mode: "vol", cam: 0 }), lay0 = P0.layers.find((l) => l.name === name), a1 = L.boneId(lay0, "Arm L 1"), sh = L.boneId(lay0, "Shoulder L");
      for (const mode of ["3d", "vol"]) for (const rz of [90, 60, 120, 75, 105]) {
        const res = {};
        for (const ry of [15, -15]) {
          const tr = { [name]: { ["rot." + a1]: rz, ["ry." + a1]: ry } };
          const all = L.shot(L.mk({ mode, cam: 0, tr }), name, 0, false, true), tor = L.shot(L.mk({ mode, cam: 0, tr, only: { [name]: ["^torso$", "^hips$", "^foot_", "^leg_"] } }), name, 0, false, true), arm = L.shot(L.mk({ mode, cam: 0, tr, only: { [name]: ["_arm_L$", "^hand_L$", "^foot_"] } }), name, 0, false, true);   // (the feet stay: hiding them would move the character, the ground comes from the lowest part)
          const { L: lay, pr } = L.posed(L.mk({ mode, cam: 0, tr }), name, 0), A = pr.J["h:" + L.boneId(lay, "Arm L 2")], B = pr.J["t:" + L.boneId(lay, "Arm L 2")];
          if (!A || !B) { res[ry] = null; continue; }
          res[ry] = null;
          for (const u of [0.5, 0.3, 0.7, 0.2, 0.85]) {      // along the forearm: the first point where the arm-only and torso-only pictures are both solid and clearly different
            const mx = A.x + (B.x - A.x) * u, my = A.y + (B.y - A.y) * u;
            const pa = L.px(all, mx, my, 1), pt = L.px(tor, mx, my, 1), ph = L.px(arm, mx, my, 1), dist = (u2, v) => Math.hypot(u2[0] - v[0], u2[1] - v[1], u2[2] - v[2]);
            const da = dist(pa, ph), dt = dist(pa, pt), sep = dist(pt, ph), v = pt[3] > 250 && ph[3] > 250 && sep > 15 && Math.min(da, dt) < 0.35 * sep;
            if (v) { res[ry] = { valid: true, cls: da < dt ? "arm" : "torso", sep, u }; break; }
          }
        }
        out.push({ name, mode, rz, res });
      }
    }
    return out;
  });
  for (const name of ["auc", "thaA", "kid1"]) {
    const rows = dep.filter((r) => r.name === name && r.mode === "vol" && r.res[15] && r.res[-15] && r.res[15].valid && r.res[-15].valid);
    const good = rows.filter((r) => r.res[15].cls !== r.res[-15].cls);
    const cardsSame = dep.filter((r) => r.name === name && r.mode === "3d" && r.res[15] && r.res[-15] && r.res[15].valid && r.res[-15].valid).every((r) => r.res[15].cls === r.res[-15].cls);
    ok(rows.length > 0 && good.length === rows.length, `(4) ${name}: forearm over the torso, upper arm turned +15 / -15 about Y: 3D volume puts it in front for one sign and behind the torso for the other (${rows.length} valid poses, ${good.length} with different front / behind) ${rows.map((r) => r.rz + ":" + r.res[15].cls + "/" + r.res[-15].cls).join(" ")}`);
    const cr = dep.filter((r) => r.name === name && r.mode === "3d").map((r) => r.rz + ":" + (r.res[15] ? r.res[15].valid + r.res[15].cls : "-") + "/" + (r.res[-15] ? r.res[-15].valid + r.res[-15].cls : "-")).join(" ");
    ok(cardsSame, `(4) [cards ${cr}] ... 3D cards (part order) show the same thing for + and - (no real depth: at +-15 the depth gap is below the 14P reorder threshold)`);
  }

  // ---------- (5) the face kit stays on the head and turns with it
  const face = await ev((a, L) => {
    const out = [];
    for (const name of a.rigs) for (const cam of [-60, -30, 0, 30, 60]) {
      const P = L.mk({ mode: "vol", cam }), withF = L.shot(P, name, 0, true), noF = L.shot(P, name, 0, true, true), d1 = withF.getContext("2d").getImageData(0, 0, 1920, 1080).data, d2 = noF.getContext("2d").getImageData(0, 0, 1920, 1080).data;
      let sx = 0, sy = 0, n = 0, x0 = 1e9, x1 = -1; for (let y = 0; y < 1080; y++) for (let x = 0; x < 1920; x++) { const i = (y * 1920 + x) * 4; if (Math.abs(d1[i] - d2[i]) + Math.abs(d1[i + 1] - d2[i + 1]) + Math.abs(d1[i + 2] - d2[i + 2]) > 60) { sx += x; sy += y; n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); } }
      const { L: lay, pr } = L.posed(P, name, 0), hp = L.R.rigHeadPart(lay), pp = pr.parts.find((q) => q.part === hp), B = hp.items.map((it) => L.C3.itemBox(it)).filter((q) => q).reduce((a, q) => ({ x0: Math.min(a.x0, q.x0), y0: Math.min(a.y0, q.y0), x1: Math.max(a.x1, q.x1), y1: Math.max(a.y1, q.y1) }), { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 });
      const q = [[B.x0, B.y0], [B.x1, B.y0], [B.x1, B.y1], [B.x0, B.y1]].map(([x, y]) => pp.map(x, y)), bx0 = Math.min(...q.map((v) => v[0])), bx1 = Math.max(...q.map((v) => v[0])), by0 = Math.min(...q.map((v) => v[1])), by1 = Math.max(...q.map((v) => v[1]));
      out.push({ name, cam, n, cx: n ? sx / n : 0, cy: n ? sy / n : 0, w: x1 - x0, bx0, bx1, by0, by1, hw: bx1 - bx0 });
    }
    return out;
  }, { rigs: RIGS });
  for (const r of face) ok(r.n > 150 && r.cx >= r.bx0 && r.cx <= r.bx1 && r.cy >= r.by0 && r.cy <= r.by1, `(5) ${r.name} orbit ${r.cam}: the face kit (${r.n} px) is on the head slab (centre ${r.cx.toFixed(0)},${r.cy.toFixed(0)} inside the head box x ${r.bx0.toFixed(0)}..${r.bx1.toFixed(0)})`);
  for (const name of RIGS) { const f0 = face.find((r) => r.name === name && r.cam === 0), f60 = face.find((r) => r.name === name && r.cam === 60); ok(f60.w < f0.w * 0.8, `(5) ${name}: the face turns with the head (face width ${f0.w} px at 0 -> ${f60.w} px at orbit 60)`); }
  // an arm in front of the face hides it (the decal is depth tested)
  const occl = await ev((a, L) => {
    const P0 = L.mk({ mode: "vol", cam: 0 }), lay0 = P0.layers.find((l) => l.name === "auc"), a1 = L.boneId(lay0, "Arm L 1");
    const pose = { auc: { ["rot." + a1]: 150, ["ry." + a1]: 0, ["mz." + a1]: 400 } };
    const withF = L.shot(L.mk({ mode: "vol", cam: 0, tr: pose }), "auc", 0, true), noF = L.shot(L.mk({ mode: "vol", cam: 0, tr: pose }), "auc", 0, true, true), plain = L.shot(L.mk({ mode: "vol", cam: 0 }), "auc", 0, true), plainNo = L.shot(L.mk({ mode: "vol", cam: 0 }), "auc", 0, true, true);
    const diff = (A, B) => { const d1 = A.getContext("2d").getImageData(0, 0, 1920, 1080).data, d2 = B.getContext("2d").getImageData(0, 0, 1920, 1080).data; let n = 0; for (let i = 0; i < d1.length; i += 4) if (Math.abs(d1[i] - d2[i]) + Math.abs(d1[i + 1] - d2[i + 1]) + Math.abs(d1[i + 2] - d2[i + 2]) > 60) n++; return n; };
    return { face: diff(plain, plainNo), faceArm: diff(withF, noF) };
  });
  ok(occl.faceArm < occl.face * 0.9, `(5) an arm moved in front of the head (mz) covers part of the face: face pixels ${occl.face} -> ${occl.faceArm}`);

  // ---------- (6) export = viewport
  const hq = await ev((a, L) => {
    const P = L.mk({ mode: "vol", cam: 35 }), c1 = L.canvas(960, 540), c2 = L.canvas(960, 540), c3 = L.canvas(960, 540);
    L.HQ.renderHQFrame(c1, P, 0, { width: 960, height: 540, fps: 30, transparent: false, aa: 1 });
    L.HQ.renderHQFrame(c2, P, 0, { width: 960, height: 540, fps: 30, transparent: false, aa: 2 });
    const x = c3.getContext("2d"); x.setTransform(960 / P.width, 0, 0, 540 / P.height, 0, 0); L.R.renderFrame(x, P, 0, { transparent: false });
    const g = (c) => c.getContext("2d").getImageData(0, 0, 960, 540).data; const d1 = g(c1), d2 = g(c2), d3 = g(c3); let same = 0, diff = 0, n = 0;
    for (let i = 0; i < d1.length; i += 4) { n++; if (d1[i] === d3[i] && d1[i + 1] === d3[i + 1] && d1[i + 2] === d3[i + 2]) same++; diff += Math.abs(d1[i] - d2[i]) + Math.abs(d1[i + 1] - d2[i + 1]) + Math.abs(d1[i + 2] - d2[i + 2]); }
    const flat = L.canvas(960, 540), P2 = L.mk({ mode: "3d", cam: 35 }); const fx = flat.getContext("2d"); fx.setTransform(960 / P2.width, 0, 0, 540 / P2.height, 0, 0); L.R.renderFrame(fx, P2, 0, { transparent: false });
    const fd = g(flat); let cd = 0; for (let i = 0; i < d1.length; i += 4) cd += Math.abs(d1[i] - fd[i]);
    return { same: same / n, aa: diff / n / 3, volVsCards: cd / n };
  });
  ok(hq.same > 0.999, `(6) the export path (renderHQFrame aa 1) draws the same volume as the viewport renderFrame (${(hq.same * 100).toFixed(2)} % identical pixels)`);
  ok(hq.aa < 12 && hq.volVsCards > 0.05, `(6) AA 2x export is close to the 1x one (mean abs diff ${hq.aa.toFixed(2)} / 255) and the volume differs from 3D cards (${hq.volVsCards.toFixed(2)})`);

  // ---------- (6b) sharpness (the art is drawn from textures that follow its on-screen size; the z-buffer pass is antialiased) + the lit path (light passes use erase / skip part modes)
  const sharp = await ev((a, L) => {
    const grad = (c) => { const W = c.width, H = c.height, d = c.getContext("2d").getImageData(0, 0, W, H).data; let s = 0, n = 0; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = (y * W + x) * 4; if (d[i + 3] < 40) continue; const g = (k) => d[k] * 0.3 + d[k + 1] * 0.59 + d[k + 2] * 0.11; s += Math.abs(g(i + 4) - g(i - 4)) + Math.abs(g(i + W * 4) - g(i - W * 4)); n++; } return s / Math.max(1, n); };
    const out = {};
    for (const cam of [0, 35]) for (const mode of ["3d", "vol"]) out[mode + cam] = grad(L.shot(L.mk({ mode, cam }), "auc", 0, false));
    // zoomed in 2x: a bigger character must still be sharp (textures re-rasterised at the new size)
    const zoom = (mode) => { const P = L.mk({ mode, cam: 0 }); P.camera.base.dist = (P.camera.base.dist || 1000) * 0.5; return grad(L.shot(P, "auc", 0, false)); };
    out.zoom3d = zoom("3d"); out.zoomvol = zoom("vol");
    return out;
  });
  ok(sharp.vol0 > 0.85 * sharp["3d0"] && sharp.vol35 > 0.85 * sharp["3d35"] && sharp.zoomvol > 0.85 * sharp.zoom3d, `(6b) sharpness (mean edge gradient) of the volume vs the cards: ${sharp.vol0.toFixed(2)} / ${sharp["3d0"].toFixed(2)} at orbit 0, ${sharp.vol35.toFixed(2)} / ${sharp["3d35"].toFixed(2)} at 35, ${sharp.zoomvol.toFixed(2)} / ${sharp.zoom3d.toFixed(2)} zoomed in`);
  const lit = await ev(async (a, L) => {
    const P = L.mk({ mode: "vol", cam: 20 }); P.layers = P.layers.filter((l) => l.kind === "rig" || l.kind === "facekit" || l.kind === "light");
    const LI = await import("/src/engine/lighting.ts"); P.layers.push(LI.newLight("Sunset"));
    const c = L.canvas(1920, 1080), x = c.getContext("2d", { willReadFrequently: true }); L.R.renderFrame(x, P, 0, { transparent: true });
    const d = x.getImageData(0, 0, 1920, 1080).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++;
    return { n, lights: P.layers.filter((l) => l.kind === "light").length };
  });
  ok(lit.n > 20000, `(6b) the lit render path (sun light, erase / skip passes) draws the volume characters (${lit.n} px, ${lit.lights} light layer(s))`);

  // ---------- (7) performance (P2-02, 3 rigs, Walk), headless Chromium without a GPU
  const perf = await ev((a, L) => {
    const time = (mode, cam, clip) => { const P = L.mk({ mode, cam, clip }), c = L.canvas(1920, 1080), x = c.getContext("2d"); const N = 14, T = []; L.R.renderFrame(x, P, 0.3, { transparent: false }); L.R.renderFrame(x, P, 0.3, { transparent: false }); for (let i = 0; i < N; i++) { const t0 = performance.now(); L.R.renderFrame(x, P, 0.3 + 0.03 * i, { transparent: false }); T.push(performance.now() - t0); } T.sort((u, v) => u - v); return T[N >> 1]; };
    return { flat0: time("2d", 0, "Walk"), cards0: time("3d", 0, "Walk"), vol0: time("vol", 0, "Walk"), flat45: time("2d", 45, "Walk"), cards45: time("3d", 45, "Walk"), vol45: time("vol", 45, "Walk") };
  });
  console.log("PERF ms/frame (3 rigs, Walk, headless no GPU, median):", JSON.stringify(Object.fromEntries(Object.entries(perf).map(([k, v]) => [k, +v.toFixed(1)]))));
  ok(perf.vol0 < 150 && perf.vol45 < 150, `(7) 3D volume costs ${perf.vol0.toFixed(1)} ms/frame at yaw 0 and ${perf.vol45.toFixed(1)} ms at camera 45 without a GPU (flat ${perf.flat0.toFixed(1)} / ${perf.flat45.toFixed(1)}, cards ${perf.cards0.toFixed(1)} / ${perf.cards45.toFixed(1)})`);

  // ---------- real viewport: Alt+drag orbit with the real mouse in 3D volume mode
  await ev(() => { const st = window.__tooner; for (const l of st.getState().project.layers) if (l.kind === "rig") st.getState().updateLayer(l.id, (q) => { q.cards3d = true; q.volume3d = true; }); });
  await p.evaluate(() => { const st = window.__tooner, l = st.getState().project.layers.find((q) => q.name === "auc"); st.setState({ selection: l.id, selPart: null }); }); await p.waitForTimeout(500);
  const vb = await p.locator(".viewport canvas").first().boundingBox();
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: SHOTS + "/viewport-0-3dvolume-rest.png", clip: vb }); }
  const vcx = vb.x + vb.width / 2, vcy = vb.y + vb.height / 2;
  await p.keyboard.down("Alt"); await p.mouse.move(vcx + 200, vcy + 150); await p.mouse.down(); await p.mouse.move(vcx - 120, vcy + 150, { steps: 14 }); await p.mouse.up(); await p.keyboard.up("Alt"); await p.waitForTimeout(600);
  const camYaw = await p.evaluate(() => window.__tooner.getState().project.camera.base.yaw);
  ok(Math.abs(camYaw) > 10, `(real) a real Alt+drag orbited the viewport camera in 3D volume mode (yaw ${camYaw.toFixed(1)})`);
  if (SHOTS) await p.screenshot({ path: SHOTS + "/viewport-1-volume-after-alt-orbit.png", clip: vb });
  const viewPx = await p.evaluate(() => { const c = document.querySelector(".viewport canvas"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4 * 7) if (d[i] + d[i + 1] + d[i + 2] < 700) n++; return n; });
  ok(viewPx > 200, `(real) the viewport shows the volume characters after the orbit (${viewPx} sampled dark pixels)`);

  // ---------- screenshots / sheets
  if (SHOTS) {
    const sheets = await ev((a, L) => {
      const out = {};
      const crop = (P, name, t, box) => { const c = L.shot(P, name, t, true), o = L.canvas(box[2], box[3]); o.getContext("2d").drawImage(c, box[0], box[1], box[2], box[3], 0, 0, box[2], box[3]); return o; };
      const boxOf = (name) => { const c = L.shot(L.mk({ mode: "3d", cam: 0 }), name, 0, false), r = L.area(c), cx = (r.x0 + r.x1) / 2, S = Math.max(r.w, r.h) * 1.25; return [Math.round(cx - S / 2), Math.round((r.y0 + r.y1) / 2 - S / 2), Math.round(S), Math.round(S)]; };
      const label = (x, s, ox, oy) => { x.fillStyle = "#c00"; x.font = "bold 20px sans-serif"; x.fillText(s, ox + 8, oy + 24); };
      for (const name of a.rigs) {
        const box = boxOf(name), cols = [-90, -45, 0, 45, 90], S = 300, sheet = L.canvas(S * cols.length, S * 2), sx = sheet.getContext("2d"); sx.fillStyle = "#fff"; sx.fillRect(0, 0, sheet.width, sheet.height);
        cols.forEach((cam, i) => { for (const [r, mode, nm] of [[0, "3d", "3D cards"], [1, "vol", "3D volume"]]) { const c = crop(L.mk({ mode, cam }), name, 0, box); sx.drawImage(c, 0, 0, c.width, c.height, i * S, r * S, S, S); label(sx, nm + " orbit " + cam, i * S, r * S); } });
        out["sheet-orbit-" + name] = sheet.toDataURL();
      }
      // an arm rotated about Y 0 / 45 / 90, from the front and from the side, cards vs volume (auc, Arm L 1; the arm is lifted out to the side so the turn is visible)
      const lay = window.__tooner.getState().project.layers.find((q) => q.name === "auc"), arm = L.boneId(lay, "Arm L 1"), box = boxOf("auc"), S = 330, sheet = L.canvas(S * 3, S * 4), sx = sheet.getContext("2d"); sx.fillStyle = "#fff"; sx.fillRect(0, 0, sheet.width, sheet.height);
      [0, 45, 90].forEach((deg, i) => [[0, "3d", 0], [1, "vol", 0], [2, "3d", 90], [3, "vol", 90]].forEach(([r, mode, cam]) => { const c = crop(L.mk({ mode, cam, tr: { auc: { ["rot." + arm]: -50, ["ry." + arm]: deg } } }), "auc", 0, box); sx.drawImage(c, 0, 0, c.width, c.height, i * S, r * S, S, S); label(sx, (mode === "vol" ? "volume" : "cards") + " ry " + deg + " view " + cam, i * S, r * S); }));
      out["sheet-arm-rotY"] = sheet.toDataURL();
      // knee turned about Y: the skinned leg (volume) vs the cards, from the front + side
      const knee = L.boneId(lay, "Leg R 2"), sh2 = L.canvas(S * 3, S * 4), s2 = sh2.getContext("2d"); s2.fillStyle = "#fff"; s2.fillRect(0, 0, sh2.width, sh2.height);
      [0, 45, 80].forEach((deg, i) => [[0, "3d", 25], [1, "vol", 25], [2, "3d", 90], [3, "vol", 90]].forEach(([r, mode, cam]) => { const c = crop(L.mk({ mode, cam, tr: { auc: { ["ry." + knee]: deg } } }), "auc", 0, box); s2.drawImage(c, 0, 0, c.width, c.height, i * S, r * S, S, S); label(s2, (mode === "vol" ? "volume" : "cards") + " knee ry " + deg + " view " + cam, i * S, r * S); }));
      out["sheet-knee-rotY"] = sh2.toDataURL();
      // depth interleave: forearm across the chest, upper arm turned +60 / -60
      const a1 = arm, sh3 = L.canvas(S * 4, S * 2), s3 = sh3.getContext("2d"); s3.fillStyle = "#fff"; s3.fillRect(0, 0, sh3.width, sh3.height);
      [[60, 90], [-60, 90], [60, -90], [-60, -90]].forEach(([ry, rz], i) => ["3d", "vol"].forEach((mode, r) => { const c = crop(L.mk({ mode, cam: 0, tr: { auc: { ["rot." + a1]: rz, ["ry." + a1]: ry } } }), "auc", 0, box); s3.drawImage(c, 0, 0, c.width, c.height, i * S, r * S, S, S); label(s3, (mode === "vol" ? "volume" : "cards") + " ry " + ry + " rz " + rz, i * S, r * S); }));
      out["sheet-depth-interleave"] = sh3.toDataURL();
      // walk + orbit 45 (volume)
      const sh4 = L.canvas(300 * 3, 300), s4 = sh4.getContext("2d"); s4.fillStyle = "#fff"; s4.fillRect(0, 0, sh4.width, 300);
      [-45, 0, 45].forEach((cam, i) => { const c = crop(L.mk({ mode: "vol", cam, clip: "Walk" }), "auc", 0.4, box); s4.drawImage(c, 0, 0, c.width, c.height, i * 300, 0, 300, 300); });
      out["sheet-walk-orbit-volume"] = sh4.toDataURL();
      return out;
    }, { rigs: RIGS });
    for (const [k, v] of Object.entries(sheets)) fs.writeFileSync(`${SHOTS}/${k}.png`, Buffer.from(v.split(",")[1], "base64"));
  }
  if (!process.env.NOZERO) await zero.check(p, ok);
  await done(b);
})();
