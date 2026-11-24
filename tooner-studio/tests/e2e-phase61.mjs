// Phase 6.1 end-to-end: removable expression blocks, marks that follow the turn,
// objects on any bone (keep place, 3D offsets, hand-offs), whole-drawing hand sets.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase61");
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
const row = (lbl) => page.locator(".inspector .prop").filter({ has: page.locator("span.lbl", { hasText: new RegExp("^" + lbl + "$") }) });
const blur = () => page.evaluate(() => document.activeElement && document.activeElement.blur());
const numSet = async (lbl, v) => { const i = row(lbl).locator("input.num, input[type=number]").first(); await i.fill(String(v)); await i.press("Enter"); await page.waitForTimeout(60); };

// ---- 1. expression blocks: apply two, delete one from the timeline, one from the list
await blur();
await page.locator(".toolbar select.facesel").selectOption("legacy");
await page.waitForTimeout(300);
await row("Name").locator("input").fill("Face A");
await blur();
await scrub(0.5);
await tab("Expressions");
await page.locator(".grid-btns button", { hasText: /^Happy$/ }).first().click();
await scrub(2);
await page.locator(".grid-btns button", { hasText: /^Angry$/ }).first().click();
await page.waitForTimeout(100);
let P = await save("two-exprs");
let F = P.layers.find((l) => l.kind === "face");
ok(F.exprs?.length === 2 && F.feat.mouth.length === 2, "two expressions applied as blocks");
ok(await page.locator(".clip.expr").count() === 2, "expression blocks on the timeline");
await page.locator(".clip.expr", { hasText: "Angry" }).click();
await blur();
await page.keyboard.press("Delete");
await page.waitForTimeout(100);
P = await save("deleted"); F = P.layers.find((l) => l.kind === "face");
ok(F.exprs.length === 1 && F.exprs[0].name === "Happy" && F.feat.mouth.length === 1 && !F.colorEvents.some((c) => c.kind === "rage"), "Delete removes the selected expression with its keys and colour");
await page.locator(".facelist > div", { hasText: "Happy" }).locator("button").click();
await page.waitForTimeout(100);
P = await save("cleared"); F = P.layers.find((l) => l.kind === "face");
ok(F.exprs.length === 0 && F.feat.mouth.length === 0 && F.colorEvents.length === 0, "× in the list removes an expression too");

// ---- 2. emotion marks ride the head turn
await scrub(1);
await tab("Emotions");
await page.locator(".grid-btns button").first().click();            // Anime preset (marks)
await tab("Turn");
const turnIn = row("Turn°").locator("input.num, input[type=number]").first();
await turnIn.fill("-50"); await turnIn.press("Enter");
await scrub(1.5);
await shot("01-marks-turned");
P = await save("turned"); F = P.layers.find((l) => l.kind === "face");
ok(F.extras.some((x) => x.kind === "mark") && F.tracks.turn.some((k) => k.v === -50), "marks added and face turned");
// hide the face for the object tests
await page.locator(".tl-track", { hasText: F.name }).first().locator("input[type=checkbox]").uncheck();

// ---- 3. object on a bone, kept in place, then offset in Z and handed off
await page.locator(".toolbar select:not(.facesel):not(.lightsel)").selectOption("man");
await page.waitForTimeout(150);
await page.locator(".tabs button", { hasText: "Poses" }).click();
await page.fill(".library .search", "salute");
await page.waitForTimeout(100);
await page.locator(".library .item").first().click();
fs.copyFileSync(path.join(root, "tests", "fixtures", "hands.svg"), path.join(out, "art"));
await page.locator("button", { hasText: "+ Object" }).click();
await page.waitForTimeout(500);
await page.locator(".library .item.asset.user").first().click();          // (8: objects land in the library; click to place)
await page.locator(".library .tabs button", { hasText: "Animations" }).click();
await page.waitForTimeout(300);
await scrub(0.6);
const before = await page.evaluate(() => { const h = window.__toonerHits.filter((q) => q.kind === "shape").pop(); const n = h.shape[0].nodes; return [(n[0].x + n[2].x) / 2, (n[0].y + n[2].y) / 2]; });
await row("Follow").locator("select").selectOption({ index: 1 });
await page.waitForTimeout(150);
await row("Bone").locator("select").selectOption("forearmL");
await page.waitForTimeout(150);
const after = await page.evaluate(() => { const h = window.__toonerHits.filter((q) => q.kind === "shape").pop(); const n = h.shape[0].nodes; return [(n[0].x + n[2].x) / 2, (n[0].y + n[2].y) / 2]; });
ok(Math.hypot(after[0] - before[0], after[1] - before[1]) < 1.5, `attaching keeps the object in place (moved ${Math.hypot(after[0] - before[0], after[1] - before[1]).toFixed(2)}px)`);
P = await save("attached");
let O = P.layers.find((l) => l.kind === "prop");
ok(O.attach?.joint === "forearmL" && O.attach.layer, "object follows the left forearm");
// snap it into the right hand, push it out in Z, turn it on Y
await page.locator(".inspector label", { hasText: "Keep it in place" }).locator("input").uncheck();
await row("Bone").locator("select").selectOption("handR");
await page.waitForTimeout(100);
await numSet("Offset Z", 60);
await numSet("Facing°", 40);
await numSet("Scale", 0.6);
P = await save("offsets");
O = P.layers.find((l) => l.kind === "prop");
ok(O.tracks.oz?.[0]?.v === 60 && O.tracks.ry?.[0]?.v === 40, "Z offset and Y rotation set on the bone");
await shot("02-object-hand-3d");
// orbit the camera: the object stays in the hand
await page.locator(".viewport canvas").click({ position: { x: 5, y: 5 } });
await page.keyboard.press("Escape");
const orb = row("Orbit°").locator("input.num, input[type=number]").first();
await orb.fill("55"); await orb.press("Enter");
await page.waitForTimeout(150);
await shot("03-object-orbit");
await orb.fill("0"); await orb.press("Enter");
// hand-off at 1.2s to the left hand
await page.locator(".tl-track", { hasText: "Object" }).first().click({ position: { x: 100, y: 8 } });
await scrub(1.2);
await row("From playhead").locator("select").selectOption(await row("From playhead").locator("option", { hasText: "Left hand" }).first().getAttribute("value"));
const h0 = await page.evaluate(() => { const h = window.__toonerHits.filter((q) => q.kind === "shape").pop(); const n = h.shape[0].nodes; return [(n[0].x + n[2].x) / 2, (n[0].y + n[2].y) / 2]; });
await row("From playhead").locator("button", { hasText: "Switch" }).click();
await page.waitForTimeout(150);
const h1 = await page.evaluate(() => { const h = window.__toonerHits.filter((q) => q.kind === "shape").pop(); const n = h.shape[0].nodes; return [(n[0].x + n[2].x) / 2, (n[0].y + n[2].y) / 2]; });
P = await save("handoff"); O = P.layers.find((l) => l.kind === "prop");
ok(O.parents?.length === 1 && O.parents[0].to.joint === "handL" && Math.hypot(h1[0] - h0[0], h1[1] - h0[1]) < 1.5, "hand-off to the left hand without a jump");

// ---- 4. a hand drawn as one picture stays whole; size control
fs.copyFileSync(path.join(root, "tests", "fixtures", "hand-single.svg"), path.join(out, "art"));
await page.locator(".tl-track", { hasText: "Man" }).first().click({ position: { x: 100, y: 8 } });
await page.waitForTimeout(100);
await page.locator(".inspector .prop", { hasText: "Hands" }).first().locator("select").selectOption("2");
await page.locator(".inspector .prop", { hasText: "Hand shapes" }).locator("button", { hasText: "+ SVG" }).click();
await page.waitForTimeout(400);
await numSet("Size", 0.6);
P = await save("handset");
const set = P.shapeSets?.[0];
ok(set && set.shapes.length === 1 && set.shapes[0].items.length === 5 && set.adj.scale === 0.6, "single-drawing hand imports as one whole shape, size adjustable");
await shot("04-hand-set");

ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
await app.close();
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
