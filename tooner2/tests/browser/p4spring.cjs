// P4 (CTA plan: Spring Editor matched to Cartoon Animator + spring on / off keys + Preview by dragging the root bone)
//  - ◆ Off from here / On from here: hold keys of p.sprOn (frame 0 keeps what it was); off = the bones ease back onto their keyed pose,
//    on = a fresh spring (no jump); chips under the buttons; the timeline row 🌀 Spring on / off (green on, red outline off)
//  - Preview: press on the root bone and drag = the chain swings behind it; right-click = Preview off, the bone back; ● Record = bone keys
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const OUT = process.env.OUT || "p4spring-out", URL = process.env.URL || "http://localhost:5200/";
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { await S(() => window.__t2.idle()); await wait(80); await p.screenshot({ path: path.join(OUT, n + ".png") }); };
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 30000 });
  await p.click('button[data-mode="animate"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady && window.__t2.useApp.getState().mode === "animate");
  // a flag on a pole: 3 bones up (Bone_1 = the pole's root, holds; Bone_2 / Bone_3 rubbery), the flag keyed left / right all the time
  await S(async () => {
    const st = window.__t2.useApp.getState(), M = await import("/src/core/mods.ts"), F = await import("/src/core/freeBones.ts");
    const flag = { id: "flag", name: "Flag", kind: "shape", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 700, y: 560, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 40, h: 200 }, fill: { type: "solid", color: "#f1c40f" }, stroke: null };
    const bones = [0, 1, 2].map((i) => ({ id: "f" + i, n: "Bone_" + (i + 1), par: i ? "f" + (i - 1) : null, h: [0, 90 - i * 60], t: [0, 30 - i * 60] }));
    const m = M.newMod("bones", ["flag"]); m.id = "fm"; m.p = { ...m.p, bones: JSON.stringify(bones), pins: "[]", spr: JSON.stringify([{ id: "g1", name: "Default", bones: ["f1", "f2"], preset: "rubbery", color: "#ff3b30", ...F.springOf("rubbery") }]) };
    const xs = []; for (let f = 0; f <= 120; f += 12) xs.push({ f, v: (f / 12) % 2 ? 1000 : 700, i: "linear", o: "linear" });
    st.loadDoc({ ...st.doc, scene: { ...st.doc.scene, frame: { w: 1920, h: 1080, bg: "#24304a" }, nodes: { flag }, root: ["flag"], lights: [], autoLights: false, mods: [m], anim: { fps: 24, frames: 120, tracks: { flag: { "t.x": xs } } } } });
    const rc = document.querySelector(".t2-gl").getBoundingClientRect(); st.setView({ cx: 960, cy: 540, zoom: Math.min(rc.width / 1920, rc.height / 1080) * 0.9 });
    st.select(["flag"]); st.setTool("spring");
  });
  await p.waitForSelector('.spr-key[data-sk="off"]');
  const mod = () => S(() => window.__t2.useApp.getState().doc.scene.mods.find((q) => q.id === "fm"));
  const off = (f) => S((f) => import("/src/core/freeBones.ts").then((F) => { const s = window.__t2.useApp.getState().doc.scene, m = s.mods.find((q) => q.id === "fm"), o = F.springAt(s, m, f, 24); return o ? Math.max(...[...o.values()].map((v) => Math.abs(v[0]) * 100 + Math.abs(v[2]) + Math.abs(v[3]))) : 0; }), f);
  const keys = async () => { const s = await S(() => window.__t2.useApp.getState().doc.scene); return (s.anim.tracks["mod:fm"]?.["p.sprOn"] ?? s.anim.tracks[Object.keys(s.anim.tracks).find((k) => k.endsWith("fm"))]?.["p.sprOn"] ?? []).map((k) => k.f + ":" + k.v).join(" "); };
  const setF = async (f) => { await S((f) => window.__t2.useApp.getState().setFrame(f), f); await wait(60); };
  ok((await off(20)) > 3 && (await off(40)) > 3, `springs on: the flag lags behind its moves (${(await off(20)).toFixed(1)} at 20, ${(await off(40)).toFixed(1)} at 40)`);
  // ---- ◆ Off from here at 30 ----
  await setF(30); await p.click('.spr-key[data-sk="off"]'); await wait(80);
  ok((await keys()) === "0:1 30:0", `Off from here at 30: keys ${await keys()} (frame 0 keeps it on)`);
  ok(await p.locator(".spr-keys .spr-k").count() === 2 && await p.locator('.spr-keys .spr-k.off[data-f="30"]').count() === 1, "two key chips under the buttons (on · 0, off · 30)");
  const a28 = await off(28), a32 = await off(32), a42 = await off(42);
  ok(a28 > 3 && a32 < a28 && a42 < 0.05, `off: the springs let go and the bones ease back (${a28.toFixed(1)} at 28 -> ${a32.toFixed(1)} at 32 -> ${a42.toFixed(3)} at 42)`);
  await setF(45); ok(!(await p.locator(".spr-on").isChecked()), "the Springs on box shows off at frame 45");
  // ---- ◆ On from here at 60: a fresh spring, no jump ----
  await setF(60); await p.click('.spr-key[data-sk="on"]'); await wait(80);
  ok((await keys()) === "0:1 30:0 60:1", `On from here at 60: keys ${await keys()}`);
  const a60 = await off(60), a61 = await off(61), a75 = await off(75);
  const a62 = await off(62);
  ok(a60 < 0.5 && a61 < a62 && a61 < 30 && a75 > 3, `on again: starts from the keyed pose and builds up (${a60.toFixed(2)} at 60, ${a61.toFixed(1)} at 61, ${a62.toFixed(1)} at 62 - no jump) and springs (${a75.toFixed(1)} at 75)`);
  await setF(70); ok(await p.locator(".spr-on").isChecked(), "the box shows on at frame 70");
  // ---- the timeline row ----
  if (!(await p.locator(".tl-play").count())) { await p.keyboard.press("Shift+T"); await wait(250); }
  console.log("timeline open:", await p.locator(".tl-play").count(), "mod rows:", await p.locator(".tl-row.modrow").count());
  const modRow = p.locator('.tl-layer:has(.tl-row.modrow) .tw').first(); if (await modRow.count()) { await modRow.click(); await wait(150); }
  const row = p.locator('.tlprop[data-prop$="|p.sprOn"]');
  ok(await row.count() === 1 && (await row.locator(".pl").textContent()).includes("Spring on / off"), "timeline: the bones row has a 🌀 Spring on / off row");
  ok(await p.locator('.tl-lane .kf.hold[data-kf$="|p.sprOn|30"].off').count() === 1 && await p.locator('.tl-lane .kf.hold[data-kf*="|p.sprOn|"]').count() === 3, "its keys: 3 hold keys, the off one drawn as a red outline");
  await shot("1-keys-timeline");
  // the row's box at frame 90 = an off key there
  await setF(90); await row.locator("input.pvb").uncheck(); await wait(80);
  ok((await keys()) === "0:1 30:0 60:1 90:0", `the row's box at 90 puts an off key there (${await keys()})`);
  await p.click('.spr-keys .spr-k[data-f="90"] .x'); await wait(80); ok((await keys()) === "0:1 30:0 60:1", "× on a chip deletes that key");
  // ---- Preview: drag the root bone ----
  await setF(0); await p.click(".spr-preview"); await wait(150);
  const cl = (x, y) => S(([x, y]) => { const T = window.__t2, s = T.useApp.getState().doc.scene, m = T.worldAff(s, s.nodes.flag); return T.worldToClient(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]); }, [x, y]);
  const live = () => S(() => import("/src/core/freeBones.ts").then((F) => { const o = F.LIVE_SPRING.get("fm"); return o ? Math.max(...[...o.values()].map((v) => Math.abs(v[0]) * 100 + Math.abs(v[2]) + Math.abs(v[3]))) : -1; }));      // rubbery swings by moving (translate) as much as turning
  const c0 = await cl(0, 60); await p.mouse.move(c0[0], c0[1]); await p.mouse.down();
  for (let i = 1; i <= 8; i++) { await p.mouse.move(c0[0] + i * 18, c0[1]); await wait(30); }
  let m = await mod(); const swing = await live();
  ok(Math.abs((m.p.x_f0 || 0) - 0) > 50 && !m.p.x_f1, `dragging the root bone moves it (x_ ${Math.round(m.p.x_f0)}), not the others`);
  ok(swing > 3, `the spring bones swing behind it live (${swing.toFixed(1)})`);
  await shot("2-preview-root-drag");
  await p.mouse.up(); await wait(100);
  await p.mouse.click(c0[0] + 300, c0[1] + 200, { button: "right" }); await wait(150); m = await mod();
  ok(!(await S(() => import("/src/ui/springEditor.tsx").then((M) => M.useSpringEd.getState().preview))) && m.p.x_f0 === undefined, "right-click: Preview off, the root bone back where it was");
  // ---- ● Record a bone drag ----
  await p.click(".spr-preview"); await wait(100); await p.click(".spr-rec"); await p.mouse.move(c0[0], c0[1]); await p.mouse.down();
  for (let i = 1; i <= 10; i++) { await p.mouse.move(c0[0] + (i % 2 ? 60 : -60), c0[1]); await wait(60); }
  await p.mouse.up(); await wait(150);
  const tr = await S(() => { const s = window.__t2.useApp.getState().doc.scene, k = Object.keys(s.anim.tracks).find((q) => q.endsWith("fm")); return s.anim.tracks[k]; });
  ok(tr && tr["p.x_f0"] && tr["p.x_f0"].length >= 3, `● Record + a bone drag = that bone's move keys (${tr && tr["p.x_f0"] ? tr["p.x_f0"].length : 0} keys)`);
  await p.mouse.click(c0[0] + 300, c0[1] + 200, { button: "right" }); await wait(100);
  // ---- 🔥 Bake to keys (owner 2026-12-11): exactly the same motion, springs off; ↩ Unbake = the live springs back ----
  const tips = () => S(() => import("/src/core/freeBones.ts").then((F) => { const s = window.__t2.useApp.getState().doc.scene, m = s.mods.find((q) => q.id === "fm"), def = F.fbDef(m.p);
    return [10, 33, 70, 110].map((f) => { const P = F.poseFb(def, F.modPAt(s, m, f), F.springAt(s, m, f, 24)); return ["f1", "f2"].map((id) => P.get(id).T); }); }));
  const before = await tips(); await p.click(".spr-bakebtn"); await wait(150); m = await mod();
  const trB = await S(() => window.__t2.useApp.getState().doc.scene.anim.tracks["mod:fm"]);
  const bakedK = ["r", "s", "x", "y"].map((q) => trB["p." + q + "_f1"]?.length ?? 0);      // rubbery moves (x / y) and stretches, it does not turn (limit 0)
  ok(m.p.sprOn === false && typeof m.p.baked === "string" && bakedK.includes(121) && !trB["p.sprOn"], `Bake: springs off, one key per frame on the spring bones (Bone_2 turn / length / x / y keys: ${bakedK.join(" / ")}), the on / off keys put away`);
  const after = await tips(); let dev = 0; before.forEach((fr, i) => fr.forEach((t, j) => { dev = Math.max(dev, Math.hypot(t[0] - after[i][j][0], t[1] - after[i][j][1])); }));
  ok(dev < 0.05, `the baked keys play exactly the spring motion (largest difference ${dev.toFixed(4)} units at frames 10 / 33 / 70 / 110)`);
  ok(await p.locator(".spr-baked").count() === 1 && await p.locator('.spr-key[data-sk="off"]').isDisabled() && await p.locator(".spr-preview").isDisabled(), "while baked: '🔥 Baked into keys', the on / off keys and Preview rest");
  await shot("3-baked");
  await p.click(".spr-unbake"); await wait(150); m = await mod();
  const trU = await S(() => window.__t2.useApp.getState().doc.scene.anim.tracks["mod:fm"]);
  ok(!m.p.baked && (await keys()) === "0:1 30:0 60:1" && !trU["p.x_f1"] && !trU["p.y_f1"] && trU["p.x_f0"]?.length >= 3, "↩ Unbake: the live springs and their on / off keys are back, the baked keys gone, the recorded root keys kept");
  ok(errs.length === 0, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
