// Tutorial 19 pictures: node docs/tutorials/t19/shots.cjs [a|b] (from tooner2, dev server on :5200)  a = the meadow (example 38), b = the night park
// Everything the reader does is done with the real mouse / keys: the swipes, clicks and holds are timed by the timeline's frame
// (headless the app draws slowly, so the mouse follows the playhead, not the clock). page.evaluate is used only to read where
// things are on the screen, to set the playhead, and to hide the Motion Pilot window while a result frame is photographed.
const T = require("../lib.cjs"), fs = require("fs"), path = require("path");
const PART = process.argv[2] ?? "ab";
(async () => {
  const { b, p, S, shot, done } = await T.open(__dirname, {});
  const H = helpers(p, S, b);
  await p.addStyleTag({ content: `.t2shot .ew-win[data-editor="pilot"], .t2shot .t2-hint { visibility: hidden !important; }` });
  if (PART.includes("a")) await meadow(p, S, shot, H);
  if (PART.includes("b")) await park(p, S, shot, H);
  await done();
})();

async function meadow(p, S, shot, H) {
  // 1. example 38, Animate, the Motion Pilot window in 🌿 Scene with every section folded
  await T.example(p, "scenepilot");
  await p.click('button[data-mode="animate"]'); await p.waitForTimeout(1200);
  await p.locator('.t2-outliner .row:has(> .nm:text-is("Note")) button[title="Show / hide"]').click(); await p.waitForTimeout(300);
  await S(() => window.__t2.useApp.getState().select([])); await H.frame(0);
  await p.mouse.move(800, 300); await p.keyboard.press("Control+m"); await p.waitForTimeout(900);
  await H.mpBtn("modeScene"); await p.mouse.move(1450, 900);
  for (const s of ["swind", "sshake", "slight", "ssky", "sphys"]) { await p.click(`.mp [data-mpsec="${s}"] .mp-sh`); await p.waitForTimeout(120); }
  await shot("01_scene", [await H.mk('.mp [data-mpb="modeObj"]', "1", "l"), await H.mk('.mp [data-mpb="modeScene"]', "2", "r"), await H.mk('.mp select[data-mp="sprof"]', "3", "t"),
    await H.mk('.mp [data-mpsec="swind"] .mp-sh', "4", "r"), await H.mk('.mp [data-mpsec="srain"] .mp-sh', "5", "r"), await H.mk('.mp [data-mp="status"]', "6", "l"), await H.mk('.mp [data-mpb="record"]', "7", "t")]);
  H.box("01_scene", ".ew-win[data-editor=pilot]"); await H.logBox(".ew-win[data-editor=pilot]");
  // 2. 🌬 Wind open, Scene Profile › Windy meadow
  await p.click('.mp [data-mpsec="swind"] .mp-sh'); await p.waitForTimeout(150); await H.mpSel("sprof", "s_meadow"); await p.mouse.move(1450, 900);
  await shot("02_wind", [await H.mk('.mp [data-mp="sprofnote"]', "1", "l"), await H.mk('.mp input[data-mp="wind"]', "2", "l"), await H.mk('.mp select[data-mp="blows"]', "3", "t"),
    await H.mk('.mp input[data-mp="wSwipe"]', "4", "l"), await H.mk('.mp input[data-mp="wSpeed"]', "5", "l"), await H.mk('.mp input[data-mp="wStr"]', "6", "r"), await H.mk('.mp input[data-mp="gustW"]', "7", "r"), await H.mk('.mp input[data-mp="calm"]', "8", "r")]);
  await H.logBox('.mp [data-mpsec="swind"]');
  await H.mpNum("wStr", 2);      // Strength 2: a strong gust you can see clearly (the profile name changes to "(your settings)")
  // 3. ● Record two swipes: left -> right low in the grass (frames 6 - 36), right -> left a little higher (60 - 84), stop at 110
  const fr = await H.FR(), sw = [[0.12, 0.8, 0.95, 0.8], [0.95, 0.7, 0.12, 0.7]], P = async (x, y) => H.W2S(fr.w * x, fr.h * y);
  const L = await P(sw[0][0], sw[0][1]), R = await P(sw[0][2], sw[0][3]), R2 = await P(sw[1][0], sw[1][1]), L2 = await P(sw[1][2], sw[1][3]);
  await H.arm(true, 0, L); await H.glide(L, R, 6, 36, true); await H.glide(R2, L2, 60, 84, true); await H.waitF(110); await H.stop();
  console.log("take:", JSON.stringify(await H.A()), await H.msg());
  // a closer look where each gust passes (zoom 1, 880 x 420 round that point): the same frame without the take (Ctrl+Z) and with it
  const g1 = [fr.w * 0.55, fr.h * 0.8], g2 = [fr.w * 0.5, fr.h * 0.72], f1 = await H.gustPeak(g1[0], g1[1], 6, 59), f2 = await H.gustPeak(g2[0], g2[1], 60, 110); console.log("gust peaks", f1, f2);
  const near = (g) => ({ cx: g[0], cy: g[1] - 40, zoom: 1, w: 880, h: 420 }), ar = (g, dir) => [[440 - dir * 300, 250, 440 + dir * 300, 250]];
  const withT = [...await H.snap([f1], near(g1)), ...await H.snap([f2], near(g2))];
  await p.keyboard.press("Control+z"); await p.waitForTimeout(700); console.log("after undo:", JSON.stringify(await H.A()));
  const without = [...await H.snap([f1], near(g1)), ...await H.snap([f2], near(g2))];
  await p.keyboard.press("Control+Shift+z"); await p.waitForTimeout(700); if ((await H.A()).gust.length !== 2) { await p.keyboard.press("Control+y"); await p.waitForTimeout(700); } console.log("after redo:", JSON.stringify(await H.A()));
  await H.compose("03_gusts", [without[0], withT[0], without[1], withT[1]], [`Frame ${f1} without the take (Ctrl+Z)`, `Frame ${f1} with it: the first gust flattens the grass as it runs right`, `Frame ${f2} without the take`, `Frame ${f2}: the second swipe blows the grass to the left`],
    [[], ar(g1, 1), [], ar(g2, -1)], 2);
  // 4. ☁ the clouds drifted after the mouse (Lazy 80): frame 0 and frame 60, the sky only
  const sky = await H.snap([0, 60]), Z = H.Z;
  await H.compose("04_sky", sky, ["Frame 0", "Frame 60: the clouds have slid to the right after the first swipe (Lazy 80 = slowly, lagging)"], [[], [[fr.w * 0.15 * Z, fr.h * 0.42 * Z, fr.w * 0.45 * Z, fr.h * 0.42 * Z]]], 2);
  // 5. Wind by mouse speed: small slow circles, then a big fast sweep to the left (frames 115 - 160: after the gusts)
  await H.mpSel("sprof", "s_speed"); await p.mouse.move(1450, 900);
  await shot("05_speed", [await H.mk('.mp input[data-mp="wSpeed"]', "1", "l"), await H.mk('.mp input[data-mp="wStr"]', "2", "r")]);
  const C = await P(0.6, 0.5);
  await H.arm(true, 115, C);
  for (let f = 116; f < 136; f += 2) { await H.waitF(f); const a = (f - 116) / 3; await p.mouse.move(C[0] + Math.cos(a) * 12, C[1] + Math.sin(a) * 12); }
  await H.glide(C, await P(0.08, 0.45), 136, 146, false); await H.waitF(160); await H.stop();
  console.log("speed take:", await H.msg());
  // 6. Earthquake: two clicks and a hold (frames 165 - 240)
  await p.click('.mp [data-mpsec="swind"] .mp-sh'); await p.waitForTimeout(150); await p.click('.mp [data-mpsec="sshake"] .mp-sh'); await p.waitForTimeout(150); await H.mpSel("sprof", "s_quake"); await p.mouse.move(1450, 900);
  await shot("06_shake", [await H.mk('.mp input[data-mp="shake"]', "1", "l"), await H.mk('.mp select[data-mp="shakeOn"]', "2", "t"), await H.mk('.mp input[data-mp="burst"]', "3", "l"),
    await H.mk('.mp input[data-mp="hold"]', "4", "l"), await H.mk('.mp input[data-mp="holdAmt"]', "5", "r")]);
  await H.logBox('.mp [data-mpsec="sshake"]');
  const M = await P(0.6, 0.45);
  await H.arm(true, 165, M); await H.clickAt(M[0], M[1], 170); await H.clickAt(M[0], M[1], 185); await H.waitF(200); await p.mouse.down(); await H.waitF(225); await p.mouse.up(); await H.waitF(240); await H.stop();
  console.log("quake take:", JSON.stringify(await H.A()), await H.msg());
  // 7. the timeline: 🌿 Scene take (Wind gusts / Camera shake markers) and 🌬 Scene wind rows; drag the first gust marker 12 frames later
  await S(() => window.__t2.useApp.setState({ timeline: true })); await p.waitForTimeout(500);
  await p.click('.ew-win[data-editor="pilot"] .ew-col'); await p.waitForTimeout(300);
  { const ben = await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.name === "Ben").id), tw = p.locator(`.tl-layer[data-layer="${ben}"] .tw`).first(); if ((await tw.innerText()) === "▾") await tw.click(); await p.waitForTimeout(300); }
  for (const id of ["wind:", "scene:"]) { const l = p.locator(`.tl-layer[data-layer="${id}"]`).first(); await l.scrollIntoViewIfNeeded(); const tw = l.locator(".tw").first(); if ((await tw.innerText()) === "▸") await tw.click(); await p.waitForTimeout(300); }
  await p.locator('[data-prop="scene:|shake"]').first().scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  const g0 = (await H.A()).gust[0], k = p.locator(`[data-kf="scene:|gust|${g0}"]`).first(), kb = await k.boundingBox(), px = await H.pxPerFrame();
  await p.mouse.move(kb.x + kb.width / 2, kb.y + kb.height / 2); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(kb.x + kb.width / 2 + (12 * px * i) / 8, kb.y + kb.height / 2); await p.waitForTimeout(40); } await p.mouse.up(); await p.waitForTimeout(600);
  console.log("dragged gust marker", g0, "->", JSON.stringify(await H.A()));
  await p.mouse.move(1450, 120);
  const gm = (await H.A()).gust[0], sk = (await H.A()).shake;
  await shot("07_timeline", [await H.mk(`[data-kf="scene:|gust|${gm}"]`, "1", "t"), await H.mk(`[data-kf="scene:|shake|${sk[0]}"]`, "2", "t"), await H.mk('.tl-layer[data-layer="scene:"] .tl-row.layer .nm', "3", "l"),
    await H.mk('[data-prop="wind:|strength"] .pl', "4", "l"), await H.mk('.tl-frames', "5", "r")]);
}

async function park(p, S, shot, H) {
  // 8. a new document: Environment › Time of day: Night › Park, then Character › Ready-made › Ben · 360 rig (Size 62 %, dragged right)
  await p.getByRole("button", { name: "New", exact: true }).click(); await p.waitForTimeout(1500);
  if (await S(() => window.__t2.useApp.getState().timeline)) await p.click(".timeline-toggle");      // the timeline closed, as at the start
  await p.click('button[data-mode="environment"]'); await p.waitForTimeout(1200);
  await S(() => { let s = 4242; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647); });      // the same park every time (the generators are random)
  await p.selectOption(".quick-theme", "night"); await p.click('[data-quick="park"]'); await p.waitForTimeout(3000);
  await p.click('button[data-mode="character"]'); await p.waitForTimeout(1500); await p.click('[data-cmode="object"]').catch(() => {}); await p.waitForTimeout(500);
  await p.click('[data-ready="ben"]'); await p.waitForTimeout(3000);
  await p.locator(".char-size").fill("62"); await p.waitForTimeout(600);
  await p.locator(".turn-float-x").first().click().catch(() => {});
  const fr = await H.FR(); const ben = await S(() => { const st = window.__t2.useApp.getState(), s = st.doc.scene, b = Object.values(s.nodes).find((n) => n.name === "Ben"); return [b.t.x, b.t.y]; });
  const a = await H.W2S(ben[0], ben[1] - 470 * 0.62), c = await H.W2S(fr.w * 0.66, ben[1] - 470 * 0.62);      // press on his hoodie
  await p.mouse.move(a[0], a[1]); await p.mouse.down(); for (let i = 1; i <= 10; i++) { await p.mouse.move(a[0] + ((c[0] - a[0]) * i) / 10, a[1]); await p.waitForTimeout(30); } await p.mouse.up(); await p.waitForTimeout(500);
  await p.click('button[data-mode="environment"]'); await p.waitForTimeout(1200); await S(() => window.__t2.useApp.getState().select([])); await p.mouse.move(1450, 900); await p.waitForTimeout(800);
  await p.selectOption(".quick-theme", "night"); await p.waitForTimeout(200);      // the panel was re-opened: show the Night the park was made with
  await shot("08_park", [await H.mk(".quick-theme", "1", "r"), await H.mk('[data-quick="park"]', "2", "c"), await H.mk2(fr.w * 0.66 + 110, ben[1] - 470 * 0.62, "3"), await H.lampMark("4")]);
  // 9. Animate › Ctrl+M (it stays in 🌿 Scene): 💡 Light with the 🏮 Street lamp, Cursor near on (range 600), flicker and flash off
  await p.click('button[data-mode="animate"]'); await p.waitForTimeout(1500); await S(() => window.__t2.useApp.getState().select([])); await H.frame(0);
  if (await p.locator('.ew-win[data-editor="pilot"].collapsed').count()) await p.click('.ew-win[data-editor="pilot"] .ew-col');      // folded in step 7: unfold it
  if (!(await p.locator(".mp").count())) { await p.mouse.move(900, 300); await p.keyboard.press("Control+m"); await p.waitForTimeout(900); }
  if (!(await p.locator('.mp[data-mp-mode="scene"]').count())) await H.mpBtn("modeScene");
  for (const s of ["swind", "sshake", "ssky"]) { const open = await p.locator(`.mp [data-mpsec="${s}"] .mp-sb`).count(); if (open) { await p.click(`.mp [data-mpsec="${s}"] .mp-sh`); await p.waitForTimeout(120); } }
  if (!(await p.locator('.mp [data-mpsec="slight"] .mp-sb').count())) await p.click('.mp [data-mpsec="slight"] .mp-sh');
  await H.mpSel("sprof", "s_lamp"); await H.mpCheck("near", true); await H.mpCheck("flicker", false); await H.mpNum("range", 600); await p.mouse.move(1450, 900);
  await shot("09_light", [await H.mk('.mp input[data-mp="light"]', "1", "l"), await H.mk('.mp select[data-mp="lightId"]', "2", "t"), await H.mk('.mp input[data-mp="near"]', "3", "l"), await H.mk('.mp input[data-mp="range"]', "4", "r"),
    await H.mk('.mp input[data-mp="flicker"]', "5", "l"), await H.mk('.mp input[data-mp="flash"]', "6", "l")]);
  await H.logBox('.mp [data-mpsec="slight"]'); console.log("lights:", await p.locator('.mp select[data-mp="lightId"] option').allInnerTexts());
  // ● Record: the cursor on the lamp (frames 0 - 30), then far away to the right (30 - 34), still until 60
  const lg = await H.lampXY(), LG = await H.W2S(lg[0], lg[1]), FAR = await H.W2S(fr.w * 0.97, lg[1]);
  await H.arm(true, 0, LG); await H.waitF(30); await H.glide(LG, FAR, 30, 34, false); await H.waitF(60); await H.stop(); console.log("lamp take:", await H.msg());
  // Thunder flash: one click at frame 86 (record 80 - 115)
  await H.mpSel("sprof", "s_thunder"); const CC = await H.W2S(fr.w * 0.55, fr.h * 0.35);
  await H.arm(true, 80, CC); await H.clickAt(CC[0], CC[1], 86); await H.waitF(115); await H.stop(); console.log("thunder take:", JSON.stringify(await H.A()), await H.msg());
  const ring = (x, y) => [[x * H.Z, y * H.Z, "ring"]];
  const tk = (await H.A()).shake[0], pics = await H.snap([15, 50, tk - 1, tk + 1]);
  await H.compose("10_lamp", pics, ["Frame 15: the cursor (○) on the lamp = full brightness", "Frame 50: the cursor far away = about a third", `Frame ${tk - 1}: Thunder flash, just before the click`, `Frame ${tk + 1}: the click (○) - the lamp flashes and the picture jolts`],
    [ring(lg[0], lg[1]), ring(fr.w * 0.97, lg[1]), [], ring(fr.w * 0.55, fr.h * 0.35)], 2);
  // 10. 🧲 Physics › Kick and break: click the bench = it shatters there; Ctrl+Z; drag it up and let go = thrown
  await p.click('.mp [data-mpsec="slight"] .mp-sh'); await p.waitForTimeout(120); if (!(await p.locator('.mp [data-mpsec="sphys"] .mp-sb').count())) await p.click('.mp [data-mpsec="sphys"] .mp-sh');
  await H.mpSel("sprof", "s_break"); await p.mouse.move(1450, 900);
  const bench = await H.benchXY(); console.log("bench", JSON.stringify(bench)); const BS = await H.W2S(bench.x, bench.y);
  await H.arm(true, 120, BS); await H.clickAt(BS[0], BS[1], 126); await H.waitF(160); await H.stop(); console.log("shatter take:", await H.msg());
  const sh = await H.snap([125, 146]);
  await p.keyboard.press("Control+z"); await p.waitForTimeout(700);
  const BT = await H.W2S(bench.x + 300, bench.y - 220);
  await H.arm(true, 120, BS); await H.glide(BS, BT, 126, 138, true); await H.waitF(165); await H.stop(); console.log("throw take:", await H.msg());
  const rel = await S(() => { const s = window.__t2.useApp.getState().doc.scene, m = (s.mods ?? []).find((q) => q.type === "gravity" && q.name.startsWith("🕹 Throw")); return m?.p.from ?? 132; }); console.log("released at", rel);
  const land = await S(async (rel) => { const PH = await import("/src/core/physics.ts"); const s = window.__t2.useApp.getState().doc.scene, id = Object.values(s.nodes).find((n) => n.name === "Bench 1" && n.kind === "group")?.id; const ys = []; for (let f = rel; f < rel + 90; f++) ys.push(PH.physicsAt(s, f)?.get(id)?.dy ?? 0); const top = Math.max(...ys); const k = ys.findIndex((y, i) => i > 3 && y >= top - 4); return rel + (k < 0 ? 30 : k); }, rel); console.log("lands at", land);      // the first frame it is down on the floor
  const th = await H.snap([rel + 3, land + 2]);
  await H.compose("12_break", [sh[0], sh[1], th[0], th[1]], ["Before the click (frame 125)", "Click › Shatter it here: frame 146, the bench lies in pieces", `Another take, drag + let go › Throw: frame ${rel + 3}, it flies on`, `Frame ${land + 2}: it has crashed down`],
    [ring(bench.x, bench.y), [], [[bench.x * H.Z, bench.y * H.Z, (bench.x + 300) * H.Z, (bench.y - 220) * H.Z]], []], 2);
  // 11. 📚 Scene Profiles and 💾
  await H.mpBtn("slib"); await p.mouse.move(1450, 900); await p.waitForTimeout(400);
  await shot("13_lib", [await H.mk('.mp-tile[data-mpsprof="s_meadow"]', "1", "l"), await H.mk('.mp [data-mpb="ssave"]', "2", "t"), await H.mk('.mp [data-mpb="slib"]', "3", "r")]);
  await H.logBox(".mp-lib");
  await H.mpBtn("libclose"); await H.mpBtn("ssave"); await p.locator(".mp .mp-name").fill("My storm"); await p.keyboard.press("Enter"); await p.waitForTimeout(600);
  console.log("profiles:", await p.locator('.mp select[data-mp="sprof"] option').allInnerTexts());
}

function helpers(p, S, b) {
  const H = {};
  H.F = () => S(() => window.__t2.useApp.getState().frame);
  H.waitF = async (f) => { for (let i = 0; i < 6000; i++) { if ((await H.F()) >= f) return; await p.waitForTimeout(20); } };
  H.W2S = (x, y) => S(([x, y]) => { const st = window.__t2.useApp.getState(), r = document.querySelector(".t2-viewport").getBoundingClientRect(), v = st.view; return [r.left + r.width / 2 + (x - v.cx) * v.zoom, r.top + r.height / 2 + (y - v.cy) * v.zoom]; }, [x, y]);
  H.FR = () => S(() => window.__t2.useApp.getState().doc.scene.frame);
  H.frame = async (f) => { await S((k) => window.__t2.useApp.getState().setFrame(k), f); await p.waitForTimeout(400); };
  H.glide = async (a, c, f0, f1, pressed) => { await H.waitF(f0); await p.mouse.move(a[0], a[1]); if (pressed) await p.mouse.down();
    for (;;) { const f = await H.F(), t = Math.max(0, Math.min(1, (f - f0) / Math.max(1, f1 - f0))); await p.mouse.move(a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t); if (t >= 1) break; await p.waitForTimeout(15); }
    if (pressed) { await p.mouse.up(); const d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; for (let i = 1; i <= 3; i++) { await p.mouse.move(c[0] + ((c[0] - a[0]) / d) * 8 * i, c[1] + ((c[1] - a[1]) / d) * 8 * i); await p.waitForTimeout(40); } } };      // the hand moves on a little after letting go
  H.clickAt = async (x, y, f) => { if (f != null) await H.waitF(f); await p.mouse.move(x, y); await p.mouse.down(); await p.waitForTimeout(40); await p.mouse.up(); };
  H.mpCheck = async (k, on = true) => { const l = p.locator(`.mp input[data-mp="${k}"]`).first(); await l.scrollIntoViewIfNeeded(); if ((await l.isChecked()) !== on) await l.click(); await p.waitForTimeout(80); };
  H.mpBtn = async (k) => { const l = p.locator(`.mp [data-mpb="${k}"]`).first(); await l.scrollIntoViewIfNeeded(); await l.click(); await p.waitForTimeout(200); };
  H.mpSel = async (k, v) => { const l = p.locator(`.mp select[data-mp="${k}"]`).first(); await l.scrollIntoViewIfNeeded(); await l.selectOption(v); await p.waitForTimeout(200); };
  H.mpNum = async (k, v) => { const l = p.locator(`.mp input[type=number][data-mp="${k}"]`).first(); await l.scrollIntoViewIfNeeded(); await l.fill(String(v)); await p.waitForTimeout(80); };
  H.arm = async (rec, f0, at) => { await H.frame(f0); await H.mpBtn(rec ? "record" : "preview"); await p.mouse.move(at[0], at[1]); await p.waitForTimeout(150); await p.keyboard.press("Space"); await p.waitForTimeout(60); };
  H.stop = async (key = "Space") => { await p.keyboard.press(key); await p.waitForTimeout(1500); };
  H.A = () => S(() => { const a = window.__t2.useApp.getState().doc.scene.anim ?? { tracks: {} }; const t = a.tracks["scene:"] ?? {}; return { gust: (t.gust ?? []).map((k) => k.f), shake: (t.shake ?? []).map((k) => k.f), frames: a.frames }; });
  H.msg = () => S(() => (document.body.innerText.match(/🌿 Scene take, frames[^\n]*/) ?? [""])[0]);
  // a mark next to an element: l = left of it, r = right, t = above, c = on it
  H.mk = async (sel, l, at = "l") => { const q = await p.locator(sel).first().boundingBox().catch(() => null); if (!q) { console.log("  no element for mark", l, sel); return [0, 0, l]; }
    const cy = Math.round(q.y + q.height / 2), cx = Math.round(q.x + q.width / 2); return at === "l" ? [Math.round(q.x - 13), cy, l] : at === "r" ? [Math.round(q.x + q.width + 13), cy, l] : at === "t" ? [cx, Math.round(q.y - 11), l] : [cx, cy, l]; };
  H.mk2 = async (wx, wy, l) => { const q = await H.W2S(wx, wy); return [Math.round(q[0]), Math.round(q[1]), l]; };
  H.box = () => {};
  H.logBox = async (sel) => { const q = await p.locator(sel).first().boundingBox().catch(() => null); console.log("box", sel, q ? [Math.round(q.x), Math.round(q.y), Math.round(q.x + q.width), Math.round(q.y + q.height)] : null); };
  H.pxPerFrame = () => S(() => { const t = [...document.querySelectorAll(".tl-ruler .tick")].map((e) => [Number(e.textContent), e.getBoundingClientRect().left]); return (t[t.length - 1][1] - t[0][1]) / (t[t.length - 1][0] - t[0][0]); });
  H.lampXY = () => S(async () => { const HT = await import("/src/ui/hit.ts"); const s = window.__t2.useApp.getState().doc.scene, F = s.frame; const g = Object.values(s.nodes).filter((n) => /lamp glass$/.test(n.name)).map((n) => { const q = HT.worldBox(s, n); return [(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2]; }); return g.filter((q) => q[0] > F.w * 0.3 && q[1] > F.h * 0.1).sort((a, c) => a[0] - c[0])[0] ?? g[0]; });
  H.lampMark = async (l) => { const q = await H.lampXY(); return H.mk2(q[0], q[1] - 40, l); };
  H.benchXY = () => S(async (xmin) => { const HT = await import("/src/ui/hit.ts"), D = await import("/src/core/doc.ts"); const s = window.__t2.useApp.getState().doc.scene, bg = Object.values(s.nodes).find((n) => n.name === "Bench"); const kids = D.subtree(s, bg.id, []).map((i) => s.nodes[i]).filter((n) => n.kind !== "group");
    for (const n of kids) { const q = HT.worldBox(s, n), x = (q.x0 + q.x1) / 2, y = (q.y0 + q.y1) / 2; if (x < xmin) continue; const h = HT.hitTest(s, x, y, 2); if (h && D.subtree(s, bg.id, []).includes(h)) return { x, y }; } return null; }, 1920 * 0.25);
  // photograph frames of the canvas: timeline closed, the Motion Pilot window hidden. Default: the whole frame, fitted (H.Z = its zoom);
  // o = { cx, cy, zoom, w, h }: a w x h piece round that point at that zoom (a closer look)
  H.Z = 0.5;
  H.snap = async (frames, o) => {
    const st = await S(() => { const a = window.__t2.useApp.getState(); return { tl: a.timeline, v: a.view }; });
    if (st.tl) await p.click(".timeline-toggle");
    await p.waitForTimeout(400);
    const vp = await S(() => { const r = document.querySelector(".t2-viewport").getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }), fr = await H.FR();
    const z = o?.zoom ?? Math.floor(Math.min((vp[2] - 8) / fr.w, (vp[3] - 8) / fr.h) * 100) / 100; if (!o) H.Z = z;
    await S(([v]) => { window.__t2.useApp.getState().setView(v); document.body.classList.add("t2shot"); }, [{ cx: o?.cx ?? fr.w / 2, cy: o?.cy ?? fr.h / 2, zoom: z }]); await p.waitForTimeout(600);
    const w = o?.w ?? Math.round(fr.w * z), h = o?.h ?? Math.round(fr.h * z), clip = { x: Math.round(vp[0] + vp[2] / 2 - w / 2), y: Math.round(vp[1] + vp[3] / 2 - h / 2), width: w, height: h };
    const out = [];
    for (const f of frames) { await H.frame(f); await p.waitForTimeout(1100); out.push(await p.screenshot({ clip })); }
    await S((v) => { window.__t2.useApp.getState().setView(v); document.body.classList.remove("t2shot"); }, st.v); if (st.tl) await p.click(".timeline-toggle"); await p.waitForTimeout(500);
    return out;
  };
  // the frame where a gust pushes hardest at a point of the frame (to photograph it there)
  H.gustPeak = (x, y, a, b) => S(async ([x, y, a, b]) => { const SP = await import("/src/core/scenePilot.ts"); const s = window.__t2.useApp.getState().doc.scene; let best = 0, bf = a; for (let f = a; f <= b; f++) { const v = Math.abs(SP.gustAt(SP.gustField(s, f), x, y)); if (v > best) { best = v; bf = f; } } return bf; }, [x, y, a, b]);
  // pictures side by side (cols per row), a caption under each; arrows / rings in each picture's own pixels
  H.compose = async (name, bufs, labels, marks, cols) => {
    const W = bufs[0].readUInt32BE(16), Hh = bufs[0].readUInt32BE(20), q = await b.newPage(), gap = 14, rows = Math.ceil(bufs.length / cols);
    const svg = (ms) => `<svg viewBox="0 0 ${W} ${Hh}" style="position:absolute;left:0;top:0;width:${W}px;height:${Hh}px"><defs><marker id="ah" markerWidth="5" markerHeight="5" refX="2.5" refY="2.5" orient="auto"><path d="M0,0 L5,2.5 L0,5 z" fill="#e0302a"/></marker></defs>${(ms || []).map((m) => m[2] === "ring" ? `<circle cx="${m[0]}" cy="${m[1]}" r="22" fill="none" stroke="#fff" stroke-width="5"/><circle cx="${m[0]}" cy="${m[1]}" r="22" fill="none" stroke="#e0302a" stroke-width="2.5"/>` : `<line x1="${m[0]}" y1="${m[1]}" x2="${m[2]}" y2="${m[3]}" stroke="#fff" stroke-width="13" stroke-linecap="round" opacity=".85"/><line x1="${m[0]}" y1="${m[1]}" x2="${m[2]}" y2="${m[3]}" stroke="#e0302a" stroke-width="7" stroke-linecap="round" marker-end="url(#ah)"/>`).join("")}</svg>`;
    await q.setViewportSize({ width: cols * W + (cols + 1) * gap, height: rows * (Hh + 70) + gap });
    await q.setContent(`<body style="margin:0;background:#fff;font:600 26px/1.25 Segoe UI,Arial,sans-serif;color:#333"><div id="r" style="display:grid;grid-template-columns:repeat(${cols},${W}px);gap:${gap}px;padding:${gap}px;width:max-content">${bufs.map((x, i) => `<div><div style="position:relative;width:${W}px;height:${Hh}px"><img src="data:image/png;base64,${x.toString("base64")}" style="display:block">${svg(marks[i])}</div><div style="padding:6px 2px 0;max-width:${W}px">${labels[i]}</div></div>`).join("")}</div></body>`);
    await q.waitForTimeout(300); await q.locator("#r").screenshot({ path: path.join(__dirname, name + ".png") }); await q.close(); console.log("composed", name);
  };
  return H;
}
