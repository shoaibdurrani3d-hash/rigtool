// Phase 4.5 end-to-end: delete layers, solid scrubbing, sticky ruler, work area,
// left trim, key styles + values, part card stays put, joint lock, audio with
// export, objects attached to hands, 1440p export, camera shake keys, colour rows.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const ffmpeg = require("ffmpeg-static");
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase45");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
// a 3 s test tone as the "imported" audio
execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-ac", "1", "-ar", "44100", path.join(out, "audio.wav")]);
fs.renameSync(path.join(out, "audio.wav"), path.join(out, "audio"));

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

async function mapper() {
  const b = await page.locator(".viewport canvas").boundingBox();
  const fit = Math.min((b.width - 40) / 1920, (b.height - 40) / 1080);
  const ox = b.x + (b.width - 1920 * fit) / 2, oy = b.y + (b.height - 1080 * fit) / 2;
  return (x, y) => [ox + x * fit, oy + y * fit];
}
async function save(name) {
  for (const n of ["Untitled.tooner", "Welcome.tooner"]) fs.rmSync(path.join(out, n), { force: true });
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press("Control+Shift+s");
  await page.waitForTimeout(300);
  const f = ["Untitled.tooner", "Welcome.tooner"].map((n) => path.join(out, n)).find((x) => fs.existsSync(x));
  fs.renameSync(f, path.join(out, name + ".tooner"));
  return JSON.parse(fs.readFileSync(path.join(out, name + ".tooner"), "utf8"));
}
const pps = async () => Number(await page.locator(".tl-bar .zoom input").inputValue());
async function xAt(t) { const r = await page.locator(".tl-ruler").boundingBox(); const sl = await page.locator(".tl-area").evaluate((el) => el.scrollLeft); return r.x + 190 + t * (await pps()) - sl; }
async function scrub(t) { const r = await page.locator(".tl-ruler").boundingBox(); await page.mouse.click(await xAt(t), r.y + 10); await page.waitForTimeout(80); }
const tc = async () => (await page.locator(".tc").textContent()).split("/")[0].trim();
const joints = async () => page.evaluate(() => window.__toonerHits.find((h) => h.kind === "character").joints);
const fps = 30;

// demo scene has two characters: delete one with the track's trash button
const tracks0 = await page.locator(".tl-track:not(.sub):not(.cam)").count();
await page.locator(".tl-track", { hasText: "Woman" }).first().hover();
await page.locator(".tl-track", { hasText: "Woman" }).first().locator("button.del").click();
ok(await page.locator(".tl-track:not(.sub):not(.cam)").count() === tracks0 - 1, "🗑 on the track removes the character");

// scrubbing keeps going when the mouse leaves the timeline
const r = await page.locator(".tl-ruler").boundingBox();
await page.mouse.move(await xAt(0.5), r.y + 10); await page.mouse.down();
await page.mouse.move(await xAt(1.0), r.y - 300, { steps: 6 });        // far above, over the viewport
await page.mouse.move(await xAt(2.0), r.y - 320, { steps: 6 });
await page.mouse.up();
ok((await tc()) === "f 60", "scrubbing follows the mouse outside the timeline (at " + (await tc()) + ")");

// left trim of a clip
await page.locator(".tl-track", { hasText: "Man" }).first().click({ position: { x: 100, y: 8 } });
let P = await save("start");
const walk = P.layers.find((l) => l.kind === "character").clips[0];
const clipEl = page.locator(".clip").first();
const cb = await clipEl.boundingBox();
await page.mouse.move(cb.x + 2, cb.y + 10); await page.mouse.down(); await page.mouse.move(cb.x + 2 + 0.5 * (await pps()), cb.y + 10, { steps: 5 }); await page.mouse.up();
P = await save("trim");
const c2 = P.layers.find((l) => l.kind === "character").clips[0];
ok(Math.abs(c2.start - (walk.start + 0.5)) < 0.05 && Math.abs(c2.offset - 0.5) < 0.05 && Math.abs(c2.start + c2.dur - (walk.start + walk.dur)) < 0.05, "left-edge trim: later in-point, same end (" + JSON.stringify({ start: c2.start, dur: c2.dur, offset: c2.offset }) + ")");
await page.keyboard.press("Control+z");

// work area with B / N
await scrub(1); await page.keyboard.press("b");
await scrub(3); await page.keyboard.press("n");
P = await save("wa");
ok(P.workArea && Math.abs(P.workArea.in - 1) < 0.05 && Math.abs(P.workArea.out - 3) < 0.05, "B / N set the work area " + JSON.stringify(P.workArea));
ok(await page.locator(".wa-bar").count() === 1, "work area bar shown under the ruler");

// part card stays put while a value changes; joint lock
await scrub(0.5);
let M = await mapper();
let J = await joints();
await page.mouse.click(...M(J.hip.x, J.hip.y - 30));
J = await joints();
await page.mouse.click(...M((J.kneeR.x + J.ankleR.x) / 2, (J.kneeR.y + J.ankleR.y) / 2));
await page.waitForTimeout(150);
const cardA = await page.locator(".partcard").boundingBox();
await page.locator(".partcard .prop", { hasText: "Rotation" }).locator("input.num").fill("60");
await page.waitForTimeout(150);
const cardB = await page.locator(".partcard").boundingBox();
ok(cardA && cardB && Math.abs(cardA.x - cardB.x) < 1 && Math.abs(cardA.y - cardB.y) < 1, "the part card stays in place while the part moves");
await page.locator(".partcard button", { hasText: "Lock joint" }).click();
P = await save("lock");
ok(P.layers.find((l) => l.kind === "character").locks?.includes("l1"), "knee joint locked");
await page.keyboard.press("Escape");

// keyframe styles: set a part key, change its ease to bouncy, type an exact value
await page.locator(".tl-track", { hasText: "Man" }).first().locator("button.twirl").click();
const shinRow = page.locator(".tl-track.sub", { hasText: "Shin R" });
await shinRow.locator("button.key").click();       // ◆ = key at playhead
await page.waitForTimeout(80);
await shinRow.locator(".kf").first().click();
await page.locator(".keypanel .ease-row button", { hasText: "Bounce" }).click();
await page.locator(".keypanel .prop", { hasText: "Shin R" }).locator("input.num").fill("45");
await page.waitForTimeout(80);
ok(await shinRow.locator(".kf.e-bouncy").count() === 1, "key shape shows its style (bounce)");
P = await save("ease");
const l1 = P.layers.find((l) => l.kind === "character").tracks.l1;
ok(l1.some((k) => k.ease === "bouncy" && k.v === 45), "key style + exact value saved: " + JSON.stringify(l1));
await page.screenshot({ path: path.join(out, "01-key-styles.png") });

// sticky ruler: scroll the timeline down, the ruler stays at the top
await page.locator(".tl-area").evaluate((el) => { el.scrollTop = 200; });
await page.waitForTimeout(80);
const area = await page.locator(".tl-area").boundingBox(), rb = await page.locator(".tl-ruler").boundingBox();
ok(Math.abs(rb.y - area.y) < 3, "ruler stays visible when the tracks scroll");
await page.locator(".tl-area").evaluate((el) => { el.scrollTop = 0; });

// audio import + export with sound
await page.keyboard.press("Escape");
await scrub(0);
await page.locator("button", { hasText: "+ Audio" }).click();
await page.waitForSelector(".clip.audio", { timeout: 5000 });
ok(await page.locator(".clip.audio .wave polygon").count() === 1, "audio track with waveform");
await page.locator(".viewport canvas").click({ position: { x: 5, y: 5 } });
await page.keyboard.press("Escape");
await page.locator("button.primary", { hasText: "Export" }).click();
await page.selectOption(".modal select >> nth=0", "mp4");
ok(await page.locator(".modal select >> nth=1").locator("option", { hasText: "1440p" }).count() === 1, "1440p export option");
await page.selectOption(".modal select >> nth=1", "half");
await page.selectOption(".modal select >> nth=2", "wa");
await page.locator(".modal button.primary", { hasText: "Export" }).click();
await page.waitForSelector(".modal .hint.ok", { timeout: 120000 });
const file = (await page.locator(".modal .hint.ok").textContent()).replace(/^Saved: /, "").replace(/Show$/, "").trim();
let info = "";
try { execFileSync(ffmpeg, ["-hide_banner", "-i", file], { stdio: "pipe" }); } catch (e) { info = e.stderr.toString(); }
ok(/Audio: aac/.test(info) && /Video: h264/.test(info), "MP4 export includes the audio track");
const dm = /Duration: (\d+):(\d+):([\d.]+)/.exec(info);
ok(dm && Math.abs(Number(dm[3]) - 2) < 0.25, "work-area export is 2 s long (" + (dm ? dm[0] : "?") + ")");
await page.locator(".modal button", { hasText: "Close" }).click();

// object attached to the right hand
fs.copyFileSync(path.join(root, "tests", "fixtures", "hands.svg"), path.join(out, "art"));
await page.locator("button", { hasText: "+ Object" }).click();
await page.waitForTimeout(500);
await page.locator(".library .item.asset.user").first().click();          // (8: objects land in the library; click to place)
await page.locator(".library .tabs button", { hasText: "Animations" }).click();
await page.waitForTimeout(300);
await page.locator(".inspector label", { hasText: "Keep it in place" }).locator("input").uncheck();     // snap onto the bone
const propRow = (lbl) => page.locator(".inspector .prop").filter({ has: page.locator("span.lbl", { hasText: new RegExp("^" + lbl + "$") }) }).locator("select");
await propRow("Follow").selectOption({ index: 1 });
await propRow("Bone").selectOption("handR");
await scrub(1.2);
await page.screenshot({ path: path.join(out, "02-object-in-hand.png") });
P = await save("prop");
const prop = P.layers.find((l) => l.kind === "prop");
ok(prop && prop.attach?.joint === "handR" && prop.items.length > 0, "SVG object imported and attached to the right hand");

// camera: impact shake keys + reset
await page.locator(".viewport canvas").click({ position: { x: 5, y: 5 } });
await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
await page.locator(".inspector .presets button", { hasText: "Impact Shake" }).click();
P = await save("shake");
ok(P.camera.keys.shake?.length === 3, "camera shake is keyframed (impact preset)");

// head colour keys show as a timeline row
await page.locator(".tl-track", { hasText: "Man" }).first().click({ position: { x: 100, y: 8 } });
await scrub(0.5);
await page.locator(".inspector .prop", { hasText: "Colour anim" }).first().locator("button.watch").click();
await scrub(1.5);
await page.locator(".inspector .prop", { hasText: "Colour anim" }).first().locator("button.key").click();
await page.waitForTimeout(100);
ok(await page.locator(".tl-track.sub", { hasText: "Head colour" }).locator(".kf").count() === 2, "head colour keys appear as a timeline row");

ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
await app.close();
console.log(`\nphase 4.5 e2e: ${checks} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
