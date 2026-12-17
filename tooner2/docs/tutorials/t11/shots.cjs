// Tutorial 11 pictures: node docs/tutorials/t11/shots.cjs (from tooner2, dev server on :5200)
const T = require("../lib.cjs");
(async () => { const { p, S, shot, done } = await T.open(__dirname, { mode: "character" });
  const W = (id, x, y) => S(async ([id, x, y]) => { const { wm } = await import("/src/ui/editorWindows.tsx"); if (x == null) wm.close(id); else wm.float(id, x, y); }, [id, x, y]);
  const F = (f) => S((f) => window.__t2.useApp.getState().setFrame(f), f);
  await p.click('[data-ready="ben"]'); await p.waitForTimeout(3000);
  await p.click('[data-cmode="pose"]'); await p.waitForTimeout(800);
  await S(() => { window.__t2.useApp.setState({ timeline: true }); window.__t2.useApp.getState().setView({ cx: 1060, cy: 520, zoom: 0.66 }); });
  await p.click('[data-mkeopen="1"]'); await p.waitForTimeout(1000); await W("mke", 1125, 64);
  await shot("01_mke", [['[data-mkeopen="1"]', "1"], ['[data-mke="img"]', "2"], ['[data-mkelock="ftR"]', "3"], ['[data-mkeopt="on"]', "4"]]);
  // 2: turn to 45 (View (turn) row), lock both feet
  const vt = p.locator('.tl-row:has-text("View (turn)") input').first(); await vt.fill("45"); await vt.press("Enter"); await p.waitForTimeout(600);
  await p.click('[data-mkelock="ftR"]'); await p.click('[data-mkelock="ftL"]'); await p.waitForTimeout(300);
  await shot("02_lockfeet", [['.tl-row:has-text("View (turn)") input', "1"], ['[data-mkelock="ftR"]', "2"], ['[data-mkelock="ftL"]', "3"], [771, 578, "4"]]);
  // 3: frame 12, Keep End Effector Angle, drag the hips down
  await F(12); await p.click('[data-mkeopt="keepAngle"] input'); await p.waitForTimeout(400);
  await p.mouse.move(744, 336); await p.mouse.down(); for (let i = 1; i <= 10; i++) { await p.mouse.move(744, 336 + i * 5); await p.waitForTimeout(30); } await p.mouse.up(); await p.waitForTimeout(500);
  await shot("03_squat", [[744, 386, "1"], [771, 590, "2"], ['[data-mkeopt="keepAngle"]', "3"], ['.tl-row:has-text("Pose keys")', "4"]]);
  // 4: lock the hands at 12 and at 0 -> red keys
  await p.click('[data-mkelock="haR"]'); await p.click('[data-mkelock="haL"]'); await p.waitForTimeout(300);
  await F(0); await p.waitForTimeout(300); await p.click('[data-mkelock="haR"]'); await p.click('[data-mkelock="haL"]'); await p.waitForTimeout(300);
  await F(12); await p.waitForTimeout(400);
  await shot("04_red", [['[data-mkelock="haR"]', "1"], ['[data-mkelock="haL"]', "2"], [682, 753, "3"], ['.mke-foot', "4"]]);
  // 5: pick a bone (shin R dot), the buttons
  await p.click('[data-mkej="shR"]'); await p.waitForTimeout(500);
  await shot("05_bone", [['[data-mkej="shR"]', "1"], [1430, 301, "2"], [1550, 330, "3"], ['[data-mkeb="setkey"]', "4"]]);
  // 6: the hands - Example 29 (its Bens have Ben's sheet hands), left Ben at frame 24
  await W("mke"); await T.example(p, "mke");
  await S(() => { const a = window.__t2.useApp.getState(); a.setFrame(24); window.__t2.useApp.setState({ timeline: true }); a.setView({ cx: 695, cy: 757, zoom: 0.8 }); });
  await p.click('[data-cmode="pose"]').catch(() => {}); await p.waitForTimeout(500);
  await p.click('[data-railwin="spr"]'); await p.waitForTimeout(800); await W("spr", 1125, 90);
  await p.click('[data-sprpart="Hand R"]'); await p.waitForTimeout(400);
  await shot("06a_spr", [['[data-railwin="spr"]', "1"], ['[data-sprpart="Hand R"]', "2"], ['[data-sprmiss="Fist"]', "3"]]);
  await p.click('[data-sprmiss="Fist"]'); await p.waitForTimeout(400); await p.click('[data-sprel="Fist"]'); await p.waitForTimeout(700);
  await shot("06_fist", [['[data-sprel="Fist"]', "1"], [812, 258, "2"], ['[data-sprb="auto"]', "3"], [873, 895, "4"]]);
  // 7: Hand Pose Editor: L hand, Hands Facing Up
  await W("spr"); await p.click('[data-railwin="hpose"]'); await p.waitForTimeout(800); await W("hpose", 1125, 90);
  await p.click('[data-hpa="L"]'); await p.waitForTimeout(300); await p.click('[data-hpf="Up"]'); await p.waitForTimeout(700);
  await shot("07_hpose", [['[data-hpa="L"]', "1"], ['[data-hpf="Up"]', "2"], [897, 247, "3"], [872, 917, "4"]]);
  // 8: the Hand tab of the Import 3D Motion window
  await W("hpose"); await p.click('[data-railwin="m3d"]'); await p.waitForTimeout(1000); await W("m3d", 1240, 90);
  await p.click('.m3-tabs3 [data-tab="hand"]'); await p.waitForTimeout(600);
  await shot("08_handtab", [['.m3-tabs3 [data-tab="hand"]', "1"], ['[data-m3ahf="1"]', "2"], ['.m3-handrow', "3"]]);
  await W("m3d");
  // 9: bone hands
  await p.click('[data-bhmake="1"]'); await p.waitForTimeout(900);
  await S(() => window.__t2.useApp.getState().setView({ cx: 804, cy: 628, zoom: 1.6 })); await p.waitForTimeout(500);
  await shot("09_bonehands", [['[data-bhpart="Hand R"] [data-bhmode="bone"]', "1"], ['[data-bhsize="1"]', "2"], [625, 355, "3"]]);
  // 10: fingers in the Hand Pose Editor (R hand: Point)
  await p.click('[data-railwin="hpose"]'); await p.waitForTimeout(800); await W("hpose", 1125, 90);
  await p.click('[data-hpa="R"]'); await p.waitForTimeout(300); await p.click('[data-bhg="Point"]'); await p.waitForTimeout(500);
  await p.click('[data-hpb="bone"]'); await p.waitForTimeout(700);
  await shot("10_fingers", [['[data-bhg="Point"]', "1"], ['[data-bhf="index"]', "2"], ['[data-hpb="bone"]', "3"], [877, 917, "4"]]);
  await p.click('[data-hpb="bone"]'); await p.waitForTimeout(300);
  // 11: Layer Editor
  await W("hpose"); await p.click('[data-railwin="lay"]'); await p.waitForTimeout(800); await W("lay", 1125, 90);
  await S(() => { const a = window.__t2.useApp.getState(); a.setFrame(12); a.setView({ cx: 695, cy: 757, zoom: 0.8 }); }); await p.waitForTimeout(600);
  await p.click('[data-layrow="arm_L"]'); await p.waitForTimeout(300); await p.click('[data-layb="bottom"]'); await p.waitForTimeout(700);
  await shot("11_behind", [['[data-layrow="arm_L"]', "1"], ['[data-layb="bottom"]', "2"], [800, 917, "3"], [720, 330, "4"]]);
  await done(); })();
