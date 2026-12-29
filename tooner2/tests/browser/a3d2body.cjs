// 3D-2: Import 3D Motion › Body tab as drawn (mockup 3d2_mock): offsets in degrees + presets, Z strength 0 - 600 + presets, Feet (Foot
// Rotation, Toe Roll + bend, toe contact), Back Character Auto / On / Off, Reset; Bones › Toe R / Toe L + ＋ Add toe bones; example 26;
// the guide.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "object"); localStorage.removeItem("t2.editorWins.v2"); localStorage.setItem("t2.poseTab", "3d"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), W = '[data-editor="m3d"]';
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await S(async () => { const m = await import("/tests/fixtures/charExamples.ts"), ex = m.CHAR_EXAMPLES.find((q) => q.id === "m3body"), r = m.exampleDoc(ex), a = window.__t2.useApp.getState(); a.newTab(r.doc); a.select([r.select]); });
  await wait(600);
  const chars = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; return Object.values(sc.nodes).filter((n) => n.extra && n.extra.rig).map((n) => ({ id: n.id, name: n.name, toes: n.extra.rig.bones.filter((b) => /^toe/.test(b.id)).length, bands: (n.extra.rig.m3 && n.extra.rig.m3.bands || []).map((q) => [q.name, q.o.hDeg ?? 0, q.o.zAmount, q.o.zOn]) })); });
  ok(chars.length === 3 && chars.every((c) => c.toes === 2) && chars[1].bands[0][1] === 4 && chars[2].bands[0][2] === 600, `(1) example 26: ${chars.map((c) => c.name + " (" + c.toes + " toes)").join(", ")}; uphill hip ${chars[1].bands[0][1]}°, Z ${chars[2].bands[0][2]}`);
  const tr = await S((id) => { const t = window.__t2.useApp.getState().doc.scene.anim.tracks[id]; return Object.keys(t).filter((k) => /^rig\.f\.toe/.test(k)).map((k) => t[k].filter((q) => Math.abs(q.v) > 3).length); }, chars[0].id);
  ok(tr.length === 2 && tr.every((n) => n > 1), `(1) Toe Roll keys on both toes (${tr.join(", ")} bent frames)`);
  // (2) the Body tab: open on the uphill Ben's band
  await S(async (id) => { const m = await import("/src/ui/motion3dPanel.tsx"); const sc = window.__t2.useApp.getState().doc.scene; await m.editBand(id, sc.nodes[id].extra.rig.m3.bands[0].id); }, chars[1].id);
  await p.waitForSelector(W); await p.click(`${W} .m3-tabs3 [data-tab="body"]`); await p.waitForSelector(`${W} .m3-body`);
  const vals = async () => S(async () => { const o = (await import("/src/ui/motion3dPanel.tsx")).useM3.getState().o; return { n: o.nDeg ?? 0, t: o.tDeg ?? 0, h: o.hDeg ?? 0, z: o.zAmount, zOn: o.zOn, back: o.back ?? "auto", toe: o.toeRoll !== false, bend: o.toeBend ?? 60 }; });
  let v = await vals();
  ok(v.h === 4 && v.t === 8 && v.n === -6 && (await p.getAttribute(`${W} [data-offp="uphill"]`, "class")).includes("on"), `(2) Body tab on the uphill band: Hip ${v.h}°, Torso ${v.t}°, Neck ${v.n}°, Uphill lit`);
  await p.click(`${W} [data-offp="tired"]`); await wait(400); v = await vals();
  ok(v.t === 16 && v.n === 14 && v.h === 2, "(2) Tired preset: Torso 16°, Neck 14°, Hip 2°");
  await p.click(`${W} [data-zp="600"]`); await wait(300); v = await vals(); ok(v.z === 600 && v.zOn, "(3) Z preset 600: Z on at 600");
  await p.click(`${W} [data-zp="0"]`); await wait(300); v = await vals(); ok(v.z === 0, "(3) Z preset 0 = flat");
  await p.click(`${W} [data-back="off"]`); await wait(300); v = await vals(); ok(v.back === "off", "(4) Back Character Off");
  ok(!(await p.$eval(`${W} .m3-toeroll`, (e) => e.disabled)) && v.toe, "(5) Toe Roll on (the character has toe bones)");
  await p.click(`${W} [data-m3b="bodyreset"]`); await wait(300); v = await vals();
  ok(v.n === 0 && v.t === 0 && v.h === 0 && v.z === 300 && !v.zOn && v.back === "auto" && v.toe && v.bend === 60, "(6) ↺ Reset: offsets 0, Z off at 300, Back Auto, Toe Roll on at 60 %");
  await p.click(`${W} .m3-body [data-guide="m3-body"]`); await p.waitForSelector('[data-guide-open="m3-body"]', { timeout: 5000 });
  const gt = await p.textContent('[data-guide-open="m3-body"]'); ok(/Motion Offset/.test(gt) && /Toe Roll/.test(gt), "(7) 📖 opens the Body tab guide: " + gt.slice(0, 40)); await S(async () => (await import("/src/ui/guideView.tsx")).useGuide.setState({ id: null })); await wait(200);
  await S(async () => (await import("/src/ui/editorWindows.tsx")).wm.close("m3d")); await wait(300);
  // (8) a character without toes: Body says so, Bones › ＋ Add toe bones adds them (one undo)
  const nid = await S(async () => { const m = await import("/tests/fixtures/charExamples.ts"), a = window.__t2.useApp.getState(), r = m.addLayeredCharacter(a.doc.scene); a.setScene(r.scene, "add"); a.select([r.id]); (await import("/src/ui/motion3dPanel.tsx")).open3DMotion([r.id]); return r.id; });
  await wait(400); await p.click(`${W} .m3-tabs3 [data-tab="body"]`); await wait(200);
  ok(/no toe bones/.test(await p.textContent(`${W} .m3-body`)) && (await p.$eval(`${W} .m3-toeroll`, (e) => e.disabled)), "(8) no toes: the Body tab says so, Toe Roll greyed");
  await p.click(`${W} .m3-tabs3 [data-tab="bones"]`); await wait(200); const h0 = await S(() => window.__t2.useApp.getState().history.past.length);
  await p.click(`${W} [data-m3b="addtoes"]`); await wait(500);
  const nt = await S((id) => window.__t2.useApp.getState().doc.scene.nodes[id].extra.rig.bones.filter((b) => /^toe/.test(b.id)).length, nid);
  ok(nt === 2 && (await S(() => window.__t2.useApp.getState().history.past.length)) === h0 + 1 && (await p.inputValue(`${W} select[data-slot="toeR"]`)) === "toeR" && !(await p.$(`${W} [data-m3b="addtoes"]`)), "(8) ＋ Add toe bones: Toe R / Toe L found, one undo step, the button gone");
  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.slice(0, 2).join(" | ") : ""));
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
