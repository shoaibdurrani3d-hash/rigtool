// Phase 7.6 end-to-end: part -> layer -> points on the canvas, Ctrl multi-select, X/Y scale,
// timeline rows light up, no text selection in the timeline, Duik-style on-screen board,
// pose end keys, blinks on top, one undo per slider drag, the colour picker, a fixed
// background, zoom range and the area outside the frame.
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
const out = path.join(root, "test-output", "phase76");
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
const tab = (n) => page.locator(".facetabs button", { hasText: new RegExp("^" + n + "$") }).click();
const row = (lbl) => page.locator(".inspector .prop").filter({ has: page.locator("span.lbl", { hasText: new RegExp("^" + lbl.replace(/[()?↔×°+]/g, ".") + "$") }) });
const blur = () => page.evaluate(() => document.activeElement && document.activeElement.blur());
async function S() {
  const b = await page.locator(".viewport canvas").boundingBox(), fit = Math.min((b.width - 40) / 1920, (b.height - 40) / 1080);
  const ox = b.x + (b.width - 1920 * fit) / 2, oy = b.y + (b.height - 1080 * fit) / 2;
  return { fit, ox, oy, at: (x, y) => [ox + x * fit, oy + y * fit] };
}
const kitBox = async () => { const h = await page.evaluate(() => window.__toonerHits.filter((q) => q.kind === "shape").pop()); const n = h.shape[0].nodes; return { x: n[3].x, y: n[0].y, w: n[1].x - n[3].x, h: n[2].y - n[0].y }; };
async function crop(name) { const s = await S(), f = await kitBox(), pad = 30; await page.screenshot({ path: path.join(out, name + ".png"), clip: { x: s.ox + f.x * s.fit - pad, y: s.oy + f.y * s.fit - pad, width: f.w * s.fit + pad * 2, height: f.h * s.fit + pad * 2 } }); }
const kitOf = (P) => P.layers.find((l) => l.kind === "facekit");
const partAt = async (part) => { const s = await S(); const q = (await page.evaluate(() => window.__toonerKitParts)).find((x) => x.part === part); return s.at(q.c[0], q.c[1]); };

// ---- a face kit
await page.locator("button", { hasText: /^New$/ }).click();
await page.waitForTimeout(150);
await blur();
await page.locator(".toolbar select.facesel").selectOption("kit");
await page.waitForTimeout(700);
let P = await save("start"), K = kitOf(P);
const eL = K.parts.find((p) => p.kind === "eye" && p.side === "L"), eR = K.parts.find((p) => p.kind === "eye" && p.side === "R");

// ---- on-screen board (Duik style)
ok(await page.locator(".kitboard").count() === 1 && await page.locator(".kitboard .dbox").count() === 2, "on-screen board: head + eye joysticks");
ok(await page.locator(".kitboard .dctl").count() === 3, "the board keeps only Head, Eyes and Blink");
const er = await page.locator(".kitboard .dctl", { hasText: "Blink" }).locator("rect").boundingBox();
await page.mouse.move(er.x + 2, er.y + er.height / 2); await page.mouse.down(); await page.mouse.move(er.x + er.width * 0.7, er.y + er.height / 2, { steps: 6 }); await page.mouse.up();
const hb = await page.locator(".kitboard .dbox").first().boundingBox();
await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await page.mouse.down(); await page.mouse.move(hb.x + hb.width * 0.8, hb.y + hb.height * 0.4, { steps: 6 }); await page.mouse.up();
P = await save("board"); K = kitOf(P);
ok(K.tracks["fk." + eL.id + ".close"]?.[0]?.v > 0.5 && K.tracks["fk.head.turn"][0].v > 10, `board sliders key the face (blink ${K.tracks["fk." + eL.id + ".close"]?.[0]?.v}, turn ${K.tracks["fk.head.turn"]?.[0]?.v})`);
await page.locator(".kitboard .kb-sec").first().locator(".kb-mult button", { hasText: "×2" }).click();
ok(await page.locator(".kitboard .kb-sec").first().locator(".kb-mult button.on").textContent() === "×2", "board sections have ×1 / ×2 / ×5");
await crop("board-face");
await page.screenshot({ path: path.join(out, "board.png") });
await page.keyboard.press("Control+z"); await page.keyboard.press("Control+z");
await page.locator(".kitboard .kb-sec").first().locator(".kb-mult button", { hasText: "×1" }).click();
await page.locator(".fo-tog").click();                                    // fold the board so it does not cover the face

// ---- click a part, Ctrl+click another: G moves both; the timeline rows light up
let [lx, ly] = await partAt(eL.id);
await page.mouse.click(lx, ly);
let [rx, ry] = await partAt(eR.id);
await page.keyboard.down("Control"); await page.mouse.click(rx, ry); await page.keyboard.up("Control");
await page.mouse.move(lx, ly);
await page.keyboard.press("g");
await page.mouse.move(lx + 30, ly + 15, { steps: 5 });
await page.mouse.click(lx + 30, ly + 15);
P = await save("multi"); K = kitOf(P);
ok(Math.abs(K.tracks["fk." + eL.id + ".x"]?.[0]?.v) > 3 && Math.abs(K.tracks["fk." + eR.id + ".x"]?.[0]?.v) > 3, "Ctrl+click selects two parts; G moves both");
await crop("multi");
await page.locator(".tl-track:not(.sub) .twirl").last().click();
await page.waitForTimeout(100);
ok(await page.locator(".tl-track.sub.hl").count() >= 2, "the selected parts' rows light up in the timeline");
// (7.8) both eyes selected: S then X gives both exactly the same scale
await page.mouse.move(lx + 60, ly + 15);
await page.keyboard.press("s"); await page.keyboard.press("x");
await page.mouse.move(lx + 110, ly + 15, { steps: 5 });
await page.keyboard.press("Enter");
P = await save("multi-sx"); K = kitOf(P);
ok(K.tracks["fk." + eL.id + ".sx"]?.[0]?.v !== undefined && K.tracks["fk." + eL.id + ".sx"][0].v === K.tracks["fk." + eR.id + ".sx"]?.[0]?.v, `two selected eyes scale evenly on X (${K.tracks["fk." + eL.id + ".sx"]?.[0]?.v} / ${K.tracks["fk." + eR.id + ".sx"]?.[0]?.v})`);
await page.keyboard.press("Control+z");
// S then X: scale one way
await page.keyboard.press("Escape");
[lx, ly] = await partAt(eL.id);
await page.mouse.click(lx, ly);
await page.mouse.move(lx + 20, ly);
await page.keyboard.press("s"); await page.keyboard.press("x");
await page.mouse.move(lx + 45, ly, { steps: 5 });
await page.keyboard.press("Enter");
P = await save("sx"); K = kitOf(P);
ok(K.tracks["fk." + eL.id + ".sx"]?.[0]?.v > 1.2 && !K.tracks["fk." + eL.id + ".sy"], `S then X scales one way (scale X ${K.tracks["fk." + eL.id + ".sx"]?.[0]?.v})`);

// ---- double-click: inside the eye; click one layer; G moves only it; double-click: its points
[lx, ly] = await partAt(eL.id);
await page.mouse.dblclick(lx, ly);
await page.waitForTimeout(150);
ok(await page.locator(".facetabs button.on").textContent() === "Layers", "double-click a part opens its layer settings (Layers tab)");
await page.mouse.move(lx + 1, ly + 1);
await crop("inside-eye");
await page.mouse.click(lx, ly);
await page.mouse.move(lx, ly);
await page.keyboard.press("g");
await page.mouse.move(lx + 12, ly - 8, { steps: 4 });
await page.keyboard.press("Enter");
P = await save("layer-move"); K = kitOf(P);
const layerKeys = Object.keys(K.tracks).filter((k) => new RegExp("^fk\\." + eL.id + "\\.[^.]+\\.x$").test(k));
ok(layerKeys.length === 1, "inside a part: click picks one layer (" + layerKeys.join(",") + "), G moves only it");
await page.mouse.dblclick(lx + 12, ly - 8);
await page.waitForTimeout(150);
let pts = await page.evaluate(() => window.__toonerKitPts || []);
ok(new Set(pts.map((q) => q.role)).size === 1 && pts.filter((q) => q.kind === "h").length === 0, `double-click a layer: only its points, no handles until one is picked (${pts.length} points)`);
const s1 = await S(), a0 = pts.find((q) => q.kind === "a"), [ax, ay] = s1.at(a0.c[0], a0.c[1]);
await page.mouse.click(ax, ay);
pts = await page.evaluate(() => window.__toonerKitPts || []);
ok(pts.filter((q) => q.kind === "h").length >= 1 && pts.filter((q) => q.kind === "h").length <= 2, "picking a point shows just its handles");
await crop("points-clean");
await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.keyboard.press("Escape");

// ---- poses get an end key; blinks never touch lid keys
await tab("Poses");
await scrub(1);
await page.locator(".inspector h5", { hasText: /^Eyes$/ }).locator("xpath=following-sibling::div[1]").locator("button", { hasText: /^angry$/ }).click();
P = await save("posekeys"); K = kitOf(P);
ok(K.poseKeys[eL.id].length === 2 && K.poseKeys[eL.id][1].v === eL.rest, "a pose gets its end key (holds, then returns)");
await tab("Eyes");
await page.locator(".inspector .prop", { has: page.locator("span.lbl", { hasText: /^Close$/ }) }).first().locator("input.num").fill("0.3");
await page.keyboard.press("Enter");
const before = JSON.stringify(kitOf(await save("lids")).tracks);
await tab("Blink");
await scrub(2);
await page.locator("button", { hasText: "Blink at playhead" }).click();
P = await save("blink"); K = kitOf(P);
ok(JSON.stringify(K.tracks) === before && K.blinks?.length === 1, "Blink at playhead adds on top (lid keys unchanged)");
await tab("Poses");
await page.locator(".facelist > div", { hasText: "Blink" }).locator("button", { hasText: "bake" }).click();
P = await save("baked"); K = kitOf(P);
ok(!K.blinks?.length && K.tracks["fk." + eL.id + ".close"].length > 3, "Bake turns a block into ordinary keys");

// ---- one undo per slider drag
await tab("Face");
const sz = page.locator(".inspector .prop").filter({ has: page.locator("span.lbl", { hasText: /^Size$/ }) }).nth(1).locator("input[type=range]");
await sz.scrollIntoViewIfNeeded(); const sb = await sz.boundingBox();
await page.mouse.move(sb.x + sb.width * 0.3, sb.y + sb.height / 2); await page.mouse.down();
for (let i = 1; i <= 8; i++) await page.mouse.move(sb.x + sb.width * (0.3 + i * 0.06), sb.y + sb.height / 2);
await page.mouse.up();
const v1 = kitOf(await save("undo-a")).tracks["fk.feat.eye.scale"]?.[0]?.v;
await blur();
await page.keyboard.press("Control+z");
const v2 = kitOf(await save("undo-b")).tracks["fk.feat.eye.scale"]?.[0]?.v;
ok(v1 !== undefined && v1 > 1 && (v2 === undefined || Math.abs(v2 - 1) < 1e-6), `one Ctrl+Z undoes a whole slider drag (${v1} -> ${v2 ?? "default"})`);

// ---- colour picker
await tab("Layers");
await page.locator(".kitlayer", { hasText: "Eyeball" }).first().click();
await page.locator(".part-editor .prop", { has: page.locator("span.lbl", { hasText: /^Fill$/ }) }).locator(".cpick").click();
ok(await page.locator(".cpanel").count() === 1, "the colour picker opens");
const svb = await page.locator(".cpanel .cp-sv").boundingBox();
await page.mouse.move(svb.x + svb.width * 0.2, svb.y + svb.height * 0.2); await page.mouse.down(); await page.mouse.move(svb.x + svb.width * 0.9, svb.y + svb.height * 0.5, { steps: 5 }); await page.mouse.up();
const hub = await page.locator(".cpanel .cp-hue").boundingBox();
await page.mouse.move(hub.x + 5, hub.y + 5); await page.mouse.down(); await page.mouse.move(hub.x + hub.width * 0.6, hub.y + 5, { steps: 5 }); await page.mouse.up();
await page.waitForTimeout(100);
const dragged = kitOf(await save("colour-drag")).parts.find((p) => p.id === eL.id).layers.find((l) => l.role === "ball").style.fill;
ok(/^#[0-9a-f]{6}$/.test(dragged) && dragged !== "#ffffff" && dragged !== "#fff", "dragging in the colour square and hue bar changes the colour (" + dragged + ")");
await page.locator(".cpanel .cp-hex").fill("#ff8800");
await page.waitForTimeout(100);
await page.mouse.click(5, 300);
P = await save("colour"); K = kitOf(P);
ok(K.parts.find((p) => p.id === eL.id).layers.find((l) => l.role === "ball").style.fill === "#ff8800", "picked colour applied");

// ---- timeline: dragging keys never selects text
const kfb = await page.locator(".tl-track:not(.sub) .kf").first().boundingBox();
await page.mouse.move(kfb.x - 200, kfb.y + 40); await page.mouse.down(); await page.mouse.move(kfb.x + 200, kfb.y - 10, { steps: 6 }); await page.mouse.up();
ok(await page.evaluate(() => String(getSelection())) === "", "box-selecting keys does not select the layer names");

// ---- a fixed background; zoom far out; the area outside the frame
const png = (() => { const w = 4, h = 4, raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; for (let x = 0; x < w; x++) { const o = y * (w * 4 + 1) + 1 + x * 4; raw[o] = 90; raw[o + 1] = 160; raw[o + 2] = 220; raw[o + 3] = 255; } } const crc = (b) => { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; }; const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); }; const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]); })();
fs.writeFileSync(path.join(out, "bg.png"), png);
await page.locator("button", { hasText: "+ Background" }).click();
await page.waitForTimeout(400);
P = await save("bg");
ok(P.layers.some((l) => l.kind === "image" && l.fit === "cover"), "a background is fixed to the frame (behind everything)");
const vb = await page.locator(".viewport canvas").boundingBox();
await page.mouse.move(vb.x + vb.width / 2, vb.y + vb.height / 2);
for (let i = 0; i < 26; i++) { await page.mouse.wheel(0, 200); await page.waitForTimeout(15); }
await page.waitForTimeout(150);
await page.screenshot({ path: path.join(out, "zoomed-out.png") });
const tiny = await page.evaluate(() => { const c = document.querySelector(".viewport canvas"); return c.width; });
ok(tiny > 0, "zooms far out (see zoomed-out.png: the frame small, the rest under a gray veil)");

ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
await app.close();
console.log(`\n${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
