// 14N item 6: limb depth on the REAL humanoid rigs (auc, thaA, kid1 of P2-02). Draw ORDER of the posed parts (rigPosed) for Dash / Chase, Walk, Run:
// far-side arm + leg are drawn before (behind) the torso and the near limbs; the near side swaps with the character's facing (root.flip) ; front pose unchanged;
// Part.zside overrides. Screenshots with SHOTS=<dir> (the render with the new order and with every limb forced "front" = the old order).
const { ok, open, mods, done } = require("./h.cjs");
const { loadReal, P2_02 } = require("./real.cjs");
const OUT = process.env.SHOTS || "";
(async () => {
  const { b, p } = await open(1500, 900);
  await loadReal(p, P2_02, 0); await p.waitForTimeout(2500);
  const rep = await mods(p, async (M, st, a) => {
    const R = await import("/src/engine/render.ts"), C = await import("/src/engine/camera.ts"), SRm = await import("/src/core/sr.ts"), SR = SRm.SR || SRm.default, S = await import("/src/rig/skeleton.ts");
    const AL = Object.values(SR.ANIMS), id = (n) => (AL.find((q) => q.n === n) || AL.find((q) => q.n.startsWith(n.split(" ")[0]))).id;
    const c = document.createElement("canvas"); c.width = 1920; c.height = 1080; const ctx = c.getContext("2d");
    const out = { rows: [], shots: {} };
    const canon = (L, q) => S.canonName((L.skeleton.bones.find((b) => b.id === q.bone) || {}).name || "") || "";
    for (const nm of ["auc", "thaA", "kid1"]) for (const clip of ["Dash / Chase", "Walk", "Run", "front"]) for (const flip of [0, 1]) {
      const P = JSON.parse(JSON.stringify(st.getState().project)); P.camera.keys = {};
      P.layers = P.layers.filter((l) => l.kind === "rig" && l.name === nm);
      const L = P.layers[0]; L.skeleton.library = true; L.skeleton.clipOwns = true;
      if (clip !== "front") L.clips = [M.project.makeClip("anim", id(clip), 0)]; else { L.clips = []; L.tracks = {}; }
      if (flip) L.tracks["root.flip"] = [{ t: 0, v: 1, ease: "linear" }];
      const dur = L.clips[0] ? L.clips[0].dur : 1;
      const cam = (t) => C.makeProjector(C.cameraStateAt(P.camera, t), 1920, 1080);
      for (const f of [0.15, 0.4, 0.65]) {
        const t = dur * f, pr = R.rigPosed(L, P, t, cam(t), false), names = pr.parts.map((q) => canon(L, q.part));
        const yaw = R.bodyYaw(L, P, t, cam(t)), near = yaw > 0 ? "R" : "L";
        const idx = (re) => names.map((n, i) => (re.test(n) ? i : -1)).filter((i) => i >= 0);
        const torso = Math.min(...idx(/torso/i)), far = idx(new RegExp(`^(Arm|Hand|Shoulder|Leg|Foot) ${near === "R" ? "L" : "R"}\\b`)), nr = idx(new RegExp(`^(Arm|Hand|Shoulder) ${near}\\b`));
        out.rows.push({ nm, clip, flip, yaw: Math.round(yaw), farBehindTorso: far.every((i) => i < torso), nearArmsFront: nr.every((i) => i > torso), nFar: far.length });
      }
      if (nm === "auc" && !flip && clip === "Dash / Chase") {
        const t = dur * 0.4, shot = (mut) => { const Q = JSON.parse(JSON.stringify(P)); mut && mut(Q.layers[0]); ctx.clearRect(0, 0, 1920, 1080); R.renderFrame(ctx, Q, t, { transparent: false, noLights: true }); return c.toDataURL(); };
        out.shots.new = shot(); out.shots.old = shot((X) => { for (const q of X.parts) q.zside = "front"; });
      }
    }
    return out;
  }, {});
  const sideRows = rep.rows.filter((r) => r.clip !== "front"), front = rep.rows.filter((r) => r.clip === "front");
  console.log("yaws:", [...new Set(sideRows.map((r) => r.yaw))].join(","), " front-pose yaws:", [...new Set(front.map((r) => r.yaw))].join(","));
  ok(sideRows.every((r) => r.yaw !== 0 && r.nFar > 0), "Dash / Chase, Walk, Run are seen from the side (yaw +-90) on auc / thaA / kid1");
  ok(sideRows.every((r) => r.farBehindTorso), `far-side arm / hand / shoulder / leg / foot drawn BEHIND the torso in all ${sideRows.length} cases (3 rigs x 3 clips x flip x 3 times)`);
  ok(sideRows.every((r) => r.nearArmsFront), "near-side arms stay in front of the torso");
  const fl = (c) => sideRows.filter((r) => r.clip === c && r.flip).every((r, i) => r.yaw === -sideRows.filter((q) => q.clip === c && !q.flip)[i].yaw);
  ok(["Dash / Chase", "Walk", "Run"].every(fl), "turned the other way (root.flip) the facing and so the near / far sides swap");
  ok(front.every((r) => r.yaw === 0 || Math.abs(r.yaw) < 18), "front view (no clip): no reordering (arms beside the body as before)");
  if (OUT) for (const [k, v] of Object.entries(rep.shots)) require("fs").writeFileSync(`${OUT}/depth_${k}.png`, Buffer.from(v.split(",")[1], "base64"));
  await done(b);
})();
