// V1 Character Editor in 6 steps (2026-12-05, TOONER2_FEATURE_PLAN.md section 9): ＋ New character opens step ① Import (SVG / canvas art /
// stick person); ② Skeleton (template cards, Auto-fit); ③ Attach (box-select, Ctrl+click, drag several slots, multi-attach + bend, Attach
// the rest); ④ IK / FK (box-select bones, lock several, role / side); Back / Next; Cancel of a new one leaves nothing. Card headings bold +
// bigger than the settings, rows light up on hover. SHOTDIR = a screenshot per step (DSF=2 for sharp ones).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOTDIR;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const src = fs.readFileSync(path.join(__dirname, "../../src/data/sampleCharacter.ts"), "utf8"), svg = src.slice(src.indexOf("`") + 1, src.lastIndexOf("`"));
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "t2v1-")), "hero.svg"); fs.writeFileSync(file, svg);
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: Number(process.env.DSF || 1) }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { if (SHOT) await p.screenshot({ path: `${SHOT}/v1-${n}.png` }); };
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#ece6d8" }, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: { fps: 24, frames: 48, tracks: {} }, world: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  const ed = () => S(() => window.__t2.charEditor ? null : null);      // (unused)
  void ed;
  const rig = () => S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); return ch ? { name: ch.name, ...ch.extra.rig, partNames: Object.fromEntries(ch.extra.rig.parts.map((q) => [sc.nodes[q.node].name, q.bone + (q.skin ? ":" + q.skin.bones.join("+") : "")])) } : null; });
  const steps = () => p.$$eval(".ced-step", (e) => e.map((q) => q.dataset.step + (q.classList.contains("on") ? "*" : "") + (q.disabled ? "-" : "") + (q.classList.contains("done") ? "✓" : "")));
  // ① a new character: the three ways in, only step 1 open
  await p.click(".char-new"); await p.waitForSelector(".ced-win.new");
  const st0 = await steps(), cards = await p.$$eval(".cc-start button", (e) => e.map((q) => q.textContent.trim()));      // K2a: step 1 is Create (drawing); the other ways in are on its side
  ok(st0.join() === "import*,views-,skeleton-,attach-,bend-,finish-" && cards.length === 3 && (await p.locator(".ced-use-sel").isDisabled()), `(1) ＋ New character: step ① Create only (${st0.join(" ")}); or start from: ${cards.join(" / ")}; "Canvas art" off with nothing selected`); await shot("1-new");
  await p.setInputFiles(".ced-svg-file", file); await p.waitForSelector(".ced-found-item"); await wait(300);
  const found = await p.$$eval(".ced-found-item", (e) => e.map((q) => q.querySelector("b").textContent + (q.querySelector("i.ok") ? "✓" : "?")));
  ok(found.length === 11 && found.includes("scarf?") && found.includes("arm_r✓") && (await steps()).join() === "import*,views,skeleton,attach,bend,finish", `(2) SVG picked inside the editor: ${found.length} parts listed, named ✓ / unnamed ? (${found.filter((q) => q.endsWith("?")).join(" ")}); steps 2-6 open`); await shot("2-import");
  // character card: rename
  await p.fill(".ced-char-name", "Hero"); await p.press(".ced-char-name", "Enter"); await wait(100);
  ok((await rig()).name === "Hero", "(3) Character card: renamed to Hero");
  // ② Skeleton: template cards, Auto-fit
  await p.click('.ced-step[data-step="skeleton"]');      // K3: 360 views (optional) are step 2 now
  await wait(300);
  const tpls = await p.$$eval(".ced-tpl", (e) => e.map((q) => q.dataset.tpl + (q.classList.contains("on") ? "*" : ""))), tools2 = await p.$$eval(".ced-tool", (e) => e.map((q) => q.dataset.tool));
  ok(tpls.length === 6 && tpls.includes("biped*") && (await p.$$(".ced-tpl svg")).length === 5 && tools2.join() === "fit,addbone,delete", `(4) ② Skeleton: ${tpls.join(" ")} (pictures), tools ${tools2.join(" ")}`);
  const elbow = async () => { const r = await rig(), b = r.bones.find((q) => q.id === "uaR"), q = b.rest[0]; return [Math.round(q.x + Math.cos(q.ang * Math.PI / 180) * q.len), Math.round(q.y + Math.sin(q.ang * Math.PI / 180) * q.len)]; };
  const e0 = await elbow(); await p.click(".ced-autofit"); await wait(200); const e1 = await elbow(); await shot("3-skeleton");
  ok(e0.join() !== e1.join(), `(5) Auto-fit moved the joints onto the parts (right elbow ${e0} -> ${e1})`);
  await p.click('.ced-tpl[data-tpl="quadruped"]'); await wait(150); const q1 = await rig(); await p.click('.ced-tpl[data-tpl="biped"]'); await wait(150); const q2 = await rig();
  ok(q1.template === "quadruped" && q1.bones.some((x) => x.id === "tail") && q2.template === "biped" && q2.name === "Hero", `(6) template cards swap the skeleton (${q1.template}, ${q1.bones.length} bones -> ${q2.template}); a name you typed stays (${q2.name})`);
  await p.click(".ced-autofit"); await wait(150);
  // ③ Attach: box-select on empty stage, multi-attach by names
  await p.click(".ced-next"); await p.waitForSelector(".ced-slot"); await wait(300);
  const st = await p.locator(".ced-stage").boundingBox(), legR = await S(() => window.__t2ced.part("leg_r")), footL = await S(() => window.__t2ced.part("foot_l"));
  await p.mouse.move(st.x + 90, legR[1] - 10); await p.mouse.down(); await p.mouse.move(st.x + st.width / 2, legR[1] + 40, { steps: 5 }); await p.mouse.move(st.x + st.width - 30, footL[1] + 30, { steps: 8 }); await shot("4-boxselect"); await p.mouse.up(); await wait(150);
  const sels = await p.$$eval(".ced-slot.on b", (e) => e.map((q) => q.textContent));
  ok(sels.includes("leg_r") && sels.includes("leg_l") && sels.includes("foot_l") && !sels.includes("head") && !!(await p.$(".ced-multi")), `(7) drag a box on empty stage: ${sels.length} parts selected (${sels.join(" ")}), the "N parts selected" card shows`);
  await p.click(".ced-multi-attach"); await wait(150); let r = await rig();
  ok(r.partNames.leg_r === "thR" && r.partNames.leg_l === "thL" && r.partNames.foot_l === "ftL", `(8) Attach (each by its name): leg_r ${r.partNames.leg_r}, leg_l ${r.partNames.leg_l}, foot_l ${r.partNames.foot_l}`);
  // Ctrl+click two slots, drag one of them onto the chest bone: both go
  await p.click('.ced-slot:has(b:text-is("arm_r"))'); await p.keyboard.down("Control"); await p.click('.ced-slot:has(b:text-is("arm_l"))'); await p.keyboard.up("Control");
  const s2 = await p.$$eval(".ced-slot.on b", (e) => e.map((q) => q.textContent));
  const s0 = await p.locator('.ced-slot:has(b:text-is("arm_r"))').boundingBox(), chest = await S(() => window.__t2ced.bone("chest", 0.6));
  await p.mouse.move(s0.x + s0.width / 2, s0.y + s0.height / 2); await p.mouse.down(); await p.mouse.move(s0.x + 60, s0.y + 120, { steps: 5 }); await p.mouse.move(chest[0], chest[1], { steps: 10 }); await shot("5-dragtwo"); await p.mouse.up(); await wait(150); r = await rig();
  ok(s2.join() === "arm_r,arm_l" && r.partNames.arm_r === "chest" && r.partNames.arm_l === "chest", `(9) Ctrl+click = ${s2.join(" + ")}; dragging one slot onto the chest bone attached both (${r.partNames.arm_r}, ${r.partNames.arm_l})`);
  await p.selectOption(".ced-multi-to", "byname"); await p.click(".ced-multi-bend"); await p.click(".ced-multi-attach"); await wait(150); r = await rig();
  ok(r.partNames.arm_r === "uaR:uaR+faR" && r.partNames.arm_l === "uaL:uaL+faL", `(10) several parts: by name + Bend -> arm_r ${r.partNames.arm_r}, arm_l ${r.partNames.arm_l}`);
  await p.click(".ced-nearest"); await wait(150); const cnt = await p.$eval(".ced-count", (e) => e.textContent); r = await rig();
  ok(cnt === "11 of 11 parts attached" && !!r.partNames.scarf, `(11) Attach the rest (nearest bones): "${cnt}", scarf -> ${r.partNames.scarf}`); await shot("6-attach");
  // style: headings bold and bigger than the settings; a setting row lights up on hover
  const css = await p.evaluate(() => { const h = document.querySelector(".ced-card h4"), row = document.querySelector(".ced-side .ced-row, .ced-side .ced-check"), g = (e, k) => getComputedStyle(e)[k]; return { h: parseFloat(g(h, "fontSize")), w: Number(g(h, "fontWeight")), row: parseFloat(g(row, "fontSize")), bg0: g(row, "backgroundColor") }; });
  await p.hover(".ced-side .ced-row, .ced-side .ced-check"); await wait(200); const bg1 = await p.$eval(".ced-side .ced-row, .ced-side .ced-check", (e) => getComputedStyle(e).backgroundColor);
  ok(css.h >= css.row + 1 && css.h <= css.row + 2 && css.w >= 700 && bg1 !== css.bg0, `(12) card heading ${css.h}px / ${css.w} vs settings ${css.row}px; row hover ${css.bg0} -> ${bg1}`);
  // ④ IK / FK (K3: a tab of the Skeleton step): box-select bones, lock them together
  await p.click('.ced-step[data-step="skeleton"]'); await wait(200); await p.click('.ced-skel-tabs [data-sub="bones"]'); await wait(300);
  const ua = await S(() => window.__t2ced.bone("uaR", 0.5)), ha = await S(() => window.__t2ced.bone("haR", 0.5)), fa = await S(() => window.__t2ced.bone("faR", 0.5));
  const x1 = Math.max(ua[0], ha[0], fa[0]) + 12, y0 = Math.min(ua[1], ha[1], fa[1]) - 12, y1 = Math.max(ua[1], ha[1], fa[1]) + 12;
  await p.mouse.move(st.x + 90, y0); await p.mouse.down(); await p.mouse.move(x1, y1, { steps: 8 }); await p.mouse.up(); await wait(150);
  const hd = await p.$eval(".ced-multi-bones h4", (e) => e.textContent).catch(() => "");
  await p.click(".ced-mb-lock"); await wait(100); r = await rig(); const locked = r.bones.filter((x) => x.lock).map((x) => x.id);
  ok(["uaR", "faR", "haR"].every((q) => locked.includes(q)) && !locked.includes("head"), `(13) ④ drag a box round the right arm: "${hd}"; Lock all -> ${locked.join(" ")}`); await shot("7-bones");
  // one bone: role and side
  const nk = await S(() => window.__t2ced.bone("neck", 0.5)); await p.mouse.click(nk[0], nk[1]); await wait(100);
  await p.selectOption(".ced-role", "extra"); await p.click('.ced-side-btn[data-side="L"]'); await wait(100); r = await rig(); const neck = r.bones.find((x) => x.id === "neck");
  await p.selectOption(".ced-role", "neck"); await p.click('.ced-side-btn[data-side="C"]');
  ok(neck.role === "extra" && neck.side === "L", `(14) bone card: Role -> ${neck.role}, Side -> ${neck.side} (set back)`); await shot("8-bone");
  // Back / Next / steps done
  const st4 = await steps(); await p.click(".ced-back"); await wait(200); const st3 = await steps();
  ok(st4.join() === "import✓,views✓,skeleton*,attach,bend,finish" && st3.includes("views*") && !!(await p.$(".cv-stage")), `(15) steps done ✓ (${st4.join(" ")}); ◀ Back -> ${st3.find((q) => q.includes("*"))}`);
  await p.click(".ced-done"); await wait(150);
  ok(!(await p.$(".ced-win")) && (await rig()).parts.length === 11, "(16) Done: the editor closes, 11 parts attached");
  // a new character cancelled = nothing added
  const n0 = await S(() => Object.keys(window.__t2.useApp.getState().doc.scene.nodes).length);
  await p.click(".char-new"); await p.click(".ced-stick"); await p.waitForSelector(".ced-found-item"); const n1 = await S(() => Object.keys(window.__t2.useApp.getState().doc.scene.nodes).length);
  await p.click(".ced-cancel"); if (await p.$('.t2-dialog.ask [data-ask="Don\'t save"]')) await p.click('.t2-dialog.ask [data-ask="Don\'t save"]'); await wait(150); const n2 = await S(() => Object.keys(window.__t2.useApp.getState().doc.scene.nodes).length);
  ok(n1 > n0 && n2 === n0 && !(await p.$(".ced-win")), `(17) ＋ New character > stick person > Cancel: nothing added (${n0} -> ${n1} -> ${n2} nodes)`);
  ok(!(await p.$(".char-add-stick")) && !(await p.$(".char-rig-sel")) && !(await p.$(".char-template")) && !!(await p.$(".char-new")), "(18) sidebar: the old New character section is gone; ＋ New character… is there");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
