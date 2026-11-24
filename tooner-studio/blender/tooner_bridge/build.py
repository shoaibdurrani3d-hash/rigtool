# Tooner -> Blender: builds a Blender scene from a Tooner export folder (scene.json + cards/ + assets/).
#   - the 3D set and objects (glTF) placed exactly where Tooner had them, frame by frame;
#   - every character as a cut-out card (Tooner's drawing per frame: rig, face, expressions, shading) on a
#     physics body, with an armature that follows its joints;
#   - the camera (position, lens, shift; cuts stay cuts), the sun / lamps and the ambient light;
#   - the physics rules of the story's BLENDER: block, run by Blender's Rigid Body World:
#       ground / passive  -> passive mesh collider
#       active            -> rigid body; "push: (x, y, z) at T" = a short run-up, then physics takes over at T
#       card              -> the character's body; "tumble when hit by X" = Blender finds the first contact with X,
#                            the body goes dynamic there and the card switches to the reaction drawings
#                            ("react: T" = the time in Tooner where the reaction starts)
# Works with Blender 4.2 and newer (Eevee, slotted actions).
import json, math, os, re, shutil
import bpy
from mathutils import Matrix, Vector, Quaternion

FMT = "%04d.png"


# ---------------------------------------------------------------- helpers
def _num(s, d=0.0):
    m = re.search(r"-?\d+(\.\d+)?", str(s))
    return float(m.group(0)) if m else d


def _vec(s):
    v = [float(x) for x in re.findall(r"-?\d+(?:\.\d+)?", str(s))[:3]]
    return v + [0.0] * (3 - len(v))


def _hex(c, d=(1, 1, 1)):
    try:
        c = c.lstrip("#")
        if len(c) == 3:
            c = "".join(x * 2 for x in c)
        r, g, b = (int(c[i:i + 2], 16) / 255 for i in (0, 2, 4))
        lin = lambda x: x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
        return (lin(r), lin(g), lin(b))
    except Exception:
        return d


def fcurves_of(id_data):
    """all F-curves of an object / data block (legacy actions and 4.4+ slotted actions)"""
    ad = getattr(id_data, "animation_data", None)
    if not ad or not ad.action:
        return []
    act = ad.action
    out = []
    if hasattr(act, "layers") and len(act.layers):
        for L in act.layers:
            for S in L.strips:
                for cb in getattr(S, "channelbags", []):
                    out.extend(cb.fcurves)
    if not out and hasattr(act, "fcurves"):
        out = list(act.fcurves)
    return out


def set_interp(id_data, kind="CONSTANT", path_prefix=None):
    for fc in fcurves_of(id_data):
        if path_prefix and not fc.data_path.startswith(path_prefix):
            continue
        for k in fc.keyframe_points:
            k.interpolation = kind


class Space:
    """Tooner world (x right, y down, z away, px) -> Blender (x right, y away, z up, metres), ground at z = 0"""
    def __init__(self, S):
        self.u = float(S.get("units") or 180)
        self.gy = float(S.get("groundY") or 0)

    def p(self, q):
        return Vector(((q[0]) / self.u, (q[2]) / self.u, (self.gy - q[1]) / self.u))

    def d(self, q):
        return Vector((q[0], q[2], -q[1]))

    def three_to_blender(self, M3):
        """a matrix in three.js world units (y up, z toward the viewer) -> Blender metres, ground at 0"""
        Cv = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
        Sm = Matrix.Diagonal((1 / self.u, 1 / self.u, 1 / self.u, 1))
        T = Matrix.Translation((0, 0, self.gy / self.u))
        return T @ Sm @ Cv @ M3 @ Cv.inverted()


def model_matrix(sp, fr):
    """the same placement as Tooner's GPU stage (stage.ts placeModel), as a Blender matrix for the glTF content"""
    at = fr["at"]
    M = Matrix.Translation((at[0], -at[1], -at[2]))
    pitch, yaw, roll = (math.radians(a) for a in fr["rot"])
    R = Matrix.Rotation(yaw, 4, "Y") @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Rotation(roll, 4, "Z")
    k = fr["k"]
    Sc = Matrix.Diagonal((k[0], k[1], k[2], 1))
    In = Matrix.Translation(fr["inner"])
    return sp.three_to_blender(M @ R @ Sc @ In)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    return new


def eevee_id():
    ids = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    for k in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        if k in ids:
            return k
    return ids[0]


# ---------------------------------------------------------------- the build
class Built:
    def __init__(self):
        self.objects = {}      # name -> root (empty or rigid body mesh)
        self.bodies = {}       # character name -> body object
        self.cards = {}        # character name -> card plane
        self.chars = {}        # character name -> export record
        self.react = {}        # character name -> (rule args)


def build(folder, out_height=None, log=print):
    folder = os.path.abspath(folder)
    S = json.load(open(os.path.join(folder, "scene.json")))
    clear_scene()
    sc = bpy.context.scene
    sp = Space(S)
    N, fps = int(S["frames"]), int(S["fps"])
    sc.render.fps = fps
    sc.frame_start, sc.frame_end = 1, N
    H = int(out_height or S.get("outHeight") or 640)
    sc.render.resolution_y = H
    sc.render.resolution_x = int(round(H * S["width"] / S["height"] / 2) * 2)
    sc.render.resolution_percentage = 100
    B = Built()
    B.shots = S.get("shots", [])
    rules = {r["who"]: r for r in S.get("rules", [])}

    # -------- 3D objects
    for o in S["objects"]:
        frames = o["frames"]
        first = next((f for f in frames if f), None)
        if not first:
            continue
        new = import_glb(os.path.join(folder, o["file"]))
        rule = rules.get(o["name"])
        meshes = [q for q in new if q.type == "MESH"]
        if rule and rule["kind"] == "active" and meshes:
            # one rigid body: join the meshes, bake the placement into it, origin at its middle
            root = _rigid_object(o["name"], new, meshes, model_matrix(sp, first))
            B.objects[o["name"]] = root
            continue
        root = bpy.data.objects.new(o["name"], None)
        sc.collection.objects.link(root)
        for q in new:
            if q.parent is None:
                q.parent = root
        static = all(f == first for f in frames if f)
        if static:
            root.matrix_world = model_matrix(sp, first)
        else:
            for i, f in enumerate(frames):
                if not f:
                    continue
                root.matrix_world = model_matrix(sp, f)
                root.keyframe_insert("location", frame=i + 1)
                root.keyframe_insert("rotation_euler", frame=i + 1)
                root.keyframe_insert("scale", frame=i + 1)
            set_interp(root, "LINEAR")
        B.objects[o["name"]] = root
        root["tooner_meshes"] = [q.name for q in meshes]

    # -------- characters: card + body + armature
    for c in S["characters"]:
        _character(sc, sp, folder, c, N, B)

    _camera(sc, sp, S, N)
    _lights(sc, sp, S, N)
    _render_settings(sc)
    _physics(sc, sp, S, B, rules, N, fps, folder, log)
    for name, card in B.cards.items():
        _shadow_card(sc, card, N)
    _keep_in_frame(sc, B, N)
    sc.frame_set(1)
    return B


def _rigid_object(name, new, meshes, M):
    bpy.ops.object.select_all(action="DESELECT")
    for q in meshes:
        mw = q.matrix_world.copy()
        q.parent = None
        q.matrix_world = M @ mw
        q.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
    for q in new:
        if q.name in bpy.data.objects and q is not ob and q.type != "MESH":
            bpy.data.objects.remove(q, do_unlink=True)
    return ob


def card_material(name, first_png, N):
    img = bpy.data.images.load(first_png)
    img.source = "SEQUENCE"
    img.alpha_mode = "STRAIGHT"
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.interpolation = "Linear"
    tex.extension = "CLIP"
    iu = tex.image_user
    iu.frame_duration = N
    iu.frame_start = 1
    iu.frame_offset = 0
    iu.use_auto_refresh = True
    # unlit (the drawing keeps Tooner's own shading) and cut out by its alpha; a Principled surface so that
    # shadows see the alpha (an emission-only mix casts none in Eevee)
    p = nt.nodes.new("ShaderNodeBsdfPrincipled")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    p.inputs["Base Color"].default_value = (0, 0, 0, 1)
    for k, v in (("Specular IOR Level", 0.0), ("Specular", 0.0), ("Roughness", 1.0), ("Emission Strength", 1.0)):
        if k in p.inputs:
            p.inputs[k].default_value = v
    nt.links.new(tex.outputs["Color"], p.inputs["Emission Color"] if "Emission Color" in p.inputs else p.inputs["Emission"])
    nt.links.new(tex.outputs["Alpha"], p.inputs["Alpha"])
    nt.links.new(p.outputs[0], out.inputs["Surface"])
    if hasattr(m, "surface_render_method"):
        m.surface_render_method = "DITHERED"
    if hasattr(m, "use_transparent_shadow"):
        m.use_transparent_shadow = True
    if hasattr(m, "blend_method"):
        try:
            m.blend_method = "CLIP"
            m.shadow_method = "CLIP"
        except Exception:
            pass
    return m, img


BONES = [("hip", "chest"), ("chest", "neck"), ("neck", "headTop"),
         ("shoulderR", "elbowR"), ("elbowR", "wristR"), ("wristR", "handR"),
         ("shoulderL", "elbowL"), ("elbowL", "wristL"), ("wristL", "handL"),
         ("hipR", "kneeR"), ("kneeR", "ankleR"), ("ankleR", "toeR"),
         ("hipL", "kneeL"), ("kneeL", "ankleL"), ("ankleL", "toeL")]
PARENT = {"chest": "hip", "neck": "chest", "shoulderR": "chest", "shoulderL": "chest", "hipR": "hip", "hipL": "hip",
          "elbowR": "shoulderR", "wristR": "elbowR", "elbowL": "shoulderL", "wristL": "elbowL",
          "kneeR": "hipR", "ankleR": "kneeR", "kneeL": "hipL", "ankleL": "kneeL"}


def _character(sc, sp, folder, c, N, B):
    name = c["name"]
    h = float(c["height"])
    fr0 = c["frames"][0]
    E = (sp.p(fr0["corners"][1]) - sp.p(fr0["corners"][0])).length       # card side (m)
    # the body: a box around the character (what collides), moved by Tooner until physics takes over
    me = bpy.data.meshes.new(name + "_body")
    bw, bd = 0.42 * h, 0.3
    vs = [(x * bw / 2, y * bd / 2, z * h / 2) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    fs = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    me.from_pydata(vs, [], fs)
    body = bpy.data.objects.new(name + "_body", me)
    sc.collection.objects.link(body)
    body.display_type = "WIRE"
    body.hide_render = True
    if hasattr(body, "visible_shadow"):
        body.visible_shadow = False
    # the card: a plane in the body's x-z plane (facing -y = toward the camera), its centre 0.4 h above the body's
    cm = bpy.data.meshes.new(name + "_card")
    e = E / 2
    cm.from_pydata([(-e, 0, -e), (e, 0, -e), (e, 0, e), (-e, 0, e)], [], [(0, 1, 2, 3)])
    cm.uv_layers.new(name="UVMap")
    for i, uv in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
        cm.uv_layers[0].data[i].uv = uv
    card = bpy.data.objects.new(name, cm)
    sc.collection.objects.link(card)
    card.parent = body
    card.location = (0, 0, 0.4 * h)
    mdir = os.path.join(folder, c["dir"])
    mat, img = card_material(name + "_card", os.path.join(mdir, FMT % 1), N)
    cm.materials.append(mat)
    card["tooner_dir"] = c["dir"]
    # key the body: foot + h/2, turned so the card faces the shot camera's side
    for i, f in enumerate(c["frames"]):
        foot = sp.p(f["foot"])
        a, b = sp.p(f["corners"][0]), sp.p(f["corners"][1])
        r = (b - a).normalized()
        yaw = math.atan2(r.y, r.x)
        body.location = foot + Vector((0, 0, h / 2))
        body.rotation_euler = (0, 0, yaw)
        body.keyframe_insert("location", frame=i + 1)
        body.keyframe_insert("rotation_euler", frame=i + 1)
        card.hide_render = not f["shown"]
        card.keyframe_insert("hide_render", frame=i + 1)
    set_interp(body, "LINEAR")
    _unwrap_yaw(body)
    set_interp(card, "CONSTANT")
    _armature(sc, name, card, E, c, N)
    B.bodies[name], B.cards[name], B.chars[name] = body, card, c


def _shadow_card(sc, card, N):
    """a flat card edge-on to the sun casts a thin line: a hidden twin of the card, turned about the card's up axis
    to face the sun each frame, casts the character's shadow instead (the card itself casts none)"""
    sun = next((o for o in sc.objects if o.type == "LIGHT" and o.data.type == "SUN"), None)
    if not sun:
        return
    tw = bpy.data.objects.new(card.name + "_shadow", card.data)
    sc.collection.objects.link(tw)
    tw.parent = card
    tw.matrix_parent_inverse = Matrix.Identity(4)
    for k in ("visible_camera", "visible_diffuse", "visible_glossy", "visible_transmission", "visible_volume_scatter"):
        if hasattr(tw, k):
            setattr(tw, k, False)
    if hasattr(card, "visible_shadow"):
        card.visible_shadow = False
    prev = 0.0
    for f in range(1, N + 1):
        sc.frame_set(f)
        Mc = card.matrix_world.to_3x3().normalized()
        s = Mc.inverted() @ (sun.matrix_world.to_3x3() @ Vector((0, 0, 1)))
        w = Vector((s.x, s.y))
        if w.length < 1e-3:
            a = prev
        else:
            w.normalize()
            if w.y > 0:
                w = -w                        # either face casts the same shadow: take the smaller turn
            a = math.atan2(w.x, -w.y)
        prev = a
        tw.rotation_euler = (0, 0, a)
        tw.keyframe_insert("rotation_euler", frame=f)
        tw.hide_render = card.hide_render
        tw.keyframe_insert("hide_render", frame=f)
    set_interp(tw, "LINEAR", "rotation")
    set_interp(tw, "CONSTANT", "hide")


def _unwrap_yaw(body):
    for fc in fcurves_of(body):
        if fc.data_path == "rotation_euler" and fc.array_index == 2:
            prev = None
            for k in fc.keyframe_points:
                if prev is not None:
                    while k.co[1] - prev > math.pi:
                        k.co[1] -= 2 * math.pi
                    while k.co[1] - prev < -math.pi:
                        k.co[1] += 2 * math.pi
                prev = k.co[1]
            fc.update()


def _armature(sc, name, card, E, c, N):
    """bones that follow the drawing: same joints as the Tooner rig, on the card plane, keyed every frame"""
    J0 = c["joints"][0] if c.get("joints") else {}
    pairs = [(a, b) for a, b in BONES if a in J0 and b in J0]
    if not pairs:
        return
    arm = bpy.data.armatures.new(name + "_rig")
    ao = bpy.data.objects.new(name + "_rig", arm)
    sc.collection.objects.link(ao)
    ao.parent = card
    ao.show_in_front = True
    ao.hide_render = True
    pt = lambda q: Vector(((q[0] - 0.5) * E, -0.01, (0.5 - q[1]) * E))
    bpy.context.view_layer.objects.active = ao
    bpy.ops.object.mode_set(mode="EDIT")
    eb = {}
    for a, b in pairs:
        bone = arm.edit_bones.new(a)
        bone.head, bone.tail = pt(J0[a]), pt(J0[b])
        if (bone.tail - bone.head).length < 1e-4:
            bone.tail = bone.head + Vector((0, 0, 0.01))
        eb[a] = bone
    for a, bone in eb.items():
        p = PARENT.get(a)
        if p in eb:
            bone.parent = eb[p]
    bpy.ops.object.mode_set(mode="OBJECT")
    # pose: each bone aims its head->tail from the rest direction to the frame's, in the card plane
    for i, J in enumerate(c["joints"]):
        for a, b in pairs:
            if a not in J or b not in J:
                continue
            pb = ao.pose.bones[a]
            rb = arm.bones[a]
            head, tail = pt(J[a]), pt(J[b])
            M = rb.matrix_local.copy()
            want = (tail - head)
            if want.length < 1e-6:
                continue
            rest_dir = (M.to_3x3() @ Vector((0, 1, 0))).normalized()
            q = rest_dir.rotation_difference(want.normalized())
            L = (want.length / max(1e-6, rb.length))
            Mw = Matrix.Translation(head) @ q.to_matrix().to_4x4() @ M.to_3x3().to_4x4() @ Matrix.Diagonal((1, L, 1, 1))
            pb.matrix = Mw
            bpy.context.view_layer.update()
            pb.keyframe_insert("location", frame=i + 1)
            pb.keyframe_insert("rotation_quaternion", frame=i + 1)
            pb.keyframe_insert("scale", frame=i + 1)
    set_interp(ao, "LINEAR")


def _camera(sc, sp, S, N):
    cd = bpy.data.cameras.new("Camera")
    cd.sensor_fit = "VERTICAL"
    cd.sensor_height = 24
    cd.clip_start, cd.clip_end = 0.05, 2000
    cam = bpy.data.objects.new("Camera", cd)
    sc.collection.objects.link(cam)
    sc.camera = cam
    W, H = S["width"], S["height"]
    big = max(W, H)
    for i, k in enumerate(S["camera"]):
        r, d, f = sp.d(k["right"]).normalized(), sp.d(k["down"]).normalized(), sp.d(k["fwd"]).normalized()
        M = Matrix((r, -d, -f)).transposed().to_4x4()
        M.translation = sp.p(k["pos"])
        cam.matrix_world = M
        cam.keyframe_insert("location", frame=i + 1)
        cam.keyframe_insert("rotation_euler", frame=i + 1)
        cd.lens = 12 / math.tan(math.radians(k["fov"]) / 2)
        cd.shift_x = -k.get("sx", 0) * W / big
        cd.shift_y = k.get("sy", 0) * H / big
        cd.keyframe_insert("lens", frame=i + 1)
        cd.keyframe_insert("shift_x", frame=i + 1)
        cd.keyframe_insert("shift_y", frame=i + 1)
    set_interp(cam, "CONSTANT")
    set_interp(cd, "CONSTANT")


def _lights(sc, sp, S, N):
    w = bpy.data.worlds.new("World")
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes.get("Background")
    sun = None
    pts = {}
    for i, L in enumerate(S["lights"]):
        if not L:
            continue
        tint = _hex(L.get("tint", "#ffffff"))
        amb = float(L.get("ambient", 1))
        if bg:
            # the sky: the ambient fill, a little blue
            bg.inputs["Color"].default_value = (0.55 * tint[0], 0.65 * tint[1], 0.85 * tint[2], 1)
            bg.inputs["Strength"].default_value = 0.9 * amb
            bg.inputs["Color"].keyframe_insert("default_value", frame=i + 1)
            bg.inputs["Strength"].keyframe_insert("default_value", frame=i + 1)
        s = L.get("sun")
        if s:
            if not sun:
                sd = bpy.data.lights.new("Sun", "SUN")
                sun = bpy.data.objects.new("Sun", sd)
                sc.collection.objects.link(sun)
                sd.angle = math.radians(2.5)
            sun.data.color = _hex(s["color"])
            sun.data.energy = 4.0 * float(s["strength"])
            sun.rotation_mode = "QUATERNION"
            sun.rotation_quaternion = sp.d(s["dir"]).normalized().to_track_quat("Z", "Y")
            sun.keyframe_insert("rotation_quaternion", frame=i + 1)
            sun.data.keyframe_insert("energy", frame=i + 1)
            sun.data.keyframe_insert("color", frame=i + 1)
        for j, p in enumerate(L.get("points", [])):
            if j not in pts:
                ld = bpy.data.lights.new("Lamp%d" % j, "POINT")
                pts[j] = bpy.data.objects.new("Lamp%d" % j, ld)
                sc.collection.objects.link(pts[j])
            o = pts[j]
            o.location = sp.p(p["pos"])
            o.data.color = _hex(p["color"])
            o.data.energy = 150 * float(p["strength"]) * (p["radius"] / sp.u) ** 2
            o.keyframe_insert("location", frame=i + 1)
            o.data.keyframe_insert("energy", frame=i + 1)
    if sun:
        set_interp(sun, "CONSTANT")
        set_interp(sun.data, "CONSTANT")
    if w.node_tree.animation_data:
        set_interp(w.node_tree, "CONSTANT")


def _render_settings(sc):
    sc.render.engine = eevee_id()
    ee = sc.eevee
    for k, v in (("taa_render_samples", 24), ("use_shadows", True), ("shadow_ray_count", 1), ("shadow_step_count", 6),
                 ("use_gtao", True), ("gtao_distance", 1.0), ("use_soft_shadows", True), ("shadow_cube_size", "1024"),
                 ("shadow_cascade_size", "2048")):
        if hasattr(ee, k):
            try:
                setattr(ee, k, v)
            except Exception:
                pass
    vs = sc.view_settings
    vs.view_transform = "Standard"
    vs.look = "None"
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"


# ---------------------------------------------------------------- physics (Blender's Rigid Body World)
def _physics(sc, sp, S, B, rules, N, fps, folder, log):
    if not rules:
        return
    if not sc.rigidbody_world:
        bpy.ops.rigidbody.world_add()
    w = sc.rigidbody_world
    w.point_cache.frame_start, w.point_cache.frame_end = 1, N
    if hasattr(w, "substeps_per_frame"):
        w.substeps_per_frame = 20
    w.solver_iterations = 20
    coll = w.collection or bpy.data.collections.new("RigidBodyWorld")
    if not w.collection:
        w.collection = coll

    def add_rb(ob, kind, shape, mass=1.0, bounce=0.2, friction=0.6):
        if ob.name not in coll.objects:
            coll.objects.link(ob)
        if not ob.rigid_body:
            bpy.context.view_layer.objects.active = ob
            bpy.ops.rigidbody.object_add(type=kind)
        rb = ob.rigid_body
        rb.type = kind
        rb.collision_shape = shape
        rb.mass = mass
        rb.restitution = bounce
        rb.friction = friction
        rb.collision_margin = 0.01
        return rb

    pushes = []
    for who, r in rules.items():
        a = r["args"]
        kind = r["kind"]
        bounce, fr = _num(a.get("bounce", 0.2), 0.2), _num(a.get("friction", 0.6), 0.6)
        if kind in ("ground", "passive"):
            root = B.objects.get(who)
            if not root:
                log("rules: no object " + who); continue
            for nm in root.get("tooner_meshes", []):
                ob = bpy.data.objects.get(nm)
                if ob:
                    add_rb(ob, "PASSIVE", "MESH", bounce=bounce, friction=fr)
        elif kind == "active":
            ob = B.objects.get(who)
            if not ob or ob.type != "MESH":
                log("rules: no object " + who); continue
            shape = {"cylinder": "CYLINDER", "box": "BOX", "sphere": "SPHERE", "capsule": "CAPSULE"}.get(a.get("shape", "").strip().lower(), "CONVEX_HULL")
            rb = add_rb(ob, "ACTIVE", shape, mass=_num(a.get("mass", 10), 10), bounce=bounce, friction=fr)
            m = re.match(r"\s*(\([^)]*\))\s*(?:at\s*([\d.]+)\s*s?)?", a.get("push", ""))
            if m:
                v = _vec(m.group(1))
                vb = Vector((v[0], v[2], v[1]))                 # story (right, up, away) -> Blender (x, y, z)
                tf = int(round((float(m.group(2) or 0) - S.get("t0", 0)) * fps)) + 1
                pushes.append((ob, vb, max(4, tf)))
        elif kind == "card":
            body = B.bodies.get(who)
            if not body:
                log("rules: no character " + who); continue
            rb = add_rb(body, "ACTIVE", "BOX", mass=_num(a.get("mass", 20), 20), bounce=bounce, friction=fr)
            rb.kinematic = True
            body.keyframe_insert("rigid_body.kinematic", frame=1)
            # spin only in the card's own plane (like a cut-out thrown across the screen): lock the other turns
            B.react[who] = a
    # pushes: still until shortly before T, then a 3-frame run-up at the push speed, then physics
    for ob, v, tf in pushes:
        ob.rigid_body.kinematic = True
        p0 = ob.location.copy()
        ob.location = p0 - v * (3 / fps)
        ob.keyframe_insert("location", frame=1)
        ob.keyframe_insert("location", frame=tf - 3)
        ob.location = p0
        ob.keyframe_insert("location", frame=tf)
        ob.keyframe_insert("rigid_body.kinematic", frame=tf)
        ob.rigid_body.kinematic = False
        ob.keyframe_insert("rigid_body.kinematic", frame=tf + 1)
        set_interp(ob, "LINEAR", "location")
        set_interp(ob, "CONSTANT", "rigid_body")
    _bake(sc)
    # the rules: when X hits a card, the card's body goes dynamic there (bake -> find contact -> apply -> bake)
    for who, a in B.react.items():
        hitter = B.objects.get(a.get("when", "").strip())
        body = B.bodies[who]
        if not hitter:
            continue
        fc = _first_contact(sc, body, hitter, N)
        if fc is None:
            log("rules: %s never touches %s" % (a.get("when"), who)); continue
        log("rules: %s hits %s at frame %d (%.2f s)" % (a.get("when"), who, fc, (fc - 1) / fps))
        # the launch: from the contact, 3 frames carried at the hitter's speed (x "launch"), kicked up and spinning
        # in the card's plane, then free: Blender keeps that speed and spin and the physics takes over
        sc.frame_set(fc - 1); h0 = hitter.matrix_world.translation.copy()
        sc.frame_set(fc); h1 = hitter.matrix_world.translation.copy()
        vh = (h1 - h0) * fps
        vh.z = 0
        k = _num(a.get("launch", 1.2), 1.2)
        up = _num(a.get("kick", 4.5), 4.5)
        vel = vh * k + Vector((0, 0, up))
        spin = math.radians(_num(a.get("spin", 540), 540)) * (-1 if vh.x > 0 else 1)
        p0, r0 = body.location.copy(), body.rotation_euler.copy()
        nrm = body.matrix_world.to_3x3() @ Vector((0, 1, 0))
        for j in range(4):
            body.location = p0 + vel * (j / fps)
            body.rotation_euler = (Matrix.Rotation(spin * j / fps, 3, nrm) @ r0.to_matrix()).to_euler("XYZ", r0)
            body.keyframe_insert("location", frame=fc + j)
            body.keyframe_insert("rotation_euler", frame=fc + j)
        body.rigid_body.kinematic = True
        body.keyframe_insert("rigid_body.kinematic", frame=fc + 3)
        body.rigid_body.kinematic = False
        body.keyframe_insert("rigid_body.kinematic", frame=fc + 4)
        set_interp(body, "CONSTANT", "rigid_body")
        body.rigid_body.angular_damping = 0.05
        body.rigid_body.linear_damping = 0.02
        B.flat = getattr(B, 'flat', []) + [(body, fc)]
        rf = int(round((_num(a.get("react", 0)) - S.get("t0", 0)) * fps)) + 1
        if rf > 1:
            _retime_card(folder, B.chars[who], B.cards[who], fc, rf, N)
        _bake(sc)
    # a cut-out tumbles in its own plane: physics moves the body freely, then its turn is kept to the card's plane
    for body, fc in getattr(B, "flat", []):
        _flatten(sc, body, fc, N)
        name = next(n for n, b in B.bodies.items() if b is body)
        _stay_on_ground(sc, body, B.cards[name], B.chars[name], fc, N)
        _camera_follow(sc, S, body, fc, N)


def _bake(sc):
    w = sc.rigidbody_world
    bpy.ops.ptcache.free_bake_all()
    ctx = bpy.context.copy()
    try:
        with bpy.context.temp_override(scene=sc, point_cache=w.point_cache):
            bpy.ops.ptcache.bake(bake=True)
    except Exception:
        bpy.ops.ptcache.bake_all(bake=True)


def _first_contact(sc, body, hitter, N):
    """first frame where the hitter's box touches the body's box (world space, small margin)"""
    def box(ob):
        pts = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
        return Vector([min(p[i] for p in pts) for i in range(3)]), Vector([max(p[i] for p in pts) for i in range(3)])
    m = 0.03
    for f in range(1, N + 1):
        sc.frame_set(f)
        a0, a1 = box(body)
        b0, b1 = box(hitter)
        if all(a0[i] - m <= b1[i] and b0[i] - m <= a1[i] for i in range(3)):
            return f
    return None


def _flatten(sc, body, fc, N):
    """bake the body's physics into keys from fc on, keeping its position but only its turn about the card's normal
    (the card stays square to the camera's side, like a cut-out spinning across the screen)"""
    sc.frame_set(fc)
    R0 = body.matrix_world.to_3x3().normalized()
    nrm = (R0 @ Vector((0, 1, 0))).normalized()          # the card's normal at the hit
    ax, up = (R0 @ Vector((1, 0, 0))).normalized(), (R0 @ Vector((0, 0, 1))).normalized()
    frames = []
    prev = 0.0
    for f in range(fc, N + 1):
        sc.frame_set(f)
        M = body.matrix_world.copy()
        u = (M.to_3x3().normalized() @ Vector((0, 0, 1)))
        u = u - nrm * u.dot(nrm)
        th = math.atan2(-u.dot(ax), u.dot(up)) if u.length > 1e-4 else prev
        while th - prev > math.pi: th -= 2 * math.pi
        while th - prev < -math.pi: th += 2 * math.pi
        prev = th
        frames.append((f, M.translation.copy(), th))
    # the body stops being a rigid body (its motion is keys now); keep its keys before the hit
    sc.rigidbody_world.collection.objects.unlink(body)
    yaw0 = R0.to_euler().z
    body.rotation_mode = "XYZ"
    for f, loc, th in frames:
        body.location = loc
        body.rotation_euler = (Matrix.Rotation(yaw0, 3, "Z") @ Matrix.Rotation(th, 3, "Y")).to_euler("XYZ")
        body.keyframe_insert("location", frame=f)
        body.keyframe_insert("rotation_euler", frame=f)
    set_interp(body, "LINEAR", "location")
    set_interp(body, "LINEAR", "rotation")


def _stay_on_ground(sc, body, card, c, fc, N, gap=0.01):
    """from the hit on, every frame: the lowest point of the actual drawing (its drawn bounds on the card, from
    Tooner) never goes below the ground under it (a ray down onto the set); if it would, the body is lifted"""
    boxes = c.get("boxes") or []
    if not boxes:
        return
    e = card.data.vertices[1].co.x                      # half the card's side
    hide = [card.hide_get(), body.hide_get()]
    for f in range(fc, N + 1):
        b = boxes[f - 1] if f - 1 < len(boxes) else []
        if not b:
            continue
        sc.frame_set(f)
        Mc = card.matrix_world
        pts = [Mc @ Vector(((u - 0.5) * 2 * e, 0, (0.5 - v) * 2 * e)) for u in (b[0], b[2]) for v in (b[1], b[3])]
        # also the middle of each edge (a tilted card's lowest point can be between corners)
        pts += [(pts[0] + pts[1]) / 2, (pts[2] + pts[3]) / 2, (pts[0] + pts[2]) / 2, (pts[1] + pts[3]) / 2]
        lift = 0.0
        for q in pts:
            g = _ground_z(sc, q, exclude=(body, card))
            lift = max(lift, g + gap - q.z)
        lift = min(lift, 1.0)                           # never more than a metre (a bad hit must not launch him)
        if lift > 1e-4:
            body.location.z += lift
            body.keyframe_insert("location", index=2, frame=f)
    set_interp(body, "LINEAR", "location")


def _ground_z(sc, q, exclude=()):
    """the height of the set straight below (or above) a point; 0 when nothing is there"""
    dg = bpy.context.evaluated_depsgraph_get()
    o = Vector((q.x, q.y, q.z + 1.5))          # from just above the point: not the top of a tree overhead
    for _ in range(6):
        hit, loc, nrm, idx, ob, mtx = sc.ray_cast(dg, o, Vector((0, 0, -1)), distance=200)
        if not hit:
            return 0.0
        if ob and ob.original not in exclude and not ob.name.endswith("_shadow") and ob.type == "MESH" and ob.rigid_body and ob.rigid_body.type == "PASSIVE":
            return loc.z
        o = loc - Vector((0, 0, 0.001))
    return 0.0


def _camera_follow(sc, S, body, fc, N, k=1.0, lag=0.08):
    """the shot the hit happens in: the camera pans along with where physics takes the character (smoothed), so a
    character thrown across the set stays in the frame; later shots are left as Tooner framed them"""
    cam = sc.camera
    f1 = next((q["f1"] + 1 for q in S.get("shots", []) if q["f0"] + 1 <= fc <= q["f1"]), N)
    sc.frame_set(fc)
    b0 = body.matrix_world.translation.copy()
    off = Vector((0, 0, 0))
    a = 1 - math.exp(-1 / (lag * S["fps"]))
    for f in range(fc, min(N, f1) + 1):
        sc.frame_set(f)
        d = body.matrix_world.translation - b0
        want = Vector((d.x * k, d.y * k, max(0.0, d.z) * 0.35))
        off = off + (want - off) * a
        cam.location = cam.location + off
        cam.keyframe_insert("location", frame=f)
    set_interp(cam, "CONSTANT")


def _keep_in_frame(sc, B, N, edge=0.22, smooth=4.0):
    """a character never leaves the frame: where one drifts within `edge` of a side (a walk the shot camera lags
    behind, a throw), the camera pans along its own right / up axes just enough, smoothed both ways in time (no
    jerks), and only inside each shot (cuts stay cuts)"""
    from bpy_extras.object_utils import world_to_camera_view
    cam = sc.camera
    if not cam or not B.bodies:
        return
    want = []
    for f in range(1, N + 1):
        sc.frame_set(f)
        dx = dy = 0.0
        for name, body in B.bodies.items():
            card = B.cards[name]
            if card.hide_render:
                continue
            h = float(B.chars[name]["height"])
            M = body.matrix_world
            # sideways: the body's middle and the head stay inside; up / down: only the head (the top of the
            # head stays in the frame; feet may be cut on purpose in medium / close shots)
            for q in (M @ Vector((0, 0, 0)), M @ Vector((0, 0, 0.5 * h))):
                v = world_to_camera_view(sc, cam, q)
                if v.z <= 0:
                    continue
                if v.x < edge: dx = min(dx, v.x - edge)
                if v.x > 1 - edge: dx = max(dx, v.x - (1 - edge))
            top = world_to_camera_view(sc, cam, M @ Vector((0, 0, 0.62 * h)))
            if top.z > 0 and top.y > 0.97:
                dy = max(dy, top.y - 0.97)
        want.append((dx, dy))
    if not any(abs(a) + abs(b) > 1e-4 for a, b in want):
        return
    # shots: smooth within each, never across a cut
    cuts = sorted({1} | {int(q.get("f0", 0)) + 1 for q in B.shots} | {N + 1})
    out = list(want)
    a = 1 - math.exp(-1 / smooth)
    for c0, c1 in zip(cuts, cuts[1:]):
        seg = list(range(c0, min(c1, N + 1)))
        for k in (0, 1):
            vals = [want[f - 1][k] for f in seg]
            # zero-lag smoothing: forward then backward, then never less than what is needed at that frame
            fw = []; m = vals[0] if vals else 0
            for v in vals: m = m + (v - m) * a; fw.append(m)
            bw = [0.0] * len(vals); m = fw[-1] if fw else 0
            for i in range(len(vals) - 1, -1, -1): m = m + (fw[i] - m) * a; bw[i] = m
            for i, f in enumerate(seg):
                v, need = bw[i], vals[i]
                if need > 0: v = max(v, need)
                if need < 0: v = min(v, need)
                o = list(out[f - 1]); o[k] = v; out[f - 1] = tuple(o)
    # turn screen fractions into a sideways / up move of the camera at the character's distance
    for f in range(1, N + 1):
        dx, dy = out[f - 1]
        if abs(dx) + abs(dy) < 1e-5:
            continue
        sc.frame_set(f)
        Mc = cam.matrix_world
        body = next(iter(B.bodies.values()))
        dist = max(0.5, -(Mc.inverted() @ body.matrix_world.translation).z)
        fr = cam.data.view_frame(scene=sc)
        wv = (fr[0] - fr[2]).length / max(1e-6, abs(fr[0].z)) * dist           # frame width at that distance
        hv = (fr[0] - fr[1]).length / max(1e-6, abs(fr[0].z)) * dist
        right, up = Mc.to_3x3() @ Vector((1, 0, 0)), Mc.to_3x3() @ Vector((0, 1, 0))
        cam.location = cam.location + right * (dx * wv) + up * (dy * hv)
        cam.keyframe_insert("location", frame=f)
    set_interp(cam, "CONSTANT")


def _lock_spin(sc, body, fc):
    """from the hit on, the body may spin only about its card's normal (local y): it tumbles like a cut-out"""
    sc.frame_set(fc)
    anchor = bpy.data.objects.new(body.name + "_spin", None)
    sc.collection.objects.link(anchor)
    anchor.matrix_world = body.matrix_world.copy()
    anchor.empty_display_size = 0.2
    bpy.context.view_layer.objects.active = anchor
    bpy.ops.rigidbody.constraint_add(type="GENERIC")
    rc = anchor.rigid_body_constraint
    rc.object1 = body
    # a fixed partner: a tiny passive body far below the ground
    me = bpy.data.meshes.new("pin")
    me.from_pydata([(0, 0, 0), (0.01, 0, 0), (0, 0.01, 0), (0, 0, 0.01)], [], [(0, 1, 2), (0, 1, 3), (0, 2, 3), (1, 2, 3)])
    pin = bpy.data.objects.new(body.name + "_pin", me)
    sc.collection.objects.link(pin)
    pin.location = (0, 0, -50)
    pin.hide_render = True
    sc.rigidbody_world.collection.objects.link(pin)
    bpy.context.view_layer.objects.active = pin
    bpy.ops.rigidbody.object_add(type="PASSIVE")
    pin.rigid_body.collision_collections[0] = False
    pin.rigid_body.collision_collections[19] = True
    rc.object2 = pin
    rc.use_limit_ang_x = rc.use_limit_ang_z = True
    rc.limit_ang_x_lower = rc.limit_ang_x_upper = 0
    rc.limit_ang_z_lower = rc.limit_ang_z_upper = 0


def _retime_card(folder, c, card, fc, rf, N):
    """the card's drawings: Tooner's own up to the hit (held just before the reaction), then the reaction from the
    contact frame on, wherever Blender's physics put the contact"""
    src = os.path.join(folder, c["dir"])
    dst = src.rstrip("/\\") + "_final"
    if os.path.isdir(dst):
        shutil.rmtree(dst)
    os.makedirs(dst)
    for f in range(1, N + 1):
        k = min(f, rf - 1) if f < fc else min(N, rf + (f - fc))
        shutil.copyfile(os.path.join(src, FMT % k), os.path.join(dst, FMT % f))
    mat = card.data.materials[0]
    tex = next(n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE")
    img = bpy.data.images.load(os.path.join(dst, FMT % 1))
    img.source = "SEQUENCE"
    img.alpha_mode = "STRAIGHT"
    tex.image = img


# ---------------------------------------------------------------- render
def render(out_path, frames=None, video=True):
    sc = bpy.context.scene
    if frames:
        os.makedirs(out_path, exist_ok=True)
        for f in frames:
            sc.frame_set(f)
            sc.render.filepath = os.path.join(out_path, FMT % f)
            bpy.ops.render.render(write_still=True)
        return
    if video and _set_video(sc):
        sc.render.filepath = out_path
        bpy.ops.render.render(animation=True)
        return
    # no video encoder in this Blender: PNG frames, then ffmpeg (if it is installed) makes the MP4
    frames_dir = (os.path.splitext(out_path)[0] + "_frames") if video else out_path
    os.makedirs(frames_dir, exist_ok=True)
    sc.render.image_settings.file_format = "PNG"
    sc.render.filepath = os.path.join(frames_dir, "")
    bpy.ops.render.render(animation=True)
    if video:
        ff = shutil.which("ffmpeg")
        if ff:
            import subprocess
            subprocess.run([ff, "-y", "-loglevel", "error", "-framerate", str(sc.render.fps), "-start_number", str(sc.frame_start),
                            "-i", os.path.join(frames_dir, "%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "16", out_path], check=True)
        else:
            print("[tooner] no video encoder: the frames are in " + frames_dir)


def _set_video(sc):
    """MP4 (H.264) output; Blender 5 has a media type to pick first. False when this build has no FFmpeg."""
    st = sc.render.image_settings
    try:
        if hasattr(st, "media_type"):
            st.media_type = "VIDEO"
        st.file_format = "FFMPEG"
        sc.render.ffmpeg.format = "MPEG4"
        sc.render.ffmpeg.codec = "H264"
        sc.render.ffmpeg.constant_rate_factor = "HIGH"
        return True
    except (TypeError, AttributeError):
        return False
