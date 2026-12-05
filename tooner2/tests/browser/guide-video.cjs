// Records the "import a character SVG and rig it" video guide (the real app, the real mouse) with captions and a visible cursor.
// node tests/browser/guide-video.cjs <out dir>   (vite dev server on :5200) -> <out dir>/*.webm
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const URL = process.env.URL || "http://localhost:5200/", OUT = process.argv[2] || ".";
(async () => {
  const src = fs.readFileSync(path.join(__dirname, "../../src/data/sampleCharacter.ts"), "utf8"), svg = src.slice(src.indexOf("`") + 1, src.lastIndexOf("`"));
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "t2vid-")), "hero.svg"); fs.writeFileSync(file, svg);
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, recordVideo: { dir: OUT, size: { width: 1600, height: 1000 } } }), p = await ctx.newPage();
  await p.addInitScript(() => {
    try { localStorage.setItem("t2.charTab", "build"); localStorage.setItem("t2.cedBg", "#ece6d8"); localStorage.setItem("t2.cedSnap", "1"); } catch {}
    window.addEventListener("DOMContentLoaded", () => {
      const cap = document.createElement("div"); cap.id = "vcap"; cap.style.cssText = "position:fixed;left:50%;top:44px;transform:translateX(-50%);z-index:99999;background:#111c;color:#fff;font:600 20px system-ui,sans-serif;padding:10px 18px;border-radius:8px;max-width:1300px;text-align:center;pointer-events:none;box-shadow:0 6px 20px #0008;display:none";
      const cur = document.createElement("div"); cur.style.cssText = "position:fixed;z-index:99999;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;border:3px solid #ff3b6b;background:#ff3b6b44;pointer-events:none;transition:transform .08s";
      document.body.append(cap, cur);
      addEventListener("mousemove", (e) => { cur.style.left = e.clientX + "px"; cur.style.top = e.clientY + "px"; }, true);
      addEventListener("mousedown", () => (cur.style.transform = "scale(.7)"), true); addEventListener("mouseup", () => (cur.style.transform = ""), true);
      window.__cap = (t) => { cap.style.display = t ? "block" : "none"; cap.textContent = t || ""; };
    });
  });
  const S = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  const say = async (t, ms = 2600) => { await S((x) => window.__cap(x), t); await wait(ms); };
  const glide = async (x, y, steps = 25) => { await p.mouse.move(x, y, { steps }); };
  const dragTo = async (a, z, steps = 30) => { await glide(a[0], a[1]); await wait(250); await p.mouse.down(); await p.mouse.move((a[0] + z[0]) / 2, Math.max(a[1], z[1]) + 40, { steps: Math.round(steps / 2) }); await p.mouse.move(z[0], z[1], { steps }); await wait(450); await p.mouse.up(); await wait(500); };
  const centreOf = async (sel) => { const r = await p.locator(sel).first().boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#ece6d8" }, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: { fps: 24, frames: 48, tracks: {} }, world: undefined } }); });
  await glide(800, 500); await say("Tooner 2 · Import a character SVG and rig it (2 minutes)", 3000);
  await say("Your SVG: one group per body part, named head, torso, arm_l, hand_r, leg_l, foot_r ... (see the Naming guide)", 3800);
  await glide(...(await centreOf('button[data-mode="character"]'))); await say("1 · Open Character mode", 1500); await p.click('button[data-mode="character"]'); await wait(900);
  await glide(...(await centreOf(".char-new"))); await say("2 · Build & rig > ＋ New character… opens the Character Editor at step 1, Import", 3000);
  await p.click(".char-new"); await p.waitForSelector(".ced-win"); await wait(900);
  await glide(...(await centreOf(".ced-import-svg"))); await say("Choose SVG file… (or drop the file on this card)", 2400);
  await p.setInputFiles(".ced-svg-file", file); await p.waitForSelector(".ced-found-item"); await wait(800);
  await say("Every part is listed: ✓ named parts can attach by their names, ? unnamed ones you place by hand", 3800);
  await glide(...(await centreOf(".ced-guide-btn"))); await say("? Guide = the names to use and how to export from Illustrator / Inkscape / Affinity / Figma", 2400);
  await p.click(".ced-guide-btn"); await wait(2600); await p.mouse.wheel(0, 600); await wait(1600); await p.click(".ced-guide-x"); await wait(500);
  await glide(...(await centreOf(".ced-next"))); await say("3 · Next ▶ = step 2, Skeleton", 1600); await p.click(".ced-next"); await wait(900);
  await say("Pick a skeleton card (Person here). Auto-fit moves the joints onto your arms, legs, body and head", 3200);
  await glide(...(await centreOf(".ced-autofit"))); await p.click(".ced-autofit"); await wait(1800);
  await say("Any joint that is off: drag it with ✥ (the art never moves). ➕ adds bones, 🗑 deletes them", 3000);
  await glide(...(await centreOf(".ced-next"))); await p.click(".ced-next"); await p.waitForSelector(".ced-slot"); await wait(800);
  await say("4 · Step 3, Attach parts: drag each slot onto its bone - the bone turns white when you are over it", 2800);
  await dragTo(await centreOf('.ced-slot:has(b:text-is("head"))'), await S(() => window.__t2ced.bone("head")));
  await dragTo(await centreOf('.ced-slot:has(b:text-is("torso"))'), await S(() => window.__t2ced.bone("chest")));
  await say("An arm or leg drawn as ONE shape: drop it on the JOINT ● (elbow / knee) - it bends in one piece", 3200);
  await dragTo(await centreOf('.ced-slot:has(b:text-is("arm_r"))'), await S(() => window.__t2ced.joint("faR")));
  await dragTo(await centreOf('.ced-slot:has(b:text-is("leg_l"))'), await S(() => window.__t2ced.joint("shL")));
  await glide(...(await centreOf(".ced-auto"))); await say("Correctly named parts: Auto-attach by names does the rest at once (only when you press it)", 2600);
  await p.click(".ced-auto"); await wait(1500);
  await say("scarf has no body-part name - drag it onto the bone you want (the neck)", 2400);
  await dragTo(await centreOf('.ced-slot:has(b:text-is("scarf"))'), await S(() => window.__t2ced.bone("neck")));
  await say("Several at once: drag a box on empty space (or Ctrl+click) - then Attach them together, rigid or bending", 3000);
  const st0 = await p.locator(".ced-stage").boundingBox(), lg = await S(() => window.__t2ced.part("leg_r")), ft = await S(() => window.__t2ced.part("foot_l"));
  await glide(st0.x + 90, lg[1] - 10); await p.mouse.down(); await p.mouse.move(st0.x + st0.width - 40, ft[1] + 30, { steps: 30 }); await wait(300); await p.mouse.up(); await wait(1600);
  await say("5 · Click a part: its bone and Bend with joints are on the right; the bend itself is set in step 5", 3000);
  await p.click('.ced-slot:has(b:text-is("arm_r"))'); await wait(800);
  await say("6 · Check it live: 🦴 Test pose - drag any bone, the parts follow (nothing is saved)", 2800);
  await p.click('.ced-tool[data-tool="pose"]'); await wait(400);
  let fa = await S(() => window.__t2ced.bone("faR", 0.9)); await glide(fa[0], fa[1]); await p.mouse.down(); await p.mouse.move(fa[0] + 90, fa[1] - 60, { steps: 30 }); await wait(400); await p.mouse.up(); await wait(600);
  fa = await S(() => window.__t2ced.bone("shL", 0.9)); await glide(fa[0], fa[1]); await p.mouse.down(); await p.mouse.move(fa[0] + 70, fa[1] - 20, { steps: 25 }); await wait(300); await p.mouse.up(); await wait(1200);
  await glide(...(await centreOf(".ced-reset"))); await p.click(".ced-reset"); await say("↺ Reset pose puts it back", 1600);
  await glide(...(await centreOf(".ced-motion"))); await say("▶ Test motion plays a short wave so you can see every part follow", 1600); await p.click(".ced-motion"); await wait(4500); await p.click(".ced-motion"); await wait(600);
  await p.click('.ced-tool[data-tool="attach"]');
  await say("7 · Layer order: drag a row - top of the list is at the back. Here the right arm goes in front of the body", 3000);
  await dragTo(await centreOf('.ced-order-row:text-is("≡ arm_r")'), await centreOf(".ced-order-end"), 20);
  await say("Wheel = zoom, Space + drag = pan, Fit, Snap and the background colour are at the top right", 2600);
  const st = await p.locator(".ced-stage").boundingBox(); await glide(st.x + st.width / 2, st.y + st.height * 0.35); for (let i = 0; i < 4; i++) { await p.mouse.wheel(0, -200); await wait(200); } await wait(800);
  await p.click('.ced-swatch[title="#ffffff"]'); await wait(800); await p.click(".ced-zoom-fit"); await p.click('.ced-swatch[title="#ece6d8"]'); await wait(600);
  await glide(...(await centreOf('.ced-tab[data-tab="bend"]'))); await say("Step 5, Bend & mesh: pick a bending part in the row on top", 2400); await p.click('.ced-tab[data-tab="bend"]'); await wait(500);
  await glide(...(await centreOf('.ced-slot:has(b:text-is("arm_r"))'))); await p.click('.ced-slot:has(b:text-is("arm_r"))'); await wait(900);
  await say("Yellow bars = where the bend starts and ends (outside them the arm is rigid). The mesh is dense only in the bend", 3200);
  { const tb = await p.locator(".ced-testbend").boundingBox(); await glide(tb.x + tb.width / 2, tb.y + tb.height / 2); await say("Test bend: the elbow stays round and keeps its width", 1600); await p.mouse.down(); await p.mouse.move(tb.x + tb.width * 0.82, tb.y + tb.height / 2, { steps: 30 }); await p.mouse.up(); await wait(900); }
  await glide(...(await centreOf('.ced-shape[data-shape="rubber"]'))); await say("Bend shape: Elbow (tight) · Round · Rubber (the whole arm curves like a hose)", 2200); await p.click('.ced-shape[data-shape="rubber"]'); await wait(1600);
  await p.click('.ced-shape[data-shape="round"]'); await wait(500);
  { const bars = (await S(() => window.__t2ced.bend()))[0], A = bars.A; await glide(A[0], A[1]); await say("Drag a yellow bar along the bone to make the bend longer or shorter", 1800); await p.mouse.down(); await p.mouse.move(A[0] - bars.du[0] * 30, A[1] - bars.du[1] * 30, { steps: 25 }); await p.mouse.up(); await wait(900); }
  await glide(...(await centreOf(".ced-wave"))); await say("▶ Wave bends it back and forth (a test, nothing is saved)", 1800); await p.click(".ced-wave"); await wait(3000); await p.click(".ced-wave"); await wait(500);
  await glide(...(await centreOf(".ced-mesh-copy"))); await say("Copy to every bending part: both arms and legs get the same bend", 2000); await p.click(".ced-mesh-copy"); await wait(800);
  await p.click('.ced-tab[data-tab="bones"]'); await wait(600);
  await say("8 · Step 4, IK / FK: click a bone for its settings, drag a ○ hand / foot handle = the limb reaches", 3200); await wait(300);
  let q4 = await S(() => window.__t2ced.bone("faR", 0.5)); await glide(q4[0], q4[1]); await p.mouse.click(q4[0], q4[1]); await wait(1800);
  q4 = await S(() => window.__t2ced.bone("haR", 1)); await glide(q4[0], q4[1]); await p.mouse.down(); await p.mouse.move(q4[0] + 80, q4[1] - 120, { steps: 30 }); await wait(500); await p.mouse.up(); await wait(900);
  await glide(...(await centreOf(".ced-rest"))); await p.click(".ced-rest"); await wait(600);
  await glide(...(await centreOf(".ced-done"))); await say("9 · Done. (Cancel would undo everything since the editor opened)", 2000); await p.click(".ced-done"); await wait(800);
  await S(() => { const a = window.__t2.useApp.getState(), ch = Object.values(a.doc.scene.nodes).find((n) => n.extra && n.extra.rig); a.select([ch.id]); a.setTool("bones"); });
  await say("10 · Now pose and animate it with the Pose tool (B), the library and the timeline", 3000);
  const ch = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, c = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); return c.id; });
  for (let k = 0; k <= 30; k++) { await S(([id, k]) => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, c = sc.nodes[id]; a.preview({ ...sc, nodes: { ...sc.nodes, [id]: { ...c, extra: { ...c.extra, rig: { ...c.extra.rig, pose: { uaR: -60 * Math.sin(k / 5), faR: -50 * Math.sin(k / 5) ** 2, uaL: 40 * Math.sin(k / 5), faL: 40 * Math.sin(k / 5) ** 2 } } } } } }); }, [ch, k]); await wait(70); }
  await S((id) => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, c = sc.nodes[id]; a.preview({ ...sc, nodes: { ...sc.nodes, [id]: { ...c, extra: { ...c.extra, rig: { ...c.extra.rig, pose: {} } } } } }); }, ch);
  await S(() => window.__t2.useApp.getState().setTool("select")); await glide(...(await centreOf(".char-open-editor")));
  await say("To go back into the editor: 🦴 Character Editor… at the top of Build & rig, or double-click the character", 3200);
  const tor = await S(() => { const sc = window.__t2.useApp.getState().doc.scene, t = Object.values(sc.nodes).find((n) => n.name === "torso"), sh = sc.nodes[t.children[0]], W = window.__t2.worldAff(sc, sh), nums = sh.geom.d.match(/-?\d+(\.\d+)?/g).map(Number); let x = 0, y = 0, n = 0; for (let i = 0; i + 1 < nums.length; i += 2) { x += nums[i]; y += nums[i + 1]; n++; } x /= n; y /= n; return window.__t2.worldToClient(W[0] * x + W[2] * y + W[4], W[1] * x + W[3] * y + W[5]); });
  await glide(tor[0], tor[1]); await p.mouse.dblclick(tor[0], tor[1]); await wait(1800);
  await say("That's it: ＋ New character → import → skeleton → attach → bend & mesh → IK / FK → Done", 3200); await p.click(".ced-done"); await wait(500);
  await ctx.close(); await b.close();
})();
