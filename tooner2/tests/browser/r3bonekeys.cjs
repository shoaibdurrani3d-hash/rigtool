// owner 2026-12-10: "need to have option to delete copy and move bone data in timeline, so I can easily copy from one bone to another"
//  - a bone picked in the Bone Editor / Pose bones: Ctrl+C copies its keys, pick another bone, Ctrl+V pastes them onto it at the playhead
//  - a chain's keys (rows selected in the timeline) paste onto the picked bone and the bones below it, in order
//  - a bone row's right-click menu: select / copy / cut (= move onto another bone) / paste here / delete
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const OUT = process.env.OUT || "r3bonekeys-out", URL = process.env.URL || "http://localhost:5200/";
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "animate");
  // an object with two 3-bone chains: arm A (A1 > A2 > A3) keyed, arm C (C1 > C2 > C3) not
  await S(async () => {
    const st = window.__t2.useApp.getState(), M = await import("/src/core/mods.ts");
    const shape = { id: "o1", kind: "shape", name: "Body", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 960, y: 540, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 700, h: 400 }, fill: { type: "solid", color: "#c9a26b" }, stroke: null };
    const ch = (n, y) => [0, 1, 2].map((i) => ({ id: n + (i + 1), n: n + (i + 1), par: i ? n + i : null, h: [-300 + i * 200, y], t: [-100 + i * 200, y] }));
    const m = M.newMod("bones", ["o1"]); m.id = "rig"; m.p = { ...m.p, bones: JSON.stringify([...ch("A", -100), ...ch("C", 100)]), pins: "[]" };
    const tracks = { "mod:rig": { "p.r_A1": [{ f: 0, v: 0 }, { f: 20, v: 30 }], "p.r_A2": [{ f: 0, v: 0 }, { f: 20, v: -45 }], "p.s_A3": [{ f: 10, v: 1.5 }] } };
    st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#24304a" }, nodes: { o1: shape }, root: ["o1"], mods: [m], anim: { fps: 24, frames: 96, tracks } } });
    window.__t2.useApp.setState({ timeline: true });
    const rc = document.querySelector(".t2-gl").getBoundingClientRect(); st.setView({ cx: 960, cy: 540, zoom: Math.min(rc.width / 1920, rc.height / 1080) * 0.9 });
  });
  await S(() => window.__t2.useApp.setState({ timeline: true })); await wait(300);
  const tr = () => S(() => window.__t2.useApp.getState().doc.scene.anim.tracks["mod:rig"]);
  const pick = (bone) => S((bone) => import("/src/ui/boneEditor.tsx").then((M) => { window.__t2.useApp.getState().select(["o1"]); M.useBoneEd.getState().set({ sel: bone, mode: "edit" }); }), bone);
  await S(() => window.__t2.useApp.getState().setTool("fpose")); await wait(150);
  // ---- Ctrl+C on bone A1 (canvas side), pick C1, Ctrl+V at frame 40 ----
  await pick("A1"); await p.mouse.click(800, 300); await pick("A1"); await p.keyboard.press("Control+c"); await wait(60);
  await pick("C1"); await S(() => window.__t2.useApp.getState().setFrame(40)); await p.keyboard.press("Control+v"); await wait(120);
  let t = await tr();
  ok(JSON.stringify((t["p.r_C1"] || []).map((k) => [k.f, k.v])) === JSON.stringify([[40, 0], [60, 30]]), `A1's turn keys pasted onto C1 at frame 40 (${JSON.stringify((t["p.r_C1"] || []).map((k) => [k.f, k.v]))})`);
  ok(t["p.r_A1"].length === 2, "A1 keeps its keys (copy, not move)");
  // ---- the timeline: open the Free bones row, select A1 + A2 rows (a chain), Ctrl+C, pick C1, Ctrl+V at frame 70 ----
  const row = (bone, what = "turn") => p.locator(".tl-row.tlprop .pl", { hasText: `🦴 ${bone} ${what}` });
  if (!(await row("A1").count())) { const tw = p.locator('.tl-layer[data-layer="mod:rig"] .tw'); if (await tw.count()) await tw.click(); await wait(100); }
  ok(await row("A1").count() === 1 && await row("A2").count() === 1, "the timeline lists the keyed bones by name");
  await row("A1").click(); await row("A2").click({ modifiers: ["Shift"] }); await wait(60);
  await p.keyboard.press("Control+c"); await wait(60);
  await pick("C1"); await S(() => window.__t2.useApp.getState().setFrame(70)); await p.keyboard.press("Control+v"); await wait(120);
  t = await tr();
  ok((t["p.r_C1"] || []).some((k) => k.f === 70 && k.v === 0) && (t["p.r_C1"] || []).some((k) => k.f === 90 && k.v === 30) && JSON.stringify((t["p.r_C2"] || []).map((k) => [k.f, k.v])) === JSON.stringify([[70, 0], [90, -45]]), "a copied chain (A1 + A2) pastes onto C1 and the bone below it (C2), in order");
  // ---- right-click A3's row: Cut, pick C3, Ctrl+V = the keys MOVE onto C3 ----
  await row("A3", "length").click({ button: "right" }); await wait(80);
  ok(await p.locator(".tl-bonemenu").count() === 1 && await p.locator(".tl-bonemenu b", { hasText: "A3" }).count() === 1, "right-click a bone's row: its menu (select / copy / cut / paste / delete)");
  await p.screenshot({ path: path.join(OUT, "1-bone-row-menu.png") });
  await p.click('.tl-bonemenu [data-tbm="cut"]'); await wait(80); t = await tr();
  ok(!t["p.s_A3"] || !t["p.s_A3"].length, "Cut: A3's keys are gone from A3");
  await pick("C3"); await S(() => window.__t2.useApp.getState().setFrame(10)); await p.keyboard.press("Control+v"); await wait(120); t = await tr();
  ok(JSON.stringify((t["p.s_C3"] || []).map((k) => [k.f, k.v])) === JSON.stringify([[10, 1.5]]), "pasted onto C3: A3's length key moved to C3");
  // ---- right-click C2's row: Delete all its keys ----
  await row("C2").click({ button: "right" }); await wait(80); await p.click('.tl-bonemenu [data-tbm="delete"]'); await wait(80); t = await tr();
  ok(!t["p.r_C2"] || !t["p.r_C2"].length, "menu › Delete: all of C2's keys removed");
  // ---- menu › Paste onto (a row's bone): copy A2 from its menu, paste onto C1's row at frame 5 ----
  await row("A2").click({ button: "right" }); await p.click('.tl-bonemenu [data-tbm="copy"]'); await S(() => window.__t2.useApp.getState().setFrame(5));
  await row("C1").click({ button: "right" }); await p.click('.tl-bonemenu [data-tbm="paste"]'); await wait(80); t = await tr();
  ok((t["p.r_C1"] || []).some((k) => k.f === 5 && k.v === 0) && (t["p.r_C1"] || []).some((k) => k.f === 25 && k.v === -45), "menu › Paste onto C1: A2's keys at frame 5");
  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
