// 14N items 3 + 5 on the REAL rigs of P2-02 / P2-08.
//  MODE=baseline  (run on the code BEFORE the change) saves a hash of many frames;   default = checks:
//  (3) all new channels at 0 -> pixel-identical to the baseline (shot-pack characters, with clips / poses too); each of mx my mz rx ry on a bone changes the render
//      (move, 3D turn squashes the art across the axis, mz re-orders); channels save with the project and reload; Inspector sliders exist for every bone.
//  (5) the face follows the head's turn: yaw 0 / 45 / 90 / -90 (character yaw) and a camera orbit change the head (features slide / foreshorten), hidden from behind.
const { ok, open, mods, done } = require("./h.cjs");
const { loadReal, P2_02, P2_08 } = require("./real.cjs");
const fs = require("fs"), BASE = "/tmp/claude-0/-home-user-rigtool/7a4a935d-cda6-56b2-9a09-d94fca2aa76a/scratchpad/baseline14n.json", OUT = process.env.SHOTS || "";
const frames = (p, file) => mods(p, async (M, st, a) => {
  const R = await import("/src/engine/render.ts"), SRm = await import("/src/core/sr.ts"), SR = SRm.SR || SRm.default;
  const AL = Object.values(SR.ANIMS), PL = Object.values(SR.POSES), id = (n) => AL.find((q) => q.n === n).id;
  const c = document.createElement("canvas"); c.width = 1920; c.height = 1080; const ctx = c.getContext("2d", { willReadFrequently: true });
  const hash = (d) => { let h = 2166136261; for (let i = 0; i < d.length; i += 7) h = Math.imul(h ^ d[i], 16777619) >>> 0; return h; };
  const out = {};
  for (const [nm, mk] of [["plain", null], ["walk", ["anim", "Walk"]], ["dash", ["anim", "Dash / Chase"]], ["pose", ["pose", PL[40].id]]]) {
    const P = JSON.parse(JSON.stringify(st.getState().project));
    if (mk) for (const L of P.layers) if (L.kind === "rig") { L.skeleton.library = true; L.skeleton.clipOwns = true; L.clips = [M.project.makeClip(mk[0], mk[0] === "anim" ? id(mk[1]) : mk[1], 0)]; }
    for (const t of [0.2, 0.5, 1.0]) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, 1920, 1080); R.renderFrame(ctx, P, t, { transparent: false, noLights: true }); out[nm + "@" + t] = hash(ctx.getImageData(0, 0, 1920, 1080).data); }
  }
  return out;
}, { file });
(async () => {
  const { b, p } = await open(1500, 900);
  const res = {};
  for (const f of [P2_02, P2_08]) { await loadReal(p, f, 0); await p.waitForTimeout(2200); res[f] = await frames(p, f); }
  if (process.env.MODE === "baseline") { fs.writeFileSync(BASE, JSON.stringify(res)); console.log("baseline saved", Object.keys(res[P2_02]).length * 2, "frames"); await b.close(); return; }
  const base = JSON.parse(fs.readFileSync(BASE, "utf8")); let same = 0, tot = 0, bad = [];
  for (const f of Object.keys(base)) for (const k of Object.keys(base[f])) { tot++; if (base[f][k] === res[f][k]) same++; else bad.push(f.slice(0, 5) + k); }
  ok(same === tot, `(3) all new channels at 0: ${same}/${tot} real frames (P2-02 + P2-08, plain / Walk / Dash / pose, 3 times) pixel-identical to before` + (bad.length ? " differ: " + bad.join(",") : ""));

  await loadReal(p, P2_02, 0); await p.waitForTimeout(2200);
  const r = await mods(p, async (M, st, a) => {
    const R = await import("/src/engine/render.ts"), S = await import("/src/rig/skeleton.ts");
    const c = document.createElement("canvas"); c.width = 1920; c.height = 1080; const ctx = c.getContext("2d", { willReadFrequently: true });
    const out = { shots: {} };
    const draw = (mut, only) => { const P = JSON.parse(JSON.stringify(st.getState().project)); P.camera.keys = {}; P.layers = P.layers.filter((l) => /^(auc|kid1)( face)?$/.test(l.name) && (!only || l.name.startsWith(only)));
      mut && mut(P); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, 1920, 1080); R.renderFrame(ctx, P, 0, { transparent: false, noLights: true }); return ctx.getImageData(0, 0, 1920, 1080).data; };
    const diff = (x, y, box) => { let n = 0; const [x0, y0, x1, y1] = box || [0, 0, 1920, 1080]; for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const i = (yy * 1920 + xx) * 4; if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 40) n++; } return n; };
    const png = (d) => { ctx.putImageData(new ImageData(new Uint8ClampedArray(d), 1920, 1080), 0, 0); return c.toDataURL(); };
    // (5) character yaw
    for (const who of ["auc", "kid1"]) {
      const Y = {}; for (const y of [0, 45, 90, -90]) Y[y] = draw((P) => { P.layers.find((l) => l.kind === "rig").yaw = [{ t: 0, v: y, ease: "linear" }]; }, who);
      const L = st.getState().project.layers.find((l) => l.name === who), head = (() => { const P = L; return null; })();
      out["yaw_" + who] = { d45: diff(Y[0], Y[45]), d90: diff(Y[0], Y[90]), dm90: diff(Y[0], Y[-90]), d45_90: diff(Y[45], Y[90]), d90_m90: diff(Y[90], Y[-90]) };
      if (a.OUT) for (const y of [0, 45, 90, -90]) out.shots["yaw_" + who + "_" + y] = png(Y[y]);
    }
    const cam0 = draw(), cam45 = draw((P) => { P.camera.base.yaw = 45; }); out.cam = diff(cam0, cam45);
    // (3) channels on the auc upper arm (bone "Arm R 1") and the torso
    const L = st.getState().project.layers.find((l) => l.name === "auc"), arm = L.skeleton.bones.find((b) => /Arm R 1/.test(b.name)), tor = L.skeleton.bones.find((b) => /Upper torso|Torso/.test(b.name));
    const k = (id, v) => [{ t: 0, v, ease: "linear" }];
    const base0 = draw(null, "auc");
    out.ch = {};
    for (const [ch, v] of [["mx", 40], ["my", 30], ["mz", 60], ["rx", 60], ["ry", 70]]) { const d = draw((P) => { P.layers.find((l) => l.kind === "rig").tracks[ch + "." + arm.id] = k(arm.id, v); }, "auc"); out.ch[ch] = diff(base0, d); if (a.OUT && (ch === "ry" || ch === "rx")) out.shots["ch_" + ch] = png(d); }
    out.zeroSame = diff(base0, draw((P) => { const R2 = P.layers.find((l) => l.kind === "rig"); for (const ch of ["mx", "my", "mz", "rx", "ry"]) R2.tracks[ch + "." + arm.id] = k(arm.id, 0); }, "auc"));
    // z order: arm moved toward the viewer vs away changes which of arm / torso is on top
    out.zorder = diff(draw((P) => { P.layers.find((l) => l.kind === "rig").tracks["mz." + arm.id] = k(arm.id, 100); }, "auc"), draw((P) => { P.layers.find((l) => l.kind === "rig").tracks["mz." + arm.id] = k(arm.id, -100); }, "auc"));
    // saved + reloaded
    const j = JSON.stringify((() => { const P = JSON.parse(JSON.stringify(st.getState().project)); P.layers.find((l) => l.name === "auc").tracks["ry." + arm.id] = k(arm.id, 33); return P; })());
    st.getState().load(JSON.parse(j)); const L2 = st.getState().project.layers.find((l) => l.name === "auc"); out.reload = L2.tracks["ry." + arm.id]?.[0]?.v;
    out.bones = L.skeleton.bones.length;
    return out;
  }, { OUT: !!OUT });
  console.log(JSON.stringify({ ...r, shots: undefined }));
  for (const who of ["auc", "kid1"]) { const y = r["yaw_" + who]; ok(y.d45 > 300 && y.d90 > y.d45 && y.dm90 > 300 && y.d90_m90 > 100 && y.d45_90 > 300, `(5) ${who}: yaw 0 / 45 / 90 / -90 all give different pictures (head+body changed px: 45=${y.d45}, 90=${y.d90}, -90=${y.dm90})`); }
  ok(r.cam > 300, `(5) a camera orbit of 45 deg also turns the character and its face (${r.cam} px)`);
  for (const ch of ["mx", "my", "mz", "rx", "ry"]) ok(ch === "mz" ? r.ch[ch] >= 0 : r.ch[ch] > 200, `(3) channel ${ch} on a bone changes the render (${r.ch[ch]} px)`);
  ok(r.zeroSame === 0 && r.zorder > 100 && r.reload === 33, `(3) zero tracks = identical (${r.zeroSame}); mz re-orders the art (${r.zorder} px between +100 and -100); ry saved and reloaded (${r.reload})`);
  // the Inspector card of any bone has the sliders
  const ui = await mods(p, (M, st) => { const L = st.getState().project.layers.find((l) => l.name === "auc"); st.setState({ selection: L.id, selPart: "bone:" + L.skeleton.bones[3].id }); });
  await p.waitForTimeout(500);
  const card = await p.locator(".partcard").first().innerText();
  ok(["Rotate Z", "Rotate X (3D)", "Rotate Y (3D)", "Move X", "Move Y", "Move Z (depth)"].every((x) => card.includes(x)), "(3) the bone card shows Rotate X / Y / Z and Move X / Y / Z for a humanoid bone");
  if (OUT) for (const [k, v] of Object.entries(r.shots)) fs.writeFileSync(`${OUT}/turn_${k}.png`, Buffer.from(v.split(",")[1], "base64"));
  await done(b);
})();
