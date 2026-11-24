// Phase 7 end-to-end: Face Kit (bezier parts, poses, lids, brows, marks, lip sync
// with timing, auto blink, path keyframes on the canvas, replace art), timeline
// (faces under their character, pose rows, stretched rows), onion skin, ×multiplier.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase7");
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
const shot = (n) => page.screenshot({ path: path.join(out, n + ".png") });
const tab = (n) => page.locator(".facetabs button", { hasText: new RegExp("^" + n + "$") }).click();
const row = (lbl) => page.locator(".inspector .prop").filter({ has: page.locator("span.lbl", { hasText: new RegExp("^" + lbl.replace(/[()?↔×°]/g, ".") + "$") }) });
const blur = () => page.evaluate(() => document.activeElement && document.activeElement.blur());
const numSet = async (lbl, v, nth = 0) => { const i = row(lbl).nth(nth).locator("input.num, input[type=number]").first(); await i.fill(String(v)); await i.press("Enter"); await page.waitForTimeout(60); };
const kitBox = async () => { const h = await page.evaluate(() => window.__toonerHits.filter((q) => q.kind === "shape").pop()); const n = h.shape[0].nodes; return { x: n[3].x, y: n[0].y, w: n[1].x - n[3].x, h: n[2].y - n[0].y }; };
async function toScreen() {
  const b = await page.locator(".viewport canvas").boundingBox(), fit = Math.min((b.width - 40) / 1920, (b.height - 40) / 1080);
  const ox = b.x + (b.width - 1920 * fit) / 2, oy = b.y + (b.height - 1080 * fit) / 2;
  return { fit, ox, oy, at: (x, y) => [ox + x * fit, oy + y * fit] };
}
async function crop(name) {
  const S = await toScreen(), f = await kitBox(), pad = 20;
  await page.screenshot({ path: path.join(out, name + ".png"), clip: { x: S.ox + f.x * S.fit - pad, y: S.oy + f.y * S.fit - pad, width: f.w * S.fit + pad * 2, height: f.h * S.fit + pad * 2 } });
}
const kitOf = (P) => P.layers.find((l) => l.kind === "facekit");

// ---- premade kit: expressions, blocks
await page.locator("button", { hasText: /^New$/ }).click();
await page.waitForTimeout(150);
await blur();
await page.locator(".toolbar select.facesel").selectOption("kit");
await page.waitForTimeout(600);
let P = await save("kit"), K = kitOf(P);
ok(K && K.parts.some((p) => p.kind === "eye") && K.parts.some((p) => p.kind === "mouth") && K.parts.some((p) => p.kind === "nose"), "face kit added (" + (K && K.parts.map((p) => p.name).join(", ")) + ")");
await page.waitForSelector(".facetabs");
await tab("Poses");
// (7.7: expressions are icons; click one, then "Add at playhead")
const ALLX = await page.locator(".xicon").evaluateAll((els) => els.map((e) => e.dataset.name));
ok(ALLX.length >= 36, "expression icons: " + ALLX.length);
const EX = ["neutral", "angry", "bored", "sad"];
ok(EX.every((n) => ALLX.includes(n)), "whole-face expressions: " + EX.join(", "));
for (let i = 0; i < EX.length; i++) { await scrub(0.2 + i * 0.6); await page.locator(`.xicon[data-name="${EX[i]}"]`).click(); await page.locator(`.xicon[data-name="${EX[i]}"] .xover .add`).click(); }
for (let i = 0; i < EX.length; i++) { await scrub(0.2 + i * 0.6 + 0.4); await crop("expr-" + EX[i]); }
ok(await page.locator(".clip.expr").count() === EX.length, "each expression is a block on the timeline");
await page.locator(".clip.expr").last().click(); await blur();
await page.keyboard.press("Delete");
P = await save("kit-del"); K = kitOf(P);
ok(K.exprs.length === EX.length - 1 && !Object.values(K.poseKeys).flat().some((k) => k.src && !K.exprs.find((e) => e.id === k.src)), "Delete removes an expression block with its pose keys");
// mouth poses one by one (the phoneme sheet)
await page.locator(".inspector .hint").first().waitFor();
const mouthBtns = page.locator(".inspector h5", { hasText: /^Mouth$/ }).locator("xpath=following-sibling::div[1]").locator("button");
const MP = await mouthBtns.allTextContents();
ok(["AEI", "O", "U", "E", "L", "FV", "MBP", "CDK"].every((m) => MP.includes(m)), "mouth sheet poses: " + MP.join(" "));
for (let i = 0; i < MP.length; i++) { await scrub(5 + i * 0.4); await mouthBtns.nth(i).click(); }
for (let i = 0; i < MP.length; i++) { await scrub(5 + i * 0.4 + 0.3); await crop("mouth-" + String(i).padStart(2, "0") + "-" + MP[i]); }

// ---- eyes: lids close / rotate (upper and lower separately)
await scrub(0.1);
await tab("Eyes");
await numSet("Close", 0.6);
await numSet("Rotate°", 18, 0);
await numSet("Rotate°", -12, 1);
await page.waitForTimeout(100);
P = await save("kit-lids"); K = kitOf(P);
const eyes = K.parts.filter((p) => p.kind === "eye");
const tv = (k) => (K.tracks[k] || [])[0]?.v;
ok(Math.abs(tv("fk." + eyes[0].id + ".close") - 0.6) < 1e-6 && tv("fk." + eyes[0].id + ".lid.rot") === 18 && tv("fk." + eyes[0].id + ".lower.rot") === -12, "upper close, upper and lower lid rotation set");
ok(tv("fk." + eyes[1].id + ".lid.rot") === -18, "the other eye mirrors the rotation");
await crop("lids");
await numSet("Close", 0); await numSet("Rotate°", 0, 0); await numSet("Rotate°", 0, 1);

// ---- brows straight <-> curve
await tab("Brows");
await numSet("Straight ↔ curve", 0, 0);                      // both brows (linked by default)
await crop("brow-straight");
await numSet("Straight ↔ curve", 1.4, 0);
await numSet("Curve down ↔ up", 0.6, 0);
await crop("brow-curve-up");
P = await save("kit-brows"); K = kitOf(P);
const brow = K.parts.find((p) => p.kind === "brow");
ok(K.tracks["fk." + brow.id + ".smooth"]?.[0]?.v === 1.4 && K.tracks["fk." + brow.id + ".curve"]?.[0]?.v === 0.6, "brow smooth / curve values stored");
await numSet("Straight ↔ curve", 1, 0); await numSet("Curve down ↔ up", 0, 0);

// ---- slider multiplier
const mrow = row("Curve down ↔ up").first();
const range0 = await mrow.locator("input[type=range]").getAttribute("max");
await mrow.locator("button.mult").click(); await mrow.locator("button.mult").click();
const range1 = await mrow.locator("input[type=range]").getAttribute("max");
ok(Number(range1) === Number(range0) * 5, `×5 multiplier widens the slider (${range0} -> ${range1})`);
await mrow.locator("button.mult").click(); await mrow.locator("button.mult").click();

// ---- mouth marks
await tab("Mouth");
ok(await page.locator(".inspector h5", { hasText: "Left corner mark" }).count() === 1, "lip marks (left / right / bottom) in the Mouth tab");
await crop("marks");

// ---- lip sync from text with timing
await tab("Lip sync");
await scrub(9);
await page.locator(".inspector textarea").fill("Hello, my name is Tooner!");
await numSet("Speed ×", 1.2);
await page.locator(".liptable input").first().fill("6");
await page.locator("button", { hasText: "Make lip sync at playhead" }).click();
P = await save("kit-lips"); K = kitOf(P);
const mouth = K.parts.find((p) => p.kind === "mouth");
const lk = K.poseKeys[mouth.id].filter((k) => k.t >= 9 - 1e-3);
ok(lk.length > 10 && K.exprs.some((e) => e.name.startsWith("Lip sync")), `lip sync made ${lk.length} mouth keys as one block`);
ok(new Set(lk.map((k) => k.v)).size >= 5, "lip sync uses several sheet mouths: " + [...new Set(lk.map((k) => k.v))].join(" "));
for (let i = 0; i < 6; i++) { await scrub(9 + i * 0.15); await crop("talk-" + i); }

// ---- auto blink
await tab("Blink");
await page.locator(".inspector label", { hasText: "Auto blink" }).locator("input").check();
await numSet("Every (s)", 1.5);
await scrub(3);
await page.locator("button", { hasText: "Blink at playhead" }).click();
P = await save("kit-blink"); K = kitOf(P);
ok(K.blink.auto && K.blink.every === 1.5, "auto blink with timing");

// ---- path keyframes on the canvas
await scrub(0.1);
await tab("Layers");
await page.locator(".kitlayer", { hasText: "Eyeball" }).first().click();                // (7.6: a parked lid hides its points)
await page.locator("button", { hasText: "Edit points" }).click();
await page.waitForTimeout(200);
const pts = await page.evaluate(() => window.__toonerKitPts);
ok(pts && pts.filter((q) => q.kind === "a").length >= 3, "edit points shows the layer's anchors (" + (pts && pts.filter((q) => q.kind === "a").length) + ")");
await crop("edit-points");
const S = await toScreen();
const a = pts.filter((q) => q.kind === "a")[1];
const [sx, sy] = S.at(a.c[0], a.c[1]);
await page.mouse.move(sx, sy); await page.mouse.down(); await page.mouse.move(sx + 12, sy + 18, { steps: 5 }); await page.mouse.up();
await page.waitForTimeout(150);
P = await save("kit-path"); K = kitOf(P);
const lid = K.parts.find((p) => p.kind === "eye").layers.find((l) => l.role === "ball");
ok(lid.pathKeys?.length === 1 && lid.pathKeys[0].d.some((v) => Math.abs(v) > 1), "dragging a point makes a path keyframe at the playhead");
await crop("edit-points-moved");
await page.keyboard.press("Escape");

// ---- timeline: pose rows, stretched row with its curve
await page.locator(".tl-track:not(.sub) .twirl").last().click();
await page.waitForTimeout(100);
ok(await page.locator(".tl-track.sub .nm", { hasText: "· pose" }).count() >= 3 && await page.locator(".pose-name").count() > 5, "pose keys get their own rows with pose names");
ok(await page.locator(".tl-track.sub .nm", { hasText: "path" }).count() === 1, "path keyframes get a row");
// a keyed value row (7.6: blinks no longer write lid keys): key the brows' curve
await tab("Brows");
await page.locator(".inspector .prop", { has: page.locator("span.lbl", { hasText: /^Straight . curve$/ }) }).first().locator("button.watch").click();
await page.waitForTimeout(150);
const lidRow = page.locator(".tl-track.sub", { has: page.locator(".nm", { hasText: "Straight ↔ curve" }) }).first();
await lidRow.scrollIntoViewIfNeeded();
await page.locator(".tl-area").evaluate((el) => { el.scrollTop += 120; });
const g = await lidRow.locator(".row-grip").boundingBox();
await page.mouse.move(g.x + 20, g.y + 2); await page.mouse.down(); await page.mouse.move(g.x + 20, g.y + 80, { steps: 5 }); await page.mouse.up();
await page.locator(".tl-area").evaluate((el) => { el.scrollTop = el.scrollHeight; });
ok(await page.locator(".tl-curve").count() >= 1, "a stretched row draws its value curve");
await page.locator(".timeline").screenshot({ path: path.join(out, "timeline.png") });

// ---- onion skin
await scrub(5.6);
await page.locator(".tl-bar button", { hasText: "Onion" }).click();
await page.waitForTimeout(200);
await crop("onion");
await shot("onion-full");
ok(await page.evaluate(() => JSON.parse(localStorage.getItem("tooner.onion") || "{}").on === true), "onion skin on (remembered)");
await page.locator(".tl-bar button", { hasText: "Onion" }).click();

// ---- your own SVG (the eye sheet): replace art keeps the animation
fs.copyFileSync(path.join(root, "tests", "fixtures", "user-eyes.svg"), path.join(out, "art"));
const before = Object.values(K.poseKeys).flat().length;
await tab("Art");
await page.locator("button", { hasText: "Replace all art from SVG" }).click();
await page.waitForTimeout(500);
P = await save("kit-replaced"); K = kitOf(P);
ok(Object.values(K.poseKeys).flat().length === before && K.parts.filter((p) => p.kind === "eye").every((p) => p.poses.includes("angry")), "replacing the art keeps all pose keys");
await scrub(0.2 + 1 * 0.6 + 0.4); await crop("replaced");

// ---- faces under their character in the timeline
await page.locator("button", { hasText: /^New$/ }).click();
await page.waitForTimeout(150);
const csel = page.locator(".toolbar select:not(.facesel):not(.lightsel)").first();
await csel.selectOption("man"); await page.waitForTimeout(150);
await csel.selectOption("woman"); await page.waitForTimeout(150);
const names = async () => page.locator(".tl-track:not(.sub) .lname").allTextContents();
let N = await names();
const man = N.findIndex((n) => /man/i.test(n) && !/woman/i.test(n));
await page.locator(".tl-track:not(.sub) .lname").nth(man).click();
await blur();
await page.locator(".toolbar select.facesel").selectOption("kit");
await page.waitForTimeout(400);
const wom = (await names()).findIndex((n) => /woman/i.test(n) && !/face/i.test(n));
await page.locator(".tl-track:not(.sub) .lname").nth(wom).click();
await blur();
await page.locator(".toolbar select.facesel").selectOption("kit");
await page.waitForTimeout(400);
N = (await names()).map((n) => n.replace(/^\S+\s/, ""));
const iMan = N.findIndex((n) => /man/i.test(n) && !/woman|face/i.test(n)), iWom = N.findIndex((n) => /woman/i.test(n) && !/face/i.test(n));
ok(/face/i.test(N[iMan + 1]) && /face/i.test(N[iWom + 1]) && await page.locator(".tl-track.child").count() === 2, "each face sits right under its character: " + N.join(" / "));
await page.locator(".timeline").screenshot({ path: path.join(out, "timeline-order.png") });
await shot("on-characters");
// onion skin on a walking character (ghosts behind)
await page.locator(".tl-track:not(.sub) .lname").nth(iMan).click();
await page.fill(".library .search", "walk");
await page.waitForTimeout(100);
await page.locator(".library .item").first().click();
await page.waitForTimeout(100);
await page.locator(".tl-track:not(.sub) .lname").nth(iMan).click();
await scrub(0.6);
await page.locator(".tl-bar button", { hasText: "Onion" }).click();
await page.waitForTimeout(250);
{ const S2 = await toScreen(); await page.screenshot({ path: path.join(out, "onion-walk.png"), clip: { x: S2.ox, y: S2.oy, width: 1920 * S2.fit, height: 1080 * S2.fit } }); }
await page.locator(".tl-bar button", { hasText: "Onion" }).click();

ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
await app.close();
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
