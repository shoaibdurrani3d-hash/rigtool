// Phase 5 end-to-end: 3D posing (open legs, twist, length), gizmo rings + R modal,
// custom skeletons (template, IK drag, bone tool, elastic), flex + shape keys.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase5");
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

// ---- 3D posing on a premade character: sit, open the legs, view from 50°
await page.locator(".toolbar select:not(.facesel):not(.lightsel)").selectOption("man");
await page.locator(".tabs button", { hasText: "Poses" }).click();
await page.fill(".library .search", "cross-legged");
await page.waitForTimeout(100);
await page.locator(".library .item").first().click();
await scrub(0.5);
let M = await mapper(), J = (await hitOf("character")).joints;
await page.mouse.click(...M(J.hip.x, J.hip.y - 30));
J = (await hitOf("character")).joints;
await page.mouse.click(...M(...mid(J.hip, J.kneeR)));
await page.waitForTimeout(100);
ok(/Open \/ close/.test(await page.locator(".partcard").textContent()), "thigh card has the 3D Open / close control");
await page.locator(".partcard .prop", { hasText: "Open / close" }).locator("input.num").fill("40");
J = (await hitOf("character")).joints;
await page.mouse.click(...M(...mid(J.hip, J.kneeL)));
await page.locator(".partcard .prop", { hasText: "Open / close" }).locator("input.num").fill("40");
await page.locator(".partcard .prop", { hasText: "Length" }).locator("input.num").fill("1.3");
await page.screenshot({ path: path.join(out, "01-open-legs.png") });
let P = await save("open");
let C = P.layers.find((l) => l.kind === "character");
ok(C.tracks["out.legR"]?.[0]?.v === 40 && C.tracks["out.legL"]?.[0]?.v === 40 && C.tracks["len.legL_up"]?.[0]?.v === 1.3, "open/close and length tracks set");
// orbit the camera 50° to check it is really 3D
await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
await page.locator(".viewport canvas").click({ position: { x: 5, y: 5 } });
await page.keyboard.press("Escape");
await page.locator(".inspector .prop", { hasText: "Orbit" }).locator("input.num").fill("50");
await page.waitForTimeout(150);
J = (await hitOf("character")).joints;
ok(Math.abs(J.kneeR.x - J.kneeL.x) > 20, "from 50° the open knees are apart (" + Math.round(Math.abs(J.kneeR.x - J.kneeL.x)) + " px)");
await page.screenshot({ path: path.join(out, "02-open-legs-50deg.png") });
await page.locator(".inspector .prop", { hasText: "Orbit" }).locator("input.num").fill("0");

// ---- gizmo: rings on the selected upper arm, R modal rotates it
await page.locator(".tl-track", { hasText: "Man" }).first().click({ position: { x: 100, y: 8 } });
M = await mapper(); J = (await hitOf("character")).joints;
await page.mouse.click(...M(...mid(J.chest, J.elbowR)));
await page.waitForTimeout(150);
await page.screenshot({ path: path.join(out, "03-gizmo.png") });
P = await save("before-r"); const a0 = P.layers.find((l) => l.kind === "character").tracks?.a0?.[0]?.v || 0;
await page.mouse.move(...M(J.elbowR.x + 80, J.elbowR.y));
await page.keyboard.press("r");
await page.mouse.move(...M(J.chest.x, J.chest.y - 120), { steps: 10 });
await page.mouse.click(...M(J.chest.x, J.chest.y - 120));
P = await save("after-r"); const a1 = P.layers.find((l) => l.kind === "character").tracks?.a0?.[0]?.v || 0;
ok(Math.abs(a1 - a0) > 20, `R + mouse rotated the upper arm (${a0.toFixed(0)} -> ${a1.toFixed(0)})`);
// flex
await page.locator(".partcard .prop", { hasText: "Flex" }).locator("input.num").fill("1");
await page.locator(".partcard .prop", { hasText: "Thickness" }).locator("input.num").fill("2.5");
await page.screenshot({ path: path.join(out, "04-flex.png") });
P = await save("flex");
ok(P.layers.find((l) => l.kind === "character").tracks["flex.armR"]?.[0]?.v === 1, "flex track set on the arm");
await page.keyboard.press("Escape");

// ---- custom skeleton on imported art
fs.copyFileSync(path.join(root, "tests", "fixtures", "character.svg"), path.join(out, "art"));
await page.locator("button", { hasText: /^New$/ }).click();
await page.waitForTimeout(150);
await page.locator("button", { hasText: "+ Rig my art" }).click();
await page.waitForSelector(".rig-part");
await page.locator(".inspector .prop", { hasText: "Skeleton" }).locator("select").selectOption("Humanoid (free)");
await page.locator(".inspector .prop", { hasText: "Skeleton" }).locator("button", { hasText: "Create" }).click();
await page.waitForTimeout(150);
P = await save("skeleton");
let R = P.layers.find((l) => l.kind === "rig");
ok(R.skeleton?.bones.length >= 10 && R.parts.every((q) => R.skeleton.bones.some((b) => b.id === q.bone)), "custom skeleton created and parts bound (" + R.skeleton.bones.length + " bones)");
await page.screenshot({ path: path.join(out, "05-skeleton.png") });
// drag the IK tip of Arm R 2 (hand)
const arm2 = R.skeleton.bones.find((b) => b.name === "Arm R 2");
let H = await hitOf("rig");
const tip = H.joints["t:" + arm2.id], hd = H.joints["h:" + arm2.id];
M = await mapper();
const grab = [hd.x + (tip.x - hd.x) * 0.95, hd.y + (tip.y - hd.y) * 0.95];
await page.mouse.move(...M(...grab)); await page.mouse.down();
await page.mouse.move(...M(grab[0] + 80, grab[1] - 140), { steps: 10 }); await page.mouse.up();
await page.waitForTimeout(100);
H = await hitOf("rig");
const tip2 = H.joints["t:" + arm2.id];
ok(Math.hypot(tip2.x - (grab[0] + 80), tip2.y - (grab[1] - 140)) < 40, "IK chain: the arm tip followed the mouse");
ok(/IK/.test(await page.locator(".partcard").textContent()), "bone card shows the IK bone");
await page.screenshot({ path: path.join(out, "06-skeleton-ik.png") });
// elastic on the head bone
await page.locator(".partcard .prop", { hasText: "Amount" }).locator("input.num").fill("0.8");
// bone tool: draw a new bone in edit mode
await page.keyboard.press("Escape");
await page.locator("button", { hasText: "Draw bones" }).click();
await page.waitForTimeout(100);
M = await mapper();
await page.mouse.move(...M(1200, 300)); await page.mouse.down(); await page.mouse.move(...M(1300, 220), { steps: 6 }); await page.mouse.up();
P = await save("bonetool");
R = P.layers.find((l) => l.kind === "rig");
ok(R.skeleton.bones.length === 11 || R.skeleton.bones.some((b) => /^Bone /.test(b.name)), "bone tool drew a new bone (" + R.skeleton.bones.length + ")");
ok(R.skeleton.bones.some((b) => b.elastic === 0.8), "elastic set on a bone");
await page.locator("button", { hasText: "Done editing pivots" }).click();

// ---- shape key: copy the forearm, edit a point, morph to it
await page.locator(".rig-part", { hasText: "Lower_Arm_R" }).locator(".nm").click();
await page.locator(".inspector button", { hasText: "+ Copy as shape" }).click();
await page.locator(".inspector button", { hasText: "✎ Edit shape" }).click();
await page.waitForTimeout(150);
P = await save("shape0");
R = P.layers.find((l) => l.kind === "rig");
const part = R.parts.find((q) => q.name === "Lower_Arm_R");
const key = part.shapeKeys[0];
// drag the first point of the key with Direct Select
const n0 = key.items[0].paths[0].nodes[0];
const toComp = (pt) => [960 + (pt[0] - R.joints.hip[0]) * R.scale, P.groundY + (pt[1] - 765.5) * R.scale];
M = await mapper();
const c0 = toComp([n0.x, n0.y]);
await page.mouse.move(...M(...c0)); await page.mouse.down(); await page.mouse.move(...M(c0[0] - 40, c0[1]), { steps: 5 }); await page.mouse.up();
await page.locator(".shapekey button", { hasText: /^✓ Done$/ }).click();
await page.locator(".shapekey .prop input.num").first().fill("1");
P = await save("shape1");
R = P.layers.find((l) => l.kind === "rig");
const k2 = R.parts.find((q) => q.name === "Lower_Arm_R").shapeKeys[0];
ok(Math.abs(k2.items[0].paths[0].nodes[0].x - n0.x) > 10 && R.tracks["shape." + part.id + "." + k2.id]?.[0]?.v === 1, "shape key edited and its weight set");

ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
await app.close();
console.log(`\nphase 5 e2e: ${checks} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
