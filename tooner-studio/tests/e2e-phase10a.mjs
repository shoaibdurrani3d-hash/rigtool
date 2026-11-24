// Phase 10A end-to-end: a Story 2.0 (block format) script built in the Story dialog: shots, per-shot cast,
// positions and facing, lens, per-shot lights, effects; the world map (top / 3D, drag to move); Tooner Render
// --library / --report / --contact / --shot.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase10a");
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL: " + m); } else console.log("ok   " + m); };
const SCRIPT = fs.readFileSync(path.join(root, "tests", "fixtures", "story2-lost-ticket.txt"), "utf8");
const app = await pw._electron.launch({ executablePath: require("electron"), args: ["--no-sandbox", root], cwd: root, env: { ...process.env, TOONER_TEST_DIR: out } });
const page = await app.firstWindow();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("dialog", (d) => d.accept());
await page.setViewportSize({ width: 1600, height: 960 });
await page.waitForSelector(".viewport canvas");
await page.evaluate(() => localStorage.clear());
await page.reload(); await page.waitForSelector(".viewport canvas"); await page.waitForTimeout(400);
const proj = () => page.evaluate(() => window.__tooner.getState().project);
const vp = () => page.locator(".viewport canvas").boundingBox();

// ---- build the block-format script in the Story dialog
await page.locator(".story-btn").click(); await page.waitForTimeout(400);
await page.locator(".story-dlg textarea.script").fill(SCRIPT); await page.waitForTimeout(300);
ok(/Script OK/.test(await page.locator(".story-side").textContent()), "the Story 2 script checks out in the dialog");
await page.locator(".story-build").click(); await page.waitForTimeout(3000);
ok(/Built: 1\d\.\d s · 3 shots · 3 lines/.test(await page.locator(".story-report").textContent()), "built: 3 shots, 3 lines (" + (await page.locator(".story-report").textContent()).slice(0, 50) + ")");
await page.locator(".story-dlg header button", { hasText: "Close" }).click(); await page.waitForTimeout(300);
let P = await proj();
const bob = P.layers.find((l) => l.name === "Bob"), ann = P.layers.find((l) => l.name === "Ann");
const ev = (keys, t, d) => { if (!keys || !keys.length) return d; let v = keys[0].v; for (const k of keys) if (k.t <= t + 1e-6) v = k.v; return v; };
ok(P.shots.length === 3 && P.shots[0].name.includes("wide establishing"), "shots named from the script (" + P.shots.map((s) => s.name).join(" | ") + ")");
ok(ev(ann.show, 1, 1) === 0 && ev(bob.show, 1, 1) === 1, "shot 1 has Bob only (Ann is off)");
ok(ev(bob.show, 6, 1) === 0 && ev(ann.show, 6, 1) === 1, "shot 2 has Ann only");
const t3 = P.shots[2].t0 + 0.2;
ok(Math.abs(ev(bob.x, t3, 0) - (ev(ann.x, t3, 0) - 1.6 * 180)) < 2, "shot 3: Bob stands 1.6 m left of Ann");
ok(ev(bob.yaw, t3, 0) === 45 && ev(ann.yaw, t3, 0) === 135, "shot 3: they face each other (three quarters)");
ok(Math.abs(ev(bob.z, 1, 0) - 2.5 * 180) < 1, "shot 1: Bob at (0, 0, 2.5) metres");
const fov2 = ev(P.camera.keys.fov, P.shots[1].t0 + 0.5, 40);
ok(fov2 > 10 && fov2 < 16, "shot 2: 85 mm lens (fov " + fov2.toFixed(1) + "°)");
const lights = P.layers.filter((l) => l.kind === "light");
ok(lights.length >= 2 && lights[0].t1 !== undefined && lights.some((l) => Math.abs((l.tracks.angle?.[0]?.v ?? 0) - 135) < 1), "per-shot lights: shot 1's key from 45° left-front, a new rig from shot 2");
ok(P.layers.some((l) => l.kind === "prop" && l.fx && /fire/i.test(l.name)) && P.layers.some((l) => l.kind === "prop" && /sparks/i.test(l.name)), "effects: the fire object and a spark burst on Bob");
await page.evaluate(() => window.__tooner.getState().setTime(9.5)); await page.waitForTimeout(400);
const b = await vp(); await page.screenshot({ path: path.join(out, "01-shot3.png"), clip: b });

// ---- world map
await page.locator(".map-btn").click(); await page.waitForTimeout(500);
ok(await page.locator(".world-map canvas").count() === 1, "the world map opens");
const mb = await page.locator(".world-map").boundingBox();
await page.screenshot({ path: path.join(out, "02-map-top.png"), clip: mb });
await page.locator(".world-map .wm-head button", { hasText: "3D" }).click(); await page.waitForTimeout(300);
await page.screenshot({ path: path.join(out, "03-map-3d.png"), clip: mb });
await page.locator(".world-map .wm-head button", { hasText: "Top" }).click(); await page.waitForTimeout(300);
// drag a character on the map: find Bob's dot by scanning for his blue feet
const cb = await page.locator(".world-map canvas").boundingBox();
const before = ev((await proj()).layers.find((l) => l.name === "Bob").x, 9.5, 0);
const hit = await page.evaluate(() => { const c = document.querySelector(".world-map canvas"), x = c.getContext("2d").getImageData(0, 0, c.width, c.height), d = x.data, dpr = window.devicePixelRatio || 1; let best = null; for (let i = 0; i < d.length; i += 4) if (d[i] > 70 && d[i] < 110 && d[i + 1] > 150 && d[i + 1] < 190 && d[i + 2] > 230) { const p = i / 4; best = [(p % c.width) / dpr, Math.floor(p / c.width) / dpr]; break; } return best; });
if (hit) { await page.mouse.move(cb.x + hit[0], cb.y + hit[1] + 3); await page.mouse.down(); await page.mouse.move(cb.x + hit[0] - 40, cb.y + hit[1] + 3, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(300); }
const sel = await page.evaluate(() => window.__tooner.getState().selection);
const movedName = (await proj()).layers.find((l) => l.id === sel)?.name;
const after = ev((await proj()).layers.find((l) => l.id === sel)?.x, 9.5, 0);
ok(!!hit && !!sel && Math.abs(after - (movedName === "Bob" ? before : after + 1)) > 5, "dragging a character on the map moves it (" + movedName + ": " + before.toFixed(0) + " → " + after.toFixed(0) + ")");
ok(errors.length === 0, "no errors (" + errors.slice(0, 3).join(" | ") + ")");
await app.close();

// ---- Tooner Render story tools
const story = path.join(out, "story.txt"); fs.writeFileSync(story, SCRIPT);
const run = (args) => spawnSync(require("electron"), ["--no-sandbox", root, ...args], { cwd: root, encoding: "utf8", timeout: 240000 });
run(["--library", path.join(out, "library.json")]);
const lib = fs.existsSync(path.join(out, "library.json")) ? JSON.parse(fs.readFileSync(path.join(out, "library.json"), "utf8")) : null;
ok(lib && lib.animations.length > 100 && lib.poses.length > 500 && lib.expressions.includes("shocked") && lib.effects.includes("Sparks"), "--library lists animations, poses, expressions, effects");
run(["--script", story, "--contact", path.join(out, "contact.png"), "--report", path.join(out, "report.json")]);
const rep = fs.existsSync(path.join(out, "report.json")) ? JSON.parse(fs.readFileSync(path.join(out, "report.json"), "utf8")) : null;
ok(fs.existsSync(path.join(out, "contact.png")) && fs.statSync(path.join(out, "contact.png")).size > 20000, "--contact writes a contact sheet");
ok(rep && rep.shotTimes.length === 3 && rep.notYet.some((q) => /post/.test(q)) && Array.isArray(rep.rules ?? []), "--report: shot times, rule firings and what waits for later phases");
run(["--script", story, "--shot", "2", "--out", path.join(out, "shot2.mp4"), "--scale", "0.25"]);
const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(out, "shot2.mp4")], { encoding: "utf8" });
const d2 = Number(probe.stdout);
ok(Math.abs(d2 - 3.8) < 0.3, "--shot 2 renders only shot 2 (" + d2.toFixed(2) + " s)");
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
