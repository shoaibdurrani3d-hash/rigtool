// Phase 9 end-to-end: Story dialog (script + voice audio -> word times -> scene), shots row and
// shot settings, captions panel, adding a shot; Tooner Render on the command line (video + still).
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase9");
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL: " + m); } else console.log("ok   " + m); };
const SCRIPT = `TITLE: The Lost Ticket
CAST: Bob = man (kit) | Ann = woman (legacy)
CAPTIONS: karaoke

SHOT wide | dolly-in
Bob (happy) [wave]: Hello there! How are you doing today?
SHOT close-up on Ann | in: dissolve 0.5
Ann (surprised): Oh, hi Bob. I lost my ticket, again.
SHOT two-shot on Bob, Ann | orbit-left | in: whip 0.3
Bob (concerned) [scratch head]: Wait, the roller coaster ticket? That is terrible news.
SHOT medium on Ann | in: fade 0.6 | angle: low
Ann (sad) [crying]: Yes. Help me find it, please.
`;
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
const row = (lbl) => page.locator(".inspector .prop").filter({ has: page.locator("span.lbl", { hasText: new RegExp("^" + lbl.replace(/[()?°+,=/]/g, ".") + "$") }) });
const vp = () => page.locator(".viewport canvas").boundingBox();
const shot = async (n) => { const b = await vp(); await page.screenshot({ path: path.join(out, n + ".png"), clip: b }); };

// ---- the Story dialog
await page.locator(".story-btn").click(); await page.waitForTimeout(400);
ok(await page.locator(".story-dlg textarea.script").count() === 1, "the Story dialog opens with a script");
await page.locator(".story-dlg textarea.script").fill(SCRIPT); await page.waitForTimeout(200);
ok(/Script OK/.test(await page.locator(".story-side").textContent()), "the script checks out (4 shots, 4 lines)");
const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.locator(".story-audio").click()]);
await fc.setFiles(path.join(root, "tests", "fixtures", "voice.wav")); await page.waitForTimeout(800);
ok(/voice · 16\.\d s/.test(await page.locator(".story-side").textContent()), "the voice audio is read");
await page.locator(".story-times").click(); await page.waitForTimeout(1200);
const times = await page.locator(".story-lines .ln .t").allTextContents();
const truth = JSON.parse(fs.readFileSync(path.join(root, "tests", "fixtures", "voice-truth.json"), "utf8")).truth;
const l1 = Number(times[1].split("–")[0]), t1 = truth.find((w) => w.line === 1).t0;
ok(times.length === 4 && Math.abs(l1 - t1) < 0.1, "word times found in the audio (line 2 at " + l1 + " s, said at " + t1 + " s)");
await page.locator(".story-build").click(); await page.waitForTimeout(2500);
ok(/Built: 1\d\.\d s · 4 shots · 4 lines/.test(await page.locator(".story-report").textContent()), "the scene is built (" + (await page.locator(".story-report").textContent()).slice(0, 60) + ")");
await page.locator(".story-dlg header button", { hasText: "Close" }).click(); await page.waitForTimeout(300);
let P = await proj();
const chars = P.layers.filter((l) => l.kind === "character"), kit = P.layers.find((l) => l.kind === "facekit"), face = P.layers.find((l) => l.kind === "face"), cap = P.layers.find((l) => l.kind === "caption"), au = P.layers.find((l) => l.kind === "audio");
ok(chars.length === 2 && chars.map((c) => c.name).join() === "Bob,Ann" && kit && face && au, "cast with a face kit and a legacy face, and the voice");
const mouthKeys = (kit.poseKeys[kit.parts.find((q) => q.kind === "mouth").id] || []).length, legacyKeys = face.feat.mouth.length;
ok(mouthKeys > 15 && legacyKeys > 15, "lip sync on both faces from the word times (" + mouthKeys + " / " + legacyKeys + " keys)");
ok(cap && cap.cues.length === 4 && cap.cues[1].words.length === 8 && Math.abs(cap.cues[1].t0 - t1) < 0.1, "captions with word times");
ok(P.shots.length === 4 && P.shots[1].in.kind === "dissolve" && P.shots[1].framing === "close" && Object.keys(P.camera.keys).length > 0, "4 shots baked into camera keys");
ok(chars[0].clips.some((c) => c.ref === "wave") && chars[1].clips.some((c) => c.ref === "crying"), "actions as clips (wave, crying)");
ok((kit.exprs || []).some((x) => /happy/i.test(x.name)), "expressions from the script");
await page.evaluate(() => window.__tooner.getState().setTime(5.6)); await page.waitForTimeout(300); await shot("close-up");
// ---- the shots row and the shot settings
await page.locator(".tl-track.shots .clip.shot").nth(2).click(); await page.waitForTimeout(250);
ok(await page.locator(".shot-framing").count() === 1, "clicking a shot opens its settings");
await page.locator(".shot-framing").selectOption("xclose"); await page.waitForTimeout(150);
await page.locator(".shot-trans").selectOption("wipe"); await page.waitForTimeout(150);
P = await proj();
const s2 = P.shots.slice().sort((a, b) => a.t0 - b.t0)[2];
ok(s2.framing === "xclose" && s2.in.kind === "wipe", "framing and transition changed");
await page.evaluate((t) => window.__tooner.getState().setTime(t), s2.t0 + 0.05); await page.waitForTimeout(250); await shot("wipe");
// ---- captions
await page.locator(".tl-track .clip.cue").first().click(); await page.waitForTimeout(250);
await page.locator(".cap-preset").selectOption("subtitle"); await page.waitForTimeout(150);
const sz = row("Size").locator("input.num"); await sz.fill("50"); await sz.press("Enter");
P = await proj();
ok(P.layers.find((l) => l.kind === "caption").style.preset === "subtitle" && P.layers.find((l) => l.kind === "caption").style.size === 50, "caption style and size");
// ---- add a shot at the playhead (project panel)
await page.evaluate(() => { const s = window.__tooner.getState(); s.select(null); s.setTime(1.5); });
await page.waitForTimeout(200);
await page.locator(".add-shot").click(); await page.waitForTimeout(200);
P = await proj();
ok(P.shots.length === 5 && P.shots.some((q) => Math.abs(q.t0 - 1.5) < 1e-6), "+ Shot at playhead splits the shot");
ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
await app.close();

// ---- Tooner Render (command line)
fs.writeFileSync(path.join(out, "story.txt"), SCRIPT.replace("CAPTIONS: karaoke", "CAPTIONS: bold\nAUDIO: voice.wav"));
fs.copyFileSync(path.join(root, "tests", "fixtures", "voice.wav"), path.join(out, "voice.wav"));
const run = (args) => spawnSync(require("electron"), ["--no-sandbox", root, ...args], { cwd: out, timeout: 240000, encoding: "utf8" });
let r = run(["--script", "story.txt", "--out", "render/story.mp4", "--scale", "0.4", "--save", "render/story.tooner"]);
const mp4 = path.join(out, "render", "story.mp4");
ok(r.status === 0 && fs.existsSync(mp4) && fs.statSync(mp4).size > 100000, "Tooner Render: script + audio → MP4 (exit " + r.status + ")");
const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", mp4], { encoding: "utf8" });
ok(/video/.test(probe.stdout) && /audio/.test(probe.stdout), "the video has the voice");
ok(fs.existsSync(path.join(out, "render", "story.tooner")), "--save writes the built scene");
r = run(["--render", "render/story.tooner", "--still", "6", "--out", "render/still.png"]);
ok(r.status === 0 && fs.existsSync(path.join(out, "render", "still.png")), "--still renders one frame from a project");
r = run(["--script", "missing.txt", "--out", "x.mp4"]);
ok(r.status !== 0, "a missing script is an error (exit " + r.status + ")");
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
