// Tutorial 12 pictures: node docs/tutorials/t12/shots.cjs (from tooner2, dev server on :5200)
const T = require("../lib.cjs");
(async () => { const { p, S, shot, done } = await T.open(__dirname, { mode: "character" });
  const WIN = (id, x, y, w, h) => S(async ([id, x, y, w, h]) => { const { useWM, layoutOf } = await import("/src/ui/editorWindows.tsx"); const mode = window.__t2.useApp.getState().mode, L = layoutOf(mode);
    useWM.setState((s) => ({ layouts: { ...s.layouts, [mode]: { ...L, wins: { ...L.wins, [id]: { ...L.wins[id], dock: null, x, y, w, h } } } } })); }, [id, x, y, w, h]);
  p.setDefaultTimeout(240000);
  await p.click('[data-ready="ben"]'); await p.waitForTimeout(3000);
  await p.click('[data-cmode="pose"]'); await p.waitForTimeout(800);
  await p.click('[data-ptab2="3d"]'); await p.waitForTimeout(1500);
  await shot("01_open", [['[data-ptab2="3d"]', "1"], ['[data-m3b="a360"]', "2"]]);
  await p.click('[data-m3b="a360"]'); await p.waitForTimeout(1500); await WIN("a360", 44, 64, 640, 900);
  await S(() => window.__t2.useApp.getState().setView({ cx: 800, cy: 600, zoom: 1.0 })); await p.waitForTimeout(600);
  await shot("02_parts", [['[data-a3part="ftL"] i', "1"], [196, 332, "2"], ['[data-a3b="gen-all"]', "3"], ['[data-a3b="mirror-all"]', "4"]]);
  await p.selectOption('[data-a3="test"]', "kneel"); await p.waitForTimeout(900);
  await shot("03_test", [[215, 113, "1"], [100, 132, "2"], [240, 153, "3"]]);
  await p.click('[data-a3part="ftL"]'); await p.waitForTimeout(900);
  await shot("04_pad", [['[data-a3part="ftL"]', "1"], ['[data-a3pad]', "2"], ['.a3-cell.here', "3"], ['[data-a3layout="std"]', "4"]]);
  await p.click('.a3-cell.here'); await p.waitForTimeout(900);
  await shot("05_point", [['.a3-cell.on', "1"], ['.a3-card-h', "2"], ['.a3-xf .h3-num', "3"], ['[data-a3="upright"]', "4"]]);
  await p.waitForTimeout(2000); const t0 = Date.now(); await p.click('[data-a3tool="ffd"]', { timeout: 120000 }); console.log("ffd click ms", Date.now() - t0); await p.waitForTimeout(500); await p.click('[data-a3grid="3"]').catch(() => {}); await p.waitForTimeout(800);
  await shot("06_ffd", [['[data-a3tool="ffd"]', "1"], ['[data-a3grid="3"]', "2"], [1000, 732, "3"], ['.a3-card [data-a3b="dv-reset"]', "4"]]);
  // 7: Pen = Edit mode + the Edit points tool on the part's paths at this point
  await p.click('[data-a3tool="pen"]'); await p.waitForTimeout(2500);
  await shot("07_pen", [['[data-a3tool="pen"]', "1"], ['[data-a3tool="draw"]', "2"], [1000, 780, "3"]]);
  await p.click('[data-a3tool="xf"]'); await p.waitForTimeout(2500);
  await S(async () => { const { useA360 } = await import("/src/ui/angle360.tsx"); window.__t2.useApp.getState().select([useA360.getState().part]); }); await p.waitForTimeout(2500);
  await shot("08_method", [['[data-a3method="sprite"]', "1"], ['[data-a3="weight"]', "2"], ['[data-a3layout="full"]', "3"], ['[data-a3b="copy"]', "4"]]);
  // 9: Pose check
  await p.click('[data-a3b="posecheck"]'); await p.waitForTimeout(15000);
  await p.click('[data-a3ok="stand@0"]'); await p.waitForTimeout(1500); await p.click('[data-a3ok="kneel@0"]'); await p.waitForTimeout(1500);
  await shot("09_check", [['[data-a3b="posecheck"]', "1"], ['[data-a3ok="stand@0"]', "2"], ['[data-a3bad="walkc@135"]', "3"], ['[data-a3b="chk-run"]', "4"]]);
  // 10: click a picture = the canvas shows that pose and camera
  await p.click('[data-a3cell="kneel@90"]'); await p.waitForTimeout(3000);
  await shot("10_cell", [['[data-a3cell="kneel@90"]', "1"], [215, 113, "2"], [150, 132, "3"], [766, 768, "4"]]);
  // 11: Preview turn (a picture half way), then Own pose
  await p.click('[data-a3b="chk-close"]'); await p.waitForTimeout(1500);
  await p.selectOption('[data-a3="test"]', "walkp"); await p.waitForTimeout(2000);
  await p.click('[data-a3b="preview"]'); await p.waitForTimeout(1100);
  await shot("11_turn", [['[data-a3b="preview"]', "1"], ['[data-a3b="ownpose"]', "2"], ['[data-a3b="save"]', "3"], [1000, 500, "4"]], 0);
  await done(); })();
