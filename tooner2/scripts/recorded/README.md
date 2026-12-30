# Recorded motions (src/data/recorded.json)
Real people, captured. `pick.cjs` = which clips, their names and hand shapes; `make.cjs` cuts, loops and packs them; `conv.cjs` reads the skeleton files.
Sources (skeleton GLB versions, huggingface.co/datasets/codepawl): **cmu-mocap-glb** = Carnegie Mellon University Graphics Lab Motion Capture Database, mocap.cs.cmu.edu, created with funding from NSF EIA-0196217 (free for commercial use; the data itself may not be resold on its own), **100style-glb** = The 100STYLE Dataset, Ian Mason, CC BY 4.0.
Put their `metadata.jsonl` here as `cmu-mocap-glb.jsonl` / `100style-glb.jsonl`, make a folder `glb`, run `node make.cjs`, copy `recorded.json` to `src/data`.

`kay.cjs` = the ✏️ Cartoon motions (ids `k_*`), made by an animator: **KayKit Character Animations** 1.1, Kay Lousberg, www.kaylousberg.com, CC0 1.0 (free for everything, credit not required but given). Files used: `rig-medium-*.glb` as packed in the npm package `@nice2dev/assets-3d-games` 1.1.0, folder `files/kaykit-animations`. `node kay.cjs <that folder>` writes them into `src/data/recorded.json` (keeps the recordings; run it after `make.cjs`). It lets walks go forward, brings the arms nearer to the body and halves the jumps (those figures are short and wide).

`big.cjs` = the 📚 big library (`public/motions`, about 3,000 clips): every usable clip of the two collections. `GLB=<folder of <id>.glb> META=<folder of the two .jsonl> node big.cjs shard <i> 4 <out>` for i = 0..3 (at the same time), then `node big.cjs pack <out>`.
