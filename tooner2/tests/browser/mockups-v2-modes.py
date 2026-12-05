# V2 mockup (TOONER2_FEATURE_PLAN.md section 9 item 3-5): Character mode split into Object / Edit / Pose, each with ONLY its own tools
# on the left and its own cards on the right. Reuses the helpers of mockups-character-v2.py (run in a scratch folder: it writes m*.html).
# python3 mockups-v2-modes.py  -> m8.html (render with Playwright at 1600 x 1240)
import os
SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mockups-character-v2.py')
code = open(SRC).read(); exec(code[:code.index('# ---------------- 1 Import')])
exec(code[code.index('def bonesvg'):code.index('b2=f')]) if 'bones=' not in code[:code.index('def bonesvg')] else None
pre = code[code.index('# ---------------- 2 Skeleton'):code.index('b2=f')]; exec(pre)

CSS2 = '''
.col{display:flex;flex-direction:column;gap:10px}
.app{display:grid;grid-template-columns:132px 1fr;gap:0;background:var(--panel);border:1px solid var(--line);border-radius:8px;overflow:hidden}
.lt{display:flex;flex-direction:column;gap:3px;padding:6px;border-right:1px solid var(--line)} .lt span{display:flex;justify-content:space-between;padding:3px 7px;border-radius:4px;background:var(--panel2);border:1px solid var(--line);font-size:11.5px} .lt span.on{background:var(--accent);border-color:var(--accent);color:#fff} .lt span i{font-style:normal;color:var(--faint)} .lt span.on i{color:#dfefff}
.lt b{font-size:10px;color:var(--dim);letter-spacing:.06em;margin:4px 2px 0}
.cv{background:#ece6d8;display:flex;align-items:center;justify-content:center;position:relative}
.sp{display:flex;flex-direction:column;gap:9px}
.modes{display:grid;grid-template-columns:1fr 1fr 1fr 64px;gap:4px} .modes span{text-align:center;padding:6px 0;border-radius:6px;background:var(--panel2);border:1px solid var(--line);font-weight:700;font-size:12.5px} .modes span.on{background:var(--accent);border-color:var(--accent);color:#fff}
.chips{display:flex;flex-wrap:wrap;gap:4px} .chips span{padding:2px 8px;border-radius:5px;background:var(--panel2);border:1px solid var(--line);font-size:11.5px} .chips span.on{border-color:var(--accent);background:#1e2c40;color:#fff}
.g2{display:grid;grid-template-columns:1fr 1fr;gap:5px} .g4{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}
.ex{display:flex;justify-content:space-between;align-items:center;padding:5px 9px;border-radius:6px;background:var(--panel2);border:1px solid var(--line);font-weight:600}
.k{font-style:normal;color:var(--faint);font-size:11px}
.gone{background:#2a1d20;border:1px solid #5a3038;border-radius:8px;padding:10px 14px;line-height:1.6}
.gone b{color:#ffb8b8}
'''
def tools(lst, on):
    return '<div class="lt"><b>TOOLS</b>' + ''.join(f'<span class="{"on" if n == on else ""}">{n}<i>{k}</i></span>' for n, k in lst) + '</div>'
def row(l, r): return f'<div class="row"><span>{l}</span>{r}</div>'
def sl(p, v): return f'<div class="sv"><div class="slider"><i style="width:{p}%"></i><b style="left:{p - 4}%"></b></div><em>{v}</em></div>'
def modes(on): return '<div class="modes">' + ''.join(f'<span class="{"on" if m == on else ""}">{ic} {m}</span>' for m, ic in [("Object", "⬚"), ("Edit", "✎"), ("Pose", "🦴")]) + '<span>🙂 Face</span></div>'
def app(tl, canvas): return f'<div class="app">{tl}<div class="cv">{canvas}</div></div>'

objc = f'<svg viewBox="60 -20 380 440" width="300" height="350"><g>{art}</g><rect x="112" y="-4" width="176" height="414" fill="none" stroke="#ffd23f" stroke-width="2.5"/></svg>'
edc = f'<svg viewBox="60 -20 380 440" width="300" height="350"><g opacity=".25">{art}</g>{G["torso"]}<rect x="146" y="96" width="108" height="112" rx="22" fill="none" stroke="#4c9dff" stroke-width="1.5"/>' + ''.join(f'<rect x="{x-3}" y="{y-3}" width="6" height="6" fill="#fff" stroke="#4c9dff" stroke-width="1.5"/>' for x, y in [(168, 96), (232, 96), (254, 118), (254, 186), (232, 208), (168, 208), (146, 186), (146, 118)]) + '</svg>'
poc = f'<svg viewBox="60 -20 380 440" width="300" height="350"><g opacity=".9">{art}</g>{bonesvg(sel=4, w=3)}<circle cx="134" cy="252" r="8" fill="none" stroke="#ff7a45" stroke-width="2.5"/><circle cx="266" cy="252" r="8" fill="none" stroke="#3d9bff" stroke-width="2.5"/><rect x="194" y="194" width="12" height="12" fill="#fff" stroke="#1c1c24" stroke-width="2"/></svg>'

VIEWS = ['Front', '¾ R', 'Side R', '¾ back R', 'Back', '¾ back L', 'Side L', '¾ L']
obj = f'''{app(tools([("Select", "V"), ("Stage (3D)", "G"), ("Free transform", "Q")], "Select"), objc)}
<div class="sp">{modes("Object")}
<div class="ex">▶ Examples <span class="k">17 ▾</span></div>
<div class="card"><h4>hero</h4>{row("Size", sl(50, "100%"))}{row("Opacity", sl(94, "100"))}
<div class="g2"><span class="btn pri">🦴 Character Editor…</span><span class="btn">＋ New character…</span></div></div>
<div class="card"><h4>Turn <span class="dim small" style="font-weight:500">until the V4 turn widget</span></h4>{row("View", sl(0, "0°"))}<div class="chips">{"".join(f'<span class="{"on" if v == "Front" else ""}">{v}</span>' for v in VIEWS)}</div></div>
<div class="card"><h4>Props in hands</h4><div class="g2"><span class="btn sm">☕ Cup</span><span class="btn sm">⚔ Sword</span><span class="btn sm">🧹 Broom</span><span class="btn sm">＋ Your object…</span></div></div>
<div class="card"><h4>Character</h4><div class="g2"><span class="btn sm">Copy (Alt + drag)</span><span class="btn sm" style="color:#ffb8b8">Remove skeleton</span></div></div></div>'''

ed = f'''{app(tools([("Edit points", "D"), ("Pen", "P"), ("Curve pen", "⇧P"), ("Freehand", "N"), ("Brush", "⇧B"), ("Rectangle", "R"), ("Ellipse", "E"), ("Polygon", "Y"), ("Star", "S"), ("+ Point", "⇧="), ("− Point", "⇧-"), ("Liquify", "⇧Q"), ("Gradient", "⇧G"), ("Free transform", "Q")], "Edit points"), edc)}
<div class="sp">{modes("Edit")}
<div class="card"><h4>Part</h4><div class="chips">{"".join(f'<span class="{"on" if n == "torso" else ""}">{n}</span>' for n in ["head", "torso", "arm_r", "arm_l", "hand_r", "hand_l", "leg_r", "leg_l", "foot_r", "foot_l", "scarf"])}</div><div class="dim small">Click a part on the canvas or here; the others fade. What you draw now goes INTO this part.</div></div>
<div class="card"><h4>Look of torso</h4>{row("Fill", '<span class="btn" style="justify-content:flex-start"><i style="width:12px;height:12px;background:#e0574f;border-radius:2px"></i> #E0574F</span>')}{row("Line", '<span class="btn" style="justify-content:flex-start">3 px · #1C1C24</span>')}<span class="btn sm">🖼 Picture into the shape…</span></div>
<div class="card"><h4>torso in this view <span class="dim small" style="font-weight:500">Front</span></h4><div class="g2"><span class="btn sm">✎ Own drawing here</span><span class="btn sm">👁 Hide in this view</span></div>{row("Shape set", '<div class="chips"><span class="on">normal</span><span>＋ new</span></div>')}{row("Between views", '<span class="btn sm">Morph ▾</span>')}<span class="btn sm">🎨 Views studio…</span></div></div>'''

po = f'''{app(tools([("Pose", "B"), ("Stage (3D)", "G")], "Pose"), poc)}
<div class="sp">{modes("Pose")}
<div class="card"><h4>Pose</h4><div class="g2"><span class="btn pri">◆ Key pose</span><span class="btn">↺ Rest pose</span><span class="btn">⇋ Mirror</span><span class="btn">Auto-key ○</span></div><span class="btn sm">📍 Unpin all</span></div>
<div class="card"><h4>Forearm R</h4>{row("Turn", '<span class="btn" style="justify-content:flex-start">-35° ◆</span>')}{row("Forward / back", sl(60, "20"))}{row("Toward front", sl(50, "0"))}<div class="dim small">Bone setup (name, role, side, limits, lock, IK) is in 🦴 Character Editor › IK / FK.</div></div>
<div class="card"><h4>Turn presets</h4><div class="g2"><span class="btn sm">↻ Right 90°</span><span class="btn sm">↺ Left 90°</span><span class="btn sm">Around 180°</span><span class="btn sm">Full 360°</span></div></div>
<div class="card"><h4>Pose & animation library <span class="dim small" style="font-weight:500">665 · 164</span></h4><div class="seg"><span class="on">Poses</span><span>Animations</span></div><div class="g4">{"".join('<div style="height:40px;background:#f4f1ea;border-radius:4px"></div>' for _ in range(8))}</div></div>
<div class="card"><h4>3D stage & timing <span class="dim small" style="font-weight:500">▸</span></h4></div></div>'''

cols = ''
for m, d, body in [("Object", "Click = the whole character. No bones shown.", obj), ("Edit", "One part at a time; the other parts fade.", ed), ("Pose", "Bones, IK handles, keys, library, stage.", po)]:
    cols += f'<div class="col"><div style="font-size:17px;font-weight:700">{m} mode</div><div class="dim" style="min-height:18px">{d}</div>{body}</div>'
gone = '''<div class="gone"><b>Removed from the Character sidebar</b> (they live in the Character Editor now, or were duplicates):
the Build & rig / Poses & animation tabs (→ the 3 modes) · tools Fit joints (J), Add bones (K) and Bind parts to nearest (→ editor ② / ③) ·
bone name / role / side / limits / lock / delete in the Pose card (→ editor ④) · the long Examples list (→ one "▶ Examples" menu) ·
the Draw section (its tools → Edit mode's tool strip).<br><b>Keys:</b> Tab = Object ↔ Edit · Ctrl+Tab = Pose · the Face rig keeps its own 🙂 button.</div>'''
body = f'<div style="position:absolute;left:24px;top:16px;right:24px;display:flex;flex-direction:column;gap:12px"><div style="font-size:20px;font-weight:700">V2 · Character mode: Object · Edit · Pose <span class="dim" style="font-size:13px;font-weight:500">— each mode shows only its own tools (left) and cards (right)</span></div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:22px">{cols}</div>{gone}</div>'
open('m8.html', 'w').write(page(body, 1600, 1240).replace('</style>', CSS2 + '</style>'))
print('ok')
