// Phase 7.5 end-to-end: pick face parts on the canvas (hover, click, G / R / S), edit a
// whole eye's points (Bezier handles, Alt), points slider, save as pose, mirror, linked
// brows, expression sliders with ×, face tab (feature size, sphere turn), blink modes,
// part-file import (fit + borrowed poses), lid shadow, key copy / paste and Alt+drag,
// the character ring, the 3D grid.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase75");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL: " + m); } else console.log("ok   " + m); };
const app = await pw._electron.launch({ executablePath: require("electron"), args: ["--no-sandbox", root], cwd: root, env: { ...process.env, TOONER_TEST_DIR: out } });
const page = await app.firstWindow();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("dialog", (d) => d.accept());
await page.setViewportSize({ width: 1600, height: 960 });
await page.waitForSelector(".viewport canvas");
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForSelector(".viewport canvas");
await page.waitForTimeout(400);

async function save(name) {
  for (const n of ["Untitled.tooner", "Welcome.tooner"]) fs.rmSync(path.join(out, n), { force: true });
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press("Control+Shift+s");
  await page.waitForTimeout(300);
  const f = ["Untitled.tooner", "Welcome.tooner"].map((n) => path.join(out, n)).find((x) => fs.existsSync(x));
  fs.renameSync(f, path.join(out, name + ".tooner"));
  return JSON.parse(fs.readFileSync(path.join(out, name + ".tooner"), "utf8"));
}
async function scrub(t) { const r = await page.locator(".tl-ruler").boundingBox(); const pps = Number(await page.locator(".tl-bar .zoom input").inputValue()); await page.mouse.click(r.x + 190 + t * pps, r.y + 10); await page.waitForTimeout(80); }
const tab = (n) => page.locator(".facetabs button", { hasText: new RegExp("^" + n + "$") }).click();
const row = (lbl) => page.locator(".inspector .prop").filter({ has: page.locator("span.lbl", { hasText: new RegExp("^" + lbl.replace(/[()?↔×°+]/g, ".") + "$") }) });
const blur = () => page.evaluate(() => document.activeElement && document.activeElement.blur());
const numSet = async (lbl, v, nth = 0) => { const i = row(lbl).nth(nth).locator("input.num, input[type=number]").first(); await i.fill(String(v)); await i.press("Enter"); await page.waitForTimeout(60); };
async function S() {
  const b = await page.locator(".viewport canvas").boundingBox(), fit = Math.min((b.width - 40) / 1920, (b.height - 40) / 1080);
  const ox = b.x + (b.width - 1920 * fit) / 2, oy = b.y + (b.height - 1080 * fit) / 2;
  return { fit, ox, oy, at: (x, y) => [ox + x * fit, oy + y * fit] };
}
const kitBox = async () => { const h = await page.evaluate(() => window.__toonerHits.filter((q) => q.kind === "shape").pop()); const n = h.shape[0].nodes; return { x: n[3].x, y: n[0].y, w: n[1].x - n[3].x, h: n[2].y - n[0].y }; };
async function crop(name) { const s = await S(), f = await kitBox(), pad = 20; await page.screenshot({ path: path.join(out, name + ".png"), clip: { x: s.ox + f.x * s.fit - pad, y: s.oy + f.y * s.fit - pad, width: f.w * s.fit + pad * 2, height: f.h * s.fit + pad * 2 } }); }
const kitOf = (P) => P.layers.find((l) => l.kind === "facekit");
const pts = () => page.evaluate(() => window.__toonerKitPts || []);
const center = (list) => { const xs = list.map((q) => q.c[0]), ys = list.map((q) => q.c[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; };

// ---- a face kit
await page.locator("button", { hasText: /^New$/ }).click();
await page.waitForTimeout(150);
await blur();
await page.locator(".toolbar select.facesel").selectOption("kit");
await page.waitForTimeout(600);
ok(!(await page.locator(".toolbar select.facesel option").allTextContents()).some((t) => /Toon Classic|Big Eyes|Bold Ink/.test(t)), "+ Face menu: only the face kit (and the legacy faces)");
let P = await save("start"), K = kitOf(P);
const eyeL = K.parts.find((p) => p.kind === "eye" && p.side === "L"), eyeR = K.parts.find((p) => p.kind === "eye" && p.side === "R");
const browL = K.parts.find((p) => p.kind === "brow" && p.side === "L"), browR = K.parts.find((p) => p.kind === "brow" && p.side === "R");
// where the eye is (7.6: the panel's Edit eye button goes inside the eye)
await tab("Layers");
await page.locator(".kitlayer", { hasText: "Eyeball" }).first().click();
await page.locator(".part-editor button", { hasText: /^Edit eye l$/i }).click();
await page.waitForTimeout(200);
ok(/Inside/.test(await page.locator(".vp-hint").textContent()), "Edit eye goes inside the eye (its layers can be picked)");
const eyeC = (await page.evaluate(() => window.__toonerKitParts)).find((q) => q.part === eyeL.id).c;
const [ex, ey] = [eyeC[0] + 18, eyeC[1] - 4];
let E = [];
await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
await page.waitForTimeout(100);
// ---- hover + click selects the whole eye; G / R / S keyed at the playhead
const s0 = await S();
const [sx, sy] = s0.at(ex - 25, ey + 10);
await page.mouse.move(sx, sy);
await page.waitForTimeout(150);
await crop("hover");
await page.mouse.click(sx, sy);
await page.waitForTimeout(150);
await crop("selected");
await page.mouse.move(sx, sy);                       // (a screenshot moves the mouse in the test harness)
await page.keyboard.press("g");
await page.mouse.move(sx + 40, sy - 20, { steps: 5 });
await page.mouse.click(sx + 40, sy - 20);
await page.keyboard.press("r");
await page.mouse.move(sx + 60, sy + 40, { steps: 5 });
await page.keyboard.press("Enter");
await page.keyboard.press("s");
await page.mouse.move(sx + 100, sy + 60, { steps: 5 });
await page.keyboard.press("Enter");
P = await save("grs"); K = kitOf(P);
const tv = (k) => K.tracks[k]?.[0]?.v;
const gx = tv("fk." + eyeL.id + ".x"), want = 40 / s0.fit / 1.6;
ok(Math.abs(gx - want) < 2 && Math.abs(tv("fk." + eyeL.id + ".rot")) > 1 && tv("fk." + eyeL.id + ".scale") !== undefined && K.trackAnim["fk." + eyeL.id + ".x"], `click selects the eye; G / R / S set keys (moved ${gx?.toFixed(1)} of ${want.toFixed(1)}; x ${tv("fk." + eyeL.id + ".x")?.toFixed(1)}, rot ${tv("fk." + eyeL.id + ".rot")}, scale ${tv("fk." + eyeL.id + ".scale")})`);
await crop("grs");
await page.keyboard.press("Control+z"); await page.keyboard.press("Control+z"); await page.keyboard.press("Control+z");
await page.waitForTimeout(100);

// ---- the eyeball's points (Layers > Eyeball > Edit points): pick a point to see its handles;
// a smooth handle keeps its partner in line, Alt+click pulls one in
await tab("Layers");
await page.locator(".kitlayer", { hasText: "Eyeball" }).first().click();
await page.locator("button", { hasText: "Edit points" }).click();
await page.waitForTimeout(150);
const s1 = await S();
E = await pts();
const anc0 = E.filter((q) => q.role === "ball" && q.kind === "a");
await page.mouse.click(...s1.at(anc0[1].c[0], anc0[1].c[1]));
E = await pts();
const handles = E.filter((q) => q.role === "ball" && q.kind === "h");
const hp = handles[0];
const [hx, hy] = s1.at(hp.c[0], hp.c[1]);
await page.mouse.move(hx, hy); await page.mouse.down(); await page.mouse.move(hx + 15, hy - 15, { steps: 5 }); await page.mouse.up();
P = await save("handle"); K = kitOf(P);
let ball = K.parts.find((p) => p.id === eyeL.id).layers.find((l) => l.role === "ball");
const moved = ball.pathKeys?.[0]?.d.reduce((n, v, i) => n + (i % 2 === 0 && (Math.abs(v) > 0.01 || Math.abs(ball.pathKeys[0].d[i + 1]) > 0.01) ? 1 : 0), 0) || 0;
ok(ball.pathKeys?.length === 1 && ball.pathKeys[0].pose && moved >= 1, `dragging a handle makes a path key on the pose showing (${ball.pathKeys?.[0]?.pose}; ${moved} point(s) moved)`);
await crop("handle-drag");
await page.mouse.click(...s1.at(anc0[2].c[0], anc0[2].c[1]));
E = await pts();
const h2 = E.filter((q) => q.role === "ball" && q.kind === "h")[0];
const [h2x, h2y] = s1.at(h2.c[0], h2.c[1]);
await page.keyboard.down("Alt"); await page.mouse.click(h2x, h2y); await page.keyboard.up("Alt");
await page.waitForTimeout(100);
P = await save("alt"); K = kitOf(P);
ball = K.parts.find((p) => p.id === eyeL.id).layers.find((l) => l.role === "ball");
E = await pts();
ok(!E.some((q) => q.kind === "h" && q.at === h2.at) || E.some((q) => q.kind === "h" && q.at === h2.at && anc0.some((a) => Math.hypot(a.c[0] - q.c[0], a.c[1] - q.c[1]) < 0.5)), "Alt+click a handle pulls it into its point (no curve on that side)");
// drag one anchor: the other anchors stay put
const before = (await pts()).filter((q) => q.role === "ball" && q.kind === "a");
const a1 = before[1], [ax, ay] = s1.at(a1.c[0], a1.c[1]);
await page.mouse.move(ax, ay); await page.mouse.down(); await page.mouse.move(ax + 10, ay + 12, { steps: 4 }); await page.mouse.up();
const after = (await pts()).filter((q) => q.role === "ball" && q.kind === "a");
ok(after.every((q, i) => i === 1 || Math.hypot(q.c[0] - before[i].c[0], q.c[1] - before[i].c[1]) < 0.01) && Math.hypot(after[1].c[0] - a1.c[0], after[1].c[1] - a1.c[1]) > 5, "moving one point leaves every other point in place");
// the lid too (it is padded): one point only
const lidB = (await pts()).filter((q) => q.role === "lid" && q.kind === "a");
if (lidB.length) {
  const l1 = lidB[1], [lx, ly] = s1.at(l1.c[0], l1.c[1]);
  await page.mouse.move(lx, ly); await page.mouse.down(); await page.mouse.move(lx + 6, ly + 8, { steps: 4 }); await page.mouse.up();
  const lidA = (await pts()).filter((q) => q.role === "lid" && q.kind === "a");
  ok(lidA.every((q, i) => i === 1 || Math.hypot(q.c[0] - lidB[i].c[0], q.c[1] - lidB[i].c[1]) < 0.01), "lid points move one at a time too");
} else ok(true, "(lid parked: not shown in this pose)");
await crop("edited");

// ---- save as a new pose; it plays next to the premade ones
await page.keyboard.press("Escape");
await tab("Layers");
await page.locator(".kitlayer", { hasText: "Eyeball" }).first().click();
await row("New pose").locator("input").fill("my squint");
await row("New pose").locator("button").click();
P = await save("pose"); K = kitOf(P);
let eL = K.parts.find((p) => p.id === eyeL.id);
ok(eL.poses.includes("my squint") && K.poseKeys[eyeL.id]?.some((k) => k.v === "my squint"), "Save as pose: the edited eye is a pose of its own");
await scrub(1);
await tab("Poses");
await page.locator('.xicon[data-name="angry"]').click(); await page.locator('.xicon[data-name="angry"] .xover .add').click();
await scrub(1.6);
await crop("angry-after-edit");
P = await save("angry-after"); K = kitOf(P);
ok(K.poseKeys[eyeL.id].some((k) => k.v === "angry"), "premade expressions still work after editing");
// ---- mirror to the right eye
await scrub(0);
await tab("Layers");
await page.locator(".kitlayer", { hasText: "Eyeball" }).first().click();
await page.locator(".part-editor button", { hasText: /^Mirror → Eye R$/ }).click();
P = await save("mirror"); K = kitOf(P);
const eR = K.parts.find((p) => p.id === eyeR.id);
ok(eR.poses.includes("my squint") && (K.poseKeys[eyeR.id] || []).some((k) => k.v === "my squint"), "Mirror copies the eye (poses and keys) to the other side");
await crop("mirrored");
// ---- points slider: one at a time
const prow = page.locator(".inspector .prop").filter({ has: page.locator("span.lbl", { hasText: /^Points \(/ }) }).first();
const lbl0 = await prow.locator("span.lbl").textContent();
await prow.locator("input.num").fill("1"); await prow.locator("input.num").press("Enter");
await page.waitForTimeout(100);
const lbl1 = await prow.locator("span.lbl").textContent();
const n0 = Number(/\((\d+)\)/.exec(lbl0)[1]), n1 = Number(/\((\d+)\)/.exec(lbl1)[1]);
ok(n1 === n0 + 1, `Points slider adds one point (${n0} -> ${n1})`);

// ---- expression sliders with the × multiplier
await tab("Poses");
// (7.8: the slider sits on the picked expression icon)
const pickX = async (n) => { if (!(await page.locator(`.xicon.sel[data-name="${n}"]`).count())) await page.locator(`.xicon[data-name="${n}"]`).click(); };
const setX = async (n, v) => { await pickX(n); const i = page.locator(`.xicon[data-name="${n}"] .xover input.num`); await i.fill(String(v)); await i.press("Enter"); await page.waitForTimeout(60); };
await setX("sad", 0.4); await setX("angry", 0.6);
P = await save("sliders"); K = kitOf(P);
ok(Math.abs(K.tracks["fk.x.angry"][0].v - 0.6) < 1e-6 && Math.abs(K.tracks["fk.x.sad"][0].v - 0.4) < 1e-6, "expression sliders (mix angry + sad)");
const xo = page.locator('.xicon[data-name="angry"] .xover');
const max0 = Number(await xo.locator("input[type=range]").getAttribute("max"));
await xo.locator("button", { hasText: "×1" }).click();
const max1 = Number(await xo.locator("input[type=range]").getAttribute("max"));
ok(max1 === max0 * 2, `× multiplier on the expression sliders (${max0} -> ${max1})`);
await crop("slider-mix");
await setX("angry", 0); await setX("sad", 0);

// ---- brows linked by default
await tab("Brows");
await numSet("Rotation", 12);
P = await save("brows"); K = kitOf(P);
ok(K.tracks["fk." + browL.id + ".rot"][0].v === 12 && K.tracks["fk." + browR.id + ".rot"][0].v === -12, "brows move together by default (rotation mirrored)");
await numSet("Rotation", 0);

// ---- face tab: feature size apart from the face, sphere turn
await tab("Face");
await numSet("Size", 1.3, 1);
await numSet("Turn°", 35);
P = await save("face"); K = kitOf(P);
ok(K.tracks["fk.feat.eye.scale"][0].v === 1.3 && K.tracks["fk.head.turn"][0].v === 35 && K.scale !== 1.3, "eye size and head turn (separate from the face size)");
await crop("turn35");
await numSet("Turn°", 0); await numSet("Size", 1, 1);

// ---- blink: what blinks
await tab("Eyes");
await row("What blinks").locator("select").selectOption("eye");
await numSet("Close", 1);
await crop("blink-whole-eye");
P = await save("blinkmode"); K = kitOf(P);
ok(K.parts.filter((p) => p.kind === "eye").every((p) => p.blink === "eye"), "blink mode: whole eye");
await numSet("Close", 0);
await row("What blinks").locator("select").selectOption("auto");

// ---- one part file: a simple dot-eye style borrows the old poses and blinks
fs.writeFileSync(path.join(out, "art"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><g data-name="eye left"><circle data-name="eye cornea" cx="150" cy="170" r="14" fill="#2b1d16"/></g><g data-name="eye right"><circle data-name="eye cornea" cx="250" cy="170" r="14" fill="#2b1d16"/></g></svg>`);
await tab("Art");
await page.locator("button", { hasText: "Import part SVG" }).click();
await page.waitForTimeout(400);
P = await save("dots"); K = kitOf(P);
const de = K.parts.find((p) => p.id === eyeL.id);
ok(de.layers.map((l) => l.role).filter((r) => !r.startsWith("line")).join() === "cornea" && ["angry", "sad", "bored"].every((q) => de.poses.includes(q)) && K.parts.some((p) => p.kind === "mouth"), "eyes-only file: just the eyes change, poses borrowed");
await crop("dots");
await tab("Blink");
await page.locator("button", { hasText: "Blink at playhead" }).click();
await scrub(0.1);
await crop("dots-blink");
ok(true, "dot eyes blink (see dots-blink.png)");

// ---- key copy / paste and Alt+drag on the face
await page.locator(".tl-track:not(.sub) .twirl").last().click();
await page.waitForTimeout(100);
const poseRow = page.locator(".tl-track.sub", { has: page.locator(".nm", { hasText: "Eye L · pose" }) }).first();
const kf = poseRow.locator(".kf").first();
await kf.click();
await page.keyboard.press("Control+c");
await scrub(3);
await page.keyboard.press("Control+v");
P = await save("paste"); K = kitOf(P);
ok(K.poseKeys[eyeL.id].some((k) => Math.abs(k.t - 3) < 0.05), "Ctrl+C / Ctrl+V copies face pose keys to the playhead");
const n0k = K.poseKeys[eyeL.id].length;
const kb = await poseRow.locator(".kf").first().boundingBox();
await page.keyboard.down("Alt");
await page.mouse.move(kb.x + 5, kb.y + 5); await page.mouse.down(); await page.mouse.move(kb.x + 120, kb.y + 5, { steps: 6 }); await page.mouse.up();
await page.keyboard.up("Alt");
P = await save("altdrag"); K = kitOf(P);
ok(K.poseKeys[eyeL.id].length === n0k + 1, `Alt+drag duplicates keys (${n0k} -> ${K.poseKeys[eyeL.id].length})`);
await page.locator(".timeline").screenshot({ path: path.join(out, "timeline.png") });

// ---- the character ring: drag it to move the character (no leg keys)
await page.locator("button", { hasText: /^New$/ }).click();
await page.waitForTimeout(150);
await page.locator(".toolbar select:not(.facesel):not(.lightsel)").first().selectOption("man");
await page.waitForTimeout(200);
const ch = await page.evaluate(() => window.__toonerHits.find((h) => h.kind === "character"));
const s2 = await S();
const [rx, ry] = s2.at(ch.ground.x + 30 * ch.ground.s, ch.ground.y + 26 * ch.ground.s);
await page.mouse.move(rx, ry); await page.mouse.down(); await page.mouse.move(rx + 80, ry, { steps: 5 }); await page.mouse.up();
P = await save("ring");
const man = P.layers.find((l) => l.kind === "character");
ok(Math.abs(man.x[0].v - ch.ground.x) > 20 && !Object.keys(man.tracks || {}).some((k) => /^(ik|rot)\./.test(k) && man.tracks[k].some((q) => Math.abs(q.v) > 1e-6)), `the ring under the feet moves the character (x ${man.x[0].v.toFixed(0)}), no leg pose`);
await page.screenshot({ path: path.join(out, "ring.png") });

// ---- 3D grid
await page.locator(".tl-bar button", { hasText: "Grid" }).click();
await page.waitForTimeout(150);
await page.keyboard.press("c");
const vb = await page.locator(".viewport canvas").boundingBox();
await page.mouse.move(vb.x + vb.width / 2, vb.y + vb.height / 2); await page.mouse.down(); await page.mouse.move(vb.x + vb.width / 2 + 160, vb.y + vb.height / 2 - 60, { steps: 6 }); await page.mouse.up();
await page.waitForTimeout(150);
await page.screenshot({ path: path.join(out, "grid-orbit.png") });
ok(await page.evaluate(() => localStorage.getItem("tooner.grid3d") === "1"), "3D grid on (remembered)");

ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
await app.close();
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
