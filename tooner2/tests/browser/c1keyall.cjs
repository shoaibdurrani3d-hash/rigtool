// Every character setting keyable (owner 2026-12-02): with Auto-key ON the View slider, the body sliders, a bone's sliders key
// themselves; every slider has a key button (key / remove at the playhead, red when there is a key); Key pose includes the view; a
// "Demo" button in each section opens its example.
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
  const cid = await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.extra && n.extra.rig).id);
  const tr = () => S((c) => { const t = (window.__t2.useApp.getState().doc.scene.anim || { tracks: {} }).tracks[c] || {}; return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.map((q) => [q.f, Math.round(q.v * 100) / 100])])); }, cid);
  const slide = async (sel, v) => { await p.$eval(sel, (el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(v)); el.dispatchEvent(new Event("input", { bubbles: true })); }, v); await p.waitForTimeout(60); };
  // manual key button with Auto-key off: the View
  await S(() => window.__t2.useApp.getState().setFrame(0)); await p.click('.keybtn[data-p="rig.view"]'); await p.waitForTimeout(60);
  let t = await tr(); ok(t["rig.view"] && t["rig.view"][0][0] === 0, "(1) the key button next to View keys the view at frame 0");
  ok(await p.$eval('.keybtn[data-p="rig.view"]', (e) => e.classList.contains("on") && e.textContent === "◆"), "(1) its button turns red (a key here)");
  await S(() => window.__t2.useApp.getState().setFrame(5)); await p.waitForTimeout(60);
  ok(await p.$eval('.keybtn[data-p="rig.view"]', (e) => e.classList.contains("anim") && e.textContent === "◇"), "(1) at frame 5: orange (animated, no key here)");
  // Auto-key on: View slider, body slider, the head's own view turn key themselves at frame 12
  await p.check(".char-autokey"); await S(() => window.__t2.useApp.getState().setFrame(12)); await p.waitForTimeout(60);
  await p.fill(".char-view-num", "90"); await p.press(".char-view-num", "Enter"); await slide(".char-body-y", 40);
  await p.click('.char-mode[data-cmode="pose"]'); await p.waitForTimeout(60);
  const [hx, hy] = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig), r = ch.extra.rig, h = r.bones.find((q) => q.id === "head").rest[90], ry = (r.root && r.root.y) || 0; return window.__t2.worldToClient(ch.t.x + h.x, ch.t.y + h.y + ry - h.len * 0.5); });
  await p.mouse.click(hx, hy); await p.waitForTimeout(120);
  const bone = await p.$eval(".char-bone-name", (e) => e.textContent).catch(() => "?");
  if (await p.$(".char-bone-vo")) await slide(".char-bone-vo", 50);
  t = await tr();
  ok((t["rig.view"] || []).some((k) => k[0] === 12 && k[1] === 90), "(2) Auto-key: the View slider keyed 90 at frame 12");
  ok((t["rig.root.y"] || []).some((k) => k[0] === 12 && k[1] === 40), "(2) Auto-key: the Body up / down slider keyed at frame 12");
  const vo = Object.keys(t).find((k) => k.startsWith("rig.v.") && t[k].some((q) => q[0] === 12 && q[1] === 50)); ok(!!vo, `(2) Auto-key: ${bone} own view turn keyed (${vo})`);
  // the keys play back
  await S(() => window.__t2.useApp.getState().setFrame(9)); await p.waitForTimeout(80);      // keys: 0 and 5 (ticking Auto-key keys the pose) = 0, 12 = 90
  const v9 = await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.view, cid); ok(v9 > 30 && v9 < 70, "(3) frame 9 plays the in-between view: " + v9.toFixed(1));
  // Key pose includes the view
  await p.uncheck(".char-autokey"); await S(() => window.__t2.useApp.getState().setFrame(30)); await p.click(".char-key-pose"); t = await tr();
  ok((t["rig.view"] || []).some((k) => k[0] === 30), "(4) Key pose keys the view too");
  ok((await p.$$(".char-demo-btn")).length >= 5, "(5) every section has Demo buttons");
  // Size: the whole character from its feet, keyable (Auto-key and the key button)
  const feet0 = await S((c) => { const n = window.__t2.useApp.getState().doc.scene.nodes[c]; return [n.t.x, n.t.y]; }, cid);
  await p.check(".char-autokey"); await S(() => window.__t2.useApp.getState().setFrame(40)); await slide(".char-size", 150);
  const sz = await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].t, cid); t = await tr();
  ok(Math.abs(sz.sx - 1.5) < 1e-6 && Math.abs(sz.sy - 1.5) < 1e-6 && sz.x === feet0[0] && sz.y === feet0[1], "(6) Size 150%: the character is 1.5x, its feet stay");
  ok((t["t.sy"] || []).some((k) => k[0] === 40 && k[1] === 1.5) && (t["t.sx"] || []).some((k) => k[0] === 40), "(6) Auto-key keyed the size at frame 40");
  await p.uncheck(".char-autokey"); await S(() => window.__t2.useApp.getState().setFrame(60)); await p.click('.keybtn[data-p="t.sy"]'); t = await tr();
  ok((t["t.sy"] || []).some((k) => k[0] === 60) && (t["t.sx"] || []).some((k) => k[0] === 60), "(6) the Size key button keys scale X and Y");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
