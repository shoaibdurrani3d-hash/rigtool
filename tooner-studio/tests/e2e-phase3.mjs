// Phase 3 end-to-end: import Illustrator-style SVG art, auto rig, edit a pivot,
// drive it with library animations, 3D turn and export (under xvfb).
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
const out = path.join(root, "test-output", "phase3");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.copyFileSync(path.join(root, "tests", "fixtures", "character.svg"), path.join(out, "art"));

let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL: " + m); } else console.log("ok   " + m); };

const app = await pw._electron.launch({ executablePath: require("electron"), args: ["--no-sandbox", root], cwd: root, env: { ...process.env, TOONER_TEST_DIR: out } });
const page = await app.firstWindow();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
const dialogs = [];
page.on("dialog", (d) => { if (d.type() === "confirm") return d.accept(); dialogs.push(d.message()); d.dismiss(); });
await page.setViewportSize({ width: 1600, height: 960 });
await page.waitForSelector(".viewport canvas");
await page.waitForTimeout(400);

async function mapper() {
  const b = await page.locator(".viewport canvas").boundingBox();
  const fit = Math.min((b.width - 40) / 1920, (b.height - 40) / 1080);
  const ox = b.x + (b.width - 1920 * fit) / 2, oy = b.y + (b.height - 1080 * fit) / 2;
  return { M: (x, y) => [ox + x * fit, oy + y * fit], fit };
}
async function save(name) {
  fs.rmSync(path.join(out, name + ".tooner"), { force: true });
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press("Control+Shift+s");
  await page.waitForTimeout(300);
  fs.renameSync(path.join(out, "Untitled.tooner"), path.join(out, name + ".tooner"));
  return JSON.parse(fs.readFileSync(path.join(out, name + ".tooner"), "utf8"));
}
const rigOf = (p) => p.layers.filter((l) => l.kind === "rig").pop();

await page.locator("button", { hasText: /^New$/ }).click();
await page.waitForTimeout(150);

// import + auto rig
await page.locator("button", { hasText: "+ Rig my art" }).click();
await page.waitForSelector(".rig-part");
await page.waitForTimeout(300);
let P = await save("imported");
let R = rigOf(P);
ok(R && R.parts.length === 14, "SVG imported as a rig with 14 parts" + (R ? ": " + R.parts.map((p) => p.name).join(", ") : ""));
const bone = (n) => R.parts.find((p) => p.name === n)?.bone;
ok(bone("Upper_Arm_R") === "ARM_R_UPPER" && bone("Forearm_L") === "ARM_L_LOWER" && bone("Leg_R") === "LEG_R" && bone("Shoe_L") === "FOOT_L" && bone("Head") === "HEAD", "bones mapped from layer names");
ok(R.parts.find((p) => p.name === "Torso").items[0].appearance.items.some((i) => i.kind === "fill" && i.paint.type === "linear"), "gradient fill kept");
ok(await page.locator(".rig-part").count() === 14, "rig builder lists every part");
await page.screenshot({ path: path.join(out, "01-imported.png") });

// edit a pivot: drag the right elbow 40 art px outwards
await page.locator("button", { hasText: "Edit pivots" }).click();
await page.waitForTimeout(200);
await page.screenshot({ path: path.join(out, "02-pivots.png") });
const { M, fit } = await mapper();
const s = R.scale;
const toComp = (j) => [960 + (j[0] - R.joints.hip[0]) * s, P.groundY + (j[1] - 765.5) * s];
// ground line of the art = bottom of the shoes (748 + 16 + half stroke)
const e0 = R.joints.elbowR;
const [cx, cy] = toComp(e0);
await page.mouse.move(...M(cx, cy)); await page.mouse.down();
await page.mouse.move(...M(cx - 40 * s, cy), { steps: 6 }); await page.mouse.up();
await page.waitForTimeout(150);
await page.locator("button", { hasText: "Done editing pivots" }).click();
P = await save("pivot");
const e1 = rigOf(P).joints.elbowR;
ok(Math.abs(e1[0] - (e0[0] - 40)) < 6 && Math.abs(e1[1] - e0[1]) < 6, `elbow pivot dragged from ${e0.map(Math.round)} to ${e1.map(Math.round)}`);
await page.keyboard.press("Control+z");
void fit;

// drive it with the library
await page.locator(".viewport canvas").click({ position: { x: 5, y: 5 } });
await page.locator(".tl-track", { hasText: "art" }).first().click({ position: { x: 60, y: 10 } }).catch(() => {});
await page.fill(".library .search", "walk");
await page.waitForTimeout(100);
await page.locator(".library .item", { hasText: /^Walk$/ }).first().click();
await page.waitForTimeout(200);
const ruler = await page.locator(".tl-ruler").boundingBox();
await page.mouse.click(ruler.x + 190 + 0.4 * 90, ruler.y + 10);
await page.waitForTimeout(200);
await page.screenshot({ path: path.join(out, "03-walk.png") });
await page.mouse.click(ruler.x + 190 + 0.9 * 90, ruler.y + 10);
await page.waitForTimeout(150);
await page.screenshot({ path: path.join(out, "03b-walk.png") });
P = await save("walk");
R = rigOf(P);
ok(R.clips.length === 1 && R.clips[0].ref === "walk", "walk animation added to the custom rig");

// a pose + 3D turn
await page.fill(".library .search", "");
await page.locator(".tabs button", { hasText: "Poses" }).click();
await page.fill(".library .search", "victory");
await page.waitForTimeout(100);
await page.locator(".library .item").first().click();
await page.waitForTimeout(150);
const t2 = (await rigOf(await save("pose")).clips[1]).start;
await page.mouse.click(ruler.x + 190 + (t2 + 0.6) * 90, ruler.y + 10);
await page.waitForTimeout(150);
await page.screenshot({ path: path.join(out, "04-pose.png") });
await page.locator(".inspector button", { hasText: "3D turn" }).click();
await page.locator(".inspector .presets button", { hasText: "¾ Right" }).click();
await page.waitForTimeout(150);
await page.screenshot({ path: path.join(out, "05-3d-turn.png") });
P = await save("turn");
R = rigOf(P);
ok(R.depth === "3d" && R.clips.length === 2, "3D turn on, pose clip added (" + R.clips.map((c) => c.ref).join(", ") + ")");

// bend slider + rubber hose
await page.locator(".inspector .prop", { hasText: "Limb bend" }).locator("input.num").fill("1");
await page.locator(".inspector button", { hasText: "Flat 2D" }).click();
await page.mouse.click(ruler.x + 190 + 0.4 * 90, ruler.y + 10);
await page.waitForTimeout(150);
await page.screenshot({ path: path.join(out, "06-hose.png") });

// export a short MP4
await page.keyboard.press("Escape");
await page.locator(".inspector .prop", { hasText: "Duration" }).locator("input.num").fill("1");
await page.locator("button.primary", { hasText: "Export" }).click();
await page.selectOption(".modal select >> nth=0", "mp4");
await page.selectOption(".modal select >> nth=1", "half");
await page.locator(".modal button.primary", { hasText: "Export" }).click();
await page.waitForSelector(".modal .hint.ok", { timeout: 120000 });
const file = (await page.locator(".modal .hint.ok").textContent()).replace(/^Saved: /, "").replace(/Show$/, "").trim();
let info = "";
try { execFileSync(ffmpeg, ["-hide_banner", "-i", file], { stdio: "pipe" }); } catch (e) { info = e.stderr.toString(); }
ok(/Video: h264/.test(info), "rigged character exported to MP4");
await page.locator(".modal button", { hasText: "Close" }).click();
execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-ss", "0.5", "-i", file, "-frames:v", "1", path.join(out, "07-export-frame.png")]);

// layered PSD: one part per layer, named layers map to bones
const { writePsdBuffer } = require("ag-psd");
const layer = (name, left, top, w, h, rgb) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...rgb, 255], i * 4);
  return { name, left, top, imageData: { width: w, height: h, data } };
};
fs.writeFileSync(path.join(out, "art"), writePsdBuffer({ width: 300, height: 600, children: [
  layer("Leg L", 160, 330, 30, 240, [40, 60, 110]), layer("Leg R", 110, 330, 30, 240, [40, 60, 110]),
  layer("Body", 100, 150, 100, 190, [220, 80, 60]), layer("Arm R", 70, 160, 26, 170, [240, 200, 160]), layer("Arm L", 204, 160, 26, 170, [240, 200, 160]),
  { name: "Head group", children: [layer("Head", 105, 30, 90, 110, [240, 200, 160]), layer("Hair", 105, 25, 90, 40, [90, 60, 40])] }
] }));
await page.locator("button", { hasText: /^New$/ }).click();
await page.waitForTimeout(150);
await page.locator("button", { hasText: "+ Rig my art" }).click();
await page.waitForSelector(".rig-part");
await page.waitForTimeout(400);
P = await save("psd");
R = rigOf(P);
ok(R && R.parts.length === 6 && R.parts.every((p) => p.items[0].kind === "image") && R.parts.find((p) => p.name === "Head group").bone === "HEAD" && R.parts.find((p) => p.name === "Arm L").bone === "ARM_L",
  "PSD imported as image parts: " + (R ? R.parts.map((p) => p.name + "=" + p.bone).join(", ") : ""));
await page.locator(".library .item").first().click();
await page.mouse.click(ruler.x + 190 + 0.5 * 90, ruler.y + 10);
await page.waitForTimeout(200);
await page.screenshot({ path: path.join(out, "08-psd.png") });

// the user's own Illustrator export (stroked line limbs, viewer-side names)
fs.copyFileSync(path.join(root, "tests", "fixtures", "user-character.svg"), path.join(out, "art"));
await page.locator("button", { hasText: /^New$/ }).click();
await page.waitForTimeout(150);
await page.locator("button", { hasText: "+ Rig my art" }).click();
await page.waitForSelector(".rig-part");
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(out, "10-user-rest.png") });
await page.locator("button", { hasText: "Edit pivots" }).click();
await page.waitForTimeout(150);
await page.screenshot({ path: path.join(out, "11-user-pivots.png") });
await page.locator("button", { hasText: "Done editing pivots" }).click();
await page.locator(".tabs button", { hasText: "Animations" }).click();
for (const [q, name] of [["walk", /^Walk$/], ["wave", /^Wave/], ["jumping jack", /Jumping Jack/]]) {
  await page.fill(".library .search", q);
  await page.waitForTimeout(100);
  await page.locator(".library .item", { hasText: name }).first().click();
  await page.waitForTimeout(100);
}
P = await save("user");
R = rigOf(P);
const ub = (n) => R.parts.find((p) => p.name === n)?.bone;
ok(ub("right arm") === "ARM_L" && ub("left leg") === "LEG_R" && ub("face") === "HEAD" && Math.abs(R.joints.hip[1] - 836) < 4 && R.joints.ankleR[1] > 1150,
  "user art: viewer-side names flipped, legs rooted at the hips: " + R.parts.map((p) => p.name + "=" + p.bone).join(", "));
const uc = R.clips.map((c) => c.start);
let shot = 12;
for (const t of [0.3, 0.75, uc[1] + 0.5, uc[1] + 1.1, uc[2] + 0.4, uc[2] + 0.8]) {
  await page.mouse.click(ruler.x + 190 + t * 90, ruler.y + 10);
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(out, (shot++) + "-user-t" + t.toFixed(2) + ".png") });
}
await page.locator(".viewport canvas").click({ position: { x: 5, y: 5 } });

ok(dialogs.length === 1 && /Create Outlines/.test(dialogs[0]), "import warned about the text layer");
ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
await app.close();
console.log(`\nphase 3 e2e: ${checks} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
