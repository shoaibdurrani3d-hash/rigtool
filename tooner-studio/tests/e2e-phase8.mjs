// Phase 8 end-to-end: Objects library (particle effects, sprite sheets), effect settings,
// import to the library, drag into the scene, save to the library.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase8");
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL: " + m); } else console.log("ok   " + m); };
const app = await pw._electron.launch({ executablePath: require("electron"), args: ["--no-sandbox", root], cwd: root, env: { ...process.env, TOONER_TEST_DIR: out } });
const page = await app.firstWindow();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("dialog", (d) => d.accept("My sparks"));
await page.setViewportSize({ width: 1600, height: 960 });
await page.waitForSelector(".viewport canvas");
await page.evaluate(async () => { localStorage.clear(); await new Promise((r) => { const q = indexedDB.deleteDatabase("tooner-library"); q.onsuccess = q.onerror = q.onblocked = () => r(); }); });
await page.reload();
await page.waitForSelector(".viewport canvas");
await page.waitForTimeout(400);
async function save(name) {
  for (const n of ["Untitled.tooner", "Welcome.tooner"]) fs.rmSync(path.join(out, n), { force: true });
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press("Control+Shift+s"); await page.waitForTimeout(300);
  const f = ["Untitled.tooner", "Welcome.tooner"].map((n) => path.join(out, n)).find((x) => fs.existsSync(x));
  fs.renameSync(f, path.join(out, name + ".tooner"));
  return JSON.parse(fs.readFileSync(path.join(out, name + ".tooner"), "utf8"));
}
async function scrub(t) { const r = await page.locator(".tl-ruler").boundingBox(); const pps = Number(await page.locator(".tl-bar .zoom input").inputValue()); await page.mouse.click(r.x + 190 + t * pps, r.y + 10); await page.waitForTimeout(80); }
const row = (lbl) => page.locator(".inspector .prop").filter({ has: page.locator("span.lbl", { hasText: new RegExp("^" + lbl.replace(/[()?°+,=]/g, ".") + "$") }) });
const vp = () => page.locator(".viewport canvas").boundingBox();
const shot = async (n) => { const b = await vp(); await page.screenshot({ path: path.join(out, n + ".png"), clip: b }); };
// a transparent sprite sheet: 4 x 2 cells, a dot growing in each
function sheetPng() {
  const cw = 32, ch = 32, cols = 4, rows = 2, w = cw * cols, h = ch * rows, raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = Math.floor(y / ch) * cols + Math.floor(x / cw), r = 3 + i * 1.3, dx = (x % cw) - 16, dy = (y % ch) - 16, on = dx * dx + dy * dy < r * r, o = y * (w * 4 + 1) + 1 + x * 4; raw[o] = 80; raw[o + 1] = 170; raw[o + 2] = 255; raw[o + 3] = on ? 255 : 0; }
  const crc = (b) => { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

await page.locator("button", { hasText: /^New$/ }).click(); await page.waitForTimeout(150);
await page.locator(".library .tabs button", { hasText: "Objects" }).click();
await page.waitForTimeout(300);
const names = await page.locator(".library .item.asset .name").allTextContents();
ok(["Fire", "Smoke", "Sparks", "Explosion", "Blood", "Water splash", "Muzzle flash", "Dust puff"].every((n) => names.some((q) => q.includes(n))), "particle effects in the Objects library (" + names.length + ")");
// ---- fire: a looping effect
await page.locator(".library .item.asset", { hasText: "Fire" }).first().click();
await page.waitForTimeout(200);
let P = await save("fire"), L = P.layers.find((l) => l.kind === "prop");
ok(L && L.fx && L.fx.name === "Fire", "clicking an effect adds it to the scene");
await scrub(1.2); await shot("fire");
// settings: change the preset, a value, then save to the library
await row("Preset").locator("select").selectOption("Sparks");
const g = row("Gravity").locator("input.num"); await g.fill("400"); await g.press("Enter");
P = await save("sparks"); L = P.layers.find((l) => l.kind === "prop");
ok(L.fx.name === "Sparks" && L.fx.gravity === 400, "preset and values are editable");
await scrub(1.0); await shot("sparks");
await row("Name").locator("input").fill("My sparks");
await page.locator("button", { hasText: "Save to library" }).click();
await page.waitForTimeout(400);
ok(await page.locator(".library .item.asset.user", { hasText: "My sparks" }).count() === 1, "an edited effect is saved to the library as a preset");
// ---- explosion at the playhead: starts there, is gone later
await scrub(2);
await page.locator(".library .item.asset", { hasText: "Explosion" }).first().click();
P = await save("boom"); const B = P.layers.filter((l) => l.kind === "prop").pop();
ok(Math.abs(B.start - 2) < 0.05 && B.fx.burst > 0, "a burst starts at the playhead (f " + Math.round(B.start * 30) + ")");
await scrub(2.25); await shot("explosion");
// ---- a sprite sheet: recognised from its transparent gaps, plays its frames
fs.writeFileSync(path.join(out, "art"), sheetPng());
await page.locator("button", { hasText: "+ Image / sheet" }).click();
await page.waitForTimeout(700);
const tile = page.locator(".library .item.asset.user.sheet").first();
ok(await tile.count() === 1, "an imported sprite sheet is recognised (animated tile)");
// drag it into the scene
const b = await vp();
await tile.dragTo(page.locator(".viewport canvas"), { targetPosition: { x: b.width * 0.3, y: b.height * 0.4 } });
await page.waitForTimeout(300);
P = await save("sheet"); let S = P.layers.filter((l) => l.kind === "prop").pop();
if (!S.sheet) { await tile.click(); await page.waitForTimeout(200); P = await save("sheet"); S = P.layers.filter((l) => l.kind === "prop").pop(); ok(false, "drag into the scene (fell back to a click)"); }
else ok(S.tracks.x[0].v < P.width / 2, "dragging from the library drops it where you let go (x " + Math.round(S.tracks.x[0].v) + ")");
ok(S.sheet && S.sheet.cols === 4 && S.sheet.rows === 2 && S.w === 32, "the sheet's grid: 4 x 2, one cell shown");
const f = row("Speed (fps)").locator("input.num"); await f.fill("24"); await f.press("Enter");
await row("Blend").locator("select").selectOption("add");
P = await save("sheet2"); S = P.layers.filter((l) => l.kind === "prop").pop();
ok(S.sheet.fps === 24 && S.blend === "add", "sheet speed and blend mode");
// reload: the library is still there
await page.reload(); await page.waitForSelector(".viewport canvas"); await page.waitForTimeout(400);
await page.locator(".library .tabs button", { hasText: "Objects" }).click(); await page.waitForTimeout(400);
ok(await page.locator(".library .item.asset.user").count() === 2, "the library survives a restart (kept on this computer)");
ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
await app.close();
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
