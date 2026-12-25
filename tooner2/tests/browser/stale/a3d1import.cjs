// 3D-1 (Cartoon Animator's Import 3D Motion; replaces c20motion3d's V5.1 widget + sidebar test): Pose › Animation 3D (grid: click / drag
// onto the character = the window, LINKED), the window (3D view + tools, Link, playback, mark in / out, Projection presets + auto angle,
// Motion group, Body / Hand tabs, fix chips, Apply to Timeline), bands (change / remove), the keyable 3D camera, posing in the 3D view,
// copy / paste, Motion record, BVH import, the guide.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
function bvh(n) {      // a little BVH (Y up, facing +Z): the hips turn 180 degrees, the legs swing
  const J = (name, off, body) => `JOINT ${name}\n{\nOFFSET ${off}\nCHANNELS 3 Zrotation Xrotation Yrotation\n${body}}\n`, end = (off) => `End Site\n{\nOFFSET ${off}\n}\n`;
  const arm = (sd, x) => J(`${sd}Shoulder`, `${x * 6} 12 0`, J(`${sd}Arm`, `${x * 10} 0 0`, J(`${sd}ForeArm`, "0 -28 0", J(`${sd}Hand`, "0 -25 0", end("0 -8 0")))));
  const leg = (sd, x) => J(`${sd}UpLeg`, `${x * 9} -2 0`, J(`${sd}Leg`, "0 -42 0", J(`${sd}Foot`, "0 -42 0", J(`${sd}ToeBase`, "0 -4 12", end("0 0 6")))));
  let h = `HIERARCHY\nROOT Hips\n{\nOFFSET 0 90 0\nCHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation\n${J("Spine", "0 10 0", J("Spine1", "0 25 0", J("Neck", "0 15 0", J("Head", "0 8 0", end("0 18 0"))) + arm("Left", 1) + arm("Right", -1)))}${leg("Left", 1)}${leg("Right", -1)}}\nMOTION\nFrames: ${n}\nFrame Time: 0.0333333\n`;
  for (let f = 0; f < n; f++) { const v = [0, 90, 0, 0, 0, (180 * f) / (n - 1)]; for (let k = 0; k < 12; k++) v.push(0, 0, 0); const s = 25 * Math.sin(f / 5); v.push(0, s, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -s, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0); h += v.join(" ") + "\n"; }
  return h;
}
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "t2a3d-")), bfile = path.join(dir, "turn_walk.bvh"); fs.writeFileSync(bfile, bvh(61));
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "object"); localStorage.removeItem("t2.m3mine"); localStorage.removeItem("t2.editorWins.v2"); localStorage.setItem("t2.poseTab", "2d"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), W = '[data-editor="m3d"]';
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#ece6d8" }, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: { fps: 24, frames: 150, tracks: {} }, world: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await p.click(".char-new"); await p.click(".ced-stick"); await p.click(".ced-done"); await wait(300);
  const cid = await S(() => { const a = window.__t2.useApp.getState(), ch = Object.values(a.doc.scene.nodes).find((q) => q.extra && q.extra.rig); a.select([ch.id]); a.setView({ cx: ch.t.x + 120, cy: ch.t.y - 160, zoom: 1 }); return ch.id; });
  // 3D-4: Apply to Timeline puts down a motion CLIP (anim.mclips) instead of keys + a band: "bands" = the character's clips, "view" = the view
  // it shows at each frame (clips + keys), "nk" = tracks + the clips' own values
  const st = () => S(async (c) => { const A = await import("/src/core/anim.ts"), MC = await import("/src/core/motionClips.ts"), a = window.__t2.useApp.getState(), sc = a.doc.scene, tr = sc.anim && sc.anim.tracks[c] || {}, cl = MC.mclipsOf(sc, c).sort((x, y) => x.at - y.at), view = [];
    for (let f = 0; f <= (sc.anim ? sc.anim.frames : 0); f++) view.push([f, A.poseNode(sc, sc.nodes[c], f).extra.rig.view]);
    return { view, hist: a.history.past ? a.history.past.length : (a.history.undo || []).length, bands: cl.map((q) => [q.name, q.at, MC.mend(q), q.o ? q.o.proj : 0]), cam: (tr["rig.m3cam"] || []).map((k) => [k.f, k.v]), nk: Object.keys(tr).length + cl.reduce((n, q) => n + Object.keys(q.keys).length, 0) }; }, cid);
  const M3 = () => S(async () => { const m = (await import("/src/ui/motion3dPanel.tsx")).useM3.getState(); return { o: m.o, sess: !!m.sess, isNew: m.sess && m.sess.isNew, range: m.range, src: m.src && (m.src.kind === "lib" ? m.src.anim.id : m.src.clip.name), play: m.play.on, tool: m.v3.tool }; });
  const vAt = (s1, f) => { const v = s1.view.filter(([q]) => q <= f).pop(); return v ? v[1] : null; }, frame = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  const h0 = (await st()).hist;
  // (1) Pose has two tabs; Animation 3D = the 3D motion grid; the old canvas widget is gone
  await p.click('[data-cmode="pose"]'); await p.waitForSelector('[data-ptab2="3d"]'); await p.click('[data-ptab2="3d"]'); await p.waitForSelector(".m3-tile", { timeout: 15000 });
  ok((await p.$$(".m3-tile")).length >= 30 && !(await p.$(".m3-wid")) && !(await p.$(".m3-side")), `(1) Pose › Animation 3D: ${(await p.$$(".m3-tile")).length} motion tiles; no canvas widget / sidebar any more`);
  // (2) click Walk = the window opens linked, live on the canvas (no history), the angle snapped to the character (front = 0)
  await p.click('.m3-tile[data-m3="walk"]'); await p.waitForSelector(`${W} .m3-link.on`, { timeout: 8000 }); await wait(500); let s1 = await st(), m = await M3();
  ok(m.sess && m.src === "walk" && s1.hist === h0 && s1.nk > 10 && m.o.proj === 0 && /auto/.test(await p.textContent(W)), `(2) click Walk: Import 3D Motion opens, 🔗 Link Activated, live (${s1.nk} tracks), nothing in the history, projection auto ${m.o.proj}°`);
  // (3) projection preset 90 + the slider / number follow; ⟲ Rotate in the 3D view turns the camera
  await p.click(`${W} .m3-presets [data-proj="90"]`); await wait(400); s1 = await st();
  ok(Math.abs(vAt(s1, 10) - 90) < 1e-6 && +(await p.inputValue(`${W} .m3-anglen`)) === 90, "(3) preset 90: the walk seen from the side (views 90), the number says 90");
  const sv = await p.locator(`${W} .m3-3d-svg`).boundingBox(); await p.mouse.move(sv.x + 150, sv.y + 60); await p.mouse.down(); await p.mouse.move(sv.x + 100, sv.y + 60, { steps: 5 }); await p.mouse.up(); await wait(400); m = await M3();
  ok(m.o.proj > 105 && m.o.proj < 140, `(3) ⟲ drag the 3D view left: the camera turns, projection ${m.o.proj}°`); await p.click(`${W} .m3-presets [data-proj="45"]`); await wait(300);
  // (4) playback: ▶ plays the motion's frames, ⏸ pauses; ■ back to the start
  await frame(0); await p.click(`${W} [data-m3b="play"]`); await wait(700); const fp = await S(() => window.__t2.useApp.getState().frame); m = await M3(); await p.click(`${W} [data-m3b="play"]`); await wait(100);
  await p.click(`${W} [data-m3b="stop"]`); await wait(100); const fs0 = await S(() => window.__t2.useApp.getState().frame);
  ok(fp > 5 && m.play && fs0 === 0, `(4) ▶ played to frame ${fp}, ⏸ paused, ■ back to ${fs0}`);
  // (5) mark in / out: the band gets shorter
  const r0 = (await M3()).range; await frame(6); await p.click(`${W} [data-m3b="in"]`); await wait(300); await frame(14); await p.click(`${W} [data-m3b="out"]`); await wait(400); m = await M3();
  ok(m.o.mIn > 0 && m.o.mOut > m.o.mIn && m.range[1] - m.range[0] < r0[1] - r0[0], `(5) ⇤ Mark in ${m.o.mIn} / Mark out ⇥ ${m.o.mOut}: on the timeline ${m.range[0]}-${m.range[1]} (was ${r0[0]}-${r0[1]})`);
  await p.click(`${W} [data-m3b="clrmark"]`); await wait(300);
  // (6) Apply to Timeline: one history step, a band, the link off
  await p.click(`${W} .m3-apply`); await wait(300); s1 = await st();
  ok(s1.hist === h0 + 1 && s1.bands.length === 1 && s1.bands[0][0] === "Walk" && !(await p.$(`${W} .m3-link.on`)), `(6) Apply to Timeline: one undo step, the band ${JSON.stringify(s1.bands[0])}, the link off`);
  await S(() => window.__t2.useApp.setState({ timeline: true })); await wait(300); ok((await p.$$(".mc-bar")).length === 1, "(6) the clip on the character's 🎥 Motion row");
  // (7) a second motion later on: click Run in the grid -> linked; Apply -> two bands
  const end1 = s1.bands[0][2]; await frame(end1 + 6); await p.fill(".m3-search", "run"); await wait(200); await p.click('.m3-tile[data-m3="run"]'); await wait(500); await p.click(`${W} .m3-apply`); await wait(300); s1 = await st();
  ok(s1.bands.length === 2 && s1.bands[1][1] === end1 + 6 && s1.hist === h0 + 2, `(7) Run at ${end1 + 6}: ${JSON.stringify(s1.bands.map((q) => q[0] + " " + q[1] + "-" + q[2]))}`);
  // (8) change the Walk band (On the timeline card): Side 90, only it re-made
  await p.click('.m3-bandbtn >> nth=0'); await wait(400); m = await M3(); ok(m.sess && !m.isNew && /Changing/.test(await p.textContent(W)), "(8) click the Walk band: the window changes it");
  await p.click(`${W} .m3-presets [data-proj="90"]`); await wait(400); await p.click(`${W} .m3-apply`); await wait(300); s1 = await st();
  const runP = s1.bands.find((q) => q[0] === "Run")[3]; ok(Math.abs(vAt(s1, 10) - 90) < 1e-6 && Math.abs(vAt(s1, end1 + 12) - runP) < 1e-6 && runP !== 90 && s1.hist === h0 + 3, `(8) Walk at 90, Run still at its own ${runP}° (one undo each: ${s1.hist - h0})`);
  // (9) the keyable 3D camera: ◆ at 0 (90), -90 at 40 -> the view turns between them
  await frame(0); await wait(100); await p.click(`${W} .m3-camkey`); await wait(400); await frame(40); await wait(100); await p.click(`${W} .m3-presets [data-proj="-90"]`); await wait(500); s1 = await st();
  const v20 = vAt(s1, 20), v40 = vAt(s1, 40); ok(s1.cam.length === 2 && v20 < 89 && v20 > -89 && Math.abs(v40 + 90) < 6, `(9) 3D camera keyed ${JSON.stringify(s1.cam)}: view 90 -> ${Math.round(v20)} -> ${Math.round(v40)}`);
  // (10) Body / Hand tabs
  await p.click(`${W} .m3-tabs3 [data-tab="body"]`); await wait(100); const bodyOk = !!(await p.$(`${W} .m3-z`)) && !!(await p.$(`${W} .m3-footrot`)); await p.click(`${W} .m3-tabs3 [data-tab="hand"]`); await wait(100);
  ok(bodyOk && /sprite hands/.test(await p.textContent(`${W} .m3-hand-msg`)), "(10) Body tab: Z axis, Foot Rotation...; Hand tab: the sprite-hands message"); await p.click(`${W} .m3-tabs3 [data-tab="proj"]`);
  // (11) a BVH through 📂 in the window: it turns round -> the fix chip Flip Body; click = on
  await S((c) => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, tr = { ...sc.anim.tracks[c] }; delete tr["rig.m3cam"]; a.setScene({ ...sc, anim: { ...sc.anim, tracks: { ...sc.anim.tracks, [c]: tr } } }, "test: no camera keys"); a.setFrame(0); }, cid);
  await p.setInputFiles(`${W} .m3-file`, bfile); await p.waitForSelector(`${W} .m3-link.on`); await wait(600); m = await M3();
  ok(m.src === "turn_walk" && /every joint found/.test(await p.textContent(`${W} .m3-msg`)) && !!(await p.$(`${W} [data-fix="fx-flip"]`)), `(11) 📂 BVH: linked, "every joint found"; fix chip: ${await p.$$eval(`${W} [data-fix]`, (l) => l.map((q) => q.textContent).join(" | "))}`);
  await p.click(`${W} [data-fix="fx-flip"]`); await wait(300); ok((await M3()).o.flip === true, "(11) click the fix chip: Flip Body on");
  // (12) 🔗 unlink = the character as before (no motion keys of the session), link again = back
  const nLinked = (await st()).nk; await p.click(`${W} .m3-link`); await wait(300); const nOff = (await st()).nk, offSess = (await M3()).sess; await p.click(`${W} .m3-link`); await wait(400);
  ok(!offSess && (await M3()).sess, `(12) 🔗 click: unlinked (session off, tracks ${nLinked} -> ${nOff}); click again: linked`); await p.click(`${W} .m3-cancel`); await wait(200);
  // (13) ✋ Pose in the 3D view (link off): drag the right hand joint (IK) -> the arm moves, one undo
  await frame(120); await p.click(`${W} [data-v3t="pose"]`); await wait(200); const arm0 = await S((c) => { const r = window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig; return [r.pose.uaR || 0, (r.fw || {}).uaR || 0, r.pose.faR || 0, (r.fw || {}).faR || 0]; }, cid);
  let jb = await p.locator(`${W} .m3-joint[data-j="haR"]`).boundingBox(); const hist13 = (await st()).hist;
  await p.mouse.move(jb.x + jb.width / 2, jb.y + jb.height / 2); await p.mouse.down(); await p.mouse.move(jb.x + 30, jb.y - 40, { steps: 6 }); await p.mouse.up(); await wait(300);
  const arm1 = await S((c) => { const r = window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig; return [r.pose.uaR || 0, (r.fw || {}).uaR || 0, r.pose.faR || 0, (r.fw || {}).faR || 0]; }, cid);
  ok(arm1.some((v, i) => Math.abs(v - arm0[i]) > 3) && (await st()).hist === hist13 + 1, `(13) ✋ IK in the 3D view: the hand pulled the arm (${arm0.map(Math.round)} -> ${arm1.map(Math.round)}), one undo`);
  // (14) Copy / Paste pose
  await p.click(".m3-copy"); await frame(130); await wait(100); await p.click(".m3-paste"); await wait(200);
  ok(Math.abs((await S((c) => (window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.fw || {}).uaR || 0, cid)) - arm1[1]) < 1e-6, "(14) Copy pose at 120, Paste at 130");
  // (15) Motion record with the 3D view: hold the hand while it plays -> keyed every frame (thinned), one undo
  if (await p.isChecked(".m3-recloop")) await p.click(".m3-recloop"); if (await p.isChecked(".m3-countin")) await p.click(".m3-countin");
  await p.click(".m3-recrate button >> nth=1"); await frame(60); await wait(100); const fa = () => S((c) => { const T = window.__t2.useApp.getState().doc.scene.anim.tracks[c]; return Object.fromEntries([...(T["rig.f.faR"] || []), ...(T["mfix.rig.f.faR"] || [])].map((k) => [k.f, k.v])); }, cid);      // 3D-4: inside a clip the record keys are fixes on top
  const hist15 = (await st()).hist, k0 = await fa(); await p.click(".m3-rec-btn"); await wait(100); jb = await p.locator(`${W} .m3-joint[data-j="haR"]`).boundingBox();
  await p.mouse.move(jb.x + jb.width / 2, jb.y + jb.height / 2); await p.mouse.down(); for (let i = 0; i < 10; i++) { await p.mouse.move(jb.x + jb.width / 2 + 25 * Math.sin(i / 2), jb.y + jb.height / 2 - 20 * Math.cos(i / 2), { steps: 2 }); await wait(80); }
  await p.mouse.up(); await wait(150); const fr15 = await S(() => window.__t2.useApp.getState().frame); await p.evaluate(() => { const q = document.querySelector(".m3-recstop"); if (q) q.click(); }); await wait(300);
  const k1 = await fa(), changed = Object.keys(k1).filter((f) => +f >= 60 && +f <= fr15 && Math.abs((k0[f] ?? 1e9) - k1[f]) > 0.5).length;
  ok(fr15 > 64 && changed >= 3 && (await st()).hist === hist15 + 1, `(15) ● Record: the timeline played 60 -> ${fr15}; the arm re-keyed (${changed} keys), one undo`);
  // (16) remove a band: open the Run band, ✕ Remove
  const hist16 = (await st()).hist; await p.click('.m3-bandbtn >> nth=1'); await wait(400); await p.click(`${W} .m3-remove`); await wait(300); s1 = await st();
  ok(s1.bands.length === 1 && s1.hist === hist16 + 1, `(16) ✕ Remove the Run band: ${s1.bands.length} left, one undo`);
  // (17) drag a tile onto the character on the canvas = the window, linked, with that motion
  await S(() => { window.__t2.useApp.setState({ timeline: false }); window.__t2.useApp.getState().select([]); }); await wait(300); await p.fill(".m3-search", "jump"); await wait(200); const tb = await p.locator(".m3-tile >> nth=0").boundingBox(), id17 = await p.getAttribute(".m3-tile >> nth=0", "data-m3");
  const cc = await S(async (c) => { const vp = await import("/src/ui/Viewport.tsx"), bt = await import("/src/ui/boneTool.ts"), L = bt.boneLines(window.__t2.useApp.getState().doc.scene, c).find((q) => q.id === "chest") || bt.boneLines(window.__t2.useApp.getState().doc.scene, c)[0]; return vp.worldToClient(L.t[0], L.t[1]); }, cid);
  await frame(140); await p.mouse.move(tb.x + 20, tb.y + 20); await p.mouse.down(); await p.mouse.move(tb.x + 60, tb.y + 60, { steps: 4 }); await p.mouse.move(cc[0], cc[1], { steps: 10 }); await wait(100); await p.mouse.up(); await wait(600); m = await M3();
  ok(m.sess && m.src === id17, `(17) drag "${id17}" onto the character: linked with it`); if (await p.$(`${W} .m3-cancel`)) await p.click(`${W} .m3-cancel`); await wait(200);
  await p.click(`${W} .guide-btn, [data-editor="m3d"] .ew-tb .guide-btn`).catch(() => {}); await wait(200);
  ok(/Import 3D Motion/.test(await p.textContent("body")) && /Mark in/.test(await p.textContent("body")), "(18) the 📖 guide explains the window");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
