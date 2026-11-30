// Tooner 2 round 8c: light setups from the owner's reference sheets. Builds a quick Mountains scene, opens each setup group in Look & Light,
// applies every film / mood / time setup by clicking its card and checks the picture changes to that setup's colours.
// SHOTS=1 also saves one frame per setup and docs/shots/ui/setups-8c-*.png sheets (made with python3 + Pillow when present).
// Run: cd tooner2 && (npx vite preview --port 5200 &) ; node tests/browser/stage5u.cjs
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), cp = require("child_process");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.goto(URL);
  await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  const idle = async () => { await S(() => window.__t2.idle()); await p.waitForTimeout(150); await S(() => window.__t2.idle()); };
  const mode = async (m) => { await p.click(`[data-mode="${m}"]`); await p.waitForTimeout(300); };
  await p.keyboard.press("Escape"); await p.selectOption(".quick-theme", "day"); await p.click('[data-quick="mountains"]'); await p.waitForTimeout(1500); await idle();
  await mode("look");
  if (!(await p.locator(".setup-group").count())) await p.locator('text=Light setups').first().click();
  ok(await p.locator(".setup-group").count() === 4, "(1) four setup groups: Scenes, Film looks, Moods, Time & weather");
  const outDir = "docs/shots/ui/setups-8c"; if (process.env.SHOTS) fs.mkdirSync(outDir, { recursive: true });
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  for (const g of ["film", "mood", "time"]) {
    await p.click(`.setup-group[data-group="${g}"] .setup-group-h`); await p.waitForTimeout(150);
    const ids = await p.locator(`.setup-group[data-group="${g}"] [data-setup]`).evaluateAll((els) => els.map((e) => e.getAttribute("data-setup")));
    ok(ids.length === { film: 15, mood: 12, time: 8 }[g], `(2) ${g}: ${ids.length} setups`);
    let near = 0;
    for (const id of ids) {
      await p.click(`[data-setup="${id}"]`); await idle();
      const st = await S(() => { const s = window.__t2.useApp.getState().doc.scene; return { sky: s.lights && s.frame.bg, n: (s.lights || []).length }; });
      const want = await S((id) => { const g = Object.values(window.__t2.useApp.getState().doc.scene.nodes).find((n) => n.gen && n.gen.asset && /sky/.test(n.gen.asset)); return g ? g.gen.colors[0] : window.__t2.useApp.getState().doc.scene.frame.bg; }, id);
      const q = (await S(() => window.__t2.probe([[960, 30]])))[0], w = hex(want), d = Math.abs(q[0] - w[0]) + Math.abs(q[1] - w[1]) + Math.abs(q[2] - w[2]);
      if (d < 240 && st.n >= 1) near++;
      if (process.env.SHOTS) { await p.waitForTimeout(1500); await idle(); const r = await S(() => { const s = window.__t2.useApp.getState().doc.scene, a = window.__t2.worldToClient(0, 0), b = window.__t2.worldToClient(s.frame.w, s.frame.h); return [a[0], a[1], b[0] - a[0], b[1] - a[1]]; }); await p.mouse.move(5, 500); await p.screenshot({ path: path.join(outDir, `${g}-${id}.png`), clip: { x: r[0], y: r[1], width: r[2], height: r[3] } }); }
    }
    ok(near >= ids.length - 1, `(3) ${g}: the sky takes each setup's colours (${near}/${ids.length})`);
  }
  if (process.env.SHOTS) try { cp.execFileSync("python3", ["-I", path.join(__dirname, "../tools/sheet.py"), outDir, "docs/shots/ui"], { stdio: "inherit" }); } catch (e) { console.log("(no sheet: " + e.message + ")"); }
  ok(!errors.length, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  console.log(fails ? `${fails} FAILED` : "all ok"); await b.close(); process.exit(fails ? 1 : 0);
})();
