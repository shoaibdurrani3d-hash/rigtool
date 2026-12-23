import json, re
V = json.load(open('views.json'))
VB = "-170 -420 340 440"
def fig(name, i, w, h, extra=""):
    return f'<svg viewBox="{VB}" width="{w}" height="{h}">{V[name][i]}{extra}</svg>'
# handles on Theo's right arm at 45
g = V['Theo'][1]
m = re.search(r'<g data-part="Arm R">(.*?)</g>', g, re.S)
pts = [(float(a), float(b)) for a, b in re.findall(r'[ML](-?\d+\.?\d*) (-?\d+\.?\d*)', m.group(1))] if m else []
pts = pts[::max(1, len(pts)//14)][:14]
handles = "".join(f'<rect x="{x-5}" y="{y-5}" width="10" height="10" fill="#fff" stroke="#2f7bff" stroke-width="2.5"/>' for x, y in pts)
ANG = ["0°", "45°", "90°", "135°", "180°"]
sliders = [("Height", .55), ("Heads tall", .4), ("Thin ↔ Heavy", .3), ("Muscle", .62), ("Belly", .15), ("Shoulders", .58), ("Hips", .42), ("Arm length", .5), ("Leg length", .66), ("Neck", .35)]
def slider(n, v): return f'<div class="sl"><div class="sln"><span>{n}</span><b>{int(v*100)}</b></div><div class="trk"><i style="width:{v*100}%"></i><em style="left:{v*100}%"></em></div></div>'
bases = [("Theo", "Man · stylised"), ("Lena", "Woman · stylised"), ("Big Mo", "Retro · heavy"), ("Nico", "TV flat · kid")]
basecards = "".join(f'<div class="card{" on" if i==0 else ""}">{fig(n,0,110,140)}<div class="cn">{n}</div><div class="cs">{s}</div></div>' for i,(n,s) in enumerate(bases))
basecards += '<div class="card ph"><div class="phb">+</div><div class="cn">Your reference bodies</div><div class="cs">drawn 1:1 (B1)</div></div><div class="card ph"><div class="phb">⇪</div><div class="cn">Import</div><div class="cs">SVG / PSD parts</div></div>'
parts = [("Hands", ["Cartoon", "Realistic", "Mitten", "Claw", "Glove"]), ("Feet & shoes", ["Sneaker", "Boot", "Sandal", "Bare", "Heel"]), ("Tops", ["Tee", "Shirt", "Hoodie", "Thobe", "Jacket"]), ("Bottoms", ["Shorts", "Jeans", "Skirt", "Dress", "Shalwar"])]
partrows = "".join(f'<div class="pr"><div class="prn">{c}</div>' + "".join(f'<div class="pt{" on" if j==0 else ""}"><div class="ptb"></div>{x}</div>' for j,x in enumerate(xs)) + '</div>' for c, xs in parts)
plist = ["Head (360 Head)", "Neck", "Torso", "Upper arm R", "Forearm R", "Hand R", "Upper arm L", "Forearm L", "Hand L", "Hips", "Thigh R", "Shin R", "Foot R", "Thigh L", "Shin L", "Foot L"]
state = ["d","d","d","e","g","g","d","d","d","d","d","g","d","d","d","d"]
plhtml = "".join(f'<div class="pl{" on" if n=="Upper arm R" else ""}"><span class="dot {s}"></span>{n}</div>' for n, s in zip(plist, state))
strip = "".join(f'<div class="an{" on" if i==1 else ""}">{fig("Theo",i,96,120)}<div class="al">{a} <span class="dot {["d","e","g","g","d"][i]}"></span></div></div>' for i,a in enumerate(ANG))
turn = "".join(f'<div class="tv">{fig("Theo",i,150,190)}<div class="al">{a}</div></div>' for i,a in enumerate(ANG))
html = f'''<!doctype html><html><head><meta charset="utf-8"><style>
body{{margin:0;background:#15161a;font:14px/1.35 Inter,Segoe UI,Arial,sans-serif;color:#e8e8ec}}
.wrap{{width:1720px;padding:28px}} h1{{font-size:26px;margin:0 0 4px}} .sub{{color:#9aa0ab;margin-bottom:18px}}
.flow{{display:flex;gap:10px;margin-bottom:22px}} .st{{flex:1;background:#23252c;border:1px solid #33363f;border-radius:10px;padding:10px 12px}} .st b{{display:block;font-size:15px;color:#fff}} .st span{{color:#9aa0ab;font-size:12.5px}}
.st.on{{border-color:#2f7bff;box-shadow:0 0 0 1px #2f7bff inset}}
.win{{background:#1d1f25;border:1px solid #33363f;border-radius:12px;margin-bottom:26px;overflow:hidden}}
.tb{{background:#262931;padding:10px 14px;display:flex;align-items:center;gap:10px;border-bottom:1px solid #33363f}} .tb b{{font-size:16px}} .tb .tag{{background:#2f7bff;color:#fff;border-radius:6px;padding:2px 8px;font-size:12px}} .tb .r{{margin-left:auto;display:flex;gap:8px}} .btn{{background:#30343d;border:1px solid #444955;border-radius:7px;padding:5px 10px;font-size:13px}} .btn.p{{background:#2f7bff;border-color:#2f7bff}}
.cols{{display:flex}} .left{{width:300px;border-right:1px solid #33363f;padding:12px}} .mid{{flex:1;padding:14px;background:#e9e3d6;color:#222;position:relative}} .right{{width:340px;border-left:1px solid #33363f;padding:12px}}
.h{{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#8d93a0;margin:4px 0 8px}}
.grid{{display:grid;grid-template-columns:1fr 1fr;gap:8px}} .card{{background:#ece6d8;border-radius:9px;text-align:center;padding:4px 4px 6px;color:#222;border:2px solid transparent}} .card.on{{border-color:#2f7bff}} .cn{{font-weight:600;font-size:13px}} .cs{{font-size:11px;color:#6b6f78}}
.card.ph{{background:#2a2d35;color:#ccc;border:2px dashed #4b505c;display:flex;flex-direction:column;justify-content:center;min-height:170px}} .card.ph .cs{{color:#8d93a0}} .phb{{font-size:34px;color:#7c8290}}
.big{{display:flex;justify-content:center}} .angbar{{display:flex;gap:6px;justify-content:center;margin-top:6px}} .ab{{background:#fff;border:1px solid #c9c2b2;border-radius:6px;padding:3px 9px;font-size:12px}} .ab.on{{background:#2f7bff;color:#fff;border-color:#2f7bff}}
.note{{position:absolute;background:#fffbe6;border:1px solid #e0c96a;color:#4a3d00;border-radius:8px;padding:6px 9px;font-size:12.5px;max-width:230px;box-shadow:0 2px 6px rgba(0,0,0,.15)}}
.sl{{margin-bottom:9px}} .sln{{display:flex;justify-content:space-between;font-size:13px}} .sln b{{color:#9fc1ff;font-weight:600}} .trk{{height:6px;background:#3a3e48;border-radius:3px;position:relative;margin-top:5px}} .trk i{{position:absolute;left:0;top:0;bottom:0;background:#2f7bff;border-radius:3px}} .trk em{{position:absolute;top:-5px;width:14px;height:14px;margin-left:-7px;border-radius:50%;background:#fff}}
.mini{{font-size:11.5px;color:#8d93a0;margin:-2px 0 10px}}
.parts{{border-top:1px solid #33363f;padding:10px 14px;background:#1d1f25}} .pr{{display:flex;align-items:center;gap:8px;margin-bottom:7px}} .prn{{width:110px;color:#b8bdc8;font-size:13px}} .pt{{width:118px;background:#2a2d35;border:1px solid #3d414b;border-radius:8px;padding:5px;font-size:12px;text-align:center}} .pt.on{{border-color:#2f7bff}} .ptb{{height:34px;border-radius:5px;background:linear-gradient(135deg,#3a3f4a,#4b5160);margin-bottom:4px}}
.pl{{padding:5px 8px;border-radius:6px;font-size:13px;display:flex;align-items:center;gap:7px}} .pl.on{{background:#2f7bff33;color:#fff}}
.dot{{display:inline-block;width:9px;height:9px;border-radius:50%}} .dot.d{{background:#3ccf7a}} .dot.e{{background:#ffb02e}} .dot.g{{background:#7c8290}}
.strip{{display:flex;gap:8px;justify-content:center;margin-bottom:8px}} .an{{background:#f4efe4;border:2px solid #d8d0bf;border-radius:8px;text-align:center;padding:2px}} .an.on{{border-color:#2f7bff}} .al{{font-size:12px}}
.tools{{display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap}} .tl{{background:#30343d;border:1px solid #444955;border-radius:7px;padding:4px 9px;font-size:12.5px}} .tl.on{{background:#2f7bff;border-color:#2f7bff}}
.turn{{display:flex;justify-content:space-around;background:#e9e3d6;color:#222;padding:10px 0;border-radius:0 0 12px 12px}} .tv{{text-align:center}}
.two{{display:flex;gap:22px}} .box{{flex:1;background:#1d1f25;border:1px solid #33363f;border-radius:12px;padding:14px 18px}} .box h3{{margin:0 0 8px;font-size:17px}} .box li{{margin-bottom:6px}} .box .x{{color:#ff8a7a}} .box .ok{{color:#7fe0a6}}
.leg{{display:flex;gap:14px;font-size:12px;color:#9aa0ab;margin-top:6px}}
</style></head><body><div class="wrap">
<h1>Character System — the Cartoon Animator workflow, in Tooner</h1>
<div class="sub">Mockup for approval. Bodies are DRAWN parts (one drawing per angle, matched points), not generated shapes. Sliders morph those drawings. Every angle can be fixed by hand, like CTA's 360 Creator.</div>
<div class="flow"><div class="st on"><b>① Pick a base</b><span>G3-style base characters: man, woman, kid, heavy, monster… + your reference bodies</span></div><div class="st on"><b>② Compose parts</b><span>swap hands, feet, tops, bottoms, hair from the library (Character Composer)</span></div><div class="st on"><b>③ Body morph</b><span>sliders morph the drawn parts in all 5 angles at once</span></div><div class="st on"><b>④ 360 Creator</b><span>fix any part at any angle: Transform, Deform, Pen, Draw</span></div><div class="st"><b>⑤ Rig & animate</b><span>the existing bones, 3D motions, Motion Pilot, face, springs</span></div></div>

<div class="win"><div class="tb"><b>👤 Character Composer</b><span class="tag">① ② ③</span><div class="r"><span class="btn">📂 Open</span><span class="btn">💾 Save base</span><span class="btn">↶ ↷</span><span class="btn p">➕ New character</span></div></div>
<div class="cols"><div class="left"><div class="h">Base characters</div><div class="grid">{basecards}</div><div class="mini" style="margin-top:10px">A base = drawn parts × 5 angles (left side mirrored), on the standard biped bones. Any base can be saved again after editing.</div></div>
<div class="mid"><div class="big">{fig("Theo",1,430,520)}</div><div class="angbar">{"".join(f'<span class="ab{" on" if i==1 else ""}">{a}</span>' for i,a in enumerate(ANG))}<span class="ab">▶ turn preview</span><span class="ab">walk preview</span></div>
<div class="note" style="left:20px;top:30px">Click a part on the body = select it: its sliders and its library row open. Double-click = open it in the 360 Creator at this angle.</div>
<div class="note" style="right:20px;top:220px">The character shown is a placeholder: the real bases are drawn to match your reference sheets (B1), exact silhouettes.</div></div>
<div class="right"><div class="h">Body morph</div><div class="mini">Each slider = a morph target drawn for every angle (CTA "body morph" / Character Creator sliders). Shape stays clean in every view because the targets are drawings.</div>{"".join(slider(n,v) for n,v in sliders)}<div class="h" style="margin-top:10px">Style</div><div class="mini">Line width, line colour, skin, eyes / face from the Face Creator (360 Head) — kept as they are.</div></div></div>
<div class="parts"><div class="h">Parts library (Character Composer)</div>{partrows}<div class="mini">A part = its own drawings for the 5 angles, snapped to the base's joints (CTA sprite part + pivot). Picking one swaps it in every angle; it follows the body morph.</div></div></div>

<div class="win"><div class="tb"><b>🔄 360 Creator — body parts</b><span class="tag">④</span><div class="r"><span class="btn">Generate from front</span><span class="btn">Mirror R → L</span><span class="btn">Copy angle</span><span class="btn">Paste</span><span class="btn p">✓ Done</span></div></div>
<div class="cols"><div class="left"><div class="h">Parts</div>{plhtml}<div class="leg"><span><span class="dot d"></span> drawn</span><span><span class="dot e"></span> edited</span><span><span class="dot g"></span> generated (check)</span></div></div>
<div class="mid"><div class="strip">{strip}</div><div class="big">{fig("Theo",1,360,430,handles)}</div>
<div class="note" style="left:20px;top:170px">Upper arm R at 45°: its points (blue squares). Drag points, or use Deform / Pen. The other angles keep their own drawings; turning MORPHS between them point to point (same points in every angle).</div>
<div class="note" style="right:20px;top:330px">Test pose + angle chips (from the existing 360 Angle Creator): check the part bent in real poses before you leave.</div></div>
<div class="right"><div class="h">Tools</div><div class="tools"><span class="tl on">Transform</span><span class="tl">Deform 2×2</span><span class="tl">3×3</span><span class="tl">Pen (points)</span><span class="tl">Draw</span><span class="tl">Layer order</span><span class="tl">Onion</span></div>
<div class="h">Method (per part, as CTA)</div><div class="tools"><span class="tl on">Smooth (morph)</span><span class="tl">Sprite (switch)</span></div>
<div class="h">Test pose</div><div class="tools"><span class="tl on">Stand</span><span class="tl">Walk</span><span class="tl">Run</span><span class="tl">Sit</span><span class="tl">Wave</span></div>
<div class="h">This part's targets</div><div class="mini">Base drawing + one drawing per body-morph slider end (thin / heavy, muscle…) at each angle. Edit any of them here.</div><div class="tools"><span class="tl on">Base</span><span class="tl">Heavy</span><span class="tl">Thin</span><span class="tl">Muscle</span></div></div></div>
<div class="turn">{turn}</div></div>

<div class="two"><div class="box"><h3>What changes</h3><ul>
<li class="x">Out: the procedural body generator as the main way (circles / tubes → "dummies"). It stays only as a quick rough start you can draw over.</li>
<li class="ok">In: drawn base characters, parts library, morph sliders, per-angle editing — Cartoon Animator's workflow.</li>
<li class="ok">Kept: bones, 3D motions, Motion Pilot, Face Creator / 360 Head, springs, FFD, timeline — they already work CTA-style.</li>
<li class="ok">Kept from this round: renderer fixes (no stale pieces), fills that share their outline's points, smooth turns.</li></ul></div>
<div class="box"><h3>Build order (each checked frame by frame before I show it)</h3><ol>
<li><b>Base format + one base:</b> a base = parts × 5 angle drawings on the biped; turn morph; rig works. First base drawn from your reference sheet (exact silhouette).</li>
<li><b>360 Creator for body parts:</b> extend the existing 360 Angle Creator to these parts (Transform / Deform / Pen / Draw, generate, mirror, test poses).</li>
<li><b>Body morph sliders:</b> morph targets per part per angle; sliders in the Composer.</li>
<li><b>Parts library + Composer:</b> swap hands / feet / tops / bottoms; parts snap to joints.</li>
<li><b>The other reference bases</b> (B1) + Save / Open of bases and characters.</li></ol></div></div>
</div></body></html>'''
open('mock.html','w').write(html)
