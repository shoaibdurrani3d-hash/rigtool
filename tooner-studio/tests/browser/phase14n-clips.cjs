// 14N item 7: clips / poses on the REAL humanoid rigs (auc, thaA, kid1 of P2-02): per-bone table, human rig vs humanoid skeleton.
const { ok, open, mods, done } = require("./h.cjs");
const { loadReal, P2_02 } = require("./real.cjs");
const CLIPS = [["anim", "Walk"], ["anim", "Run"], ["anim", "Dash / Chase"], ["anim", "Sneak (Tiptoe)"]];
(async () => {
  const { b, p } = await open(1500, 900);
  await loadReal(p, P2_02, 0); await p.waitForTimeout(2500);
  const names = await mods(p, (M, st) => ({ poses: Object.keys(window.__poseNames || {}), rigs: st.getState().project.layers.filter((l) => l.kind === "rig").map((l) => [l.id, l.name, l.skeleton.bones.length, l.skeleton.library, Object.keys(l.tracks).length]) }));
  console.log(JSON.stringify(names));
  const rep = await mods(p, async (M, st, a) => {
    const T = await import("/src/engine/timeline.ts"), S = await import("/src/rig/skeleton.ts"), RP = await import("/src/rig/rigpose.ts"), TR = await import("/src/engine/tracks.ts");
    const SRm = await import("/src/core/sr.ts"); const SR = SRm.SR || SRm.default;
    const out = {};
    const PL = Object.values(SR.POSES), AL = Object.values(SR.ANIMS);
    const pid = (re, dflt) => (PL.find((q) => q.n && re.test(q.n)) || PL[dflt]).id;
    const picks = [["pose", pid(/Sprint|Run/i, 10)], ["pose", pid(/Punch|Point|Wave/i, 20)], ["pose", pid(/Crouch|Kneel|Sit/i, 30)]];
    a.clips = a.clips.map(([k, n]) => [k, (AL.find((q) => q.n === n) || AL.find((q) => q.n.startsWith(n.split(" ")[0])) || {}).id]);
    for (const rigName of ["auc", "thaA", "kid1"]) {
      for (const [kind, ref] of [...a.clips, ...picks]) {
        const rows = [];
        const P = JSON.parse(JSON.stringify(st.getState().project));
        const L = P.layers.find((l) => l.name === rigName);
        const Lh = JSON.parse(JSON.stringify(L)); delete Lh.skeleton;                       // the human rig: same art, no custom skeleton
        for (const X of [L, Lh]) { X.clips = []; for (const k of Object.keys(X.tracks)) delete X.tracks[k]; const P2 = {}; L.skeleton && (L.skeleton.library = true); T.insertClipKeys && 0; }
        const mk = (X) => { X.clips = []; X.clips.push((M.project.makeClip)(kind, ref, 0)); };
        mk(L); mk(Lh);
        const clip = L.clips[0]; const dur = (clip && clip.dur) || 1;
        let rotTracks = 0;
        for (const tt of [0.25, 0.5, 0.75]) {
          const t = tt * dur;
          const sk = RP.rigSkeleton(Lh, T.poseAt(Lh, t), { x: 0, y: 0, z: 0, yaw: 0, scale: 1 }, true, (k) => TR.trackAt(Lh, k, t), Lh.tracks);
          const posed = S.fk(L, t);
          for (const bn of L.skeleton.bones) {
            const jj = S.humanoidJoints(bn.name); if (!jj || !sk.j[jj[0]] || !sk.j[jj[1]]) continue;
            const ang = (v) => Math.atan2(v[1], v[0]) * 180 / Math.PI;
            const hum = ang([sk.j[jj[1]][0] - sk.j[jj[0]][0], sk.j[jj[1]][1] - sk.j[jj[0]][1]]);
            const pb = posed[bn.id]; const mine = ang([pb.tail[0] - pb.head[0], pb.tail[1] - pb.head[1]]);
            let d = mine - hum; d = ((d + 540) % 360) - 180;
            rows.push({ t: +t.toFixed(2), bone: bn.name, hum: +hum.toFixed(1), humanoid: +mine.toFixed(1), diff: +d.toFixed(1), rot: +(pb.rot).toFixed(1) });
          }
        }
        out[rigName + "|" + ref] = rows;
      }
    }
    return out;
  }, { clips: CLIPS });
  const bad = [];
  for (const [k, rows] of Object.entries(rep)) {
    const nz = new Set(rows.filter((r) => Math.abs(r.rot) > 0.5).map((r) => r.bone)), all = new Set(rows.map((r) => r.bone));
    const worst = rows.reduce((m, r) => Math.max(m, Math.abs(r.diff)), 0);
    console.log(k.padEnd(34), "bones", all.size, "non-zero", nz.size, "worst |human - humanoid| =", worst.toFixed(1), "deg");
    if (worst > 8) bad.push([k, rows.filter((r) => Math.abs(r.diff) > 8).slice(0, 6)]);
    ok(worst <= 8, `${k}: every mapped bone within 8 deg of the human rig (worst ${worst.toFixed(1)})`);
  }
  for (const [k, r] of bad) console.log(k, JSON.stringify(r));
  require("fs").writeFileSync(process.env.TABLE || "/tmp/clip-table.json", JSON.stringify(rep));
  // the REAL add-a-clip path on a shot-pack rig (library:false, with its own rot.* tracks): the clip must own the limbs while it plays
  const own = await mods(p, async (M, st) => {
    const S = await import("/src/rig/skeleton.ts"), SRm = await import("/src/core/sr.ts"); const SR = SRm.SR || SRm.default;
    const walk = Object.values(SR.ANIMS).find((q) => q.n === "Walk").id, res = {};
    for (const nm of ["auc", "thaA", "kid1"]) {
      const L0 = st.getState().project.layers.find((l) => l.name === nm); st.setState({ selection: L0.id, time: 0 });
      st.getState().addClip("anim", walk);
      const L = st.getState().project.layers.find((l) => l.name === nm), t = L.clips[0].dur * 0.4;
      const A = S.fk(L, t, undefined, false), L2 = JSON.parse(JSON.stringify(L)); for (const k of Object.keys(L2.tracks)) if (k.startsWith("rot.")) L2.tracks[k] = L2.tracks[k].map((q) => ({ ...q, v: q.v + 37 }));
      const B = S.fk(L2, t, undefined, false); let worst = 0, mapped = 0;
      for (const bn of L.skeleton.bones) if (S.humanoidJoints(bn.name)) { mapped++; worst = Math.max(worst, Math.abs(A[bn.id].rot - B[bn.id].rot)); }
      res[nm] = { library: L.skeleton.library, clipOwns: L.skeleton.clipOwns, mapped, worst: +worst.toFixed(3), packTracks: Object.keys(L.tracks).filter((k) => k.startsWith("rot.")).length };
    }
    return res;
  });
  for (const [k, v] of Object.entries(own)) ok(v.library && v.clipOwns && v.worst < 0.01 && v.packTracks > 0, `${k}: added clip turns the library on and the pack's own ${v.packTracks} rot tracks no longer fight it (change 37 deg -> ${v.worst} deg on ${v.mapped} bones)`);
  await done(b);
})();
