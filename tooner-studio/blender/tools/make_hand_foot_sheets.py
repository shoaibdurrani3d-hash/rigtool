# Writes the built-in hand and foot sheets (Tooner's hand gestures and foot styles) as SVGs:
#   tooner/library/face_packs/Cartoon/hands.svg, feet.svg (+ pack.json: grid and the wrist / ankle anchor)
# Hands: wrist at the top middle of each cell, fingers down, thumb to the right.
# Feet: ankle at the left middle of each cell, toe to the right, ground below.
import json, math, os, sys

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tooner", "library", "face_packs", "Cartoon")
INK, FILL, SHOE = "#231f20", "#ffffff", "#231f20"
FIST = [[0.66, 0.62], [0, 0.42]]; OPEN = [[0.62, 0.56], [0, 0.34]]
CREASE = [[[-0.24, 0.56], [0.06, 0.56]], [[-0.22, 0.66], [0.04, 0.66]]]
HANDS = [
    ("Relaxed", {"palm": [[0.66, 0.78], [0, 0.45]], "fingers": [[[0.2, 0.32], [0.42, 0.44]]]}),
    ("Open", {"palm": OPEN, "fingers": [[[-0.2, 0.45], [-0.38, 0.95]], [[-0.07, 0.5], [-0.12, 1.06]], [[0.07, 0.5], [0.1, 1.06]], [[0.18, 0.45], [0.32, 0.95]], [[0.2, 0.26], [0.56, 0.3]]]}),
    ("Fist", {"palm": FIST, "fingers": [[[0.24, 0.3], [0.04, 0.5]]], "creases": CREASE}),
    ("Point", {"palm": FIST, "fingers": [[[-0.14, 0.6], [-0.16, 1.28]], [[0.24, 0.3], [0.04, 0.5]]]}),
    ("Thumbs up", {"palm": FIST, "fingers": [[[0.22, 0.34], [0.66, 0.28]]], "creases": CREASE}),
    ("Peace", {"palm": FIST, "fingers": [[[-0.15, 0.6], [-0.3, 1.22]], [[0.02, 0.62], [0.1, 1.24]], [[0.24, 0.3], [0.06, 0.5]]]}),
    ("Grab", {"palm": OPEN, "fingers": [[[-0.2, 0.45], [-0.34, 0.82], [-0.16, 1.0]], [[-0.04, 0.5], [-0.08, 0.92], [0.08, 1.06]], [[0.12, 0.48], [0.22, 0.86], [0.34, 0.92]], [[0.22, 0.24], [0.52, 0.36], [0.5, 0.56]]]}),
    ("Rock on", {"palm": FIST, "fingers": [[[-0.2, 0.5], [-0.36, 1.12]], [[0.16, 0.5], [0.28, 1.02]], [[0.22, 0.28], [0.52, 0.36]]], "creases": CREASE}),
    ("OK", {"palm": OPEN, "fingers": [[[-0.12, 0.5], [0.02, 0.78], [0.2, 0.66]], [[0.2, 0.28], [0.26, 0.56]], [[-0.02, 0.52], [-0.06, 1.08]], [[0.09, 0.52], [0.14, 1.04]], [[0.19, 0.48], [0.3, 0.92]]]}),
    ("Claw", {"palm": OPEN, "fingers": [[[-0.22, 0.45], [-0.42, 0.85], [-0.3, 1.0]], [[-0.07, 0.5], [-0.14, 0.95], [0.0, 1.08]], [[0.08, 0.5], [0.12, 0.95], [0.24, 1.02]], [[0.2, 0.45], [0.38, 0.82], [0.42, 0.95]], [[0.22, 0.26], [0.55, 0.3], [0.6, 0.45]]]}),
    ("Wave", {"palm": OPEN, "fingers": [[[-0.2, 0.45], [-0.55, 0.9]], [[-0.07, 0.5], [-0.22, 1.08]], [[0.07, 0.5], [0.12, 1.1]], [[0.18, 0.45], [0.42, 0.95]], [[0.2, 0.26], [0.62, 0.18]]]}),
    ("Call me", {"palm": FIST, "fingers": [[[0.22, 0.3], [0.6, 0.2]], [[-0.22, 0.52], [-0.52, 0.9]]], "creases": CREASE}),
    ("Finger gun", {"palm": FIST, "fingers": [[[-0.14, 0.6], [-0.16, 1.28]], [[0.22, 0.34], [0.5, 0.1]]], "creases": [CREASE[1]]}),
    ("Pinch", {"palm": FIST, "fingers": [[[-0.12, 0.56], [0.0, 0.86], [0.12, 0.92]], [[0.22, 0.3], [0.32, 0.62], [0.16, 0.9]]], "creases": CREASE}),
    ("Stop", {"palm": OPEN, "fingers": [[[-0.15, 0.5], [-0.17, 1.08]], [[-0.05, 0.52], [-0.06, 1.14]], [[0.05, 0.52], [0.06, 1.12]], [[0.15, 0.5], [0.17, 1.02]], [[0.22, 0.28], [0.4, 0.6]]]}),
    ("Three", {"palm": FIST, "fingers": [[[-0.16, 0.6], [-0.3, 1.2]], [[0.0, 0.62], [0.04, 1.24]], [[0.13, 0.6], [0.3, 1.14]], [[0.24, 0.3], [0.06, 0.5]]]}),
]
FEET = [
    ("Oval shoe", {"ellipse": [[1.3, 0.56], [0.4, 0.06]]}),
    ("Sneaker", {"outline": [[-0.25, -0.12], [-0.32, 0.22], [1.05, 0.24], [1.12, 0.05], [0.86, -0.15], [0.36, -0.26], [0.04, -0.32]], "lines": [[[-0.32, 0.12], [1.08, 0.14]], [[0.3, -0.18], [0.5, -0.06]]]}),
    ("Boot", {"outline": [[-0.24, -0.8], [-0.3, 0.24], [0.98, 0.24], [1.04, 0.02], [0.78, -0.18], [0.26, -0.26], [0.22, -0.8]], "lines": [[[-0.3, 0.12], [1.0, 0.12]]]}),
    ("Bare foot", {"outline": [[-0.16, -0.18], [-0.22, 0.14], [0.2, 0.22], [0.7, 0.22], [0.98, 0.14], [1.04, 0.0], [0.94, -0.07], [0.82, -0.02], [0.76, -0.12], [0.6, -0.1], [0.3, -0.18]], "skin": True}),
    ("High heel", {"outline": [[-0.22, -0.12], [-0.24, 0.06], [-0.2, 0.36], [-0.1, 0.36], [-0.05, 0.1], [0.66, 0.24], [1.02, 0.22], [0.98, 0.06], [0.32, -0.14]]}),
    ("Sandal", {"outline": [[-0.16, -0.18], [-0.22, 0.14], [0.2, 0.22], [0.7, 0.22], [0.98, 0.14], [1.04, 0.0], [0.94, -0.07], [0.82, -0.02], [0.76, -0.12], [0.6, -0.1], [0.3, -0.18]], "skin": True, "lines": [[[0.48, -0.12], [0.6, 0.2]], [[-0.12, -0.16], [0.08, 0.18]]]}),
    ("Clown shoe", {"outline": [[-0.25, -0.14], [-0.34, 0.24], [1.6, 0.26], [1.75, -0.1], [1.2, -0.34], [0.3, -0.3], [0.05, -0.3]], "lines": [[[-0.32, 0.12], [1.62, 0.14]]]}),
    ("Slipper", {"outline": [[-0.25, -0.05], [-0.3, 0.24], [1.0, 0.24], [1.08, 0.04], [0.7, -0.16], [0.2, -0.12]]}),
    ("Elf shoe", {"outline": [[-0.24, -0.12], [-0.3, 0.24], [0.9, 0.24], [1.35, -0.05], [1.25, -0.28], [1.12, -0.06], [0.6, -0.18], [0.05, -0.3]]}),
    ("Cowboy boot", {"outline": [[-0.24, -0.85], [-0.28, 0.1], [-0.12, 0.1], [-0.1, 0.24], [0.0, 0.24], [0.05, 0.12], [1.0, 0.2], [1.1, 0.0], [0.8, -0.18], [0.3, -0.26], [0.24, -0.85]], "lines": [[[-0.2, -0.5], [0.2, -0.45]]]}),
    ("Flipper", {"outline": [[-0.15, -0.1], [-0.2, 0.2], [1.6, 0.26], [1.78, 0.0], [1.5, -0.12], [0.3, -0.16]], "lines": [[[0.6, 0.0], [1.5, 0.14]], [[0.6, -0.08], [1.55, 0.02]]]}),
]


def catmull(pts):
    """closed smooth path through the points"""
    n = len(pts)
    d = "M%.1f,%.1f" % pts[0]
    for i in range(n):
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        d += " C%.1f,%.1f %.1f,%.1f %.1f,%.1f" % (c1 + c2 + p2)
    return d + "Z"


def poly(pts):
    return "M" + " L".join("%.1f,%.1f" % p for p in pts)


def hand_svg(cols=4, cell=220, HU=100.0):
    rows = (len(HANDS) + cols - 1) // cols
    out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d">' % (cols * cell, rows * cell)]
    lw, fw = 8.0, 0.2 * HU
    for k, (name, G) in enumerate(HANDS):
        ox, oy = (k % cols) * cell + cell / 2, (k // cols) * cell + 40
        P = lambda q: (ox + q[0] * HU, oy + q[1] * HU)
        out.append('<g id="%s">' % name.replace(" ", "_"))
        for f in G["fingers"]:
            out.append('<path d="%s" fill="none" stroke="%s" stroke-width="%.1f" stroke-linecap="round" stroke-linejoin="round"/>' % (poly([P(q) for q in f]), INK, fw + 2 * lw))
        for f in G["fingers"]:
            out.append('<path d="%s" fill="none" stroke="%s" stroke-width="%.1f" stroke-linecap="round" stroke-linejoin="round"/>' % (poly([P(q) for q in f]), FILL, fw))
        (w, h), (cx, cy) = G["palm"]
        c = P((cx, cy))
        out.append('<ellipse cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f" fill="%s" stroke="%s" stroke-width="%.1f"/>' % (c[0], c[1], w * HU / 2, h * HU / 2, FILL, INK, lw))
        for cr in G.get("creases", []):
            out.append('<path d="%s" fill="none" stroke="%s" stroke-width="%.1f" stroke-linecap="round"/>' % (poly([P(q) for q in cr]), INK, lw * 0.6))
        out.append("</g>")
    out.append("</svg>")
    return "\n".join(out), rows, cols, [0.5, 40 / cell]


def foot_svg(cols=4, cw=260, ch=200, FU=100.0):
    rows = (len(FEET) + cols - 1) // cols
    out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d">' % (cols * cw, rows * ch)]
    lw = 8.0
    for k, (name, G) in enumerate(FEET):
        ox, oy = (k % cols) * cw + 60, (k // cols) * ch + ch / 2
        P = lambda q: (ox + q[0] * FU, oy + q[1] * FU)
        fill = FILL if G.get("skin") else SHOE
        detail = INK if G.get("skin") else FILL
        out.append('<g id="%s">' % name.replace(" ", "_"))
        if "ellipse" in G:
            (w, h), (cx, cy) = G["ellipse"]
            c = P((cx, cy))
            out.append('<ellipse cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f" fill="%s" stroke="%s" stroke-width="%.1f"/>' % (c[0], c[1], w * FU / 2, h * FU / 2, fill, INK, lw))
        else:
            out.append('<path d="%s" fill="%s" stroke="%s" stroke-width="%.1f" stroke-linejoin="round"/>' % (catmull([P(q) for q in G["outline"]]), fill, INK, lw))
        for ln in G.get("lines", []):
            out.append('<path d="%s" fill="none" stroke="%s" stroke-width="%.1f" stroke-linecap="round"/>' % (poly([P(q) for q in ln]), detail, lw * 0.6))
        out.append("</g>")
    out.append("</svg>")
    return "\n".join(out), rows, cols, [60 / cw, 0.5]


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    hs, hr, hc, ha = hand_svg()
    fs, fr, fc, fa = foot_svg()
    open(os.path.join(OUT, "hands.svg"), "w").write(hs)
    open(os.path.join(OUT, "feet.svg"), "w").write(fs)
    json.dump({"hands": {"rows": hr, "cols": hc, "anchor": ha, "names": [n for n, _ in HANDS]},
               "feet": {"rows": fr, "cols": fc, "anchor": fa, "names": [n for n, _ in FEET]}},
              open(os.path.join(OUT, "pack.json"), "w"), indent=1)
    print("written", OUT)
