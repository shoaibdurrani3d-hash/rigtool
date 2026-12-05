// Posing after the owner's videos: pin a foot (double-click), move the body with the hips handle (the pinned foot stays, the knee bends),
// Fit joints keeps the art where it is, Auto-key keys a pose, a locked bone does not turn, a drag pauses playback.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.addInitScript(() => { try { localStorage.setItem("t2.charTab", "all"); } catch {} }); await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), w2c = (x, y) => S(([a, c]) => window.__t2.worldToClient(a, c), [x, y]);
  await p.keyboard.press("Escape");
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#ece6d8" }, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: { fps: 24, frames: 48, tracks: {} }, world: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.waitForSelector(".char-example");
  await p.click(".char-new").then(() => p.click(".ced-stick")).then(() => p.click(".ced-done")); await p.waitForTimeout(300);
  await S(() => { const a = window.__t2.useApp.getState(), ch = Object.values(a.doc.scene.nodes).find((n) => n.extra && n.extra.rig); a.setView({ cx: ch.t.x, cy: ch.t.y - 160, zoom: 1.5 }); }); await p.waitForTimeout(300);
  const st = () => S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig), by = (nm) => Object.values(sc.nodes).find((n) => n.parent === ch.id && n.name === nm); return { id: ch.id, t: ch.t, rig: ch.extra.rig, footR: by("Foot R").t, torso: by("Torso").t, tracks: sc.anim?.tracks?.[ch.id] ? Object.keys(sc.anim.tracks[ch.id]) : [], playing: window.__t2.useApp.getState().playing }; });
  const W = (s, x, y) => [s.t.x + x, s.t.y + y];      // character -> world (scale 1, no turn)
  let s = await st();
  // pin the right foot: double-click its handle (the shin's tip = the ankle; the foot bone's tip = the toe)
  const ft = s.rig.bones.find((q) => q.id === "ftR").rest[0], toe = W(s, ft.x + Math.cos(ft.ang * Math.PI / 180) * ft.len, ft.y + Math.sin(ft.ang * Math.PI / 180) * ft.len);
  let [cx, cy] = await w2c(toe[0], toe[1]); await p.mouse.dblclick(cx, cy); await p.waitForTimeout(200); s = await st();
  ok(s.rig.pins && s.rig.pins.ftR, "(1) double-click the foot: pinned");
  // move the body down with the hips handle: the pinned foot stays, its knee bends; the free foot moves with the body
  const hp = s.rig.bones.find((q) => q.id === "hips").rest[0], foot0 = { ...s.footR }, fl0 = (await st()).rig;
  const footL0 = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); return Object.values(sc.nodes).find((n) => n.parent === ch.id && n.name === "Foot L").t; });
  [cx, cy] = await w2c(...W(s, hp.x, hp.y)); const [tx, ty] = await w2c(...W(s, hp.x, hp.y + 45));
  await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(tx, ty, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(200); s = await st();
  const footL1 = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); return Object.values(sc.nodes).find((n) => n.parent === ch.id && n.name === "Foot L").t; });
  ok(s.rig.root && s.rig.root.y > 30, `(2) hips handle moves the body down (${Math.round(s.rig.root?.y)})`);
  ok(Math.hypot(s.footR.x - foot0.x, s.footR.y - foot0.y) < 2, `(2) the pinned foot stays (${Math.round(Math.hypot(s.footR.x - foot0.x, s.footR.y - foot0.y))} px off) - its knee bends to hold it`);
  ok(footL1.y - footL0.y > 30, "(2) the free foot moves with the body");
  void fl0;
  // Fit joints (V2: in the Character Editor > Skeleton): move the left elbow joint; the art (torso + arm) does not move
  s = await st();
  const torso0 = { ...s.torso }, fa = s.rig.bones.find((q) => q.id === "faL").rest[0];
  [cx, cy] = await w2c(...W(s, fa.x, fa.y + (s.rig.root?.y || 0))); const [ex, ey] = await w2c(...W(s, fa.x + 25, fa.y + (s.rig.root?.y || 0)));
  const armArt0 = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); return Object.values(sc.nodes).find((n) => n.parent === ch.id && n.name === "Forearm L").t; });
  void ex; void ey; await p.click(".char-open-editor"); await p.click('.ced-tab[data-tab="skeleton"]'); await p.waitForTimeout(250);
  const jt = await S(() => window.__t2ced.joint("faL")), jz = await S(() => window.__t2ced.zoom());
  await p.mouse.move(jt[0], jt[1]); await p.mouse.down(); await p.mouse.move(jt[0] + 25 * jz, jt[1], { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(150);
  await p.click(".ced-done"); await p.waitForTimeout(200); s = await st();
  const armArt1 = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); return Object.values(sc.nodes).find((n) => n.parent === ch.id && n.name === "Forearm L").t; });
  const faNow = s.rig.bones.find((q) => q.id === "faL").rest[0];
  ok(Math.abs(faNow.x - fa.x) > 15 && Math.hypot(armArt1.x - armArt0.x, armArt1.y - armArt0.y) < 0.5 && Math.hypot(s.torso.x - torso0.x, s.torso.y - torso0.y) < 0.5, `(3) Fit joints: the elbow joint moved ${Math.round(faNow.x - fa.x)}, the art stayed put`);
  // Auto-key: pose the left arm at frame 12 -> keys
  await p.click('.char-mode[data-cmode="pose"]'); await p.check(".char-autokey"); await S(() => window.__t2.useApp.getState().setFrame(12)); await p.waitForTimeout(100); s = await st();
  const ua = s.rig.bones.find((q) => q.id === "uaL").rest[0], base = (await st()).rig;
  const M = await S(() => 0); void M; void base;
  const ft2 = s.rig.bones.find((q) => q.id === "faL").rest[0];
  [cx, cy] = await w2c(...W(s, ft2.x, ft2.y + (s.rig.root?.y || 0))); await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + 60, cy - 50, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(200); s = await st();
  ok(s.tracks.includes("rig.r.uaL"), "(4) Auto-key: the posed bone got a key (" + s.tracks.join(", ") + ")");
  void ua;
  // lock: a locked bone does not turn (the right upper arm: drag its end = the elbow)
  await S(() => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig), r = ch.extra.rig; a.setScene({ ...sc, nodes: { ...sc.nodes, [ch.id]: { ...ch, extra: { ...ch.extra, rig: { ...r, bones: r.bones.map((q) => (q.id === "uaR" ? { ...q, lock: true } : q)) } } } } }, "lock"); });
  s = await st(); const before = s.rig.pose.uaR ?? 0, uR = s.rig.bones.find((q) => q.id === "uaR").rest[0];
  [cx, cy] = await w2c(...W(s, uR.x + Math.cos(uR.ang * Math.PI / 180) * uR.len, uR.y + Math.sin(uR.ang * Math.PI / 180) * uR.len + (s.rig.root?.y || 0)));
  await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + 40, cy + 40, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(150);
  const msg = await S(() => window.__t2.useApp.getState().message); s = await st();
  ok(/locked/.test(msg || "") && (s.rig.pose.uaR ?? 0) === before, "(5) a locked bone does not turn: " + msg);
  // a drag pauses playback
  await S(() => window.__t2.useApp.setState({ playing: true })); await p.waitForTimeout(200);
  const hd = s.rig.bones.find((q) => q.id === "head").rest[0], ht = W(s, hd.x + Math.cos(hd.ang * Math.PI / 180) * hd.len, hd.y + Math.sin(hd.ang * Math.PI / 180) * hd.len + (s.rig.root?.y || 0));
  [cx, cy] = await w2c(ht[0], ht[1]); await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + 20, cy, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(150); s = await st();
  ok(!s.playing, "(6) a drag pauses playback");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
