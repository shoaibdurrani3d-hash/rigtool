// The Character examples (one per feature): each opens in a new tab and plays; screenshots of 3 moments each (SHOTS=dir). Plus the fixes:
// new stick persons side by side, rigging an existing character is refused.
const { chromium } = require("playwright");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1700, height: 1000 } })).newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.addInitScript(() => { try { localStorage.setItem("t2.charTab", "all"); } catch {} }); await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  await p.keyboard.press("Escape");
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady); await p.waitForSelector(".char-example");
  const ids = await p.$$eval(".char-example", (bs) => bs.map((x) => x.dataset.ex));
  ok(ids.length === 17, `(1) ${ids.length} examples listed`);
  const shots = { views: [0, 24, 60], swing: [0, 12, 24], look: [0, 20, 64], blink: [0, 33, 73], pose: [0, 24, 30], stage: [0, 30, 80], rig: [0, 16, 36] };
  for (const id of ids) {
    const n0 = await S(() => window.__t2.useApp.getState().tabs.length);
    await p.click(`.char-example[data-ex="${id}"]`); await p.waitForTimeout(800);
    const st = await S(() => { const s = window.__t2.useApp.getState(); return { tabs: s.tabs.length, playing: s.playing || !!document.querySelector(".studio-bar"), chars: Object.values(s.doc.scene.nodes).filter((n) => n.extra && (n.extra.rig || n.extra.face)).length, keys: Object.keys(s.doc.scene.anim?.tracks || {}).length }; });
    ok(st.tabs === n0 + 1 && st.playing && st.chars >= 1 && st.keys >= 1, `(2) example "${id}": new tab, playing (studio: its bar open), ${st.chars} character(s) / face(s), ${st.keys} keyed`);
    await S(() => window.__t2.useApp.setState({ playing: false }));
    if (process.env.SHOTS) { require("fs").mkdirSync(process.env.SHOTS, { recursive: true }); for (const f of shots[id]) { await S((k) => window.__t2.useApp.getState().setFrame(k), f); await p.waitForTimeout(id === "stage" ? 2500 : 500); const vb = await p.locator(".t2-viewport").boundingBox(); await p.screenshot({ path: `${process.env.SHOTS}/${id}-${f}.png`, clip: vb }); } }
  }
  // fixes: a second stick person stands beside the first; rigging an existing character is refused
  await p.click(".t2-tab-new"); await p.waitForTimeout(300);
  await p.click(".char-new").then(() => p.click(".ced-stick")).then(() => p.click(".ced-done")); await p.waitForTimeout(200); await p.click(".char-new").then(() => p.click(".ced-stick")).then(() => p.click(".ced-done")); await p.waitForTimeout(200);
  const xs = await S(() => Object.values(window.__t2.useApp.getState().doc.scene.nodes).filter((n) => n.extra && n.extra.rig).map((n) => n.t.x));
  ok(xs.length === 2 && Math.abs(xs[0] - xs[1]) > 150, `(3) two stick persons side by side (x ${xs.map(Math.round).join(", ")})`);
  await p.click(".char-new"); await p.waitForSelector(".ced-use-sel");      // a character is selected: "Use selected art" is off (never a rig inside a rig)
  const off = await p.locator(".ced-use-sel").isDisabled(); await p.click(".ced-cancel"); if (await p.$('.t2-dialog.ask [data-ask="Don\'t save"]')) await p.click('.t2-dialog.ask [data-ask="Don\'t save"]'); await p.waitForTimeout(150);
  const st2 = await S(() => { const s = window.__t2.useApp.getState(); return { open: !!document.querySelector(".ced-win"), chars: Object.values(s.doc.scene.nodes).filter((n) => n.extra && n.extra.rig).length }; });
  ok(off && st2.chars === 2 && !st2.open, "(4) rigging an existing character is refused (Use selected art is off): " + JSON.stringify(st2));
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await b.close(); console.log(fails ? `${fails} FAILED` : "all ok"); process.exit(fails ? 1 : 0);
})();
