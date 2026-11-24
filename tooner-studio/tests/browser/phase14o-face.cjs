// 14O item 1: the face kit is rigidly stuck to the head art on the REAL P2-02 / P2-08 rigs (auc, thaA, kid1).
// Measures where the face features are, in the head art's own coordinates (px at rest scale), over Walk / Run / Dash / Sneak + 3 poses,
// camera orbit -85..85 and a real Alt+drag viewport orbit; the offset must stay within 1 px of the rest offset.
// Also: the 3D turn is OFF by default (RigLayer.turn3d), only an explicit switch turns the face; old files load with it off.
const { ok, open, mods, done } = require("./h.cjs");
const { loadReal, P2_02, P2_08 } = require("./real.cjs");
const fs = require("fs"), SHOTS = process.env.SHOTS || "";
const MEASURE = `async (M, st, a) => {
  const R = await import("/src/engine/render.ts"), CM = await import("/src/engine/camera.ts"), KIT = await import("/src/facekit/kit.ts"), VP = await import("/src/engine/viewProject.ts").catch(() => null);
  const SRm = await import("/src/core/sr.ts"), SR = SRm.SR || SRm.default, AL = Object.values(SR.ANIMS), PL = Object.values(SR.POSES);
  const base = st.getState().project, out = [];
  const aid = (n) => (AL.find((q) => q.n === n) || AL.find((q) => q.n.startsWith(n.split(" ")[0]))).id;
  const setups = [["rest", null]].concat(a.clips.map((n) => [n, ["anim", aid(n)]]), [[ "pose1", ["pose", PL[10].id]], ["pose2", ["pose", PL[40].id]], ["pose3", ["pose", PL[90].id]]]);
  for (const rigName of a.rigs) for (const [nm, mk] of setups) for (const yaw of a.yaws) for (const t of (nm === "rest" ? [0] : [0.2, 0.6])) {
    const P = JSON.parse(JSON.stringify(base)); P.camera.keys = {};
    const L = P.layers.find((l) => l.name === rigName), K = P.layers.find((l) => l.kind === "facekit" && l.attach && l.attach.layer === L.id);
    if (mk) { L.skeleton.library = true; L.skeleton.clipOwns = true; L.clips = [M.project.makeClip(mk[0], mk[1], 0)]; }
    if (a.turn3d !== undefined) L.turn3d = a.turn3d;
    if (a.char) L.yaw = [{ t: 0, v: a.char, ease: "linear" }];
    let cs = CM.cameraStateAt(P.camera, t);
    if (a.vyaw !== undefined) cs = { ...cs, yaw: cs.yaw + a.vyaw }; else cs = { ...cs, yaw: cs.yaw + yaw };
    const cam = CM.makeProjector(cs, P.width, P.height);
    const place = R.kitPlaceOf(K, P, t, cam), pr = R.rigPosed(L, P, t, cam, false), part = R.rigHeadPart(L), pp = pr.parts.find((q) => q.part === part);
    const turn = (K.sphere && K.sphere.auto === false) ? 0 : R.hostYaw(L, P, t, cam);
    const an = KIT.kitAnchors(KIT.kitFrame(K, t, P.fps, { turn }));
    const keys = Object.keys(an).filter((k) => k !== "centre"), n = keys.length || 1;
    let fx = 0, fy = 0; for (const k of keys) { fx += an[k][0] / n; fy += an[k][1] / n; }
    // kit-local -> comp
    let X, Y; if (place.m) { X = place.x + place.m[0] * fx + place.m[2] * fy; Y = place.y + place.m[1] * fx + place.m[3] * fy; } else { const c = Math.cos(place.rot), s = Math.sin(place.rot); X = place.x + (fx * c - fy * s) * place.s; Y = place.y + (fx * s + fy * c) * place.s; }
    // comp -> head art coordinates (inverse of the head part's affine)
    const A = pp.map ? (() => { const c0 = pp.map(0, 0), q1 = pp.map(1, 0), q2 = pp.map(0, 1); return [q1[0] - c0[0], q1[1] - c0[1], q2[0] - c0[0], q2[1] - c0[1], c0[0], c0[1]]; })() : pp.aff, det = A[0] * A[3] - A[1] * A[2], dx = X - A[4], dy = Y - A[5];
    const u = (A[3] * dx - A[2] * dy) / det, v = (-A[1] * dx + A[0] * dy) / det, sc = Math.hypot(A[0], A[1]);
    out.push({ rig: rigName, setup: nm, yaw, t, turn: +turn.toFixed(2), u: +u.toFixed(3), v: +v.toFixed(3), sc: +sc.toFixed(4), hide: Math.abs(turn) > 100, x: +X.toFixed(1), y: +Y.toFixed(1) });
  }
  return out;
}`;
const run = (p, a) => mods(p, eval(MEASURE), a);
(async () => {
  const { b, p } = await open(1500, 900);
  const CLIPS = ["Walk", "Run", "Dash / Chase", "Sneak (Tiptoe)"];
  for (const f of [P2_02, P2_08]) {
    await loadReal(p, f, 0); await p.waitForTimeout(2500);
    const rigs = f === P2_02 ? ["auc", "thaA", "kid1"] : ["kid1"];
    const names = await mods(p, (M, st) => st.getState().project.layers.filter((l) => l.kind === "rig").map((l) => l.name));
    const rr = rigs.filter((r) => names.includes(r)); if (!rr.length) rr.push(names[0]);
    // (a) offsets
    const rows = await run(p, { rigs: rr, clips: CLIPS, yaws: [-85, -45, 0, 45, 85] });
    for (const r of rr) {
      const mine = rows.filter((x) => x.rig === r), rest = mine.find((x) => x.setup === "rest" && x.yaw === 0);
      // offset in px at the REST scale of the head art, so a scaled head does not hide a slide
      let worst = 0, wr = null;
      for (const x of mine) { const d = Math.hypot(x.u - rest.u, x.v - rest.v) * rest.sc; if (d > worst) { worst = d; wr = x; } }
      ok(worst <= 1, `(1a) ${f.slice(0, 5)} ${r}: face features stay on the head art over ${mine.length} cases (4 clips + 3 poses x camera orbit -85..85): worst offset ${worst.toFixed(2)} px` + (wr && worst > 1 ? ` at ${wr.setup} yaw ${wr.yaw} t ${wr.t} turn ${wr.turn}` : ""));
    }
  }
  // (b) default OFF + the explicit switch
  await loadReal(p, P2_02, 0); await p.waitForTimeout(2500);
  const off = await mods(p, (M, st) => st.getState().project.layers.filter((l) => l.kind === "rig").map((l) => l.turn3d === true));
  ok(off.every((x) => !x), "(1c) the real P2-02 file loads with the 3D turn OFF (turn3d unset)");
  const dflt = await run(p, { rigs: ["auc"], clips: [], yaws: [0], char: 60 });
  const base0 = (await run(p, { rigs: ["auc"], clips: [], yaws: [0] }))[0];
  ok(Math.abs(dflt[0].u - base0.u) < 0.01 && Math.abs(dflt[0].v - base0.v) < 0.01 && Math.abs(dflt[0].turn) < 0.01, `(1b) character yaw 60 with the switch off does not turn the face (turn ${dflt[0].turn})`);
  const on = await run(p, { rigs: ["auc"], clips: [], yaws: [0], char: 60, turn3d: true });
  ok(Math.abs(on[0].turn) > 20, `(1b) with "Turn with facing (3D turn)" ON the face does turn (turn ${on[0].turn})`);
  // pixel check: orbiting the camera with the switch off only projects the layer; the face stays inside the head silhouette
  // (c) real Alt+drag viewport orbit: face offset must stay put
  await loadReal(p, P2_02, 0); await p.waitForTimeout(2500);
  await p.evaluate(() => { const st = window.__tooner; const L = st.getState().project.layers.find((l) => l.name === "auc"); st.setState({ selection: L.id }); });
  await p.waitForTimeout(300);
  const box = await p.locator(".viewport canvas").first().boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  if (SHOTS) await p.screenshot({ path: SHOTS + "/face-0-before-orbit.png", clip: box });
  await p.keyboard.down("Alt"); await p.mouse.move(cx + 200, cy + 150); await p.mouse.down(); await p.mouse.move(cx - 150, cy + 150, { steps: 12 }); await p.mouse.up(); await p.keyboard.up("Alt");
  await p.waitForTimeout(400);
  const camYaw = await p.evaluate(() => window.__tooner.getState().project.camera.base.yaw);
  ok(Math.abs(camYaw) > 10, "(1a) a real Alt+drag orbited the camera (project camera yaw " + camYaw.toFixed(1) + ")");
  if (SHOTS) await p.screenshot({ path: SHOTS + "/face-1-after-alt-orbit.png", clip: box });
  const rows1 = await mods(p, async (M, st) => {
    const R = await import("/src/engine/render.ts"), CM = await import("/src/engine/camera.ts"), KIT = await import("/src/facekit/kit.ts");
    const P0 = st.getState().project, out = [];
    for (const rigName of ["auc", "thaA", "kid1"]) for (const orb of [false, true]) {
      const P = JSON.parse(JSON.stringify(P0)); const base = P.camera.base.yaw; if (!orb) { P.camera.base.yaw = 0; P.camera.keys = {}; }
      const L = P.layers.find((l) => l.name === rigName), K = P.layers.find((l) => l.kind === "facekit" && l.attach && l.attach.layer === L.id);
      const cam = CM.makeProjector(CM.cameraStateAt(P.camera, 0), P.width, P.height);
      const place = R.kitPlaceOf(K, P, 0, cam), pr = R.rigPosed(L, P, 0, cam, false), pp = pr.parts.find((q) => q.part === R.rigHeadPart(L));
      const turn = R.hostYaw(L, P, 0, cam), an = KIT.kitAnchors(KIT.kitFrame(K, 0, P.fps, { turn })), ks = Object.keys(an).filter((k) => k !== "centre");
      let fx = 0, fy = 0; for (const k of ks) { fx += an[k][0] / ks.length; fy += an[k][1] / ks.length; }
      let X, Y; if (place.m) { X = place.x + place.m[0] * fx + place.m[2] * fy; Y = place.y + place.m[1] * fx + place.m[3] * fy; } else { const c = Math.cos(place.rot), s = Math.sin(place.rot); X = place.x + (fx * c - fy * s) * place.s; Y = place.y + (fx * s + fy * c) * place.s; }
      const A = pp.map ? (() => { const c0 = pp.map(0, 0), q1 = pp.map(1, 0), q2 = pp.map(0, 1); return [q1[0] - c0[0], q1[1] - c0[1], q2[0] - c0[0], q2[1] - c0[1], c0[0], c0[1]]; })() : pp.aff, det = A[0] * A[3] - A[1] * A[2], dx = X - A[4], dy = Y - A[5];
      out.push({ rig: rigName, orb, u: (A[3] * dx - A[2] * dy) / det, w: (-A[1] * dx + A[0] * dy) / det, sc: Math.hypot(A[0], A[1]), turn, yaw: P.camera.base.yaw });
    }
    return out;
  });
  for (const r of ["auc", "thaA", "kid1"]) { const a0 = rows1.find((x) => x.rig === r && !x.orb), a1 = rows1.find((x) => x.rig === r && x.orb); const d = Math.hypot(a1.u - a0.u, a1.w - a0.w) * a0.sc; ok(d <= 1, `(1a) ${r}: after a real Alt+drag viewport orbit (yaw ${a1.yaw.toFixed(0)}) the face is still on the head art (offset change ${d.toFixed(2)} px, turn ${a1.turn.toFixed(1)})`); }
  if (SHOTS) {   // screenshots: auc head + face at camera yaw 0 / 40 / -40, plain and Walk (crop around the face)
    await loadReal(p, P2_02, 0); await p.waitForTimeout(2500);
    const shots = await mods(p, async (M, st) => {
      const R = await import("/src/engine/render.ts"), CM = await import("/src/engine/camera.ts"), SRm = await import("/src/core/sr.ts"), SR = SRm.SR || SRm.default;
      const walk = Object.values(SR.ANIMS).find((q) => q.n === "Walk").id, out = {};
      const c = document.createElement("canvas"); c.width = 1920; c.height = 1080; const ctx = c.getContext("2d");
      for (const [nm, yaw, clip] of [["plain_yaw0", 0, 0], ["plain_yaw40", 40, 0], ["plain_yawm40", -40, 0], ["walk_yaw40", 40, 1]]) {
        const P = JSON.parse(JSON.stringify(st.getState().project)); P.camera.keys = {}; P.camera.base.yaw = yaw;
        P.layers = P.layers.filter((l) => /^auc( face)?$/.test(l.name)); const L = P.layers.find((l) => l.kind === "rig"), K = P.layers.find((l) => l.kind === "facekit");
        if (clip) { L.skeleton.library = true; L.skeleton.clipOwns = true; L.clips = [M.project.makeClip("anim", walk, 0)]; }
        const t = clip ? 0.4 : 0; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, 1920, 1080); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 1920, 1080);
        R.renderFrame(ctx, P, t, { transparent: false, noLights: true });
        const pl = R.kitPlaceOf(K, P, t, CM.makeProjector(CM.cameraStateAt(P.camera, t), P.width, P.height)), r = pl.s * K.radius * 1.4;
        const o = document.createElement("canvas"); o.width = 360; o.height = 360; o.getContext("2d").drawImage(c, pl.x - r, pl.y - r, 2 * r, 2 * r, 0, 0, 360, 360); out[nm] = o.toDataURL();
      }
      return out;
    });
    for (const [k, v] of Object.entries(shots)) fs.writeFileSync(`${SHOTS}/face-${k}.png`, Buffer.from(v.split(",")[1], "base64"));
  }
  await done(b);
})();
