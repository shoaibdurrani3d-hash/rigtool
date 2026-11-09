// Phase 6.5 end-to-end: face rig 2.0 (starter sets, expressions as control
// snapshots, sphere head turn, parts, SVG import with the naming scheme, lip sync).
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase65");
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




const shot = (n) => page.screenshot({ path: path.join(out, n + ".png") });
const tab = (n) => page.locator(".facetabs button", { hasText: new RegExp("^" + n + "$") }).click();
const row = (lbl) => page.locator(".inspector .prop").filter({ has: page.locator("span.lbl", { hasText: new RegExp("^" + lbl.replace(/[()?]/g, "\\$&") + "$") }) });
const blur = () => page.evaluate(() => document.activeElement && document.activeElement.blur());
const numSet = async (lbl, v) => { const i = row(lbl).locator("input.num, input[type=number]").first(); await i.fill(String(v)); await i.press("Enter"); await page.waitForTimeout(60); };
const faceBox = async () => { const h = await page.evaluate(() => window.__toonerHits.filter((q) => q.kind === "shape").pop()); const n = h.shape[0].nodes; return { x: n[3].x, y: n[0].y, w: n[1].x - n[3].x, h: n[2].y - n[0].y }; };
async function crop(name) {
  const b = await page.locator(".viewport canvas").boundingBox(), fit = Math.min((b.width - 40) / 1920, (b.height - 40) / 1080);
  const ox = b.x + (b.width - 1920 * fit) / 2, oy = b.y + (b.height - 1080 * fit) / 2, f = await faceBox();
  const pad = 30;
  await page.screenshot({ path: path.join(out, name + ".png"), clip: { x: ox + f.x * fit - pad, y: oy + f.y * fit - pad, width: f.w * fit + pad * 2, height: f.h * fit + pad * 2 } });
}
const EX = ["Neutral", "Happy", "Angry", "Surprised", "Laugh", "Sad", "Wink", "Shocked", "Sleepy", "In love", "Smirk", "Yell"];
for (const set of ["classic", "bigeyes", "boldink", "minimal"]) {
  await page.locator("button", { hasText: /^New$/ }).click();
  await page.waitForTimeout(150);
  await blur();
  await page.locator(".toolbar select.facesel").selectOption(set);
  await page.waitForTimeout(400);
  await tab("Expressions");
  for (let i = 0; i < EX.length; i++) {
    await scrub(0.2 + i * 0.5);
    await page.locator(".grid-btns button", { hasText: new RegExp("^" + EX[i] + "$") }).first().click();
  }
  for (let i = 0; i < EX.length; i++) { await scrub(0.2 + i * 0.5 + 0.35); await crop(set + "-" + String(i).padStart(2, "0") + "-" + EX[i].replace(/\s/g, "")); }
  // turns
  await tab("Head");
  for (const [k, v] of [["turn", -40], ["turn", 40], ["turn", 75]]) {
    await numSet("Turn°", v);
    await scrub(0.2 + 1 * 0.5 + 0.35);
    await crop(set + "-turn" + v);
  }
  await numSet("Turn°", 0);
  await numSet("Nod°", 20);
  await crop(set + "-nod20");
  await numSet("Nod°", 0);
}
// ---- checks on the classic set: blocks, create, save, parts, emotions, lip sync
await page.locator("button", { hasText: /^New$/ }).click();
await page.waitForTimeout(150);
await blur();
await page.locator(".toolbar select.facesel").selectOption("classic");
await page.waitForTimeout(400);
let P = await save("rig");
let R = P.layers.find((l) => l.kind === "facerig");
ok(R && R.parts.length >= 6 && R.sphere.on, "face rig added from a starter set (" + (R && R.parts.length) + " parts)");
await row("Name").locator("input").fill("Rig A"); await blur();
await tab("Expressions");
await scrub(0.5); await page.locator(".grid-btns button", { hasText: /^Happy$/ }).first().click();
await scrub(1.5); await page.locator(".grid-btns button", { hasText: /^Angry$/ }).first().click();
ok(await page.locator(".clip.expr").count() === 2, "expressions appear as blocks");
await page.locator(".clip.expr", { hasText: "Angry" }).click(); await blur();
await page.keyboard.press("Delete");
P = await save("rig-del"); R = P.layers.find((l) => l.kind === "facerig");
ok(R.exprs.length === 1 && !Object.values(R.tracks).some((list) => list.some((k) => k.src && !R.exprs.find((e) => e.id === k.src))), "Delete removes an expression block and its keys");
// Duik-style controllers over the viewport: drag the mouth dot down (open), the Angry ▽ right
ok(await page.locator(".faceoverlay .dbox").count() === 3 && await page.locator(".faceoverlay .dctl svg").count() >= 9, "controller board (3 joysticks + ▽ sliders) shows for the face");
await scrub(2.5);
const mbox = await page.locator(".faceoverlay .dctl.joy", { hasText: "Mouth" }).locator(".dbox").boundingBox();
await page.mouse.move(mbox.x + mbox.width / 2, mbox.y + mbox.height / 2); await page.mouse.down();
await page.mouse.move(mbox.x + mbox.width / 2, mbox.y + mbox.height * 0.85, { steps: 6 }); await page.mouse.up();
const ang = await page.locator(".faceoverlay .dctl", { hasText: "Angry" }).locator("svg rect").boundingBox();
await page.mouse.move(ang.x + 2, ang.y + ang.height / 2); await page.mouse.down();
await page.mouse.move(ang.x + ang.width * 0.8, ang.y + ang.height / 2, { steps: 6 }); await page.mouse.up();
await page.waitForTimeout(100);
P = await save("rig-ctl"); R = P.layers.find((l) => l.kind === "facerig");
const at = (k) => (R.tracks[k] || []).find((q) => Math.abs(q.t - 2.5) < 0.02)?.v;
ok(at("mouth.open") > 0.5 && at("pose.angry") > 0.6, `joystick and ▽ slider set keyframes (open ${at("mouth.open")}, angry ${at("pose.angry")})`);
await crop("check-controllers");
await shot("board");
await tab("Create");
await row("Save as").locator("input").fill("Gasp");
await row("Save as").locator("button").click();
P = await save("rig-saved"); R = P.layers.find((l) => l.kind === "facerig");
ok((P.faceExprs || []).some((e) => e.name === "Gasp" && e.v["mouth.open"] > 0.5), "the face at the playhead is saved as an expression");
// parts: hide the brows
await tab("Parts");
await page.locator(".facelist.parts > div", { hasText: "brow L" }).locator("input").uncheck();
P = await save("rig-parts"); R = P.layers.find((l) => l.kind === "facerig");
ok(R.parts.find((q) => q.role === "brow" && q.side === "L").visible === false, "parts can be hidden one by one");
await page.locator(".facelist.parts > div", { hasText: "mouth" }).click();
await numSet("Opacity", 0.5);
P = await save("rig-op"); R = P.layers.find((l) => l.kind === "facerig");
const mp = R.parts.find((q) => q.role === "mouth");
ok(R.tracks["part." + mp.id + ".op"]?.[0]?.v === 0.5, "part opacity (keyable property)");
await numSet("Opacity", 1);
await page.locator(".facelist.parts > div", { hasText: "brow L" }).locator("input").check();
// emotions + lip sync
await tab("Emotions");
await scrub(3.2);
await page.locator(".grid-btns button").first().click();
await tab("Lip sync");
await scrub(4);
await row("Text").locator("input").fill("Hello world");
await page.locator("button", { hasText: "Sync text at playhead" }).click();
P = await save("rig-talk"); R = P.layers.find((l) => l.kind === "facerig");
ok(R.extras.some((x) => x.kind === "mark") && R.exprs.some((e) => e.name === "Lip sync") && R.tracks["mouth.open"].length > 6, "emotion marks and lip sync on the rig");
await scrub(3.6); await crop("check-emotion");
await scrub(4.3); await crop("check-talk");

// ---- your own SVG face (the template)
fs.copyFileSync(path.join(root, "tests", "fixtures", "face-template.svg"), path.join(out, "art"));
await page.locator("button", { hasText: /^New$/ }).click();
await page.waitForTimeout(150);
await blur();
await page.locator(".toolbar select.facesel").selectOption("svg");
await page.waitForTimeout(500);
P = await save("svgface"); R = P.layers.find((l) => l.kind === "facerig");
ok(R && R.parts.some((q) => q.role === "eye" && q.side === "R" && q.mirrored) && R.parts.find((q) => q.role === "mouth").sub.some((q) => q.keys.smile), "SVG face imported with the naming scheme (mirrored eye, shape key)");
await crop("check-svgface");

// ---- on a walking character: turns with it
await page.locator("button", { hasText: /^New$/ }).click();
await page.waitForTimeout(150);
await page.locator(".toolbar select:not(.facesel)").first().selectOption("man");
await page.waitForTimeout(150);
await page.fill(".library .search", "walk");
await page.waitForTimeout(100);
await page.locator(".library .item").first().click();
await page.waitForTimeout(100);
await blur();
await page.locator(".toolbar select.facesel").selectOption("bigeyes");
await page.waitForTimeout(500);
P = await save("oncharacter"); R = P.layers.find((l) => l.kind === "facerig");
ok(R.attach && R.autoTurn, "face rig sits on the selected character and turns with it");
await scrub(0.7);
await shot("check-walk");

ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
await app.close();
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
