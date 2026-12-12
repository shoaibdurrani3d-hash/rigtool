# usage: python3 scripts/make-layered-character.py <tooner2 folder>
# builds src/data/layeredCharacter.ts: the base character with its head split into named face layers (F1-F3 demos / tests)
import json, re, sys
root = sys.argv[1]
base = open(root + "/src/data/baseCharacter.ts").read()
svg = base[base.index("`") + 1: base.rindex("`")]
a = svg.index('<g id="head">'); b = svg.index('<g id="arm_L">')
head_old = svg[a:b]
paths = re.findall(r'<(?:path|circle)[^>]*/>', head_old)
earL_out, earL_in, earR_out, earR_in, face, eyeL, smile, browL, eyeR, browR, hair, nose = paths
sets = json.load(open(root + "/src/data/faceSets.json"))["sets"]; lip = [s for s in sets if s["id"] == "lipsync"][0]
INK, SKIN, BLUSH, HAIR, HAIRB = "#402d49", "#f2caae", "#eba68f", "#6b374a", "#55283a"
def eye(side, cx):
    out = -1 if side == "l" else 1      # the outer side (lashes)
    white = f'<ellipse cx="{cx}" cy="63.2" rx="5.4" ry="6.2" fill="#ffffff" stroke="{INK}" stroke-width="0.6"/>'
    lid = (f'<path d="M{cx-5.8},62.2 Q{cx},54.6 {cx+5.8},62.2" fill="none" stroke="{INK}" stroke-width="1.7" stroke-linecap="round"/>'
           f'<path d="M{cx+out*5.5},61.2 l{out*2.3},-1.6" fill="none" stroke="{INK}" stroke-width="1.2" stroke-linecap="round"/>')
    iris = f'<ellipse cx="{cx}" cy="63.9" rx="2.9" ry="3.6" fill="{INK}"/><circle cx="{cx+1.1}" cy="62.4" r="1.05" fill="#ffffff"/>'
    return (f'<g id="eye_{side}"><g id="white_{side}">{white}</g><g id="lid_{side}">{lid}</g></g>', f'<g id="iris_{side}">{iris}</g>')
eyeLg, irisLg = eye("l", 103.1); eyeRg, irisRg = eye("r", 132.64)
# the mouth's elements: the smile as drawn, then the 12 lip-sync mouths (one scale for all, centred on the smile)
mcx, mcy, k = 118.25, 89.6, 27.0 / 470.0
els = [f'<g id="Smile">{smile}</g>']
for it in lip["items"]:
    x0, y0, x1, y1 = it["box"]; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    body = "".join(f'<path d="{p["d"]}" fill="{ {"#050505": INK}.get(p.get("fill"), p.get("fill","none")) }"/>' for p in it["paths"])
    els.append(f'<g id="{it["name"]}"><g transform="translate({mcx:.3f} {mcy:.3f}) scale({k:.5f}) translate({-cx:.2f} {-cy:.2f})">{body}</g></g>')
head = "\n".join([
  '<g id="head">',
  f'  <g id="hair_back"><path d="M80.5,74 C75,42 88,5 117.9,3.5 C147.8,5 160.8,42 155.3,74 C151,60 137,52 117.9,52 C98.8,52 84.8,60 80.5,74 Z" fill="{HAIRB}"/></g>',
  f'  <g id="ear_l">{earL_out}{earL_in}</g>', f'  <g id="ear_r">{earR_out}{earR_in}</g>',
  f'  <g id="face">{face}</g>',
  f'  <g id="blush_l"><ellipse cx="95.5" cy="79.5" rx="5.2" ry="3" fill="{BLUSH}" opacity="0.55"/></g>',
  f'  <g id="blush_r"><ellipse cx="140.3" cy="79.5" rx="5.2" ry="3" fill="{BLUSH}" opacity="0.55"/></g>',
  "  " + eyeLg, "  " + eyeRg, "  " + irisLg, "  " + irisRg,
  f'  <g id="brow_l">{browL}</g>', f'  <g id="brow_r">{browR}</g>',
  f'  <g id="nose"><g id="nose_front">{nose}</g><g id="nose_side"><path d="M117.6,68.5 C120.6,71.6 124.9,75.6 124.1,77.9 C123.3,79.8 119.6,79.6 117.2,78.9 C118.6,77.9 119.2,76.6 118.9,75.2 Z" fill="{BLUSH}"/></g><g id="nose_side_l"><path d="M118.1,68.5 C115.1,71.6 110.8,75.6 111.6,77.9 C112.4,79.8 116.1,79.6 118.5,78.9 C117.1,77.9 116.5,76.6 116.8,75.2 Z" fill="{BLUSH}"/></g></g>',
  '  <g id="mouth">' + "".join(els) + '</g>',
  f'  <g id="hair_front">{hair}</g>',
  '</g>\n    '])
out = svg[:a] + head + svg[b:]
ts = ("// F1-F3 demo character (owner 2026-12-12: \"use better art\"): the base character (baseCharacter.ts) with its head split into named face\n"
      "// layers - hair back / front, ears, face, blush, eyes (white + lid), irises, brows, nose (front + side drawings), mouth (the smile + the\n"
      "// 12 lip-sync mouths as its elements). Made by a script from baseCharacter.ts + faceSets.json (do not edit by hand).\n"
      "export const LAYERED_CHARACTER_SVG = `" + out + "`;\n")
open(root + "/src/data/layeredCharacter.ts", "w").write(ts)
print(len(ts))
