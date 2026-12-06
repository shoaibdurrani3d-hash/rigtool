// V5 3D Motion -> 2D (2026-12-06, TOONER2_FEATURE_PLAN.md section 9 "V5 plan", mockup m11): open from Pose > Library, the motion
// list, live on the canvas (no history until Apply), the projection by chips / dial / the 3D view's camera, the tabs, Apply = keys
// + one undo, Cancel = nothing kept, right-click a library motion = opens it here, import a BVH (Mine), camera tracking keys.
// SHOTDIR = screenshots (DSF=2 for sharp ones).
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "t2v5-")), bfile = path.join(dir, "turn_walk.bvh"); fs.writeFileSync(bfile, bvh(61));
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: Number(process.env.DSF || 1) }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "object"); localStorage.removeItem("t2.m3mine"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { if (SHOT) await p.screenshot({ path: `${SHOT}/v5-${n}.png` }); };
  const setRange = (sel, v) => p.evaluate(([q, x]) => { const el = document.querySelector(q); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(x)); el.dispatchEvent(new Event("input", { bubbles: true })); }, [sel, v]);
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#ece6d8" }, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: { fps: 24, frames: 48, tracks: {} }, world: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await p.click(".char-new"); await p.click(".ced-stick"); await p.click(".ced-done"); await wait(300);
  const cid = await S(() => { const a = window.__t2.useApp.getState(), ch = Object.values(a.doc.scene.nodes).find((q) => q.extra && q.extra.rig); a.select([ch.id]); a.setView({ cx: ch.t.x, cy: ch.t.y - 160, zoom: 1 }); return ch.id; });
  await p.click('[data-cmode="pose"]'); await p.waitForSelector(".lib-3d", { timeout: 10000 });
  const st = () => S((c) => { const a = window.__t2.useApp.getState(), tr = a.doc.scene.anim && a.doc.scene.anim.tracks[c] || {}; return { view: (tr["rig.view"] || []).map((k) => [k.f, k.v]), keys: Object.keys(tr).length, hist: a.history.past ? a.history.past.length : (a.history.undo || []).length, cam: (a.doc.scene.anim.tracks["cam:"] || {}).x ? a.doc.scene.anim.tracks["cam:"].x.length : 0, tx: (tr["t.x"] || []).length }; }, cid);
  const h0 = (await st()).hist;
  // open: the window, Walk picked, live on the canvas
  await p.click(".lib-3d"); await p.waitForSelector(".m3-win"); await p.waitForSelector('.m3-item.on[data-m3="walk"]', { timeout: 8000 }); await wait(400);
  let s1 = await st();
  ok((await p.$$(".m3-item")).length > 100 && s1.view.length > 2 && s1.view.every(([, v]) => Math.abs(v - 45) < 1e-6 || v === 0) && s1.hist === h0, `(1) 🎥 3D motion…: the window, 164 motions, Walk live on the canvas at 45° (${s1.view.length} view keys), nothing in the history`);
  ok((await p.$(".m3-3d svg line")) && (await p.$(".m3-dial")) && (await p.$(".m3-transport .m3-scrub")) && (await p.$$(".m3-tabs button")).length === 4, "(2) the 3D view, the dial, the transport, 4 tabs (Projection / Motion / Body / Camera)"); await shot("1-window");
  await p.click(".m3-guide"); await p.waitForSelector(".ced-guide"); await wait(200);
  const gTop = await p.evaluate(() => { const g = document.querySelector(".ced-guide"), h = [...g.querySelectorAll("h4")].find((e) => e.textContent.startsWith("6. 3D Motion")); return h && g.scrollTop > 0 ? Math.round(h.getBoundingClientRect().top - g.getBoundingClientRect().top) : -1; });
  ok(gTop >= 0 && gTop < 700 && (await p.$$(".m3-q")).length >= 3, `(2b) ? Guide opens the guide at "6. 3D Motion -> 2D" (${gTop}px from the top); ? help on each section`);
  await p.click(".ced-guide-x"); await wait(150);
  // projection: chips, the dial, the 3D view's camera
  await p.click('.m3-pchips [data-proj="90"]'); await wait(250); s1 = await st();
  ok(s1.view.some(([, v]) => v === 90), "(3) chip Side R: the view keys go to 90");
  const d = await p.locator(".m3-dial").boundingBox(); await p.mouse.click(d.x + d.width / 2 + 60, d.y + d.height / 2); await wait(250); s1 = await st();
  const pv = await p.$eval(".m3-angle", (e) => +e.value); ok(pv < -60 && pv > -120 && s1.view.some(([, v]) => Math.abs(v - pv) < 1e-6), `(4) click the dial on the right of the character (its left side): projection ${pv}°`);
  const cam = await p.locator(".m3-cam").boundingBox(), sv = await p.locator(".m3-3d-svg").boundingBox();
  await p.mouse.move(cam.x + cam.width / 2, cam.y + cam.height / 2); await p.mouse.down(); await p.mouse.move(sv.x + sv.width * 0.5, sv.y + sv.height * 0.95, { steps: 6 }); await p.mouse.up(); await wait(250);
  const pv2 = await p.$eval(".m3-angle", (e) => +e.value); ok(pv2 !== pv, `(5) drag the 🎥 in the 3D view: projection ${pv} -> ${pv2}°`);
  await p.click('.m3-pchips [data-proj="45"]'); await wait(200);
  // tabs
  await p.click('.m3-tabs [data-tab="motion"]'); await wait(100);
  ok((await p.$(".m3-ground")) && (await p.$(".m3-foot")) && (await p.$(".m3-root")) && (await p.$(".m3-flip")), "(6) Motion tab: ground offset, foot / hand contact, root motion, flip body, speed");
  await p.click(".m3-flip"); await wait(250); s1 = await st(); ok(s1.view.some(([, v]) => v === -45), "(7) Flip body: the view mirrored (-45)"); await p.click(".m3-flip"); await wait(150);
  await p.click('.m3-tabs [data-tab="body"]'); await wait(100); await p.click(".m3-z"); await wait(250);
  const zk = await S((c) => (window.__t2.useApp.getState().doc.scene.anim.tracks[c]["t.sx"] || []).length, cid); ok(zk > 5, `(8) Body tab: Enable Z axis keys the size (${zk} keys)`); await p.click(".m3-z"); await wait(150);
  await p.click('.m3-tabs [data-tab="camera"]'); await wait(100); await p.click(".m3-track"); await wait(250); s1 = await st();
  ok(s1.cam > 5, `(9) Camera tab: Camera tracking keys the scene camera (${s1.cam} keys)`); await shot("2-camera-tab");
  await p.click('.m3-tabs [data-tab="proj"]'); await wait(100);
  // transport
  await p.click(".m3-play"); await wait(500); const f1 = await S(() => window.__t2.useApp.getState().frame); await wait(300); const f2 = await S(() => window.__t2.useApp.getState().frame); await p.click(".m3-play");
  ok(f1 !== f2, `(10) ▶ plays the motion (frame ${f1} -> ${f2})`);
  // Cancel: nothing kept
  await p.click(".m3-cancel"); await wait(250); s1 = await st();
  ok(!(await p.$(".m3-win")) && s1.keys === 0 && s1.hist === h0 && s1.cam === 0, "(11) Cancel: the window closes, no keys, nothing in the history");
  // right-click a motion in the Library card = opens it in the window; Apply = keys + one undo
  await p.click('.lib-tabs [data-tab="anims"]'); await wait(200); await p.click('.lib-item[data-lib="run"]', { button: "right" }); await p.waitForSelector(".m3-win"); await wait(400);
  ok(!!(await p.$('.m3-item.on[data-m3="run"]')), "(12) right-click Run in the Library: the window opens on Run");
  await p.click(".m3-apply"); await wait(300); s1 = await st();
  ok(!(await p.$(".m3-win")) && s1.keys > 20 && s1.hist === h0 + 1 && s1.tx > 3, `(13) Apply to timeline: ${s1.keys} keyed values (bones, view, body, travel), one history step`);
  await S(() => window.__t2.useApp.getState().undo()); await wait(200); s1 = await st(); ok(s1.keys === 0, "(14) one Undo removes it all");
  // a BVH: import -> Mine, its turn becomes the view
  await p.click(".lib-3d"); await p.waitForSelector(".m3-win"); await p.setInputFiles(".m3-file", bfile); await p.waitForSelector('.m3-srctab [data-src="mine"].on'); await wait(500);
  s1 = await st(); const msg = await p.$eval(".m3-msg", (e) => e.textContent);
  const vs = s1.view.filter(([f]) => f > 4).map(([, v]) => v);
  ok(/every joint found/.test(msg) && (await p.$$(".m3-list .m3-item")).length === 1 && Math.max(...vs) - Math.min(...vs) > 60, `(15) Import BVH: "${msg}", kept in Mine; its turn moves the view ${Math.round(Math.min(...vs))}..${Math.round(Math.max(...vs))}°`); await shot("3-bvh");
  await p.click(".m3-apply"); await wait(200);
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
