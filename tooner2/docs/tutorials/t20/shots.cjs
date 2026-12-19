// Tutorial 20 pictures: node docs/tutorials/t20/shots.cjs [a|b] [video dir] (from tooner2, dev server on :5200)
// a = Shot A "A windy walk" (a new meadow + Ben, 3 passes, exported), b = Shot B "Storm in the night park" (3 passes, exported).
// Every pass is recorded with the real mouse / keys, timed by the timeline's frame (headless the app draws slowly, so the mouse follows
// the playhead, not the clock). page.evaluate only reads where things are, sets the playhead / the same random park, and hides the
// Motion Pilot window while a frame is photographed. The result strips are frames taken from the exported MP4 with ffmpeg.
const T = require("../lib.cjs"), fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process");
const PART = process.argv[2] ?? "ab", VID = process.argv[3] ?? fs.mkdtempSync(path.join(os.tmpdir(), "t20-"));
(async () => {
  const { b, p, S, shot, done } = await T.open(__dirname, {});
  const H = helpers(p, S, b);
  await p.addStyleTag({ content: `.t2shot .ew-win[data-editor="pilot"], .t2shot .t2-hint { visibility: hidden !important; }` });
  if (PART.includes("a")) await shotA(p, S, shot, H);
  if (PART.includes("b")) await shotB(p, S, shot, H);
  await done();
})();

// a new document with a quick scene (the same one every time: the generators are random) and Ben · 360 rig at a size, dragged to x
async function build(p, S, H, kind, theme, size, x) {
  await p.getByRole("button", { name: "New", exact: true }).click(); await p.waitForTimeout(1500);
  await p.click('button[data-mode="environment"]'); await p.waitForTimeout(1200);
  await S(() => { let s = 4242; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647); });
  await p.selectOption(".quick-theme", theme); await p.click(`[data-quick="${kind}"]`); await p.waitForTimeout(3000);
  await p.click('button[data-mode="character"]'); await p.waitForTimeout(1500); await p.click('[data-cmode="object"]').catch(() => {}); await p.waitForTimeout(500);
  await p.click('[data-ready="ben"]'); await p.waitForTimeout(3000);
  if (size !== 100) { await p.locator(".char-size").fill(String(size)); await p.waitForTimeout(600); }
  await p.locator(".turn-float-x").first().click().catch(() => {});
  const fr = await H.FR(), ben = await H.ben(0), hy = ben[1] - 4.7 * size, a = await H.W2S(ben[0], hy), c = await H.W2S(fr.w * x, hy);      // press on his hoodie
  await p.mouse.move(a[0], a[1]); await p.mouse.down(); for (let i = 1; i <= 10; i++) { await p.mouse.move(a[0] + ((c[0] - a[0]) * i) / 10, a[1]); await p.waitForTimeout(30); } await p.mouse.up(); await p.waitForTimeout(500);
  await p.click('button[data-mode="animate"]'); await p.waitForTimeout(1500); await S(() => window.__t2.useApp.setState({ timeline: true })); await p.waitForTimeout(400);
  return fr;
}
// Export tab › MP4, frames f0 - f1, Size 50 %; the video is saved in VID; frames pulled out with ffmpeg and laid out as a strip
async function exportShot(p, S, shot, H, name, f0, f1, picName) {
  await p.click('button[data-mode="export"]'); await p.waitForSelector(".export-panel");
  await p.selectOption('.export-panel [data-k="format"] select', "mp4"); await p.fill('.export-panel [data-k="from"] input', String(f0)); await p.fill('.export-panel [data-k="to"] input', String(f1));
  await p.selectOption('.export-panel [data-k="scale"] select', "0.5"); await p.waitForTimeout(400);
  if (picName) await shot(picName, [await H.mk('.export-panel [data-k="format"] select', "1", "l"), await H.mk('.export-panel [data-k="from"] input', "2", "l"), await H.mk('.export-panel [data-k="to"] input', "3", "l"), await H.mk('.export-panel [data-k="scale"] select', "4", "l"), await H.mk(".export-go", "5", "l")]);
  const t0 = Date.now(), [dl] = await Promise.all([p.waitForEvent("download", { timeout: 900000 }), p.click(".export-go")]), vp = path.join(VID, name + ".mp4"); await dl.saveAs(vp);
  console.log("exported", vp, fs.statSync(vp).size, "bytes in", Math.round((Date.now() - t0) / 1000), "s:", cp.execFileSync("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames,width,height", "-of", "csv=p=0", vp]).toString().trim());
  await p.click('button[data-mode="animate"]'); await p.waitForTimeout(1200);
  return vp;
}
const vframe = (vp, n0) => { const n = Math.min(n0, Number(cp.execFileSync("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", vp]).toString().trim()) - 1); const out = path.join(path.dirname(vp), `f${n}.png`); cp.execFileSync("ffmpeg", ["-v", "error", "-y", "-i", vp, "-vf", `select=eq(n\\,${n})`, "-vframes", "1", out]); return fs.readFileSync(out); };

async function shotA(p, S, shot, H) {
  // the set: a new meadow (Day) + Ben at the left; the timeline 140 frames long; the beats marked on the ruler
  const fr = await build(p, S, H, "meadow", "day", 75, 0.15);
  await p.fill(".tl-frames", "140"); await p.waitForTimeout(400); await S(() => document.activeElement?.blur()); await H.frame(0); await S(() => window.__t2.useApp.getState().select([])); await p.mouse.move(1450, 900);
  const rx = async (f) => (await H.rulerX(f)), ry = await S(() => { const r = document.querySelector(".tl-ruler").getBoundingClientRect(); return Math.round(r.top + r.height / 2); });
  await shot("01_plan", [[await rx(0), ry, "1"], [await rx(20), ry, "2"], [await rx(66), ry, "3"], [await rx(108), ry, "4"], [await rx(139), ry, "5"], await H.mk2((await H.ben(0))[0] + 130, (await H.ben(0))[1] - 450, "6")]);
  // pass 1 (🎭 Object): Ben walks across under the mouse - Follow_Flip, Move Y 0, Swim Speed Control (Walk by mouse movement)
  const B0 = await H.W2S((await H.ben(0))[0], (await H.ben(0))[1] - 470 * 0.75); await p.mouse.click(B0[0], B0[1]); await p.waitForTimeout(500); console.log("selected:", await H.selNames());
  await p.mouse.move(900, 300); await p.keyboard.press("Control+m"); await p.waitForTimeout(900);
  if (await p.locator('.mp[data-mp-mode="scene"]').count()) await H.mpBtn("modeObj");
  await H.mpSel("prof", "follow_flip"); await H.mpNum("my", 0); await H.mpSel("prof", "m_speed");
  for (const s of ["wave", "flock"]) if (await p.locator(`.mp [data-mpsec="${s}"] .mp-sb`).count()) { await p.click(`.mp [data-mpsec="${s}"] .mp-sh`); await p.waitForTimeout(120); }
  await p.locator('.mp input[type=number][data-mp="my"]').first().evaluate((e) => { let c = e.parentElement; while (c && !(c.scrollHeight > c.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(c).overflowY))) c = c.parentElement; if (c) c.scrollTop += e.closest(".mp-sn").getBoundingClientRect().top - c.getBoundingClientRect().top - 60; });      // scroll the window: Move Y near the top, Motion in view
  await p.mouse.move(1450, 900);
  await shot("02_pass1", [await H.mk('.mp input[type=number][data-mp="my"]', "1", "r"), await H.mk('.mp input[data-mp="faceOn"]', "2", "l"), await H.mk('.mp input[data-mp="motion"]', "3", "l"), await H.mk('.mp select[data-mp="mId"]', "4", "t"), await H.mk('.mp input[data-mp="trigMove"]', "5", "l"), await H.mk('.mp [data-mpb="settings"]', "6", "t"), await H.mk('.mp [data-mpb="record"]', "7", "t")]);
  await H.logBox(".ew-win[data-editor=pilot]");
  const s0 = await H.W2S(fr.w * 0.3, fr.h * 0.5), s1 = await H.W2S(fr.w * 0.9, fr.h * 0.5);
  await H.arm(true, 0, s0); await H.glide(s0, s1, 2, 96, false); await H.waitF(124); await H.stop();
  const xs = []; for (let f = 0; f <= 124; f++) xs.push((await H.ben(f))[0]); let stopF = 124; for (let f = 90; f < 124; f++) if (Math.abs(xs[f + 1] - xs[f]) < 0.5) { stopF = f; break; }
  console.log("walk:", [0, 20, 40, 66, 90, stopF].map((f) => f + ":" + Math.round(xs[f])).join(" "), "stops at", stopF);
  // scrub to see where he is when the first gust should pass (frame 20)
  await H.frame(20); await p.locator(".mc-bar.pilot").first().scrollIntoViewIfNeeded(); await p.mouse.move(1450, 120); await p.waitForTimeout(600);
  await shot("03_scrub", [await H.mk(".tl-playhead", "1", "t"), await H.mk(".tl-num input:not(.tl-frames)", "2", "l"), await H.mk2(xs[20] + 130, (await H.ben(20))[1] - 450, "3"), await H.mk(".mc-bar.pilot", "4", "c")]);
  // pass 2 (🌿 Scene, Windy meadow, Strength 2): rehearse with 👁 Preview, then ● Record two gusts timed to pass him
  await H.mpBtn("modeScene"); for (const s of ["sshake", "slight", "ssky", "sphys"]) if (await p.locator(`.mp [data-mpsec="${s}"] .mp-sb`).count()) { await p.click(`.mp [data-mpsec="${s}"] .mp-sh`); await p.waitForTimeout(120); }
  if (!(await p.locator('.mp [data-mpsec="swind"] .mp-sb').count())) await p.click('.mp [data-mpsec="swind"] .mp-sh');
  await H.mpSel("sprof", "s_meadow"); await H.mpNum("wStr", 2);
  await p.click('.mp [data-mpsec="sphys"] .mp-sh'); await p.waitForTimeout(120); await H.mpSel("drag", "none"); await p.click('.mp [data-mpsec="sphys"] .mp-sh'); await p.waitForTimeout(120);      // only gusts in this pass: a swipe that starts on Ben or a bush must not throw it
  await H.mpBtn("ssave"); await p.locator(".mp .mp-name").fill("Windy walk"); await p.keyboard.press("Enter"); await p.waitForTimeout(600);
  const P = (x, y) => H.W2S(fr.w * x, fr.h * y), L = await P(0.12, 0.86), R = await P(0.97, 0.86), R2 = await P(0.97, 0.78), L2 = await P(0.12, 0.78);      // x >= 0.12: the Motion Pilot window covers the left of the frame
  await H.arm(false, 0, L); await H.glide(L, R, 8, 40, true); await H.waitF(44);
  await shot("04_preview", [await H.mk('.mp [data-mp="status"]', "1", "l"), await H.mk('.mp [data-mpb="preview"]', "2", "t"), await H.mk(".t2-hint", "3", "t"), await H.mk('.mp select[data-mp="sprof"]', "4", "l")], 0);
  await H.stop(); console.log("after preview:", JSON.stringify(await H.A()));
  await H.arm(true, 0, L); await H.glide(L, R, 8, 40, true); await H.glide(R2, L2, 55, 80, true); await H.waitF(100); await H.stop(); console.log("pass 2:", JSON.stringify(await H.A()), await H.msg());
  // pass 3 (Earthquake): one click when he stops - first too late, Ctrl+Z, then on the beat
  await p.click('.mp [data-mpsec="swind"] .mp-sh'); await p.waitForTimeout(120); await H.mpSel("sprof", "s_quake"); const M = await P(0.6, 0.4);
  await H.arm(true, 104, M); await H.clickAt(M[0], M[1], stopF + 14); await H.waitF(130); await H.stop(); console.log("pass 3 (late):", JSON.stringify(await H.A()));
  await p.keyboard.press("Control+z"); await p.waitForTimeout(800); console.log("after Ctrl+Z:", JSON.stringify(await H.A()));
  await H.arm(true, 104, M); await H.clickAt(M[0], M[1], stopF); await H.waitF(130); await H.stop(); console.log("pass 3:", JSON.stringify(await H.A()), await H.msg());
  const jolt = (await H.A()).shake[0];
  const jp = await H.snap([jolt - 1, jolt + 2]);
  await H.compose("05_jolt", [jp[1], await H.blend(jp[0], jp[1])], [`Frame ${jolt + 2}: the click - the whole picture jolts`, `Frames ${jolt - 1} and ${jolt + 2} laid over each other: the double outlines are the jolt`], [[], []], 2);
  // the timeline: Ben's 🕹 Puppet Clip, the 🌿 Scene take markers; drag the second gust's marker 6 frames later
  await p.click('.ew-win[data-editor="pilot"] .ew-col'); await p.waitForTimeout(300);
  const benId = await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.name === "Ben").id);
  { const tw = p.locator(`.tl-layer[data-layer="${benId}"] .tw`).first(); if ((await tw.innerText()) === "▾") await tw.click(); await p.waitForTimeout(300); }
  { const l = p.locator('.tl-layer[data-layer="scene:"]').first(); await l.scrollIntoViewIfNeeded(); const tw = l.locator(".tw").first(); if ((await tw.innerText()) === "▸") await tw.click(); await p.waitForTimeout(300); }
  await p.locator('[data-prop="scene:|shake"]').first().scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  const gA = (await H.A()).gust, k = p.locator(`[data-kf="scene:|gust|${gA[1]}"]`).first(), kb = await k.boundingBox(), px = await H.pxPerFrame();
  await p.mouse.move(kb.x + kb.width / 2, kb.y + kb.height / 2); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(kb.x + kb.width / 2 + (6 * px * i) / 8, kb.y + kb.height / 2); await p.waitForTimeout(40); } await p.mouse.up(); await p.waitForTimeout(600);
  const gB = (await H.A()).gust; console.log("dragged the second gust marker:", JSON.stringify(gA), "->", JSON.stringify(gB));
  await p.mouse.move(1450, 120); await p.waitForTimeout(400);
  await shot("06_timeline", [await H.mk(`.tl-layer[data-layer="${benId}"] .tl-row.layer .nm`, "1", "r"), await H.mk(`[data-kf="scene:|gust|${gB[0]}"]`, "2", "t"), await H.mk(`[data-kf="scene:|gust|${gB[1]}"]`, "3", "t"), await H.mk(`[data-kf="scene:|shake|${jolt}"]`, "4", "t")]);
  await p.click('.ew-win[data-editor="pilot"] .ew-col'); await p.waitForTimeout(300);
  // export and the strip
  const vp = await exportShot(p, S, shot, H, "shotA", 0, 129, "07_export");
  const m1 = await H.gustAtBen(gB[0], gB[1] - 1), m2 = await H.gustAtBen(gB[1], 104); console.log("gusts pass Ben at", m1, m2);
  const fs_ = [0, m1, m1 + 14, m2, stopF - 2, jolt + 2], labels = ["0 · Ben sets off", `${m1} · the first gust catches him up`, `${m1 + 14} · it runs on ahead`, `${m2} · the second gust meets him`, `${stopF - 2} · he stops`, `${jolt + 2} · the click: the ground jolts`];
  const arrows = []; for (const n of fs_) { const g = await H.gustCentre(n); arrows.push(g ? [[(g[0] - g[2] * 110) * 0.5, g[1] * 0.5, (g[0] + g[2] * 110) * 0.5, g[1] * 0.5]] : []); }
  await H.compose("08_shotA", fs_.map((n) => vframe(vp, n)), labels, arrows, 3);
}

async function shotB(p, S, shot, H) {
  const fr = await build(p, S, H, "park", "night", 62, 0.66);
  await p.fill(".tl-frames", "150"); await p.waitForTimeout(400); await S(() => document.activeElement?.blur()); await H.frame(0); await S(() => window.__t2.useApp.getState().select([]));
  await p.mouse.move(900, 300); if (!(await p.locator(".mp").count())) { await p.keyboard.press("Control+m"); await p.waitForTimeout(900); }
  if (await p.locator('.ew-win[data-editor="pilot"].collapsed').count()) await p.click('.ew-win[data-editor="pilot"] .ew-col');
  if (!(await p.locator('.mp[data-mp-mode="scene"]').count())) await H.mpBtn("modeScene");
  // pass 1: Thunder flash - two clicks (frames 12 and 40)
  await H.mpSel("sprof", "s_thunder"); const CC = await H.W2S(fr.w * 0.55, fr.h * 0.3);
  await H.arm(true, 0, CC); await H.clickAt(CC[0], CC[1], 12); await H.clickAt(CC[0], CC[1], 40); await H.waitF(55); await H.stop(); console.log("pass 1:", JSON.stringify(await H.A()), await H.msg());
  const sk = (await H.A()).shake, tp = await H.snap([sk[0] - 1, sk[0] + 1, sk[1] - 1, sk[1] + 1]);
  await H.compose("09_thunder", tp, [`Frame ${sk[0] - 1}: just before the first click`, `Frame ${sk[0] + 1}: the click - the lamp flashes, the picture jolts`, `Frame ${sk[1] - 1}: the lamp has calmed down`, `Frame ${sk[1] + 1}: the second flash`], [[], [], [], []], 2);
  // pass 2: Kick and break - drag the bench up to the right and let go (from frame 60); 💾 the setup as "Storm gust"
  await H.mpSel("sprof", "s_break"); if (!(await p.locator('.mp [data-mpsec="sphys"] .mp-sb').count())) await p.click('.mp [data-mpsec="sphys"] .mp-sh'); await H.mpNum("throwK", 0.5);      // a heavy bench: half the hand's speed
  await H.mpBtn("ssave"); await p.locator(".mp .mp-name").fill("Storm gust"); await p.keyboard.press("Enter"); await p.waitForTimeout(600);
  const bench = await H.benchXY(), BS = await H.W2S(bench.x, bench.y), BT = await H.W2S(bench.x + 260, bench.y - 200), BE = await H.W2S(bench.x + 300, bench.y - 230); console.log("bench", JSON.stringify(bench));
  // press on the bench, lift it up to the right, then ease the last bit slowly before letting go (the speed of the last few frames is the throw)
  await H.arm(true, 60, BS); await H.waitF(62); await p.mouse.move(BS[0], BS[1]); await p.mouse.down();
  for (const [a, c, f0, f1] of [[BS, BT, 62, 70], [BT, BE, 70, 80]]) for (;;) { const f = await H.F(), t = Math.max(0, Math.min(1, (f - f0) / (f1 - f0))); await p.mouse.move(a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t); if (t >= 1) break; await p.waitForTimeout(15); }
  await p.mouse.up(); await H.waitF(140); await H.stop(); console.log("pass 2:", JSON.stringify(await H.A()), await H.msg());
  const rel = await S(() => { const s = window.__t2.useApp.getState().doc.scene, m = (s.mods ?? []).find((q) => q.type === "gravity" && q.name.startsWith("🕹 Throw")); return m?.p.from ?? 76; }); console.log("released at", rel);
  const land = await S(async (rel) => { const PH = await import("/src/core/physics.ts"); const s = window.__t2.useApp.getState().doc.scene, id = Object.values(s.nodes).find((n) => n.name === "Bench 1" && n.kind === "group")?.id; const P = []; for (let f = rel; f < rel + 90; f++) { const o = PH.physicsAt(s, f)?.get(id); P.push([Math.round(o?.dx ?? 0), Math.round(o?.dy ?? 0)]); } console.log(JSON.stringify(P.filter((_, i) => i % 5 === 0)));
    const k = P.findIndex((q, i) => i > 3 && i + 3 < P.length && [1, 2, 3].every((j) => Math.abs(P[i + j][1] - q[1]) < 1 && Math.abs(P[i + j][0] - q[0]) < 2)); return rel + (k < 0 ? 30 : k); }, rel); console.log("lands at", land);      // the first frame it lies still
  const mid = Math.round((rel + land) / 2), bp = await H.snap([69, rel + 3, mid, land + 2]);
  await H.compose("10_throw", bp, ["Frame 69: the bench before the drag (○ = press here)", `Frame ${rel + 3}: let go - it flies on with the hand's speed`, `Frame ${mid}: it falls`, `Frame ${land + 2}: it has crashed down`], [[[bench.x * H.Z, bench.y * H.Z, "ring"]], [[bench.x * H.Z, bench.y * H.Z, (bench.x + 300) * H.Z, (bench.y - 220) * H.Z]], [], []], 2);
  // pass 3 (🎭 Object): Ben shivers - Shake Tween, Move off; the mouse held still
  const B0 = await H.W2S((await H.ben(0))[0], (await H.ben(0))[1] - 470 * 0.62); await p.mouse.click(B0[0], B0[1]); await p.waitForTimeout(500); console.log("selected:", await H.selNames());
  await H.mpBtn("modeObj");
  if (!(await p.locator('.mp [data-mpsec="tr"] .mp-sb').count())) await p.click('.mp [data-mpsec="tr"] .mp-sh');
  await H.mpBtn("resetTr"); await H.mpCheck("move", false); await H.mpCheck("motion", false);      // the window keeps Shot A's walk settings: Transform › Reset All, Move off, Blend Motion off
  await H.mpSel("prof", "shake");
  if (!(await p.locator('.mp [data-mpsec="wave"] .mp-sb').count())) await p.click('.mp [data-mpsec="wave"] .mp-sh');
  if (await p.locator('.mp [data-mpsec="tr"] .mp-sb').count()) await p.click('.mp [data-mpsec="tr"] .mp-sh');
  await p.mouse.move(1450, 900);
  await shot("11_shiver", [await H.mk('.mp [data-mpb="modeObj"]', "1", "c"), await H.mk('.mp select[data-mp="prof"]', "2", "l"), await H.mk('.mp [data-mpsec="tr"] .mp-sh', "3", "r"), await H.mk('.mp input[data-mp="wm"]', "4", "l"), await H.mk('.mp select[data-mp="wmTween"]', "5", "r"), await H.mk('.mp [data-mpb="save"]', "6", "t")]);
  await H.logBox(".ew-win[data-editor=pilot]");
  const still = await H.W2S(fr.w * 0.8, fr.h * 0.3); await H.arm(true, 0, still); await H.waitF(149); await H.stop();
  console.log("pass 3:", await S(() => { const s = window.__t2.useApp.getState().doc.scene, b = Object.values(s.nodes).find((n) => n.name === "Ben"), t = s.anim.tracks[b.id] ?? {}; return JSON.stringify(Object.fromEntries(Object.entries(t).filter(([k]) => k.startsWith("t.")).map(([k, v]) => [k, [v.length, Math.round(Math.min(...v.map((q) => q.v))), Math.round(Math.max(...v.map((q) => q.v)))]]))); }), "| scene:", JSON.stringify(await H.A()));
  const vp = await exportShot(p, S, shot, H, "shotB", 0, 149, null);
  const fs_ = [0, sk[0] + 1, sk[sk.length - 1] + 1, 69, rel + 3, Math.min(land + 2, 149)], labels = ["0 · Ben waits in the park", `${sk[0] + 1} · thunder: the lamp flashes`, `${sk[sk.length - 1] + 1} · a second flash`, "69 · the storm builds", `${rel + 3} · the gust throws the bench`, `${Math.min(land + 2, 149)} · it has crashed down; Ben shivers`];
  await H.compose("12_shotB", fs_.map((n) => vframe(vp, n)), labels, fs_.map(() => []), 3);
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
    const st = await S(() => { const a = window.__t2.useApp.getState(); const sel = a.selection; a.select([]); return { tl: a.timeline, v: a.view, sel }; });      // nothing selected while photographing (no selection box)
    if (st.tl) await p.click(".timeline-toggle");
    await p.waitForTimeout(400);
    const vp = await S(() => { const r = document.querySelector(".t2-viewport").getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }), fr = await H.FR();
    const z = o?.zoom ?? Math.floor(Math.min((vp[2] - 8) / fr.w, (vp[3] - 8) / fr.h) * 100) / 100; if (!o) H.Z = z;
    await S(([v]) => { window.__t2.useApp.getState().setView(v); document.body.classList.add("t2shot"); }, [{ cx: o?.cx ?? fr.w / 2, cy: o?.cy ?? fr.h / 2, zoom: z }]); await p.waitForTimeout(600);
    const w = o?.w ?? Math.round(fr.w * z), h = o?.h ?? Math.round(fr.h * z), clip = { x: Math.round(vp[0] + vp[2] / 2 - w / 2), y: Math.round(vp[1] + vp[3] / 2 - h / 2), width: w, height: h };
    const out = [];
    for (const f of frames) { await H.frame(f); await p.waitForTimeout(1100); out.push(await p.screenshot({ clip })); }
    await S(([v, sel]) => { window.__t2.useApp.getState().setView(v); window.__t2.useApp.getState().select(sel); document.body.classList.remove("t2shot"); }, [st.v, st.sel]); if (st.tl) await p.click(".timeline-toggle"); await p.waitForTimeout(500);
    return out;
  };
  // the frame where a gust pushes hardest at a point of the frame (to photograph it there)
  H.gustPeak = (x, y, a, b) => S(async ([x, y, a, b]) => { const SP = await import("/src/core/scenePilot.ts"); const s = window.__t2.useApp.getState().doc.scene; let best = 0, bf = a; for (let f = a; f <= b; f++) { const v = Math.abs(SP.gustAt(SP.gustField(s, f), x, y)); if (v > best) { best = v; bf = f; } } return bf; }, [x, y, a, b]);
  // two pictures laid over each other at half strength (shows how far a frame moved)
  H.blend = async (a, c) => { const W = a.readUInt32BE(16), Hh = a.readUInt32BE(20), q = await b.newPage(); await q.setViewportSize({ width: W, height: Hh });
    await q.setContent(`<body style="margin:0"><div id="r" style="position:relative;width:${W}px;height:${Hh}px"><img src="data:image/png;base64,${a.toString("base64")}" style="position:absolute;left:0;top:0"><img src="data:image/png;base64,${c.toString("base64")}" style="position:absolute;left:0;top:0;opacity:.5"></div></body>`);
    await q.waitForTimeout(200); const out = await q.locator("#r").screenshot(); await q.close(); return out; };
  // pictures side by side (cols per row), a caption under each; arrows / rings in each picture's own pixels
  H.compose = async (name, bufs, labels, marks, cols) => {
    const W = bufs[0].readUInt32BE(16), Hh = bufs[0].readUInt32BE(20), q = await b.newPage(), gap = 14, rows = Math.ceil(bufs.length / cols);
    const svg = (ms) => `<svg viewBox="0 0 ${W} ${Hh}" style="position:absolute;left:0;top:0;width:${W}px;height:${Hh}px"><defs><marker id="ah" markerWidth="5" markerHeight="5" refX="2.5" refY="2.5" orient="auto"><path d="M0,0 L5,2.5 L0,5 z" fill="#e0302a"/></marker></defs>${(ms || []).map((m) => m[2] === "ring" ? `<circle cx="${m[0]}" cy="${m[1]}" r="22" fill="none" stroke="#fff" stroke-width="5"/><circle cx="${m[0]}" cy="${m[1]}" r="22" fill="none" stroke="#e0302a" stroke-width="2.5"/>` : `<line x1="${m[0]}" y1="${m[1]}" x2="${m[2]}" y2="${m[3]}" stroke="#fff" stroke-width="13" stroke-linecap="round" opacity=".85"/><line x1="${m[0]}" y1="${m[1]}" x2="${m[2]}" y2="${m[3]}" stroke="#e0302a" stroke-width="7" stroke-linecap="round" marker-end="url(#ah)"/>`).join("")}</svg>`;
    await q.setViewportSize({ width: cols * W + (cols + 1) * gap, height: rows * (Hh + 70) + gap });
    await q.setContent(`<body style="margin:0;background:#fff;font:600 26px/1.25 Segoe UI,Arial,sans-serif;color:#333"><div id="r" style="display:grid;grid-template-columns:repeat(${cols},${W}px);gap:${gap}px;padding:${gap}px;width:max-content">${bufs.map((x, i) => `<div><div style="position:relative;width:${W}px;height:${Hh}px"><img src="data:image/png;base64,${x.toString("base64")}" style="display:block">${svg(marks[i])}</div><div style="padding:6px 2px 0;max-width:${W}px">${labels[i]}</div></div>`).join("")}</div></body>`);
    await q.waitForTimeout(300); await q.locator("#r").screenshot({ path: path.join(__dirname, name + ".png") }); await q.close(); console.log("composed", name);
  };
  H.ben = (f) => S(async (f) => { const AN = await import("/src/core/anim.ts"); const s = window.__t2.useApp.getState().doc.scene, b = Object.values(s.nodes).find((n) => n.name === "Ben"), q = AN.poseNode(s, b, f); return [q.t.x, q.t.y]; }, f);
  // the frame where a gust pushes hardest where Ben stands (his feet), and the strongest gust sample at a frame [x, y, direction]
  H.gustAtBen = (a, b) => S(async ([a, b]) => { const SP = await import("/src/core/scenePilot.ts"), AN = await import("/src/core/anim.ts"); const s = window.__t2.useApp.getState().doc.scene, bn = Object.values(s.nodes).find((n) => n.name === "Ben"); let best = 0, bf = a;
    for (let f = a; f <= b; f++) { const q = AN.poseNode(s, bn, f).t, v = Math.abs(SP.gustAt(SP.gustField(s, f), q.x, q.y - 40)); if (v > best) { best = v; bf = f; } } return bf; }, [a, b]);
  H.gustCentre = (f) => S(async (f) => { const SP = await import("/src/core/scenePilot.ts"); const g = SP.gustField(window.__t2.useApp.getState().doc.scene, f); if (!g.length) return null; const m = g.reduce((x, y) => (Math.abs(y.a) > Math.abs(x.a) ? y : x)); return Math.abs(m.a) > 0.2 ? [m.x, m.y, Math.sign(m.a)] : null; }, f);
  H.selNames = () => S(() => { const st = window.__t2.useApp.getState(); return st.selection.map((i) => st.doc.scene.nodes[i]?.name); });
  H.rulerX = (f) => S((f) => { const t = [...document.querySelectorAll(".tl-ruler .tick")].map((e) => [Number(e.textContent), e.getBoundingClientRect().left]); const k = (t[t.length - 1][1] - t[0][1]) / (t[t.length - 1][0] - t[0][0]); return Math.round(t[0][1] + (f - t[0][0]) * k); }, f);
  return H;
}
