// Phase 2 end-to-end: vector tools, strokes, booleans and character styles in
// the real Electron app (npm run e2e:vector, under xvfb).
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "phase2");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL: " + m); } else console.log("ok   " + m); };

const app = await pw._electron.launch({ executablePath: require("electron"), args: ["--no-sandbox", root], cwd: root, env: { ...process.env, TOONER_TEST_DIR: out } });
const page = await app.firstWindow();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.setViewportSize({ width: 1600, height: 960 });
await page.waitForSelector(".viewport canvas");
await page.waitForTimeout(400);

// comp -> screen coordinates of the viewport
async function mapper() {
  const b = await page.locator(".viewport canvas").boundingBox();
  const fit = Math.min((b.width - 40) / 1920, (b.height - 40) / 1080);
  const ox = b.x + (b.width - 1920 * fit) / 2, oy = b.y + (b.height - 1080 * fit) / 2;
  return (x, y) => [ox + x * fit, oy + y * fit];
}
const M = await mapper();
async function dragComp(x0, y0, x1, y1, steps = 8, mods = []) {
  for (const k of mods) await page.keyboard.down(k);
  await page.mouse.move(...M(x0, y0)); await page.mouse.down();
  await page.mouse.move(...M(x1, y1), { steps }); await page.mouse.up();
  for (const k of mods) await page.keyboard.up(k);
}
async function clickComp(x, y, mods = []) { for (const k of mods) await page.keyboard.down(k); await page.mouse.click(...M(x, y)); for (const k of mods) await page.keyboard.up(k); }
async function saveAndRead(name) {
  fs.rmSync(path.join(out, name + ".tooner"), { force: true });
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press("Escape");
  await page.locator(".inspector .prop", { hasText: "Name" }).locator("input").first().fill(name);
  await page.keyboard.press("Control+Shift+s");
  await page.waitForTimeout(300);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  return JSON.parse(fs.readFileSync(path.join(out, name + ".tooner"), "utf8"));
}
const shapes = (p) => p.layers.filter((l) => l.kind === "shape");

// fresh project
await page.locator("button", { hasText: /^New$/ }).click();
await page.waitForTimeout(150);

// shape tools
await page.keyboard.press("m"); await dragComp(300, 250, 600, 450);
await page.keyboard.press("l"); await dragComp(500, 350, 750, 600);
await page.keyboard.press("s"); await dragComp(1300, 300, 1400, 380);
await page.keyboard.press("y"); await dragComp(1550, 300, 1620, 360);
let P = await saveAndRead("shapes");
ok(shapes(P).length === 4, "rectangle, ellipse, star, polygon drawn: " + shapes(P).map((s) => s.name).join(", "));
const rect = shapes(P)[0];
ok(Math.abs(rect.x - 450) < 4 && Math.abs(rect.y - 350) < 4 && rect.paths[0].nodes.length === 4, "rectangle centred at drag centre with 4 corners");
ok(shapes(P)[2].paths[0].nodes.length === 10 && shapes(P)[3].paths[0].nodes.length === 6, "star 10 points, polygon 6 sides");

// pen: corner, smooth (drag), corner -> open path
await page.keyboard.press("p");
await clickComp(250, 800);
await dragComp(600, 650, 750, 650, 6);
await clickComp(950, 820);
await page.keyboard.press("Enter");
P = await saveAndRead("pen");
const penPath = shapes(P).find((s) => s.name.startsWith("Path"));
ok(penPath && penPath.paths[0].nodes.length === 3 && !penPath.paths[0].closed, "pen path with 3 nodes (open)");
ok(penPath && penPath.paths[0].nodes[1].smooth && Math.abs(penPath.paths[0].nodes[1].ox - 150) < 6, "middle pen node is smooth with dragged handle");

// select the pen path, then width tool: widen the middle of the stroke
await page.keyboard.press("v");
await clickComp(600, 655);
await page.keyboard.press("Shift+W");
const [mx, my] = M(600, 655);
await page.mouse.move(mx, my); await page.mouse.down(); await page.mouse.move(mx, my - 60, { steps: 6 }); await page.mouse.up();
await page.waitForTimeout(150);
await page.screenshot({ path: path.join(out, "01-width-tool.png") });
P = await saveAndRead("width");
const pp = shapes(P).find((s) => s.name.startsWith("Path"));
const st = pp.appearance.items.find((i) => i.kind === "stroke");
const wpt = st.widths.find((w) => w.u > 0.05 && w.u < 0.95);
ok(st.widths.length === 3 && wpt && wpt.l > 3 && Math.abs(wpt.u - 0.5) < 0.2 && st.widths.some((w) => w.u === 0 && w.l === 1), "width tool: swell in the middle, ends keep the weight: " + JSON.stringify(st.widths.map((w) => [+w.u.toFixed(2), +w.l.toFixed(2)])));

// appearance: profile, dashes, arrow, extra stroke
await page.keyboard.press("v");
await clickComp(600, 655);
await page.locator(".item-editor .prop", { hasText: "Profile" }).locator("select").selectOption("Taper Both");
await page.locator(".item-editor .prop", { hasText: "Arrows" }).locator("select").nth(1).selectOption("triangle");
await page.locator(".presets button", { hasText: "+ Stroke" }).click();
await page.locator(".item-editor .prop", { hasText: "Dashes" }).locator("input[type=checkbox]").first().check();
await page.locator(".item-editor .prop", { hasText: "Weight" }).locator("input.num").fill("3");
P = await saveAndRead("appearance");
const ap = shapes(P).find((s) => s.name.startsWith("Path")).appearance.items;
ok(ap.length === 2 && ap[0].widths.length === 3 && ap[0].end.type === "triangle" && ap[1].dash.length === 2 && ap[1].width === 3,
  "profile Taper Both + arrow on stroke 1, dashed 3pt stroke 2");

// direct select: drag a rectangle corner
await page.keyboard.press("v");
await clickComp(310, 260);
await page.keyboard.press("a");
await dragComp(300, 250, 220, 180);
P = await saveAndRead("direct");
const r2 = shapes(P).find((s) => s.name.startsWith("Rectangle"));
ok(Math.abs(r2.paths[0].nodes[0].x - (-230)) < 6 && Math.abs(r2.paths[0].nodes[0].y - (-170)) < 6, "direct select moved the corner to " + r2.paths[0].nodes[0].x.toFixed(0) + "," + r2.paths[0].nodes[0].y.toFixed(0));

// boolean: unite rectangle + ellipse
await page.keyboard.press("v");
await clickComp(380, 330);
await clickComp(650, 520, ["Shift"]);
await page.locator(".presets button", { hasText: "Unite" }).click();
P = await saveAndRead("boolean");
ok(shapes(P).length === 4 && shapes(P).some((s) => /unite/.test(s.name)), "unite merged 2 shapes into one: " + shapes(P).map((s) => s.name).join(", "));
await page.screenshot({ path: path.join(out, "02-shapes.png") });

// character styling
await page.locator(".toolbar select:not(.facesel):not(.lightsel)").selectOption("man");
await page.waitForTimeout(150);
await page.locator(".inspector .prop", { hasText: "Quick look" }).locator("select").selectOption("Ink taper");
await page.locator(".inspector .prop", { hasText: "Hands" }).locator("select").selectOption("2");
await page.locator(".inspector .prop", { hasText: "Feet" }).locator("select").selectOption("2");
await page.locator(".inspector .prop", { hasText: "Body style" }).locator("input.num").fill("1");
await page.fill(".library .search", "thumbs up");
await page.waitForTimeout(100);
await page.click(".library .item");
await page.waitForTimeout(200);
await page.screenshot({ path: path.join(out, "03-character.png") });
P = await saveAndRead("character");
const ch = P.layers.find((l) => l.kind === "character");
ok(ch.look.parts && ch.look.parts.arms[0].widths.length === 3 && ch.look.handStyle === 2 && ch.look.footStyle === 2 && ch.look.bodyStyle === 1, "character: ink taper strokes, gloves, sneakers, bean body");

// undo restores the previous look
await page.keyboard.press("Control+z");
ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
await app.close();
console.log(`\nphase 2 e2e: ${checks} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
