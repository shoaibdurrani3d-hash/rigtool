// F8 (facial clip copy / paste + the 📚 Facial Clip Library) on Examples 21 (Ben + Sam, the base character twice): the example's pasted take
// drives Sam with his own bone, ⧉ Copy / 📋 Paste in the Face Puppet window onto the other character, Ctrl+X / Ctrl+V on the timeline,
// the bar's right-click menu (Duplicate, ★ Add to the library), the library window (13 ready-made, User Created, double-click, ▶ watch,
// drag onto a 🎬 row), the guide.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e))); p.on("dialog", (d) => d.accept());
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "face"); localStorage.removeItem("t2.editorWins.v2"); localStorage.removeItem("t2.presets.fclip"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  const ids = await S(async () => {
    const ex = await import("/tests/fixtures/charExamples.ts"), r = ex.exampleDoc(ex.CHAR_EXAMPLES.find((q) => q.id === "fcliplib")), a = window.__t2.useApp.getState();
    a.loadDoc({ ...a.doc, scene: r.doc.scene }); window.__t2.useApp.getState().select([r.select]);
    const sc = window.__t2.useApp.getState().doc.scene; return { ben: r.select, sam: Object.values(sc.nodes).find((n) => n.name === "Sam").id };
  });
  await wait(300);
  const clips = (c) => S((c) => (window.__t2.useApp.getState().doc.scene.anim.fclips || []).filter((q) => q.char === c).map((q) => ({ id: q.id, name: q.name, at: q.at, len: q.len, keys: Object.keys(q.keys) })), c);
  const sel = (c) => S((c) => window.__t2.useApp.getState().select([c]), c), frame = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  const rigAt = (c, f) => S(([c, f]) => { window.__t2.useApp.getState().setFrame(f); return window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig; }, [c, f]);
  // (1) the example: Ben's take pasted on Sam at 60 - Sam's own head bone, and it plays on him
  let B = await clips(ids.ben), M = await clips(ids.sam); const hbS = await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.bones.find((q) => q.role === "head").id, ids.sam);
  const pasted = M.find((q) => q.name === "Ben talks");
  ok(B.length === 3 && M.length === 3 && pasted && pasted.at === 60 && pasted.keys.includes("rig.r." + hbS), `(1) Examples 21: Ben ${B.map((q) => q.name).join(", ")} · Sam ${M.map((q) => q.name).join(", ")} - the pasted take uses Sam's own head bone`);
  const r70 = await rigAt(ids.sam, 70), b70 = await rigAt(ids.ben, 30);
  ok(Math.abs(r70.hx) > 0.05 && Math.abs(b70.hx) > 0.05, `(1) Sam talks at 70 (hx ${r70.hx.toFixed(2)}), Ben at 30 (hx ${b70.hx.toFixed(2)})`);
  // (2) Face Puppet window: ⧉ Copy Ben's Nod yes, select Sam, playhead 20, 📋 Paste
  await p.click(".fp-open"); await p.waitForSelector('[data-editor="fpup"] [data-fclip]', { timeout: 8000 }); await sel(ids.ben); await wait(200);
  const nod = B.find((q) => q.name === "Nod yes"); await p.click(`[data-editor="fpup"] [data-fclip="${nod.id}"] [data-fcb="copy"]`); await wait(100);
  await sel(ids.sam); await frame(20); await wait(200); await p.click('[data-editor="fpup"] [data-fcb="paste"]'); await wait(200);
  M = await clips(ids.sam); ok(M.length === 4 && M.some((q) => q.name === "Nod yes" && q.at === 20), `(2) ⧉ Copy on Ben's Nod yes, 📋 Paste with Sam selected at 20: Sam has ${M.length} clips (Nod yes at 20)`);
  // (3) the timeline: click Ben's "Ben talks" bar, Ctrl+X; select Sam, playhead 0, Ctrl+V
  await S(() => window.__t2.useApp.setState({ timeline: true })); await sel(ids.ben); await wait(400);
  const talk = B.find((q) => q.name === "Ben talks"); let bar = await p.$(`[data-fcbar="${talk.id}"]`); let bb = await bar.boundingBox();
  await p.mouse.click(bb.x + 12, bb.y + bb.height / 2); await wait(150); await p.keyboard.press("Control+x"); await wait(200);
  B = await clips(ids.ben); ok(B.length === 2 && !B.some((q) => q.id === talk.id), `(3) Ctrl+X on the picked bar: Ben has ${B.length} clips left`);
  await sel(ids.sam); await frame(100); await wait(150); await p.keyboard.press("Control+v"); await wait(250);
  M = await clips(ids.sam); ok(M.length === 5 && M.some((q) => q.name === "Ben talks" && q.at === 100), `(3) Ctrl+V with Sam selected at 100: the cut take is on Sam (${M.length} clips)`);
  // (4) right-click a bar: the menu; ⧉ Duplicate after it
  const hap = M.find((q) => q.name === "Happy"); await wait(300); bar = await p.$(`[data-fcbar="${hap.id}"]`); await bar.scrollIntoViewIfNeeded(); await wait(150); bb = await bar.boundingBox();
  await p.mouse.click(bb.x + 12, bb.y + bb.height / 2, { button: "right" }); await wait(150);
  const menu = await p.textContent(".tl-clipmenu").catch(() => "");
  ok(/Copy/.test(menu) && /Cut/.test(menu) && /Paste/.test(menu) && /Duplicate/.test(menu) && /Add to the library/.test(menu), "(4) right-click a clip bar: Copy · Cut · Paste · Duplicate after it · ★ Add to the library · Delete");
  await p.click('.tl-clipmenu [data-tcm="dup"]'); await wait(200); M = await clips(ids.sam); const h0 = M.find((q) => q.id === hap.id);
  ok(M.filter((q) => q.name === "Happy").length === 2 && M.some((q) => q.name === "Happy" && q.at === h0.at + h0.len), `(4) ⧉ Duplicate after it: a second Happy right after the first`);
  // (5) ★ Add to the library (menu), then the 📚 window: 13 ready-made + 1 User Created
  bar = await p.$(`[data-fcbar="${hap.id}"]`); await bar.scrollIntoViewIfNeeded(); await wait(150); bb = await bar.boundingBox(); await p.mouse.click(bb.x + 12, bb.y + bb.height / 2, { button: "right" }); await wait(150);
  await S(async (id) => { const FC = await import("/src/core/faceClips.ts"), a = window.__t2.useApp.getState(); a.setScene(FC.setFClip(a.doc.scene, id, { name: "Sam smiles" }), "rename"); }, hap.id); await wait(100);
  await p.click('.tl-clipmenu [data-tcm="save"]'); await wait(250);
  await p.click('[data-editor="fpup"] [data-fcb="lib"]'); await p.waitForSelector('[data-editor="fclib"] .fcl-item', { timeout: 8000 });
  const nR = (await p.$$('[data-editor="fclib"] [data-fcl-sec="ready"] .fcl-item')).length, uTxt = await p.textContent('[data-editor="fclib"] [data-fcl-sec="user"]');
  ok(nR === 13 && /Sam smiles/.test(uTxt), `(5) ★ Add to the library + the 📚 Facial Clip Library: ${nR} ready-made, User Created has "Sam smiles"`);
  // (6) double-click a ready-made clip = on the selected character at the playhead
  await sel(ids.sam); await frame(130); await wait(150); await p.dblclick('[data-editor="fclib"] [data-fcl="r:shake"] .fcl-txt'); await wait(250);
  M = await clips(ids.sam); ok(M.some((q) => q.name === "Shake no" && q.at === 130), "(6) double-click Shake no: on Sam at 130");
  // (7) ▶ watch: the face moves, nothing is added; ■ stops and the face is back
  const n7 = M.length, hy0 = (await rigAt(ids.sam, 0)).hy; await p.click('[data-editor="fclib"] [data-fcl="r:nod"] [data-fclb="pv"]'); await wait(260);
  const hyPv = await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.hy, ids.sam); await p.click('[data-editor="fclib"] [data-fcl="r:nod"] [data-fclb="pv"]'); await wait(150);
  const hyBack = await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.hy, ids.sam);
  ok(Math.abs(hyPv - hy0) > 0.05 && hyBack === hy0 && (await clips(ids.sam)).length === n7, `(7) ▶ Nod yes plays on Sam (hy ${hy0} → ${hyPv.toFixed(2)}), ■ stops (back to ${hyBack}); no clip added`);
  // (8) drag a ready-made clip onto Ben's 🎬 row at frame 70
  await sel(ids.ben); await wait(300); const lane = await p.$(`[data-fclane="${ids.ben}"]`); await lane.scrollIntoViewIfNeeded(); await wait(150); const lb = await lane.boundingBox();
  const nb = await (await p.$(`[data-fcbar="${nod.id}"]`)).boundingBox(), src = await (await p.$('[data-editor="fclib"] [data-fcl="r:glance"] .fcl-txt')).boundingBox(), tx = nb.x + 1;      // dropped where Nod yes starts (frame 70)
  await p.mouse.move(src.x + 10, src.y + 6); await p.mouse.down(); await p.mouse.move(src.x + 40, src.y + 30, { steps: 4 }); await p.mouse.move(tx, lb.y + lb.height / 2, { steps: 8 }); await wait(100); await p.mouse.up(); await wait(250);
  B = await clips(ids.ben); const g = B.find((q) => q.name === "Glance left / right");
  ok(g && Math.abs(g.at - 70) <= 1, `(8) Glance left / right dragged onto Ben's 🎬 row where Nod yes starts (70): on Ben at ${g && g.at}`);
  // (9) ＋ on the User Created clip = on Ben at the playhead (carried from Sam by part)
  await frame(4); await wait(100); await p.click('[data-editor="fclib"] [data-fcl-sec="user"] [data-fclb="add"]'); await wait(250);
  B = await clips(ids.ben); ok(B.some((q) => q.name === "Sam smiles" && q.at === 4), "(9) ＋ on your saved clip: \"Sam smiles\" on Ben at 4");
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.click('[data-editor="fclib"] .guide-btn'); await wait(200); ok(/Facial Clip Library/.test(await p.textContent("body")) && /Ready-made/.test(await p.textContent("body")), "(10) the 📖 guide explains the library and copy / paste");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  console.log(fails ? fails + " FAILED" : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
