// Tooner 2 round 7 phase 7c: cards / boards / meters (Shift+C), kinds, items one by one, ticks, meter filling over time, portrait token
// showing a scene object.   Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5q.cjs   (SHOTS=1: docs/shots/ui/cards-*.png)
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 })).newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const probe = async (pts) => { await S(() => window.__t2.idle()); await p.waitForTimeout(150); await S(() => window.__t2.idle()); return S((q) => window.__t2.probe(q), pts); };
  const frame = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  const blur = () => S(() => document.activeElement && document.activeElement.blur());
  const sh = (id, x, y, geom, c) => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom, fill: { type: "solid", color: c }, stroke: null });
  const ns = [sh("Bg", 960, 540, { type: "rect", w: 1920, h: 1080 }, "#2a2438"), sh("Hero", 1700, 950, { type: "ellipse", rx: 60, ry: 60 }, "#e03030")];
  await S((ns) => { const s = window.__t2.useApp.getState(), o = {}; for (const n of ns) o[n.id] = n; s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, nodes: o, root: ns.map((n) => n.id), lights: [], anim: { fps: 24, frames: 240, tracks: {} }, mods: undefined, sun: undefined } }); window.__t2.useApp.setState({ tool: "select" }); }, ns);
  await p.keyboard.press("Home"); await p.waitForTimeout(200);
  const w2c = (x, y) => S(([x, y]) => window.__t2.worldToClient(x, y), [x, y]);
  // (1) Shift+C + click = a parchment card at frame 0
  await p.keyboard.press("Shift+C"); let [cx, cy] = await w2c(800, 500); await p.mouse.click(cx, cy);
  const gid = await S(() => window.__t2.useApp.getState().selection[0]);
  ok(!!gid && (await S((id) => window.__t2.useApp.getState().doc.scene.nodes[id].extra?.card?.kind, gid)) === "parchment" && (await p.locator(".card-editor").isVisible()), "(1) Shift+C + click adds a parchment card with its editor");
  const paperPx = async () => (await probe([[800, 420]]))[0];
  await frame(0); const p0 = await paperPx(); await frame(60); const p60 = await paperPx();
  ok(p60[0] > 200 && p60[1] > 190 && Math.abs(p0[0] - 0x2a) < 20, `(1) it drops in: background at frame 0, cream paper later (${p0.slice(0, 3)} -> ${p60.slice(0, 3)})`);
  // (2) checklist: ticks draw on after their boxes
  await p.click('.card-kinds [data-kind="checklist"]'); await p.fill(".card-stagger", "12");
  const tickAt = await S((id) => { const s = window.__t2.useApp.getState().doc.scene; const t = Object.values(s.nodes).find((n) => n.name === "tick" && (() => { let q = n; while (q.parent) { if (q.parent === id) return true; q = s.nodes[q.parent]; } return false; })()); return t ? t.extra.drawOn.at : null; }, gid);
  ok(tickAt !== null && tickAt > 10, `(2) Checklist: ticked items get a tick that draws on (at frame ${tickAt})`);
  // (3) meter fills from 20% to 85%
  await p.click('.card-kinds [data-kind="meter"]'); await p.fill(".mt-v0", "10"); await p.fill(".mt-v1", "90");
  const bar = Array.from({ length: 30 }, (_, k) => [800 - 300 + k * 20, 512]), filled = (q) => q.filter((c) => c[0] > 180 && c[2] < 120).length;
  await frame(6); const f6 = filled(await probe(bar)); await frame(60); const f60 = filled(await probe(bar));
  ok(f60 > f6 + 10, `(3) Meter: the bar fills over time (${f6} -> ${f60} lit samples)`);
  // (4) poll board: a portrait shows the Hero object inside the token
  await p.click('.card-kinds [data-kind="poll"]'); await p.selectOption('.card-item[data-i="0"] .ci-art', "Hero");
  const tokPos = await S((id) => { const s = window.__t2.useApp.getState().doc.scene, g = s.nodes[id]; const tk = Object.values(s.nodes).find((n) => n.extra?.cardu?.role === "art"); return tk ? [g.t.x + tk.t.x, g.t.y + tk.t.y] : null; }, gid);
  await frame(90); const tp = (await probe([tokPos]))[0];
  ok(tokPos && tp[0] > 180 && tp[1] < 90, `(4) Poll board: the token shows the chosen object (red hero, ${tp.slice(0, 3)})`);
  // (5) stats panel: one meter per item; values editable
  await p.click('.card-kinds [data-kind="stats"]'); ok((await p.locator(".card-item").count()) === 3, "(5) Stats panel: one row per stat");
  await p.click(".card-add-item"); ok((await p.locator(".card-item").count()) === 4, "(5) + item adds a stat");
  // (6) double-click a card part selects the card and puts the cursor in its text
  await frame(90); [cx, cy] = await w2c(800, 500); await S(() => window.__t2.useApp.getState().select([])); await p.mouse.dblclick(cx, cy);
  ok((await S(() => window.__t2.useApp.getState().selection[0])) === gid && (await S(() => window.__t2.useApp.getState().tool)) === "select", "(6) double-click on a card selects the card (not point editing)");
  if (process.env.SHOTS) {
    const sheet = async (file, list) => {
      await S(() => { const s = window.__t2.useApp.getState(), sc = s.doc.scene; s.loadDoc({ ...s.doc, scene: { ...sc, nodes: { Bg: sc.nodes.Bg, Hero: sc.nodes.Hero }, root: ["Bg", "Hero"] } }); window.__t2.useApp.setState({ tool: "select" }); });
      await frame(0);
      for (const [kind, x, y, sc] of list) { await blur(); await p.keyboard.press("Shift+C"); const [px, py] = await w2c(x, y); await p.mouse.click(px, py); await p.click(`.card-kinds [data-kind="${kind}"]`); await p.selectOption(".card-out", "stay");
        await S(([s]) => { const st = window.__t2.useApp.getState(), id = st.selection[0], sc0 = st.doc.scene, g = sc0.nodes[id]; st.setScene({ ...sc0, nodes: { ...sc0.nodes, [id]: { ...g, t: { ...g.t, sx: s, sy: s } } } }, "scale"); }, [sc]); }
      await S(() => window.__t2.useApp.getState().select([])); await frame(200); await S(() => window.__t2.idle()); await p.waitForTimeout(600); await S(() => window.__t2.idle());
      await p.screenshot({ path: file });
    };
    await sheet("docs/shots/ui/cards-1.png", [["parchment", 420, 230, 0.5], ["checklist", 1000, 240, 0.55], ["poll", 1520, 250, 0.4], ["meter", 420, 560, 0.7], ["stats", 1000, 640, 0.6], ["objective", 1500, 600, 0.5], ["comment", 450, 880, 0.55], ["points", 1480, 900, 0.45]]);
    await sheet("docs/shots/ui/cards-2.png", [["cork", 420, 250, 0.45], ["chain", 1300, 200, 0.5], ["chapter", 1000, 500, 0.6], ["bubble", 330, 640, 0.45], ["burst", 700, 680, 0.4], ["ribbon", 1450, 520, 0.5], ["brush", 1350, 760, 0.45], ["badge", 1700, 880, 0.4], ["datestamp", 460, 900, 0.55], ["torn", 1040, 900, 0.45]]);
  }
  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails ? `${fails} FAILED` : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
