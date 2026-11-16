# Tooner: atmosphere (stage 20B) — fog, light shafts, glow / bloom, flickering lights, colour grading and moods.
#
#   Fog      : a volume box around the set ('Tooner Fog'): density, colour, how high it reaches (low mist or a full
#              haze), glow (forward scattering: lights bloom through the fog, the sun makes shafts)
#   Shafts   : a spot light from above / behind whose beam shows in the fog ("god rays" through a window, a street lamp)
#   Glow     : the compositor's bloom ('Tooner Grade'): anything brighter than the threshold glows — lamps, the sun's
#              shafts, and parts set to glow (glowing eyes, fire, a lamp: Glow on a part, from the Light tab)
#   Flicker  : a light's strength wobbles (fire, a candle, a broken neon tube)
#   Grade    : exposure, contrast, saturation, a tint for the lights (gain) and one for the shadows (lift), vignette
#   Moods    : one click for a whole look — the toon light (20A) + fog + glow + grade, keyable along the timeline
# Settings live on the scene (atm_* properties, keyable) and drive the fog material and the compositor.
import math

import bpy

from . import toonlight as T

FOG = "Tooner Fog"
GRADE = "Tooner Grade"
PROPS = [  # (name, default, min, max, description)
    ("atm_fog", 0.0, 0.0, 2.0, "Fog density (0 = clear air)"),
    ("atm_fog_color", (0.8, 0.85, 0.9), 0.0, 1.0, "Fog colour"),
    ("atm_fog_height", 30.0, 0.05, 100.0, "How high the fog reaches (metres): low for ground mist"),
    ("atm_fog_glow", 0.5, 0.0, 0.95, "How much light glows through the fog (forward scattering: shafts, halos)"),
    ("atm_bloom", 0.0, 0.0, 3.0, "Glow around bright things (lamps, glowing parts, light shafts)"),
    ("atm_bloom_threshold", 0.9, 0.0, 10.0, "How bright something must be to glow"),
    ("atm_bloom_size", 0.6, 0.0, 1.0, "How far the glow spreads"),
    ("atm_exposure", 0.0, -5.0, 5.0, "Brightness (stops)"),
    ("atm_contrast", 0.0, -50.0, 50.0, "Contrast"),
    ("atm_saturation", 1.0, 0.0, 2.0, "Colour saturation (0 = black and white)"),
    ("atm_gain", (1.0, 1.0, 1.0), 0.0, 2.0, "Tint of the light parts"),
    ("atm_lift", (1.0, 1.0, 1.0), 0.0, 2.0, "Tint of the dark parts"),
    ("atm_vignette", 0.0, 0.0, 1.0, "Darker corners"),
]
COLOR_PROPS = {p[0] for p in PROPS if isinstance(p[1], tuple)}

# moods: the toon look (20A preset), the atmosphere, extras (shaft / fire / flicker on the key)
MOODS = {
    "Clean": {"look": "Flat", "atm_fog": 0.0, "atm_bloom": 0.0, "atm_exposure": 0.0, "atm_contrast": 0.0,
              "atm_saturation": 1.0, "atm_gain": (1, 1, 1), "atm_lift": (1, 1, 1), "atm_vignette": 0.0},
    "Clear day": {"look": "Soft", "atm_fog": 0.0, "atm_bloom": 0.15, "atm_bloom_threshold": 1.0, "atm_exposure": 0.0,
                  "atm_contrast": 2.0, "atm_saturation": 1.08, "atm_gain": (1.02, 1.0, 0.97), "atm_lift": (1.0, 1.0, 1.02),
                  "atm_vignette": 0.1},
    "Golden hour": {"look": "Sunset", "atm_fog": 0.025, "atm_fog_color": (1.0, 0.75, 0.55), "atm_fog_height": 6.0,
                    "atm_fog_glow": 0.7, "atm_bloom": 0.45, "atm_bloom_threshold": 0.8, "atm_exposure": 0.1,
                    "atm_contrast": 3.2, "atm_saturation": 1.1, "atm_gain": (1.06, 0.97, 0.86), "atm_lift": (1.0, 0.96, 1.06),
                    "atm_vignette": 0.3},
    "Misty morning": {"look": "Soft", "atm_fog": 0.07, "atm_fog_color": (0.82, 0.88, 0.95), "atm_fog_height": 1.6,
                      "atm_fog_glow": 0.4, "atm_bloom": 0.3, "atm_bloom_threshold": 0.85, "atm_exposure": 0.15,
                      "atm_contrast": -3.2, "atm_saturation": 0.85, "atm_gain": (0.98, 1.0, 1.04), "atm_lift": (1.02, 1.03, 1.08),
                      "atm_vignette": 0.15},
    "Moonlit night": {"look": "Night", "atm_fog": 0.025, "atm_fog_color": (0.35, 0.45, 0.8), "atm_fog_height": 4.0,
                      "atm_fog_glow": 0.75, "atm_bloom": 0.6, "atm_bloom_threshold": 0.6, "atm_exposure": -0.5,
                      "atm_contrast": 2.4, "atm_saturation": 0.9, "atm_gain": (0.92, 0.97, 1.08), "atm_lift": (0.95, 0.98, 1.12),
                      "atm_vignette": 0.45, "shaft": ((0.6, 0.75, 1.0), 900.0)},
    "Haunted": {"look": "Night", "atm_fog": 0.05, "atm_fog_color": (0.6, 0.8, 0.65), "atm_fog_height": 1.2,
                "atm_fog_glow": 0.6, "atm_bloom": 0.5, "atm_bloom_threshold": 0.6, "atm_exposure": -0.5,
                "atm_contrast": 4.8, "atm_saturation": 0.6, "atm_gain": (0.92, 1.05, 0.95), "atm_lift": (0.95, 1.05, 1.0),
                "atm_vignette": 0.65, "flicker": 0.35},
    "Campfire": {"look": "Night", "atm_fog": 0.03, "atm_fog_color": (0.9, 0.6, 0.4), "atm_fog_height": 3.0,
                 "atm_fog_glow": 0.7, "atm_bloom": 0.7, "atm_bloom_threshold": 0.7, "atm_exposure": 0.0,
                 "atm_contrast": 4.0, "atm_saturation": 1.05, "atm_gain": (1.08, 0.97, 0.88), "atm_lift": (0.95, 0.95, 1.1),
                 "atm_vignette": 0.5, "fire": ((1.0, 0.5, 0.15), 25.0)},
    "Neon city": {"look": "Neon", "atm_fog": 0.04, "atm_fog_color": (0.85, 0.5, 0.95), "atm_fog_height": 5.0,
                  "atm_fog_glow": 0.8, "atm_bloom": 0.9, "atm_bloom_threshold": 0.6, "atm_exposure": 0.0,
                  "atm_contrast": 4.0, "atm_saturation": 1.25, "atm_gain": (1.0, 0.95, 1.05), "atm_lift": (0.95, 0.95, 1.12),
                  "atm_vignette": 0.35},
}


# ---------------------------------------------------------------- settings on the scene
def ensure_props(sc):
    for name, val, lo, hi, desc in PROPS:
        if name not in sc:
            sc[name] = [float(c) for c in val] if isinstance(val, tuple) else float(val)
        ui = sc.id_properties_ui(name)
        if name in COLOR_PROPS:
            ui.update(subtype="COLOR", min=lo, max=hi, soft_min=lo, soft_max=hi, description=desc)
        else:
            ui.update(min=lo, max=hi, soft_min=lo, soft_max=hi, description=desc)


def _drive(owner, path, sc, prop, index=-1, expr=None, comp=None):
    fc = owner.driver_add(path, index) if index >= 0 else owner.driver_add(path)
    d = fc.driver
    d.type = "SCRIPTED" if expr else "AVERAGE"
    for v in list(d.variables):
        d.variables.remove(v)
    v = d.variables.new(); v.name = "v"; v.type = "SINGLE_PROP"
    v.targets[0].id_type = "SCENE"; v.targets[0].id = sc
    i = index if comp is None else comp
    v.targets[0].data_path = '["%s"]%s' % (prop, "[%d]" % i if i is not None and i >= 0 else "")
    if expr:
        d.expression = expr
    return fc


# ---------------------------------------------------------------- fog
def fog(sc=None, size=(40.0, 40.0, 14.0)):
    """the fog box around the set (made once; its look follows the scene's atm_* settings)"""
    sc = sc or bpy.context.scene
    ensure_props(sc)
    ob = bpy.data.objects.get(FOG)
    if ob is None:
        me = bpy.data.meshes.new(FOG)
        x, y, z = size[0] / 2, size[1] / 2, size[2]
        v = [(-x, -y, -0.5), (x, -y, -0.5), (x, y, -0.5), (-x, y, -0.5), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
        f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        me.from_pydata(v, [], f)
        ob = bpy.data.objects.new(FOG, me)
        T._coll(sc).objects.link(ob)
        ob.display_type = "BOUNDS"
        ob.hide_select = True
        ob.visible_shadow = False
    m = bpy.data.materials.get(FOG) or bpy.data.materials.new(FOG)
    m.use_nodes = True
    nt = m.node_tree
    if nt.animation_data:
        nt.animation_data_clear()
    nt.nodes.clear()
    N = lambda kind, x, y, **kw: T._n(nt, kind, x, y, **kw)
    out = N("ShaderNodeOutputMaterial", 600, 0)
    vol = N("ShaderNodeVolumePrincipled", 300, 0)
    # density: thinning out above the fog's height
    tc = N("ShaderNodeTexCoord", -700, 0)
    sep = N("ShaderNodeSeparateXYZ", -500, 0)
    nt.links.new(tc.outputs["Object"], sep.inputs[0])
    dens = N("ShaderNodeValue", -500, 250, name="atm_fog", label="atm_fog")
    hgt = N("ShaderNodeValue", -500, -200, name="atm_fog_height", label="atm_fog_height")
    low = N("ShaderNodeMapRange", -250, -50, interpolation_type="SMOOTHSTEP", clamp=True)
    nt.links.new(sep.outputs["Z"], low.inputs["Value"])
    low.inputs["From Min"].default_value = 0.0
    nt.links.new(hgt.outputs[0], low.inputs["From Max"])
    low.inputs["To Min"].default_value = 1.0; low.inputs["To Max"].default_value = 0.0
    mul = T._math(nt, "MULTIPLY", dens.outputs[0], low.outputs[0], 0, 100)
    nt.links.new(mul, vol.inputs["Density"])
    col = N("ShaderNodeRGB", 0, -150, name="atm_fog_color", label="atm_fog_color")
    nt.links.new(col.outputs[0], vol.inputs["Color"])
    an = N("ShaderNodeValue", 0, -350, name="atm_fog_glow", label="atm_fog_glow")
    nt.links.new(an.outputs[0], vol.inputs["Anisotropy"])
    nt.links.new(vol.outputs[0], out.inputs["Volume"])
    for nm in ("atm_fog", "atm_fog_height", "atm_fog_glow"):
        nt.nodes[nm].outputs[0].default_value = float(sc[nm])
        _drive(nt, 'nodes["%s"].outputs[0].default_value' % nm, sc, nm)
    nt.nodes["atm_fog_color"].outputs[0].default_value = (*sc["atm_fog_color"], 1.0)
    for i in range(3):
        _drive(nt, 'nodes["atm_fog_color"].outputs[0].default_value', sc, "atm_fog_color", i)
    if not ob.data.materials:
        ob.data.materials.append(m)
    ob.data.materials[0] = m
    # Eevee: volumes with light shafts
    ee = sc.eevee
    ee.use_volumetric_shadows = True
    ee.volumetric_tile_size = "4"
    ee.volumetric_samples = 64
    ee.volumetric_end = max(ee.volumetric_end, 60.0)
    return ob


# ---------------------------------------------------------------- compositor: glow + grade + vignette
def grade(sc=None):
    """the scene's compositor ('Tooner Grade'): bloom, exposure, contrast, saturation, gain / lift tint, vignette"""
    sc = sc or bpy.context.scene
    ensure_props(sc)
    ng = bpy.data.node_groups.get(GRADE)
    if ng is None:
        ng = bpy.data.node_groups.new(GRADE, "CompositorNodeTree")
        ng.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    if ng.animation_data:
        ng.animation_data_clear()
    ng.nodes.clear()
    L = ng.links
    N = lambda kind, x, y, **kw: T._n(ng, kind, x, y, **kw)
    rl = N("CompositorNodeRLayers", -1200, 0)
    gl = N("CompositorNodeGlare", -900, 0, name="glare")
    gl.inputs["Type"].default_value = "Bloom"
    gl.inputs["Quality"].default_value = "High"
    L.new(rl.outputs["Image"], gl.inputs["Image"])
    ex = N("CompositorNodeExposure", -650, 0, name="exposure")
    L.new(gl.outputs["Image"], ex.inputs["Image"])
    bc = N("CompositorNodeBrightContrast", -450, 0, name="contrast")
    L.new(ex.outputs[0], bc.inputs["Image"])
    hs = N("CompositorNodeHueSat", -250, 0, name="sat")
    L.new(bc.outputs[0], hs.inputs["Image"])
    cb = N("CompositorNodeColorBalance", -50, 0, name="balance")
    L.new(hs.outputs[0], cb.inputs["Image"])
    # vignette: a soft ellipse, the corners multiplied darker
    em = N("CompositorNodeEllipseMask", -250, -350, name="vig_mask")
    em.inputs["Size"].default_value = (0.85, 0.85)
    em.inputs["Value"].default_value = 1.0
    bl = N("CompositorNodeBlur", -50, -350, name="vig_blur")
    # softness: a fifth of the picture's width, whatever the resolution
    for i in range(2 if bl.inputs["Size"].type == "VECTOR" else 1):
        fc = bl.inputs["Size"].driver_add("default_value", i) if bl.inputs["Size"].type == "VECTOR" else bl.inputs["Size"].driver_add("default_value")
        d = fc.driver; d.type = "SCRIPTED"
        for nm, path in (("w", "render.resolution_x"), ("p", "render.resolution_percentage")):
            v = d.variables.new(); v.name = nm; v.type = "SINGLE_PROP"
            v.targets[0].id_type = "SCENE"; v.targets[0].id = sc; v.targets[0].data_path = path
        d.expression = "w * p / 100 * 0.2"
    L.new(em.outputs["Mask"], bl.inputs["Image"])
    mx = N("ShaderNodeMix", 200, 0, data_type="RGBA", blend_type="MULTIPLY", name="vignette")
    L.new(cb.outputs[0], mx.inputs[6]); L.new(bl.outputs[0], mx.inputs[7])
    go = N("NodeGroupOutput", 450, 0)
    L.new(mx.outputs[2], go.inputs[0])
    # drivers from the scene's settings
    _drive(ng, 'nodes["glare"].inputs["Strength"].default_value', sc, "atm_bloom")
    _drive(ng, 'nodes["glare"].inputs["Threshold"].default_value', sc, "atm_bloom_threshold")
    _drive(ng, 'nodes["glare"].inputs["Size"].default_value', sc, "atm_bloom_size")
    _drive(ng, 'nodes["exposure"].inputs["Exposure"].default_value', sc, "atm_exposure")
    _drive(ng, 'nodes["contrast"].inputs["Contrast"].default_value', sc, "atm_contrast")
    _drive(ng, 'nodes["sat"].inputs["Saturation"].default_value', sc, "atm_saturation")
    gain = next(i for i in cb.inputs if i.identifier == "Color Gain")
    lift = next(i for i in cb.inputs if i.identifier == "Color Lift")
    gi = list(cb.inputs).index(gain); li = list(cb.inputs).index(lift)
    for c in range(3):
        _drive(ng, 'nodes["balance"].inputs[%d].default_value' % gi, sc, "atm_gain", c)
        _drive(ng, 'nodes["balance"].inputs[%d].default_value' % li, sc, "atm_lift", c,
               expr="1 + (v - 1) * 0.3")              # lift is touchy: a gentle tint of the shadows
    _drive(ng, 'nodes["vignette"].inputs[0].default_value', sc, "atm_vignette")
    sc.compositing_node_group = ng
    sc.render.use_compositing = True
    return ng


# ---------------------------------------------------------------- lights: shafts, fire, flicker, glowing parts
def add_shaft(sc=None, color=(1.0, 0.95, 0.85), power=800.0, target=None, angle=35.0):
    """a spot light from above / behind the target whose beam shows in the fog"""
    sc = sc or bpy.context.scene
    ob = T._light(sc, "Tooner Shaft", "SPOT")
    ob.data.color = color; ob.data.energy = power
    ob.data.spot_size = math.radians(angle); ob.data.spot_blend = 0.35
    ob.data.volume_factor = 3.0; ob.data.use_shadow = True; ob.data.shadow_soft_size = 0.05
    c = target.matrix_world.translation if target is not None else (0, 0, 0)
    ob.location = (c[0] - 1.5, c[1] + 2.5, c[2] + 5.0)
    from mathutils import Vector
    d = Vector((c[0], c[1], c[2] + 0.6)) - ob.location
    ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    return ob


def add_fire(sc=None, color=(1.0, 0.5, 0.15), power=60.0, location=(0.8, -0.6, 0.25), amount=0.45):
    """a warm point light low on the ground that flickers (a campfire, a torch)"""
    sc = sc or bpy.context.scene
    ob = T._light(sc, "Tooner Fire", "POINT")
    ob.data.color = color; ob.data.energy = power; ob.data.shadow_soft_size = 0.15
    ob.location = location
    flicker(ob, amount, speed=3.0)
    return ob


def flicker(light, amount=0.4, speed=4.0, seed=None):
    """the light's strength wobbles by amount (0..1 of its strength), speed = frames per wobble; 0 removes it"""
    ld = light.data
    ad = ld.animation_data
    from .compat import fcurves_of
    fcs = [f for f in fcurves_of(ld) if f.data_path == "energy"] if ad else []
    if amount <= 0:
        for f in fcs:
            for m in [m for m in f.modifiers if m.type == "NOISE"]:
                f.modifiers.remove(m)
            if len(f.keyframe_points) <= 1 and light.get("flicker"):
                _drop_curve(ld, f)
        light["flicker"] = 0.0
        return light
    # the flicker rides on the light's strength as it is now (a single key carries it)
    keep = ld.energy
    if not fcs or len(fcs[0].keyframe_points) <= 1:
        ld.keyframe_insert("energy", frame=bpy.context.scene.frame_start)
        fcs = [f for f in fcurves_of(ld) if f.data_path == "energy"]
        fcs[0].keyframe_points[0].co.y = keep
    fc = fcs[0]
    for m in [m for m in fc.modifiers if m.type == "NOISE"]:
        fc.modifiers.remove(m)
    nm = fc.modifiers.new("NOISE")
    nm.blend_type = "ADD"
    nm.scale = max(0.5, speed)
    nm.strength = ld.energy * amount * 2.0
    nm.phase = float(seed if seed is not None else (hash(light.name) % 97))
    nm.depth = 1
    light["flicker"] = float(amount)
    return light


def _drop_curve(idd, fc):
    """remove an F-curve from a (possibly layered) action"""
    act = idd.animation_data.action
    for L in getattr(act, "layers", []):
        for S in L.strips:
            for cb in getattr(S, "channelbags", []):
                if fc in list(cb.fcurves):
                    cb.fcurves.remove(fc)
                    return


def set_glow(ob, amount=2.0):
    """a part that glows (brighter than white, picked up by the bloom) and is not shaded (eyes, fire, a lamp)"""
    ob["toon_glow"] = float(amount)
    ob.id_properties_ui("toon_glow").update(min=0.0, max=20.0, description="How much this part glows (with Glow in the scene)")
    T.set_skip(ob, amount > 0)
    ob.update_tag()


# ---------------------------------------------------------------- moods
def setup(sc=None):
    sc = sc or bpy.context.scene
    ensure_props(sc)
    fog(sc)
    grade(sc)
    sc["tooner_atmos"] = 1


def apply_mood(sc=None, mood="Golden hour", rigs=None, frame=None, lights=True):
    """a whole look: the characters' toon light, fog, glow, grade (+ a moon shaft, a fire, a flickering key)"""
    sc = sc or bpy.context.scene
    M = MOODS[mood]
    if not sc.get("tooner_atmos"):
        setup(sc)
    ensure_props(sc)
    for k, v in M.items():
        if k.startswith("atm_"):
            sc[k] = [float(c) for c in v] if isinstance(v, tuple) else float(v)
    sc["atm_mood"] = mood
    rigs = rigs if rigs is not None else [o for o in sc.objects if o.type == "ARMATURE" and o.get("tooner_character")]
    for i, r in enumerate(rigs):
        T.apply_preset(r, M["look"], lights=(lights and i == 0), frame=frame)
    if lights:
        tgt = rigs[0] if rigs else None
        sh = bpy.data.objects.get("Tooner Shaft")
        if M.get("shaft"):
            add_shaft(sc, M["shaft"][0], M["shaft"][1], tgt)
        elif sh:
            sh.data.energy = 0.0
        fi = bpy.data.objects.get("Tooner Fire")
        if M.get("fire"):
            c = tgt.matrix_world.translation if tgt else (0, 0, 0)
            add_fire(sc, M["fire"][0], M["fire"][1], (c[0] + 0.8, c[1] - 0.6, c[2] + 0.25))
        elif fi:
            fi.data.energy = 0.0
            flicker(fi, 0)
        key = bpy.data.objects.get("Tooner Key")
        if key:
            flicker(key, M.get("flicker", 0.0), speed=2.0)
    if frame is not None:
        key_atmos(sc, frame)
    sc.update_tag()
    return sc


def key_atmos(sc=None, frame=None):
    sc = sc or bpy.context.scene
    f = frame if frame is not None else sc.frame_current
    for name, *_ in PROPS:
        if name in sc:
            sc.keyframe_insert('["%s"]' % name, frame=f)
    for nm in ("Tooner Shaft", "Tooner Fire"):
        ob = bpy.data.objects.get(nm)
        if ob and ob.type == "LIGHT" and not ob.get("flicker"):
            ob.data.keyframe_insert("energy", frame=f)


def clear(sc=None):
    """no fog, no glow, no grade"""
    sc = sc or bpy.context.scene
    ob = bpy.data.objects.get(FOG)
    if ob:
        bpy.data.objects.remove(ob)
    if sc.compositing_node_group and sc.compositing_node_group.name == GRADE:
        sc.compositing_node_group = None
    if "tooner_atmos" in sc:
        del sc["tooner_atmos"]
