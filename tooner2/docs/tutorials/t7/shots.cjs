// Tutorial 7 "Voice and lips" - the pictures. Run from tooner2: node docs/tutorials/t7/shots.cjs
const T = require("../lib.cjs"), { execSync } = require("child_process"), path = require("path");
(async () => {
  const { p, S, shot, done } = await T.open(__dirname, { mode: "character" });
  // a mark next to an element (r / l = right / left of it, t = above it, c = its centre) so the mark does not hide its label
  const M = async (sel, lab, side = "c", d = 10) => { const b = await p.locator(sel).first().boundingBox(); if (!b) { console.log("  mark not found: " + sel); return [0, 0, lab]; }
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2, xy = side === "r" ? [b.x + b.width + d, cy] : side === "l" ? [b.x - d, cy] : side === "t" ? [cx, b.y - d] : [cx, cy]; return [Math.round(xy[0]), Math.round(xy[1]), lab]; };
  const frame = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  // Ben on the canvas, Face mode: the 👄 Voice & Lips button
  await p.click('[data-ready="ben"]'); await p.waitForTimeout(2500);
  await p.click('[data-cmode="face"]'); await p.waitForTimeout(1000);
  await shot("01_face", [await M('[data-cmode="face"]', "1", "r"), await M(".lips-open", "2", "r", 4)]);
  await p.click(".lips-open"); await p.waitForFunction(() => window.__t2.useApp.getState().mode === "animate" && window.__t2.useApp.getState().modeReady); await p.waitForTimeout(1200);
  // the window taller (no scrolling) at the right edge, the timeline open, the view on Ben's face
  await S(async () => { const m = await import("/src/ui/editorWindows.tsx"); m.wm.open("lips"); const L = m.layoutOf("animate");
    m.useWM.setState((s) => ({ layouts: { ...s.layouts, animate: { ...L, wins: { ...L.wins, lips: { ...L.wins.lips, x: 1268, y: 58, h: 935 } } } } })); });
  await S(() => { window.__t2.useApp.setState({ timeline: true }); window.__t2.useApp.getState().setView({ cx: 960, cy: 300, zoom: 1.6 }); });
  await shot("02_record", [await M('[data-vtb="rec"]', "1", "r"), await M('[data-vt="meter"]', "2"), await M('[data-vt="playtl"]', "3"), await M('[data-vt="trim"]', "4")]);
  // text to speech
  await p.fill('[data-vt="text"]', "Hi! I'm Ben. Do you want to play a game?");
  await shot("03_tts", [await M('[data-vt="text"]', "1", "l", 2), await M('[data-vt="voice"]', "2", "r"), await M('[data-vt="speed"]', "3", "l"), await M('[data-vtb="listen"]', "4", "l", 2)]);
  await frame(10); await p.waitForTimeout(300);
  await p.click('[data-vtb="say"]'); await p.waitForTimeout(3000); await frame(11); await p.waitForTimeout(500); await frame(10);
  await shot("04_said", [await M('[data-vtb="say"]', "1", "r"), await M(".voice-lane .au-bar", "2"), await M(".lips-lane", "3"), await M('[data-lips="voice"]', "4", "l")], 1200);
  const keys = await S(() => { const s = window.__t2.useApp.getState().doc.scene, id = window.__t2.useApp.getState().selection[0]; return s.anim.tracks[id]["rig.lip"].map((k) => [k.f, Math.round(Number(k.v))]); });
  console.log("lip keys", JSON.stringify(keys));
  // lip-sync a voice file: the Voice section
  await shot("06_voice", [await M('[data-lips="voice"]', "1", "l"), await M(".lips-imp", "2", "l", 2), await M('[data-lipsb="sync"]', "3", "r")]);
  // lips from text at frame 92
  await frame(92); await p.fill('[data-lips="text"]', "Bye bye!");
  await p.click('[data-lipsb="text"]'); await p.waitForTimeout(800);
  await shot("07_text", [await M('[data-lips="text"]', "1", "l", 2), await M('[data-lips="speed"]', "2", "l"), await M('[data-lipsb="text"]', "3", "l", 2), [1180, 840, "4"]]);
  // the frames: the face at a few lip keys
  await S(() => window.__t2.useApp.getState().select([])); await p.waitForTimeout(300);
  const fr = [10, 13, 26, 43, 47, 58];
  for (const f of fr) { await frame(f); await p.waitForTimeout(500); await p.screenshot({ path: path.join(__dirname, `f_${f}.png`), clip: { x: 640, y: 110, width: 340, height: 250 } }); }
  execSync(`montage ${fr.map((f) => `f_${f}.png`).join(" ")} -tile 3x2 -geometry +4+4 -background "#ffffff" frames.png && rm ${fr.map((f) => `f_${f}.png`).join(" ")}`, { cwd: __dirname });
  console.log("frames", fr.map((f) => [f, (keys.filter((k) => k[0] <= f).pop() || [])[1]]).join(" "));
  await S(() => { const a = window.__t2.useApp.getState(), id = Object.values(a.doc.scene.nodes).find((n) => n.name === "Ben").id; a.select([id]); }); await p.waitForTimeout(400);
  // fix one shape by hand: frame 23 (AEI) -> O, then its strength
  const body = async (y) => S((y) => { let e = document.querySelector('.ew-body[data-editor="lips"]'); while (e && e.scrollHeight <= e.clientHeight + 2) e = e.parentElement; if (e) e.scrollTop = y; }, y);
  await frame(23); await body(400); await p.waitForTimeout(300);
  await p.click('[data-lip="O"]'); await p.waitForTimeout(800);
  await shot("08_fix", [await M('[data-lip="O"]', "1", "l", 2), [872, 298, "2"], await M('[data-lipsb="prev"]', "3", "l", 2), await M('[data-lipsb="del"]', "4", "r")]);
  await p.click('[data-lipstr="150"]'); await p.waitForTimeout(800);
  await shot("09_strength", [await M('[data-lips="str"]', "1", "l"), await M('[data-lipstr="150"]', "2", "t", 4), await M('[data-lipsb="strall"]', "3", "r"), await M('[data-lipsb="strloud"]', "4", "r")]);
  // the Lips row up close (Ctrl + wheel on the timeline)
  await body(0); await p.mouse.move(856, 842); await p.keyboard.down("Control"); for (let i = 0; i < 5; i++) { await p.mouse.wheel(0, -100); await p.waitForTimeout(150); } await p.keyboard.up("Control");
  await shot("10_row", [[775, 858, "1"], [".tl-zoominfo", "2"], [".lips-pv", "3"], [".voice-lane .au-bar", "4"]]);
  await done();
})();
