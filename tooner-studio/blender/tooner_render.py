# Render a Tooner export with Blender, no window:
#   blender -b -P tooner_render.py -- <export folder> [--out video.mp4] [--height 640] [--frames 1,60,120 --still-dir stills]
#   [--save scene.blend] [--samples 24]
# Builds the scene (set, objects, camera, lights, character cards + armatures), runs the physics rules, renders.
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tooner_bridge import build as TB

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
folder = argv[0] if argv else "."
opt = {}
i = 1
while i < len(argv):
    if argv[i].startswith("--"):
        opt[argv[i][2:]] = argv[i + 1] if i + 1 < len(argv) and not argv[i + 1].startswith("--") else "1"
        i += 2 if opt[argv[i][2:]] != "1" else 1
    else:
        i += 1
print("[tooner] building", folder)
TB.build(folder, int(opt["height"]) if "height" in opt else None, log=lambda m: print("[tooner]", m))
if "samples" in opt:
    import bpy
    bpy.context.scene.eevee.taa_render_samples = int(opt["samples"])
if "save" in opt:
    import bpy
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(opt["save"]))
    print("[tooner] saved", opt["save"])
if "frames" in opt:
    fr = [int(x) for x in opt["frames"].split(",") if x.strip()]
    TB.render(os.path.abspath(opt.get("still-dir", os.path.join(folder, "stills"))), frames=fr)
elif opt.get("no-render") != "1":
    out = os.path.abspath(opt.get("out", os.path.join(folder, "render.mp4")))
    print("[tooner] rendering", out)
    TB.render(out)
    print("[tooner] done", out)
