# Recorded motions (src/data/recorded.json)
Real people, captured. `pick.cjs` = which clips, their names and hand shapes; `make.cjs` cuts, loops and packs them; `conv.cjs` reads the skeleton files.
Sources (skeleton GLB versions, huggingface.co/datasets/codepawl): **cmu-mocap-glb** = Carnegie Mellon University Graphics Lab Motion Capture Database, mocap.cs.cmu.edu, created with funding from NSF EIA-0196217 (free for commercial use; the data itself may not be resold on its own), **100style-glb** = The 100STYLE Dataset, Ian Mason, CC BY 4.0.
Put their `metadata.jsonl` here as `cmu-mocap-glb.jsonl` / `100style-glb.jsonl`, make a folder `glb`, run `node make.cjs`, copy `recorded.json` to `src/data`.
