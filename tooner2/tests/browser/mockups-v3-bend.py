# V3 mockup (TOONER2_FEATURE_PLAN.md section 9 item 2, "Bend & mesh"): the Character Editor's step 5 with the part row, the bend zone
# handles, the bend shape presets, mesh points, test bend; under it today's bend (pinched elbow) next to the V3 bend (round, same width).
# Reuses the helpers of mockups-character-v2.py. python3 mockups-v3-bend.py -> m9.html (render at 1600 x 1300)
import os, math
SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mockups-character-v2.py')
code = open(SRC).read(); exec(code[:code.index('# ---------------- 1 Import')])

def arm(ox, oy, L1, L2, ang, zone, width, rows_out, rows_in, cols, wfn=lambda t: 1.0, show_mesh=True, col="#e0574f"):
    a = math.radians(ang)
    def arc(s):
        if abs(a) < 1e-6: return (ox, oy + L1 - zone + s, 0.0)
        R = 2 * zone / a; th = s / R
        return (ox + R - R * math.cos(th), oy + L1 - zone + R * math.sin(th), th)
    def cl(t):
        z0, z1 = L1 - zone, L1 + zone
        if t <= z0: return (ox, oy + t, 0.0)
        if t >= z1: px, py, th = arc(z1 - z0); d = t - z1; return (px + math.sin(th) * d, py + math.cos(th) * d, th)
        return arc(t - z0)
    T = L1 + L2; ts = []
    for i in range(rows_out + 1): ts.append((L1 - zone) * i / rows_out)
    for i in range(1, rows_in): ts.append(L1 - zone + 2 * zone * i / rows_in)
    for i in range(rows_out + 1): ts.append(L1 + zone + (T - L1 - zone) * i / rows_out)
    ts = sorted(set(round(t, 3) for t in ts))
    def P(t, u):
        x, y, th = cl(t); nx, ny = math.cos(th), -math.sin(th); w = width * wfn(t)
        return (x + nx * u * w, y + ny * u * w)
    fine = [T * i / 120 for i in range(121)]
    shape = 'M ' + ' L '.join(f'{x:.1f} {y:.1f}' for x, y in [P(t, -1) for t in fine] + [P(t, 1) for t in fine][::-1]) + ' Z'
    mesh = ''
    if show_mesh:
        for t in ts:
            p, q = P(t, -1), P(t, 1); inz = L1 - zone - 0.01 <= t <= L1 + zone + 0.01
            mesh += f'<line x1="{p[0]:.1f}" y1="{p[1]:.1f}" x2="{q[0]:.1f}" y2="{q[1]:.1f}" stroke="{"#00e6b4" if inz else "#00e6b488"}" stroke-width="{1.4 if inz else 1}"/>'
        for j in range(cols + 1):
            u = -1 + 2 * j / cols; mesh += '<polyline fill="none" stroke="#00e6b499" stroke-width="1" points="' + ' '.join(f'{x:.1f},{y:.1f}' for x, y in [P(t, u) for t in ts]) + '"/>'
    hz = [P(L1 - zone, -1.6), P(L1 - zone, 1.6), P(L1 + zone, -1.6), P(L1 + zone, 1.6)]
    handles = ''.join(f'<line x1="{p[0]:.1f}" y1="{p[1]:.1f}" x2="{q[0]:.1f}" y2="{q[1]:.1f}" stroke="#ffd23f" stroke-width="4" stroke-linecap="round"/>' for p, q in [(hz[0], hz[1]), (hz[2], hz[3])])
    ex, ey = ox + math.sin(a) * L2, oy + L1 + math.cos(a) * L2
    bones = f'<line x1="{ox}" y1="{oy}" x2="{ox}" y2="{oy+L1}" stroke="#ff7a45" stroke-width="4" stroke-linecap="round" opacity=".9"/><line x1="{ox}" y1="{oy+L1}" x2="{ex:.1f}" y2="{ey:.1f}" stroke="#ff7a45" stroke-width="4" stroke-linecap="round" opacity=".9"/><circle cx="{ox}" cy="{oy+L1}" r="6" fill="#1c1c24" stroke="#ffd23f" stroke-width="2.5"/>'
    end = cl(T)
    return f'<path d="{shape}" fill="{col}" stroke="#1c1c24" stroke-width="5" stroke-linejoin="round"/>', mesh, handles, bones, (end[0], end[1])

shape, mesh, handles, bl, (ex, ey) = arm(300, 60, 170, 160, -70, 55, 34, 2, 8, 4)
PARTS = [("arm_r", "bends · Upper arm + Forearm", True, True), ("arm_l", "bends", True, False), ("leg_r", "bends", True, False), ("leg_l", "bends", True, False),
         ("torso", "rigid", False, False), ("head", "rigid", False, False), ("hand_r", "rigid", False, False), ("scarf", "rigid", False, False)]
slots = '<div style="grid-column:1/3;display:flex;gap:8px;padding:8px 14px;border-bottom:1px solid var(--line);align-items:stretch">' + '<span class="dim" style="writing-mode:vertical-rl;transform:rotate(180deg);font-weight:700;letter-spacing:.08em">PARTS</span>' + ''.join(
    f'<div style="flex:0 0 118px;border-radius:8px;padding:6px;display:flex;flex-direction:column;align-items:center;gap:2px;background:{"#1f3550" if on else "#1a1a1f"};border:{"2px solid var(--accent)" if on else "1px solid var(--line)"};opacity:{1 if bend else .6}">{thumb(n) if n in VB else ""}<b style="font-size:11px">{n}</b><i style="font-style:normal;font-size:10px;color:{"#5fd36f" if bend else "var(--dim)"}">{"✓ " + s if bend else s + " · ＋ make it bend"}</i></div>'
    for n, s, bend, on in PARTS) + '</div>'
css = '.win{grid-template-rows:44px 56px 112px 1fr 52px !important;height:944px}'
presets = ''.join(f'<div class="card" style="padding:6px;align-items:center;gap:3px;{"border:2px solid var(--accent);background:#1e2633" if on else ""}"><svg width="70" height="46"><path d="{d}" fill="none" stroke="#e0574f" stroke-width="9" stroke-linecap="round" stroke-linejoin="{lj}"/></svg><b style="font-size:11.5px">{n}</b></div>'
                  for n, d, lj, on in [("Elbow", "M14 6 L14 34 L60 34", "miter", False), ("Round", "M14 6 L14 22 Q14 36 28 36 L60 36", "round", True), ("Rubber", "M12 6 Q12 40 60 38", "round", False)])
row = lambda l, p, v, hov=False: f'<div class="row{" hover" if hov else ""}"><span>{l}</span><div class="sv"><div class="slider"><i style="width:{p}%"></i><b style="left:{p-2}%"></b></div><em>{v}</em></div></div>'
b9 = f'''<style>{css}</style><div class="win">{title("hero · arm_r")}{steps(4,{0,1,2,3})}{slots}
<div class="stage"><svg viewBox="40 20 560 440" style="position:absolute;left:0;top:0;width:100%;height:100%">{shape}{mesh}{bl}{handles}
 <circle cx="{ex:.1f}" cy="{ey:.1f}" r="22" fill="#f4d5be" stroke="#1c1c24" stroke-width="5"/></svg>
 <div class="tools"><span class="on" title="Zone handles">⇕</span><span title="Test pose">🦴</span></div>
 <div class="vbar"><span class="btn sm">−</span><b>100%</b><span class="btn sm">+</span><span class="btn sm">⤢ Fit</span><span class="btn sm pri">▦ Mesh</span></div>
 <div class="tag" style="left:600px;top:150px">Yellow bars = where the bend starts and ends: drag them along the arm. Outside them the arm is rigid (no extra points)</div>
 <div class="tag" style="left:620px;top:400px">Inside the zone the arm curves round the joint and keeps its width: no pinch</div>
 <div style="position:absolute;left:50%;top:10px;transform:translateX(-50%);display:flex;gap:10px;align-items:center;padding:6px 12px;background:#202128ee;border:1px solid var(--line);border-radius:8px;width:470px"><b style="white-space:nowrap">Test bend</b><div class="slider" style="flex:1"><i style="width:60%"></i><b style="left:58%"></b></div><em style="font-style:normal">70°</em><span class="btn sm">▶ Wave</span><span class="btn sm">↺</span></div></div>
<div class="side">
 <div class="card"><h4>arm_r <span class="dim small" style="font-weight:500">Upper arm R ● Forearm R</span></h4><div style="display:flex;gap:6px"><span class="btn sm pri">Bends</span><span class="btn sm">Rigid</span></div></div>
 <div class="card"><h4>Bend shape</h4><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">{presets}</div></div>
 <div class="card"><h4>Bend zone <span class="dim small" style="font-weight:500">elbow</span></h4>{row("Above joint",35,"35%")}{row("Below joint",35,"35%",True)}{row("Smoothness",80,"0.80")}{row("Keep thickness",100,"100%")}</div>
 <div class="card"><h4>Mesh points</h4>{row("In the bend",70,"8")}{row("Elsewhere",20,"2")}{row("Across",40,"4")}<label class="chk"><i>✓</i> Show the mesh on the canvas too</label><span class="btn sm">Copy to every bending part</span></div>
</div>
{foot('<span class="dim">arm_r · bends over Upper arm R + Forearm R · a part over 3 bones: click a joint ● to pick which bend you set</span>')}</div>'''
# today vs V3, under the window
s_old, _, _, bo, (ox1, oy1) = arm(120, 20, 120, 110, -90, 14, 30, 1, 1, 1, wfn=lambda t: 1 - 0.55 * math.exp(-((t - 120) / 22) ** 2), show_mesh=False)
s_new, _, _, bn, (ox2, oy2) = arm(120, 20, 120, 110, -90, 42, 30, 1, 1, 1, show_mesh=False)
cmp = f'''<div style="position:absolute;left:24px;top:990px;right:24px;display:grid;grid-template-columns:1fr 1fr;gap:20px">
<div class="card" style="align-items:center"><h4 style="align-self:flex-start">Today: weights blend the whole arm</h4><svg viewBox="-30 0 240 190" width="300" height="236" style="background:#ece6d8;border-radius:8px">{s_old}{bo}<circle cx="{ox1:.1f}" cy="{oy1:.1f}" r="18" fill="#f4d5be" stroke="#1c1c24" stroke-width="4"/></svg><div class="dim">The elbow pinches thin, and the softening spreads along the whole limb.</div></div>
<div class="card" style="align-items:center"><h4 style="align-self:flex-start">V3: bend zone + curve</h4><svg viewBox="-30 0 240 190" width="300" height="236" style="background:#ece6d8;border-radius:8px">{s_new}{bn}<circle cx="{ox2:.1f}" cy="{oy2:.1f}" r="18" fill="#f4d5be" stroke="#1c1c24" stroke-width="4"/></svg><div class="dim">Round elbow, same width all the way; the hand still sits exactly on the forearm's end.</div></div></div>'''
open('m9.html', 'w').write(page(b9 + cmp, 1600, 1300))
print('ok')
