// 14N helper: load a REAL owner project (tests/fixtures/real) into the app store and render it.
const fs = require("fs"), path = require("path");
const real = (n) => fs.readFileSync(path.join(__dirname, "..", "fixtures", "real", n), "utf8");
const P2_02 = "P2-02_Auction_136.5s-144.2s.tooner", P2_08 = "P2-08_SoldApart_162.0s-164.2s.tooner";
const loadReal = (p, name, time = 0) => p.evaluate(async ([txt, t]) => {
  const st = window.__tooner; const pr = JSON.parse(txt); st.getState().load(pr); st.setState({ time: t });
  return pr.layers.length;
}, [real(name), time]);
module.exports = { real, loadReal, P2_02, P2_08 };
