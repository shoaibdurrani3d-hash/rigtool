// Phase 6 end-to-end: face module (expressions, emotions + marks, turn, lip sync,
// colour events, clips, face on a character's head).
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase6");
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
async function scrub(t) { const r = await page.locator(".tl-ruler").boundingBox(); const pps = Number(await page.locator(".tl-bar .zoom input").inputValue()); await page.mouse.click(r.x + 190 + t * pps, r.y + 10); await page.waitForTimeout(80); }
const hitOf = async (kind) => page.evaluate((k) => window.__toonerHits.find((h) => h.kind === k), kind);
const mid = (a, b) => [(a.x + b.x) / 2, (a.y + b.y) / 2];


await page.locator("button", { hasText: /^New$/ }).click();
await page.waitForTimeout(150);
const shot = (n) => page.screenshot({ path: path.join(out, n + ".png") });
const tab = (n) => page.locator(".facetabs button", { hasText: new RegExp("^" + n + "$") }).click();
const faceOf = (P) => P.layers.find((l) => l.kind === "face");

// ---- a free face (Man pack)
await page.evaluate(() => document.activeElement && document.activeElement.blur());
await page.locator(".toolbar select.facesel").selectOption("legacy");
await page.waitForTimeout(200);
ok(await page.locator(".facetabs").count() === 1, "face panel opens");
let h = await hitOf("shape");
ok(!!h, "face is drawn and hittable");
await scrub(0.5);
await tab("Expressions");
await page.locator(".grid-btns button", { hasText: /^Happy$/ }).first().click();
await page.waitForTimeout(100);
let P = await save("expr");
let F = faceOf(P);
ok(F && F.feat.mouth.length === 1 && F.feat.mouth[0].t > 0.4, "expression keys the mouth at the playhead");
ok(F.colorEvents.length === 1 && F.colorEvents[0].kind === "blush", "linked colour event (blush)");
await scrub(1.2);
await shot("01-happy");

// ---- emotions: anime preset with sticker marks
await scrub(1.5);
await tab("Emotions");
await page.locator(".grid-btns button").first().click();
await page.waitForTimeout(100);
await scrub(1.9);
await shot("02-anime-emotion");
P = await save("emo"); F = faceOf(P);
ok(F.extras.some((e) => e.kind === "mark" && e.style === "sticker"), "emotion preset adds sticker marks");
ok(await page.locator(".tl .clip.emo, .clip.emo").count() > 0, "emotion bars on the timeline");
// comic marks in line style
await page.locator(".seg.wide button", { hasText: "Comic" }).click();
await page.locator(".prop .seg button", { hasText: /^line$/ }).click();
await page.locator(".grid-btns button").first().click();
await page.waitForTimeout(100);
await scrub(2.2);
await shot("03-comic-line");

// ---- turn
await tab("Turn");
await page.locator(".prop", { hasText: "Animate to" }).locator("select").selectOption({ index: 1 });
await page.locator(".prop", { hasText: "Animate to" }).locator("button").click();
await page.waitForTimeout(100);
await scrub(2.6);
await shot("04-turned");
P = await save("turn"); F = faceOf(P);
ok((F.tracks.turn || []).length >= 2 && F.trackAnim.turn, "turn is keyed");

// ---- lip sync from text
await scrub(3);
await tab("Lip sync");
await page.locator(".prop", { hasText: "Text" }).locator("input").fill("Hello world");
await page.locator("button", { hasText: "Sync text at playhead" }).click();
await page.waitForTimeout(100);
P = await save("lips"); F = faceOf(P);
ok(F.feat.mouth.filter((k) => k.v.startsWith("vis_")).length >= 5, "text lip sync writes mouth shapes");
await scrub(3.3);
await shot("05-talking");

// ---- colour event: rage
await tab("Colours");
await scrub(4.2);
await page.locator(".grid-btns button", { hasText: "Rage" }).click();
await page.waitForTimeout(100);
await scrub(4.6);
await shot("06-rage");
P = await save("col"); F = faceOf(P);
ok(F.colorEvents.some((e) => e.kind === "rage"), "rage colour event");

// ---- clips
await tab("Clips");
await page.locator("button", { hasText: /^Save clip/ }).click();
await page.waitForTimeout(100);
P = await save("clip");
ok((P.faceClips || []).length === 1 && P.faceClips[0].feat.mouth.length > 3, "face clip saved");

// ---- face on a premade character's head
await page.locator(".toolbar select:not(.facesel):not(.lightsel)").selectOption("man");
await page.waitForTimeout(150);
await page.evaluate(() => document.activeElement && document.activeElement.blur());
await page.locator(".toolbar select.facesel").selectOption("legacy");
await page.waitForTimeout(150);
await tab("Expressions");
await page.locator(".grid-btns button", { hasText: /^Angry$/ }).first().click();
await scrub(5);
await shot("07-on-character");
P = await save("host");
const faces = P.layers.filter((l) => l.kind === "face");
ok(faces.length === 2 && faces[1].attach && faces[1].char === "", "second face sits on the character's head (features only)");

ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
await app.close();
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
