# contact sheets for the round 8c setup shots: one sheet per group, 4 columns, label under each frame
import os, sys
from PIL import Image, ImageDraw
src, out = sys.argv[1], sys.argv[2]
files = sorted(f for f in os.listdir(src) if f.endswith(".png"))
for g in ("film", "mood", "time"):
    fs = [f for f in files if f.startswith(g + "-")]
    if not fs: continue
    tw, th, cols = 400, 225, 4
    rows = (len(fs) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * tw, rows * (th + 22)), "#111")
    d = ImageDraw.Draw(sheet)
    for i, f in enumerate(fs):
        im = Image.open(os.path.join(src, f)).convert("RGB"); im.thumbnail((tw, th))
        x, y = (i % cols) * tw, (i // cols) * (th + 22)
        sheet.paste(im, (x + (tw - im.width) // 2, y + (th - im.height) // 2))
        d.text((x + 6, y + th + 4), f[len(g) + 1:-4].replace("-", " "), fill="#ddd")
    sheet.save(os.path.join(out, "setups-8c-%s.png" % g))
    print("sheet", g, len(fs))
