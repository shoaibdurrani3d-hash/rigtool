// Phase 3.5 end-to-end: zoom redraw, stopwatch keyframing, camera reset, facing,
// marquee selection, rig vector editing, hand shape sets, multi-view rigs.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase35");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL: " + m); } else console.log("ok   " + m); };

const app = await pw._electron.launch({ executablePath: require("electron"), args: ["--no-sandbox", root], cwd: root, env: { ...process.env, TOONER_TEST_DIR: out } });
const page = await app.firstWindow();
const errors = [], dialogs = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("dialog", (d) => { if (d.type() === "confirm") return d.accept(); dialogs.push(d.message()); d.dismiss(); });
await page.setViewportSize({ width: 1600, height: 960 });
await page.waitForSelector(".viewport canvas");
await page.waitForTimeout(400);

async function mapper() {
  const b = await page.locator(".viewport canvas").boundingBox();
  const fit = Math.min((b.width - 40) / 1920, (b.height - 40) / 1080);
  const ox = b.x + (b.width - 1920 * fit) / 2, oy = b.y + (b.height - 1080 * fit) / 2;
  return (x, y) => [ox + x * fit, oy + y * fit];
}
async function save(name) {
  const f = path.join(out, "Untitled.tooner");
  fs.rmSync(f, { force: true });
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press("Control+Shift+s");
  await page.waitForTimeout(300);
  fs.renameSync(f, path.join(out, name + ".tooner"));
  return JSON.parse(fs.readFileSync(path.join(out, name + ".tooner"), "utf8"));
}
const ruler = async () => page.locator(".tl-ruler").boundingBox();
async function scrub(t) { const r = await ruler(); await page.mouse.click(r.x + 190 + t * 90, r.y + 10); await page.waitForTimeout(80); }
const canvasShot = async () => (await page.locator(".viewport canvas").screenshot()).toString("base64");
const prop = (label) => page.locator(".inspector .prop", { hasText: label });

await page.locator("button", { hasText: /^New$/ }).click();
await page.waitForTimeout(150);

// 1. wheel zoom redraws immediately (no click needed)
await page.locator(".toolbar select:not(.facesel):not(.lightsel)").selectOption("man");
await page.waitForTimeout(150);
const before = await canvasShot();
const M0 = await mapper();
await page.mouse.move(...M0(960, 600));
await page.mouse.wheel(0, -300);
await page.waitForTimeout(200);
const after = await canvasShot();
ok(before !== after, "wheel zoom redraws immediately");
await page.locator(".viewport canvas").dblclick({ position: { x: 5, y: 5 } });   // reset view
await page.waitForTimeout(100);

// 2. stopwatch keyframing + facing
let M = await mapper();
await page.mouse.click(...M(960, 600));          // select the man (zoom reset)
await page.locator(".tl-track", { hasText: "Man" }).first().click({ position: { x: 60, y: 10 } });
await scrub(2);
await page.locator(".inspector .presets button", { hasText: /^Left$/ }).click();
let P = await save("facing-static");
let man = P.layers.find((l) => l.kind === "character");
ok(man.yaw.length === 1 && man.yaw[0].v === 180, "facing change with stopwatch off = static value (no surprise animation): " + JSON.stringify(man.yaw));
await page.fill(".library .search", "victory");
await page.locator(".tabs button", { hasText: "Poses" }).click();
await page.fill(".library .search", "victory");
await page.waitForTimeout(100);
await page.locator(".library .item").first().click();
await page.waitForTimeout(100);
await page.locator(".inspector .presets button", { hasText: /^Away$/ }).click();
await scrub(0.5);
await page.screenshot({ path: path.join(out, "01-front-pose-away.png") });
P = await save("away");
man = P.layers.find((l) => l.kind === "character");
ok(man.yaw[0].v === 270 && man.clips.length === 1, "facing works with a pose applied (Away = " + man.yaw[0].v + ")");
// stopwatch on X, keys at 0 and 2s
await scrub(0);
await prop("X").locator("button.watch").click();
await scrub(2);
await prop("X").locator("input.num").fill("1300");
await page.waitForTimeout(100);
ok(await page.locator(".kf.layer").count() === 2, "two keyframe diamonds shown on the character's track");
await page.locator(".kf.layer").nth(1).click();
await page.waitForTimeout(100);
ok(await page.locator(".keypanel").count() === 1, "clicking a diamond selects the keyframe (keyframe panel)");
await page.locator(".keypanel .ease-row button", { hasText: "Bounce" }).click();
P = await save("keys");
man = P.layers.find((l) => l.kind === "character");
ok(man.anim.x === true && man.x.length === 2 && man.x.find((k) => k.t === 0)?.ease === "smooth" && man.x.find((k) => Math.abs(k.t - 2) < 0.01) && man.x.some((k) => k.ease === "bouncy"), "stopwatch keys saved with edited ease: " + JSON.stringify(man.x));
await page.locator(".kf.layer").nth(1).click();
await page.keyboard.press("Delete");
await page.waitForTimeout(100);
ok(await page.locator(".kf.layer").count() === 1, "Delete removes the selected keyframe");

// 3. camera stopwatch + Reset Camera
await page.keyboard.press("Escape");
await page.locator(".viewport canvas").click({ position: { x: 5, y: 5 } });
await page.locator(".inspector .presets button", { hasText: "Orbit 360°" }).click();
ok(await page.locator(".tl-track.cam .kf").count() >= 2, "camera preset made keyframes");
await page.locator(".inspector .presets button", { hasText: "Reset Camera" }).click();
ok(await page.locator(".tl-track.cam .kf").count() === 0, "Reset Camera removes all camera animation");

// 4. marquee selection of path points
await page.keyboard.press("m");
M = await mapper();
await page.mouse.move(...M(200, 150)); await page.mouse.down(); await page.mouse.move(...M(400, 300), { steps: 6 }); await page.mouse.up();
await page.keyboard.press("a");
await page.mouse.move(...M(150, 120)); await page.mouse.down(); await page.mouse.move(...M(450, 230), { steps: 6 }); await page.mouse.up();   // box around the top 2 corners
await page.waitForTimeout(100);
await page.mouse.move(...M(200, 150)); await page.mouse.down(); await page.mouse.move(...M(200, 110), { steps: 5 }); await page.mouse.up();   // drag both up
P = await save("marquee");
const rect = P.layers.find((l) => l.kind === "shape").paths[0].nodes;
ok(Math.abs(rect[0].y - (-115)) < 6 && Math.abs(rect[1].y - (-115)) < 6 && Math.abs(rect[2].y - 75) < 6, "marquee selected the top 2 points and moved them together: " + rect.map((n) => Math.round(n.y)).join(","));
await page.keyboard.press("v");

// 5. user art: pivots marquee, part editing, line style
fs.copyFileSync(path.join(root, "tests", "fixtures", "user-character.svg"), path.join(out, "art"));
await page.locator("button", { hasText: /^New$/ }).click();
await page.waitForTimeout(150);
await page.locator("button", { hasText: "+ Rig my art" }).click();
await page.waitForSelector(".rig-part");
await page.waitForTimeout(200);
P = await save("rig0");
let R = P.layers.find((l) => l.kind === "rig");
const s = R.scale, gY = P.groundY;
const toComp = (j) => [960 + (j[0] - R.joints.hip[0]) * s, gY + (j[1] - 1204.35) * s];
await page.locator("button", { hasText: "Edit pivots" }).click();
await page.waitForTimeout(150);
M = await mapper();
// box around the right leg's knee + ankle (screen left leg)
const kR = toComp(R.joints.kneeR), aR = toComp(R.joints.ankleR);
await page.mouse.move(...M(kR[0] - 25, kR[1] - 15)); await page.mouse.down(); await page.mouse.move(...M(aR[0] + 15, aR[1] + 4), { steps: 6 }); await page.mouse.up();
await page.waitForTimeout(100);
await page.screenshot({ path: path.join(out, "02-pivot-marquee.png") });
await page.mouse.move(...M(...kR)); await page.mouse.down(); await page.mouse.move(...M(kR[0] - 30, kR[1]), { steps: 5 }); await page.mouse.up();
P = await save("rig-pivots");
const R2 = P.layers.find((l) => l.kind === "rig");
const moved = Object.keys(R.joints).filter((k) => Math.abs(R2.joints[k][0] - R.joints[k][0]) > 20);
ok(moved.includes("kneeR") && moved.includes("ankleR") && moved.length >= 2 && moved.length <= 4, "marquee-selected pivots moved together: " + moved.join(", "));
// pick a part and edit its stroke weight
await page.locator(".rig-part", { hasText: "left arm" }).locator(".nm").click();
await page.waitForTimeout(100);
ok(await page.locator(".part-editor").count() === 1, "selecting a part opens its appearance editor");
await page.locator(".part-editor .item-editor .prop", { hasText: "Weight" }).locator("input.num").fill("30");
await page.locator(".inspector .seg button", { hasText: "2×" }).click();         // selected part only
P = await save("rig-style");
R = P.layers.find((l) => l.kind === "rig");
const arm = R.parts.find((q) => q.name === "left arm").items[0].appearance.items.find((i) => i.kind === "stroke");
const leg = R.parts.find((q) => q.name === "left leg").items[0].appearance.items.find((i) => i.kind === "stroke");
ok(arm.width === 60 && leg.width === 20, `part stroke weight edited (arm ${arm.width}, other parts unchanged: leg ${leg.width})`);
// direct-select the part's points in edit mode
await page.locator(".part-editor button", { hasText: "Edit points" }).click();
await page.waitForTimeout(100);
await page.screenshot({ path: path.join(out, "03-part-points.png") });
await page.locator("button", { hasText: "Done editing pivots" }).click();
await page.keyboard.press("v");

// 6. hand shape set from SVG (on a premade character)
fs.copyFileSync(path.join(root, "tests", "fixtures", "hands.svg"), path.join(out, "art"));
await page.locator(".toolbar select:not(.facesel):not(.lightsel)").selectOption("man");
await page.waitForTimeout(150);
await prop("Hands").first().locator("select").selectOption("2");
await prop("Hand pose R").locator("select").selectOption({ label: "Rock On" });
await prop("Hand shapes").locator("button", { hasText: "+ SVG" }).click();
await page.waitForTimeout(400);
P = await save("hands");
const m2 = P.layers.find((l) => l.kind === "character");
ok(P.shapeSets?.length === 1 && P.shapeSets[0].shapes.length === 3 && m2.look.handSet === P.shapeSets[0].id && m2.look.handPose[0] === 7, "hand shape set imported from SVG and assigned; fixed hand pose saved");
await page.screenshot({ path: path.join(out, "04-hand-set.png") });

// 7. multi-view rig: generate ¾ + back, 3D turn
await page.locator(".tl-track", { hasText: "charactor" }).first().click({ position: { x: 60, y: 10 } }).catch(() => {});
const rigTrack = page.locator(".tl-track").filter({ hasText: /charactor|My Character/ }).first();
await rigTrack.click({ position: { x: 60, y: 10 } });
await page.waitForTimeout(100);
await page.locator(".inspector button", { hasText: "Auto depth" }).click();
await page.locator(".inspector button", { hasText: "Generate ¾ Front" }).click();
await page.locator(".inspector button", { hasText: "Generate Back" }).click();
await page.locator(".inspector button", { hasText: "3D turn" }).click();
P = await save("views");
R = P.layers.find((l) => l.kind === "rig");
ok((R.views || []).length === 2 && [R.art.angle ?? 0, ...R.views.map((v) => v.art.angle ?? 0)].sort((a, b) => a - b).join() === "0,45,180", "¾ and back views generated (" + [R.art.angle ?? 0, ...R.views.map((v) => v.art.angle ?? 0)].join(", ") + ")");
await page.locator(".view-chip button").filter({ hasText: "Front" }).first().click();
await page.locator(".tabs button", { hasText: "Animations" }).click();
await page.fill(".library .search", "idle");
await page.waitForTimeout(100);
await page.locator(".library .item").first().click();
let shot = 5;
for (const [label, yaw] of [["Camera", 90], ["¾ Right", 45], ["Away", 270]]) {
  await page.locator(".inspector .presets button", { hasText: new RegExp("^" + label + "$") }).click();
  await scrub(0.6);
  await page.screenshot({ path: path.join(out, `0${shot++}-view-${yaw}.png`) });
}
ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
await app.close();
console.log(`\nphase 3.5 e2e: ${checks} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
