// V4 360 views (2026-12-05, TOONER2_FEATURE_PLAN.md section 9 "V4 plan"): the Character Editor's step 6 (view grid, drag a part in one
// view, scale / turn / hide, the part row, blends + mirror, copy to neighbours, reset, the drawing per view, layer, Done / Cancel restore
// the view), the Object mode Turn card (dots, up / down, keys), the widget on the canvas, the head's own one-row widget.
// SHOTDIR = screenshots (DSF=2 for sharp ones).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOTDIR;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const src = fs.readFileSync(path.join(__dirname, "../../src/data/sampleCharacter.ts"), "utf8"), svg = src.slice(src.indexOf("`") + 1, src.lastIndexOf("`"));
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "t2v4-")), "hero.svg"); fs.writeFileSync(file, svg);
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: Number(process.env.DSF || 1) }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "object"); localStorage.removeItem("t2.turnWidget"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { if (SHOT) await p.screenshot({ path: `${SHOT}/v4-${n}.png` }); };
  const setRange = (sel, v) => p.evaluate(([q, x]) => { const el = document.querySelector(q); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, String(x)); el.dispatchEvent(new Event("input", { bubbles: true })); }, [sel, v]);
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#ece6d8" }, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: { fps: 24, frames: 48, tracks: {} }, world: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await p.click(".char-new"); await p.setInputFiles(".ced-svg-file", file); await p.waitForSelector(".ced-found-item");
  await p.click('.ced-step[data-step="skeleton"]'); await p.click(".ced-autofit"); await p.click(".ced-next"); await p.click(".ced-auto"); await p.click(".ced-nearest");
  const rig = () => S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((q) => q.extra && q.extra.rig); return JSON.parse(JSON.stringify({ view: ch.extra.rig.view, pitch: ch.extra.rig.pitch || 0, vt: ch.extra.rig.vt || {} })); });
  const pid = (nm) => S((n) => Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((q) => q.name === n).id, nm);
  const node = (nm) => S((n) => { const q = Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((x) => x.name === n); return { t: q.t, visible: q.visible }; }, nm);
  // ⑥ opens: the grid, the part row
  ok(!(await p.$('.ced-step[data-step="views"]:disabled')), "(1) step ⑥ 360 views is open (no longer 'coming next')");
  await p.click('.ced-tab[data-tab="views"]'); await wait(300);
  ok((await p.$$(".ced-vgrid .tg-dot")).length === 15 && (await p.$$(".cv-stage .studio-part")).length > 8 && (await p.$('.ced-vgrid .tg-dot[data-v="0"][data-row="0"].on')), "(2) view grid 3 x 5 (front, level = yellow), the part row on top");
  const fr0 = (await node("arm_r")).t;
  // a view: a test, the character turns
  await p.click('.ced-vgrid .tg-dot[data-v="45"][data-row="0"]'); await wait(250); let r = await rig();
  ok(r.view === 45 && (await p.$eval(".ced-vcard h4", (e) => e.textContent)).includes("¾ R · level"), `(3) click ¾ R: the character turns to ${r.view}° (test)`);
  // drag arm_r in this view
  await p.click('.cv-stage .studio-part:has-text("arm_r")'); await wait(150);      // K3: the parts are picked in the View Studio bar (in the editor)
  const arm = await pid("arm_r"), a0 = (await node("arm_r")).t;
  await p.fill(".ced-v-x", "40"); await wait(200);
  r = await rig(); const off = r.vt["45:0"] && r.vt["45:0"][arm], a1 = (await node("arm_r")).t;
  ok(off && off.x > 10 && a1.x > a0.x + 5, `(4) drag arm_r in ¾ R: offset x ${off && off.x}, the part moved ${(a1.x - a0.x).toFixed(1)}`); await shot("1-step6");
  ok(!!(r.vt["45:0"] && r.vt["45:0"][arm]) && (await p.$('.ced-vgrid .tg-dot[data-v="45"][data-row="0"].on')), "(5) arm_r's slot: '✓ set here'; the ¾ R dot yellow (now)");
  // scale / turn / hide / reset
  await setRange(".ced-v-s", 1.3); await setRange(".ced-v-r", 20); await wait(150); r = await rig();
  ok(Math.abs(r.vt["45:0"][arm].s - 1.3) < 1e-9 && r.vt["45:0"][arm].r === 20, "(6) Scale 130 %, Turn 20° in this view");
  await p.click(".ced-v-hide"); await wait(150); const hidden = (await node("arm_r")).visible; await p.click(".ced-v-hide"); await wait(150);
  ok(hidden === false && (await node("arm_r")).visible === true, "(7) 👁 Hide here: arm_r hidden in ¾ R; Show here: back");
  // other views blend: front unchanged, side R between, left mirrored
  await p.click('.ced-vgrid .tg-dot[data-v="0"][data-row="0"]'); await wait(200); const f0 = (await node("arm_r")).t; r = await rig();
  ok(Math.abs(f0.x - fr0.x) < 0.5 && (!r.vt["0:0"] || !r.vt["0:0"][arm]) && (await p.isDisabled(".ced-v-mirror")), `(8) Front: arm_r where it was (${(f0.x - fr0.x).toFixed(2)}), no settings of its own; Mirror off (the front is its own mirror)`);
  await p.click('.ced-vgrid .tg-dot[data-v="45"][data-row="0"]'); await wait(200); await p.click(".ced-v-mirror"); await wait(150); r = await rig();
  ok(r.vt["315:0"] && Math.abs(r.vt["315:0"][arm].x + r.vt["45:0"][arm].x) < 1e-9 && r.vt["315:0"][arm].r === -20, "(9) ⇋ Mirror to ¾ L: x and turn mirrored");
  await p.click(".ced-v-copy"); await wait(150); r = await rig();
  ok(r.vt["90:0"] && r.vt["0:0"] && r.vt["90:0"][arm].x === r.vt["45:0"][arm].x, "(10) → Copy to neighbours: Front and Side R get ¾ R's settings");
  await p.click('.ced-vgrid .tg-dot[data-v="90"][data-row="0"]'); await wait(150); await p.click(".ced-v-reset"); await p.click('.ced-vgrid .tg-dot[data-v="0"][data-row="0"]'); await wait(150); await p.click(".ced-v-reset"); await wait(150); r = await rig();
  ok(!r.vt["90:0"] && !r.vt["0:0"] && (await p.$$(".ced-vgrid .tg-dot.own")).length === 2, "(11) ↺ Reset this view (Side R, Front); blue dots = ¾ R and ¾ L");
  // up row: a different setting seen from above
  await p.click('.ced-vgrid .tg-dot[data-v="0"][data-row="1"]'); await wait(200); r = await rig();
  ok(r.pitch === 1, "(12) Up row: pitch 1 (seen from above)");
  const head = await pid("head"); await p.click('.cv-stage .studio-part:has-text("head")'); await p.fill(".ced-v-y", "12"); await wait(150); r = await rig();
  ok(r.vt["0:1"] && r.vt["0:1"][head].y === 12, "(13) head moved down 12 in Front · up");
  // drawing in this view + layer
  ok(await p.$(".ced-vdraw .char-slot") && (await p.$(".ced-vdraw .char-morph")), "(14) Drawing in this view: the view slots, Turning (morph / swap) (the View Studio is the step itself now)");
  const ord0 = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((q) => q.extra && q.extra.rig); return ch.children.map((c) => sc.nodes[c].name); });
  await p.click(".ced-v-back"); await wait(150);
  const ord1 = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((q) => q.extra && q.extra.rig); return ch.children.map((c) => sc.nodes[c].name); });
  ok(ord1[0] === "head" && ord0[0] !== "head", `(15) ▼ To back: head at the back in this view (${ord1.slice(0, 3).join(", ")})`);
  await p.click(".ced-v-front"); await wait(100);
  await p.click('.ced-vgrid .tg-dot[data-v="45"][data-row="0"]'); await wait(200); await shot("2-step6-34");
  // Done: the view goes back (a test); the settings stay
  await p.click(".ced-done"); await wait(300); r = await rig();
  ok(r.view === 0 && r.pitch === 0 && r.vt["45:0"] && r.vt["0:1"], "(16) Done: the view is back to front, the view settings are kept");
  // Object mode: the Turn card's widget, up / down, keys; the widget on the canvas
  await S(() => { const a = window.__t2.useApp.getState(), ch = Object.values(a.doc.scene.nodes).find((q) => q.extra && q.extra.rig); a.select([ch.id]); a.setView({ cx: ch.t.x + 150, cy: ch.t.y - 330, zoom: 0.95 }); }); await wait(300);
  ok((await p.$$(".char-turn-grid .tg-dot")).length === 15 && (await p.$(".turn-float .tg-dot")), "(17) Object › Turn: the dot widget; the same widget on the canvas next to the character");
  await p.click('.char-turn-grid .tg-dot[data-v="45"][data-row="0"]'); await wait(200); r = await rig(); const arm45 = (await node("arm_r")).t;
  ok(r.view === 45, `(18) Turn card dot ¾ R: view ${r.view}`);
  const g = await p.locator(".turn-float .tg-box").boundingBox(); const d0 = await p.locator('.turn-float .tg-dot[data-v="45"][data-row="0"]').boundingBox(), d1 = await p.locator('.turn-float .tg-dot[data-v="90"][data-row="0"]').boundingBox();
  await p.mouse.move(d0.x + 9, d0.y + 9); await p.mouse.down(); await p.mouse.move((d0.x + d1.x) / 2 + 9, d0.y + 9, { steps: 5 }); await wait(100); r = await rig(); const mid = r.view;
  await p.mouse.move((d0.x + d1.x) / 2 + 9, g.y + 4, { steps: 5 }); await p.mouse.up(); await wait(200); r = await rig();
  ok(mid > 55 && mid < 80 && r.pitch > 0.7, `(19) canvas widget: drag between dots = in-between view ${mid}°, up = pitch ${r.pitch}`); await shot("3-object");
  ok((await p.$(".char-turn-grid .tg-dot.own")) !== null, "(20) blue dots in the Turn card too (views with their own settings)");
  // keys: rig.pitch keyable
  await p.click('.char-card [data-p="rig.pitch"]'); await wait(100);
  const keys = await S(() => { const a = window.__t2.useApp.getState(), ch = Object.values(a.doc.scene.nodes).find((q) => q.extra && q.extra.rig); return Object.keys(a.doc.scene.anim.tracks[ch.id] || {}); });
  ok(keys.includes("rig.pitch"), "(21) ◆ Up / down keyed (rig.pitch track)");
  await p.click(".turn-float-x"); await wait(100); ok(!(await p.$(".turn-float")) && !(await p.isChecked(".char-turn-canvas")), "(22) × hides the canvas widget (On the canvas unticked)");
  await p.check(".char-turn-canvas"); await wait(100); ok(!!(await p.$(".turn-float")), "(23) On the canvas: shown again");
  // Edit mode: the part card points to step 6
  await p.click('[data-cmode="edit"]'); await wait(150); await p.click('.char-part-chip[data-part="arm_r"]'); await wait(150);
  ok(!(await p.$(".char-panel .char-morph")) && (await p.$(".char-views-open")), "(24) Edit mode: the drawing per view moved to the editor (🧭 Its views…)");
  await p.click(".char-views-open"); await wait(300);
  ok((await p.$('.ced-step[data-step="views"].on')) && (await p.$eval(".cv-stage .studio-part.on", (e) => e.textContent)).startsWith("arm_r"), "(25) 🧭 Its views… opens ⑥ on arm_r");
  await p.click(".ced-cancel"); if (await p.$('.t2-dialog.ask [data-ask="Don\'t save"]')) await p.click('.t2-dialog.ask [data-ask="Don\'t save"]'); await wait(200);
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
