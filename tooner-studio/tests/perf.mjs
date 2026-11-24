// Performance probe: startup time, playback fps and drag cost with a busy scene.
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
let pw; try { pw = require("playwright"); } catch { pw = require(path.join(execFileSync("npm", ["root", "-g"]).toString().trim(), "playwright")); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test-output", "perf"); fs.mkdirSync(out, { recursive: true });
const t0 = Date.now();
const app = await pw._electron.launch({ executablePath: require("electron"), args: ["--no-sandbox", root], cwd: root, env: { ...process.env, TOONER_TEST_DIR: out } });
const page = await app.firstWindow();
await page.setViewportSize({ width: 1600, height: 960 });
await page.waitForSelector(".viewport canvas");
const startup = Date.now() - t0;
await page.locator("button", { hasText: /^New$/ }).click();
for (let i = 0; i < (process.env.EMPTY ? 0 : 5); i++) {
  await page.locator(".toolbar select:not(.facesel):not(.lightsel)").selectOption(i % 2 ? "woman" : "man");
  await page.waitForTimeout(60);
  await page.locator(".library .item").nth(i).click();
  await page.waitForTimeout(60);
  if (i < 2) { await page.evaluate(() => document.activeElement && document.activeElement.blur()); await page.locator(".toolbar select.facesel").selectOption("legacy"); await page.waitForTimeout(60);
    await page.locator(".facetabs button", { hasText: /^Expressions$/ }).click(); await page.locator(".grid-btns button", { hasText: /^Happy$/ }).first().click(); }
}
async function fps(ms) {
  return page.evaluate((ms) => new Promise((res) => { let n = 0; const end = performance.now() + ms; const f = () => { n++; if (performance.now() < end) requestAnimationFrame(f); else res(n / (ms / 1000)); }; requestAnimationFrame(f); }), ms);
}
const cdp = await page.context().newCDPSession(page);
await cdp.send("Performance.enable");
const met = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
// select a face so its panel is open (worst case for panel re-renders)
await page.evaluate(() => document.activeElement && document.activeElement.blur());
let m0 = await met();
if (process.env.PROFILE) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 200 }); await cdp.send("Profiler.start"); }
await page.keyboard.press("Space");
const play = await fps(3000);
if (process.env.PROFILE) {
  const { profile } = await cdp.send("Profiler.stop");
  const self = new Map(); const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const dt = profile.timeDeltas; const counts = new Map();
  profile.samples.forEach((id, i) => counts.set(id, (counts.get(id) || 0) + (dt[i] || 0)));
  for (const [id, us] of counts) { const n = byId.get(id); const k = n.callFrame.functionName + " " + n.callFrame.url.split("/").pop() + ":" + n.callFrame.lineNumber; self.set(k, (self.get(k) || 0) + us); }
  console.log([...self].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => (v / 1000).toFixed(0).padStart(6) + "ms " + k).join("\n"));
}
await page.keyboard.press("Space");
let m1 = await met();
const taskPerSec = ((m1.TaskDuration - m0.TaskDuration) / 3) * 1000;
const scriptPerSec = ((m1.ScriptDuration - m0.ScriptDuration) / 3) * 1000, layoutPerSec = ((m1.LayoutDuration + m1.RecalcStyleDuration - m0.LayoutDuration - m0.RecalcStyleDuration) / 3) * 1000;
// scrubbing: 60 ruler moves
const rb = await page.locator(".tl-ruler").boundingBox();
m0 = await met();
await page.mouse.move(rb.x + 200, rb.y + 10); await page.mouse.down();
for (let i = 0; i < 60; i++) await page.mouse.move(rb.x + 200 + i * 8, rb.y + 10);
await page.mouse.up();
m1 = await met();
const scrubScriptMs = ((m1.ScriptDuration - m0.ScriptDuration) * 1000) / 60, scrubTaskMs = ((m1.TaskDuration - m0.TaskDuration) * 1000) / 60;
// drag cost: drag a character around for 40 moves
const b = await page.locator(".viewport canvas").boundingBox();
const h = await page.evaluate(() => window.__toonerHits.find((q) => q.kind === "character")) || { joints: { hip: { x: 960, y: 600 } } };
const fit = Math.min((b.width - 40) / 1920, (b.height - 40) / 1080), ox = b.x + (b.width - 1920 * fit) / 2, oy = b.y + (b.height - 1080 * fit) / 2;
const j = h.joints.hip || h.joints.pelvis || Object.values(h.joints)[0];  const sx = ox + j.x * fit, sy = oy + j.y * fit;
await page.keyboard.press("Escape");
const d0 = Date.now();
await page.mouse.move(sx, sy); await page.mouse.down();
for (let i = 0; i < 40; i++) await page.mouse.move(sx + i * 3, sy + (i % 5));
await page.mouse.up();
const drag = (Date.now() - d0) / 40;
m0 = await met();
const r = { startupMs: startup, playFps: Math.round(play), playMainThreadMsPerSec: Math.round(taskPerSec), playScriptMsPerSec: Math.round(scriptPerSec), playLayoutMsPerSec: Math.round(layoutPerSec), scrubScriptMsPerMove: Math.round(scrubScriptMs * 10) / 10, scrubMainThreadMsPerMove: Math.round(scrubTaskMs * 10) / 10, dragMsPerMove: Math.round(drag * 10) / 10, heapMB: Math.round(m0.JSHeapUsedSize / 1e6) };
console.log(JSON.stringify(r));
await app.close();
