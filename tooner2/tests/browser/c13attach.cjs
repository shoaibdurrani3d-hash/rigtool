// B1 (2026-12-05): import a character SVG with the file picker, check the parts list, Attach with real mouse drags, Bend with joints
// on / off, Layer order drag, example 17 (the bag keeps its own swing on the hand).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const URL = process.env.URL || "http://localhost:5200/";
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const src = fs.readFileSync(path.join(__dirname, "../../src/data/sampleCharacter.ts"), "utf8"), svg = src.slice(src.indexOf("`") + 1, src.lastIndexOf("`"));
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "t2b1-")), "hero.svg"); fs.writeFileSync(file, svg);
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charTab", "all"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a);
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#ece6d8" }, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: { fps: 24, frames: 48, tracks: {} }, world: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await p.setInputFiles(".char-svg-file", file); await p.waitForSelector(".char-part-row");
  const rows = await p.$$eval(".char-part-row", (els) => els.map((e) => [e.querySelector("b").textContent, e.querySelector("span").textContent, e.querySelector("i").textContent]));
  ok(rows.length === 11, `(1) import: ${rows.length} parts in "Parts and bones"`);
  const arm = rows.find((r) => r[0] === "arm_l"), scarf = rows.find((r) => r[0] === "scarf");
  ok(arm && /Upper arm L \+ Forearm L \(bends\)/.test(arm[1]) && scarf && scarf[2] === "⚠", `(2) arm_l bends with two bones ("${arm && arm[1]}"); scarf flagged ${scarf && scarf[2]}`);
  await S(() => { const a = window.__t2.useApp.getState(); a.setView({ ...a.view, zoom: 0.8 }); }); await p.waitForTimeout(300);
  // Attach tool: drag the scarf onto the head bone (real mouse)
  const info = await S(() => {
    const a = window.__t2.useApp.getState(), sc = a.doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig), part = (nm) => Object.values(sc.nodes).find((n) => n.parent === ch.id && n.name === nm);
    const centre = (g) => { const sh = g.kind === "shape" ? g : sc.nodes[g.children[0]], m = window.__t2.worldAff(sc, sh), nums = sh.geom.d.match(/-?\d+(\.\d+)?/g).map(Number); let x = 0, y = 0, n = 0; for (let i = 0; i + 1 < nums.length; i += 2) { x += nums[i]; y += nums[i + 1]; n++; } x /= n; y /= n; return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; };
    const sc0 = part("scarf"), hd = part("head"), from = centre(sc0), to = centre(hd);
    return { ch: ch.id, scarf: sc0.id, w0: window.__t2.worldAff(sc, sc0), from: window.__t2.worldToClient(from[0], from[1]), to: window.__t2.worldToClient(to[0], to[1] + 10) };
  });
  await p.mouse.move(800, 900); await p.keyboard.press("a");
  ok(await S(() => window.__t2.useApp.getState().tool === "attach"), "(3) key A = Attach tool");
  await p.mouse.move(info.from[0], info.from[1]); await p.mouse.down(); await p.mouse.move((info.from[0] + info.to[0]) / 2, (info.from[1] + info.to[1]) / 2, { steps: 5 }); await p.mouse.move(info.to[0], info.to[1], { steps: 5 }); await p.mouse.up();
  const att = await S((i) => { const sc = window.__t2.useApp.getState().doc.scene, r = sc.nodes[i.ch].extra.rig, w1 = window.__t2.worldAff(sc, sc.nodes[i.scarf]); return { bone: r.parts.find((q) => q.node === i.scarf).bone, jump: Math.max(...w1.map((v, k) => Math.abs(v - i.w0[k]))) }; }, info);
  ok(att.bone === "head" && att.jump < 0.01, `(4) Attach drag: scarf now on "${att.bone}", moved ${att.jump.toFixed(4)} (art stays put)`);
  // Bend with joints: off / on for arm_l (select it in the parts list)
  await p.click('.char-part-row:has(b:text-is("arm_l"))'); await p.waitForSelector(".char-bend");
  const skin = () => S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig), id = Object.values(sc.nodes).find((n) => n.parent === ch.id && n.name === "arm_l").id; return !!ch.extra.rig.parts.find((q) => q.node === id).skin; });
  await p.click(".char-bend"); const off = await skin(); await p.click(".char-bend"); const on = await skin();
  ok(!off && on && (await p.$(".char-bend-soft")), `(5) Bend with joints: off -> ${off}, on -> ${on} (Smoothness shown)`);
  // Layer order: drag the head row onto the first row (head goes to the back)
  const ord0 = await p.$$eval(".char-order-row", (els) => els.map((e) => e.textContent.replace("≡ ", "")));
  await p.locator(".char-order-row").first().evaluate((e) => e.scrollIntoView({ block: "center" })); await p.waitForTimeout(100);
  const src0 = await p.locator('.char-order-row:text-is("≡ head")').boundingBox(), dst0 = await p.locator(".char-order-row").first().boundingBox();
  await p.mouse.move(src0.x + 30, src0.y + src0.height / 2); await p.mouse.down(); await p.mouse.move(dst0.x + 30, dst0.y + dst0.height / 2, { steps: 8 }); await p.mouse.up();
  await p.waitForTimeout(200); const ord1 = await p.$$eval(".char-order-row", (els) => els.map((e) => e.textContent.replace("≡ ", "")));
  ok(ord1[0] === "head" && ord0[0] !== "head", `(6) Layer order drag: back of the list ${ord0[0]} -> ${ord1[0]}`);
  // example 17: the bag swings on the hand
  await p.click('.char-example[data-ex="import"]'); await p.waitForTimeout(1500);
  const bag = await S(() => { const a = window.__t2.useApp, st = a.getState(); a.setState({ playing: false }); st.setFrame(0); const r0 = a.getState().doc.scene.nodes.bag.t.rot; st.setFrame(12); const sc = a.getState().doc.scene; return { r0, r12: sc.nodes.bag.t.rot, holderIsPart: Object.values(sc.nodes).some((n) => n.extra && n.extra.rig && n.extra.rig.parts.some((q) => q.node === sc.nodes.bag.parent)) }; });
  ok(bag.holderIsPart && Math.abs(bag.r12 - bag.r0) > 20, `(7) example 17: the bag is on the hand and swings by itself (${bag.r0.toFixed(0)}° -> ${bag.r12.toFixed(0)}°)`);
  if (process.env.SHOTDIR) await p.screenshot({ path: process.env.SHOTDIR + "/b1.png" });
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
