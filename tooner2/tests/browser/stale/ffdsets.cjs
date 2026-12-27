// FFD part sets (owner 2026-12-09): Shift+click parts in the FFD Editor -> Make part set -> one lattice bends all of them, the parts stay in
// the character (no group: bones / Attach keep them); an older FFD on a group inside a character -> Ungroup into a part set.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 950 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charMode", "object"); } catch {} });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await S(() => { const a = window.__t2.useApp.getState(); a.loadDoc({ ...a.doc, scene: { ...a.doc.scene, nodes: {}, root: [], mods: [] } }); }); await wait(200);
  await p.click('.char-lib-item[data-ready="base"]'); await wait(400);
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  // two parts (an arm's upper + lower part, else any two) and their centres on screen
  const info = await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig);
    const shapes = (id) => { const n = sc.nodes[id]; return !n ? [] : n.kind === "shape" ? [id] : n.children.flatMap(shapes); };
    const ctr = (id) => { const a = shapes(id).flatMap((q) => window.__t2.anchorsOf(q)); if (!a.length) return null; const xs = a.map((q) => q[0]), ys = a.map((q) => q[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; };
    const parts = ch.children.map((id) => sc.nodes[id]).filter((n) => n.visible).map((n) => ({ id: n.id, name: n.name, c: ctr(n.id) })).filter((q) => q.c);
    const arm = parts.filter((q) => /arm/i.test(q.name)); return { ch: ch.id, kids: ch.children.length, two: arm.length >= 2 ? arm.slice(0, 2) : parts.slice(0, 2) }; });
  const [A, B] = info.two, at = (q) => S(([x, y]) => window.__t2.worldToClient(x, y), q.c);
  await p.keyboard.press("f"); await S(() => window.__t2.useApp.getState().select([]));
  await p.keyboard.down("Shift"); await p.mouse.click(...(await at(A))); await p.mouse.click(...(await at(B))); await p.keyboard.up("Shift"); await wait(150);
  const sel = await S(() => window.__t2.useApp.getState().selection);
  ok(sel.length === 2 && sel[0] === A.id && sel[1] === B.id, `(1) FFD Editor: Shift+click two parts (${A.name}, ${B.name}) picks both`);
  await p.fill(".ffd-setname", "Left arm"); await p.click(".ffd-makeset"); await wait(200);
  const st = await S((ch) => { const sc = window.__t2.useApp.getState().doc.scene, m = (sc.mods ?? []).find((q) => q.type === "ffd"); return { m: m && { t: m.targets[0], parts: m.p.parts, set: m.p.set }, kids: sc.nodes[ch].children.length, groups: Object.values(sc.nodes).filter((n) => n.kind === "group" && n.parent === ch).length, sel: window.__t2.useApp.getState().selection }; }, info.ch);
  ok(st.m && st.m.t === A.id && st.m.parts === B.id && st.m.set === "Left arm", `(2) Make part set: one FFD layer on ${A.name} that also lists ${B.name} (${JSON.stringify(st.m)})`);
  ok(st.kids === info.kids, "(3) nothing regrouped: the character keeps all its parts (bones / Attach still see them)");
  // a big key: the whole lattice moves right -> the second part is drawn bent too
  const shot = async (q) => { const [x, y] = await at(q); return (await p.screenshot({ clip: { x: x - 40, y: y - 40, width: 80, height: 80 } })).toString("base64"); };
  const plain = () => S(() => { const s = window.__t2.useApp.getState(); s.setTool("select"); s.select([]); });      // no lattice / selection drawn over it
  await plain(); await wait(200);
  const b0 = await shot(B);
  await S(() => { const T = window.__t2, s = T.useApp.getState(), sc = s.doc.scene, m = sc.mods.find((q) => q.type === "ffd"); const n = (Number(m.p.nx) || 5) * (Number(m.p.ny) || 5); s.setScene(T.ffd.writeFfdKey(sc, m.id, s.frame, Array.from({ length: n * 2 }, (_, k) => (k % 2 ? 0 : 0.35))), "k"); }); await plain(); await wait(400);
  const b1 = await shot(B);
  ok(b0 !== b1, `(4) a key on the set's lattice bends ${B.name} too (it is not the part the set rides on)`);
  await S((a) => { const s = window.__t2.useApp.getState(); s.select([a]); s.setTool("ffd"); }, A.id); await wait(200);
  ok(await p.locator('.guide-btn[data-guide="ffd-sets"]').count() > 0, "(5) the Part sets section has its 📖 guide");
  // an older FFD on a group inside the character -> Ungroup into a part set
  await S(([ch, a, bb]) => { const T = window.__t2, s = T.useApp.getState(); let sc = { ...s.doc.scene, mods: [] }; const kids = sc.nodes[ch].children, at0 = kids.indexOf(a);
    const g = { id: "oldgrp", kind: "group", name: "Old arm group", parent: ch, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: [a, bb] };
    const nodes = { ...sc.nodes, oldgrp: g, [a]: { ...sc.nodes[a], parent: "oldgrp" }, [bb]: { ...sc.nodes[bb], parent: "oldgrp" }, [ch]: { ...sc.nodes[ch], children: [...kids.slice(0, at0).filter((q) => q !== bb), "oldgrp", ...kids.slice(at0 + 1).filter((q) => q !== bb)] } };
    sc = { ...sc, nodes }; const r = T.ffd.addFfdLayer(sc, "oldgrp", "FFD 1", {}); s.setScene(r.scene, "old"); s.select(["oldgrp"]); }, [info.ch, A.id, B.id]); await wait(250);
  await p.click(".ffd-ungroupset"); await wait(200);
  const u = await S((ch) => { const sc = window.__t2.useApp.getState().doc.scene, m = (sc.mods ?? []).find((q) => q.type === "ffd"); return { grp: !!sc.nodes.oldgrp, kids: sc.nodes[ch].children.length, m: m && { t: m.targets[0], parts: m.p.parts } }; }, info.ch);
  ok(!u.grp && u.kids === info.kids && u.m && u.m.t === A.id && u.m.parts === B.id, `(6) Ungroup into a part set: the group is gone, the parts are back in the character, the FFD is a set (${JSON.stringify(u)})`);
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(process.exitCode ? "FAILED" : "all ok");
})();
