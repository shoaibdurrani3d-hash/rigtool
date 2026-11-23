// Rig builders for the 14M browser checks, run INSIDE the page (they are passed through mods()).
// "old17": a saved project from before 14J: ONE Torso bone (17 bones), whole-limb art bound rigidly to the shin, library: false (shot packs).
// "fresh": what "Rig my art" > Create (Humanoid free) makes now. "alias": a skeleton drawn by hand with snake_case names, one bone per leg.
exports.buildRig = async function (M, st, a) {
  const svg = await (await fetch("/examples/assets/humanoid-felix.svg")).text();
  const pr = M.project.newProject();
  const r = M.project.newRigLayer(pr, M.svg.importSvg(svg, { split: M.bones.splitGroup }), "F", "front");
  const J = r.joints;
  const nid = (() => { let i = 0; return () => "bo" + a.kind + i++; })();
  if (a.kind === "fresh") { r.skeleton = { bones: M.skel.humanoidFromJoints(J) }; M.skel.autoBind(r.parts, r.skeleton.bones); }
  if (a.kind === "old17") {
    const mk = (name, parent, p, q, extra = {}) => ({ id: nid(), name, parent, head: J[p], tail: J[q], ...extra });
    const B = [];
    const torso = mk("Torso", null, "hip", "chest"); B.push(torso);
    const neck = mk("Neck", torso.id, "chest", "neck"); B.push(neck); B.push(mk("Head", neck.id, "neck", "headTop"));
    for (const s of ["R", "L"]) {
      const sh = mk("Shoulder " + s, torso.id, "chest", "shoulder" + s); B.push(sh);
      const u = mk("Arm " + s + " 1", sh.id, "shoulder" + s, "elbow" + s); B.push(u);
      const lo = mk("Arm " + s + " 2", u.id, "elbow" + s, "wrist" + s, { ik: 2 }); B.push(lo); B.push(mk("Hand " + s, lo.id, "wrist" + s, "hand" + s));
      const th = mk("Leg " + s + " 1", torso.id, "hip" + s, "knee" + s); B.push(th);
      const sn = mk("Leg " + s + " 2", th.id, "knee" + s, "ankle" + s, { ik: 2 }); B.push(sn); B.push(mk("Foot " + s, sn.id, "ankle" + s, "toe" + s));
    }
    r.skeleton = { bones: B, library: false };
    // the pre-14J binding: every part rigid on the nearest single bone, torso art on the torso
    for (const p of r.parts) { p.mode = "rigid"; }
    const near = (c) => B.reduce((best, b) => { const d = Math.hypot((b.head[0] + b.tail[0]) / 2 - c[0], (b.head[1] + b.tail[1]) / 2 - c[1]); return d < best[0] ? [d, b] : best; }, [1e9, null])[1];
    for (const p of r.parts) { const pts = M.bones.itemPoints(p.items); const c = [pts.reduce((s, q) => s + q[0], 0) / pts.length, pts.reduce((s, q) => s + q[1], 0) / pts.length]; p.bone = (/torso/i.test(p.name) ? torso : near(c)).id; }
  }
  if (a.kind === "alias") {
    const mk = (name, parent, p, q) => ({ id: nid(), name, parent, head: J[p], tail: J[q] });
    const B = []; const torso = mk("torso", null, "hip", "chest"); B.push(torso);
    B.push(mk("head", torso.id, "neck", "headTop"));
    for (const s of ["R", "L"]) {
      const u = mk("upper_arm_" + s, torso.id, "shoulder" + s, "elbow" + s); B.push(u);
      const lo = mk("lower_arm_" + s, u.id, "elbow" + s, "wrist" + s); B.push(lo); B.push(mk("hand_" + s, lo.id, "wrist" + s, "hand" + s));
      const leg = mk("leg_" + s, torso.id, "hip" + s, "ankle" + s); B.push(leg); B.push(mk("foot_" + s, leg.id, "ankle" + s, "toe" + s));
    }
    r.skeleton = { bones: B };
    for (const p of r.parts) { const bn = B.find((b) => b.name.toLowerCase() === p.name.toLowerCase()); p.bone = (bn || torso).id; p.mode = "rigid"; }
  }
  pr.layers.push(r);
  st.setState({ project: pr, time: 0, autoKey: false, selection: r.id, selPart: null });
  if (a.load) st.getState().load(JSON.parse(JSON.stringify(pr)));       // the way an opened .tooner arrives
  if (a.load) st.getState().select(st.getState().project.layers[0].id);
  return st.getState().project.layers[0].id;
};
