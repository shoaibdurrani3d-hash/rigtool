// V5.1 3D Motion on the main canvas (TOONER2_FEATURE_PLAN.md section 9 "V5.1 plan", mockup m13; owner 2026-12-06: no window, the widget
// on the canvas, the settings in the right sidebar, the main timeline; motions as bands; keyable 3D camera; pose with the widget; motion
// record of bone drags). SHOTDIR = screenshots (DSF=2 for sharp ones).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOTDIR;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
// a little BVH (Y up, facing +Z): the hips turn 90 degrees over 2 s, the legs swing
function bvh(n) {
  const J = (name, off, body) => `JOINT ${name}\n{\nOFFSET ${off}\nCHANNELS 3 Zrotation Xrotation Yrotation\n${body}}\n`, end = (off) => `End Site\n{\nOFFSET ${off}\n}\n`;
  const arm = (sd, x) => J(`${sd}Shoulder`, `${x * 6} 12 0`, J(`${sd}Arm`, `${x * 10} 0 0`, J(`${sd}ForeArm`, "0 -28 0", J(`${sd}Hand`, "0 -25 0", end("0 -8 0")))));
  const leg = (sd, x) => J(`${sd}UpLeg`, `${x * 9} -2 0`, J(`${sd}Leg`, "0 -42 0", J(`${sd}Foot`, "0 -42 0", J(`${sd}ToeBase`, "0 -4 12", end("0 0 6")))));
  let h = `HIERARCHY\nROOT Hips\n{\nOFFSET 0 90 0\nCHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation\n${J("Spine", "0 10 0", J("Spine1", "0 25 0", J("Neck", "0 15 0", J("Head", "0 8 0", end("0 18 0"))) + arm("Left", 1) + arm("Right", -1)))}${leg("Left", 1)}${leg("Right", -1)}}\nMOTION\nFrames: ${n}\nFrame Time: 0.0333333\n`;
  for (let f = 0; f < n; f++) { const v = [0, 90, 0, 0, 0, (90 * f) / (n - 1)]; for (let k = 0; k < 12; k++) v.push(0, 0, 0); const s = 25 * Math.sin(f / 5); v.push(0, s, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -s, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0); h += v.join(" ") + "\n"; }
  return h;
}
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "t2v51-")), bfile = path.join(dir, "turn_walk.bvh"); fs.writeFileSync(bfile, bvh(61));
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: Number(process.env.DSF || 1) }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "object"); localStorage.removeItem("t2.m3mine"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { if (SHOT) await p.screenshot({ path: `${SHOT}/v51-${n}.png` }); };
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#ece6d8" }, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: { fps: 24, frames: 150, tracks: {} }, world: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await p.click(".char-new"); await p.click(".ced-stick"); await p.click(".ced-done"); await wait(300);
  const cid = await S(() => { const a = window.__t2.useApp.getState(), ch = Object.values(a.doc.scene.nodes).find((q) => q.extra && q.extra.rig); a.select([ch.id]); a.setView({ cx: ch.t.x + 120, cy: ch.t.y - 160, zoom: 1 }); return ch.id; });
  await p.click('[data-cmode="pose"]'); await p.waitForSelector(".lib-item", { timeout: 15000 });
  // owner 2026-12-12: 3D Motion is no longer opened from Pose > Library (Animation 2D); the old panel stays until Animation 3D replaces it
  const open3D = () => S(async (c) => (await import("/src/ui/motion3dPanel.tsx")).open3DMotion([c]), cid);
  const st = () => S((c) => { const a = window.__t2.useApp.getState(), tr = a.doc.scene.anim && a.doc.scene.anim.tracks[c] || {}, r = a.doc.scene.nodes[c].extra.rig; return { view: (tr["rig.view"] || []).map((k) => [k.f, k.v]), keys: Object.keys(tr).length, hist: a.history.past ? a.history.past.length : (a.history.undo || []).length, bands: (r.m3 && r.m3.bands || []).map((q) => [q.name, q.start, q.end, q.o.proj]), cam: (tr["rig.m3cam"] || []).map((k) => [k.f, k.v]), tr: Object.fromEntries(Object.entries(tr).map(([k, v]) => [k, v.length])) }; }, cid);
  const vAt = (s1, f) => { const v = s1.view.filter(([q]) => q <= f).pop(); return v ? v[1] : null; };
  const h0 = (await st()).hist;
  // (1) open: the settings in the RIGHT sidebar, the widget on the main canvas, no second canvas / window
  await open3D(); await p.waitForSelector(".t2-right .m3-side"); await wait(400);
  ok(!!(await p.$(".t2-viewport .m3-wid")) && !(await p.$(".m3-win")) && (await p.$$(".m3-side canvas")).length === 0 && (await p.$$(".m3-wid canvas")).length === 0, "(1) 🎥 3D motion: the settings in the right sidebar, the 3D widget on the main canvas, no window, no second canvas");
  ok((await p.$$(".m3-tabs button")).length === 6 && !!(await p.$(".m3-wid .m3-3d-svg .m3-cam")), "(2) 6 tabs (Motions, Pose, Projection, Motion, Body, Camera); the widget's camera on its ring");
  // (3) pick Walk: live on the main canvas, nothing in the history
  await p.click('.m3-item[data-m3="walk"]'); await wait(500); let s1 = await st();
  ok(s1.view.length > 2 && s1.hist === h0 && !!(await p.$(".m3-sess")) && s1.bands.length === 1, `(3) Walk: live on the canvas (${s1.view.length} view keys, its band shown), nothing in the history`); await shot("1-canvas");
  await p.click(".m3-apply"); await wait(300); s1 = await st();
  ok(s1.hist === h0 + 1 && s1.bands.length === 1 && s1.bands[0][0] === "Walk" && !(await p.$(".m3-sess")), `(4) ✓ Add to timeline: one history step, the band ${JSON.stringify(s1.bands[0])}`);
  await S(() => window.__t2.useApp.setState({ timeline: true })); await wait(300);
  ok((await p.$$('.m3-band')).length === 1, "(5) the band on the character's timeline row");
  // (6) a second motion later on: two bands
  const end1 = s1.bands[0][2]; await S((f) => window.__t2.useApp.getState().setFrame(f), end1 + 6); await wait(150);
  await p.fill(".m3-search", "run"); await wait(200); await p.click('.m3-item[data-m3="run"]'); await wait(400); await p.click(".m3-apply"); await wait(300); s1 = await st();
  ok(s1.bands.length === 2 && s1.bands[1][1] === end1 + 6 && s1.hist === h0 + 2, `(6) Run added at frame ${end1 + 6}: two bands ${JSON.stringify(s1.bands.map((q) => q[0] + " " + q[1] + "-" + q[2]))}`);
  // (7) click the Walk band: its settings come back; Side R re-makes only it
  await p.click('.m3-band >> nth=0'); await wait(400);
  ok(!!(await p.$(".m3-sess")) && /Changing/.test(await p.$eval(".m3-sess", (e) => e.textContent)), "(7) click the Walk band: changing it (settings back in the panel)");
  await p.click('.m3-tabs [data-tab="proj"]'); await wait(100); await p.click('.m3-pchips [data-proj="90"]'); await wait(400); await p.click(".m3-apply"); await wait(300); s1 = await st();
  ok(Math.abs(vAt(s1, 10) - 90) < 1e-6 && Math.abs(vAt(s1, end1 + 12) - 45) < 1e-6 && s1.bands.find((q) => q[0] === "Walk")[3] === 90 && s1.hist === h0 + 3, `(8) Side R: the Walk's views at 90, the Run's still at 45 (one undo: ${s1.hist - h0} steps)`);
  // (9) the keyable 3D camera: keys at 0 and 40 -> the view turns between them
  await S(() => window.__t2.useApp.getState().setFrame(0)); await wait(150); await p.click(".m3-camkey"); await wait(400);
  await S(() => window.__t2.useApp.getState().setFrame(40)); await wait(150); await p.click('.m3-pchips [data-proj="-90"]'); await wait(500); s1 = await st();
  const v20 = vAt(s1, 20), v40 = vAt(s1, 40);
  ok(s1.cam.length === 2 && Math.abs(s1.cam[1][1] + 90) < 1e-6 && v20 < 89 && v20 > -89 && Math.abs(v40 + 90) < 6 && s1.tr["rig.view"] > 30, `(9) 3D camera keyed (${JSON.stringify(s1.cam)}): the Walk's view 90 -> ${Math.round(v20)} (frame 20) -> ${Math.round(v40)} (frame 40), a view key every frame`);
  ok(!!(await p.$$eval(".tlprop, .tl-row", (e) => e.length)) && (await p.$$eval(".t2-timeline", (e) => e[0].textContent.includes("3D camera"))), "(10) the timeline row \"3D camera (projection)\"");
  // (11) the widget: orbit (drag empty space), the camera on the ring
  const sv = await p.locator(".m3-wid .m3-3d-svg").boundingBox();
  const cam0 = await p.$eval(".m3-wid .m3-cam", (e) => e.getAttribute("transform"));
  await p.mouse.move(sv.x + 20, sv.y + 20); await p.mouse.down(); await p.mouse.move(sv.x + 90, sv.y + 20, { steps: 4 }); await p.mouse.up(); await wait(200);
  ok((await p.$eval(".m3-wid .m3-cam", (e) => e.getAttribute("transform"))) !== cam0, "(11) drag the widget's empty space: it orbits");
  await p.click(".m3-home"); await wait(150);
  // (12) pose in the widget (IK): drag the right hand joint -> the arm moves; Auto-key keys it at the playhead
  await S(() => window.__t2.useApp.getState().setFrame(120)); await wait(150);
  await p.click('.m3-tabs [data-tab="pose"]'); await wait(200);
  const ak = await p.$(".m3-side .char-autokey"); if (ak && !(await ak.isChecked())) await ak.click(); await wait(150);
  const arm0 = await S((c) => { const r = window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig; return [r.pose.uaR || 0, (r.fw || {}).uaR || 0, r.pose.faR || 0, (r.fw || {}).faR || 0]; }, cid);
  let jb = await p.locator('.m3-wid .m3-joint[data-j="haR"]').boundingBox(); const hist12 = (await st()).hist;
  await p.mouse.move(jb.x + jb.width / 2, jb.y + jb.height / 2); await p.mouse.down(); await p.mouse.move(jb.x + 30, jb.y - 40, { steps: 6 }); await p.mouse.up(); await wait(300);
  const arm1 = await S((c) => { const r = window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig; return [r.pose.uaR || 0, (r.fw || {}).uaR || 0, r.pose.faR || 0, (r.fw || {}).faR || 0]; }, cid);
  s1 = await st(); const keyed12 = await S((c) => ((window.__t2.useApp.getState().doc.scene.anim.tracks[c]["rig.f.uaR"] || []).some((k) => k.f === 120)), cid);
  ok(arm1.some((v, i) => Math.abs(v - arm0[i]) > 3) && s1.hist === hist12 + 1 && keyed12, `(12) IK in the widget: the hand pulled the arm (${arm0.map(Math.round)} -> ${arm1.map(Math.round)}), keyed at frame 120, one undo`); await shot("2-pose");
  // (13) FK in the widget: the forearm joint turns only the upper arm
  await p.click('.m3-ikfk [data-ik="fk"]'); await wait(100); jb = await p.locator('.m3-wid .m3-joint[data-j="uaL"]').boundingBox();
  const l0 = await S((c) => { const r = window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig; return [r.pose.uaL || 0, (r.fw || {}).uaL || 0, r.pose.faL || 0, (r.fw || {}).faL || 0]; }, cid);
  await p.mouse.move(jb.x + jb.width / 2, jb.y + jb.height / 2); await p.mouse.down(); await p.mouse.move(jb.x + 30, jb.y - 20, { steps: 6 }); await p.mouse.up(); await wait(300);
  const l1 = await S((c) => { const r = window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig; return [r.pose.uaL || 0, (r.fw || {}).uaL || 0, r.pose.faL || 0, (r.fw || {}).faL || 0]; }, cid);
  ok((Math.abs(l1[0] - l0[0]) > 2 || Math.abs(l1[1] - l0[1]) > 2) && Math.abs(l1[2] - l0[2]) < 1e-6 && Math.abs(l1[3] - l0[3]) < 1e-6, `(13) FK in the widget: the upper arm L turned (${l0.slice(0, 2).map(Math.round)} -> ${l1.slice(0, 2).map(Math.round)}), the forearm kept its angles`);
  await p.click('.m3-ikfk [data-ik="ik"]');
  // (14) Copy / Paste pose
  await p.click(".m3-copy"); await S(() => window.__t2.useApp.getState().setFrame(130)); await wait(150); await p.click(".m3-paste"); await wait(200);
  const pasted = await S((c) => { const r = window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig; return (r.fw || {}).uaR || 0; }, cid);
  ok(Math.abs(pasted - arm1[1]) < 1e-6, "(14) Copy pose at 120, Paste at 130: the same arm");
  // (15) Motion record with the widget: hold the hand while it plays -> the arm keyed every frame (then thinned), one undo
  if (await p.isChecked(".m3-recloop")) await p.click(".m3-recloop"); if (await p.isChecked(".m3-countin")) await p.click(".m3-countin");
  await p.click('.m3-recrate button >> nth=1'); await S(() => window.__t2.useApp.getState().setFrame(60)); await wait(150);
  const fa = () => S((c) => Object.fromEntries((window.__t2.useApp.getState().doc.scene.anim.tracks[c]["rig.f.faR"] || []).map((k) => [k.f, k.v])), cid);
  const hist15 = (await st()).hist, k0 = await fa();
  await p.click(".m3-rec-btn"); await wait(100); jb = await p.locator('.m3-wid .m3-joint[data-j="haR"]').boundingBox();
  await p.mouse.move(jb.x + jb.width / 2, jb.y + jb.height / 2); await p.mouse.down();
  for (let i = 0; i < 10; i++) { await p.mouse.move(jb.x + jb.width / 2 + 25 * Math.sin(i / 2), jb.y + jb.height / 2 - 20 * Math.cos(i / 2), { steps: 2 }); await wait(80); }
  await p.mouse.up(); await wait(150); const fr15 = await S(() => window.__t2.useApp.getState().frame); await p.evaluate(() => { const q = document.querySelector(".m3-recstop"); if (q) q.click(); }); await wait(300);
  const k1 = await fa(), changed = Object.keys(k1).filter((f) => +f >= 60 && +f <= fr15 && Math.abs((k0[f] ?? 1e9) - k1[f]) > 0.5).length;
  ok(fr15 > 64 && changed >= 3 && (await st()).hist === hist15 + 1, `(15) ● Record (0.5×): the timeline played 60 -> ${fr15}; holding the hand in the widget re-keyed the arm (${changed} forearm keys changed, thinned by Reduce); one undo`);
  // (16) Motion record on the canvas: the Bones tool drag is recorded too
  const hist16 = (await st()).hist; await p.click('.m3-recrate button >> nth=0'); await S(() => window.__t2.useApp.getState().setFrame(20)); await wait(150);
  await p.click(".m3-rec-btn"); await wait(80);
  const tipC = await S(async (c) => { const [bt, vp] = await Promise.all([import("/src/ui/boneTool.ts"), import("/src/ui/Viewport.tsx")]); const L = bt.boneLines(window.__t2.useApp.getState().doc.scene, c).find((q) => q.id === "faL"); return vp.worldToClient(L.t[0], L.t[1]); }, cid);
  await p.mouse.move(tipC[0], tipC[1]); await p.mouse.down(); for (let i = 0; i < 10; i++) { await p.mouse.move(tipC[0] + 30 * Math.sin(i / 3), tipC[1] - 25, { steps: 2 }); await wait(60); } await p.mouse.up(); await wait(100); await p.evaluate(() => { const q = document.querySelector(".m3-recstop"); if (q) q.click(); }); await wait(300);
  const ck = await S((c) => { const T = window.__t2.useApp.getState().doc.scene.anim.tracks[c]; return ((T["rig.r.faL"] || []).concat(T["rig.f.faL"] || [])).filter((k) => k.f > 20 && k.f < 60).length; }, cid);
  ok(ck > 2 && (await st()).hist === hist16 + 1, `(16) ● Record + a bone drag on the canvas: the forearm L keyed while it played (${ck} keys), one undo`); await shot("3-record");
  // (17) a BVH: import -> Mine, its turn becomes the view (camera keys off first: Remove them)
  await S((c) => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, tr = { ...sc.anim.tracks[c] }; delete tr["rig.m3cam"]; a.setScene({ ...sc, anim: { ...sc.anim, tracks: { ...sc.anim.tracks, [c]: tr } } }, "test: no camera keys"); a.setFrame(0); }, cid);
  await p.click('.m3-tabs [data-tab="motions"]'); await wait(100); await p.setInputFiles(".m3-file", bfile); await p.waitForSelector('.m3-srctab [data-src="mine"].on'); await wait(500);
  const msg = await p.$eval(".m3-msg", (e) => e.textContent); s1 = await st(); const vs = s1.view.filter(([f]) => f > 4 && f < 50).map(([, v]) => v);
  ok(/every joint found/.test(msg) && Math.max(...vs) - Math.min(...vs) > 40, `(17) Import BVH: "${msg}"; its turn moves the view ${Math.round(Math.min(...vs))}..${Math.round(Math.max(...vs))}°`);
  await p.click(".m3-cancel"); await wait(200);
  // (18) remove a band: open the Run band, ✕ Remove -> its keys go, one undo
  const hist18 = (await st()).hist; await p.click('.m3-band >> nth=1'); await wait(400); await p.click(".m3-remove"); await wait(300); s1 = await st();
  ok(s1.bands.length === 1 && s1.hist === hist18 + 1, `(18) ✕ Remove the Run band: ${s1.bands.length} band left, one undo`);
  // (19) leave: Esc / ✕ - the scene list is back
  await p.click(".m3-close"); await wait(250);
  ok(!(await p.$(".m3-side")) && !(await p.$(".m3-wid")) && !!(await p.$(".t2-right .t2-props")), "(19) ✕ leaves 3D Motion: the widget and the panel go, the scene list / properties are back");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
