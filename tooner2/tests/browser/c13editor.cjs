// Character Editor E1 (2026-12-05, TOONER2_FEATURE_PLAN.md section 8): import a character SVG with the file picker -> the editor opens with
// every part as a slot and NOTHING attached; drag slots onto bones and onto a joint (bends) with the real mouse; part settings; detach;
// layer order drag; Auto-attach by names; Done -> pose; reopen + Cancel restores. SHOTDIR = a screenshot per step.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), os = require("os");
const URL = process.env.URL || "http://localhost:5200/", SHOT = process.env.SHOTDIR;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };
(async () => {
  const src = fs.readFileSync(path.join(__dirname, "../../src/data/sampleCharacter.ts"), "utf8"), svg = src.slice(src.indexOf("`") + 1, src.lastIndexOf("`"));
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "t2ced-")), "hero.svg"); fs.writeFileSync(file, svg);
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 1000 } }), errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { try { localStorage.setItem("t2.charTab", "all"); } catch {} });
  await p.goto(URL); await p.waitForFunction(() => window.__t2 && window.__t2.useApp.getState().modeReady, null, { timeout: 20000 });
  const S = (f, a) => p.evaluate(f, a), shot = async (n) => { if (SHOT) await p.screenshot({ path: `${SHOT}/ced-${n}.png` }); };
  await S(() => { const s = window.__t2.useApp.getState(); s.loadDoc({ ...s.doc, scene: { ...s.doc.scene, frame: { ...s.doc.scene.frame, bg: "#ece6d8" }, nodes: {}, root: [], lights: [], mods: undefined, sun: undefined, anim: { fps: 24, frames: 48, tracks: {} }, world: undefined } }); });
  await p.click('button[data-mode="character"]'); await p.waitForFunction(() => window.__t2.useApp.getState().modeReady);
  await p.setInputFiles(".char-svg-file", file); await p.waitForSelector(".ced-win"); await p.waitForTimeout(600);
  const count = () => p.$eval(".ced-count", (e) => e.textContent), slots = await p.$$eval(".ced-slot", (els) => els.map((e) => e.querySelector("b").textContent));
  ok(slots.length === 11 && (await count()) === "0 of 11 parts attached", `(1) import opens the editor: ${slots.length} slots, "${await count()}"`); await shot("1-import");
  const rig = () => S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); return { parts: ch.extra.rig.parts.map((q) => [sc.nodes[q.node].name, q.bone, q.skin ? q.skin.bones.join("+") : ""]) }; });
  const dragSlot = async (name, to) => { const s0 = await p.locator(`.ced-slot:has(b:text-is("${name}"))`).boundingBox(); await p.mouse.move(s0.x + s0.width / 2, s0.y + s0.height / 2); await p.mouse.down(); await p.mouse.move(s0.x + 80, s0.y + 140, { steps: 6 }); await p.mouse.move(to[0], to[1], { steps: 10 }); await p.mouse.up(); await p.waitForTimeout(150); };
  // drag head -> head bone, torso -> chest bone, arm_r -> elbow joint (bends)
  await dragSlot("head", await S(() => window.__t2ced.bone("head")));
  await dragSlot("torso", await S(() => window.__t2ced.bone("chest")));
  await dragSlot("arm_r", await S(() => window.__t2ced.joint("faR")));
  const r1 = (await rig()).parts, f = (n) => r1.find((q) => q[0] === n);
  ok(f("head") && f("head")[1] === "head" && f("torso") && f("torso")[1] === "chest", `(2) slot drags: head -> ${f("head") && f("head")[1]}, torso -> ${f("torso") && f("torso")[1]}`);
  ok(f("arm_r") && f("arm_r")[2] === "uaR+faR", `(3) arm_r dropped on the elbow joint: bends over ${f("arm_r") && f("arm_r")[2]}`);
  ok((await count()) === "3 of 11 parts attached", `(4) count: "${await count()}"`); await shot("2-dragged");
  // part settings: arm_r is selected after its drop; Bend off / on
  const bendOn = () => S(() => { const sc = window.__t2.useApp.getState().doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); return !!ch.extra.rig.parts.find((q) => sc.nodes[q.node].name === "arm_r").skin; });
  await p.click(".ced-bend"); const off = await bendOn(); await p.click(".ced-bend"); const on = await bendOn();
  ok(!off && on, `(5) right column: Bend with joints off -> ${off}, on -> ${on}`);
  // detach torso
  await p.click('.ced-slot:has(b:text-is("torso"))'); await p.click(".ced-detach");
  ok((await count()) === "2 of 11 parts attached", `(6) Detach: "${await count()}"`);
  // layer order: head row to the top (back)
  const ord = () => p.$$eval(".ced-order-row", (els) => els.map((e) => e.textContent.replace("≡ ", "")));
  const o0 = await ord(); const src0 = await p.locator('.ced-order-row:text-is("≡ head")').boundingBox(), dst0 = await p.locator(".ced-order-row").first().boundingBox();
  await p.mouse.move(src0.x + 30, src0.y + src0.height / 2); await p.mouse.down(); await p.mouse.move(dst0.x + 30, dst0.y + dst0.height / 2, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(150);
  const o1 = await ord(); ok(o1[0] === "head" && o0[0] !== "head", `(7) Layer order drag: top row ${o0[0]} -> ${o1[0]}`);
  // auto-attach the rest by names
  await p.click(".ced-auto"); await p.waitForTimeout(150);
  ok((await count()) === "10 of 11 parts attached", `(8) Auto-attach by names (pressed): "${await count()}" (scarf has no body-part name)`); await shot("3-auto");
  // Done -> pose the character: the arm bends at the elbow (one shape)
  await p.click(".ced-done"); ok(!(await p.$(".ced-win")), "(9) Done closes the editor");
  const warp = await S(() => { const a = window.__t2.useApp.getState(), sc = a.doc.scene, ch = Object.values(sc.nodes).find((n) => n.extra && n.extra.rig); a.setScene({ ...sc, nodes: { ...sc.nodes, [ch.id]: { ...ch, extra: { ...ch.extra, rig: { ...ch.extra.rig, pose: { faR: -70, faL: 60 } } } } } }, "pose"); const s2 = window.__t2.useApp.getState().doc.scene, arm = Object.values(s2.nodes).find((n) => n.name === "arm_r"); return arm.children.some((c) => !!s2.nodes[c].warp); });
  await p.waitForTimeout(500); ok(warp, "(10) after Done: posing bends the arm (mesh warp on its shape)"); await shot("4-posed");
  // reopen from the sidebar, Detach all, Cancel -> back as it was
  await S(() => { const a = window.__t2.useApp.getState(), ch = Object.values(a.doc.scene.nodes).find((n) => n.extra && n.extra.rig); a.select([ch.id]); });
  await p.click(".char-open-editor"); await p.waitForSelector(".ced-win"); await p.click(".ced-detach-all"); const mid = await count(); await p.click(".ced-cancel");
  const after = (await rig()).parts.length; ok(mid === "0 of 11 parts attached" && after === 10, `(11) reopen + Detach all ("${mid}") + Cancel: ${after} parts attached again`);
  ok(!(await p.$(".char-parts")) && !(await p.$(".char-order")) && !(await p.$(".char-bend")), "(12) the old sidebar parts list / layer order / bend controls are gone");
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
})();
