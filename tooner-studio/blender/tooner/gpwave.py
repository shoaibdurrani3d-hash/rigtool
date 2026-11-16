# Tooner: smooth <-> wavy lines for Grease Pencil drawings (faces, feature packs, anything drawn in GP).
#
# A geometry-nodes modifier that re-samples the chosen strokes (more points) and pushes every point sideways
# along the line by a wave: smooth (0) -> wavy (1), sine <-> zigzag, and an optional ripple that travels along
# the line over time. The wave is laid out across the face and fades out at the ends of every stroke, so the ends of open lines (the
# corners of the lips) stay where they are; a filled shape waves along its long side and keeps its thickness. How much each stroke waves is the point
# attribute `wave_w` (per part: the lips 1, the eye whites 0 ...), so you choose which parts go wavy.
# Every setting is a keyable custom property on the object, wired by drivers:
#   line_wave (0 smooth .. 1 wavy), wave_size (height, in face sizes), wave_length (in face sizes),
#   wave_zigzag (0 sine .. 1 zigzag), wave_speed (ripples per second, 0 = still)
import bpy

MOD = "Tooner wave"
PROPS = {  # property: (default, min, max, description)
    "line_wave": (0.0, 0.0, 1.0, "smooth (0) to wavy (1)"),
    "wave_size": (0.03, 0.0, 0.3, "how tall the waves are, in face sizes"),
    "wave_length": (0.2, 0.01, 1.0, "how long one wave is, in face sizes"),
    "wave_zigzag": (0.0, 0.0, 1.0, "round waves (0) to sharp zigzag (1)"),
    "wave_speed": (0.0, -10.0, 10.0, "ripple: waves travelling along the line per second (0 = still)"),
    "wave_dir": (0.0, -180.0, 180.0, "direction the line bends (degrees): 0 across the line, 90 along it, 180 the other way"),
}
PRESETS = {
    "smooth": {"line_wave": 0.0},
    "wavy": {"line_wave": 1.0, "wave_size": 0.03, "wave_length": 0.2, "wave_zigzag": 0.0, "wave_speed": 0.0},
    "zigzag": {"line_wave": 1.0, "wave_size": 0.028, "wave_length": 0.13, "wave_zigzag": 1.0, "wave_speed": 0.0},
    "ripple": {"line_wave": 1.0, "wave_size": 0.025, "wave_length": 0.1, "wave_zigzag": 0.0, "wave_speed": 1.5},
    "wobbly": {"line_wave": 1.0, "wave_size": 0.015, "wave_length": 0.25, "wave_zigzag": 0.0, "wave_speed": 0.0},
}


def _node_group(name):
    ng = bpy.data.node_groups.new(name, "GeometryNodeTree")
    I = ng.interface
    I.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    I.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    for n in ("Amount", "Height", "Length", "Zigzag", "Speed", "Direction"):
        I.new_socket(n, in_out="INPUT", socket_type="NodeSocketFloat")
    N, Lk = ng.nodes, ng.links
    gi = N.new("NodeGroupInput"); go = N.new("NodeGroupOutput")
    x = [0]

    def node(t, **kw):
        nd = N.new(t); nd.location = (x[0], 0); x[0] += 160
        for k, v in kw.items():
            setattr(nd, k, v)
        return nd

    def plug(sock, v):
        if isinstance(v, (int, float)):
            sock.default_value = v
        else:
            Lk.new(v, sock)

    def M(op, a, b=None, clamp=False):
        nd = node("ShaderNodeMath", operation=op, use_clamp=clamp)
        plug(nd.inputs[0], a)
        if b is not None:
            plug(nd.inputs[1], b)
        return nd.outputs[0]

    ww = node("GeometryNodeInputNamedAttribute", data_type="FLOAT"); ww.inputs["Name"].default_value = "wave_w"
    amt = M("MULTIPLY", gi.outputs["Amount"], gi.outputs["Height"])
    # more points on the strokes that wave (16 per wave)
    sel = node("FunctionNodeCompare", data_type="FLOAT", operation="GREATER_THAN")
    Lk.new(M("MULTIPLY", ww.outputs["Attribute"], amt), sel.inputs[0]); sel.inputs[1].default_value = 1e-6
    rs = node("GeometryNodeResampleCurve")
    Lk.new(gi.outputs["Geometry"], rs.inputs["Curve"]); Lk.new(sel.outputs[0], rs.inputs["Selection"])
    rs.inputs["Mode"].default_value = "Length"
    plug(rs.inputs["Length"], M("MAXIMUM", M("DIVIDE", gi.outputs["Length"], 16.0), 1e-4))
    # every stroke waves along its long side (left-right for lips and brows, up-down for an ear), so a filled
    # shape keeps its thickness: its top and bottom edges move together like the line through its middle
    pos = node("GeometryNodeInputPosition")
    xyz = node("ShaderNodeSeparateXYZ"); Lk.new(pos.outputs[0], xyz.inputs[0])
    idx = node("GeometryNodeInputIndex")
    cid = node("GeometryNodeFieldOnDomain", domain="CURVE", data_type="INT"); Lk.new(idx.outputs[0], cid.inputs[0])

    def minmax(v):
        mm = node("GeometryNodeFieldMinAndMax", data_type="FLOAT", domain="POINT")
        Lk.new(v, mm.inputs["Value"]); Lk.new(cid.outputs[0], mm.inputs["Group ID"])
        return mm.outputs["Min"], mm.outputs["Max"]
    x0, x1 = minmax(xyz.outputs["X"]); z0, z1 = minmax(xyz.outputs["Z"])
    wx = M("SUBTRACT", x1, x0); wz = M("SUBTRACT", z1, z0)
    isx = M("GREATER_THAN", M("ADD", wx, 1e-9), wz)                      # 1 = wider than tall
    def pick(a_, b_):                                                   # isx ? a_ : b_
        return M("ADD", M("MULTIPLY", a_, isx), M("MULTIPLY", b_, M("SUBTRACT", 1.0, isx)))
    u = pick(M("SUBTRACT", xyz.outputs["X"], x0), M("SUBTRACT", xyz.outputs["Z"], z0))
    ext = M("MAXIMUM", pick(wx, wz), 1e-6)
    f = M("DIVIDE", u, ext)
    # the wave is laid out in face space (not per stroke), so parts on top of each other (the mouth line, the
    # inside of the mouth, the teeth) wave together; plus the ripple travelling with time
    st = node("GeometryNodeInputSceneTime")
    ua = pick(xyz.outputs["X"], xyz.outputs["Z"])
    turns = M("SUBTRACT", M("DIVIDE", ua, M("MAXIMUM", gi.outputs["Length"], 1e-4)), M("MULTIPLY", st.outputs["Seconds"], gi.outputs["Speed"]))
    s = M("SINE", M("MULTIPLY", turns, 6.283185307))
    tri = M("MULTIPLY", M("ARCSINE", s), 0.636619772)             # zigzag (triangle wave) with the same phase
    mix = node("ShaderNodeMix", data_type="FLOAT")
    Lk.new(gi.outputs["Zigzag"], mix.inputs[0]); Lk.new(s, mix.inputs[2]); Lk.new(tri, mix.inputs[3])
    # fade the wave out at both ends (the corners of the mouth stay where they are)
    taper = M("POWER", M("MAXIMUM", M("SINE", M("MULTIPLY", f, 3.14159265)), 0.0), 0.5)
    h = M("MULTIPLY", M("MULTIPLY", M("MULTIPLY", mix.outputs[0], taper), amt), ww.outputs["Attribute"])
    # direction: across the line (0°) turning toward along it (90°)
    da = M("MULTIPLY", gi.outputs["Direction"], 0.0174532925)
    ca, sa = M("COSINE", da), M("SINE", da)
    nx_ = M("SUBTRACT", 1.0, isx)                     # across: x for tall strokes, z for wide ones
    cx = node("ShaderNodeCombineXYZ")
    Lk.new(M("ADD", M("MULTIPLY", nx_, ca), M("MULTIPLY", isx, sa)), cx.inputs[0])
    Lk.new(M("ADD", M("MULTIPLY", isx, ca), M("MULTIPLY", nx_, sa)), cx.inputs[2])
    sc = node("ShaderNodeVectorMath", operation="SCALE"); Lk.new(cx.outputs[0], sc.inputs[0]); Lk.new(h, sc.inputs["Scale"])
    spos = node("GeometryNodeSetPosition")
    Lk.new(rs.outputs[0], spos.inputs["Geometry"]); Lk.new(sc.outputs[0], spos.inputs["Offset"])
    Lk.new(spos.outputs[0], go.inputs[0])
    go.location = (x[0], 0)
    return ng


def add_wave(ob, size=None, after=None):
    """add (or re-make) the wave modifier on a Grease Pencil object, wired to its keyable wave properties.
    `size` = what the face-size units mean in metres (a face's head radius)."""
    size = size or ob.get("tooner_face_size", 0.3)
    old = ob.modifiers.get(MOD)
    if old:
        ng = old.node_group; ob.modifiers.remove(old)
        if ng and ng.users == 0:
            bpy.data.node_groups.remove(ng)
    if ob.animation_data:
        for fc in list(ob.animation_data.drivers):
            if fc.data_path.startswith('modifiers["%s"]' % MOD):
                ob.animation_data.drivers.remove(fc)
    for p, (dv, lo, hi, desc) in PROPS.items():
        if p not in ob:
            ob[p] = dv
        ob.id_properties_ui(p).update(min=lo, max=hi, soft_min=lo, soft_max=hi, description=desc)
    m = ob.modifiers.new(MOD, "NODES"); m.node_group = _node_group(ob.name + "_wave")
    ids = {it.name: it.identifier for it in m.node_group.interface.items_tree if getattr(it, "in_out", "") == "INPUT" and it.name != "Geometry"}
    wire = {"Amount": ("line_wave", "v"), "Height": ("wave_size", "v * %r" % size), "Length": ("wave_length", "v * %r" % size),
            "Zigzag": ("wave_zigzag", "v"), "Speed": ("wave_speed", "v"), "Direction": ("wave_dir", "v")}
    for sock, (prop, expr) in wire.items():
        fc = ob.driver_add('modifiers["%s"].properties.inputs.%s.value' % (MOD, ids[sock]))
        d = fc.driver; d.type = "SCRIPTED"; d.expression = expr
        v = d.variables.new(); v.name = "v"; v.type = "SINGLE_PROP"; v.targets[0].id = ob; v.targets[0].data_path = '["%s"]' % prop
    # right after the morph (so it waves the morphing shapes), before the line look modifiers
    names = [md.name for md in ob.modifiers]
    want = names.index(after) + 1 if after in names else 0
    i = names.index(MOD)
    if i != want:
        ob.modifiers.move(i, want)
    return m


def set_wave(ob, preset_or_values, frame=None):
    """apply a wave preset ('smooth', 'wavy', 'zigzag', 'ripple', 'wobbly') or a dict of values; keyed at `frame`"""
    vals = PRESETS[preset_or_values] if isinstance(preset_or_values, str) else preset_or_values
    for k, v in vals.items():
        ob[k] = v
        if frame is not None:
            ob.keyframe_insert('["%s"]' % k, frame=frame)
    ob.update_tag()


def key_wave(ob, frame):
    """key every wave value as it is now"""
    for k in PROPS:
        if k in ob:
            ob.keyframe_insert('["%s"]' % k, frame=frame)


def set_part_wave(ob, part, weight):
    """how much one part (layer) waves: 0 stays smooth, 1 full wave"""
    L = ob.data.layers.get(part)
    if not L:
        return
    for fr in L.frames:
        dr = fr.drawing
        at = dr.attributes.get("wave_w") or dr.attributes.new("wave_w", "FLOAT", "POINT")
        for d in at.data:
            d.value = weight
    ob.update_tag()
