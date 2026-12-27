// Keying a character (owner 2026-12-02): Auto-key keys the WHOLE pose (on ticking and on every drag), drag a box over bones + I keys
// only those, tool buttons show which tool is on, a click flashes, deleting a character's parts removes it (no skeleton left behind),
// "Remove rig" keeps the art, the hips bone is shorter than the chest.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charTab", "all"); } catch {} }); await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: undefined, world: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.click(".char-new").then(() => p.click(".ced-stick")).then(() => p.click(".ced-done"));
  await S(() => { const a = window.__t2.useApp.getState(), ch = Object.values(a.doc.scene.nodes).find((n) => n.extra && n.extra.rig); a.setView({ cx: ch.t.x, cy: ch.t.y - 150, zoom: 1.6 }); }); await p.waitForTimeout(200);
  const ch = () => S(() => { const sc = window.__t2.useApp.getState().doc.scene, c = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); return c ? { id: c.id, rig: c.extra.rig, tracks: (sc.anim && sc.anim.tracks[c.id]) || {} } : null; });
  let c = await ch();
  const len = (id) => c.rig.bones.find((q) => q.id === id).rest[0].len;
  ok(len("hips") < len("chest"), `(1) skeleton: hips ${len("hips").toFixed(0)} shorter than chest ${len("chest").toFixed(0)}`);
  const on = (m) => p.$eval(`.char-mode[data-cmode="${m}"]`, (e) => e.classList.contains("on"));      // V2: the canvas modes replace the Pose / Fit buttons
  ok(await on("pose"), "(2) 🦴 Pose mode shows on (the Pose tool is active)");
  await p.click('.char-mode[data-cmode="object"]'); ok((await on("object")) && !(await on("pose")) && (await S(() => window.__t2.useApp.getState().tool)) === "select", "(2) ⬚ Object on, Pose off after clicking Object (tool: Select)");
  await p.click('.char-mode[data-cmode="pose"]');
  const flashed = await p.evaluate(() => new Promise((res) => { const el = document.querySelector('.char-mode[data-cmode="pose"]'); el.click(); res(el.classList.contains("t2-clicked")); }));
  ok(flashed, "(2) a clicked button flashes (t2-clicked)");
  // Auto-key on: the whole pose keyed now
  await S(() => window.__t2.useApp.getState().setFrame(0)); await p.check(".char-autokey"); await p.waitForTimeout(100); c = await ch();
  const nb = c.rig.bones.length, rk = Object.keys(c.tracks).filter((k) => k.startsWith("rig.r.")).length, fk = Object.keys(c.tracks).filter((k) => k.startsWith("rig.f.")).length;
  ok(rk === nb && fk === nb && c.tracks["rig.root.y"], `(3) ticking Auto-key keys every bone (${rk}/${nb} side, ${fk}/${nb} forward) + body`);
  ok((await p.textContent(".char-autokey-row")).includes("ON"), "(3) the checkbox says Auto-key ON");
  const msg = await S(() => window.__t2.useApp.getState().message || ""); ok(/Keyed/.test(msg), "(3) message: " + msg);
  // a drag at frame 10 keys every bone there
  await S(() => window.__t2.useApp.getState().setFrame(10));
  const w = (x, y) => S(([x, y]) => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); return window.__t2.worldToClient(ch.t.x + x * ch.t.sx, ch.t.y + y * ch.t.sy); }, [x, y]);
  const fa = c.rig.bones.find((q) => q.id === "faL").rest[0], tip = [fa.x + Math.cos((fa.ang * Math.PI) / 180) * fa.len, fa.y + Math.sin((fa.ang * Math.PI) / 180) * fa.len];
  const [ax, ay] = await w(tip[0], tip[1]); await p.mouse.move(ax, ay); await p.mouse.down({ button: "left" }); await p.keyboard.down("Alt"); await p.mouse.move(ax + 40, ay - 20, { steps: 5 }); await p.mouse.move(ax + 60, ay - 40, { steps: 5 }); await p.keyboard.up("Alt"); await p.mouse.up(); await p.waitForTimeout(150);
  c = await ch(); const at10 = c.rig.bones.filter((q) => (c.tracks["rig.r." + q.id] || []).some((k) => k.f === 10)).length;
  ok(at10 === nb, `(4) a drag with Auto-key keys every bone at frame 10 (${at10}/${nb})`);
  // box over the legs + I at frame 20 (Auto-key off first)
  await p.uncheck(".char-autokey"); await S(() => window.__t2.useApp.getState().setFrame(20));
  const [lx0, ly0] = await w(-34, -140), [lx1, ly1] = await w(34, -5);      // the legs only (the hands hang beside the thighs)
  await p.mouse.move(lx0, ly0); await p.mouse.down(); await p.mouse.move(lx1, ly1, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(100);
  const multi = await S(() => window.__t2.useBones ? window.__t2.useBones.getState().multi : null);
  const multiTxt = await p.textContent(".char-key-sel");
  ok(/[2-9] selected|1[0-9] selected/.test(multiTxt), "(5) box over the legs selects several bones: " + multiTxt.trim() + (multi ? " " + multi.join(",") : ""));
  await p.keyboard.press("i"); await p.waitForTimeout(100); c = await ch();
  const at20 = c.rig.bones.filter((q) => (c.tracks["rig.r." + q.id] || []).some((k) => k.f === 20)).map((q) => q.id);
  ok(at20.length >= 2 && at20.every((id) => /^(th|sh|ft)/.test(id)) && !at20.includes("uaR"), "(5) I keys only the boxed bones: " + at20.join(","));
  await p.screenshot({ path: process.env.SHOT || "/tmp/c1keys.png" });
  // Remove rig keeps the art
  await p.click(".char-remove-rig"); await p.waitForTimeout(100);
  const after = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; return { rigs: Object.values(sc.nodes).filter((n) => n.extra && n.extra.rig).length, shapes: Object.values(sc.nodes).filter((n) => n.kind === "shape").length }; });
  ok(after.rigs === 0 && after.shapes === 15, `(6) Remove rig: no rig left, the 15 shapes stay (${after.shapes})`);
  // a new stick person: delete all its parts -> the character goes too
  await p.click(".char-new").then(() => p.click(".ced-stick")).then(() => p.click(".ced-done")); await p.waitForTimeout(100);
  const gone = await S(() => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); a.select(ch.children.slice()); return ch.id; });
  await p.keyboard.press("Delete"); await p.waitForTimeout(100);
  ok(await S((id) => !window.__t2.useApp.getState().doc.scene.nodes[id], gone), "(7) deleting every part removes the character (no skeleton left)");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
