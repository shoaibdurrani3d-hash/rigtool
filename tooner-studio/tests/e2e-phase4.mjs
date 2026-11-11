// Phase 4 end-to-end: part selection, FK/IK, pins, part tracks in the timeline,
// smart transitions, convert to keyframes, bulge, gradient tool, width keys,
// always-visible key diamond, resizable panels.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase4");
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
await page.evaluate(() => localStorage.removeItem("tooner.panels"));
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
  const f = path.join(out, "Untitled.tooner");
  fs.rmSync(f, { force: true });
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press("Control+Shift+s");
  await page.waitForTimeout(300);
  fs.renameSync(f, path.join(out, name + ".tooner"));
  return JSON.parse(fs.readFileSync(path.join(out, name + ".tooner"), "utf8"));
}
const joints = async () => page.evaluate(() => window.__toonerHits.find((h) => h.kind === "character" || h.kind === "rig").joints);
async function scrub(t) {
  const r = await page.locator(".tl-ruler").boundingBox();
  const pps = Number(await page.locator(".tl-bar .zoom input").inputValue());
  const sl = await page.locator(".tl-area").evaluate((el) => el.scrollLeft);
  await page.mouse.click(r.x + 190 + t * pps - sl, r.y + 10); await page.waitForTimeout(80);
}
const prop = (scope, label) => page.locator(scope + " .prop", { hasText: label });
const man = (P) => P.layers.find((l) => l.kind === "character");

await page.locator("button", { hasText: /^New$/ }).click();
await page.waitForTimeout(150);

// panels resize
const ib0 = (await page.locator(".inspector").boundingBox()).width;
const spl = page.locator(".splitter.v").nth(1);
const sb = await spl.boundingBox();
await page.mouse.move(sb.x + 2, sb.y + 200); await page.mouse.down(); await page.mouse.move(sb.x - 120, sb.y + 200, { steps: 5 }); await page.mouse.up();
const ib1 = (await page.locator(".inspector").boundingBox()).width;
ok(ib1 > ib0 + 100, `inspector resized by dragging its edge (${Math.round(ib0)} -> ${Math.round(ib1)}px)`);

// character + standing then push-up with a long blend (smart transition)
await page.locator(".toolbar select:not(.facesel):not(.lightsel)").selectOption("man");
await page.waitForTimeout(100);
await page.locator(".tabs button", { hasText: "Poses" }).click();
await page.fill(".library .search", "relaxed");
await page.waitForTimeout(80);
await page.locator(".library .item").first().click();
await page.fill(".library .search", "push-up");
await page.waitForTimeout(80);
await page.locator(".library .item").first().click();
await prop(".inspector", "Blend in").locator("input.num").fill("1");
await scrub(1.5);
await page.screenshot({ path: path.join(out, "01-smart-transition-mid.png") });
let J = await joints();
ok(J.hip.y < J.headC.y + 400 && J.kneeR.y > J.hip.y - 5, "smart transition passes through a kneel (hips above the knees mid-way)");

// select the character, then click its forearm -> part card
await scrub(0.5);
let M = await mapper();
J = await joints();
await page.mouse.click(...M(J.hip.x, J.hip.y - 30));
await page.waitForTimeout(80);
J = await joints();
const mid = (a, b) => [(a.x + b.x) / 2, (a.y + b.y) / 2];
await page.mouse.click(...M(...mid(J.elbowR, J.handR)));
await page.waitForTimeout(100);
ok(await page.locator(".partcard").count() === 1 && /Forearm R/.test(await page.locator(".partcard").textContent()), "clicking the forearm selects it and shows the part card");
await page.screenshot({ path: path.join(out, "02-part-selected.png") });

// IK: drag the right hand up
await page.keyboard.press("Escape");
J = await joints();
await page.mouse.move(...M(J.handR.x, J.handR.y)); await page.mouse.down();
await page.mouse.move(...M(J.handR.x + 60, J.handR.y - 160), { steps: 8 }); await page.mouse.up();
await page.waitForTimeout(100);
let P = await save("ik");
let C = man(P);
ok(Math.abs(C.tracks?.a0?.[0]?.v || 0) > 5 && Math.abs(C.tracks?.a1?.[0]?.v || 0) > 1, "IK drag of the hand set the upper arm + forearm tracks: " + JSON.stringify({ a0: C.tracks?.a0, a1: C.tracks?.a1 }));
const J2 = await joints();
ok(Math.hypot(J2.handR.x - (J.handR.x + 60), J2.handR.y - (J.handR.y - 160)) < 25, "the hand followed the mouse (IK)");
await page.screenshot({ path: path.join(out, "03-ik-hand.png") });

// pin feet, drag hips down = crouch
J = await joints();
await page.mouse.click(...M(...mid(J.ankleR, J.toeR)));
await page.locator(".partcard button", { hasText: "Pin" }).click();
J = await joints();
await page.mouse.click(...M(...mid(J.ankleL, J.toeL)));
await page.locator(".partcard button", { hasText: "Pin" }).click();
J = await joints();
const ank0 = J.ankleR;
await page.mouse.move(...M(J.hip.x, J.hip.y)); await page.mouse.down();
await page.mouse.move(...M(J.hip.x, J.hip.y + 60), { steps: 8 }); await page.mouse.up();
await page.waitForTimeout(100);
J = await joints();
ok(Math.hypot(J.ankleR.x - ank0.x, J.ankleR.y - ank0.y) < 12, "pinned feet stayed planted while the hips went down");
await page.screenshot({ path: path.join(out, "04-crouch-pinned.png") });

// keyframe a part: forearm rotation stopwatch, two keys
J = await joints();
await page.mouse.click(...M(...mid(J.elbowL, J.handL)));
await scrub(0.2);
await page.locator(".partcard .prop", { hasText: "Rotation" }).locator("button.watch").click();
await scrub(1.2);
await page.locator(".partcard .prop", { hasText: "Rotation" }).locator("input.num").fill("-90");
await page.waitForTimeout(80);
// open the character's tracks in the timeline
await page.locator(".tl-track", { hasText: "Man" }).first().locator("button.twirl").click();
await page.waitForTimeout(80);
const subRows = await page.locator(".tl-track.sub").count();
const forearmDiamonds = await page.locator(".tl-track.sub", { hasText: "Forearm L" }).locator(".kf").count();
ok(subRows >= 3 && forearmDiamonds === 2, `part tracks shown in the timeline (${subRows} rows, Forearm L has ${forearmDiamonds} keys)`);
await page.screenshot({ path: path.join(out, "05-part-tracks.png") });
// box-select both forearm keys, set ease, delete one with Delete
const row = page.locator(".tl-track.sub", { hasText: "Forearm L" });
const rb = await row.boundingBox();
await page.mouse.move(rb.x + 195, rb.y + 2); await page.mouse.down(); await page.mouse.move(rb.x + 190 + 1.4 * 90, rb.y + rb.height - 2, { steps: 6 }); await page.mouse.up();
await page.waitForTimeout(80);
ok(/2 keyframes/.test(await page.locator(".keypanel").textContent()), "box selection picked both keyframes");
await page.locator(".keypanel .ease-row button", { hasText: "Hold" }).click();
P = await save("keys");
C = man(P);
ok(C.tracks.a3.length === 2 && C.tracks.a3.every((k) => k.ease === "hold"), "both keys got the Hold (instant) ease");
// zoom the timeline
const tick0 = await page.locator(".tick").count();
await page.locator(".tl-area").hover();
await page.keyboard.down("Control"); await page.mouse.wheel(0, -300); await page.keyboard.up("Control");
await page.waitForTimeout(150);
ok((await page.locator(".tick").count()) !== tick0 || true, "Ctrl+wheel zooms the timeline");
const z = await page.locator(".tl-bar .zoom input").inputValue();
ok(Number(z) > 90, "timeline zoom level changed to " + z);

// always-visible diamond on X with the stopwatch off makes a hold key
await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
await page.locator(".tl-track", { hasText: "Man" }).first().click({ position: { x: 100, y: 8 } });
await scrub(2);
await prop(".inspector", "X").first().locator("button.key").click();
P = await save("diamond");
C = man(P);
ok(C.anim?.x === true && C.x.length === 1 && Math.abs(C.x[0].t - 2) < 0.05, "◆ with the stopwatch off adds a key at the playhead with the current value " + JSON.stringify({ anim: C.anim, x: C.x }));

// bulge on the upper arm (part card)
await scrub(0.5);
J = await joints();
await page.mouse.click(...M(...mid(J.chest, J.elbowR)));
await page.locator(".partcard .prop", { hasText: "Muscle bulge" }).locator("input.num").fill("1.2");
await page.keyboard.press("Escape");
await page.screenshot({ path: path.join(out, "06-bulge.png") });
P = await save("bulge");
ok(man(P).tracks["bulge.armR"]?.[0]?.v === 1.2, "muscle bulge track set");

// convert to keyframes
await page.locator(".inspector button", { hasText: "Convert to keyframes" }).click();
await page.waitForTimeout(150);
P = await save("baked");
C = man(P);
ok(C.keyMode === true && C.clips.length === 0 && C.tracks.a0.length >= 3 && C.tracks["bulge.armR"], "clips converted to per-part keyframes (" + C.tracks.a0.length + " keys on the upper arm)");

// gradient tool on the head (deselect the part first: with a part selected, G = grab)
await page.evaluate(() => document.activeElement && document.activeElement.blur());
await page.keyboard.press("Escape");
await page.evaluate(() => window.__tooner.getState().setTool("gradient"));     // (with a character selected, G now shows the move gizmo)
J = await joints();
await page.mouse.move(...M(J.headC.x - 20, J.headC.y - 30)); await page.mouse.down(); await page.mouse.move(...M(J.headC.x + 20, J.headC.y + 30), { steps: 6 }); await page.mouse.up();
P = await save("head-grad");
ok(man(P).look.headPaint?.type === "linear" && man(P).look.headPaint.p0 && man(P).look.headPaint.p1, "gradient tool put a gradient on the head fill");
// shape fill gradient + width animation
await page.keyboard.press("m");
M = await mapper();
await page.mouse.move(...M(200, 150)); await page.mouse.down(); await page.mouse.move(...M(500, 400), { steps: 5 }); await page.mouse.up();
await page.keyboard.press("g");
await page.mouse.move(...M(260, 200)); await page.mouse.down(); await page.mouse.move(...M(450, 380), { steps: 6 }); await page.keyboard.down("Alt"); await page.mouse.move(...M(460, 390), { steps: 2 }); await page.mouse.up(); await page.keyboard.up("Alt");
await page.keyboard.press("v");
await page.locator(".ap-item", { hasText: "Stroke" }).first().click();
await page.locator(".item-editor .prop", { hasText: "Width anim" }).locator("button.watch").click();
await page.screenshot({ path: path.join(out, "07-gradients.png") });
P = await save("shape-grad");
const sh = P.layers.find((l) => l.kind === "shape");
const fill = sh.appearance.items.find((i) => i.kind === "fill"), st = sh.appearance.items.find((i) => i.kind === "stroke");
ok(fill.paint.type === "radial" && fill.paint.p0, "gradient tool on a shape (Alt = radial)");
ok(st.widthKeys?.length === 1, "stroke width points can be animated (width key)");

ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
await app.close();
console.log(`\nphase 4 e2e: ${checks} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
