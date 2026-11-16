# Tooner: toon lighting for 2D characters in a 3D world (Eevee).
#
# Real Blender lights (sun, point, spot, area, any colour) light the flat drawn parts like a cartoon: each part has a
# "puffed" surface baked from its own outline (round at the edges, flat in the middle), so a light from the left
# darkens the right edge of an arm, a light from above shades under the chin… in bands, not gradients:
#   Band / Soft : where light turns to shadow (and how hard the edge is)
#   Shadow      : the shadow colour (multiplies the drawing: a cool purple reads better than grey)
#   Highlight   : a bright band where the light hits straight on
#   Rim         : a coloured edge light from a direction (angle in the picture: 0 = from the right, 90 = from above)
#   Ambient     : tints everything (the colour of the scene)
#   Toon        : 0 = the drawing exactly as drawn (no lighting), 1 = fully lit
# Settings live on the character's rig (keyable). One part can opt out ("no light": glowing eyes, fire, a lamp).
# Shadows: the parts cast shadows onto the 3D world (the ground, walls) and receive them (a hat on a face).
# Grease Pencil parts (face, hands & feet drawings, GP body) follow with a tint toward the shadow colour.
# Presets: Flat, Soft, Cel, Sunset, Night, Silhouette (dark figure with a bright rim, for back-lit night scenes), Neon.
import math

import bpy
import numpy as np

GROUP = "Tooner Toon"
PROPS = [  # (name, default, min, max, description)  -- colours are 3 floats
    ("toon_on", 0.0, 0.0, 1.0, "Toon lighting: 0 = the drawing as drawn, 1 = lit by the scene's lights"),
    ("toon_band", 0.5, 0.0, 20.0, "Where light turns to shadow (higher = more of the part in shadow)"),
    ("toon_soft", 0.04, 0.0, 1.0, "How soft the shadow's edge is (0 = a hard cel line)"),
    ("toon_shadow", (0.55, 0.5, 0.75), 0.0, 1.0, "Shadow colour (multiplies the drawing)"),
    ("toon_highlight", 0.0, 0.0, 2.0, "How bright the highlight band is"),
    ("toon_high_band", 0.95, 0.0, 20.0, "Where the highlight starts (light level)"),
    ("toon_rim", 0.0, 0.0, 1.0, "Rim light: a coloured edge"),
    ("toon_rim_color", (1.0, 0.85, 0.6), 0.0, 1.0, "Rim light colour"),
    ("toon_rim_angle", 45.0, -360.0, 360.0, "Rim light direction in the picture (degrees: 0 = from the right, 90 = from above)"),
    ("toon_rim_width", 0.35, 0.0, 1.0, "How wide the rim is"),
    ("toon_ambient", (1.0, 1.0, 1.0), 0.0, 2.0, "Ambient tint: multiplies everything (the scene's colour)"),
    ("toon_gp", 0.0, 0.0, 1.0, "Grease Pencil parts (face, hands & feet, GP body): tint toward the GP colour"),
    ("toon_gp_color", (0.3, 0.25, 0.45), 0.0, 1.0, "Grease Pencil tint colour"),
]
COLOR_PROPS = {p[0] for p in PROPS if isinstance(p[1], tuple)}

PRESETS = {
    # rig settings + lights: key (colour, strength, (pitch, yaw) degrees), rim lamp (colour, power) or None, world
    "Flat": {"toon_on": 0.0, "toon_gp": 0.0},
    "Soft": {"toon_on": 1.0, "toon_band": 0.45, "toon_soft": 0.12, "toon_shadow": (0.66, 0.6, 0.8), "toon_highlight": 0.12,
             "toon_high_band": 0.92, "toon_rim": 0.0, "toon_ambient": (1, 1, 1), "toon_gp": 0.0,
             "key": ((1.0, 0.97, 0.92), 1.5, (50, -35)), "rim": None, "world": (0.02, 0.02, 0.025)},
    "Cel": {"toon_on": 1.0, "toon_band": 0.5, "toon_soft": 0.012, "toon_shadow": (0.5, 0.45, 0.72), "toon_highlight": 0.25,
            "toon_high_band": 0.96, "toon_rim": 0.45, "toon_rim_color": (1.0, 0.92, 0.75), "toon_rim_angle": 35.0,
            "toon_rim_width": 0.3, "toon_ambient": (1, 1, 1), "toon_gp": 0.0,
            "key": ((1.0, 0.96, 0.88), 1.5, (45, -40)), "rim": ((1.0, 0.92, 0.75), 300.0), "world": (0.02, 0.02, 0.025)},
    "Sunset": {"toon_on": 1.0, "toon_band": 0.55, "toon_soft": 0.03, "toon_shadow": (0.45, 0.3, 0.62), "toon_highlight": 0.3,
               "toon_high_band": 0.95, "toon_rim": 0.7, "toon_rim_color": (1.0, 0.55, 0.3), "toon_rim_angle": 20.0,
               "toon_rim_width": 0.4, "toon_ambient": (1.0, 0.9, 0.82), "toon_gp": 0.15, "toon_gp_color": (0.55, 0.3, 0.45),
               "key": ((1.0, 0.62, 0.35), 1.6, (15, -60)), "rim": ((1.0, 0.5, 0.25), 400.0), "world": (0.05, 0.025, 0.04)},
    "Night": {"toon_on": 1.0, "toon_band": 0.6, "toon_soft": 0.03, "toon_shadow": (0.22, 0.25, 0.48), "toon_highlight": 0.15,
              "toon_high_band": 0.95, "toon_rim": 0.55, "toon_rim_color": (0.55, 0.85, 1.0), "toon_rim_angle": 60.0,
              "toon_rim_width": 0.35, "toon_ambient": (0.72, 0.78, 1.0), "toon_gp": 0.3, "toon_gp_color": (0.2, 0.22, 0.45),
              "key": ((0.6, 0.72, 1.0), 1.2, (55, 30)), "rim": ((0.5, 0.8, 1.0), 300.0), "world": (0.004, 0.006, 0.015)},
    "Silhouette": {"toon_on": 1.0, "toon_band": 20.0, "toon_soft": 0.0, "toon_shadow": (0.05, 0.05, 0.1), "toon_highlight": 0.0,
                   "toon_rim": 1.0, "toon_rim_color": (1.0, 0.62, 0.25), "toon_rim_angle": 30.0, "toon_rim_width": 0.45,
                   "toon_ambient": (1, 1, 1), "toon_gp": 1.0, "toon_gp_color": (0.04, 0.04, 0.08),
                   "key": ((1.0, 0.6, 0.3), 1.5, (10, 160)), "rim": ((1.0, 0.55, 0.2), 800.0), "world": (0.003, 0.003, 0.008)},
    "Neon": {"toon_on": 1.0, "toon_band": 0.55, "toon_soft": 0.02, "toon_shadow": (0.35, 0.15, 0.55), "toon_highlight": 0.35,
             "toon_high_band": 0.95, "toon_rim": 0.9, "toon_rim_color": (0.2, 1.0, 0.95), "toon_rim_angle": 0.0,
             "toon_rim_width": 0.4, "toon_ambient": (1.0, 0.85, 1.0), "toon_gp": 0.2, "toon_gp_color": (0.45, 0.15, 0.55),
             "key": ((1.0, 0.35, 0.8), 1.5, (35, -50)), "rim": ((0.2, 1.0, 0.95), 500.0), "world": (0.01, 0.004, 0.015)},
}


# ---------------------------------------------------------------- the puffed surface (a normal map from the outline)
def _blur(a, r):
    """box blur (twice: close to a gaussian), r in pixels"""
    r = max(1, int(r))
    for _ in range(2):
        for ax in (0, 1):
            p = np.pad(a, [(r + 1, r) if i == ax else (0, 0) for i in range(2)], mode="edge")
            c = np.cumsum(p, axis=ax, dtype=np.float64)
            hi = c.take(range(2 * r + 1, c.shape[ax]), axis=ax)
            lo = c.take(range(0, c.shape[ax] - 2 * r - 1), axis=ax)
            a = ((hi - lo) / (2 * r + 1)).astype(np.float32)
    return a


def _distance(m, cap):
    """how far (pixels) each inside pixel is from the outline, up to cap (octagonal steps, numpy only)"""
    d = np.zeros(m.shape, np.float32)
    cur = m.copy()
    for i in range(int(cap)):
        if not cur.any():
            break
        d += cur
        p = np.pad(cur, 1)
        nb = p[1:-1, :-2] & p[1:-1, 2:] & p[:-2, 1:-1] & p[2:, 1:-1]
        if i % 2:
            nb &= p[:-2, :-2] & p[:-2, 2:] & p[2:, :-2] & p[2:, 2:]
        cur = cur & nb
    return d


def puff_normals(A, puff=1.0, max_tilt=75.0):
    """tangent-space normals (rows from the bottom, H x W x 3, 0..1) of the part blown up from its outline: a round
    profile across it (a disc becomes a ball, a limb a tube, a body a pillow); puff 0 = flat"""
    h, w = A.shape
    m = A > 0.5
    cap = max(4, int(max(h, w) * 0.3))
    d = _distance(m, cap)
    R = max(2.0, float(min(d.max(), cap)))
    t = np.minimum(d, R)
    hgt = np.sqrt(np.maximum(0.0, R * R - (R - t) ** 2)) * puff
    hgt = _blur(hgt, max(1, R * 0.06))
    gy, gx = np.gradient(hgt)
    lim = math.tan(math.radians(max_tilt))
    mag = np.sqrt(gx * gx + gy * gy)
    sc_ = np.where(mag > lim, lim / np.maximum(mag, 1e-6), 1.0)
    gx, gy = gx * sc_, gy * sc_
    n = np.dstack([-gx, -gy, np.ones_like(hgt)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n * 0.5 + 0.5


def normal_image(img, res=512):
    """the puffed normal map for a part's picture ('TQN_' + its name), packed in the file"""
    from .quadparts import _alpha
    A = _alpha(img)
    h, w = A.shape
    f = max(1, int(round(max(h, w) / res)))
    A = A[::f, ::f]
    h, w = A.shape
    N = puff_normals(A)
    name = "TQN_" + img.name
    old = bpy.data.images.get(name)
    if old and tuple(old.size) != (w, h):
        bpy.data.images.remove(old); old = None
    im = old or bpy.data.images.new(name, w, h, alpha=False, float_buffer=False)
    im.colorspace_settings.name = "Non-Color"
    px = np.ones((h, w, 4), dtype=np.float32); px[..., :3] = N
    im.pixels.foreach_set(px.ravel())
    im.update()
    try:
        im.pack()
    except RuntimeError:
        pass
    return im


# ---------------------------------------------------------------- the toon shader (one per character, driven)
def _n(nt, kind, x, y, **kw):
    n = nt.nodes.new(kind); n.location = (x, y)
    for k, v in kw.items():
        setattr(n, k, v)
    return n


def _math(nt, op, a, b=None, x=0, y=0, clamp=False):
    n = _n(nt, "ShaderNodeMath", x, y, operation=op, use_clamp=clamp)
    for i, v in enumerate((a, b)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = v
        else:
            nt.links.new(v, n.inputs[i])
    return n.outputs[0]


def _mixc(nt, blend, fac, a, b, x=0, y=0):
    n = _n(nt, "ShaderNodeMix", x, y, data_type="RGBA", blend_type=blend, clamp_result=False)
    L = nt.links
    for sock, v in ((n.inputs[0], fac), (n.inputs[6], a), (n.inputs[7], b)):
        if isinstance(v, (int, float)):
            sock.default_value = v
        elif isinstance(v, tuple):
            sock.default_value = (*v[:3], 1.0)
        else:
            L.new(v, sock)
    return n.outputs[2]


def _vm(nt, op, a, b=None, x=0, y=0):
    n = _n(nt, "ShaderNodeVectorMath", x, y, operation=op)
    for i, v in enumerate((a, b)):
        if v is None:
            continue
        if isinstance(v, tuple):
            n.inputs[i].default_value = v
        elif op == "SCALE" and i == 1:
            nt.links.new(v, n.inputs["Scale"])
        else:
            nt.links.new(v, n.inputs[i])
    return n.outputs[0]


def _smooth(nt, v, lo, hi, x=0, y=0):
    n = _n(nt, "ShaderNodeMapRange", x, y, interpolation_type="SMOOTHSTEP", clamp=True)
    nt.links.new(v, n.inputs["Value"]); nt.links.new(lo, n.inputs["From Min"]); nt.links.new(hi, n.inputs["From Max"])
    return n.outputs[0]


def group_name(rig):
    return "%s %s" % (GROUP, rig.get("tooner_character", rig.name))


def ensure_props(rig):
    for name, val, lo, hi, desc in PROPS:
        if name not in rig:
            rig[name] = [float(c) for c in val] if isinstance(val, tuple) else float(val)
        elif name in COLOR_PROPS and not all(isinstance(c, float) for c in rig[name]):
            rig[name] = [float(c) for c in rig[name]]
        ui = rig.id_properties_ui(name)
        if name in COLOR_PROPS:
            ui.update(subtype="COLOR", min=lo, max=hi, soft_min=lo, soft_max=hi, description=desc)
        else:
            ui.update(min=lo, max=hi, soft_min=lo, soft_max=hi, description=desc)


def _drive(owner, path, rig, prop, index=-1):
    fc = owner.driver_add(path, index) if index >= 0 else owner.driver_add(path)
    d = fc.driver; d.type = "AVERAGE"
    for v in list(d.variables):
        d.variables.remove(v)
    v = d.variables.new(); v.name = "v"; v.type = "SINGLE_PROP"; v.targets[0].id = rig
    v.targets[0].data_path = '["%s"]%s' % (prop, "[%d]" % index if index >= 0 else "")
    return fc


def build_group(rig):
    """the character's toon shader group: in = Color, Alpha-free colour + Normal, out = Shader; its settings are driven
    by the rig's toon_* properties"""
    ensure_props(rig)
    name = group_name(rig)
    ng = bpy.data.node_groups.get(name)
    if ng is None:
        ng = bpy.data.node_groups.new(name, "ShaderNodeTree")
        ng.interface.new_socket("Color", in_out="INPUT", socket_type="NodeSocketColor")
        s = ng.interface.new_socket("Normal", in_out="INPUT", socket_type="NodeSocketVector")
        s.hide_value = True
        ng.interface.new_socket("Shader", in_out="OUTPUT", socket_type="NodeSocketShader")
    ng["tooner_rig"] = rig.name
    nt = ng
    if nt.animation_data:
        nt.animation_data_clear()
    nt.nodes.clear()
    gi = _n(nt, "NodeGroupInput", -1400, 0)
    go = _n(nt, "NodeGroupOutput", 1400, 0)
    L = nt.links
    # settings (driven by the rig)
    val = {}
    y = 600
    for pname, dv, *_ in PROPS:
        if pname.startswith("toon_gp"):
            continue
        if pname in COLOR_PROPS:
            n = _n(nt, "ShaderNodeRGB", -1400, y, name=pname, label=pname)
            n.outputs[0].default_value = (*rig[pname][:3], 1.0)
            for i in range(3):
                _drive(nt, 'nodes["%s"].outputs[0].default_value' % pname, rig, pname, i)
        else:
            n = _n(nt, "ShaderNodeValue", -1400, y, name=pname, label=pname)
            n.outputs[0].default_value = float(rig[pname])
            _drive(nt, 'nodes["%s"].outputs[0].default_value' % pname, rig, pname)
        val[pname] = n.outputs[0]
        y -= 120
    col, nrm = gi.outputs["Color"], gi.outputs["Normal"]
    # how much light reaches here (any lights, their colours, cast shadows)
    dif = _n(nt, "ShaderNodeBsdfDiffuse", -1100, -200)
    dif.inputs["Color"].default_value = (1, 1, 1, 1)
    L.new(nrm, dif.inputs["Normal"])
    s2r = _n(nt, "ShaderNodeShaderToRGB", -900, -200)
    L.new(dif.outputs[0], s2r.inputs[0])
    lum = _n(nt, "ShaderNodeRGBToBW", -700, -200)
    L.new(s2r.outputs["Color"], lum.inputs[0])
    lev = _math(nt, "MULTIPLY", lum.outputs[0], math.pi, -600, -150)   # a sun of strength 1 straight on = 1
    # the light's colour (brightness taken out): what the lit side is tinted with
    inv = _math(nt, "DIVIDE", 1.0, _math(nt, "MAXIMUM", lum.outputs[0], 0.0001, -600, -350), -450, -350)
    tint = _n(nt, "ShaderNodeVectorMath", -300, -300, operation="SCALE")
    L.new(s2r.outputs["Color"], tint.inputs[0]); L.new(inv, tint.inputs["Scale"])
    tint = _mixc(nt, "MIX", _math(nt, "MINIMUM", lev, 1.0, -300, -450), (1, 1, 1), tint.outputs[0], -150, -350)
    # the shadow band
    lo = _math(nt, "SUBTRACT", val["toon_band"], val["toon_soft"], -700, 100)
    hi = _math(nt, "ADD", _math(nt, "ADD", val["toon_band"], val["toon_soft"], -700, 250), 0.0001, -550, 250)
    lit = _smooth(nt, lev, lo, hi, -400, 150)
    light = _mixc(nt, "MIX", lit, val["toon_shadow"], tint, 0, 150)
    out = _mixc(nt, "MULTIPLY", 1.0, col, light, 200, 150)
    # the highlight band
    hlo = _math(nt, "SUBTRACT", val["toon_high_band"], val["toon_soft"], -700, 450)
    hhi = _math(nt, "ADD", _math(nt, "ADD", val["toon_high_band"], val["toon_soft"], -700, 550), 0.0001, -550, 550)
    hl = _math(nt, "MULTIPLY", _smooth(nt, lev, hlo, hhi, -400, 450), val["toon_highlight"], -200, 450)
    # (brightens the drawing's own colour: ink lines stay ink)
    hcol = _mixc(nt, "ADD", 1.0, _mixc(nt, "MULTIPLY", 1.0, col, tint, 200, 500), (0.06, 0.06, 0.06), 300, 500)
    out = _mixc(nt, "ADD", _math(nt, "MULTIPLY", hl, 0.6, -50, 500), out, hcol, 400, 300)
    # the rim: edges whose puffed surface turns toward the rim direction (in the picture, whatever the camera)
    rad = _math(nt, "RADIANS", val["toon_rim_angle"], None, -1100, 400)
    # the picture's right / up as seen from the camera (from the view direction; upright cameras)
    geo = _n(nt, "ShaderNodeNewGeometry", -1100, 800)
    VM = lambda op, a, b=None, x=0, y=0: _vm(nt, op, a, b, x, y)
    right = VM("NORMALIZE", VM("CROSS_PRODUCT", (0.0, 0.0, 1.0), geo.outputs["Incoming"], -950, 800), None, -800, 800)
    up = VM("CROSS_PRODUCT", geo.outputs["Incoming"], right, -650, 800)
    dirv = VM("ADD", VM("SCALE", right, _math(nt, "COSINE", rad, None, -1000, 450), -500, 800),
              VM("SCALE", up, _math(nt, "SINE", rad, None, -1000, 350), -500, 700), -350, 750)
    nn = _n(nt, "ShaderNodeVectorMath", -750, 600, operation="NORMALIZE")
    L.new(nrm, nn.inputs[0])
    dot = _n(nt, "ShaderNodeVectorMath", -600, 500, operation="DOT_PRODUCT")
    L.new(nn.outputs[0], dot.inputs[0]); L.new(dirv, dot.inputs[1])
    rlo = _math(nt, "SUBTRACT", 1.0, _math(nt, "MULTIPLY", val["toon_rim_width"], 0.5, -750, 700), -600, 700)
    rim = _smooth(nt, dot.outputs["Value"], rlo, _math(nt, "ADD", rlo, 0.06, -450, 700), -300, 650)
    rim = _math(nt, "MULTIPLY", rim, val["toon_rim"], -100, 650)
    out = _mixc(nt, "MIX", rim, out, val["toon_rim_color"], 600, 400)
    out = _mixc(nt, "MULTIPLY", 1.0, out, val["toon_ambient"], 800, 400)
    # Toon 0..1, and "no light" on a part (its object property toon_skip = 1)
    skip = _n(nt, "ShaderNodeAttribute", -400, 900, attribute_type="OBJECT", attribute_name="toon_skip")
    amt = _math(nt, "MULTIPLY", val["toon_on"], _math(nt, "SUBTRACT", 1.0, skip.outputs["Fac"], -200, 900, clamp=True), 0, 900)
    out = _mixc(nt, "MIX", amt, col, out, 1000, 300)
    em = _n(nt, "ShaderNodeEmission", 1200, 300)
    L.new(out, em.inputs["Color"])
    # glow: a part brighter than white (its object property toon_glow), which the bloom picks up
    glow = _n(nt, "ShaderNodeAttribute", 900, 600, attribute_type="OBJECT", attribute_name="toon_glow")
    L.new(_math(nt, "ADD", glow.outputs["Fac"], 1.0, 1050, 600), em.inputs["Strength"])
    L.new(em.outputs[0], go.inputs["Shader"])
    return ng


# ---------------------------------------------------------------- part materials
def toon_material(m, ng, img=None, color=None, nimg=None, cut=True):
    """(re)write a part's material: the picture (or a plain colour), its puffed normals, the toon group, cut to the
    drawing's alpha"""
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    L = nt.links
    g = _n(nt, "ShaderNodeGroup", 200, 0, node_tree=ng, name="Tooner Toon")
    tex = None
    if img is not None:
        tex = _n(nt, "ShaderNodeTexImage", -400, 100, image=img, interpolation="Linear", extension="CLIP")
    if color is None:
        L.new(tex.outputs["Color"], g.inputs["Color"])
    else:
        g.inputs["Color"].default_value = (*color[:3], 1.0)
    if nimg is not None:
        nt_ = _n(nt, "ShaderNodeTexImage", -400, -250, image=nimg, interpolation="Linear", extension="EXTEND")
        nm = _n(nt, "ShaderNodeNormalMap", -100, -250, space="TANGENT", uv_map="UVMap")
        L.new(nt_.outputs["Color"], nm.inputs["Color"])
        L.new(nm.outputs["Normal"], g.inputs["Normal"])
    else:
        geo = _n(nt, "ShaderNodeNewGeometry", -100, -250)
        L.new(geo.outputs["Normal"], g.inputs["Normal"])
    out = _n(nt, "ShaderNodeOutputMaterial", 700, 0)
    if cut and tex is not None:
        tr = _n(nt, "ShaderNodeBsdfTransparent", 200, 200)
        c = _n(nt, "ShaderNodeMath", 0, 300, operation="GREATER_THAN"); c.inputs[1].default_value = 0.5
        mix = _n(nt, "ShaderNodeMixShader", 450, 0)
        L.new(tex.outputs["Alpha"], c.inputs[0]); L.new(c.outputs[0], mix.inputs[0])
        L.new(tr.outputs[0], mix.inputs[1]); L.new(g.outputs[0], mix.inputs[2])
        L.new(mix.outputs[0], out.inputs["Surface"])
        if hasattr(m, "surface_render_method"):
            m.surface_render_method = "DITHERED"
    else:
        L.new(g.outputs[0], out.inputs["Surface"])
    m.use_transparent_shadow = True
    m.use_backface_culling = False
    m["tooner_toon"] = 1
    return m


def _side_color(m):
    for n in m.node_tree.nodes if m.node_tree else []:
        if n.type == "EMISSION" and not n.inputs["Color"].is_linked:
            return tuple(n.inputs["Color"].default_value[:3])
        if n.type == "GROUP" and not n.inputs["Color"].is_linked:
            return tuple(n.inputs["Color"].default_value[:3])
    return tuple(m.diffuse_color[:3])


def apply_part(rig, ob, ng=None, img=None):
    """a quad part's three materials (front picture, back + sides cut, sides) as toon materials"""
    ng = ng or build_group(rig)
    if img is None and ob.data.materials and ob.data.materials[0] and ob.data.materials[0].node_tree:
        img = next((n.image for n in ob.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE"
                    and n.image and not n.image.name.startswith("TQN_")), None)
    img = img or bpy.data.images.get("TQ_" + ob.name)
    if img is None or not ob.data.materials:
        return False
    nimg = normal_image(img)
    mats = list(ob.data.materials)
    for i, m in enumerate(mats):
        if m is None:
            continue
        if i == 0:
            toon_material(m, ng, img=img, nimg=nimg)
        else:
            col = _side_color(m)
            toon_material(m, ng, img=img, color=col, cut=(i == 1))
    return True


def gp_parts(rig):
    return [o for o in rig.children_recursive if o.type == "GREASEPENCIL"]


def apply_gp(rig, ob):
    """a tint on a Grease Pencil part (face, hands & feet, GP body) driven by the rig's toon_gp settings"""
    m = ob.modifiers.get("Tooner toon") or ob.modifiers.new("Tooner toon", "GREASE_PENCIL_TINT")
    m.color_mode = "BOTH"
    try:
        m.tint_mode = "UNIFORM"
    except TypeError:
        pass
    for i in range(3):
        _drive(m, "color", rig, "toon_gp_color", i)
    fc = m.driver_add("factor")
    d = fc.driver; d.type = "SCRIPTED"
    for v in list(d.variables):
        d.variables.remove(v)
    for vn, prop, tid in (("t", "toon_on", rig), ("g", "toon_gp", rig)):
        v = d.variables.new(); v.name = vn; v.type = "SINGLE_PROP"; v.targets[0].id = tid; v.targets[0].data_path = '["%s"]' % prop
    v = d.variables.new(); v.name = "s"; v.type = "SINGLE_PROP"; v.targets[0].id = ob; v.targets[0].data_path = '["toon_skip"]'
    _skip_prop(ob)
    d.expression = "t * g * (1 - s)"
    return m


def _skip_prop(ob):
    if "toon_skip" not in ob:
        ob["toon_skip"] = 0.0
    ob.id_properties_ui("toon_skip").update(min=0.0, max=1.0, description="1 = this part is not lit (glows as drawn)")


def apply(rig):
    """toon lighting on a character: every quad part's materials, every GP part's tint (safe to run again)"""
    ng = build_group(rig)
    done = 0
    for o in rig.children_recursive:
        if o.type == "MESH" and o.get("tooner_quad"):
            _skip_prop(o)
            done += apply_part(rig, o, ng)
    for o in gp_parts(rig):
        apply_gp(rig, o)
    rig["tooner_toon"] = 1
    return done


def set_skip(ob, on=True):
    """a part that is not lit (glows as drawn: eyes, fire, a lamp)"""
    ob["toon_skip"] = 1.0 if on else 0.0
    ob.id_properties_ui("toon_skip").update(min=0.0, max=1.0, description="1 = this part is not lit (glows as drawn)")
    ob.update_tag()


# ---------------------------------------------------------------- lights and presets
LIGHTS = "Tooner Lights"


def _coll(sc):
    c = bpy.data.collections.get(LIGHTS)
    if c is None:
        c = bpy.data.collections.new(LIGHTS)
    if c.name not in sc.collection.children:
        sc.collection.children.link(c)
    return c


def _light(sc, name, kind):
    ob = bpy.data.objects.get(name)
    if ob is None or ob.type != "LIGHT":
        ld = bpy.data.lights.new(name, kind)
        ob = bpy.data.objects.new(name, ld)
        _coll(sc).objects.link(ob)
    elif ob.data.type != kind:
        ob.data.type = kind
    return ob


def _aim(ob, pitch, yaw):
    """a sun from (pitch above the horizon, yaw: 0 = from the camera, + = from the picture's right)"""
    p, y = math.radians(pitch), math.radians(yaw)
    d = (math.sin(y) * math.cos(p), -math.cos(y) * math.cos(p), math.sin(p))     # toward the light
    from mathutils import Vector
    ob.rotation_euler = Vector(d).to_track_quat("Z", "Y").to_euler()


def add_lights(sc=None, preset="Cel", target=None):
    """a key sun and a rim lamp behind (in the 'Tooner Lights' collection) for a preset"""
    sc = sc or bpy.context.scene
    P = PRESETS[preset]
    if "key" not in P:
        return []
    out = []
    col, strength, (pitch, yaw) = P["key"]
    key = _light(sc, "Tooner Key", "SUN")
    key.data.color = col; key.data.energy = strength; key.data.use_shadow = True
    key.data.angle = math.radians(2.0)
    _aim(key, pitch, yaw)
    out.append(key)
    rim = bpy.data.objects.get("Tooner Rim")
    if P.get("rim"):
        rc, power = P["rim"]
        rim = _light(sc, "Tooner Rim", "POINT")
        rim.data.color = rc; rim.data.energy = power; rim.data.shadow_soft_size = 0.3
        c = target.matrix_world.translation if target else (0, 0, 1)
        a = math.radians(P.get("toon_rim_angle", 45))
        rim.location = (c[0] + 2.5 * math.cos(a), c[1] + 3.0, c[2] + 2.5 * math.sin(a) + 0.5)
        out.append(rim)
    elif rim:
        rim.data.energy = 0.0                       # off (kept, so a keyed change of look can bring it back)
    if P.get("world") is not None:
        w = sc.world or bpy.data.worlds.new("Tooner World")
        sc.world = w
        w.use_nodes = True
        bg = next((n for n in w.node_tree.nodes if n.type == "BACKGROUND"), None)
        if bg:
            bg.inputs["Color"].default_value = (*P["world"], 1.0)
            bg.inputs["Strength"].default_value = 1.0
        w.color = P["world"]
    return out


def apply_preset(rig, preset, lights=True, frame=None):
    """a look: the rig's toon settings (+ the scene lights); with frame, keys the settings there"""
    P = PRESETS[preset]
    if not rig.get("tooner_toon"):
        apply(rig)
    ensure_props(rig)
    for k, v in P.items():
        if k.startswith("toon_"):
            rig[k] = [float(c) for c in v] if isinstance(v, tuple) else float(v)
    rig["toon_preset"] = preset
    if lights:
        add_lights(bpy.context.scene, preset, rig)
    if frame is not None:
        key(rig, frame, lights)
    rig.update_tag()
    return rig


def key(rig, frame=None, lights=True):
    """key the character's toon settings (and the Tooner lights + the world colour) at a frame"""
    sc = bpy.context.scene
    f = frame if frame is not None else sc.frame_current
    for name, *_ in PROPS:
        if name in rig:
            rig.keyframe_insert('["%s"]' % name, frame=f)
    if not lights:
        return
    for nm in ("Tooner Key", "Tooner Rim"):
        ob = bpy.data.objects.get(nm)
        if ob and ob.type == "LIGHT":
            ob.data.keyframe_insert("color", frame=f); ob.data.keyframe_insert("energy", frame=f)
            ob.keyframe_insert("rotation_euler", frame=f); ob.keyframe_insert("location", frame=f)
    w = sc.world
    if w and w.use_nodes:
        bg = next((n for n in w.node_tree.nodes if n.type == "BACKGROUND"), None)
        if bg:
            bg.inputs["Color"].keyframe_insert("default_value", frame=f)


def add_ground(sc=None, size=30.0, color=(0.35, 0.33, 0.3), z=0.0):
    """a plain ground that shows the characters' shadows"""
    sc = sc or bpy.context.scene
    ob = bpy.data.objects.get("Tooner Ground")
    if ob is None:
        me = bpy.data.meshes.new("Tooner Ground")
        h = size / 2
        me.from_pydata([(-h, -h, 0), (h, -h, 0), (h, h, 0), (-h, h, 0)], [], [(0, 1, 2, 3)])
        ob = bpy.data.objects.new("Tooner Ground", me)
        _coll(sc).objects.link(ob)
        m = bpy.data.materials.new("Tooner Ground")
        m.use_nodes = True
        b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        b.inputs["Base Color"].default_value = (*color, 1)
        b.inputs["Roughness"].default_value = 1.0
        me.materials.append(m)
    ob.location.z = z
    return ob
