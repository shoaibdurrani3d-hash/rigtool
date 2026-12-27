# V4 mockup (TOONER2_FEATURE_PLAN.md section 9, "V4 360 views + turn widgets"): the Character Editor's step 6 (body views by turn x
# up / level / down, the base model's outline behind, per part per view move / scale / turn / hide, the drawing in this view, layer
# order) and, under it, the canvas: the body turn widget next to the selected character + the Object mode card, the head's own widget.
# Reuses the helpers of mockups-character-v2.py. python3 mockups-v4-views.py -> m10.html (render at 1600 x 1480)
import os
SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mockups-character-v2.py')
code = open(SRC).read(); exec(code[:code.index('# ---------------- 1 Import')])

COLS = [('Side L', 270), ('¾ L', 315), ('Front', 0), ('¾ R', 45), ('Side R', 90)]
def grid(cur=(1, 3), set_=((1, 0), (1, 2), (1, 4), (0, 2), (1, 3)), w=290, h=196, labels=True, r=12, sx=52, sy=48, x0=46, y0=40):
    g = ''
    for ri, rn in enumerate(['Up', 'Level', 'Down']):
        for ci, _ in enumerate(COLS):
            x, y = x0 + ci * sx, y0 + ri * sy; on = (ri, ci) == cur; st = (ri, ci) in set_
            g += f'<circle cx="{x}" cy="{y}" r="{r}" fill="{"#ffd23f" if on else ("#4c9dff" if st else "#2e2e35")}" stroke="#d9d9e0" stroke-width="1.3"/>'
        if labels: g += f'<text x="4" y="{y0 + 4 + ri * sy}" font-size="10" fill="#9b9dab">{rn}</text>'
    if labels:
        for ci, (l, _) in enumerate(COLS): g += f'<text x="{x0 + ci * sx}" y="{y0 + 2 * sy + 30}" font-size="10" fill="#9b9dab" text-anchor="middle">{l}</text>'
    return f'<svg width="{w}" height="{h}" style="background:#16171b;border-radius:8px">{g}</svg>'
# the character turned ¾ R: parts shifted (the arm_r moved in this view = dashed box)
three = ''.join(f'<g transform="translate({dx},0)">{G[n]}</g>' for n, dx in [('leg_r', 8), ('leg_l', -6), ('foot_r', 14), ('foot_l', 8), ('arm_r', 22), ('torso', 0), ('hand_r', 22), ('scarf', 10), ('arm_l', -26), ('hand_l', -28)])
ghost = f'<g opacity=".5" fill="none" stroke="#7a7a86" stroke-width="2" stroke-dasharray="5 4">' + ''.join(f'<g style="fill:none">{G[n]}</g>' for n in ['leg_r', 'leg_l', 'arm_r', 'torso', 'arm_l', 'hand_r', 'hand_l']) + '</g>'
ghost = ghost.replace('fill="#', 'data-f="#')      # outlines only
row = lambda l, p, v, hov=False: f'<div class="row{" hover" if hov else ""}"><span>{l}</span><div class="sv"><div class="slider"><i style="width:{p}%"></i><b style="left:{p-2}%"></b></div><em>{v}</em></div></div>'
b10 = f'''<div class="win" style="height:900px">{title("hero · body views")}{steps(5,{0,1,2,3,4})}
<div class="stage"><svg viewBox="60 -10 280 420" style="position:absolute;left:50%;top:14px;transform:translateX(-50%);height:610px">{ghost}<g opacity=".35">{G["head"]}</g>{three}
<rect x="114" y="100" width="44" height="140" fill="none" stroke="#4c9dff" stroke-width="2" stroke-dasharray="5 3"/></svg>
 <div class="tools"><span class="on" title="Move a part in this view">⤢</span><span title="Hide / show a part in this view">👁</span><span title="Test pose">🦴</span></div>
 <div class="tag" style="left:620px;top:40px">The base model (front, level) as a dashed outline behind: what you change in this view is easy to see</div>
 <div class="tag" style="left:620px;top:120px">🔒 The head is not here: it has its own rig and turn widget (Face rig)</div>
 <div class="tag" style="left:110px;top:520px">Drag a part = move it in THIS view only (¾ R, level). Views you did not set blend from their neighbours</div></div>
<div class="side">
 <div class="card"><h4>Body view <span class="dim small" style="font-weight:500">¾ R · level</span></h4>{grid()}
  <div style="display:flex;gap:6px;flex-wrap:wrap"><span class="btn sm">⟲ Back half</span><span class="btn sm">⇋ Mirror to ¾ L</span><span class="btn sm">→ Copy to neighbours</span></div>
  <div class="dim small">Yellow = this view · blue = has its own settings · grey = blends from its neighbours</div></div>
 <div class="card"><h4>arm_r <span class="dim small" style="font-weight:500">in ¾ R · level</span></h4>
  <div class="row"><span>Move</span><span style="display:flex;gap:6px"><span class="btn sm">x 22</span><span class="btn sm">y 0</span></span></div>{row("Scale",50,"100%",True)}{row("Turn",50,"0°")}
  <div style="display:flex;gap:6px"><span class="btn sm">👁 Hide here</span><span class="btn sm">↺ Reset this view</span></div></div>
 <div class="card"><h4>Drawing in this view</h4><div class="dim small">Front ✓ · ¾ ✓ · Side ✓ · ¾ back - · Back -</div>
  <div style="display:flex;gap:6px;flex-wrap:wrap"><span class="btn sm">✎ Own drawing here</span><span class="btn sm">🎨 Views studio…</span></div></div>
 <div class="card"><h4>Layer in this view</h4><div style="display:flex;gap:6px"><span class="btn sm">▲ To front</span><span class="btn sm">▼ To back</span></div></div>
</div>
{foot('<span class="dim">arm_r · ¾ R · level · drag a part to move it in this view</span>', '<span class="btn">Cancel</span><span class="btn">◀ Back</span><span class="btn pri">Done ✓</span>')}</div>'''
# the canvas: body widget next to the selected character, head widget (one row: the face rig's own turn), the Object mode card
char = ''.join(G[n] for n in ORDER)
widget = f'''<div style="position:absolute;left:820px;top:1020px;width:300px;background:#202128;border:1px solid var(--line);border-radius:10px;padding:8px 10px;box-shadow:0 10px 30px #0008">
 <div style="display:flex;align-items:center;gap:6px;font-weight:700">Body turn <span class="dim small" style="font-weight:500">drag the dot · keys at the playhead</span><span class="btn sm" style="margin-left:auto">⟲ Back</span></div>{grid(w=280, h=170, sx=50, sy=42, x0=48, y0=28, r=10)}</div>'''
head = f'''<div style="position:absolute;left:820px;top:1230px;width:300px;background:#202128;border:1px solid var(--line);border-radius:10px;padding:8px 10px;box-shadow:0 10px 30px #0008">
 <div style="font-weight:700">Head turn <span class="dim small" style="font-weight:500">Face rig · its own view</span></div>
 <svg width="280" height="44">{''.join(f'<circle cx="{48 + i * 50}" cy="20" r="10" fill="{"#ffd23f" if i == 1 else "#2e2e35"}" stroke="#d9d9e0" stroke-width="1.3"/>' for i in range(5))}</svg>
 <div class="dim small">One row now (Side L … Side R); up / down for the head comes with the head-turn drawings (plan D5)</div></div>'''
objcard = f'''<div style="position:absolute;left:24px;top:1000px;width:300px;display:flex;flex-direction:column;gap:10px">
 <div class="seg" style="display:grid;grid-template-columns:repeat(4,1fr)"><span class="on">⬚ Object</span><span>✎ Edit</span><span>🦴 Pose</span><span>🙂 Face</span></div>
 <div class="card"><h4>Turn</h4>{grid(w=276, h=170, sx=50, sy=42, x0=46, y0=28, r=10)}<div style="display:flex;gap:6px"><span class="btn sm">⟲ Back half</span><span class="btn sm">⟳ Turntable preview</span></div><div class="dim small">The same widget is on the canvas next to the character</div></div></div>'''
canvas = f'''<div style="position:absolute;left:344px;top:990px;width:1232px;height:470px;background:#ece6d8;border-radius:10px;overflow:hidden"><svg viewBox="40 -20 360 440" style="position:absolute;left:150px;top:10px;height:450px"><g transform="translate(200,0) scale(1) translate(-200,0)">{three}{G["head"]}</g><rect x="110" y="-6" width="182" height="418" fill="none" stroke="#ffd23f" stroke-width="2.5"/></svg>
 <div class="tag" style="left:20px;top:16px">Object mode, character selected: its turn widget sits next to it (drag between dots = in-between views)</div></div>'''
body = f'<div style="position:absolute;left:24px;top:16px;font-size:20px;font-weight:700">V4 · 360 views (editor step 6) + turn widgets on the canvas</div><div style="position:absolute;left:0;top:30px">{b10}</div>{canvas}{objcard}{widget.replace("left:820px", "left:1180px")}{head.replace("left:820px", "left:1180px")}'
open('m10.html', 'w').write(page(body, 1600, 1480))
print('ok')
