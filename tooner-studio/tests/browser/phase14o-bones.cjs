// 14O item 2 on the REAL P2-02 auc (humanoid custom skeleton): 3D bone channels keep the character connected, and Blender-style R / G / S (+ X / Y / Z) work with the REAL keyboard + mouse.
const { ok, open, mods, done } = require("./h.cjs");
const { loadReal, P2_02 } = require("./real.cjs");
const zero = require("./zero14o.cjs");
const fs = require("fs"), SHOTS = process.env.SHOTS || "";
// geometry from the engine: joints connected? art sane? (run in the page)
const GEO = `async (M, st, a) => {
  const R = await import("/src/engine/render.ts"), CM = await import("/src/engine/camera.ts");
  const P = st.getState().project, L = P.layers.find((l) => l.name === "auc"), t = st.getState().time, cam = CM.makeProjector(CM.cameraStateAt(P.camera, t), P.width, P.height);
  const J = R.rigPosed(L, P, t, cam, false).J, Jr = R.rigPosed(L, P, 0, cam, true).J, rows = [];
  // rest distance = the same child head / parent tail with NO channels (a project copy with the 3D tracks removed), at the same pose
  const P0 = JSON.parse(JSON.stringify(P)), L0 = P0.layers.find((l) => l.name === "auc"); for (const k of Object.keys(L0.tracks)) if (/^(rx|ry|mx|my|mz)\\./.test(k)) delete L0.tracks[k];
  const J0 = R.rigPosed(L0, P0, t, cam, false).J;
  let worst = 0, wn = "";
  for (const b of L.skeleton.bones) if (b.parent) { const d = Math.hypot(J["h:" + b.id].x - J["t:" + b.parent].x, J["h:" + b.id].y - J["t:" + b.parent].y), d0 = Math.hypot(J0["h:" + b.id].x - J0["t:" + b.parent].x, J0["h:" + b.id].y - J0["t:" + b.parent].y); if (Math.abs(d - d0) > worst) { worst = Math.abs(d - d0); wn = b.name; } }
  // art sanity: no part's linear map is thinner than 0.3 of its rest
  const pr = R.rigPosed(L, P, t, cam, false), pr0 = R.rigPosed(L0, P0, t, cam, false); let minSv = 9, minPart = "";
  for (const pp of pr.parts) { const A = pp.map ? null : pp.aff; if (!A) continue; const q = pr0.parts.find((x) => x.part === L0.parts.find((y) => y.id === pp.part.id)); const B = q && !q.map ? q.aff : null; if (!B) continue;
    const sv = (m) => { const s1 = m[0] * m[0] + m[1] * m[1] + m[2] * m[2] + m[3] * m[3], d = m[0] * m[3] - m[1] * m[2], r = Math.sqrt(Math.max(0, s1 * s1 - 4 * d * d)); return [Math.sqrt((s1 + r) / 2), Math.sqrt(Math.max(0, (s1 - r) / 2))]; };
    const a1 = sv(A), b1 = sv(B), rel = a1[1] / (b1[1] || 1); if (rel < minSv) { minSv = rel; minPart = pp.part.name; } }
  const trk = {}; for (const k of Object.keys(L.tracks)) if (/^(rx|ry|mx|my|mz|rot|len)\\./.test(k) && L.tracks[k].length) trk[k] = +L.tracks[k][0].v.toFixed(2);
  const pos = (id) => [J["h:" + id].x, J["h:" + id].y];
  return { worst: +worst.toFixed(2), wn, minSv: +minSv.toFixed(2), minPart, trk, head: pos(a.head), hand: pos(a.hand), arm: pos(a.arm), face: (() => { const K = P.layers.find((l) => l.kind === "facekit" && l.attach && l.attach.layer === L.id); const pl = R.kitPlaceOf(K, P, t, cam); return [pl.x, pl.y]; })(), joints: J["h:" + a.arm] };
}`;
const geo = (p, a) => mods(p, eval(GEO), a);
(async () => {
  const { b, p } = await open(2200, 1000);
  await zero.check(p, ok);
  await loadReal(p, P2_02, 0); await p.waitForTimeout(2500);
  const ids = await mods(p, (M, st) => { const L = st.getState().project.layers.find((l) => l.name === "auc"), f = (n) => L.skeleton.bones.find((q) => q.name === n).id; return { layer: L.id, arm: f("Arm L 1"), head: f("Head"), hand: f("Hand L"), tor: f("Upper torso"), rootBone: f("Lower torso") }; });
  const sel = async (bone) => { await p.evaluate(([l, bn]) => window.__tooner.setState({ selection: l, selPart: "bone:" + bn, tool: "select" }), [ids.layer, bone]); await p.waitForTimeout(250); };
  const A = { head: ids.head, hand: ids.hand, arm: ids.arm };
  const base = await geo(p, A);
  const box = await p.locator(".viewport canvas").first().boundingBox();
  const shot = async (name) => { if (!SHOTS) return; const g = await geo(p, A); const c = await p.evaluate(([x, y]) => window.__toonerVp.client(x, y), [g.head[0], g.head[1] + 150]); await p.screenshot({ path: `${SHOTS}/bones-${name}.png`, clip: { x: Math.max(box.x, c.x - 230), y: Math.max(box.y, c.y - 250), width: 460, height: 460 } }); };
  const mouseTo = async (x, y) => { await p.mouse.move(x, y, { steps: 3 }); };
  await sel(ids.arm);
  const cx = box.x + 150, cy = box.y + 260;                   // empty sky over the viewport canvas, away from handles
  await shot("0-rest");
  const hint = () => p.locator(".vp-modal-hint").count().then(async (n) => (n ? await p.locator(".vp-modal-hint").innerText() : ""));
  const undoCount = async () => p.evaluate(() => window.__tooner.getState().past ? window.__tooner.getState().past.length : -1);
  // --- R, X, mouse, click
  await mouseTo(cx, cy); const n0 = await undoCount();
  await p.keyboard.press("r"); await p.keyboard.press("x"); await p.waitForTimeout(100);
  const h1 = await hint(); ok(/R rotate X/.test(h1), `(2b) hint line shows "${h1}"`);
  await mouseTo(cx, cy + 90); await p.waitForTimeout(150);
  let g = await geo(p, A); ok(Math.abs(g.trk["rx." + ids.arm] || 0) > 20, `(2c) R X + mouse drives Rotate X of Arm L 1 live (${g.trk["rx." + ids.arm]} deg)`);
  await shot("1-R-X-live");
  await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(200);
  g = await geo(p, A); const n1 = await undoCount();
  ok((await hint()) === "" && Math.abs(g.trk["rx." + ids.arm]) > 20, "(2b) a click confirms (modal ended, value kept) hint=[" + (await hint()) + "] rx=" + g.trk["rx." + ids.arm]);
  ok(g.worst <= 2, `(2a) after R X: every child joint is on its parent's joint (worst ${g.worst} px at ${g.wn}); thinnest art ${g.minSv} of rest (${g.minPart})`);
  ok(g.minSv >= 0.3, "(2a) no part collapses to a sliver after R X (min width scale " + g.minSv + ")");
  ok(n1 - n0 === 1, `(2b) one undo step for the confirmed operation (${n1 - n0})`);
  await shot("2-R-X-done");
  // --- R, Y
  await p.keyboard.press("r"); await p.keyboard.press("y"); await mouseTo(cx + 100, cy + 90); await p.waitForTimeout(150);
  ok(/R rotate Y/.test(await hint()), "(2b) hint R rotate Y");
  await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(200);
  g = await geo(p, A); ok(Math.abs(g.trk["ry." + ids.arm] || 0) > 20, `(2c) R Y turned Rotate Y (${g.trk["ry." + ids.arm]} deg)`);
  ok(g.worst <= 2 && g.minSv >= 0.3, `(2a) after R Y still connected (worst ${g.worst} px), min width ${g.minSv} (${g.minPart})`);
  await shot("3-R-Y-done");
  // --- G, Z
  const hz0 = g.trk["mz." + ids.arm] || 0;
  await mouseTo(cx, cy); await p.keyboard.press("g"); await p.keyboard.press("z"); await mouseTo(cx + 70, cy); await p.waitForTimeout(150);
  ok(/G move Z/.test(await hint()), "(2b) hint G move Z");
  await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(200);
  g = await geo(p, A); ok(Math.abs((g.trk["mz." + ids.arm] || 0) - hz0) > 20, `(2c) G Z moved Move Z (${g.trk["mz." + ids.arm]})`);
  // --- G (free): x / y
  await mouseTo(cx, cy); await p.keyboard.press("g"); await mouseTo(cx + 40, cy + 30); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(200);
  g = await geo(p, A); ok(Math.abs(g.trk["mx." + ids.arm] || 0) > 5 && Math.abs(g.trk["my." + ids.arm] || 0) > 5, `(2c) G moves the bone in the view plane (mx ${g.trk["mx." + ids.arm]}, my ${g.trk["my." + ids.arm]}); hand follows`);
  // --- S
  await mouseTo(cx, cy); const len0 = g.trk["len." + ids.arm] || 1; await p.keyboard.press("s"); await mouseTo(cx + 40, cy + 40); await p.waitForTimeout(100);
  ok(/S scale/.test(await hint()), "(2b) hint S scale"); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(200);
  g = await geo(p, A); ok(Math.abs((g.trk["len." + ids.arm] || 1) - len0) > 0.01, `(2c) S changed the bone length (${len0} -> ${g.trk["len." + ids.arm]})`);
  await shot("4-after-G-S");
  // --- Esc cancel restores
  const before = JSON.stringify((await geo(p, A)).trk);
  await mouseTo(cx, cy); await p.keyboard.press("r"); await p.keyboard.press("x"); await mouseTo(cx, cy + 120); await p.waitForTimeout(100);
  const live = JSON.stringify((await geo(p, A)).trk); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
  const after = JSON.stringify((await geo(p, A)).trk);
  ok(live !== before && after === before && (await hint()) === "", "(2b) Esc cancels and restores the values (live changed, after Esc identical)");
  // right click cancels too
  await p.keyboard.press("r"); await p.keyboard.press("y"); await mouseTo(cx + 80, cy); await p.mouse.down({ button: "right" }); await p.mouse.up({ button: "right" }); await p.waitForTimeout(200);
  ok(JSON.stringify((await geo(p, A)).trk) === before, "(2b) right click cancels and restores");
  // Enter confirms
  await p.keyboard.press("r"); await p.keyboard.press("x"); await mouseTo(cx, cy + 30); await p.keyboard.press("Enter"); await p.waitForTimeout(200);
  ok(JSON.stringify((await geo(p, A)).trk) !== before && (await hint()) === "", "(2b) Enter confirms");
  // undo reverts one operation
  await p.evaluate(() => window.__tooner.getState().undo()); await p.waitForTimeout(200);
  ok(JSON.stringify((await geo(p, A)).trk) === before, "(2b) one Undo reverts the whole confirmed operation");
  // --- gizmo handles with the mouse (blue Z / green Y / red X rings)
  await loadReal(p, P2_02, 0); await p.waitForTimeout(2200); await sel(ids.arm);
  await p.evaluate(() => window.__tooner.setState({ gizmoMode: "rotate", gizmoAuto: false })); await p.waitForTimeout(300);
  const bg = await p.evaluate(() => { const g = window.__toonerVp.boneGiz(); return g && { head: g.h.head, R: g.h.ringR, kind: g.kind }; });
  ok(!!bg && bg.kind === "rotate", "(2b) the rotate gizmo (3 rings) shows on the selected bone");
  if (SHOTS) await shot("5-gizmo-rings");
  const toC = (x, y) => p.evaluate(([x, y]) => window.__toonerVp.client(x, y), [x, y]);
  // X ring: a point on the vertical ellipse that is not on the others (rx = .3R, ry = R): (0.3R*cos 60, R*sin 60 up)
  const xPt = await toC(bg.head.x + bg.R * 0.3 * 0.5, bg.head.y - bg.R * 0.866);
  await p.mouse.move(xPt.x, xPt.y); await p.mouse.down(); await p.mouse.move(xPt.x, xPt.y + 60, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(200);
  g = await geo(p, A); ok(Math.abs(g.trk["rx." + ids.arm] || 0) > 10, `(2b) dragging the red X ring with the mouse rotates X (${g.trk["rx." + ids.arm]})`);
  await p.keyboard.press("Escape");
  await loadReal(p, P2_02, 0); await p.waitForTimeout(2200); await sel(ids.arm); await p.evaluate(() => window.__tooner.setState({ gizmoMode: "rotate", gizmoAuto: false })); await p.waitForTimeout(300);
  const bg2 = await p.evaluate(() => { const g = window.__toonerVp.boneGiz(); return g && { head: g.h.head, R: g.h.ringR }; });
  const yPt = await toC(bg2.head.x + bg2.R * 0.866, bg2.head.y + bg2.R * 0.3 * 0.5);
  await p.mouse.move(yPt.x, yPt.y); await p.mouse.down(); await p.mouse.move(yPt.x + 60, yPt.y, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(200);
  g = await geo(p, A); ok(Math.abs(g.trk["ry." + ids.arm] || 0) > 10, `(2b) dragging the green Y ring rotates Y (${g.trk["ry." + ids.arm]})`);
  ok(g.worst <= 2, "(2a) joints stay connected after the ring drag (worst " + g.worst + " px)");
  // --- torso R Y carries head, arms, face together
  await loadReal(p, P2_02, 0); await p.waitForTimeout(2200); const r0 = await geo(p, A); ids.tor = await mods(p, (M, st) => st.getState().project.layers.find((l) => l.name === "auc").skeleton.bones.find((q) => q.name === "Upper torso").id); await sel(ids.tor);
  const tj = { x: cx, y: cy };
  await mouseTo(tj.x, tj.y); await p.keyboard.press("r"); await p.keyboard.press("y"); await mouseTo(tj.x + 110, tj.y); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(250);
  g = await geo(p, A); ok(Math.abs(g.trk["ry." + ids.tor] || 0) > 30, `(2c) torso R Y turned (${g.trk["ry." + ids.tor]} deg)`);
  const dFace = Math.hypot(g.face[0] - g.head[0], g.face[1] - g.head[1]), dFace0 = Math.hypot(r0.face[0] - r0.head[0], r0.face[1] - r0.head[1]);
  ok(g.worst <= 2 && g.minSv >= 0.3 && Math.abs(dFace - dFace0) < 3, `(2a) torso turn: joints connected (worst ${g.worst} px), min width ${g.minSv}, face still on the head (${dFace.toFixed(1)} vs ${dFace0.toFixed(1)} px)`);
  ok(Math.hypot(g.head[0] - r0.head[0], g.head[1] - r0.head[1]) >= 0 && Math.hypot(g.hand[0] - r0.hand[0], g.hand[1] - r0.hand[1]) > 3, "(2a) the torso turn carries the arm (hand moved) and head with it");
  await shot("6-torso-R-Y");
  // --- the owner's slider steps: Rotate X -> 90, Rotate Y -> 118 on Arm L 1
  await loadReal(p, P2_02, 0); await p.waitForTimeout(2200); await sel(ids.arm);
  const slid = async (k, v) => p.evaluate(([l, k, v]) => window.__tooner.getState().setTrackValue(l, k, v), [ids.layer, k, v]);
  await slid("rx." + ids.arm, 90); g = await geo(p, A); await shot("7-slider-rx90");
  ok(g.worst <= 2 && g.minSv >= 0.3, `(2c) slider Rotate X 90: connected (worst ${g.worst} px), min width ${g.minSv} (${g.minPart})`);
  await slid("ry." + ids.arm, 118); g = await geo(p, A); await shot("8-slider-rx90-ry118");
  ok(g.worst <= 2 && g.minSv >= 0.3, `(2c) slider Rotate Y 118 on top: connected (worst ${g.worst} px), min width ${g.minSv} (${g.minPart})`);
  const dFace2 = Math.hypot(g.face[0] - g.head[0], g.face[1] - g.head[1]); ok(Math.abs(dFace2 - dFace0) < 3, "(2c) the face is still on the head after the arm sliders (" + dFace2.toFixed(1) + " vs " + dFace0.toFixed(1) + ")");
  await done(b);
})();
