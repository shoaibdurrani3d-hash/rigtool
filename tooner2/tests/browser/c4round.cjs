// Owner round 2026-12-04: no browser right-click menu; timeline: a row name = all its keys, a ruler frame = all keys in that column,
// Ctrl+A = every key, Delete removes the keys (never the object); the view is unlimited (typed 400) and turn presets key it;
// Alt + drag copies a character (its rig drives the copy); your own bones: rig a drawing as "Your own bones", Add bones tool, bind.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charTab", "all"); } catch {} }); await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#ece6d8" }, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: undefined, world: undefined } }); });
  const blocked = await p.evaluate(() => { const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true }); document.querySelector(".t2-viewport").dispatchEvent(e); return e.defaultPrevented; });
  ok(blocked, "(1) right-click: no browser menu (Reload / Back / Inspect)");
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.click(".char-new").then(() => p.click(".ced-stick")).then(() => p.click(".ced-done"));
  const cid = await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.extra && n.extra.rig).id);
  // keys on the view + an arm at 0 and 10
  await S((c) => { const { setKey } = window.__t2; const a = window.__t2.useApp.getState(); let sc = { ...a.doc.scene, anim: { fps: 24, frames: 48, tracks: { [c]: { "rig.view": [{ f: 0, v: 0 }, { f: 10, v: 90 }], "rig.r.uaR": [{ f: 0, v: 0 }, { f: 10, v: 60 }] } } } }; a.setScene(sc, "keys"); window.__t2.useApp.setState({ timeline: true }); }, cid);
  await p.waitForSelector(".t2-timeline");
  await p.click(`.tl-row[data-prop="${cid}|rig.view"] .pl`); await p.waitForTimeout(80);
  let n = await p.$$eval(".kf.sel", (e) => e.length); ok(n === 2, `(2) clicking the row name "View" selects its 2 keys (${n})`);
  const rb = await (await p.$(".tl-ruler")).boundingBox(), fx = await p.$eval(`.kf[data-kf="${cid}|rig.view|10"]`, (e) => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; });
  await p.mouse.click(fx, rb.y + rb.height / 2); await p.waitForTimeout(80);
  const sel10 = await p.$$eval(".kf.sel", (e) => e.map((x) => x.dataset.kf)); ok(sel10.length === 2 && sel10.every((k) => k.endsWith("|10")), "(3) clicking frame 10 on the ruler selects every key at frame 10: " + sel10.join(", "));
  await p.keyboard.press("Delete"); await p.waitForTimeout(80);
  let st = await S((c) => { const sc = window.__t2.useApp.getState().doc.scene; return { char: !!sc.nodes[c], v: sc.anim.tracks[c]["rig.view"].map((k) => k.f), a: sc.anim.tracks[c]["rig.r.uaR"].map((k) => k.f) }; }, cid);
  ok(st.char && st.v.join() === "0" && st.a.join() === "0", "(4) Delete removed only the selected keys, the character stays: " + JSON.stringify(st));
  await p.click(".tl-ruler"); await p.keyboard.press("Control+a"); await p.waitForTimeout(80);
  n = await p.$$eval(".kf.sel", (e) => e.length); ok(n >= 2, `(5) Ctrl+A in the timeline selects every key (${n})`);
  // unlimited view
  await p.click(".char-view-num"); await p.fill(".char-view-num", "400"); await p.keyboard.press("Enter"); await p.waitForTimeout(80);
  let v = await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.view, cid); ok(v === 400, "(6) typed view 400 (no 359 limit): " + v);
  await p.click('.char-view-btn[data-v="0"]'); await p.waitForTimeout(60); v = await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.view, cid);
  ok(v === 360, "(6) the Front button picks the nearest front (360, not back to 0): " + v);
  // V4: dragging along the turn widget turns smoothly, no jumps (from Front toward Side L: 360 -> 270, not back to 0)
  { const a = await p.locator('.char-turn-grid .char-view-btn[data-v="0"]').boundingBox(), e = await p.locator('.char-turn-grid .char-view-btn[data-v="270"]').boundingBox(), y = a.y + a.height / 2, vals = [];
    await p.mouse.move(a.x + a.width / 2, y); await p.mouse.down();
    for (let i = 1; i <= 12; i++) { await p.mouse.move(a.x + a.width / 2 + (e.x - a.x) * (i / 12), y); await p.waitForTimeout(30); vals.push(await S((c) => window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.view, cid)); }
    await p.mouse.up(); const mono = vals.every((v, i) => i === 0 || v <= vals[i - 1]), step = Math.max(...vals.slice(1).map((v, i) => Math.abs(v - vals[i])));
    ok(mono && step < 30 && vals[vals.length - 1] === 270, "(6) dragging along the turn widget turns smoothly, no jumps: " + vals.join(",")); }
  await S(() => window.__t2.useApp.getState().setFrame(20)); await p.click('.turn-preset[data-d="90"]'); await p.waitForTimeout(80);
  const tk = await S((c) => window.__t2.useApp.getState().doc.scene.anim.tracks[c]["rig.view"].filter((k) => k.f >= 20).map((k) => [k.f, k.v]), cid);
  const k20 = tk.find((k) => k[0] === 20), k32 = tk.find((k) => k[0] === 32); ok(k20 && k32 && k32[1] - k20[1] === 90, "(7) Turn right 90 preset keyed over 12 frames: " + JSON.stringify(tk));
  ok(await S((c) => (window.__t2.useApp.getState().doc.scene.nodes[c].extra.rig.morph || "auto") === "auto", cid), "(8) between drawings: Morph (auto) by default (its menu: Character Editor ⑥ › Drawing in this view)");
  // Alt + drag copies the character with its rig
  await S(() => { const a = window.__t2.useApp.getState(); a.setTool("select"); a.setFrame(0); a.setView({ cx: 960, cy: 600, zoom: 0.8 }); window.__t2.useApp.setState({ timeline: false }); }); await p.waitForTimeout(150);
  const [hx, hy] = await S((c) => { const sc = window.__t2.useApp.getState().doc.scene, ch = sc.nodes[c], t = Object.values(sc.nodes).find((q) => q.parent === c && q.name === "Torso"); return window.__t2.worldToClient(ch.t.x + t.t.x, ch.t.y + t.t.y); }, cid);
  await p.keyboard.down("Alt"); await p.mouse.move(hx, hy); await p.mouse.down(); await p.mouse.move(hx + 80, hy, { steps: 6 }); await p.mouse.up(); await p.keyboard.up("Alt"); await p.waitForTimeout(150);
  st = await S((c) => { const sc = window.__t2.useApp.getState().doc.scene, chars = Object.values(sc.nodes).filter((n) => n.extra && n.extra.rig), cp = chars.find((n) => n.id !== c); return { n: chars.length, partsOwn: cp ? cp.extra.rig.parts.every((q) => sc.nodes[q.node] && sc.nodes[q.node].parent === cp.id) : false, origX: sc.nodes[c].t.x, copyX: cp ? cp.t.x : null }; }, cid);
  ok(st.n === 2 && st.partsOwn && st.copyX > st.origX + 30, "(9) Alt + drag made a copy; its rig drives its own parts: " + JSON.stringify(st));
  // your own bones on a drawing
  await S(() => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, mk = (id, x, y, w, h) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w, h, r: 4 }, fill: { type: "solid", color: "#7ab" }, stroke: null });
    a.setScene({ ...sc, nodes: { ...sc.nodes, body: mk("body", 500, 300, 160, 60), tail: mk("tail", 360, 300, 120, 20) }, root: [...sc.root, "body", "tail"] }, "drawing"); a.select(["body", "tail"]); });
  await p.click(".char-new"); await p.click(".ced-use-sel"); await p.click('.ced-tab[data-tab="skeleton"]'); await p.click('.ced-tpl[data-tpl="custom"]'); await p.click('.ced-tab[data-tab="attach"]'); await p.click(".ced-nearest"); await p.click(".ced-done"); await p.waitForTimeout(120);
  const did = await S(() => { const sc = window.__t2.useApp.getState().doc.scene; return Object.values(sc.nodes).find((n) => n.extra && n.extra.rig && n.extra.rig.template === "custom").id; });
  ok(!!did, "(10) the drawing is rigged with 'Your own bones' (a root bone)");
  // V2: Add bones / Bind to nearest live in the Character Editor (② Skeleton: ➕ add bone, ③ Attach: Detach all + Attach the rest)
  await p.click(".char-open-editor"); await p.click('.ced-tab[data-tab="skeleton"]'); await p.click('.ced-tool[data-tool="addbone"]'); await p.waitForTimeout(200);
  const [ax, ay] = await S(() => window.__t2ced.world(420, 300)), [bx, by] = await S(() => window.__t2ced.world(320, 300));
  await p.mouse.move(ax, ay); await p.mouse.down(); await p.mouse.move(bx, by, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(100);
  let nb = await S((d) => window.__t2.useApp.getState().doc.scene.nodes[d].extra.rig.bones.length, did); ok(nb === 2, "(11) Add bones: dragging drew a new bone (" + nb + " bones)");
  await p.click('.ced-tab[data-tab="attach"]'); await p.click(".ced-detach-all"); await p.click(".ced-nearest"); await p.click(".ced-done"); await p.waitForTimeout(100);
  const bound = await S((d) => { const r = window.__t2.useApp.getState().doc.scene.nodes[d].extra.rig; return Object.fromEntries(r.parts.map((q) => [q.node, q.bone])); }, did);
  ok(bound.tail && bound.tail !== "root", "(12) Detach all + Attach the rest (nearest bones): the tail is on the new bone: " + JSON.stringify(bound));
  await p.click('.char-mode[data-cmode="edit"]'); await S(() => window.__t2.useApp.getState().select(["tail"])); await p.waitForTimeout(150);
  const rail = await p.$$eval(".t2-tools .rail-hidden button", (e) => e.map((q) => q.dataset.tool));
  ok(rail.length >= 13 && rail.includes("pen") && rail.includes("liquify") && rail.includes("paintbrush") && !rail.includes("bones") && !!(await p.$(".draw-picture")), "(13) ✎ Edit mode: the drawing tools on the left (" + rail.length + ": " + rail.join(" ") + ") + Picture into the shape (Look card)");
  await p.screenshot({ path: process.env.SHOT || "/tmp/c4round.png" });
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
