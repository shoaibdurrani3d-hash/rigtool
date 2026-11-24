// 14M items 2, 3, 4: humanoid legs bend, two-bone torso, library animations / poses on custom + humanoid rigs. Real library clicks, real renders.
const { ok, open, cvShot, mods, done } = require("./h.cjs");
const { buildRig } = require("./rigs.cjs");

// everything below runs in the page
const measure = async (M, st, a) => {
  const R = await import("/src/engine/render.ts"), C = await import("/src/engine/camera.ts");
  const S = st.getState(), P = S.project, l = P.layers.find((q) => q.id === a.id), sk = l.skeleton;
  const cam = (t) => C.makeProjector(C.cameraStateAt(P.camera, t), P.width, P.height);
  const ang = (A, B, Cc) => { const u = [A.x - B.x, A.y - B.y], v = [Cc.x - B.x, Cc.y - B.y]; return (Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1)))) * 180) / Math.PI; };
  const out = { knee: [], rot: 0, J: {} };
  const times = a.times || [0.15, 0.3, 0.45, 0.6, 0.75];
  for (const t of times) {
    const pr = R.rigPosed(l, P, t, cam(t), false); if (!pr) continue;
    if (sk) {
      for (const s of ["R", "L"]) {
        const b1 = sk.bones.find((b) => b.name === `Leg ${s} 1`), b2 = sk.bones.find((b) => b.name === `Leg ${s} 2`);
        if (b1 && b2) out.knee.push(ang(pr.J["h:" + b1.id], pr.J["t:" + b1.id], pr.J["t:" + b2.id]));
      }
    } else for (const s of ["R", "L"]) out.knee.push(ang(pr.J["hip" + s], pr.J["knee" + s], pr.J["ankle" + s]));
  }
  if (sk) { const S2 = await import("/src/rig/skeleton.ts"); const f = S2.fk(l, a.t ?? 0.45); out.rot = Math.max(...sk.bones.map((b) => Math.abs(f[b.id].rot))); }
  return out;
};

(async () => {
  const { b, p } = await open();
  const clickTile = async (tab, name) => {
    await p.getByRole("button", { name: tab, exact: true }).first().click();
    await p.locator('input[placeholder^="Search"]').first().fill(name);
    await p.waitForTimeout(250);
    await p.locator(".item", { hasText: name }).first().click();
    await p.waitForTimeout(300);
  };
  for (const kind of ["human", "fresh", "old17", "alias"]) {
    console.log("--- " + kind);
    const id = kind === "human"
      ? await mods(p, async (M, st) => { const svg = await (await fetch("/examples/assets/humanoid-felix.svg")).text(); const pr = M.project.newProject(); const r = M.project.newRigLayer(pr, M.svg.importSvg(svg, { split: M.bones.splitGroup }), "F", "front"); pr.layers.push(r); st.setState({ project: pr, time: 0 }); st.getState().select(r.id); return r.id; })
      : await mods(p, buildRig, { kind, load: kind !== "fresh" });
    await p.waitForTimeout(400);
    const info = await mods(p, (M, st, a) => { const l = st.getState().project.layers.find((q) => q.id === a.id); const sk = l.skeleton; return sk ? { names: sk.bones.map((q) => q.name), lib: sk.library, legs: l.parts.filter((q) => /^leg_/.test(q.name)).map((q) => q.mode), tor: l.parts.filter((q) => q.name === "torso").map((q) => ({ mode: q.mode, chain: q.chain && q.chain.length })) } : null; }, { id });
    if (info) {
      ok(info.names.includes("Lower torso") && info.names.includes("Upper torso") && !info.names.includes("Torso") && !info.names.includes("torso"), `${kind}: two torso bones (${info.names.filter((n) => /torso/i.test(n)).join(", ")}) of ${info.names.length} bones`);
      ok(info.legs.every((m) => m === "bend"), `${kind}: whole-leg art bends (${info.legs})`);
      ok(info.tor.every((q) => q.mode === "bend" && q.chain === 2), `${kind}: torso art bends along lower + upper`);
      if (kind === "old17") ok(info.lib === false, "old17 keeps library:false until a clip is added");
    }
    const shot0 = await cvShot(p);
    // add an animation from the library with a real click
    await clickTile("Animations", "Sneak (Tiptoe)");
    const clips = await p.evaluate((i) => window.__tooner.getState().project.layers.find((q) => q.id === i).clips.map((c) => c.ref), id);
    ok(clips.includes("sneak"), `${kind}: Sneak clip added (${clips})`);
    await p.evaluate(() => window.__tooner.getState().setTime?.(0.45) || window.__tooner.setState({ time: 0.45 }));
    await p.waitForTimeout(400);
    const m = await mods(p, measure, { id, t: 0.45 });
    const shot1 = await cvShot(p);
    ok(shot1 !== shot0, `${kind}: the rendered picture changes with the clip`);
    if (kind !== "human") ok(m.rot > 3, `${kind}: bone angles change in the animation (max ${m.rot.toFixed(1)}°)`);
    ok(Math.min(...m.knee) < 172, `${kind}: knees bend in Sneak (min knee angle ${Math.min(...m.knee).toFixed(0)}°)`);
    // walk too
    await p.evaluate((i) => window.__tooner.setState({ time: 1.5 }), id);
    await clickTile("Animations", "Walk");
    await p.evaluate(() => window.__tooner.setState({ time: 1.8 })); await p.waitForTimeout(300);
    const w = await mods(p, measure, { id, times: [1.7, 1.85, 2.0, 2.15, 2.3], t: 1.9 });
    ok(Math.min(...w.knee) < 165, `${kind}: knees bend in Walk (min ${Math.min(...w.knee).toFixed(0)}°, max ${Math.max(...w.knee).toFixed(0)}°)`);
    // a pose
    const shotP0 = await cvShot(p);
    await p.evaluate(() => window.__tooner.setState({ time: 4.5 })); await p.waitForTimeout(200);
    await clickTile("Poses", "Squat");
    await p.evaluate(() => window.__tooner.setState({ time: 5.0 })); await p.waitForTimeout(400);
    const sq = await mods(p, measure, { id, times: [5.0], t: 5.0 });
    ok(Math.min(...sq.knee) < 140, `${kind}: Squat pose bends the knees (${Math.min(...sq.knee).toFixed(0)}°)`);
    ok((await cvShot(p)) !== shotP0, `${kind}: pose changes the picture`);
  }
  // ---- the torso: only the upper bone's rotation turns chest / shoulders / arms / head; legs and hips stay
  for (const kind of ["fresh", "old17", "alias"]) {
    const id = await mods(p, buildRig, { kind, load: kind !== "fresh" });
    const r = await mods(p, async (M, st, a) => {
      const R = await import("/src/engine/render.ts"), C = await import("/src/engine/camera.ts"), S2 = await import("/src/rig/skeleton.ts");
      const P = st.getState().project, l = P.layers.find((q) => q.id === a.id), bn = (n) => l.skeleton.bones.find((q) => q.name.toLowerCase().replace(/[_ ]+/g, " ") === n.toLowerCase() || q.name.toLowerCase().replace(/[_ ]+/g, " ") === n.toLowerCase().replace(/^arm (.) 1$/, "upper arm $1").replace(/^foot (.)$/, "foot $1"));
      const cam = C.makeProjector(C.cameraStateAt(P.camera, 0), P.width, P.height);
      l.skeleton.library = false;      // pure FK: a track alone must not switch the library on
      const up = bn("Upper torso"), lo = bn("Lower torso");
      const pos = (tracks) => { l.tracks = { ...tracks }; const pr = R.rigPosed(l, P, 0, cam, false); return pr.J; };
      const J0 = JSON.parse(JSON.stringify(pos({}))), J1 = JSON.parse(JSON.stringify(pos({ ["rot." + up.id]: [{ t: 0, v: 30 }] })));
      const d = (n, k) => Math.hypot(J1[k + bn(n).id].x - J0[k + bn(n).id].x, J1[k + bn(n).id].y - J0[k + bn(n).id].y);
      const J2 = JSON.parse(JSON.stringify(pos({ ["rot." + lo.id]: [{ t: 0, v: 30 }] })));
      const d2 = (n, k) => Math.hypot(J2[k + bn(n).id].x - J0[k + bn(n).id].x, J2[k + bn(n).id].y - J0[k + bn(n).id].y);
      // art: the leg / hip pixels of the torso part stay; the head part moves
      const part = (name, tr) => { l.tracks = { ...tr }; const pr = R.rigPosed(l, P, 0, cam, false); const q = pr.parts.find((x) => x.part.name === name); const j = l.joints; const at = (k) => (q.map ? q.map(j[k][0], j[k][1]) : [q.aff[0] * j[k][0] + q.aff[2] * j[k][1] + q.aff[4], q.aff[1] * j[k][0] + q.aff[3] * j[k][1] + q.aff[5]]); return { hip: at("hip"), chest: at("chest") }; };
      const t0 = part("torso", {}), t1 = part("torso", { ["rot." + up.id]: [{ t: 0, v: 30 }] });
      l.tracks = {};
      return { legsStay: Math.max(d("Leg R 1", "h:"), d("Leg R 1", "t:"), d("Leg L 2", "t:"), d("Foot R", "t:"), d("Lower torso", "t:"), d("Lower torso", "h:")), head: d("Head", "t:"), neck: bn("Neck") ? d("Neck", "h:") : 99, arm: d("Arm R 1", "t:"), shoulder: d("Arm R 1", "h:"), lowerMovesLegs: d2("Leg R 2", "t:"), hipArt: Math.hypot(t1.hip[0] - t0.hip[0], t1.hip[1] - t0.hip[1]), chestArt: Math.hypot(t1.chest[0] - t0.chest[0], t1.chest[1] - t0.chest[1]) };
    }, { id });
    console.log(kind, JSON.stringify(r, (k, v) => (typeof v === "number" ? Math.round(v * 10) / 10 : v)));
    ok(r.legsStay < 0.5, `${kind}: rotating the UPPER torso leaves hips + legs where they are (${r.legsStay.toFixed(2)} px)`);
    ok(r.head > 20 && r.neck > 10 && r.arm > 20 && r.shoulder > 5, `${kind}: ...and turns head / neck / arms (${r.head.toFixed(0)}, ${r.neck.toFixed(0)}, ${r.arm.toFixed(0)})`);
    ok(r.lowerMovesLegs > 20, `${kind}: the LOWER torso carries the legs (${r.lowerMovesLegs.toFixed(0)} px)`);
    ok(r.hipArt < 1.5 && r.chestArt > 10, `${kind}: torso art bends at the waist: hip end stays (${r.hipArt.toFixed(1)} px), chest end moves (${r.chestArt.toFixed(0)} px)`);
  }
  await done(b);
})();
